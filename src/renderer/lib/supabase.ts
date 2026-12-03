import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** 建置時沒有帶入環境變數（例如單元測試）；App 啟動時會顯示設定說明而不是莫名失敗 */
export const supabaseConfigured = Boolean(url && key)

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** 分鏡圖的 Storage bucket（路徑格式：{projectId}/{assetId}.jpg） */
export const STORYBOARD_BUCKET = 'storyboards'

/** 把 Supabase／網路錯誤轉成給使用者看的中文訊息 */
export function errorText(err: unknown): string {
  if (!err) return '未知錯誤'
  if (typeof err === 'string') return err
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && 'message' in err && typeof err.message === 'string') return err.message
  return String(err)
}
