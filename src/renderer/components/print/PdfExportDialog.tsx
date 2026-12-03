import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { FileText, X } from 'lucide-react'
import { exportPdf } from '@/lib/fileActions'
import { formatDateShort } from '@/lib/utils'
import { useProjectStore } from '@/store/useProjectStore'

/** 匯出 PDF 視窗的開關（頂端按鈕與 ⌘P 共用） */
const usePdfDialog = create<{ open: boolean }>(() => ({ open: false }))
export const openPdfDialog = () => usePdfDialog.setState({ open: true })
const closePdfDialog = () => usePdfDialog.setState({ open: false })

/** 匯出 PDF 前選擇範圍：勾選任意幾天，以及要不要附上唯讀分享的 QR code */
export function PdfExportDialog() {
  const open = usePdfDialog((s) => s.open)
  if (!open) return null
  return <PdfExportDialogBody />
}

function PdfExportDialogBody() {
  const days = useProjectStore((s) => s.doc.days)
  const currentDayId = useProjectStore((s) => s.currentDayId)
  const shareToken = useProjectStore((s) => s.shareToken)
  const [selected, setSelected] = useState<string[]>(() => [currentDayId])
  const [includeQr, setIncludeQr] = useState(!!shareToken)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePdfDialog()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  const allOn = selected.length === days.length

  const submit = () => {
    closePdfDialog()
    void exportPdf({ dayIds: selected, includeQr: includeQr && !!shareToken })
  }

  return (
    <div className="modal-backdrop" onClick={closePdfDialog} role="presentation">
      <div
        className="modal pdf-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="匯出 PDF"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h3>匯出 PDF</h3>
          <button className="icon-btn" onClick={closePdfDialog} aria-label="關閉">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body pdf-body">
          <div className="pdf-days-head">
            <span className="field-label">要輸出的天數（已選 {selected.length} 天）</span>
            <span className="pdf-quick">
              <button type="button" className="link-btn" onClick={() => setSelected([currentDayId])}>
                只選目前這天
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() => setSelected(allOn ? [] : days.map((d) => d.id))}
              >
                {allOn ? '全部取消' : '全選'}
              </button>
            </span>
          </div>
          <div className="pdf-days">
            {days.map((d, i) => (
              <label key={d.id} className={`pdf-day${selected.includes(d.id) ? ' on' : ''}`}>
                <input type="checkbox" checked={selected.includes(d.id)} onChange={() => toggle(d.id)} />
                <span>第 {i + 1} 天</span>
                <span className="muted">{formatDateShort(d.date)}</span>
              </label>
            ))}
          </div>

          <label className={`pdf-qr${shareToken ? '' : ' disabled'}`}>
            <input
              type="checkbox"
              checked={includeQr && !!shareToken}
              disabled={!shareToken}
              onChange={(e) => setIncludeQr(e.target.checked)}
            />
            <span>
              尾頁附上 QR code
              <span className="muted pdf-qr-note">
                {shareToken
                  ? '手機掃描即可看到最新版的唯讀通告表'
                  : '需要先在「共用」開啟唯讀分享連結才能附上'}
              </span>
            </span>
          </label>
          <p className="muted pdf-tip">按下匯出後，在列印視窗的「目的地」選「另存為 PDF」。</p>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={closePdfDialog}>
            取消
          </button>
          <button className="btn primary" disabled={selected.length === 0} onClick={submit}>
            <FileText size={14} /> 匯出 {selected.length} 天
          </button>
        </div>
      </div>
    </div>
  )
}
