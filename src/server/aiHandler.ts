import { createClient } from '@supabase/supabase-js'
import { GEMINI_MODELS, type GeminiChatRequest, type GeminiChatResult } from '../shared/gemini-types'
import { callGeminiChat } from './aiClient'

/** 單次請求的文件內容上限（字元）：避免有人塞超大內容消耗 DeepSeek 額度 */
const MAX_CONTEXT_CHARS = 400_000
const MAX_MESSAGE_CHARS = 4_000
const DEFAULT_DAILY_LIMIT = 100

export interface AiEnv {
  DEEPSEEK_API_KEY?: string
  AI_DAILY_LIMIT?: string
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

/** 驗證後可以呼叫 AI 的使用者；consumeQuota 回傳 false 表示今天的次數已用完 */
export interface AiUser {
  consumeQuota: (dailyLimit: number) => Promise<boolean>
}

export interface AiDeps {
  /** 用 Supabase 登入 token 驗證使用者；無效時回傳 null */
  authenticate: (token: string) => Promise<AiUser | null>
  chat: typeof callGeminiChat
}

const json = (body: GeminiChatResult, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** 把瀏覽器送來的內容整理成安全的請求；格式不對回傳錯誤訊息 */
export function parseChatRequest(body: unknown): GeminiChatRequest | string {
  if (typeof body !== 'object' || body === null) return '請求格式錯誤'
  const b = body as Record<string, unknown>
  const userMessage = typeof b.userMessage === 'string' ? b.userMessage.trim() : ''
  if (!userMessage) return '請輸入訊息內容'
  if (userMessage.length > MAX_MESSAGE_CHARS) return `訊息太長（上限 ${MAX_MESSAGE_CHARS} 字）`
  const documentContextJson = typeof b.documentContextJson === 'string' ? b.documentContextJson : ''
  if (documentContextJson.length > MAX_CONTEXT_CHARS) return '通告表內容太大，無法交給 AI 處理'
  const history = Array.isArray(b.history)
    ? b.history
        .filter(
          (t): t is { role: 'user' | 'model'; text: string } =>
            typeof t === 'object' &&
            t !== null &&
            ((t as Record<string, unknown>).role === 'user' || (t as Record<string, unknown>).role === 'model') &&
            typeof (t as Record<string, unknown>).text === 'string',
        )
        .slice(-16)
        .map((t) => ({ role: t.role, text: t.text.slice(0, MAX_MESSAGE_CHARS * 2) }))
    : []
  const model = GEMINI_MODELS.some((m) => m.id === b.model) ? (b.model as string) : GEMINI_MODELS[0].id
  return {
    model,
    userMessage,
    history,
    documentContextJson,
    pendingProposalNote: typeof b.pendingProposalNote === 'string' ? b.pendingProposalNote.slice(0, 1000) : undefined,
  }
}

export async function handleAiChat(request: Request, env: AiEnv, deps: AiDeps): Promise<Response> {
  if (request.method !== 'POST') return json({ ok: false, error: '只接受 POST' }, 405)

  const apiKey = env.DEEPSEEK_API_KEY?.trim()
  if (!apiKey) return json({ ok: false, error: '伺服器尚未設定 AI 金鑰，請聯絡管理員' }, 503)

  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const user = token ? await deps.authenticate(token) : null
  if (!user) return json({ ok: false, error: '請先登入才能使用 AI 助手' }, 401)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ ok: false, error: '請求格式錯誤' }, 400)
  }
  const req = parseChatRequest(body)
  if (typeof req === 'string') return json({ ok: false, error: req }, 400)

  const limit = Number.parseInt(env.AI_DAILY_LIMIT ?? '', 10)
  const dailyLimit = Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_DAILY_LIMIT
  if (!(await user.consumeQuota(dailyLimit))) {
    return json({ ok: false, error: `今天的 AI 助手使用次數已達上限（${dailyLimit} 次），明天再試` }, 429)
  }

  const result = await deps.chat(req, { model: req.model ?? GEMINI_MODELS[0].id, apiKey })
  return json(result, 200)
}

/**
 * 正式環境的依賴：用使用者自己的登入 token 建立 Supabase client，
 * 驗證身分與扣用量都以使用者身分執行（受 RLS 保護），伺服器不需要 service role 金鑰。
 */
export function productionDeps(env: AiEnv): AiDeps {
  return {
    chat: callGeminiChat,
    authenticate: async (token) => {
      const url = env.VITE_SUPABASE_URL
      const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
      if (!url || !key) return null
      const client = createClient(url, key, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const { data, error } = await client.auth.getUser(token)
      if (error || !data.user) return null
      return {
        consumeQuota: async (dailyLimit) => {
          const { data: ok, error: rpcError } = await client.rpc('consume_ai_quota', { p_daily_limit: dailyLimit })
          return !rpcError && ok === true
        },
      }
    },
  }
}
