import { useMemo, useState } from 'react'
import { Link2, RefreshCw } from 'lucide-react'
import { formatBytes, formatDateTime, listProjects, type AdminProject } from '../api'
import { ErrorBox, Loading, useLoad } from '../common'
import { go } from '../router'

export function ProjectTable({ rows, showOwner = true }: { rows: AdminProject[]; showOwner?: boolean }) {
  return (
    <div className="card adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            <th>專案名稱</th>
            {showOwner && <th>擁有者</th>}
            <th className="num">成員</th>
            <th className="num">拍攝日</th>
            <th>最後更新</th>
            <th>分享</th>
            <th className="num">文件</th>
            <th className="num">分鏡圖</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className="clickable" onClick={() => go(`/projects/${p.id}`)}>
              <td>{p.name || '未命名專案'}</td>
              {showOwner && <td>{p.owner_email ?? '—'}</td>}
              <td className="num">{p.member_count}</td>
              <td className="num">{p.day_count}</td>
              <td>
                {formatDateTime(p.updated_at)}
                {p.updated_by_email && <div className="muted adm-sub">{p.updated_by_email}</div>}
              </td>
              <td>
                {p.shared && (
                  <span className="tag">
                    <Link2 size={11} /> 已分享
                  </span>
                )}
              </td>
              <td className="num">{formatBytes(p.doc_bytes)}</td>
              <td className="num">{formatBytes(p.storage_bytes)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={showOwner ? 8 : 7} className="muted adm-empty">
                沒有專案
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export function ProjectsPage() {
  const { data, error, reload } = useLoad(listProjects, 60_000)
  const [query, setQuery] = useState('')
  const [sharedOnly, setSharedOnly] = useState(false)

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data ?? []).filter(
      (p) =>
        (!sharedOnly || p.shared) &&
        (!q || p.name.toLowerCase().includes(q) || (p.owner_email ?? '').toLowerCase().includes(q)),
    )
  }, [data, query, sharedOnly])

  return (
    <div className="adm-page">
      <div className="adm-head">
        <h1>專案{data ? `（${data.length}）` : ''}</h1>
        <button className="btn small" onClick={() => void reload()}>
          <RefreshCw size={13} /> 重新整理
        </button>
      </div>
      <div className="adm-filters">
        <input placeholder="搜尋專案名稱或擁有者 Email" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className={`chip ${sharedOnly ? 'on' : ''}`} onClick={() => setSharedOnly(!sharedOnly)}>
          只看已分享
        </button>
      </div>
      {error && <ErrorBox text={error} />}
      {!data ? <Loading /> : <ProjectTable rows={rows} />}
    </div>
  )
}
