import { create } from 'zustand'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { SchedDocument } from '@shared/schema'
import { useProjectStore } from '@/store/useProjectStore'
import { removeProjectAssets, uploadDocAssets } from './assets'
import { createEmptyDocument } from './defaults'
import { applyPatch, diffDocs, type PatchOp } from './docPatch'
import { mergeDocuments } from './merge'
import { errorText, supabase } from './supabase'
import { parseSchedDocument } from './validateSched'

/** 停止編輯多久後自動存檔 */
const AUTOSAVE_DELAY_MS = 1500

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: string
  role: 'owner' | 'editor'
  shared: boolean
}

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const id = data.session?.user.id
  if (!id) throw new Error('請先登入')
  return id
}

// ───────────────────────── 專案清單 ─────────────────────────

export async function listProjects(): Promise<ProjectSummary[]> {
  const uid = await currentUserId()
  // 先把寄給自己 Email 的邀請轉成成員資格，再讀清單；
  // 以前只在登入事件時呼叫，和讀清單同時進行，常常清單先回來就看不到剛被邀請的專案。
  await supabase.rpc('accept_pending_invites').then(
    () => undefined,
    () => undefined,
  )
  const { data, error } = await supabase
    .from('project_members')
    .select('role, projects(id, name, updated_at, share_token)')
    .eq('user_id', uid)
  if (error) throw error
  type Row = {
    role: 'owner' | 'editor'
    projects: { id: string; name: string; updated_at: string; share_token: string | null } | null
  }
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.projects)
    .map((r) => ({
      id: r.projects!.id,
      name: r.projects!.name,
      updatedAt: r.projects!.updated_at,
      role: r.role,
      shared: r.projects!.share_token !== null,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

/** 建立專案；回傳新專案 id */
export async function createProject(doc: SchedDocument = createEmptyDocument()): Promise<string> {
  const { data, error } = await supabase.rpc('create_project', {
    p_name: doc.project.projectName,
    p_doc: doc,
  })
  if (error) throw error
  return data as string
}

/**
 * 匯入 .sched 檔建立新專案。
 * 圖片要上傳到 {projectId}/ 底下，而 Storage 權限要求專案已存在，
 * 所以先建立不含圖片的專案，上傳完圖片再存一次完整文件。
 */
export async function importSchedFile(file: File): Promise<string> {
  let raw: unknown
  try {
    raw = JSON.parse(await file.text())
  } catch {
    throw new Error('檔案不是有效的 .sched 通告表')
  }
  const parsed = parseSchedDocument(raw)
  if (!parsed.ok) throw new Error(parsed.error)
  const doc = parsed.doc
  if (Object.keys(doc.assets).length === 0) return createProject(doc)
  const id = await createProject({ ...doc, assets: {} })
  // 圖片上傳失敗時保留內嵌 base64，至少資料不會遺失
  const withAssets = await uploadDocAssets(id, doc).catch(() => doc)
  const { error } = await supabase.rpc('save_project', {
    p_id: id,
    p_name: doc.project.projectName,
    p_doc: withAssets,
    p_expected_version: 1,
  })
  if (error) throw error
  return id
}

export async function deleteProject(id: string): Promise<void> {
  await removeProjectAssets(id)
  const { error } = await supabase.from('projects').delete().eq('id', id)
  if (error) throw error
}

// ───────────────────────── 開啟與存檔 ─────────────────────────

/** 從雲端載入專案到編輯器；keepPosition 用於重新載入他人的更新時保留目前畫面 */
export async function openProject(id: string, keepPosition = false): Promise<void> {
  const uid = await currentUserId()
  const [{ data: project, error }, { data: member }] = await Promise.all([
    supabase.from('projects').select('id, doc, version, share_token').eq('id', id).maybeSingle(),
    supabase.from('project_members').select('role').eq('project_id', id).eq('user_id', uid).maybeSingle(),
  ])
  if (error) throw error
  if (!project) throw new Error('找不到這個專案，或你沒有存取權限')
  const parsed = parseSchedDocument(project.doc)
  if (!parsed.ok) throw new Error(parsed.error)
  baseDoc = parsed.doc
  useProjectStore.getState().loadDocument(
    parsed.doc,
    {
      projectId: project.id as string,
      version: project.version as number,
      isOwner: member?.role === 'owner',
      shareToken: (project.share_token as string | null) ?? null,
    },
    keepPosition,
  )
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null

/**
 * 自己和雲端共同的上一版（最後一次載入或存檔成功的內容）。
 * 其他成員存了新版本時，拿它當基準做三方合併，雙方改不同地方就不會互相覆蓋。
 */
let baseDoc: SchedDocument | null = null

async function fetchRemote(projectId: string): Promise<{ doc: SchedDocument; version: number }> {
  const { data, error } = await supabase.from('projects').select('doc, version').eq('id', projectId).single()
  if (error) throw error
  const parsed = parseSchedDocument(data.doc)
  if (!parsed.ok) throw new Error(parsed.error)
  return { doc: parsed.doc, version: data.version as number }
}

/**
 * 把雲端的新版本併進目前的編輯內容（三方合併，雙方改不同地方都保留）。
 * 即時頻道連線中時，其他成員的編輯早就即時出現在畫面上，畫面上的內容比雲端存的更新，
 * 所以同一格兩邊都改時以畫面上的為準、不打擾使用者；斷線期間（看不到對方的即時變更）才需要使用者決定。
 * 回傳 'applied'：已套用；'conflict'：斷線期間雙方改了同一個欄位，需要使用者決定；
 * 'stale'：專案已切換或版本不是更新的。
 */
async function pullRemote(projectId: string, by?: string): Promise<'applied' | 'conflict' | 'stale'> {
  const remote = await fetchRemote(projectId)
  // 等待網路期間可能又有編輯，一律以「現在」的狀態合併
  const s = useProjectStore.getState()
  if (s.projectId !== projectId || remote.version <= s.version) return 'stale'
  const live = liveInSync
  let next = remote.doc
  if (baseDoc) {
    const { merged, conflicts } = mergeDocuments(baseDoc, s.doc, remote.doc)
    if (conflicts.length === 0 || live) next = merged
    // 斷線期間改到同一格：自己有未存的變更就請使用者決定，沒有的話直接用雲端版
    else if (s.dirty) return 'conflict'
  }
  baseDoc = remote.doc
  applyIncoming(() => useProjectStore.getState().applyRemote(next, remote.version, s.dirty))
  // 連上頻道後第一次和雲端對齊完成：之後其他成員的變更都會即時收到
  if (channelReady) liveInSync = true
  if (by && !live) s.showToast('info', s.dirty ? `已併入 ${by} 的更新` : `${by} 更新了內容，已同步`)
  return 'applied'
}

function scheduleAutosave(): void {
  if (autosaveTimer) clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => {
    autosaveTimer = null
    void saveNow()
  }, AUTOSAVE_DELAY_MS)
}

/**
 * 立即存到雲端。版本號不符（其他成員先存了）時不覆蓋，改成標記衝突讓使用者決定。
 * overwriteVersion：使用者選擇「用我的版本覆蓋」時，帶入雲端目前的版本號強制寫入。
 */
export async function saveNow(overwriteVersion?: number): Promise<boolean> {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer)
    autosaveTimer = null
  }
  const s = useProjectStore.getState()
  if (!s.projectId || s.readOnly || s.saving) return false
  if (s.conflict && overwriteVersion === undefined) return false
  if (!s.dirty && overwriteVersion === undefined) return true

  const docToSave = s.doc
  s.setCloudState({ saving: true })
  try {
    const { data, error } = await supabase.rpc('save_project', {
      p_id: s.projectId,
      p_name: docToSave.project.projectName,
      p_doc: docToSave,
      p_expected_version: overwriteVersion ?? s.version,
    })
    if (error) throw error
    const row = (data as Array<{ ok: boolean; version: number }>)[0]
    if (!row?.ok) {
      // 其他成員先存了：先試著自動合併，合併成功就再存一次（finally 會排程），有衝突才請使用者決定
      const res = await pullRemote(s.projectId).catch(() => 'conflict' as const)
      if (res !== 'applied') useProjectStore.getState().setCloudState({ conflict: true })
      return false
    }
    baseDoc = docToSave
    useProjectStore.getState().markSaved(row.version, docToSave)
    void broadcastSaved(row.version)
    return true
  } catch (err) {
    useProjectStore.getState().showToast('error', `存檔失敗：${errorText(err)}（會在下次編輯時重試）`)
    return false
  } finally {
    useProjectStore.getState().setCloudState({ saving: false })
    // 存檔期間又有新的編輯：再排一次自動存檔
    const after = useProjectStore.getState()
    if (after.dirty && !after.conflict) scheduleAutosave()
  }
}

/** 衝突處理：載入雲端最新版（捨棄自己的變更），或用自己的版本覆蓋 */
export async function resolveConflict(choice: 'reload' | 'overwrite'): Promise<void> {
  const { projectId } = useProjectStore.getState()
  if (!projectId) return
  try {
    if (choice === 'reload') {
      await openProject(projectId, true)
      return
    }
    const { data, error } = await supabase.from('projects').select('version').eq('id', projectId).single()
    if (error) throw error
    await saveNow(data.version as number)
  } catch (err) {
    useProjectStore.getState().showToast('error', errorText(err))
  }
}

/** 編輯器開啟期間：文件有變更就排程自動存檔；回傳停止函式 */
export function startAutosave(): () => void {
  const unsubscribe = useProjectStore.subscribe((s, prev) => {
    if (s.doc !== prev.doc && s.dirty && !s.readOnly && !s.conflict) scheduleAutosave()
  })
  return () => {
    unsubscribe()
    if (autosaveTimer) clearTimeout(autosaveTimer)
    autosaveTimer = null
  }
}

// ───────────────────────── 即時協作 ─────────────────────────

export interface Collaborator {
  userId: string
  email: string
  /** 註冊時填的姓名（舊帳號沒有） */
  name?: string
  /** 對方目前看的畫面與拍攝日（由 presence 即時更新） */
  view?: string
  dayId?: string
}

/** 顯示用名稱：有姓名用姓名，沒有就用 Email @ 前面那段 */
export function collaboratorName(c: Pick<Collaborator, 'name' | 'email'>): string {
  return c.name?.trim() || c.email.split('@')[0] || '成員'
}

/** 同時開著這個專案的其他成員（不含自己） */
export const useCollaborators = create<{ online: Collaborator[] }>(() => ({ online: [] }))

/** 每位成員固定的頭像顏色 */
const AVATAR_COLORS = ['#4a6fa5', '#c0663b', '#3a7d44', '#8a4fa0', '#b5892e', '#2f8a8a', '#a04a5c']
export function collaboratorColor(userId: string): string {
  let h = 0
  for (const ch of userId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}

/**
 * Supabase 免費方案整個專案每秒最多 100 則即時訊息（送出和每位接收者各算一則），超過會被斷線。
 * 所以：
 * - 自己的編輯累積一小段時間才送一次（打字時每秒約 6～7 次）。
 * - 游標的傳送間隔依在線人數調整（n 人時每人約每 n²／40 秒一則，所以一個專案的游標總量約每秒 40 則）：
 *   2 人約每 0.1 秒、3 人約 0.23 秒、4 人約 0.4 秒，接收端再用動畫補間，看起來仍然平順。
 * - 沒有其他人在線時什麼都不送；游標只在有人和自己在同一個畫面時才送。
 */
const LIVE_PATCH_INTERVAL_MS = 150
/** 單則即時變更的大小上限（免費方案每則訊息最多 256 KB）；更大的變更等存檔後由對方重新讀取 */
const LIVE_PATCH_MAX_BYTES = 200_000

function cursorIntervalMs(): number {
  const n = useCollaborators.getState().online.length + 1
  return Math.min(600, Math.max(100, (1000 * n * n) / 40))
}

let channel: RealtimeChannel | null = null
/** 頻道已連上，可以送訊息 */
let channelReady = false
/**
 * 頻道連線中，而且連上之後已經和雲端對齊過一次。
 * 這段期間其他成員的編輯都會即時收到，存檔衝突可以自動處理（見 pullRemote）。
 */
let liveInSync = false
let selfId = ''
let selfEmail = ''
let selfName = ''

/** 上次送出（或套用外來變更）時的文件；和目前的文件比較，差異就是還沒送出的自己的編輯 */
let liveShadow: SchedDocument | null = null
let liveTimer: ReturnType<typeof setTimeout> | null = null
/** 正在套用外來的內容：這次的變更不是自己的編輯，不再送回去 */
let applyingIncoming = false

/** 把自己還沒送出的編輯送給其他成員 */
function flushLive(): void {
  if (liveTimer) {
    clearTimeout(liveTimer)
    liveTimer = null
  }
  const doc = useProjectStore.getState().doc
  const prev = liveShadow
  liveShadow = doc
  if (!prev || prev === doc || !channel || !channelReady) return
  if (useCollaborators.getState().online.length === 0) return
  const ops = diffDocs(prev, doc)
  if (ops.length === 0) return
  const payload = { u: selfId, ops }
  if (new TextEncoder().encode(JSON.stringify(payload)).length > LIVE_PATCH_MAX_BYTES) return
  void channel.send({ type: 'broadcast', event: 'patch', payload })
}

/** 套用外來的內容（即時變更或雲端新版本）：先送出自己還沒送的編輯，套用的結果不當成自己的編輯 */
function applyIncoming(apply: () => void): void {
  flushLive()
  applyingIncoming = true
  try {
    apply()
  } finally {
    applyingIncoming = false
  }
  liveShadow = useProjectStore.getState().doc
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** 收到其他成員的即時變更：直接套用到畫面上的文件（不改版本號，也不算自己的未存變更） */
function receivePatch(projectId: string, ops: unknown): void {
  if (!Array.isArray(ops) || ops.length === 0) return
  if (useProjectStore.getState().projectId !== projectId) return
  applyIncoming(() => {
    const s = useProjectStore.getState()
    let next: SchedDocument
    try {
      next = applyPatch(s.doc, ops as PatchOp[])
    } catch {
      return
    }
    // 基本檢查，避免格式不對的訊息讓畫面壞掉；漏掉的部分會在對方存檔後的同步補上
    if (next === s.doc || !Array.isArray(next.days) || next.days.length === 0 || !isRecord(next.project)) return
    s.applyLive(next)
  })
}

// ── 游標 ──

/**
 * 游標位置不用螢幕座標（每個人的視窗大小、捲動位置都不同），
 * 而是記錄滑鼠下方是內容區（.content）裡的哪個元素（從 .content 往下的子元素索引路徑），
 * 以及在該元素內的相對位置；對方用同一條路徑找到自己畫面上的同一個元素再換算回座標。
 * 路徑找不到時（例如對方展開了不同的選單），退回用內容區的相對位置（rx：寬度比例，ry：捲動內容的高度）。
 */
export interface CursorPos {
  view: string
  dayId: string
  path: number[]
  x: number
  y: number
  rx: number
  ry: number
}

export interface RemoteCursor extends CursorPos {
  userId: string
}

/** 其他成員的游標（依 userId） */
export const useRemoteCursors = create<{ cursors: Record<string, RemoteCursor> }>(() => ({ cursors: {} }))

let cursorTimer: ReturnType<typeof setTimeout> | null = null
let cursorPending: CursorPos | null | undefined
let cursorSentAt = 0
let cursorShown = false

/** 送出自己的游標位置（null：離開內容區）；依在線人數節流 */
export function sendCursor(pos: CursorPos | null): void {
  if (!channel || !channelReady || useCollaborators.getState().online.length === 0) return
  // 已經隱藏就不重複送「隱藏」
  if (pos === null && !cursorShown && cursorPending === undefined) return
  cursorPending = pos
  if (cursorTimer) return
  const wait = Math.max(0, cursorSentAt + cursorIntervalMs() - Date.now())
  cursorTimer = setTimeout(() => {
    cursorTimer = null
    const p = cursorPending
    cursorPending = undefined
    if (p === undefined || !channel || !channelReady) return
    cursorSentAt = Date.now()
    cursorShown = p !== null
    void channel.send({ type: 'broadcast', event: 'cursor', payload: { u: selfId, c: p } })
  }, wait)
}

function receiveCursor(payload: unknown): void {
  if (!isRecord(payload) || typeof payload.u !== 'string') return
  const userId = payload.u
  const c = payload.c
  useRemoteCursors.setState((s) => {
    const cursors = { ...s.cursors }
    if (isRecord(c) && Array.isArray(c.path) && typeof c.x === 'number' && typeof c.y === 'number') {
      cursors[userId] = { ...(c as unknown as CursorPos), userId }
    } else {
      delete cursors[userId]
    }
    return { cursors }
  })
}

// ── 頻道 ──

async function broadcastSaved(version: number): Promise<void> {
  if (!channel || !channelReady) return
  await channel.send({ type: 'broadcast', event: 'saved', payload: { version, by: selfName || selfEmail } })
}

interface PresenceMeta {
  email: string
  name?: string
  view?: string
  dayId?: string
}

/**
 * 加入專案的即時頻道（私人頻道：資料庫政策只允許專案成員加入，見 migration 07）：
 * - 自己的編輯即時送給其他成員，對方的編輯即時套用到自己畫面上（不用等存檔）。
 * - 其他成員存檔時收到通知，抓最新版做三方合併，把版本號對齊、補上漏掉的即時變更。
 * - presence 顯示目前誰也開著這個專案、各自在看哪一天哪個畫面；另外即時傳送游標位置。
 */
export async function joinProjectChannel(projectId: string): Promise<() => void> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) return () => {}
  selfId = user.id
  selfEmail = user.email ?? ''
  const meta = (user.user_metadata ?? {}) as { full_name?: unknown }
  selfName = typeof meta.full_name === 'string' ? meta.full_name.trim() : ''

  const ch = supabase.channel(`project:${projectId}`, {
    config: { private: true, presence: { key: user.id } },
  })
  ch.on('broadcast', { event: 'patch' }, ({ payload }) => {
    receivePatch(projectId, (payload as { ops?: unknown } | undefined)?.ops)
  })
  ch.on('broadcast', { event: 'cursor' }, ({ payload }) => receiveCursor(payload))
  ch.on('broadcast', { event: 'saved' }, ({ payload }) => {
    const { version, by } = payload as { version: number; by: string }
    const s = useProjectStore.getState()
    if (s.projectId !== projectId || version <= s.version || s.saving || s.conflict) return
    void pullRemote(projectId, by || '其他成員').catch(() => {
      // 抓不到最新版時不打擾，等自己存檔時由版本檢查處理
    })
  })
  ch.on('presence', { event: 'sync' }, () => {
    const state = ch.presenceState<PresenceMeta>()
    const online = Object.entries(state)
      .filter(([key]) => key !== user.id)
      .map(([key, metas]) => {
        const m = metas[metas.length - 1]
        return { userId: key, email: m?.email ?? '', name: m?.name, view: m?.view, dayId: m?.dayId }
      })
    useCollaborators.setState({ online })
    // 離開的人的游標拿掉
    useRemoteCursors.setState((s) => {
      const keep = Object.fromEntries(Object.entries(s.cursors).filter(([id]) => online.some((o) => o.userId === id)))
      return Object.keys(keep).length === Object.keys(s.cursors).length ? s : { cursors: keep }
    })
  })

  // 自己切換畫面或拍攝日時更新 presence（稍微延遲，連續切換只送一次），游標先收起來
  let trackTimer: ReturnType<typeof setTimeout> | null = null
  const track = () => {
    if (!channelReady) return
    const s = useProjectStore.getState()
    void ch.track({ email: selfEmail, name: selfName, view: s.view, dayId: s.currentDayId } satisfies PresenceMeta)
  }
  const unsubscribeStore = useProjectStore.subscribe((s, prev) => {
    // 自己的編輯：稍後送給其他成員（套用外來內容時不送）
    if (s.loadCount !== prev.loadCount) {
      if (liveTimer) clearTimeout(liveTimer)
      liveTimer = null
      liveShadow = s.doc
    } else if (s.doc !== prev.doc && !applyingIncoming && !s.readOnly && !liveTimer) {
      liveTimer = setTimeout(flushLive, LIVE_PATCH_INTERVAL_MS)
    }
    if (s.view === prev.view && s.currentDayId === prev.currentDayId) return
    sendCursor(null)
    if (trackTimer) clearTimeout(trackTimer)
    trackTimer = setTimeout(track, 300)
  })
  liveShadow = useProjectStore.getState().doc

  ch.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      channelReady = true
      track()
      // 剛連上或斷線後重新連上：先和雲端對齊（斷線期間的變更沒有即時收到）
      void pullRemote(projectId)
        .then((res) => {
          if (res === 'conflict') useProjectStore.getState().setCloudState({ conflict: true })
          else if (channelReady) liveInSync = true
        })
        .catch(() => undefined)
    } else {
      channelReady = false
      liveInSync = false
    }
  })
  channel = ch

  return () => {
    unsubscribeStore()
    if (trackTimer) clearTimeout(trackTimer)
    if (liveTimer) clearTimeout(liveTimer)
    if (cursorTimer) clearTimeout(cursorTimer)
    liveTimer = null
    cursorTimer = null
    cursorPending = undefined
    cursorShown = false
    liveShadow = null
    void supabase.removeChannel(ch)
    if (channel === ch) {
      channel = null
      channelReady = false
      liveInSync = false
    }
    useCollaborators.setState({ online: [] })
    useRemoteCursors.setState({ cursors: {} })
  }
}

