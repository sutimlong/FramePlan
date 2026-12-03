import { useSyncExternalStore } from 'react'

/** 後台路由：/、/users、/users/:id、/projects、/projects/:id */
export type AdminRoute =
  | { name: 'overview' }
  | { name: 'users' }
  | { name: 'user'; id: string }
  | { name: 'projects' }
  | { name: 'project'; id: string }

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
window.addEventListener('popstate', emit)

const UUID = '([0-9a-f-]{36})'

export function parseAdminRoute(pathname: string): AdminRoute {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/users') return { name: 'users' }
  if (path === '/projects') return { name: 'projects' }
  const user = new RegExp(`^/users/${UUID}$`, 'i').exec(path)
  if (user) return { name: 'user', id: user[1].toLowerCase() }
  const project = new RegExp(`^/projects/${UUID}$`, 'i').exec(path)
  if (project) return { name: 'project', id: project[1].toLowerCase() }
  return { name: 'overview' }
}

export function go(path: string): void {
  if (path === window.location.pathname) return
  window.history.pushState(null, '', path)
  window.scrollTo(0, 0)
  emit()
}

export function useAdminRoute(): AdminRoute {
  const path = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => window.location.pathname,
  )
  return parseAdminRoute(path)
}
