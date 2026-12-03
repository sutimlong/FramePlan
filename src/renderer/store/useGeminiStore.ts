import { create } from 'zustand'
import {
  GEMINI_MODELS,
  type GeminiChatRequest,
  type GeminiChatResult,
  type GeminiHistoryTurn,
  type GeminiModelId,
  type GeminiOperation,
} from '@shared/gemini-types'
import type { SchedDocument } from '@shared/schema'
import { serializeDocumentForGemini } from '@/lib/geminiContext'
import { applyGeminiOperations, type GeminiChangeItem } from '@/lib/geminiMutations'
import { uid } from '@/lib/utils'
import { errorText, supabase } from '@/lib/supabase'
import type { ViewKey } from './types'
import { useProjectStore } from './useProjectStore'

export type ProposalStatus = 'pending' | 'applied' | 'dismissed' | 'undone'

export interface GeminiProposal {
  operations: GeminiOperation[]
  changes: GeminiChangeItem[]
  warnings: string[]
  status: ProposalStatus
  undoSnapshot?: {
    doc: SchedDocument
    currentDayId: string
    view?: ViewKey
  }
}

export interface GeminiUiMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  createdAt: string
  isError?: boolean
  proposal?: GeminiProposal
}

const MODEL_STORAGE_KEY = 'frameplan.aiModel'

function loadModel(): GeminiModelId {
  try {
    const saved = globalThis.localStorage?.getItem(MODEL_STORAGE_KEY)
    if (saved && GEMINI_MODELS.some((m) => m.id === saved)) return saved
  } catch {
    // 無法讀取瀏覽器儲存區（例如隱私模式）時用預設模型
  }
  return GEMINI_MODELS[0].id
}

/** 呼叫伺服器端的 AI 轉發（/api/ai-chat）；DeepSeek 金鑰只存在伺服器，瀏覽器看不到 */
async function requestChat(req: GeminiChatRequest): Promise<GeminiChatResult> {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return { ok: false, error: '請先登入才能使用 AI 助手' }
    const res = await fetch('/api/ai-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(req),
    })
    const body = (await res.json().catch(() => null)) as GeminiChatResult | null
    if (body && typeof body === 'object' && 'ok' in body) return body
    return { ok: false, error: `AI 服務暫時無法使用（HTTP ${res.status}）` }
  } catch (err) {
    return { ok: false, error: `無法連線到 AI 服務：${errorText(err)}` }
  }
}

interface GeminiStoreState {
  panelOpen: boolean
  model: GeminiModelId
  sending: boolean
  messages: GeminiUiMessage[]

  setPanelOpen: (open: boolean) => void
  togglePanel: () => void
  setModel: (model: GeminiModelId) => void

  sendMessage: (userText: string) => Promise<void>
  confirmProposal: (messageId: string) => void
  dismissProposal: (messageId: string) => void
  undoProposal: (messageId: string) => void
  clearMessages: () => void
}

function snapshotDoc(doc: SchedDocument): SchedDocument {
  const { assets, ...rest } = doc
  return { ...structuredClone(rest), assets }
}

