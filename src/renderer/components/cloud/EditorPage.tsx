import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import AppShell from '@/AppShell'
import { joinProjectChannel, openProject, saveNow, startAutosave } from '@/lib/cloud'
import { navigate } from '@/lib/router'
import { errorText } from '@/lib/supabase'
import { useProjectStore } from '@/store/useProjectStore'

/** 編輯器頁：載入雲端專案，開啟自動存檔與即時協作頻道 */
export function EditorPage({ projectId }: { projectId: string }) {
  const [state, setState] = useState<'loading' | 'ready' | { error: string }>('loading')

  useEffect(() => {
    let cancelled = false
    let stopAutosave: (() => void) | null = null
    let leaveChannel: (() => void) | null = null

    void (async () => {
      try {
        await openProject(projectId)
        if (cancelled) return
        stopAutosave = startAutosave()
        leaveChannel = await joinProjectChannel(projectId)
        if (cancelled) leaveChannel()
        else setState('ready')
      } catch (err) {
        if (!cancelled) setState({ error: errorText(err) })
      }
    })()

    return () => {
      cancelled = true
      // 離開編輯器（換頁）時把未存的變更送出去
      if (useProjectStore.getState().dirty) void saveNow()
      stopAutosave?.()
      leaveChannel?.()
    }
  }, [projectId])

  // 還有未存的變更或正在存檔時，關閉分頁前提醒
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const s = useProjectStore.getState()
      if (s.dirty || s.saving) {
        void saveNow()
        e.preventDefault()
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  if (state === 'loading') {
    return (
      <div className="center-page">
        <Loader2 size={20} className="spin" />
        <span className="muted">載入專案中…</span>
      </div>
    )
  }
  if (typeof state === 'object') {
    return (
      <div className="center-page">
        <p>無法開啟專案：{state.error}</p>
        <button className="btn" onClick={() => navigate('/')}>
          回到專案清單
        </button>
      </div>
    )
  }
  return <AppShell />
}
