import { useState } from 'react'
import type { FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { getAppName } from '@/lib/appInfo'
import { errorText, supabase } from '@/lib/supabase'

type Mode = 'signin' | 'signup' | 'reset' | 'newPassword'

const MIN_PASSWORD = 8

/** Supabase Auth 的英文錯誤轉成中文 */
function authErrorText(err: unknown): string {
  const msg = errorText(err)
  if (/invalid login credentials/i.test(msg)) return 'Email 或密碼錯誤'
  if (/banned/i.test(msg)) return '這個帳號已被停用，請聯絡網站管理員'
  if (/email not confirmed/i.test(msg)) return '還沒完成 Email 驗證，請到信箱點驗證連結'
  if (/already registered|already been registered/i.test(msg)) return '這個 Email 已經註冊過，請直接登入'
  if (/rate limit|too many/i.test(msg)) return '操作太頻繁，請稍後再試'
  if (/password should be at least/i.test(msg)) return `密碼至少需要 ${MIN_PASSWORD} 個字元`
  if (/same.*password|different from the old/i.test(msg)) return '新密碼不能和舊密碼相同'
  return msg
}

const TITLES: Record<Mode, string> = {
  signin: '登入',
  signup: '建立帳號',
  reset: '忘記密碼',
  newPassword: '設定新密碼',
}

export function AuthPage({ recovering = false, onRecovered }: { recovering?: boolean; onRecovered?: () => void }) {
  const [mode, setMode] = useState<Mode>(recovering ? 'newPassword' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const switchMode = (m: Mode) => {
    setMode(m)
    setError(null)
    setNotice(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if ((mode === 'signup' || mode === 'newPassword') && password.length < MIN_PASSWORD) {
      setError(`密碼至少需要 ${MIN_PASSWORD} 個字元`)
      return
    }
    setBusy(true)
    try {
      const redirectTo = window.location.origin
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password })
        if (err) throw err
      } else if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectTo },
        })
        if (err) throw err
        // 需要 Email 驗證時不會直接登入
        if (!data.session) setNotice(`驗證信已寄到 ${email}，點信中的連結完成註冊後即可登入。`)
      } else if (mode === 'reset') {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
        if (err) throw err
        setNotice(`重設密碼的連結已寄到 ${email}。`)
      } else {
        const { error: err } = await supabase.auth.updateUser({ password })
        if (err) throw err
        onRecovered?.()
      }
    } catch (err) {
      setError(authErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card card" onSubmit={(e) => void submit(e)}>
        <div className="auth-brand brand">{getAppName()}</div>
        <p className="muted auth-tagline">影視通告表與拍攝行程製作工具</p>
        <h2>{TITLES[mode]}</h2>

        {mode !== 'newPassword' && (
          <label className="field">
            <span className="field-label">Email</span>
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {mode !== 'reset' && (
          <label className="field">
            <span className="field-label">{mode === 'newPassword' ? '新密碼' : '密碼'}</span>
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'signin' ? undefined : MIN_PASSWORD}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}

        {error && <div className="auth-error">{error}</div>}
        {notice && <div className="auth-notice">{notice}</div>}

        <button type="submit" className="btn primary auth-submit" disabled={busy}>
          {busy && <Loader2 size={14} className="spin" />}
          {mode === 'signin' ? '登入' : mode === 'signup' ? '註冊' : mode === 'reset' ? '寄送重設連結' : '更新密碼'}
        </button>

        <div className="auth-links">
          {mode === 'signin' && (
            <>
              <button type="button" className="link-btn" onClick={() => switchMode('signup')}>
                還沒有帳號？建立帳號
              </button>
              <button type="button" className="link-btn" onClick={() => switchMode('reset')}>
                忘記密碼
              </button>
            </>
          )}
          {(mode === 'signup' || mode === 'reset') && (
            <button type="button" className="link-btn" onClick={() => switchMode('signin')}>
              返回登入
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
