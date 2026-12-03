import type {
  BreakItem,
  CastCall,
  CastMember,
  Contact,
  CrewCall,
  CrewMember,
  DepartmentNote,
  ExtraGroup,
  ImageAsset,
  KeyPerson,
  ProjectInfo,
  SceneItem,
  SchedDocument,
  ShootDay,
  Vehicle,
  VehicleSchedule,
} from '@shared/schema'

export interface LoadSource {
  projectId: string
  version: number
  isOwner: boolean
  shareToken: string | null
  readOnly?: boolean
}

export type ViewKey = 'project' | 'day' | 'rundown' | 'cast' | 'crew' | 'transport' | 'notes' | 'preview'
export type PrintScope = 'day' | 'all'

export interface ProjectState {
  doc: SchedDocument
  currentDayId: string
  /** 每次載入檔案 +1，用來強制重新掛載畫面（Slate 編輯器才會載入新內容） */
  loadCount: number
  /** 目前開啟的雲端專案 id；null 表示尚未載入 */
  projectId: string | null
  /** 雲端版本號（樂觀鎖），存檔時必須帶上 */
  version: number
  /** 目前使用者是否為專案擁有者（可管理成員、分享、刪除） */
  isOwner: boolean
  /** 唯讀分享碼；null 表示未開啟分享 */
  shareToken: string | null
  /** 唯讀模式（分享頁）：不顯示編輯功能、不存檔 */
  readOnly: boolean
  dirty: boolean
  /** 正在存檔到雲端 */
  saving: boolean
  /** 存檔時發現雲端已被其他成員更新，等待使用者決定如何處理 */
  conflict: boolean
  view: ViewKey
  printScope: PrintScope
  /**
   * 畫面右下角的提示。
   * 'progress' 為進行中提示（例如匯出 PDF 時的「QR code 製作中…」），不會自動消失，
   * 由流程結束時主動清除或由後續提示取代（見 AppShell 的自動清除邏輯）。
   */
  toast: { kind: 'info' | 'error' | 'progress'; text: string } | null
  /** 匯出 PDF 時自動產生的分享 QR code（data URL）；null 表示不顯示 QR 尾頁 */
  shareQr: string | null
  /** 匯出 PDF 時勾選的拍攝日；null 表示依 printScope 顯示 */
  printDayIds: string[] | null

  setView: (v: ViewKey) => void
  setPrintScope: (s: PrintScope) => void
  setShareQr: (dataUrl: string | null) => void
  setPrintDayIds: (ids: string[] | null) => void
  showToast: (kind: 'info' | 'error' | 'progress', text: string) => void
  clearToast: () => void
  setCurrentDay: (id: string) => void
  /** 載入雲端專案（或分享頁的唯讀文件）；keepPosition 為 true 時保留目前選取的拍攝日 */
  loadDocument: (doc: SchedDocument, source: LoadSource, keepPosition?: boolean) => void
  /** 存檔成功：savedDoc 是送出的那份文件，存檔期間又有新編輯時仍保持 dirty */
  markSaved: (version: number, savedDoc: SchedDocument) => void
  /**
   * 套用其他成員的更新（或與自己變更合併後的結果），不重新掛載畫面，正在輸入的欄位不受影響。
   * dirty 為 true 表示合併結果含有自己尚未存檔的變更。
   */
  applyRemote: (doc: SchedDocument, version: number, dirty: boolean) => void
  /**
   * 套用其他成員即時送來的變更（還沒存檔的編輯）：只換內容，不改版本號和自己的未存狀態，
   * 自己有沒有要存的變更仍由自己的編輯決定。
   */
  applyLive: (doc: SchedDocument) => void
  setCloudState: (p: Partial<Pick<ProjectState, 'saving' | 'conflict' | 'shareToken' | 'version'>>) => void
  patch: (fn: (d: SchedDocument) => SchedDocument) => void
  patchDay: (fn: (day: ShootDay) => ShootDay) => void

  setProject: (p: Partial<ProjectInfo>) => void
  setDay: (p: Partial<ShootDay>) => void
  addDay: (mode: 'blank' | 'copy') => void
  removeDay: (id: string) => void
  sortDays: () => void

  /** 新增場次；afterId 指定插在哪一列下方（省略則加在最後）。回傳新列的 id */
  addScene: (afterId?: string) => string
  /** 新增換景／休息；afterId 同上。回傳新列的 id */
  addBreak: (afterId?: string) => string
  updateRundownItem: (id: string, p: Partial<SceneItem> | Partial<BreakItem>) => void
  removeRundownItem: (id: string) => void
  moveRundownItem: (from: number, to: number) => void

  addCast: () => void
  addCasts: (items: Array<Partial<CastMember>>) => void
  updateCast: (id: string, p: Partial<CastMember>) => void
  removeCast: (id: string) => void
  /** 調整演員名單順序（只換列的位置，不動編號） */
  moveCast: (from: number, to: number) => void
  setCastCall: (castId: string, p: Partial<CastCall>) => void

  addCrew: (departmentId: string) => void
  updateCrew: (id: string, p: Partial<CrewMember>) => void
  removeCrew: (id: string) => void
  /** 調整工作人員順序（限同一部門內；只換位置，不動其他資料） */
  moveCrew: (from: number, to: number) => void
  setCrewCall: (crewId: string, p: Partial<CrewCall>) => void
  addDepartment: (name: string) => void
  renameDepartment: (id: string, name: string) => void
  removeDepartment: (id: string) => void

  addVehicle: () => void
  updateVehicle: (id: string, p: Partial<Vehicle>) => void
  removeVehicle: (id: string) => void
  setVehicleSchedule: (vehicleId: string, p: Partial<VehicleSchedule>) => void

  addExtra: () => void
  updateExtra: (id: string, p: Partial<ExtraGroup>) => void
  removeExtra: (id: string) => void
  addKeyPerson: () => void
  updateKeyPerson: (id: string, p: Partial<KeyPerson>) => void
  removeKeyPerson: (id: string) => void
  addContact: () => void
  updateContact: (id: string, p: Partial<Contact>) => void
  removeContact: (id: string) => void
  setDepartmentNote: (departmentId: string, content: DepartmentNote['content']) => void
  addAsset: (asset: ImageAsset) => void
}

export type SetState = (
  partial: Partial<ProjectState> | ((s: ProjectState) => Partial<ProjectState>),
) => void
export type GetState = () => ProjectState
