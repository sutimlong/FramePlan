import { AlertTriangle, Check, RotateCcw, Sparkles, X } from 'lucide-react'
import type { GeminiProposal } from '@/store/useGeminiStore'

interface Props {
  proposal: GeminiProposal
  onConfirm: () => void
  onDismiss: () => void
  onUndo: () => void
}

export function GeminiProposalCard({ proposal, onConfirm, onDismiss, onUndo }: Props) {
  const { changes, warnings, status, undoSnapshot } = proposal

  return (
    <div className={`gemini-proposal status-${status}`}>
      <div className="gemini-proposal-head">
        <span className="gemini-proposal-title">
          <Sparkles size={13} />
          {status === 'pending' && `變更預覽（共 ${changes.length} 項）`}
          {status === 'applied' && `已套用 ${changes.length} 項變更`}
          {status === 'dismissed' && '已略過此變更預覽'}
          {status === 'undone' && '已復原此變更'}
        </span>
        {status === 'applied' && undoSnapshot && (
          <button type="button" className="btn small" onClick={onUndo} title="還原套用前的通告表狀態">
            <RotateCcw size={12} /> 復原
          </button>
        )}
      </div>

      {changes.length > 0 && (
        <ul className="gemini-change-list">
          {changes.map((c, idx) => (
            <li key={idx}>
              <span className="gemini-change-tag">{c.category}</span>
              <span className="gemini-change-text">{c.summary}</span>
            </li>
          ))}
        </ul>
      )}

      {warnings.length > 0 && (
        <div className="gemini-warnings">
          {warnings.map((w, idx) => (
            <p key={idx}>
              <AlertTriangle size={12} /> {w}
            </p>
          ))}
        </div>
      )}

      {status === 'pending' && (
        <div className="gemini-proposal-actions">
          <button type="button" className="btn primary small" onClick={onConfirm}>
            <Check size={13} /> 確認套用（{changes.length}）
          </button>
          <button type="button" className="btn small" onClick={onDismiss}>
            <X size={13} /> 略過
          </button>
        </div>
      )}
    </div>
  )
}

