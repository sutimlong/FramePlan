import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { errorText } from '@/lib/supabase'
import { isBanned, isOnline, type AdminUser } from './api'

/** 載入非同步資料；reload 可手動重新整理，intervalMs 設定自動更新 */
export function useLoad<T>(fn: () => Promise<T>, intervalMs?: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setData(await fn())
      setError(null)
    } catch (err) {
      setError(errorText(err))
    }
    // fn 由呼叫端以穩定的參照傳入（模組層級函式或 useCallback）
  }, [fn])

  useEffect(() => {
    void reload()
    if (!intervalMs) return
    const t = setInterval(() => void reload(), intervalMs)
    // 分頁在背景時瀏覽器會放慢計時器，資料可能已經舊了：切回來就立刻更新一次
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [reload, intervalMs])

  return { data, error, reload }
}

export function Loading() {
  return (
    <div className="adm-loading">
      <Loader2 size={18} className="spin" />
    </div>
  )
}

export function ErrorBox({ text }: { text: string }) {
  return <div className="auth-error">{text}</div>
}

/** 使用者狀態標籤：停用 > 在線 > 未驗證 > 離線 */
export function UserStatus({ user }: { user: AdminUser }) {
  if (isBanned(user.banned_until)) return <span className="adm-pill banned">已停用</span>
  if (isOnline(user.last_seen_at)) return <span className="adm-pill online">在線</span>
  if (!user.email_confirmed_at) return <span className="adm-pill pending">未驗證</span>
  return <span className="adm-pill">離線</span>
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="adm-stat card">
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      {sub && <span className="muted adm-stat-sub">{sub}</span>}
    </div>
  )
}
