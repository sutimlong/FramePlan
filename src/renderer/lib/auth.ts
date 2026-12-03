import { useEffect, useState } from 'react'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export interface AuthState {
  /** 尚未從瀏覽器儲存區讀回登入狀態前為 true，避免先閃一下登入頁 */
  loading: boolean
  session: Session | null
  /** 使用者從「重設密碼」信件點回來：要先讓他設定新密碼 */
  recovering: boolean
}

/** 登入狀態；登入後順便把寄給這個 Email 的專案邀請轉成成員資格 */
export function useAuth(): AuthState & { finishRecovery: () => void } {
  const [state, setState] = useState<AuthState>({ loading: true, session: null, recovering: false })

  useEffect(() => {
    let cancelled = false
    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setState((s) => ({ ...s, loading: false, session: data.session }))
    })
    const { data } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session) => {
      setState((s) => ({
        loading: false,
        session,
        recovering: event === 'PASSWORD_RECOVERY' ? true : event === 'SIGNED_OUT' ? false : s.recovering,
      }))
    })
    return () => {
      cancelled = true
      data.subscription.unsubscribe()
    }
  }, [])

  return { ...state, finishRecovery: () => setState((s) => ({ ...s, recovering: false })) }
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut()
}

/** 上線狀態回報間隔：後台把 2 分鐘內有回報的使用者視為在線 */
const HEARTBEAT_MS = 60_000

/**
 * 回報一次「我還在」。
 * supabase 的查詢要等到 await 或 then 才會真的送出，只寫 `void supabase.rpc(...)` 什麼都不會發生，
 * 所以這裡一定要接 then。回報失敗不用處理，下一次再報就好。
 */
export function sendHeartbeat(): void {
  void supabase.rpc('heartbeat').then(
    () => undefined,
    () => undefined,
  )
}

/** 登入且分頁開著時，每分鐘回報一次「我還在」；分頁切到背景時暫停 */
export function useHeartbeat(userId: string | undefined): void {
  useEffect(() => {
    if (!userId) return
    const beat = () => {
      if (document.visibilityState === 'visible') sendHeartbeat()
    }
    beat()
    const timer = setInterval(beat, HEARTBEAT_MS)
    document.addEventListener('visibilitychange', beat)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', beat)
    }
  }, [userId])
}
