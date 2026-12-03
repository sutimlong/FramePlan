import QRCode from 'qrcode'
import { useProjectStore as useSchedStore } from '@/store/useProjectStore'
import { inlineDocAssets, prefetchAssetUrls } from './assets'
import { shareUrl } from './router'
import { errorText } from './supabase'

/** 檔名不可用的字元換成底線 */
function safeName(name: string, fallback: string): string {
  return name.trim().replace(/[\\/:*?"<>|]/g, '_') || fallback
}

/** 匯出 .sched 檔（圖片內嵌為 base64，離線或舊版桌面程式也能開） */
export async function exportSchedFile(): Promise<void> {
  const s = useSchedStore.getState()
  s.showToast('progress', '準備匯出檔案…')
  try {
    const doc = await inlineDocAssets(s.doc)
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${safeName(doc.project.projectName, '通告表')}.sched`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    useSchedStore.getState().showToast('info', '已匯出 .sched 檔')
  } catch (err) {
    useSchedStore.getState().showToast('error', `匯出失敗：${errorText(err)}`)
  }
}

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))

/** 等待預覽容器掛載完成（不使用固定時間等待，避免機器快慢造成空白 PDF） */
async function waitForPrintRoot(timeoutMs = 10_000): Promise<HTMLElement | null> {
  const deadline = performance.now() + timeoutMs
  for (;;) {
    const el = document.getElementById('print-root')
    if (el) return el
    if (performance.now() >= deadline) return null
    await nextFrame()
  }
}

/** 等待單張圖片載入完成（含失敗與逾時，避免卡住整個匯出流程） */
function waitForImage(img: HTMLImageElement, timeoutMs = 5_000): Promise<void> {
  if (img.complete) return Promise.resolve()
  return new Promise((resolve) => {
    const done = (): void => {
      img.removeEventListener('load', done)
      img.removeEventListener('error', done)
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(done, timeoutMs)
    img.addEventListener('load', done)
    img.addEventListener('error', done)
  })
}

/** 等待字型與所有圖片就緒，並確認瀏覽器已完成排版與繪製 */
async function waitForPrintAssets(root: HTMLElement | null): Promise<void> {
  try {
    await document.fonts?.ready
  } catch {
    // 字型載入失敗不影響匯出，忽略
  }
  // 圖片網址是非同步取得的：多等幾個 frame 讓 React 把新網址寫進 <img>
  await nextFrame()
  await nextFrame()
  const images = root ? Array.from(root.querySelectorAll('img')) : []
  await Promise.all(images.map((img) => waitForImage(img)))
  await nextFrame()
  await nextFrame()
}

/** 等待尾頁的 QR code 圖片渲染並載入完成（React commit + data URL 載入） */
async function waitForQr(timeoutMs = 10_000): Promise<void> {
  const deadline = performance.now() + timeoutMs
  for (;;) {
    const img = document.querySelector<HTMLImageElement>('img.cs-qr')
    if (img?.complete) return
    if (performance.now() >= deadline) return
    await nextFrame()
  }
}

/** 列印對話框關閉（無論存成 PDF 或取消）後才繼續 */
function printAndWait(): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      window.removeEventListener('afterprint', done)
      resolve()
    }
    window.addEventListener('afterprint', done)
    window.print()
    // 部分瀏覽器的 print() 是同步阻塞且不觸發 afterprint；此時 print() 返回就代表結束
    setTimeout(done, 0)
  })
}

/**
 * 匯出 PDF：切到預覽畫面、等圖片就緒，開啟瀏覽器列印對話框讓使用者「另存為 PDF」。
 * 有開啟唯讀分享時，尾頁會附上分享頁的 QR code，劇組掃描就能看到最新版。
 */
export interface PdfOptions {
  /** 要輸出的拍攝日 id（依文件中的順序輸出） */
  dayIds: string[]
  /** 是否在尾頁附上唯讀分享的 QR code（需已開啟分享） */
  includeQr: boolean
}

export async function exportPdf(options: PdfOptions): Promise<void> {
  const s = useSchedStore.getState()
  const dayIds = s.doc.days.filter((d) => options.dayIds.includes(d.id)).map((d) => d.id)
  if (dayIds.length === 0) {
    s.showToast('error', '請至少選擇一天')
    return
  }
  const prevView = s.view
  s.setPrintDayIds(dayIds)
  s.setView('preview')
  s.setShareQr(null)

  if (options.includeQr && s.shareToken) {
    try {
      s.setShareQr(await QRCode.toDataURL(shareUrl(s.shareToken), { width: 512, margin: 1 }))
      await waitForQr()
    } catch {
      s.showToast('error', '產生 QR code 失敗，將匯出不含 QR 的版本')
      s.setShareQr(null)
    }
  }

  try {
    await prefetchAssetUrls(Object.values(s.doc.assets))
    await waitForPrintAssets(await waitForPrintRoot())

    // 瀏覽器「另存為 PDF」預設用頁面標題當檔名
    const prevTitle = document.title
    document.title = safeName(s.doc.project.projectName, '通告表')
    await printAndWait()
    document.title = prevTitle
  } finally {
    const after = useSchedStore.getState()
    after.setShareQr(null)
    after.setPrintDayIds(null)
    after.setView(prevView)
  }
}
