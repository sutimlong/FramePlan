import { app, safeStorage } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import {
  GEMINI_MODELS,
  type GeminiActionResult,
  type GeminiAuthState,
  type GeminiModelId,
} from '../../shared/gemini-types'

const AUTH_FILENAME = 'deepseek-ai-config.json'

/** 內建預設 DeepSeek API Key：只從環境變數讀取，不可寫死在程式碼中 */
export const DEFAULT_DEEPSEEK_API_KEY = ''

interface StoredAiConfig {
  model: GeminiModelId
  customApiKeyCipher?: string
}

export interface ActiveAiCredentials {
  model: GeminiModelId
  apiKey: string
}

/** 加密敏感字串：優先使用作業系統鑰匙圈（safeStorage），不可用時以 base64 標記儲存 */
function encryptSecret(plain: string): string {
  if (!plain) return ''
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return 'enc:' + safeStorage.encryptString(plain).toString('base64')
    }
  } catch {
    // 退回下方純 base64 封裝
  }
  return 'raw:' + Buffer.from(plain, 'utf8').toString('base64')
}

function decryptSecret(cipher: string | undefined): string {
  if (!cipher) return ''
  try {
    if (cipher.startsWith('enc:')) {
      const buf = Buffer.from(cipher.slice(4), 'base64')
      return safeStorage.decryptString(buf)
    }
    if (cipher.startsWith('raw:')) {
      return Buffer.from(cipher.slice(4), 'base64').toString('utf8')
    }
  } catch {
    return ''
  }
  return ''
}

/** 遮罩敏感字串供 UI 顯示確認（例如 sk-0123…cdef） */
export function maskSecret(value: string | undefined, head = 7, tail = 4): string | undefined {
  const trimmed = value?.trim() ?? ''
  if (!trimmed) return undefined
  if (trimmed.length <= head + tail + 2) return `${trimmed.slice(0, 3)}•••`
  return `${trimmed.slice(0, head)}…${trimmed.slice(-tail)}`
}

function normalizeModel(model: string | undefined): GeminiModelId {
  const trimmed = model?.trim() ?? ''
  if (trimmed.startsWith('deepseek-')) return trimmed
  return GEMINI_MODELS[0].id
}

let cachedConfig: StoredAiConfig | null = null

function configFilePath(): string {
  return path.join(app.getPath('userData'), AUTH_FILENAME)
}

async function loadConfig(): Promise<StoredAiConfig> {
  if (cachedConfig) return cachedConfig
  try {
    const raw = await fs.readFile(configFilePath(), 'utf8')
    const data = JSON.parse(raw) as Partial<StoredAiConfig>
    cachedConfig = {
      model: normalizeModel(data.model),
      customApiKeyCipher: data.customApiKeyCipher,
    }
    return cachedConfig
  } catch {
    cachedConfig = { model: GEMINI_MODELS[0].id }
    return cachedConfig
  }
}

async function saveConfig(cfg: StoredAiConfig): Promise<void> {
  cachedConfig = cfg
  const target = configFilePath()
  const tmp = `${target}.${process.pid}.tmp`
  await fs.mkdir(path.dirname(target), { recursive: true })
  try {
    await fs.writeFile(tmp, JSON.stringify(cfg, null, 2), { encoding: 'utf8', mode: 0o600 })
    if (process.platform === 'win32') await fs.rm(target, { force: true })
    await fs.rename(tmp, target)
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {})
    throw e
  }
}

function resolveEffectiveApiKey(cfg: StoredAiConfig): {
  source: 'custom' | 'builtin' | 'none'
  apiKey: string
} {
  const custom = decryptSecret(cfg.customApiKeyCipher).trim()
  if (custom) return { source: 'custom', apiKey: custom }

  const builtin = (process.env.DEEPSEEK_API_KEY || DEFAULT_DEEPSEEK_API_KEY).trim()
  if (builtin) return { source: 'builtin', apiKey: builtin }

  return { source: 'none', apiKey: '' }
}

/** 組合回傳給渲染端的安全狀態摘要 */
export async function getGeminiAuthState(): Promise<GeminiAuthState> {
  const cfg = await loadConfig()
  const resolved = resolveEffectiveApiKey(cfg)
  return {
    ready: Boolean(resolved.apiKey),
    keySource: resolved.source,
    apiKeyHint: maskSecret(resolved.apiKey, 7, 4),
    model: normalizeModel(cfg.model),
  }
}

/** 儲存自訂 DeepSeek API Key */
export async function saveGeminiApiKey(apiKey: string): Promise<GeminiActionResult> {
  const trimmed = apiKey.trim()
  if (!trimmed) {
    return { ok: false, error: '請輸入有效的 DeepSeek API Key', state: await getGeminiAuthState() }
  }
  const cfg = await loadConfig()
  await saveConfig({
    ...cfg,
    customApiKeyCipher: encryptSecret(trimmed),
  })
  return { ok: true, state: await getGeminiAuthState() }
}

/** 清除自訂金鑰並還原為內建預設 DeepSeek API Key */
export async function resetToBuiltinApiKey(): Promise<GeminiActionResult> {
  const cfg = await loadConfig()
  await saveConfig({
    ...cfg,
    customApiKeyCipher: undefined,
  })
  return { ok: true, state: await getGeminiAuthState() }
}

export async function setGeminiModel(model: GeminiModelId): Promise<GeminiActionResult> {
  const trimmed = model.trim()
  if (!trimmed) {
    return { ok: false, error: '模型名稱不可為空', state: await getGeminiAuthState() }
  }
  const cfg = await loadConfig()
  await saveConfig({ ...cfg, model: normalizeModel(trimmed) })
  return { ok: true, state: await getGeminiAuthState() }
}

/** 取得目前可用於呼叫 DeepSeek API 的有效憑證與模型 */
export async function getActiveGeminiCredentials(): Promise<ActiveAiCredentials> {
  const cfg = await loadConfig()
  const resolved = resolveEffectiveApiKey(cfg)
  if (!resolved.apiKey) {
    throw new Error('尚未設定 DeepSeek API Key。')
  }
  return {
    model: normalizeModel(cfg.model),
    apiKey: resolved.apiKey,
  }
}
