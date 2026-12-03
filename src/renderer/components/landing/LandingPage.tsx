/**
 * 入口網站：介紹 FramePlan 能做什麼、解決哪些問題、適合誰用。
 * 未登入的訪客在首頁（/）看到這一頁；已登入的人可以從 /about 看到。
 *
 * 視覺規範見專案根目錄的 DESIGN.md；樣式集中在 styles/landing.css，class 一律以 lp- 開頭，
 * 不和編輯器的全域樣式互相影響。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode, RefObject } from 'react'
import { Menu, Pause, Play, X } from 'lucide-react'
import { getAppName } from '@/lib/appInfo'
import { navigate } from '@/lib/router'
import {
  CallsheetPageOne,
  CallsheetPageTwo,
  CastMock,
  CrewMock,
  EditorMock,
  Laptop,
  QrCode,
  RundownMock,
  ShareLinkMock,
  SharePhone,
  TransportMock,
  WeatherMock,
} from './LandingMocks'
import '../../styles/landing.css'

const APP = getAppName()
const PAGE_TITLE = `${APP}｜影視通告表與拍攝行程製作工具`

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * 中文標題的斷行單位：包起來的詞組盡量不拆成兩行，詞組之間（<wbr>）是優先的斷行位置。
 * 標題在 CSS 設了 word-break: keep-all，沒有標點的地方要靠這個才知道可以在哪裡換行。
 */
function N({ children }: { children: ReactNode }) {
  return (
    <>
      <span className="lp-nb">{children}</span>
      <wbr />
    </>
  )
}

/** 站內連結：用路由切換頁面，不重新載入；保留 href 讓「在新分頁開啟」照常運作 */
function SpaLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    window.scrollTo(0, 0)
    navigate(to)
  }
  return (
    <a href={to} className={className} onClick={onClick}>
      {children}
    </a>
  )
}

/** 產品標誌（單色線條版，對應網站圖示的時間軸圖案） */
function Glyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M5 2.5v19" />
      <circle cx="5" cy="7" r="2.3" fill="#fff" />
      <circle cx="5" cy="15" r="1.7" fill="#fff" />
      <rect x="10.5" y="4.8" width="11" height="4.4" rx="2.2" fill="currentColor" />
      <rect x="10.5" y="12.8" width="7.5" height="4.4" rx="2.2" />
    </svg>
  )
}

/** 捲動到畫面內才淡入：進場動畫只在這個 class 加上之後才生效，沒有動畫時內容照常顯示 */
function useReveal(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const root = ref.current
    if (!root || reducedMotion() || !('IntersectionObserver' in window)) return
    root.classList.add('lp-anim')
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          e.target.classList.add('is-in')
          io.unobserve(e.target)
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    )
    root.querySelectorAll('.lp-reveal').forEach((el) => io.observe(el))
    return () => {
      io.disconnect()
      root.classList.remove('lp-anim')
    }
  }, [ref])
}

/* ───────── 內容 ───────── */

const SITE_LINKS = [
  ['重點功能', '#highlights'],
  ['解決的問題', '#solutions'],
  ['功能介紹', '#rundown'],
  ['適用對象', '#who'],
  ['使用流程', '#how'],
  ['常見問題', '#faq'],
] as const

const CHAPTER_LINKS = [
  ['行程表', '#rundown'],
  ['演員與劇組', '#people'],
  ['車表', '#transport'],
  ['天氣', '#weather'],
  ['多人協作', '#collab'],
  ['輸出與分享', '#share'],
  ['資料安全', '#security'],
] as const

interface Highlight {
  key: string
  kicker: string
  title: ReactNode
  /** 給輔助科技的畫面說明 */
  alt: string
  visual: ReactNode
}

