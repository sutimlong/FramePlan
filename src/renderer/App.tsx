import { useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import { useAuth, useHeartbeat } from '@/lib/auth'
import { navigate, parseRoute, usePathname } from '@/lib/router'
import { supabaseConfigured } from '@/lib/supabase'
import { AuthPage } from './components/cloud/AuthPage'
import { EditorPage } from './components/cloud/EditorPage'
import { ProjectsPage } from './components/cloud/ProjectsPage'
import { SharePage } from './components/cloud/SharePage'

/** 最上層：依網址與登入狀態決定顯示哪一頁 */
export default function App() {
  const route = parseRoute(usePathname())
  const auth = useAuth()
  useHeartbeat(auth.session?.user.id)

  useEffect(() => {
    if (route.name === 'notFound') navigate('/', { replace: true })
  }, [route.name])

  if (!supabaseConfigured) {
    return (
      <div className="center-page">
        <p>網站尚未設定雲端資料庫連線。</p>
        <p className="muted">請設定 VITE_SUPABASE_URL 與 VITE_SUPABASE_PUBLISHABLE_KEY（見 .env.example）。</p>
      </div>
    )
  }

  // 唯讀分享頁不需要登入
  if (route.name === 'share') return <SharePage token={route.token} />

  if (auth.loading) {
    return (
      <div className="center-page">
        <Loader2 size={20} className="spin" />
      </div>
    )
  }
  if (auth.recovering) return <AuthPage recovering onRecovered={auth.finishRecovery} />
  if (!auth.session) return <AuthPage />

  if (route.name === 'editor') return <EditorPage key={route.projectId} projectId={route.projectId} />
  return <ProjectsPage email={auth.session.user.email ?? ''} userId={auth.session.user.id} />
}
