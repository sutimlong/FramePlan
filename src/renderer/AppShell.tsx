import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Printer } from 'lucide-react'
import { useProjectStore } from '@/store/useProjectStore'
import { saveNow } from '@/lib/cloud'
import { ConflictDialog } from './components/cloud/ConflictDialog'
import { RemoteCursors } from './components/cloud/RemoteCursors'
import { Sidebar } from './components/layout/Sidebar'
import { TopBar } from './components/layout/TopBar'
import { DayBar } from './components/layout/DayBar'
import { ProjectView } from './components/project/ProjectView'
import { DayView } from './components/day/DayView'
import { NotesView } from './components/day/NotesView'
import { RundownList } from './components/rundown/RundownList'
import { CastList } from './components/cast/CastList'
import { CastDayCalls } from './components/cast/CastDayCalls'
import { CrewManager } from './components/crew/CrewManager'
import { TransportView } from './components/transport/TransportView'
import { CallsheetPrintView } from './components/print/CallsheetPrintView'
import { PdfExportDialog, openPdfDialog } from './components/print/PdfExportDialog'

function CastPage() {
  return (
    <div className="view-grid">
      <CastList />
      <CastDayCalls />
    </div>
  )
}

function PreviewPage() {
  const scope = useProjectStore((s) => s.printScope)
  const setScope = useProjectStore((s) => s.setPrintScope)
  return (
    <>
      <div className="preview-bar">
        <Printer size={14} />
        <span>預覽與 PDF 範圍：</span>
        <button className={`chip ${scope === 'day' ? 'on' : ''}`} onClick={() => setScope('day')}>
          目前這天
        </button>
        <button className={`chip ${scope === 'all' ? 'on' : ''}`} onClick={() => setScope('all')}>
          全部天數
        </button>
      </div>
      <div className="preview-wrap">
        <CallsheetPrintView />
      </div>
    </>
  )
}

function CurrentView({ view }: { view: string }) {
  switch (view) {
    case 'project':
      return <ProjectView />
    case 'day':
      return <DayView />
    case 'rundown':
      return <RundownList />
    case 'cast':
      return <CastPage />
    case 'crew':
      return <CrewManager />
    case 'transport':
      return <TransportView />
    case 'notes':
      return <NotesView />
    default:
      return <PreviewPage />
  }
}

export default function AppShell() {
  const view = useProjectStore((s) => s.view)
  const loadCount = useProjectStore((s) => s.loadCount)
  const toast = useProjectStore((s) => s.toast)
  const clearToast = useProjectStore((s) => s.clearToast)
  const dayId = useProjectStore((s) => s.currentDayId)

  // 鍵盤快捷鍵：⌘S／Ctrl+S 立即存檔、⌘P／Ctrl+P 匯出 PDF（取代瀏覽器預設的存網頁與直接列印）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      const key = e.key.toLowerCase()
      if (key === 's') {
        e.preventDefault()
        void saveNow()
      } else if (key === 'p') {
        e.preventDefault()
        openPdfDialog()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 照片沒拖進分鏡區、掉在頁面其他地方時，不要讓瀏覽器直接打開圖片而離開編輯器
  useEffect(() => {
    const block = (e: DragEvent) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault()
    }
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  useEffect(() => {
    // 進行中提示（例如匯出 PDF 時的「QR code 製作中…」）不自動消失，
    // 由流程結束時主動清除或由後續提示取代，避免還在 上傳／產生 QR 時提示就先不見。
    if (!toast || toast.kind === 'progress') return
    const t = setTimeout(clearToast, 3500)
    return () => clearTimeout(t)
  }, [toast, clearToast])

  // 切換天數或載入新檔案時，用 key 強制重新掛載，Slate 編輯器才會載入正確內容
  const contentKey = `${loadCount}:${view}:${view === 'project' || view === 'cast' ? 'shared' : dayId}`

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <TopBar />
        <DayBar />
        <div className="content">
          <AnimatePresence mode="wait">
            <motion.div
              key={contentKey}
              className="view"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
            >
              <CurrentView view={view} />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <AnimatePresence>
        {toast && (
          <motion.div
            className={`toast ${toast.kind}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            onClick={clearToast}
          >
            {toast.kind === 'progress' && <Loader2 size={13} className="spin" />}
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
      <RemoteCursors />
      <ConflictDialog />
      <PdfExportDialog />
    </div>
  )
}