const HIGHLIGHTS: Highlight[] = [
  {
    key: 'all',
    kicker: '集中管理',
    title: (
      <>
        <N>場次、演員、劇組、車表、天氣，</N>
        <N>全部在同一個地方。</N>
      </>
    ),
    alt: 'FramePlan 編輯器：左側是各個功能頁，中間是當天的行程表',
    visual: <EditorMock />,
  },
  {
    key: 'collab',
    kicker: '多人協作',
    title: (
      <>
        <N>全劇組一起編輯，</N>
        <N>改動即時出現在每個人的畫面上。</N>
      </>
    ),
    alt: '多位成員同時編輯同一份行程表，畫面上看得到其他人的游標',
    visual: <EditorMock collab />,
  },
  {
    key: 'pdf',
    kicker: '專業輸出',
    title: (
      <>
        <N>填好資料，</N>
        <N>就是一份排版完成的 A4 通告表。</N>
      </>
    ),
    alt: '匯出的 A4 橫式通告表第一頁',
    visual: <CallsheetPageOne />,
  },
  {
    key: 'weather',
    kicker: '自動天氣',
    title: (
      <>
        <N>輸入拍攝地，</N>
        <N>天氣與日出日落自己填好。</N>
      </>
    ),
    alt: '自動填入的天氣：最高最低溫、天氣概況與日出日落時間',
    visual: <WeatherMock />,
  },
  {
    key: 'transport',
    kicker: '車表檢查',
    title: (
      <>
        <N>超載、重複排人，</N>
        <N>出車前就先抓出來。</N>
      </>
    ),
    alt: '車表檢查結果：列出超載、同一人排進兩台車等問題',
    visual: <TransportMock />,
  },
  {
    key: 'share',
    kicker: '即時分享',
    title: (
      <>
        <N>一條連結，</N>
        <N>全劇組的手機上永遠是最新版。</N>
      </>
    ),
    alt: '手機上打開唯讀分享連結，直接看到通告表',
    visual: <SharePhone />,
  },
]

const SOLUTIONS = [
  {
    before: '通告表版本滿天飛',
    beforeText: '「通告_v3_最終版_再改.pdf」在群組裡傳了五次，沒有人確定哪一份才是最新的。',
    after: '一條永遠最新的連結',
    afterText: '開啟唯讀分享，全劇組用同一條連結或 QR code 看到的永遠是最新版；不想公開時，隨時關掉。',
  },
  {
    before: '排版比排戲還花時間',
    beforeText: '試算表的格線對不齊、欄寬跑掉、表格換頁被切成兩半，每改一次就重排一次。',
    after: '填資料就好，版面自動排好',
    afterText: '每個拍攝日自動排成 A4 橫式通告表，表頭、頁碼、跨頁的框線都處理好了。',
  },
  {
    before: '多人改同一份檔案，互相覆蓋',
    beforeText: '製片改車表、副導改場次，檔案傳來傳去，最後總有人的修改不見了。',
    after: '同時編輯，改動不會消失',
    afterText: '所有人直接改同一份資料，內容即時同步；各改各的欄位會自動合併，不用再比對版本。',
  },
  {
    before: '排車全靠人腦',
    beforeText: '到了集合地點才發現九個人要擠八人座，或是同一位演員被排進兩台車。',
    after: '有問題，車表先告訴你',
    afterText: '超載、乘客當天沒有通告、一人排進兩台車、缺司機或出發時間，都會直接列出來。',
  },
  {
    before: '天氣和日出日落要另外查',
    beforeText: '每個拍攝日都要開好幾個網頁，把溫度、降雨機率和日落時間抄回通告表。',
    after: '輸入地點，自動填入',
    afterText: '依拍攝地帶入預報、最高最低溫與日出日落；日期太遠就改用歷史氣候，並標示為預估。',
  },
  {
    before: '資料散落在各個地方',
    beforeText: '演員名單在試算表、車表在訊息裡、分鏡在雲端資料夾，要用時到處找。',
    after: '一個專案裝下全部',
    afterText: '演員、工作人員、場次、分鏡與車輛共用同一份資料，改一個地方，通告表跟著更新。',
  },
] as const

const AUDIENCES = [
  {
    who: '製片與執行製片',
    title: '一份資料，管完整個案子。',
    text: '劇組名單、車輛與聯絡人只要建一次，每個拍攝日直接沿用；隔天行程差不多，就用「複製此天」再微調。',
  },
  {
    who: '導演組與副導',
    title: '行程、鏡號、分鏡，排在同一列。',
    text: '每場的時間、鏡頭運動與分鏡圖並排呈現，現場要調整順序，拖一下就好。',
  },
  {
    who: '各部門與演員',
    title: '點開連結，就是自己的通告。',
    text: '不用安裝、不用註冊。通告時間、車次、部門備註與拍攝地點，手機打開就能看。',
  },
  {
    who: '學生與獨立劇組',
    title: '第一次做通告表，也能做得完整。',
    text: '地點、最近醫院、安全標語、天氣與演員通告，該有的欄位都準備好了，照著填就不會漏。',
  },
] as const

const GENRES = ['電影長片', '影集', '廣告', 'MV', '短片', '畢業製作', '紀錄片外景'] as const

