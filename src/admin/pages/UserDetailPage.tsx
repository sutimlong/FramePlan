import { useCallback, useMemo, useState } from 'react'
import { ArrowLeft, Ban, Loader2, RotateCcw, Trash2 } from 'lucide-react'
import { errorText } from '@/lib/supabase'
import {
  deleteUser,
  formatBytes,
  formatDateTime,
  formatRelative,
  isBanned,
  listProjects,
  listUsers,
  setUserBanned,
} from '../api'
import { ErrorBox, Loading, UserStatus, useLoad } from '../common'
import { go } from '../router'
import { ProjectTable } from './ProjectsPage'

export function UserDetailPage({ id }: { id: string }) {
  // 在線狀態會變，和使用者清單一樣每 30 秒更新
  const users = useLoad(listUsers, 30_000)
  const projects = useLoad(listProjects)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const user = users.data?.find((u) => u.id === id)
  const owned = useMemo(() => (projects.data ?? []).filter((p) => p.owner_id === id), [projects.data, id])
  const joined = useMemo(
    () => (projects.data ?? []).filter((p) => p.owner_id !== id && p.member_ids.includes(id)),
    [projects.data, id],
  )

  const run = useCallback(
    async (label: string, fn: () => Promise<void>) => {
      setBusy(label)
      setError(null)
      try {
        await fn()
      } catch (err) {
        setError(errorText(err))
      } finally {
        setBusy(null)
      }
    },
    [],
  )

  if (users.error) return <ErrorBox text={users.error} />
  if (!users.data) return <Loading />
  if (!user) {
    return (
      <div className="adm-page">
        <p>找不到這個使用者，可能已被刪除。</p>
        <button className="btn" onClick={() => go('/users')}>
          回到使用者清單
        </button>
      </div>
    )
  }

  const banned = isBanned(user.banned_until)

  const toggleBan = () => {
    const message = banned
      ? `確定要恢復 ${user.email} 的帳號嗎？`
      : `確定要停用 ${user.email} 嗎？\n\n停用後無法登入；目前已登入的工作階段最晚約 1 小時內失效。專案資料會保留。`
    if (!window.confirm(message)) return
    void run('ban', async () => {
      await setUserBanned(user.id, !banned)
      await users.reload()
    })
  }

  const remove = () => {
    const typed = window.prompt(
      `刪除後無法復原：會刪除這個帳號、他擁有的 ${owned.length} 個專案（其他成員也會失去這些專案）與分鏡圖。\n\n請輸入對方的 Email 確認：`,
    )
    if (typed === null) return
    if (typed.trim().toLowerCase() !== user.email.toLowerCase()) {
      setError('輸入的 Email 不符，沒有刪除')
      return
    }
    void run('delete', async () => {
      await deleteUser(user.id)
      go('/users')
    })
  }

  return (
    <div className="adm-page">
      <button className="btn small adm-back" onClick={() => go('/users')}>
        <ArrowLeft size={13} /> 使用者清單
      </button>
      <div className="adm-head">
        <h1>
          {user.email} <UserStatus user={user} />
          {user.is_admin && <span className="tag adm-tag">管理員</span>}
        </h1>
        {!user.is_admin && (
          <div className="card-actions">
            <button className="btn small" disabled={busy !== null} onClick={toggleBan}>
              {busy === 'ban' ? (
                <Loader2 size={13} className="spin" />
              ) : banned ? (
                <RotateCcw size={13} />
              ) : (
                <Ban size={13} />
              )}{' '}
              {banned ? '恢復帳號' : '停用帳號'}
            </button>
            <button className="btn small adm-danger" disabled={busy !== null} onClick={remove}>
              {busy === 'delete' ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />} 刪除使用者
            </button>
          </div>
        )}
      </div>
      {error && <ErrorBox text={error} />}

      <section className="card">
        <div className="card-body adm-info">
          <div>
            <span className="muted">姓名</span>
            {user.profile?.full_name || '—'}
          </div>
          <div>
            <span className="muted">電話</span>
            {user.profile?.phone || '—'}
          </div>
          <div>
            <span className="muted">所在地</span>
            {[user.profile?.country, user.profile?.city].filter(Boolean).join(' ') || '—'}
          </div>
          <div>
            <span className="muted">使用者 ID</span>
            <code>{user.id}</code>
          </div>
          <div>
            <span className="muted">註冊時間</span>
            {formatDateTime(user.created_at)}
          </div>
          <div>
            <span className="muted">Email 驗證</span>
            {user.email_confirmed_at ? formatDateTime(user.email_confirmed_at) : '尚未驗證'}
          </div>
          <div>
            <span className="muted">最後登入</span>
            {formatDateTime(user.last_sign_in_at)}
          </div>
          <div>
            <span className="muted">最後活動</span>
            {formatRelative(user.last_seen_at)}
          </div>
          <div>
            <span className="muted">停用至</span>
            {banned ? formatDateTime(user.banned_until) : '—'}
          </div>
          <div>
            <span className="muted">擁有的專案大小</span>
            {formatBytes(user.doc_bytes)}（文件）＋ {formatBytes(user.storage_bytes)}（分鏡圖）
          </div>
        </div>
      </section>

      <h2 className="adm-section-title">擁有的專案（{owned.length}）</h2>
      {projects.data ? <ProjectTable rows={owned} showOwner={false} /> : <Loading />}

      <h2 className="adm-section-title">參與的他人專案（{joined.length}）</h2>
      {projects.data ? <ProjectTable rows={joined} /> : <Loading />}
    </div>
  )
}
