import { RefreshCw } from 'lucide-react'
import { formatBytes, formatDateTime, formatRelative, getOverview, isOnline, listUsers } from '../api'
import { ErrorBox, Loading, Stat, UserStatus, useLoad } from '../common'
import { go } from '../router'

/** 總覽：每 30 秒自動更新 */
export function OverviewPage() {
  const overview = useLoad(getOverview, 30_000)
  const users = useLoad(listUsers, 30_000)
  const o = overview.data
  const online = (users.data ?? []).filter((u) => isOnline(u.last_seen_at))
  const recent = (users.data ?? []).slice(0, 8)

  return (
    <div className="adm-page">
      <div className="adm-head">
        <h1>總覽</h1>
        <button
          className="btn small"
          onClick={() => {
            void overview.reload()
            void users.reload()
          }}
        >
          <RefreshCw size={13} /> 重新整理
        </button>
      </div>
      {overview.error && <ErrorBox text={overview.error} />}
      {!o ? (
        <Loading />
      ) : (
        <div className="adm-stats">
          <Stat label="使用者" value={o.users} sub={`已驗證 ${o.confirmedUsers}・停用 ${o.bannedUsers}`} />
          <Stat label="目前在線" value={o.online} sub={`24 小時內活躍 ${o.active24h}`} />
          <Stat label="近 7 天註冊" value={o.signups7d} />
          <Stat label="專案" value={o.projects} sub={`開啟分享 ${o.sharedProjects}`} />
          <Stat label="文件資料" value={formatBytes(o.docBytes)} />
          <Stat label="分鏡圖" value={formatBytes(o.storageBytes)} sub={`${o.storageFiles} 個檔案`} />
        </div>
      )}

      <div className="adm-two">
        <section className="card">
          <div className="card-head">
            <h2>目前在線（{online.length}）</h2>
          </div>
          <div className="card-body">
            {users.data === null ? (
              <Loading />
            ) : online.length === 0 ? (
              <span className="muted">目前沒有人在線</span>
            ) : (
              <ul className="adm-list">
                {online.map((u) => (
                  <li key={u.id}>
                    <button className="link-btn" onClick={() => go(`/users/${u.id}`)}>
                      {u.email}
                    </button>
                    <span className="muted">{formatRelative(u.last_seen_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>最近註冊</h2>
          </div>
          <div className="card-body">
            {users.error && <ErrorBox text={users.error} />}
            {users.data === null ? (
              <Loading />
            ) : (
              <ul className="adm-list">
                {recent.map((u) => (
                  <li key={u.id}>
                    <button className="link-btn" onClick={() => go(`/users/${u.id}`)}>
                      {u.email}
                    </button>
                    <UserStatus user={u} />
                    <span className="muted">{formatDateTime(u.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
