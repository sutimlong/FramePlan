import { describe, expect, it, vi } from 'vitest'

// router 模組載入時會監聽 popstate；測試環境沒有 window，給一個最小的替身
vi.stubGlobal('window', { addEventListener: () => {}, location: { pathname: '/' } })

const { parseRoute } = await import('../router')

describe('parseRoute', () => {
  it('首頁是專案清單', () => {
    expect(parseRoute('/')).toEqual({ name: 'projects' })
    expect(parseRoute('')).toEqual({ name: 'projects' })
  })

  it('登入、註冊與入口網站各有自己的網址', () => {
    expect(parseRoute('/login')).toEqual({ name: 'login' })
    expect(parseRoute('/signup/')).toEqual({ name: 'signup' })
    expect(parseRoute('/about')).toEqual({ name: 'about' })
  })

  it('編輯器路徑帶專案 id（統一轉小寫）', () => {
    expect(parseRoute('/p/0D9C1B6E-2F4A-4B8C-9E1D-3A5B7C9D1E2F')).toEqual({
      name: 'editor',
      projectId: '0d9c1b6e-2f4a-4b8c-9e1d-3a5b7c9d1e2f',
    })
  })

  it('結尾斜線不影響判斷', () => {
    expect(parseRoute('/s/abc123/')).toEqual({ name: 'share', token: 'abc123' })
  })

  it('不合法的 id 或未知路徑視為找不到', () => {
    expect(parseRoute('/p/not-a-uuid')).toEqual({ name: 'notFound' })
    expect(parseRoute('/s/../../etc')).toEqual({ name: 'notFound' })
    expect(parseRoute('/admin')).toEqual({ name: 'notFound' })
  })
})