// ───────────────────────── 成員與分享 ─────────────────────────

export interface MemberInfo {
  userId: string
  email: string
  role: 'owner' | 'editor'
}

export async function listMembers(projectId: string): Promise<{ members: MemberInfo[]; invites: string[] }> {
  const [m, i] = await Promise.all([
    supabase.from('project_members').select('user_id, email, role').eq('project_id', projectId),
    supabase.from('project_invites').select('email').eq('project_id', projectId),
  ])
  if (m.error) throw m.error
  if (i.error) throw i.error
  return {
    members: (m.data ?? [])
      .map((r) => ({ userId: r.user_id as string, email: r.email as string, role: r.role as 'owner' | 'editor' }))
      .sort((a, b) => (a.role === b.role ? a.email.localeCompare(b.email) : a.role === 'owner' ? -1 : 1)),
    invites: (i.data ?? []).map((r) => r.email as string).sort(),
  }
}

/**
 * 邀請成員（專案成員都可以邀請）：
 * 已註冊的 Email 直接加入（'added'）；還沒註冊的先記下來（'invited'），
 * 對方用同一個 Email 註冊並完成信箱驗證、登入後會自動加入。
 */
export async function inviteMember(projectId: string, email: string): Promise<'added' | 'invited'> {
  const { data, error } = await supabase.rpc('invite_member', { p_project_id: projectId, p_email: email })
  if (error) throw error
  return data as 'added' | 'invited'
}

