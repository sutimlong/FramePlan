import { useState } from 'react'
import type { FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { getAppName } from '@/lib/appInfo'
import { navigate } from '@/lib/router'
import { errorText, supabase } from '@/lib/supabase'
import { DEFAULT_CITY, DEFAULT_COUNTRY, OTHER, REGIONS, citiesOf, isValidPhone, type UserProfile } from '@/lib/regions'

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

export function AuthPage({
  recovering = false,
  onRecovered,
  initialMode = 'signin',
}: {
  recovering?: boolean
  onRecovered?: () => void
  /** 從入口網站的「開始使用」進來時直接顯示註冊表單 */
  initialMode?: 'signin' | 'signup'
}) {
  const [mode, setMode] = useState<Mode>(recovering ? 'newPassword' : initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [country, setCountry] = useState(DEFAULT_COUNTRY)
  const [city, setCity] = useState(DEFAULT_CITY)
  /** 選「其他」時自行輸入的國家／城市 */
  const [customCountry, setCustomCountry] = useState('')
  const [customCity, setCustomCity] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const switchMode = (m: Mode) => {
    setMode(m)
    setPassword2('')
    setError(null)
    setNotice(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (mode === 'signup' || mode === 'newPassword') {
      if (password.length < MIN_PASSWORD) {
        setError(`密碼至少需要 ${MIN_PASSWORD} 個字元`)
        return
      }
      if (password !== password2) {
        setError('兩次輸入的密碼不一樣，請重新確認')
        return
      }
    }
    const finalCountry = country === OTHER ? customCountry.trim() : country
    const finalCity = country === OTHER || city === OTHER ? customCity.trim() : city
    if (mode === 'signup') {
      if (!fullName.trim()) return setError('請填寫姓名')
      if (!isValidPhone(phone.trim())) return setError('電話格式不正確（數字 8～15 碼，可含 +、-、空白）')
      if (!finalCountry) return setError('請填寫國家')
      if (!finalCity) return setError('請填寫城市／縣市')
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
          options: {
            emailRedirectTo: redirectTo,
            data: {
              full_name: fullName.trim(),
              phone: phone.trim(),
              country: finalCountry,
              city: finalCity,
            } satisfies UserProfile,
          },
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
        <button type="button" className="auth-brand brand brand-link" title="回到首頁" onClick={() => navigate('/')}>
          {getAppName()}
        </button>
        <p className="muted auth-tagline">影視通告表與拍攝行程製作工具</p>
        <h2>{TITLES[mode]}</h2>

        {mode === 'signup' && (
          <>
            <label className="field">
              <span className="field-label">姓名</span>
              <input autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">電話</span>
              <input
                type="tel"
                autoComplete="tel"
                required
                placeholder="例如 0912-345-678"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
          </>
        )}
        {mode !== 'newPassword' && (
          <label className="field">
            <span className="field-label">電子郵件</span>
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

        {(mode === 'signup' || mode === 'newPassword') && (
          <label className="field">
            <span className="field-label">再輸入一次{mode === 'newPassword' ? '新' : ''}密碼</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
            />
            {password2 && password !== password2 && <span className="auth-hint">兩次輸入的密碼不一樣</span>}
          </label>
        )}
        {mode === 'signup' && (
          <div className="auth-row">
            <label className="field">
              <span className="field-label">國家</span>
              <select
                value={country}
                onChange={(e) => {
                  const c = e.target.value
                  setCountry(c)
                  setCity(c === DEFAULT_COUNTRY ? DEFAULT_CITY : (citiesOf(c)[0] ?? OTHER))
                }}
              >
                {REGIONS.map((r) => (
                  <option key={r.country} value={r.country}>
                    {r.country}
                  </option>
                ))}
                <option value={OTHER}>其他</option>
              </select>
            </label>
            {country === OTHER ? (
              <label className="field">
                <span className="field-label">國家名稱</span>
                <input required value={customCountry} onChange={(e) => setCustomCountry(e.target.value)} />
              </label>
            ) : (
              <label className="field">
                <span className="field-label">{country === DEFAULT_COUNTRY ? '縣市' : '城市'}</span>
                <select value={city} onChange={(e) => setCity(e.target.value)}>
                  {citiesOf(country).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value={OTHER}>其他</option>
                </select>
              </label>
            )}
          </div>
        )}
        {mode === 'signup' && (country === OTHER || city === OTHER) && (
          <label className="field">
            <span className="field-label">城市／地區</span>
            <input required value={customCity} onChange={(e) => setCustomCity(e.target.value)} />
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
