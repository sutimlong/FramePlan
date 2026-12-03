import { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { formatBytes, formatDateTime, formatRelative, isBanned, isOnline, listUsers, type AdminUser } from '../api'
import { ErrorBox, Loading, UserStatus, useLoad } from '../common'
import { go } from '../router'

type Filter = 'all' | 'online' | 'unconfirmed' | 'banned'

const FILTERS: Array<{ key: Filter; label: string; test: (u: AdminUser) => boolean }> = [
  { key: 'all', label: '全部', test: () => true },
  { key: 'online', label: '在線', test: (u) => isOnline(u.last_seen_at) },
  { key: 'unconfirmed', label: '未驗證', test: (u) => !u.email_confirmed_at },
  { key: 'banned', label: '已停用', test: (u) => isBanned(u.banned_until) },
]

export function UsersPage() {
  const { data, error, reload } = useLoad(listUsers, 30_000)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const test = FILTERS.find((f) => f.key === filter)!.test
    return (data ?? []).filter(
      (u) =>
        test(u) &&
        (!q ||
          u.email.toLowerCase().includes(q) ||
          (u.profile?.full_name ?? '').toLowerCase().includes(q) ||
          (u.profile?.phone ?? '').includes(q)),
    )
  }, [data, query, filter])

  return (
    <div className="adm-page">
      <div className="adm-head">
        <h1>使用者{data ? `（${data.length}）` : ''}</h1>
        <button className="btn small" onClick={() => void reload()}>
          <RefreshCw size={13} /> 重新整理
        </button>
      </div>
      <div className="adm-filters">
        <input placeholder="搜尋姓名、Email 或電話" value={query} onChange={(e) => setQuery(e.target.value)} />
        {FILTERS.map((f) => (
          <button key={f.key} className={`chip ${filter === f.key ? 'on' : ''}`} onClick={() => setFilter(f.key)}>
            {f.label}
          </button>
        ))}
      </div>
      {error && <ErrorBox text={error} />}
      {!data ? (
        <Loading />
      ) : (
        <div className="card adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>姓名</th>
                <th>Email</th>
                <th>狀態</th>
                <th>註冊時間</th>
                <th>最後登入</th>
                <th>最後活動</th>
                <th className="num">擁有／參與專案</th>
                <th className="num">檔案大小</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className="clickable" onClick={() => go(`/users/${u.id}`)}>
                  <td>{u.profile?.full_name || <span className="muted">—</span>}</td>
                  <td>
                    {u.email}
                    {u.is_admin && <span className="tag adm-tag">管理員</span>}
                  </td>
                  <td>
                    <UserStatus user={u} />
                  </td>
                  <td>{formatDateTime(u.created_at)}</td>
                  <td>{formatDateTime(u.last_sign_in_at)}</td>
                  <td>{formatRelative(u.last_seen_at)}</td>
                  <td className="num">
                    {u.owned_projects}／{u.member_projects}
                  </td>
                  <td className="num">{formatBytes(u.doc_bytes + u.storage_bytes)}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted adm-empty">
                    沒有符合條件的使用者
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