export async function removeMember(projectId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('project_members').delete().eq('project_id', projectId).eq('user_id', userId)
  if (error) throw error
}

export async function cancelInvite(projectId: string, email: string): Promise<void> {
  const { error } = await supabase.from('project_invites').delete().eq('project_id', projectId).eq('email', email)
  if (error) throw error
}

/** 開啟或關閉唯讀分享；回傳分享碼（關閉時為 null） */
export async function setSharing(projectId: string, enabled: boolean): Promise<string | null> {
  const { data, error } = await supabase.rpc('set_project_sharing', { p_id: projectId, p_enabled: enabled })
  if (error) throw error
  const token = (data as string | null) ?? null
  useProjectStore.getState().setCloudState({ shareToken: token })
  return token
}

/** 分享頁：用分享碼讀取唯讀文件 */
export async function openSharedProject(token: string): Promise<void> {
  const { data, error } = await supabase.rpc('get_shared_project', { p_token: token })
  if (error) throw error
  const row = (data as Array<{ id: string; doc: unknown }>)[0]
  if (!row) throw new Error('分享連結已失效或不存在')
  const parsed = parseSchedDocument(row.doc)
  if (!parsed.ok) throw new Error(parsed.error)
  useProjectStore
    .getState()
    .loadDocument(parsed.doc, { projectId: row.id, version: 0, isOwner: false, shareToken: token, readOnly: true })
}
