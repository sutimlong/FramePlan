import type {
  CheckUpdateResult,
  ConfirmOptions,
  OpenResult,
  PdfExportOptions,
  PdfResult,
  SaveRequest,
  SaveResult,
  UploadResult,
} from '@shared/ipc-channels'
import type {
  GeminiActionResult,
  GeminiAuthState,
  GeminiChatRequest,
  GeminiChatResult,
  GeminiModelId,
} from '@shared/gemini-types'

export interface ElectronAPI {
  saveSchedFile(req: SaveRequest): Promise<SaveResult>
  saveSchedFileAs(req: Omit<SaveRequest, 'filePath'>): Promise<SaveResult>
  openSchedFile(): Promise<OpenResult>
  exportPdf(opts?: PdfExportOptions): Promise<PdfResult>
  /** 將目前預覽畫面輸出成 PDF 並上傳到檔案代管服務（失敗時自動改用備援服務），回傳公開網址（不儲存檔案） */
  uploadPdf(opts?: PdfExportOptions): Promise<UploadResult>
  getAppName(): Promise<string>
  /** 以主程序原生對話框顯示確認訊息 */
  confirm(opts: ConfirmOptions): Promise<boolean>
  /** 查詢 GitHub 最新 release；失敗時 ok 為 false */
  checkUpdate(): Promise<CheckUpdateResult>
  /** 以系統預設瀏覽器開啟外部連結（僅允許 https://） */
  openExternal(url: string): Promise<void>

  /** 取得 AI 助手（DeepSeek）設定狀態 */
  geminiGetAuthState(): Promise<GeminiAuthState>
  /** 清除自訂金鑰並還原為內建預設 DeepSeek 金鑰 */
  geminiSignOut(): Promise<GeminiActionResult>
  /** 儲存自訂 DeepSeek API Key */
  geminiSaveApiKey(apiKey: string): Promise<GeminiActionResult>
  /** 切換呼叫時使用的 DeepSeek 模型 */
  geminiSetModel(model: GeminiModelId): Promise<GeminiActionResult>
  /** 傳送自然語言對話給 DeepSeek 並取得回應與結構化變更指令 */
  geminiChat(req: GeminiChatRequest): Promise<GeminiChatResult>

  onMenuNew(cb: () => void): () => void
  onMenuOpen(cb: () => void): () => void
  onMenuSave(cb: () => void): () => void
  onMenuSaveAs(cb: () => void): () => void
  onMenuExportPdf(cb: () => void): () => void
  /** 主程序在關閉視窗前要求儲存變更 */
  onRequestSaveBeforeClose(cb: () => void): () => void
  /** 回報關閉前的儲存結果；true 表示已儲存，可以關閉 */
  replySaveBeforeClose(saved: boolean): void
  setDirty(dirty: boolean): void
  setCurrentFile(path: string | null): void
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI
  }
}
