import { useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, Download, FileText, Loader2, Share2 } from 'lucide-react'
import { collaboratorName, saveNow, useCollaborators, type Collaborator } from '@/lib/cloud'
import { exportSchedFile } from '@/lib/fileActions'
import { navigate } from '@/lib/router'
import { useProjectStore } from '@/store/useProjectStore'
import { ShareDialog } from '../cloud/ShareDialog'
import { openPdfDialog } from '../print/PdfExportDialog'
import { Avatar, SHARED_VIEWS, VIEW_LABELS } from './PresenceDots'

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

/** 同時開著這個專案的其他成員；滑鼠移上去可看到每個人正在哪一天、哪個畫面 */
function Collaborators() {
  const online = useCollaborators((s) => s.online)
  const days = useProjectStore((s) => s.doc.days)
  if (online.length === 0) return null
  const where = (c: Collaborator) => {
    const view = c.view ? (VIEW_LABELS[c.view] ?? '') : ''
    const i = days.findIndex((d) => d.id === c.dayId)
    const day = c.view && !SHARED_VIEWS.has(c.view) && i >= 0 ? `第 ${i + 1} 天・` : ''
    return view ? `${day}${view}` : '開啟中'
  }
  return (
    <div className="collaborators">
      {online.slice(0, 4).map((c) => (
        <span key={c.userId} className="collab-chip" title={`${collaboratorName(c)}（${c.email}）：${where(c)}`}>
          <Avatar c={c} />
          <span className="collab-where">{where(c)}</span>
        </span>
      ))}
      {online.length > 4 && (
        <span className="avatar more" title={online.slice(4).map((c) => `${collaboratorName(c)}（${c.email}）：${where(c)}`).join('\n')}>
          +{online.length - 4}
        </span>
      )}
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
        <button className="btn primary" onClick={openPdfDialog} title="選擇天數後匯出（⌘P）">
          <FileText size={15} /> 匯出 PDF
        </button>
      </div>
      {shareOpen && <ShareDialog onClose={() => setShareOpen(false)} />}
    </div>
  )
}
