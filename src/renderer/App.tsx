import { Suspense, lazy, useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import { useAuth, useHeartbeat } from '@/lib/auth'
import { navigate, parseRoute, usePathname } from '@/lib/router'
import { supabaseConfigured } from '@/lib/supabase'
import { AuthPage } from './components/cloud/AuthPage'
import { EditorPage } from './components/cloud/EditorPage'
import { ProjectsPage } from './components/cloud/ProjectsPage'
import { SharePage } from './components/cloud/SharePage'

/** 入口網站另外打包：已登入的使用者直接進專案清單，不必下載這一頁 */
const LandingPage = lazy(() => import('./components/landing/LandingPage'))

function Loading() {
  return (
    <div className="center-page">
      <Loader2 size={20} className="spin" />
    </div>
  )
}

/** 最上層：依網址與登入狀態決定顯示哪一頁 */
export default function App() {
  const route = parseRoute(usePathname())
  const auth = useAuth()
  useHeartbeat(auth.session?.user.id)

  const signedIn = Boolean(auth.session)
  const onAuthRoute = route.name === 'login' || route.name === 'signup'

  useEffect(() => {
    if (route.name === 'notFound') navigate('/', { replace: true })
    // 已登入就不用停在登入／註冊頁：登入成功後也是靠這裡回到專案清單
    else if (onAuthRoute && signedIn && !auth.recovering) navigate('/', { replace: true })
  }, [route.name, onAuthRoute, signedIn, auth.recovering])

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

  if (auth.loading) return <Loading />
  if (auth.recovering) return <AuthPage recovering onRecovered={auth.finishRecovery} />

  const landing = (
    <Suspense fallback={<Loading />}>
      <LandingPage signedIn={signedIn} />
    </Suspense>
  )
  if (route.name === 'about') return landing

  if (!auth.session) {
    // 首頁：還沒登入的訪客看到的是入口網站
    if (route.name === 'projects') return landing
    if (onAuthRoute) return <AuthPage key={route.name} initialMode={route.name === 'signup' ? 'signup' : 'signin'} />
    // 其他需要登入的網址（例如同事貼來的專案連結）：原地登入，登入後直接留在那一頁
    return <AuthPage />
  }

  if (route.name === 'editor') return <EditorPage key={route.projectId} projectId={route.projectId} />
  return <ProjectsPage email={auth.session.user.email ?? ''} userId={auth.session.user.id} />
}
