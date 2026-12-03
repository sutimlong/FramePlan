import { useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, Download, FileText, Loader2, Share2 } from 'lucide-react'
import { saveNow, useCollaborators } from '@/lib/cloud'
import { exportPdf, exportSchedFile } from '@/lib/fileActions'
import { navigate } from '@/lib/router'
import { useProjectStore } from '@/store/useProjectStore'
import { ShareDialog } from '../cloud/ShareDialog'

/** 存檔狀態：自動存檔，這裡只顯示目前進度 */
function SaveStatus() {
  const dirty = useProjectStore((s) => s.dirty)
  const saving = useProjectStore((s) => s.saving)
  const conflict = useProjectStore((s) => s.conflict)
  if (conflict)
    return (
      <span className="save-status warn">
        <AlertTriangle size={12} /> 版本衝突
      </span>
    )
  if (saving)
    return (
      <span className="save-status">
        <Loader2 size={12} className="spin" /> 儲存中…
      </span>
    )
  if (dirty)
    return (
      <button className="save-status link-btn" title="立即儲存（⌘S）" onClick={() => void saveNow()}>
        尚未儲存
      </button>
    )
  return (
    <span className="save-status ok">
      <Check size={12} /> 已儲存到雲端
    </span>
  )
}

/** 同時開著這個專案的其他成員（取 Email 第一個字當頭像） */
function Collaborators() {
  const online = useCollaborators((s) => s.online)
  if (online.length === 0) return null
  return (
    <div className="collaborators" title={`也在編輯：${online.map((c) => c.email).join('、')}`}>
      {online.slice(0, 4).map((c) => (
        <span key={c.userId} className="avatar">
          {(c.email[0] ?? '?').toUpperCase()}
        </span>
      ))}
      {online.length > 4 && <span className="avatar more">+{online.length - 4}</span>}
    </div>
  )
}

export function TopBar() {
  const name = useProjectStore((s) => s.doc.project.projectName)
  const [shareOpen, setShareOpen] = useState(false)

  // 離開前先把未存的變更存上去
  const backToProjects = async () => {
    await saveNow()
    navigate('/')
  }

  return (
    <div className="toolbar">
      <div className="toolbar-name">
        <button className="icon-btn" title="回到專案清單" onClick={() => void backToProjects()}>
          <ArrowLeft size={16} />
        </button>
        <span className="toolbar-title">{name || '未命名專案'}</span>
        <SaveStatus />
        <Collaborators />
      </div>
      <div className="toolbar-actions">
        <button className="btn" onClick={() => setShareOpen(true)}>
          <Share2 size={15} /> 共用
        </button>
        <button className="btn" onClick={() => void exportSchedFile()} title="下載 .sched 檔備份（含分鏡圖）">
          <Download size={15} /> 匯出 .sched
        </button>
        <button className="btn primary" onClick={() => void exportPdf()} title="⌘P">
          <FileText size={15} /> 匯出 PDF
        </button>
      </div>
      {shareOpen && <ShareDialog onClose={() => setShareOpen(false)} />}
    </div>
  )
}