const STEPS = [
  { title: '建立專案', text: '填入片名、製作公司與主要聯絡人，再加入演員、工作人員與車輛。這些資料全案共用。' },
  { title: '排好每一天', text: '新增拍攝日，排場次、設定每個人的通告時間與車次。天氣與日出日落自動帶入。' },
  { title: '發給全劇組', text: '匯出 PDF，或開啟唯讀分享，把連結或 QR code 貼到群組。之後再改，大家看到的都是最新版。' },
] as const

const FACTS = [
  { value: '1.5', unit: '秒', text: '停止輸入後約 1.5 秒自動存到雲端' },
  { value: '6', unit: '種', text: '演員通告狀態，從開工到收工都能標示' },
  { value: '4', unit: '項', text: '車表自動檢查，出車前先抓出問題' },
  { value: '0', unit: '安裝', text: '打開瀏覽器、登入，就能開始' },
] as const

const FAQS = [
  {
    q: '需要安裝軟體嗎？',
    a: '不用。FramePlan 是網頁版，用瀏覽器打開、登入就能開始，換一台電腦也能接著編輯。匯出 PDF 建議使用 Chrome 或 Edge，每一頁下方會自動加上頁碼。',
  },
  {
    q: '可以很多人同時編輯同一個專案嗎？',
    a: '可以。在「共用」視窗輸入 Email 邀請成員，大家的修改會即時同步，還看得到彼此的游標與正在看的畫面。如果網路中斷期間剛好和別人改到同一個欄位，重新連線後會請你選擇要保留哪一個版本。',
  },
  {
    q: '劇組成員沒有帳號，也能看通告表嗎？',
    a: '可以。專案擁有者開啟「唯讀分享連結」後，拿到連結的人不用登入，就能在手機或電腦上看通告表，而且永遠是最新版。',
  },
  {
    q: '想邀請的人還沒註冊，怎麼辦？',
    a: '先邀請沒關係。對方之後用同一個 Email 註冊、完成信箱驗證並登入，就會自動加入專案。',
  },
  {
    q: '怎麼匯出 PDF？',
    a: '按「匯出 PDF」選擇要輸出的天數，接著在瀏覽器的列印視窗把目的地選成「另存為 PDF」，勾選「背景圖形」並關閉「頁首和頁尾」。',
  },
  {
    q: '以前用桌面版做的 .sched 檔還能用嗎？',
    a: '可以直接匯入，分鏡圖也會一起帶進來。任何時候都能再把專案匯出成 .sched 檔備份。',
  },
  {
    q: '天氣資料是從哪裡來的？',
    a: '天氣預報與歷史氣候資料來自 Open-Meteo，日出日落時間來自 sunrisesunset.io。拍攝日超出預報範圍時會改用歷史氣候，並清楚標示為「預估」；自動填入之後，你仍然可以手動修改。',
  },
  {
    q: '可以用手機編輯嗎？',
    a: '編輯畫面的欄位比較多，建議在電腦上操作。要看通告表的話，用手機開分享連結最方便。',
  },
] as const

/* ───────── 重點功能輪播 ───────── */

const SLIDE_MS = 5500

