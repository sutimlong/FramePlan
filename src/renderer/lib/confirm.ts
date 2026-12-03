/** 確認對話框的參數 */
export interface ConfirmOptions {
  message: string
  detail?: string
  /** 確定按鈕的文字（瀏覽器內建對話框無法自訂，保留給日後自製對話框使用） */
  confirmLabel?: string
  cancelLabel?: string
  /** 破壞性操作（例如刪除） */
  danger?: boolean
}

/** 顯示確認對話框；回傳 true 表示使用者按下「確定」 */
export async function confirmAction(opts: ConfirmOptions): Promise<boolean> {
  const text = opts.detail ? `${opts.message}\n\n${opts.detail}` : opts.message
  return window.confirm(text)
}
