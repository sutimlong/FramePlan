import { collaboratorColor, collaboratorName, useCollaborators, type Collaborator } from '@/lib/cloud'

/** 不分天數的畫面：在這些畫面上的人不標在拍攝日分頁上 */
export const SHARED_VIEWS = new Set(['project', 'cast', 'crew'])

export const VIEW_LABELS: Record<string, string> = {
  project: '專案設定',
  day: '本日資訊',
  rundown: '行程表',
  cast: '演員',
  crew: '工作人員',
  transport: '車表安排',
  notes: '本日備註',
  preview: '通告表預覽',
}

export function Avatar({ c, small }: { c: Collaborator; small?: boolean }) {
  return (
    <span
      className={`avatar${small ? ' small' : ''}`}
      style={{ background: collaboratorColor(c.userId) }}
      title={`${collaboratorName(c)}（${c.email}）`}
    >
      {(collaboratorName(c)[0] ?? '?').toUpperCase()}
    </span>
  )
}

/** 顯示符合條件的其他成員小頭像（例如：正在看這一天的人、正在這個畫面的人） */
export function PresenceDots({ match }: { match: (c: Collaborator) => boolean }) {
  const online = useCollaborators((s) => s.online)
  const here = online.filter(match)
  if (here.length === 0) return null
  return (
    <span className="presence-dots" title={`${here.map((c) => collaboratorName(c)).join('、')} 也在這裡`}>
      {here.slice(0, 3).map((c) => (
        <Avatar key={c.userId} c={c} small />
      ))}
      {here.length > 3 && <span className="avatar small more">+{here.length - 3}</span>}
    </span>
  )
}
