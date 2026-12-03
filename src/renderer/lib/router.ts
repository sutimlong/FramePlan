import { useSyncExternalStore } from 'react'

/**
 * 極簡路由：只有四種頁面，不值得引入路由套件。
 * Vercel 會把所有路徑導回 index.html（見 vercel.json），由這裡依網址決定畫面。
 */
export type Route =
  | { name: 'projects' }
  | { name: 'editor'; projectId: string }
  | { name: 'share'; token: string }
  | { name: 'notFound' }

const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((l) => l())
}

window.addEventListener('popstate', emit)

export function parseRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/') return { name: 'projects' }
  const editor = /^\/p\/([0-9a-f-]{36})$/i.exec(path)
  if (editor) return { name: 'editor', projectId: editor[1].toLowerCase() }
  const share = /^\/s\/([A-Za-z0-9]+)$/.exec(path)
  if (share) return { name: 'share', token: share[1] }
  return { name: 'notFound' }
}

export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  if (path === window.location.pathname) return
  if (opts.replace) window.history.replaceState(null, '', path)
  else window.history.pushState(null, '', path)
  emit()
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** 目前的路由；網址改變時重新渲染 */
export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname)
}

export const projectPath = (id: string): string => `/p/${id}`
export const shareUrl = (token: string): string => `${window.location.origin}/s/${token}`
