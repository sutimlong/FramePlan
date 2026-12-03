import { CalendarDays, Car, Clapperboard, Eye, Info, StickyNote, Star, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { useProjectStore as useSchedStore } from '@/store/useProjectStore'
import type { ViewKey } from '@/store/useProjectStore'
import { getAppName } from '@/lib/appInfo'
import { APP_VERSION } from '@/lib/defaults'
import { cx } from '@/lib/utils'
import { navigate } from '@/lib/router'
import { PresenceDots } from './PresenceDots'

const ITEMS: Array<{ key: ViewKey; label: string; icon: ReactNode }> = [
  { key: 'project', label: '專案設定', icon: <Info size={17} /> },
  { key: 'day', label: '本日資訊', icon: <CalendarDays size={17} /> },
  { key: 'rundown', label: '行程表', icon: <Clapperboard size={17} /> },
  { key: 'cast', label: '演員', icon: <Star size={17} /> },
  { key: 'crew', label: '工作人員', icon: <Users size={17} /> },
  { key: 'transport', label: '車表安排', icon: <Car size={17} /> },
  { key: 'notes', label: '本日備註', icon: <StickyNote size={17} /> },
]

export function Sidebar() {
  const view = useSchedStore((s) => s.view)
  const setView = useSchedStore((s) => s.setView)
  return (
    <nav className="sidebar">
      <button className="brand brand-link" title="回到專案清單" onClick={() => navigate('/')}>
        {getAppName()}
      </button>
      {ITEMS.map((i) => (
        <button key={i.key} className={cx('nav-item', view === i.key && 'active')} onClick={() => setView(i.key)}>
          {i.icon}
          {i.label}
          <PresenceDots match={(c) => c.view === i.key} />
        </button>
      ))}
      <button 
        className={cx('nav-item preview-btn', view === 'preview' && 'active')} 
        onClick={() => setView('preview')}
      >
        <Eye size={17} />
        通告表預覽
        <PresenceDots match={(c) => c.view === 'preview'} />
      </button>
      {/* 版本號固定顯示在左下角；來源與 package.json 的 version 同步 */}
      <div className="app-version">版本 {APP_VERSION}</div>
    </nav>
  )
}