export const useGeminiStore = create<GeminiStoreState>((set, get) => ({
  panelOpen: false,
  model: loadModel(),
  sending: false,
  messages: [],

  setPanelOpen: (panelOpen) => set({ panelOpen }),
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),

  setModel: (model) => {
    set({ model })
    try {
      globalThis.localStorage?.setItem(MODEL_STORAGE_KEY, model)
    } catch {
      // 存不進去只影響下次開啟的預設值
    }
  },

  sendMessage: async (userText) => {
    const trimmed = userText.trim()
    if (!trimmed || get().sending) return

    const prevMessages = get().messages
    const userMsg: GeminiUiMessage = {
      id: uid(),
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    }

    set({
      sending: true,
      messages: [...prevMessages, userMsg],
    })

    const proj = useProjectStore.getState()
    const documentContextJson = serializeDocumentForGemini(
      proj.doc,
      proj.currentDayId,
      proj.view,
    )

    const history: GeminiHistoryTurn[] = prevMessages
      .filter((m) => !m.isError)
      .slice(-14)
      .map((m) => ({
        role: m.role === 'user' ? ('user' as const) : ('model' as const),
        text:
          m.role === 'assistant' && m.proposal
            ? `${m.text}\n（變更狀態：${m.proposal.status === 'applied' ? '使用者已確認套用' : m.proposal.status === 'pending' ? '尚未確認套用' : '已略過或已復原'}）`
            : m.text,
      }))

    const lastAssistant = [...prevMessages].reverse().find((m) => m.role === 'assistant')
    const pendingProposalNote =
      lastAssistant?.proposal?.status === 'pending'
        ? `上一輪建議的 ${lastAssistant.proposal.changes.length} 項變更尚未點擊「確認套用」，因此尚未寫入上方 JSON 資料。若使用者要求調整上一輪變更，請基於目前 JSON 重新輸出完整需要的 operations。`
        : undefined

    const res = await requestChat({
      model: get().model,
      userMessage: trimmed,
      history,
      documentContextJson,
      pendingProposalNote,
    })

    if (!res.ok) {
      const errMsg: GeminiUiMessage = {
        id: uid(),
        role: 'assistant',
        text: res.error,
        createdAt: new Date().toISOString(),
        isError: true,
      }
      set((s) => ({
        sending: false,
        messages: [...s.messages, errMsg],
      }))
      return
    }

    const latestProj = useProjectStore.getState()
    let proposal: GeminiProposal | undefined
    if (res.operations.length > 0) {
      const preview = applyGeminiOperations(
        latestProj.doc,
        latestProj.currentDayId,
        res.operations,
      )
      if (preview.changes.length > 0 || preview.warnings.length > 0) {
        proposal = {
          operations: res.operations,
          changes: preview.changes,
          warnings: preview.warnings,
          status: 'pending',
        }
      }
    }

    const assistantMsg: GeminiUiMessage = {
      id: uid(),
      role: 'assistant',
      text: res.reply,
      createdAt: new Date().toISOString(),
      proposal,
    }

    set((s) => ({
      sending: false,
      messages: [...s.messages, assistantMsg],
    }))
  },

  confirmProposal: (messageId) => {
    const msg = get().messages.find((m) => m.id === messageId)
    if (!msg?.proposal || msg.proposal.status !== 'pending') return

    const proj = useProjectStore.getState()
    const beforeSnapshot = {
      doc: snapshotDoc(proj.doc),
      currentDayId: proj.currentDayId,
      view: proj.view,
    }

    const outcome = applyGeminiOperations(
      proj.doc,
      proj.currentDayId,
      msg.proposal.operations,
    )

    proj.applyDocumentSnapshot(outcome.doc, outcome.currentDayId)
    if (outcome.targetView) {
      proj.setView(outcome.targetView)
    }
    proj.showToast('info', `已套用 ${outcome.changes.length} 項 AI 變更`)

    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === messageId && m.proposal
          ? {
              ...m,
              proposal: {
                ...m.proposal,
                changes: outcome.changes.length > 0 ? outcome.changes : m.proposal.changes,
                warnings: outcome.warnings,
                status: 'applied',
                undoSnapshot: beforeSnapshot,
              },
            }
          : m,
      ),
    }))
  },

  dismissProposal: (messageId) => {
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === messageId && m.proposal && m.proposal.status === 'pending'
          ? { ...m, proposal: { ...m.proposal, status: 'dismissed' } }
          : m,
      ),
    }))
  },

  undoProposal: (messageId) => {
    const msg = get().messages.find((m) => m.id === messageId)
    const snap = msg?.proposal?.undoSnapshot
    if (!msg?.proposal || msg.proposal.status !== 'applied' || !snap) return

    const proj = useProjectStore.getState()
    proj.applyDocumentSnapshot(snap.doc, snap.currentDayId)
    if (snap.view) proj.setView(snap.view)
    proj.showToast('info', '已復原此筆 AI 變更')

    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === messageId && m.proposal
          ? { ...m, proposal: { ...m.proposal, status: 'undone', undoSnapshot: undefined } }
          : m,
      ),
    }))
  },

  clearMessages: () => set({ messages: [] }),
}))
