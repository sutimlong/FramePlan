import { useEffect, useState } from 'react'
import { Loader2, Printer } from 'lucide-react'
import { getAppName } from '@/lib/appInfo'
import { openSharedProject } from '@/lib/cloud'
import { errorText } from '@/lib/supabase'
import { useProjectStore } from '@/store/useProjectStore'
import { PdfExportDialog, openPdfDialog } from '../print/PdfExportDialog'
import { CallsheetPrintView } from '../print/CallsheetPrintView'

/** 唯讀分享頁（/s/:token）：不用登入，顯示全部拍攝日的通告表 */
export function SharePage({ token }: { token: string }) {
  const [state, setState] = useState<'loading' | 'ready' | { error: string }>('loading')
  const name = useProjectStore((s) => s.doc.project.projectName)
  const setPrintScope = useProjectStore((s) => s.setPrintScope)

  useEffect(() => {
    let cancelled = false
    void openSharedProject(token)
      .then(() => {
        if (cancelled) return
        setPrintScope('all')
        setState('ready')
      })
      .catch((err) => {
        if (!cancelled) setState({ error: errorText(err) })
      })
    return () => {
      cancelled = true
    }
  }, [token, setPrintScope])

  useEffect(() => {
    if (state === 'ready') document.title = `${name || '通告表'}｜${getAppName()}`
  }, [state, name])

  if (state === 'loading') {
    return (
      <div className="center-page">
        <Loader2 size={20} className="spin" />
        <span className="muted">載入通告表中…</span>
      </div>
    )
  }
  if (typeof state === 'object') {
    return (
      <div className="center-page">
        <p>{state.error}</p>
        <p className="muted">請向發送連結的人確認分享是否仍開啟。</p>
      </div>
    )
  }

  return (
    <div className="share-page">
      <div className="share-bar">
        <strong>{name || '通告表'}</strong>
        <span className="muted">唯讀・{getAppName()}</span>
        <button className="btn small" onClick={openPdfDialog}>
          <Printer size={13} /> 列印／存成 PDF
        </button>
      </div>
      <div className="preview-wrap">
        <CallsheetPrintView />
      </div>
      <PdfExportDialog />
    </div>
  )
}
