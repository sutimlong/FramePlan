import { selectCurrentDay, useProjectStore } from '@/store/useProjectStore'
import { DayPageOne } from './DayPageOne'
import { DayPageTwo } from './DayPageTwo'

export function CallsheetPrintView() {
  const doc = useProjectStore((s) => s.doc)
  const scope = useProjectStore((s) => s.printScope)
  const current = useProjectStore(selectCurrentDay)
  const shareQr = useProjectStore((s) => s.shareQr)
  const printDayIds = useProjectStore((s) => s.printDayIds)

  // 匯出 PDF 時以勾選的天數為準；平常預覽依「目前這天／全部天數」
  const list = printDayIds
    ? doc.days.filter((d) => printDayIds.includes(d.id))
    : scope === 'all'
      ? doc.days
      : [current]

  return (
    <div id="print-root" className="print-root">
      {list.map((day) => {
        const index = doc.days.findIndex((d) => d.id === day.id)
        return (
          <div key={day.id} className="cs-day">
            <DayPageOne doc={doc} day={day} index={index} />
            <DayPageTwo doc={doc} day={day} index={index} />
          </div>
        )
      })}
      {shareQr && (
        <div className="cs-page cs-qr-page">
          <img className="cs-qr" src={shareQr} alt="QR code" />
          <p className="cs-qr-caption">掃描帶走通告表</p>
        </div>
      )}
    </div>
  )
}
