import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Minimize2, Send, Settings, Trash2 } from 'lucide-react'
import { GEMINI_MODELS } from '@shared/gemini-types'
import { useGeminiStore } from '@/store/useGeminiStore'
import { GeminiAuthView } from './GeminiAuthView'
import { GeminiSparkIcon } from './GeminiIcon'
import { GeminiProposalCard } from './GeminiProposalCard'

const QUICK_PROMPTS = [
  '幫我把專案名稱改為《夏日午後》，新增導演與製片資訊',
  '在今天早上 08:00 新增第 1 場（內景、日戲），12:00 加午餐休息',
  '幫我新增三位主要演員並設定今天 07:00 到場、07:30 梳化',
  '幫我檢查目前的行程表與車表有沒有時間衝突或遺漏欄位',
]

export function GeminiWidget() {
  const panelOpen = useGeminiStore((s) => s.panelOpen)
  const settingsOpen = useGeminiStore((s) => s.settingsOpen)
  const auth = useGeminiStore((s) => s.auth)
  const sending = useGeminiStore((s) => s.sending)
  const messages = useGeminiStore((s) => s.messages)

  const togglePanel = useGeminiStore((s) => s.togglePanel)
  const setPanelOpen = useGeminiStore((s) => s.setPanelOpen)
  const setSettingsOpen = useGeminiStore((s) => s.setSettingsOpen)
  const setModel = useGeminiStore((s) => s.setModel)
  const sendMessage = useGeminiStore((s) => s.sendMessage)
  const confirmProposal = useGeminiStore((s) => s.confirmProposal)
  const dismissProposal = useGeminiStore((s) => s.dismissProposal)
  const undoProposal = useGeminiStore((s) => s.undoProposal)
  const clearMessages = useGeminiStore((s) => s.clearMessages)

  const [input, setInput] = useState('')
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const pendingCount = messages.filter((m) => m.proposal?.status === 'pending').length
  const showSettingsScreen = !auth.ready || settingsOpen

  useEffect(() => {
    if (!panelOpen || showSettingsScreen) return
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, sending, panelOpen, showSettingsScreen])

  const handleSubmit = () => {
    const text = input.trim()
    if (!text || sending) return
    setInput('')
    void sendMessage(text)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // 保護中文輸入法（注音／倉頡／拼音）選字按 Enter 時不會誤送出訊息
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <>
      <AnimatePresence>
        {panelOpen && (
          <motion.aside
            className="gemini-panel"
            aria-label="AI 製片助手"
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.18 }}
          >
            <header className="gemini-head">
              <div className="gemini-head-title">
                <GeminiSparkIcon size={18} />
                <span>AI 製片助手（DeepSeek）</span>
              </div>

              <div className="gemini-head-controls">
                {!showSettingsScreen && (
                  <select
                    className="gemini-model-select"
                    value={auth.model}
                    onChange={(e) => void setModel(e.target.value)}
                    title="切換 DeepSeek 模型"
                  >
                    {GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}

                {!showSettingsScreen && messages.length > 0 && (
                  <button
                    type="button"
                    className="icon-btn"
                    title="清空對話紀錄"
                    onClick={clearMessages}
                  >
                    <Trash2 size={15} />
                  </button>
                )}

                <button
                  type="button"
                  className={`icon-btn ${settingsOpen ? 'active' : ''}`}
                  title="API 金鑰設定"
                  onClick={() => setSettingsOpen(!settingsOpen)}
                >
                  <Settings size={15} />
                </button>

                <button
                  type="button"
                  className="icon-btn"
                  title="收合視窗"
                  onClick={() => setPanelOpen(false)}
                >
                  <Minimize2 size={15} />
                </button>
              </div>
            </header>

            {showSettingsScreen ? (
              <div className="gemini-body">
                <GeminiAuthView />
              </div>
            ) : (
              <>
                <div className="gemini-messages" ref={scrollRef}>
                  {messages.length === 0 ? (
                    <div className="gemini-welcome">
                      <div className="gemini-welcome-icon">
                        <GeminiSparkIcon size={28} />
                      </div>
                      <h4>透過自然語言直接編輯整份通告表</h4>
                      <p className="muted">
                        已直接連通 DeepSeek AI。您可以要求新增或修改專案資訊、拍攝日、場次行程、演員與人員通告、車表與備註；所有變更皆會先列出預覽，經您確認後才套用。
                      </p>
                      <div className="gemini-suggestions">
                        {QUICK_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            className="gemini-suggestion-chip"
                            onClick={() => void sendMessage(prompt)}
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`gemini-msg ${m.role} ${m.isError ? 'error' : ''}`}
                      >
                        <div className="gemini-bubble">{m.text}</div>
                        {m.proposal && (
                          <GeminiProposalCard
                            proposal={m.proposal}
                            onConfirm={() => confirmProposal(m.id)}
                            onDismiss={() => dismissProposal(m.id)}
                            onUndo={() => undoProposal(m.id)}
                          />
                        )}
                      </div>
                    ))
                  )}

                  {sending && (
                    <div className="gemini-msg assistant">
                      <div className="gemini-bubble thinking">
                        <Loader2 size={14} className="spin" />
                        <span>DeepSeek 正在分析通告表並準備回應…</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="gemini-composer">
                  <textarea
                    rows={2}
                    placeholder="輸入指令（例如：把今天第 2 場改到 14:00 並加入演員阿哲）… Enter 送出，Shift+Enter 換行"
                    value={input}
                    disabled={sending}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                  <button
                    type="button"
                    className="btn primary gemini-send-btn"
                    disabled={sending || !input.trim()}
                    onClick={handleSubmit}
                    title="送出訊息"
                  >
                    <Send size={15} />
                  </button>
                </div>
              </>
            )}
          </motion.aside>
        )}
      </AnimatePresence>

      <button
        type="button"
        className={`gemini-fab ${panelOpen ? 'active' : ''}`}
        onClick={togglePanel}
        title="開啟 AI 製片助手"
        aria-label="AI 製片助手"
      >
        <GeminiSparkIcon size={24} />
        {auth.ready && <span className="gemini-fab-status" title="DeepSeek AI 已就緒" />}
        {!panelOpen && pendingCount > 0 && (
          <span className="gemini-fab-badge">{pendingCount}</span>
        )}
      </button>
    </>
  )
}
