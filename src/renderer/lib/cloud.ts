import { create } from 'zustand'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { SchedDocument } from '@shared/schema'
import { useProjectStore } from '@/store/useProjectStore'
import { removeProjectAssets, uploadDocAssets } from './assets'
import { createEmptyDocument } from './defaults'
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
 * 把雲端的新版本併進目前的編輯內容。
 * 回傳 'applied'：已套用（自己沒有未存的變更、或合併沒有衝突）；
 * 'conflict'：雙方改了同一個欄位，需要使用者決定；'stale'：專案已切換或版本不是更新的。
 */
async function pullRemote(projectId: string, by?: string): Promise<'applied' | 'conflict' | 'stale'> {
  const remote = await fetchRemote(projectId)
  // 等待網路期間可能又有編輯，一律以「現在」的狀態合併
  const s = useProjectStore.getState()
  if (s.projectId !== projectId || remote.version <= s.version) return 'stale'
  if (!s.dirty || !baseDoc) {
    baseDoc = remote.doc
    s.applyRemote(remote.doc, remote.version, false)
    if (by) s.showToast('info', `${by} 更新了內容，已同步`)
    return 'applied'
  }
  const { merged, conflicts } = mergeDocuments(baseDoc, s.doc, remote.doc)
  if (conflicts.length > 0) return 'conflict'
  baseDoc = remote.doc
  s.applyRemote(merged, remote.version, true)
  if (by) s.showToast('info', `已併入 ${by} 的更新`)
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
  /** 對方目前看的畫面與拍攝日（由 presence 即時更新） */
  view?: string
  dayId?: string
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

let channel: RealtimeChannel | null = null
let selfEmail = ''

async function broadcastSaved(version: number): Promise<void> {
  await channel?.send({ type: 'broadcast', event: 'saved', payload: { version, by: selfEmail } })
}

interface PresenceMeta {
  email: string
  view?: string
  dayId?: string
}

/**
 * 加入專案的即時頻道：
 * - 其他成員存檔時收到通知，立刻抓最新版：自己沒有未存的變更就直接套用；
 *   有的話做三方合併（改不同地方會自動合併），只有改到同一個欄位才請使用者決定。
 * - presence 顯示目前誰也開著這個專案，以及各自在看哪一天、哪個畫面。
 * 頻道只傳通知與畫面位置，實際資料一律從資料庫讀取，仍受 RLS 保護。
 */
export async function joinProjectChannel(projectId: string): Promise<() => void> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) return () => {}
  selfEmail = user.email ?? ''

  const ch = supabase.channel(`project:${projectId}`, { config: { presence: { key: user.id } } })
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
        return { userId: key, email: m?.email ?? '', view: m?.view, dayId: m?.dayId }
      })
    useCollaborators.setState({ online })
  })

  // 自己切換畫面或拍攝日時更新 presence（稍微延遲，連續切換只送一次）
  let trackTimer: ReturnType<typeof setTimeout> | null = null
  let subscribed = false
  const track = () => {
    if (!subscribed) return
    const s = useProjectStore.getState()
    void ch.track({ email: selfEmail, view: s.view, dayId: s.currentDayId } satisfies PresenceMeta)
  }
  const unsubscribeStore = useProjectStore.subscribe((s, prev) => {
    if (s.view === prev.view && s.currentDayId === prev.currentDayId) return
    if (trackTimer) clearTimeout(trackTimer)
    trackTimer = setTimeout(track, 300)
  })

  ch.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      subscribed = true
      track()
    }
  })
  channel = ch

  return () => {
    unsubscribeStore()
    if (trackTimer) clearTimeout(trackTimer)
    void supabase.removeChannel(ch)
    if (channel === ch) channel = null
    useCollaborators.setState({ online: [] })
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
