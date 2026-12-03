import { STORYBOARD_BUCKET, supabase } from '@/lib/supabase'

/**
 * 後台資料存取：全部透過 admin_* 資料庫函式，
 * 每個函式都會先檢查呼叫者是不是管理員，不是就直接丟錯。
 */

export interface Overview {
  users: number
  confirmedUsers: number
  bannedUsers: number
  signups7d: number
  online: number
  active24h: number
  projects: number
  sharedProjects: number
  docBytes: number
  storageBytes: number
  storageFiles: number
}

export interface AdminUser {
  id: string
  email: string
  created_at: string
  email_confirmed_at: string | null
  last_sign_in_at: string | null
  last_seen_at: string | null
  banned_until: string | null
  is_admin: boolean
  owned_projects: number
  member_projects: number
  doc_bytes: number
  storage_bytes: number
  /** 註冊時填寫的資料；舊帳號或尚未執行 migration 6 時可能是空的 */
  profile?: {
    full_name: string | null
    phone: string | null
    country: string | null
    city: string | null
  } | null
}

export interface AdminProject {
  id: string
  name: string
  owner_id: string
  owner_email: string | null
  member_count: number
  member_ids: string[]
  day_count: number
  version: number
  created_at: string
  updated_at: string
  updated_by_email: string | null
  shared: boolean
  doc_bytes: number
  storage_bytes: number
}

export interface AdminProjectDetail {
  id: string
  name: string
  doc: unknown
  version: number
  shareToken: string | null
  createdAt: string
  updatedAt: string
  members: Array<{ userId: string; email: string; role: 'owner' | 'editor' }>
  invites: string[]
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export const isAdmin = () => rpc<boolean>('admin_whoami')
export const getOverview = () => rpc<Overview>('admin_overview')
export const listUsers = () => rpc<AdminUser[]>('admin_list_users')
export const listProjects = () => rpc<AdminProject[]>('admin_list_projects')
export const getProject = (id: string) => rpc<AdminProjectDetail>('admin_get_project', { p_id: id })

export const setUserBanned = (userId: string, banned: boolean) =>
  rpc<void>('admin_set_user_banned', { p_user_id: userId, p_banned: banned })

export const disableSharing = (projectId: string) => rpc<void>('admin_disable_sharing', { p_id: projectId })

/** 刪除專案的所有分鏡圖（管理員可刪除任何專案的檔案） */
async function removeStoryboards(projectId: string): Promise<void> {
  const bucket = supabase.storage.from(STORYBOARD_BUCKET)
  for (;;) {
    const { data, error } = await bucket.list(projectId, { limit: 100 })
    if (error || !data || data.length === 0) return
    const { error: rmError } = await bucket.remove(data.map((f) => `${projectId}/${f.name}`))
    if (rmError) return
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  await removeStoryboards(projectId)
  await rpc<void>('admin_delete_project', { p_id: projectId })
}

/** 刪除使用者與他擁有的專案，再清掉那些專案的分鏡圖 */
export async function deleteUser(userId: string): Promise<void> {
  const projectIds = await rpc<string[]>('admin_delete_user', { p_user_id: userId })
  await Promise.all((projectIds ?? []).map(removeStoryboards))
}

// ───────────────────────── 顯示格式 ─────────────────────────

/** 2 分鐘內有回報就算在線（主網站每分鐘回報一次） */
export function isOnline(lastSeen: string | null): boolean {
  return !!lastSeen && Date.now() - new Date(lastSeen).getTime() < 2 * 60_000
}

export function isBanned(bannedUntil: string | null): boolean {
  return !!bannedUntil && new Date(bannedUntil).getTime() > Date.now()
}

export function formatBytes(n: number): string {
  if (!n) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  const v = n / 1024 ** i
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  const pad = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 「3 分鐘前」這類相對時間 */
export function formatRelative(iso: string | null): string {
  if (!iso) return '從未'
  const diff = Date.now() - new Date(iso).getTime()
  const min = Math.floor(diff / 60_000)
  if (min < 1) return '剛剛'
  if (min < 60) return `${min} 分鐘前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小時前`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day} 天前`
  return formatDateTime(iso)
}
