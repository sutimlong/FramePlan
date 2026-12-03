import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Download, Link2Off, Loader2, Trash2 } from 'lucide-react'
import { exportSchedFile } from '@/lib/fileActions'
import { errorText } from '@/lib/supabase'
import { parseSchedDocument } from '@/lib/validateSched'
import { useProjectStore } from '@/store/useProjectStore'
import type { PrintScope } from '@/store/useProjectStore'
import { CallsheetPrintView } from '@/components/print/CallsheetPrintView'
import { deleteProject, disableSharing, formatBytes, formatDateTime, getProject, type AdminProjectDetail } from '../api'
import { ErrorBox, Loading } from '../common'
import { go } from '../router'

/** 單一專案：基本資料、成員、管理動作，以及完整的通告表（唯讀） */
export function ProjectDetailPage({ id }: { id: string }) {
  const [project, setProject] = useState<AdminProjectDetail | null>(null)
  const [docError, setDocError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const scope = useProjectStore((s) => s.printScope)
  const setScope = useProjectStore((s) => s.setPrintScope)
  const days = useProjectStore((s) => s.doc.days)
  const currentDayId = useProjectStore((s) => s.currentDayId)
  const setCurrentDay = useProjectStore((s) => s.setCurrentDay)

  const load = useCallback(async () => {
    try {
      const p = await getProject(id)
      setProject(p)
      // 把文件載入共用的 store（唯讀），沿用網站的通告表版面顯示
      const parsed = parseSchedDocument(p.doc)
      if (parsed.ok) {
        useProjectStore.getState().loadDocument(parsed.doc, {
          projectId: p.id,
          version: p.version,
          isOwner: false,
          shareToken: p.shareToken,
          readOnly: true,
        })
        setDocError(null)
      } else {
        setDocError(parsed.error)
      }
    } catch (err) {
      setError(errorText(err))
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  if (error && !project) return <ErrorBox text={error} />
  if (!project) return <Loading />

  const owner = project.members.find((m) => m.role === 'owner')
  const docBytes = new Blob([JSON.stringify(project.doc)]).size

  const turnOffSharing = () => {
    if (!window.confirm('確定要關閉這個專案的唯讀分享嗎？已發出的連結與 PDF 上的 QR code 會立即失效。')) return
    void run('share', async () => {
      await disableSharing(project.id)
      await load()
    })
  }

  const remove = () => {
    if (
      !window.confirm(
        `確定要刪除「${project.name || '未命名專案'}」嗎？\n\n所有成員（${project.members.length} 人）都會失去這個專案，分鏡圖也會一併刪除，無法復原。`,
      )
    )
      return
    void run('delete', async () => {
      await deleteProject(project.id)
      go('/projects')
    })
  }

  return (
    <div className="adm-page">
      <button className="btn small adm-back" onClick={() => go('/projects')}>
        <ArrowLeft size={13} /> 專案清單
      </button>
      <div className="adm-head">
        <h1>{project.name || '未命名專案'}</h1>
        <div className="card-actions">
          <button className="btn small" disabled={busy !== null || !!docError} onClick={() => void exportSchedFile()}>
            <Download size={13} /> 匯出 .sched
          </button>
          {project.shareToken && (
            <button className="btn small" disabled={busy !== null} onClick={turnOffSharing}>
              {busy === 'share' ? <Loader2 size={13} className="spin" /> : <Link2Off size={13} />} 關閉分享
            </button>
          )}
          <button className="btn small adm-danger" disabled={busy !== null} onClick={remove}>
            {busy === 'delete' ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />} 刪除專案
          </button>
        </div>
      </div>
      {error && <ErrorBox text={error} />}

      <section className="card">
        <div className="card-body adm-info">
          <div>
            <span className="muted">專案 ID</span>
            <code>{project.id}</code>
          </div>
          <div>
            <span className="muted">擁有者</span>
            {owner ? (
              <button className="link-btn" onClick={() => go(`/users/${owner.userId}`)}>
                {owner.email}
              </button>
            ) : (
              '—'
            )}
          </div>
          <div>
            <span className="muted">建立時間</span>
            {formatDateTime(project.createdAt)}
          </div>
          <div>
            <span className="muted">最後更新</span>
            {formatDateTime(project.updatedAt)}（第 {project.version} 版）
          </div>
          <div>
            <span className="muted">文件大小</span>
            {formatBytes(docBytes)}
          </div>
          <div>
            <span className="muted">唯讀分享</span>
            {project.shareToken ? '已開啟' : '未開啟'}
          </div>
        </div>
      </section>

      <h2 className="adm-section-title">成員（{project.members.length}）</h2>
      <div className="card adm-table-wrap">
        <table className="adm-table">
          <tbody>
            {project.members.map((m) => (
              <tr key={m.userId} className="clickable" onClick={() => go(`/users/${m.userId}`)}>
                <td>{m.email}</td>
                <td className="muted">{m.role === 'owner' ? '擁有者' : '可編輯'}</td>
              </tr>
            ))}
            {project.invites.map((email) => (
              <tr key={email}>
                <td>{email}</td>
                <td className="muted">等待註冊</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="adm-section-title">通告表內容</h2>
      {docError ? (
        <ErrorBox text={`無法顯示通告表：${docError}`} />
      ) : (
        <>
          <div className="preview-bar">
            <span>顯示範圍：</span>
            {(['all', 'day'] as PrintScope[]).map((s) => (
              <button key={s} className={`chip ${scope === s ? 'on' : ''}`} onClick={() => setScope(s)}>
                {s === 'all' ? '全部天數' : '單日'}
              </button>
            ))}
            {scope === 'day' && (
              <select value={currentDayId} onChange={(e) => setCurrentDay(e.target.value)} className="adm-day-select">
                {days.map((d, i) => (
                  <option key={d.id} value={d.id}>
                    第 {i + 1} 天{d.date ? `（${d.date}）` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="preview-wrap adm-preview">
            <CallsheetPrintView />
          </div>
        </>
      )}
    </div>
  )
}
