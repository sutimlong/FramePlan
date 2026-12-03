import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('window', { addEventListener: () => {}, location: { pathname: '/' } })

const { parseAdminRoute } = await import('../router')
const { formatBytes, formatRelative, isBanned, isOnline } = await import('../api')

const NOW = new Date('2026-12-03T12:00:00Z').getTime()
const ago = (ms: number) => new Date(NOW - ms).toISOString()

describe('parseAdminRoute', () => {
  it('對應各頁面', () => {
    expect(parseAdminRoute('/')).toEqual({ name: 'overview' })
    expect(parseAdminRoute('/users/')).toEqual({ name: 'users' })
    expect(parseAdminRoute('/projects')).toEqual({ name: 'projects' })
    expect(parseAdminRoute('/users/0D9C1B6E-2F4A-4B8C-9E1D-3A5B7C9D1E2F')).toEqual({
      name: 'user',
      id: '0d9c1b6e-2f4a-4b8c-9e1d-3a5b7c9d1e2f',
    })
  })

  it('不合法的路徑回到總覽', () => {
    expect(parseAdminRoute('/users/abc')).toEqual({ name: 'overview' })
    expect(parseAdminRoute('/secret')).toEqual({ name: 'overview' })
  })
})

describe('狀態判斷與格式', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it('2 分鐘內有回報才算在線', () => {
    expect(isOnline(ago(30_000))).toBe(true)
    expect(isOnline(ago(3 * 60_000))).toBe(false)
    expect(isOnline(null)).toBe(false)
  })

  it('停用時間在未來才算停用中', () => {
    expect(isBanned(new Date(NOW + 1000).toISOString())).toBe(true)
    expect(isBanned(ago(1000))).toBe(false)
    expect(isBanned(null)).toBe(false)
  })

  it('檔案大小與相對時間', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(25 * 1024 * 1024)).toBe('25 MB')
    expect(formatRelative(ago(10_000))).toBe('剛剛')
    expect(formatRelative(ago(5 * 60_000))).toBe('5 分鐘前')
    expect(formatRelative(ago(3 * 3600_000))).toBe('3 小時前')
    expect(formatRelative(null)).toBe('從未')
  })
})
