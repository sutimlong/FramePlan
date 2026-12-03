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
      if (event === 'SIGNED_IN') void supabase.rpc('accept_pending_invites')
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
