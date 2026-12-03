import { create } from 'zustand'
import {
  GEMINI_MODELS,
  type GeminiActionResult,
  type GeminiAuthState,
  type GeminiHistoryTurn,
  type GeminiModelId,
  type GeminiOperation,
} from '@shared/gemini-types'
import type { SchedDocument } from '@shared/schema'
import { serializeDocumentForGemini } from '@/lib/geminiContext'
import { applyGeminiOperations, type GeminiChangeItem } from '@/lib/geminiMutations'
import { uid } from '@/lib/utils'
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

const DEFAULT_AUTH_STATE: GeminiAuthState = {
  ready: true,
  keySource: 'builtin',
  apiKeyHint: undefined,
  model: GEMINI_MODELS[0].id,
}

interface GeminiStoreState {
  panelOpen: boolean
  settingsOpen: boolean
  auth: GeminiAuthState
  authError: string | null
  sending: boolean
  messages: GeminiUiMessage[]

  setPanelOpen: (open: boolean) => void
  togglePanel: () => void
  setSettingsOpen: (open: boolean) => void
  clearAuthError: () => void

  refreshAuth: () => Promise<void>
  resetToBuiltinKey: () => Promise<void>
  saveApiKey: (apiKey: string) => Promise<GeminiActionResult>
  setModel: (model: GeminiModelId) => Promise<void>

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
  settingsOpen: false,
  auth: DEFAULT_AUTH_STATE,
  authError: null,
  sending: false,
  messages: [],

  setPanelOpen: (panelOpen) => set({ panelOpen }),
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  clearAuthError: () => set({ authError: null }),

  refreshAuth: async () => {
    const api = window.electronAPI
    if (!api) return
    const auth = await api.geminiGetAuthState()
    set({ auth })
  },

  resetToBuiltinKey: async () => {
    const api = window.electronAPI
    if (!api) return
    const res = await api.geminiSignOut()
    if (res.ok) {
      set({ auth: res.state, authError: null })
      useProjectStore.getState().showToast('info', '已還原使用內建預設 DeepSeek API Key')
    }
  },

  saveApiKey: async (apiKey) => {
    const api = window.electronAPI
    if (!api) return { ok: false, error: '目前不在桌面應用程式環境中' }
    const res = await api.geminiSaveApiKey(apiKey)
    if (res.ok) {
      set({ auth: res.state, authError: null, settingsOpen: false })
      useProjectStore.getState().showToast('info', '已更新 DeepSeek API Key')
    } else {
      set({ authError: res.error, ...(res.state ? { auth: res.state } : {}) })
    }
    return res
  },

  setModel: async (model) => {
    const api = window.electronAPI
    if (!api) return
    const res = await api.geminiSetModel(model)
    if (res.ok) set({ auth: res.state })
  },

  sendMessage: async (userText) => {
    const trimmed = userText.trim()
    if (!trimmed || get().sending) return
    const api = window.electronAPI
    if (!api) return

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

    const res = await api.geminiChat({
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