function Highlights({ primary }: { primary: ReactNode }) {
  const sectionRef = useRef<HTMLElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [playing, setPlaying] = useState(() => !reducedMotion())
  const [inView, setInView] = useState(false)

  const goTo = useCallback((i: number) => {
    const track = trackRef.current
    const card = track?.children[i] as HTMLElement | undefined
    if (!track || !card) return
    track.scrollTo({
      left: card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    })
  }, [])

  // 目前在中間的是哪一張（使用者自己滑動時也要跟著更新）
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const mid = track.scrollLeft + track.clientWidth / 2
        let best = 0
        let bestDist = Infinity
        Array.from(track.children).forEach((el, i) => {
          const c = el as HTMLElement
          const dist = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid)
          if (dist < bestDist) {
            bestDist = dist
            best = i
          }
        })
        setActive(best)
      })
    }
    track.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      track.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [])

  // 只有這一區在畫面上時才自動播放
  useEffect(() => {
    const el = sectionRef.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const running = playing && inView
  useEffect(() => {
    if (!running) return
    const t = window.setTimeout(() => goTo((active + 1) % HIGHLIGHTS.length), SLIDE_MS)
    return () => window.clearTimeout(t)
  }, [running, active, goTo])

  const stop = () => setPlaying(false)

  return (
    <section className="lp-band lp-highlights" id="highlights" ref={sectionRef}>
      <div className="lp-wrap lp-hl-head lp-reveal">
        <h2 className="lp-h2">先看重點。</h2>
        {primary}
      </div>
      <div
        className="lp-hl-track"
        ref={trackRef}
        role="group"
        aria-roledescription="輪播"
        aria-label="重點功能"
        tabIndex={0}
        onPointerDown={stop}
        onKeyDown={stop}
        onWheel={(e) => {
          if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) stop()
        }}
      >
        {HIGHLIGHTS.map((h, i) => (
          <article key={h.key} className={`lp-hl-card lp-hl-${h.key}`} aria-label={`${i + 1} / ${HIGHLIGHTS.length}`}>
            <div className="lp-hl-text">
              <p className="lp-hl-kicker">{h.kicker}</p>
              <h3 className="lp-h3">{h.title}</h3>
            </div>
            <figure className="lp-hl-media" role="img" aria-label={h.alt}>
              <div className="lp-hl-visual">{h.visual}</div>
            </figure>
          </article>
        ))}
      </div>
      <div className="lp-hl-controls">
        <div className="lp-dots">
          {HIGHLIGHTS.map((h, i) => (
            <button
              key={h.key}
              type="button"
              className={`lp-dot${i === active ? ' is-active' : ''}`}
              aria-label={`第 ${i + 1} 張：${h.kicker}`}
              aria-current={i === active}
              onClick={() => {
                stop()
                goTo(i)
              }}
            >
              {i === active && running && <span key={active} style={{ animationDuration: `${SLIDE_MS}ms` }} />}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="lp-playpause"
          aria-label={playing ? '暫停自動播放' : '自動播放'}
          onClick={() => setPlaying((p) => !p)}
        >
          {playing ? <Pause size={14} fill="currentColor" strokeWidth={0} /> : <Play size={14} fill="currentColor" strokeWidth={0} />}
        </button>
      </div>
    </section>
  )
}

/* ───────── 頁面 ───────── */

export default function LandingPage({ signedIn }: { signedIn: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  useReveal(rootRef)

  // 這一頁用自己的頁籤標題、白色底與平滑捲動；離開時還原，不影響編輯器
  useEffect(() => {
    const prevTitle = document.title
    document.title = PAGE_TITLE
    document.documentElement.classList.add('lp-html')
    // 帶著 #區段 進來時（例如 /#faq），頁面是之後才載入的，要自己捲過去
    const id = decodeURIComponent(window.location.hash.slice(1))
    if (id) document.getElementById(id)?.scrollIntoView()
    return () => {
      document.title = prevTitle
      document.documentElement.classList.remove('lp-html')
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const startTo = signedIn ? '/' : '/signup'
  const startLabel = signedIn ? '進入我的專案' : '開始使用'
  const origin = window.location.origin

  return (
    <div className="lp" ref={rootRef}>
      <a className="lp-skip" href="#main">
        跳到主要內容
      </a>

      {/* 全站導覽 */}
      <header className={`lp-gnav${menuOpen ? ' is-open' : ''}`}>
        <nav className="lp-gnav-bar" aria-label="網站導覽">
          <a className="lp-gnav-logo" href="#top" aria-label={`${APP} 首頁`}>
            <Glyph />
          </a>
          <ul className="lp-gnav-links">
            {SITE_LINKS.map(([label, href]) => (
              <li key={href}>
                <a href={href}>{label}</a>
              </li>
            ))}
          </ul>
          <SpaLink to={signedIn ? '/' : '/login'} className="lp-gnav-account">
            {signedIn ? '我的專案' : '登入'}
          </SpaLink>
          <button
            type="button"
            className="lp-gnav-toggle"
            aria-label={menuOpen ? '關閉選單' : '開啟選單'}
            aria-expanded={menuOpen}
            aria-controls="lp-menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={18} strokeWidth={1.6} /> : <Menu size={18} strokeWidth={1.6} />}
          </button>
        </nav>
        <div className="lp-gnav-panel" id="lp-menu" hidden={!menuOpen}>
          <ul>
            {SITE_LINKS.map(([label, href]) => (
              <li key={href}>
                <a href={href} onClick={() => setMenuOpen(false)}>
                  {label}
                </a>
              </li>
            ))}
            <li>
              <SpaLink to={signedIn ? '/' : '/login'}>{signedIn ? '我的專案' : '登入'}</SpaLink>
            </li>
          </ul>
        </div>
      </header>

      {/* 產品導覽列：捲動時固定在最上方 */}
      <div className="lp-lnav">
        <div className="lp-lnav-bar">
          <a className="lp-lnav-title" href="#top">
            {APP}
          </a>
          <div className="lp-lnav-actions">
            {!signedIn && (
              <SpaLink to="/login" className="lp-pill lp-pill-outline">
                登入
              </SpaLink>
            )}
            <SpaLink to={startTo} className="lp-pill lp-pill-blue">
              {startLabel}
            </SpaLink>
          </div>
        </div>
      </div>

      <main id="main">
        {/* 主視覺 */}
        <section className="lp-hero" id="top">
          <div className="lp-wrap lp-hero-copy">
            <p className="lp-status lp-reveal">全新網頁版</p>
            <p className="lp-product lp-reveal">{APP}</p>
            <h1 className="lp-h1 lp-reveal">
              <N>一份通告，</N>
              <N>全組同步。</N>
            </h1>
            <p className="lp-lead lp-reveal">
              {APP} 是為影視劇組設計的通告表與拍攝行程製作工具。場次、演員、工作人員、車表與天氣整理在同一個地方，全組一起線上編輯，一鍵輸出專業的
              A4 通告表。
            </p>
            <p className="lp-hero-links lp-reveal">
              <SpaLink to={startTo} className="lp-link lp-link-lg">
                {startLabel}
              </SpaLink>
              <a href="#highlights" className="lp-link lp-link-lg">
                看看能做什麼
              </a>
            </p>
          </div>
          <div className="lp-hero-stage lp-reveal">
            <figure
              className="lp-hero-devices"
              role="img"
              aria-label="筆電上的 FramePlan 編輯器正在編排行程表，旁邊的手機顯示同一份通告表的唯讀分享頁"
            >
              <Laptop>
                <EditorMock collab />
              </Laptop>
              <div className="lp-hero-phone">
                <SharePhone />
              </div>
            </figure>
            <div className="lp-callout">
              <div>
                <strong>打開瀏覽器就能用</strong>
                <span>不用安裝，登入後就能排第一張通告表。</span>
              </div>
              <SpaLink to={startTo} className="lp-pill lp-pill-blue">
                {startLabel}
              </SpaLink>
            </div>
          </div>
        </section>

        {/* 章節導覽 */}
        <nav className="lp-anchors" aria-label="功能章節">
          <ul>
            {CHAPTER_LINKS.map(([label, href]) => (
              <li key={href}>
                <a href={href}>{label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <Highlights
          primary={
            <a href="#rundown" className="lp-link">
              看完整功能
            </a>
          }
        />

        {/* 解決的問題 */}
        <section className="lp-section" id="solutions">
          <div className="lp-wrap">
            <div className="lp-intro lp-reveal">
              <p className="lp-kicker">解決的問題</p>
              <h2 className="lp-h2">
                <N>拍片現場的老問題，</N>
                <N>一個一個解決。</N>
              </h2>
              <p className="lp-lead">
                通告表本身不難，難的是它牽涉到每一個人、每一台車、每一場戲，而且拍攝前一晚還在改。{APP}{' '}
                從製片組每天真正卡住的地方下手。
              </p>
            </div>
            <div className="lp-solutions">
              <div className="lp-sol-head" aria-hidden="true">
                <span>以前</span>
                <span>現在，用 {APP}</span>
              </div>
              {SOLUTIONS.map((s, i) => (
                <div className="lp-sol lp-reveal" key={s.before}>
                  <span className="lp-sol-no" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div className="lp-sol-before">
                    <h3>
                      <span className="lp-sr">以前：</span>
                      {s.before}
                    </h3>
                    <p>{s.beforeText}</p>
                  </div>
                  <div className="lp-sol-after">
                    <h3>
                      <span className="lp-sr">現在：</span>
                      {s.after}
                    </h3>
                    <p>{s.afterText}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 行程表 */}
        <section className="lp-section lp-editorial" id="rundown">
          <div className="lp-wrap lp-split">
            <div className="lp-split-text lp-reveal">
              <p className="lp-kicker">拍攝行程表</p>
              <h2 className="lp-h2">
                <N>一整天的拍攝，</N>
                <N>一列一列排清楚。</N>
              </h2>
              <p className="lp-body">
                用「場次」和「換景、休息」交錯排出整天的行程。每一場記下時間、場次與鏡號、內外景與日夜、場景和地點；鏡頭運動可以複選，分鏡圖直接附在那一列。
              </p>
              <dl className="lp-points">
                <div>
                  <dt>拖一下就換順序</dt>
                  <dd>滑鼠、鍵盤都能拖放排序，也可以在任何兩列之間直接插入場次或休息。</dd>
                </div>
                <div>
                  <dt>分鏡圖跟著場次走</dt>
                  <dd>把 JPG、PNG 或 WebP 拖進來，自動壓縮後上傳；游標移到縮圖上就放大預覽。</dd>
                </div>
                <div>
                  <dt>部門說明只印有填的</dt>
                  <dd>美術、道具、服裝、化妝、髮型與備註，勾選才展開；通告表上只會出現有內容的項目。</dd>
                </div>
              </dl>
            </div>
            <figure className="lp-split-media lp-bleed-right lp-reveal" role="img" aria-label="行程表編輯畫面：每一場的時間、鏡頭運動、演員與分鏡圖">
              <div className="lp-frame">
                <RundownMock />
              </div>
            </figure>
          </div>
        </section>

        {/* 演員與工作人員 */}
        <section className="lp-band" id="people">
          <div className="lp-wrap">
            <div className="lp-intro lp-reveal">
              <p className="lp-kicker">演員與工作人員</p>
              <h2 className="lp-h2">
                <N>誰幾點到、</N>
                <N>誰今天沒班，</N>
                <N>一眼就知道。</N>
              </h2>
            </div>
            <div className="lp-cards lp-cards-2">
              <article className="lp-card lp-reveal">
                <div className="lp-card-text">
                  <h3 className="lp-h3">
                    <N>每位演員，</N>
                    <N>每一天都有自己的通告。</N>
                  </h3>
                  <p className="lp-body">
                    開工、工作、收工、當天進出、待命、排練，六種狀態逐日設定；抵達、梳化與到場時間分開記，接送方式也寫得清楚。
                  </p>
                </div>
                <figure className="lp-card-media" role="img" aria-label="演員每日通告設定：狀態、抵達、梳化與到場時間">
                  <CastMock />
                </figure>
              </article>
              <article className="lp-card lp-reveal">
                <div className="lp-card-text">
                  <h3 className="lp-h3">
                    <N>依部門分組，</N>
                    <N>沒排班的人自動淡化。</N>
                  </h3>
                  <p className="lp-body">
                    導演組、攝影組、美術組……部門可以自訂名稱與顏色。通告時間能個別覆寫，沒有另外指定的人就沿用全組通告。
                  </p>
                </div>
                <figure className="lp-card-media" role="img" aria-label="工作人員名單：依部門分組，未出勤的人員以淡色顯示">
                  <CrewMock />
                </figure>
              </article>
            </div>
          </div>
        </section>

        {/* 車表 */}
        <section className="lp-section lp-editorial" id="transport">
          <div className="lp-wrap lp-split lp-split-reverse">
            <div className="lp-split-text lp-reveal">
              <p className="lp-kicker">交通與車表</p>
              <h2 className="lp-h2">
                <N>排車出了錯，</N>
                <N>它比你先發現。</N>
              </h2>
              <p className="lp-body">
                保母車、燈光攝影車、美術道具車、工作人員接駁車……每台車記下司機、車牌與座位數，再逐日設定出車任務、出發與抵達時間、集合地點和乘客。
              </p>
              <dl className="lp-points">
                <div>
                  <dt>四種檢查，自動進行</dt>
                  <dd>超載、乘客當天沒有通告、同一人同時排進兩台車、缺司機或出發時間。</dd>
                </div>
                <div>
                  <dt>地點照你寫的印</dt>
                  <dd>集合地點、目的地、上下車位置都能自由填寫，原樣印在通告表的車表上。</dd>
                </div>
              </dl>
            </div>
            <figure className="lp-split-media lp-bleed-left lp-reveal" role="img" aria-label="車表檢查：2 車超載 9 人 / 8 座，並列出其他需要處理的問題">
              <div className="lp-frame">
                <TransportMock />
              </div>
            </figure>
          </div>
        </section>

        {/* 天氣 */}
        <section className="lp-band" id="weather">
          <div className="lp-wrap">
            <article className="lp-card lp-card-wide lp-reveal">
              <div className="lp-card-text">
                <p className="lp-kicker">天氣自動填入</p>
                <h2 className="lp-h2">
                  <N>輸入地點，</N>
                  <N>天氣自己填好。</N>
                </h2>
                <p className="lp-body">
                  依拍攝地自動帶入天氣預報、最高與最低溫、中文的天氣概況，還有日出日落時間。輸入「台北」或「陽明山」這樣的地名就能定位。
                </p>
                <p className="lp-body">
                  拍攝日還很遠、超出預報範圍時，會改用歷史氣候資料，並清楚標示為「預估」，方便你先抓光線與備案。<sup>2</sup>
                </p>
              </div>
              <figure className="lp-card-media" role="img" aria-label="天氣區塊：最低 16 度、最高 21 度，多雲時晴，日出 6:27、日落 5:05">
                <WeatherMock />
              </figure>
            </article>
          </div>
        </section>

        {/* 多人協作 */}
        <section className="lp-section lp-collab" id="collab">
          <div className="lp-wrap">
            <div className="lp-intro lp-intro-center lp-reveal">
              <p className="lp-kicker">多人協作</p>
              <h2 className="lp-h2">
                <N>全劇組同時在線，</N>
                <N>改動即時出現。</N>
              </h2>
              <p className="lp-lead">
                用 Email 邀請成員加入專案。製片排車、副導排場次、助理補聯絡資料，大家同時動手，不用再輪流等檔案。
              </p>
            </div>
            <figure
              className="lp-collab-media lp-reveal"
              role="img"
              aria-label="三位成員同時在線：頂列顯示每個人正在看的畫面，行程表上看得到其他人的游標"
            >
              <div className="lp-frame">
                <EditorMock collab />
              </div>
            </figure>
            <dl className="lp-points lp-points-3 lp-reveal">
              <div>
                <dt>即時同步</dt>
                <dd>你輸入的內容幾乎同時出現在其他人的畫面上；各改各的欄位會自動合併，不會互相覆蓋。</dd>
              </div>
              <div>
                <dt>看得見彼此</dt>
                <dd>頂列顯示誰在線上、正在看哪一天的哪個畫面，還看得到每個人的游標。</dd>
              </div>
              <div>
                <dt>自動存檔</dt>
                <dd>停止輸入約 1.5 秒就存到雲端，存檔狀態隨時顯示在頂列。想立刻存，按 ⌘S 或 Ctrl+S。</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* 輸出與分享 */}
        <section className="lp-band" id="share">
          <div className="lp-wrap">
            <div className="lp-intro lp-reveal">
              <p className="lp-kicker">輸出與分享</p>
              <h2 className="lp-h2">
                <N>發通告，</N>
                <N>只要一個動作。</N>
              </h2>
            </div>
            <div className="lp-cards lp-cards-share">
              <article className="lp-card lp-card-pdf lp-reveal">
                <div className="lp-card-text">
                  <h3 className="lp-h3">
                    <N>A4 橫式排版，</N>
                    <N>印出來就是專業通告表。</N>
                  </h3>
                  <p className="lp-body">
                    通告資訊、地點、天氣與演員通告排在最前面，接著是當天行程、工作人員通告與車表，一頁一頁自動排好。要匯出哪幾天，自己勾選。<sup>1</sup>
                  </p>
                </div>
                <figure className="lp-card-media lp-pages" role="img" aria-label="匯出的通告表：第一頁是通告資訊，第二頁是當天行程">
                  <div className="lp-page">
                    <CallsheetPageOne />
                  </div>
                  <div className="lp-page">
                    <CallsheetPageTwo />
                  </div>
                </figure>
              </article>
              <article className="lp-card lp-card-phone lp-reveal">
                <div className="lp-card-text">
                  <h3 className="lp-h3">
                    <N>不用登入，</N>
                    <N>手機直接看。</N>
                  </h3>
                  <p className="lp-body">開啟唯讀分享連結，拿到連結的人就能看通告表，內容永遠是最新版。</p>
                </div>
                <figure className="lp-card-media" role="img" aria-label="手機上的唯讀分享頁">
                  <SharePhone />
                </figure>
              </article>
              <article className="lp-card lp-card-qr lp-reveal">
                <div className="lp-card-text">
                  <h3 className="lp-h3">
                    <N>PDF 尾頁，</N>
                    <N>附上 QR code。</N>
                  </h3>
                  <p className="lp-body">
                    紙本通告貼在現場，掃一下就連到線上最新版。關閉分享後，舊連結與 QR code 立即失效。
                  </p>
                </div>
                <figure className="lp-card-media lp-qr-stack" role="img" aria-label="唯讀分享連結與可掃描的 QR code">
                  <ShareLinkMock url={`${origin.replace(/^https?:\/\//, '')}/s/…`} />
                  <div className="lp-qr-box">
                    <QrCode text={origin} />
                    <div>
                      <strong>掃描帶走通告表</strong>
                      <span>示範用的 QR code，掃描後會打開本站首頁</span>
                    </div>
                  </div>
                </figure>
              </article>
            </div>
          </div>
        </section>

        {/* 資料安全 */}
        <section className="lp-section" id="security">
          <div className="lp-wrap">
            <div className="lp-intro lp-reveal">
              <p className="lp-kicker">資料安全</p>
              <h2 className="lp-h2">
                <N>通告表上都是個資，</N>
                <N>所以我們管得很緊。</N>
              </h2>
            </div>
            <dl className="lp-points lp-points-4 lp-reveal">
              <div>
                <dt>只有成員看得到</dt>
                <dd>專案只開放給受邀的成員讀取，每一次寫入都會在資料庫端確認身分。</dd>
              </div>
              <div>
                <dt>分鏡圖不公開</dt>
                <dd>分鏡圖存放在私有空間，只透過限時的簽名網址顯示。</dd>
              </div>
              <div>
                <dt>分享隨時能關</dt>
                <dd>唯讀連結由專案擁有者開啟，關閉後舊連結與 QR code 立刻失效。</dd>
              </div>
              <div>
                <dt>資料帶得走</dt>
                <dd>隨時把整個專案匯出成 .sched 檔備份，分鏡圖也包含在內。</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* 適用對象 */}
        <section className="lp-band" id="who">
          <div className="lp-wrap">
            <div className="lp-intro lp-reveal">
              <p className="lp-kicker">適用對象</p>
              <h2 className="lp-h2">
                <N>不管你在劇組的</N>
                <N>哪一個位置。</N>
              </h2>
            </div>
            <div className="lp-cards lp-cards-2">
              {AUDIENCES.map((a) => (
                <article className="lp-card lp-card-plain lp-reveal" key={a.who}>
                  <p className="lp-card-who">{a.who}</p>
                  <h3 className="lp-h3">{a.title}</h3>
                  <p className="lp-body">{a.text}</p>
                </article>
              ))}
            </div>
            <p className="lp-genres-label lp-reveal">適合各種規模的拍攝</p>
            <ul className="lp-genres lp-reveal">
              {GENRES.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* 使用流程 */}
        <section className="lp-section" id="how">
          <div className="lp-wrap">
            <div className="lp-intro lp-reveal">
              <p className="lp-kicker">使用流程</p>
              <h2 className="lp-h2">
                <N>三個步驟，</N>
                <N>發出第一張通告。</N>
              </h2>
            </div>
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li className="lp-reveal" key={s.title}>
                  <span className="lp-step-no" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
            <dl className="lp-facts lp-reveal">
              {FACTS.map((f) => (
                <div key={f.unit}>
                  <dt>
                    {f.value}
                    <span>{f.unit}</span>
                  </dt>
                  <dd>{f.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* 常見問題 */}
        <section className="lp-section lp-faq" id="faq">
          <div className="lp-wrap lp-faq-wrap">
            <h2 className="lp-h2 lp-reveal">常見問題</h2>
            <div className="lp-faq-list lp-reveal">
              {FAQS.map((f) => (
                <details key={f.q}>
                  <summary>
                    <span>{f.q}</span>
                    <i aria-hidden="true" />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 最後的行動呼籲 */}
        <section className="lp-band lp-cta">
          <div className="lp-wrap">
            <div className="lp-card lp-cta-card lp-reveal">
              <span className="lp-appicon" aria-hidden="true">
                <img src="/icon.jpg" alt="" />
              </span>
              <h2 className="lp-h2">
                <N>下一張通告表，</N>
                <N>從這裡開始。</N>
              </h2>
              <p className="lp-lead">建立專案、加入劇組，幾分鐘內就能排好第一個拍攝日。</p>
              <p className="lp-cta-actions">
                <SpaLink to={startTo} className="lp-pill lp-pill-blue lp-pill-lg">
                  {startLabel}
                </SpaLink>
                {!signedIn && (
                  <SpaLink to="/login" className="lp-link">
                    已經有帳號？登入
                  </SpaLink>
                )}
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <ol className="lp-footnotes">
            <li>匯出 PDF 時，每頁下方的頁碼（第 X 頁，共 Y 頁）需使用 Chrome 或 Edge 瀏覽器。</li>
            <li>
              天氣預報與歷史氣候資料來自 Open-Meteo，日出日落時間來自
              sunrisesunset.io。超出預報範圍的日期為預估值，僅供參考，請以拍攝前的實際預報為準。
            </li>
            <li>本頁畫面皆為示意，其中的專案、人名與地點都是虛構的範例。</li>
          </ol>
          <nav className="lp-footer-nav" aria-label="頁尾導覽">
            {SITE_LINKS.map(([label, href]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
            <SpaLink to={signedIn ? '/' : '/login'}>{signedIn ? '我的專案' : '登入'}</SpaLink>
          </nav>
          <p className="lp-legal">
            Copyright © {new Date().getFullYear()} {APP}。保留一切權利。
          </p>
        </div>
      </footer>
    </div>
  )
}
