import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { resolveConflict } from '@/lib/cloud'
import { exportSchedFile } from '@/lib/fileActions'
import { useProjectStore } from '@/store/useProjectStore'

/**
 * 存檔衝突：自己有未存的變更時，其他成員先存了新版本。
 * 雙方改不同地方時會自動合併、不會出現這個視窗；只有改到同一個欄位才讓使用者二選一。
 */
export function ConflictDialog() {
  const conflict = useProjectStore((s) => s.conflict)
  const [busy, setBusy] = useState<'reload' | 'overwrite' | null>(null)
  if (!conflict) return null

  const choose = async (choice: 'reload' | 'overwrite') => {
    setBusy(choice)
    await resolveConflict(choice)
    setBusy(null)
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal" role="alertdialog" aria-modal="true" aria-label="其他成員已更新內容">
        <div className="modal-head">
          <h3>其他成員已更新這份通告表</h3>
        </div>
        <div className="modal-body">
          <p>你和其他成員同時改到了同一個地方（例如同一格欄位），系統無法判斷要留哪一個，你的這次變更還沒存進去。</p>
          <p className="muted">
            「載入最新版」會捨棄你這次還沒存的變更；「用我的版本覆蓋」會用你畫面上的整份內容蓋掉對方剛剛的變更。
            不確定的話，可以先把自己的版本匯出成 .sched 備份。
          </p>
        </div>
        <div className="modal-foot">
          <button className="btn" disabled={busy !== null} onClick={() => void exportSchedFile()}>
            匯出我的版本備份
          </button>
          <button className="btn" disabled={busy !== null} onClick={() => void choose('overwrite')}>
            {busy === 'overwrite' && <Loader2 size={13} className="spin" />} 用我的版本覆蓋
          </button>
          <button className="btn primary" disabled={busy !== null} onClick={() => void choose('reload')}>
            {busy === 'reload' && <Loader2 size={13} className="spin" />} 載入最新版
          </button>
        </div>
      </div>
    </div>
  )
}
