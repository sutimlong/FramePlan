import { useState } from 'react'
import { ArrowLeft, KeyRound, RotateCcw } from 'lucide-react'
import { useGeminiStore } from '@/store/useGeminiStore'

export function GeminiAuthView() {
  const auth = useGeminiStore((s) => s.auth)
  const authError = useGeminiStore((s) => s.authError)
  const resetToBuiltinKey = useGeminiStore((s) => s.resetToBuiltinKey)
  const saveApiKey = useGeminiStore((s) => s.saveApiKey)
  const setSettingsOpen = useGeminiStore((s) => s.setSettingsOpen)

  const [apiKeyInput, setApiKeyInput] = useState('')

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await saveApiKey(apiKeyInput)
    if (res.ok) setApiKeyInput('')
  }

  return (
    <div className="gemini-auth">
      <div className="gemini-account-card">
        <div className="gemini-account-info">
          <div className="gemini-avatar fallback">
            <KeyRound size={15} />
          </div>
          <div className="gemini-account-meta">
            <strong>
              DeepSeek API（{auth.keySource === 'custom' ? '自訂金鑰' : '內建預設金鑰'}）
            </strong>
            <span>目前啟用：{auth.apiKeyHint ?? '已設定'}</span>
          </div>
        </div>
        <div className="gemini-account-actions">
          <button
            type="button"
            className="btn small"
            onClick={() => setSettingsOpen(false)}
          >
            <ArrowLeft size={13} /> 返回對話
          </button>
          {auth.keySource === 'custom' && (
            <button
              type="button"
              className="btn small"
              onClick={() => void resetToBuiltinKey()}
            >
              <RotateCcw size={13} /> 還原預設金鑰
            </button>
          )}
        </div>
      </div>

      {authError && <div className="gemini-error-banner">{authError}</div>}

      <div className="gemini-auth-section">
        <p className="muted">
          系統已直接綁定您提供的 DeepSeek API Key，打開視窗即可直接對話。若日後需要更換為其他 DeepSeek API Key，可在下方輸入並覆蓋：
        </p>

        <form className="gemini-cred-form" onSubmit={(e) => void handleSaveKey(e)}>
          <label className="field">
            <span className="field-label">更換 DeepSeek API Key</span>
            <input
              type="password"
              placeholder="sk-..."
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
            />
          </label>
          <div className="gemini-form-actions">
            <button
              type="submit"
              className="btn primary small"
              disabled={!apiKeyInput.trim()}
            >
              儲存新金鑰
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
