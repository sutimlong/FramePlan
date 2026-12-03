import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { FolderKanban, LayoutDashboard, Loader2, LogOut, Users } from 'lucide-react'
import { signOut, useAuth } from '@/lib/auth'
import { errorText, supabase, supabaseConfigured } from '@/lib/supabase'
import { cx } from '@/lib/utils'
import { useProjectStore } from '@/store/useProjectStore'
import { isAdmin } from './api'
import { go, useAdminRoute } from './router'
import { OverviewPage } from './pages/OverviewPage'
import { UsersPage } from './pages/UsersPage'
import { UserDetailPage } from './pages/UserDetailPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { ProjectDetailPage } from './pages/ProjectDetailPage'

function AdminLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.auth.signInWithPassword({ email, password })
    if (err) setError(/invalid login credentials/i.test(err.message) ? 'Email 或密碼錯誤' : errorText(err))
    setBusy(false)
  }

  return (
    <div className="auth-page">
      <form className="auth-card card" onSubmit={(e) => void submit(e)}>
        <div className="auth-brand brand">FramePlan</div>
        <p className="muted auth-tagline">管理後台</p>
        <label className="field">
          <span className="field-label">管理員 Email</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">密碼</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <div className="auth-error">{error}</div>}
        <button type="submit" className="btn primary auth-submit" disabled={busy}>
          {busy && <Loader2 size={14} className="spin" />} 登入
        </button>
      </form>
    </div>
  )
}

const NAV = [
  { path: '/', label: '總覽', icon: <LayoutDashboard size={16} />, match: ['overview'] },
  { path: '/users', label: '使用者', icon: <Users size={16} />, match: ['users', 'user'] },
  { path: '/projects', label: '專案', icon: <FolderKanban size={16} />, match: ['projects', 'project'] },
]

/** 匯出等共用功能透過 store 的 toast 回報結果 */
function Toast() {
  const toast = useProjectStore((s) => s.toast)
  const clear = useProjectStore((s) => s.clearToast)
  useEffect(() => {
    if (!toast || toast.kind === 'progress') return
    const t = setTimeout(clear, 3500)
    return () => clearTimeout(t)
  }, [toast, clear])
  if (!toast) return null
  return (
    <div className={`toast ${toast.kind}`} onClick={clear}>
      {toast.kind === 'progress' && <Loader2 size={13} className="spin" />}
      {toast.text}
    </div>
  )
}

function AdminLayout({ email }: { email: string }) {
  const route = useAdminRoute()
  return (
    <div className="adm">
      <nav className="adm-nav">
        <div className="brand adm-brand">
          FramePlan <span className="adm-brand-sub">後台</span>
        </div>
        {NAV.map((n) => (
          <button
            key={n.path}
            className={cx('nav-item', n.match.includes(route.name) && 'active')}
            onClick={() => go(n.path)}
          >
            {n.icon}
            {n.label}
          </button>
        ))}
        <div className="adm-account">
          <span className="muted">{email}</span>
          <button className="btn small" onClick={() => void signOut()}>
            <LogOut size={13} /> 登出
          </button>
        </div>
      </nav>
      <main className="adm-main">
        {route.name === 'overview' && <OverviewPage />}
        {route.name === 'users' && <UsersPage />}
        {route.name === 'user' && <UserDetailPage key={route.id} id={route.id} />}
        {route.name === 'projects' && <ProjectsPage />}
        {route.name === 'project' && <ProjectDetailPage key={route.id} id={route.id} />}
      </main>
      <Toast />
    </div>
  )
}

export default function AdminApp() {
  const auth = useAuth()
  const userId = auth.session?.user.id
  const [admin, setAdmin] = useState<boolean | null>(null)

  // 登入後確認是不是管理員；不是就只顯示說明，不載入任何資料
  useEffect(() => {
    setAdmin(null)
    if (!userId) return
    let cancelled = false
    isAdmin()
      .then((ok) => !cancelled && setAdmin(ok))
      .catch(() => !cancelled && setAdmin(false))
    return () => {
      cancelled = true
    }
  }, [userId])

  if (!supabaseConfigured) {
    return (
      <div className="center-page">
        <p>後台尚未設定資料庫連線（VITE_SUPABASE_URL、VITE_SUPABASE_PUBLISHABLE_KEY）。</p>
      </div>
    )
  }
  if (auth.loading || (auth.session && admin === null)) {
    return (
      <div className="center-page">
        <Loader2 size={20} className="spin" />
      </div>
    )
  }
  if (!auth.session) return <AdminLogin />
  if (!admin) {
    return (
      <div className="center-page">
        <p>這個帳號（{auth.session.user.email}）沒有管理員權限。</p>
        <button className="btn" onClick={() => void signOut()}>
          換一個帳號登入
        </button>
      </div>
    )
  }
  return <AdminLayout email={auth.session.user.email ?? ''} />
}
