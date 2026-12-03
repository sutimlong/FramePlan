import { useCallback, useEffect, useRef, useState } from 'react'
import { FilePlus2, FolderOpen, Link2, Loader2, LogOut, Trash2, Users } from 'lucide-react'
import { signOut } from '@/lib/auth'
import { getAppName } from '@/lib/appInfo'
import { createProject, deleteProject, importSchedFile, listProjects, removeMember, type ProjectSummary } from '@/lib/cloud'
import { confirmAction } from '@/lib/confirm'
import { navigate, projectPath } from '@/lib/router'
import { errorText } from '@/lib/supabase'

function formatTime(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function ProjectsPage({ email, userId }: { email: string; userId: string }) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    try {
      setProjects(await listProjects())
      setError(null)
    } catch (err) {
      setError(`無法讀取專案清單：${errorText(err)}`)
      setProjects([])
    }
  }, [])

  useEffect(() => {
    void refresh()
    // 切回這個分頁時重新整理：別人剛把你加進專案，不用手動重新載入
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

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

  const create = () => run('create', async () => navigate(projectPath(await createProject())))

  const importFile = (file: File | undefined) => {
    if (!file) return
    void run('import', async () => navigate(projectPath(await importSchedFile(file))))
  }

  const remove = async (p: ProjectSummary) => {
    const owner = p.role === 'owner'
    const ok = await confirmAction({
      message: owner ? `確定要刪除「${p.name || '未命名專案'}」嗎？` : `確定要退出「${p.name || '未命名專案'}」嗎？`,
      detail: owner ? '所有成員都會失去這個專案，分鏡圖也會一併刪除，無法復原。' : '退出後需要擁有者重新邀請才能再加入。',
      danger: true,
    })
    if (!ok) return
    await run(p.id, async () => {
      if (owner) await deleteProject(p.id)
      else await removeMember(p.id, userId)
      await refresh()
    })
  }

  return (
    <div className="projects-page">
      <header className="projects-head">
        <div className="brand">{getAppName()}</div>
        <div className="projects-account">
          <span className="muted">{email}</span>
          <button className="btn small" onClick={() => void signOut()}>
            <LogOut size={13} /> 登出
          </button>
        </div>
      </header>

      <main className="projects-main">
        <div className="projects-toolbar">
          <h1>我的專案</h1>
          <div className="card-actions">
            <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
              {busy === 'import' ? <Loader2 size={15} className="spin" /> : <FolderOpen size={15} />} 匯入 .sched
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".sched,application/json"
              hidden
              onChange={(e) => {
                importFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <button className="btn primary" onClick={() => void create()} disabled={busy !== null}>
              {busy === 'create' ? <Loader2 size={15} className="spin" /> : <FilePlus2 size={15} />} 新增專案
            </button>
          </div>
        </div>

        {error && <div className="auth-error">{error}</div>}

        {projects === null ? (
          <div className="projects-empty">
            <Loader2 size={18} className="spin" />
          </div>
        ) : projects.length === 0 ? (
          <div className="projects-empty card">
            <p>還沒有任何專案。</p>
            <p className="muted">按「新增專案」開始，或匯入桌面版的 .sched 檔。</p>
          </div>
        ) : (
          <ul className="projects-list">
            {projects.map((p) => (
              <li key={p.id} className="project-row card">
                <button className="project-open" onClick={() => navigate(projectPath(p.id))}>
                  <strong>{p.name || '未命名專案'}</strong>
                  <span className="muted">最後更新 {formatTime(p.updatedAt)}</span>
                </button>
                <div className="project-tags">
                  {p.role === 'editor' && (
                    <span className="tag" title="別人邀請你共同編輯">
                      <Users size={11} /> 共同編輯
                    </span>
                  )}
                  {p.shared && (
                    <span className="tag" title="已開啟唯讀分享連結">
                      <Link2 size={11} /> 已分享
                    </span>
                  )}
                </div>
                <button
                  className="icon-btn danger"
                  title={p.role === 'owner' ? '刪除專案' : '退出專案'}
                  disabled={busy !== null}
                  onClick={() => void remove(p)}
                >
                  {busy === p.id ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
