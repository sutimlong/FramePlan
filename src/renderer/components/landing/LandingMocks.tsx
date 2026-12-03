/**
 * 入口網站用的「產品示意畫面」。
 *
 * 全部用 HTML／CSS 畫出來（不是截圖），內容是虛構的示範專案；整個畫面依容器寬度等比縮放：
 * 每個畫面以 <Canvas w={設計寬度}> 包住，樣式裡的尺寸一律寫成「設計稿上的 px × var(--u)」，
 * 所以同一個元件可以放進筆電、手機或卡片裡而不用另外調整（見 landing.css 的 .lpm）。
 * 這些畫面純屬裝飾，對輔助科技隱藏；說明文字由外層的 <figure aria-label> 提供。
 */
import { useMemo } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import QRCode from 'qrcode'
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Car,
  Check,
  ChevronDown,
  Clapperboard,
  CloudSun,
  Coffee,
  Copy,
  Download,
  Eye,
  FileText,
  Film,
  GripVertical,
  Info,
  Link2,
  MapPin,
  Plus,
  Printer,
  Share2,
  Star,
  StickyNote,
  Sunrise,
  Sunset,
  Users,
} from 'lucide-react'

const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''

const cx = (...a: Array<string | false | null | undefined>): string => a.filter(Boolean).join(' ')

/** 等比縮放的畫布：w 是設計稿寬度（px），內部 1 × var(--u) 等於設計稿上的 1px */
function Canvas({ w, className, children }: { w: number; className?: string; children: ReactNode }) {
  return (
    <div className="lpm" style={{ '--w': w } as CSSProperties} aria-hidden="true">
      <div className={cx('lpm-c', className)}>{children}</div>
    </div>
  )
}

/* ───────── 示範專案資料（虛構） ───────── */

const PROJECT = '潮間帶'
const COMPANY = '示範製作公司'

const CAST = [
  { no: 1, role: '阿海', actor: '王小明', status: '開工', pickup: '1 車', call: '05:30', rhs: '06:30', mu: '05:40', onSet: '06:50', note: '自備球鞋' },
  { no: 2, role: '小晴', actor: '陳小美', status: '開工', pickup: '1 車', call: '06:40', rhs: '08:10', mu: '06:50', onSet: '08:20', note: '-' },
  { no: 3, role: '阿嬤', actor: '黃小玲', status: '當天進出', pickup: '自行前往', call: '09:30', rhs: '10:20', mu: '09:40', onSet: '10:30', note: '-' },
] as const

type SketchKey = 'shore' | 'walk' | 'two' | 'room' | 'dusk'

interface SceneRow {
  kind: 'scene'
  time: string
  end: string
  scene: string
  shot: string
  cam: string
  ie: '內景' | '外景'
  dn: '日' | '夜' | '晨' | '昏'
  set: string
  loc: string
  extras: string
  desc: string
  cast: string[]
  sb: SketchKey[]
  /** 部門說明：勾選且有填內容的項目 */
  note?: { label: string; text: string }
}
interface BreakRow {
  kind: 'break'
  time: string
  label: string
  min: number
}

const RUNDOWN: Array<SceneRow | BreakRow> = [
  {
    kind: 'scene', time: '07:00', end: '08:30', scene: '12', shot: '1', cam: '遠景 (LS)、橫搖 (Pan)', ie: '外景', dn: '晨',
    set: '海堤', loc: '福隆海灘', extras: '釣客', desc: '阿海獨自走上海堤，望向出海口。', cast: ['阿海'], sb: ['shore', 'walk'],
    note: { label: '道具', text: '釣竿兩支、水桶、舊收音機' },
  },
  {
    kind: 'scene', time: '08:30', end: '10:00', scene: '12', shot: '2', cam: '中特寫 (MCU)、手持 (Handheld)', ie: '外景', dn: '日',
    set: '海堤', loc: '福隆海灘', extras: '', desc: '小晴追上來，兩人第一次對話。', cast: ['阿海', '小晴'], sb: ['two'],
  },
  { kind: 'break', time: '10:00', label: '換景', min: 30 },
  {
    kind: 'scene', time: '10:30', end: '12:00', scene: '15', shot: '1', cam: '全景 (FS)、推軌 (Dolly)', ie: '內景', dn: '日',
    set: '阿嬤家客廳', loc: '漁村老屋', extras: '', desc: '阿嬤把舊照片攤在桌上，阿海沉默。', cast: ['阿海', '阿嬤'], sb: ['room'],
    note: { label: '美術', text: '客廳陳設做舊，牆上掛滿漁會月曆' },
  },
  { kind: 'break', time: '12:00', label: '午餐', min: 60 },
  {
    kind: 'scene', time: '16:20', end: '17:10', scene: '30', shot: '1', cam: '大遠景 (ELS)、搖臂 (Crane)', ie: '外景', dn: '昏',
    set: '沙灘', loc: '福隆海灘', extras: '遊客', desc: '夕陽下，兩人並肩走向海。', cast: ['阿海', '小晴'], sb: ['dusk'],
  },
]

const IE_SHORT = { 內景: '內', 外景: '外' } as const

/* ───────── 分鏡草圖（線稿） ───────── */

const SKETCH: Record<SketchKey, ReactNode> = {
  shore: (
    <>
      <path d="M0 27h72" />
      <circle cx="54" cy="16" r="5" />
      <path d="M0 44 34 31h38" />
      <circle cx="24" cy="24" r="2" />
      <path d="M24 26v8m-3 6 3-6 3 6" />
      <path d="M44 37c3-1.5 5-1.5 8 0s5 1.5 8 0M52 43c3-1.5 5-1.5 8 0" />
    </>
  ),
  walk: (
    <>
      <path d="M0 40 72 30" />
      <circle cx="34" cy="11" r="4" />
      <path d="M34 15v13m0 0-6 9m6-9 6 8M27 22l7-3 7 4" />
      <path d="M52 20h12M56 15h10" />
    </>
  ),
  two: (
    <>
      <circle cx="23" cy="19" r="7.5" />
      <path d="M7 48c0-9.5 7-15.5 16-15.5S39 38.5 39 48" />
      <circle cx="50" cy="22" r="6.5" />
      <path d="M36 48c0-8.5 6-13.5 14-13.5S64 39.5 64 48" />
    </>
  ),
  room: (
    <>
      <path d="M18 9h36v24H18zM0 0l18 9M72 0 54 9M0 46l18-13M72 46 54 33" />
      <path d="M24 14h9v7h-9z" />
      <path d="M26 40h22M29 40v6m16-6v6" />
      <circle cx="40" cy="27" r="3" />
      <path d="M40 30v10" />
    </>
  ),
  dusk: (
    <>
      <path d="M0 26h72" />
      <path d="M27 26a9 9 0 0 1 18 0" />
      <path d="M36 11v3M22 16l2 2M50 16l-2 2" />
      <circle cx="31" cy="33" r="1.5" />
      <path d="M31 35v6" />
      <circle cx="36" cy="33" r="1.5" />
      <path d="M36 35v6" />
      <path d="M4 44c4-1.5 7-1.5 11 0s7 1.5 11 0M46 44c4-1.5 7-1.5 11 0s7 1.5 11 0" />
    </>
  ),
}

function Sketch({ k }: { k: SketchKey }) {
  return (
    <svg className="lpm-sb" viewBox="0 0 72 48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {SKETCH[k]}
    </svg>
  )
}

/* ───────── 編輯器畫面 ───────── */

const NAV = [
  ['專案設定', Info],
  ['本日資訊', CalendarDays],
  ['行程表', Clapperboard],
  ['演員', Star],
  ['工作人員', Users],
  ['車表安排', Car],
  ['本日備註', StickyNote],
] as const

const DAYS = [
  ['第 1 天', '12/12 (六)'],
  ['第 2 天', '12/13 (日)'],
  ['第 3 天', '12/14 (一)'],
] as const

/** 其他正在線上的成員（顏色沿用編輯器的頭像配色） */
const PEOPLE = [
  { name: '小美', color: '#c0663b', where: '第 1 天・行程表', nav: '行程表' },
  { name: '大文', color: '#3a7d44', where: '第 1 天・車表安排', nav: '車表安排' },
  { name: '阿華', color: '#8a4fa0', where: '演員', nav: '演員' },
] as const

function Avatar({ p, small }: { p: (typeof PEOPLE)[number]; small?: boolean }) {
  return (
    <span className={cx('lpm-avatar', small && 'small')} style={{ background: p.color }}>
      {p.name[0]}
    </span>
  )
}

/** 欄位：小標籤 + 輸入框外觀 */
function F({ l, v, w, sel }: { l?: string; v: string; w?: number; sel?: boolean }) {
  return (
    <span className="lpm-f" style={w ? { flex: `0 1 calc(${w} * var(--u))` } : undefined}>
      {l && <span className="lpm-fl">{l}</span>}
      <span className="lpm-in">
        <span>{v}</span>
        {sel && <ChevronDown />}
      </span>
    </span>
  )
}

function SceneCard({ r, notes }: { r: SceneRow; notes: boolean }) {
  return (
    <div className="lpm-row">
      <GripVertical className="lpm-grip" />
      <div className="lpm-row-body">
        <div className="lpm-fields">
          <F l="時間" v={r.time} w={86} />
          <F l="結束" v={r.end} w={86} />
          <F l="場次" v={r.scene} w={76} />
          <F l="鏡號" v={r.shot} w={76} />
          <F l="鏡頭運動" v={r.cam} sel />
          <F l="內/外景" v={r.ie} w={84} sel />
          <F l="日/夜" v={r.dn} w={62} sel />
        </div>
        <div className="lpm-fields">
          <F l="場景 (Set)" v={r.set} />
          <F l="地點" v={r.loc} />
          <F l="臨演" v={r.extras} />
        </div>
        <F l="拍攝內容摘要" v={r.desc} />
        {notes && (
          <div className="lpm-notes">
            <div className="lpm-checks">
              {['美術', '道具', '服裝', '化妝', '髮型', '備註'].map((n) => (
                <span key={n} className={cx('lpm-check', r.note?.label === n && 'on')}>
                  <i>{r.note?.label === n && <Check />}</i>
                  {n}
                </span>
              ))}
            </div>
            {r.note && <F v={r.note.text} />}
          </div>
        )}
        <div className="lpm-chips">
          {CAST.map((c) => (
            <span key={c.no} className={cx('lpm-chip', r.cast.includes(c.role) && 'on')}>
              {c.role}
            </span>
          ))}
        </div>
        <div className="lpm-sbrow">
          <span className="lpm-fl">分鏡</span>
          {r.sb.map((k) => (
            <Sketch key={k} k={k} />
          ))}
          <span className="lpm-sb-add">
            <Plus />
          </span>
        </div>
      </div>
    </div>
  )
}

function BreakCard({ r }: { r: BreakRow }) {
  return (
    <div className="lpm-row lpm-row-break">
      <GripVertical className="lpm-grip" />
      <F v={r.time} w={86} />
      <F v={r.label} />
      <F l="分鐘" v={String(r.min)} w={90} />
    </div>
  )
}

/** 行程表卡片（編輯畫面）；notes：顯示部門說明勾選列 */
function RundownCard({ rows, notes = false }: { rows: Array<SceneRow | BreakRow>; notes?: boolean }) {
  return (
    <div className="lpm-card">
      <div className="lpm-card-head">
        <b>行程表</b>
        <span className="lpm-actions">
          <span className="lpm-btn small">
            <Coffee /> 新增休息
          </span>
          <span className="lpm-btn small dark">
            <Film /> 新增場次
          </span>
        </span>
      </div>
      <div className="lpm-card-body">
        {rows.map((r, i) => (r.kind === 'scene' ? <SceneCard key={i} r={r} notes={notes} /> : <BreakCard key={i} r={r} />))}
      </div>
    </div>
  )
}

/** 只有行程表本身（不含外框），用在「拍攝行程表」章節 */
export function RundownMock() {
  return (
    <Canvas w={900} className="lpm-app lpm-bare">
      <RundownCard rows={RUNDOWN.slice(0, 3)} notes />
    </Canvas>
  )
}

/** 其他成員的游標：箭頭 + 名字標籤 */
function Cursor({ p, x, y }: { p: (typeof PEOPLE)[number]; x: number; y: number }) {
  return (
    <span className="lpm-cursor" style={{ left: `${x}%`, top: `${y}%`, color: p.color }}>
      <svg viewBox="0 0 18 20">
        <path
          d="M2 1.5 V16 L5.9 12.3 L8.7 18.4 L11.3 17.2 L8.5 11.2 H13.9 Z"
          fill="currentColor"
          stroke="#fff"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
      <b style={{ background: p.color }}>{p.name}</b>
    </span>
  )
}

/** 完整的編輯器視窗：側邊欄、頂列、天數列與行程表；collab：顯示線上成員與游標 */
export function EditorMock({ collab = false }: { collab?: boolean }) {
  const online = collab ? PEOPLE : PEOPLE.slice(0, 1)
  return (
    <Canvas w={1180} className="lpm-app lpm-window">
      <div className="lpm-side">
        <div className="lpm-brand">FramePlan</div>
        {NAV.map(([label, Icon]) => (
          <div key={label} className={cx('lpm-nav', label === '行程表' && 'on')}>
            <Icon />
            {label}
            <span className="lpm-dots">
              {online
                .filter((p) => p.nav === label)
                .map((p) => (
                  <Avatar key={p.name} p={p} small />
                ))}
            </span>
          </div>
        ))}
        <div className="lpm-nav lpm-nav-preview">
          <Eye />
          通告表預覽
        </div>
        <div className="lpm-ver">版本 {VERSION}</div>
      </div>
      <div className="lpm-main">
        <div className="lpm-toolbar">
          <div className="lpm-tb-name">
            <ArrowLeft />
            <b>{PROJECT}</b>
            <span className="lpm-saved">
              <Check /> 已儲存到雲端
            </span>
            {online.map((p) => (
              <span key={p.name} className="lpm-collab">
                <Avatar p={p} />
                {p.where}
              </span>
            ))}
          </div>
          <div className="lpm-actions">
            <span className="lpm-btn">
              <Share2 /> 共用
            </span>
            <span className="lpm-btn">
              <Download /> 匯出 .sched
            </span>
            <span className="lpm-btn dark">
              <FileText /> 匯出 PDF
            </span>
          </div>
        </div>
        <div className="lpm-daybar">
          <div className="lpm-tabs">
            {DAYS.map(([no, date], i) => (
              <span key={no} className={cx('lpm-tab', i === 0 && 'on')}>
                <b>{no}</b>
                {date}
              </span>
            ))}
          </div>
          <span className="lpm-actions">
            <span className="lpm-btn small">
              <Plus /> 新增一天
            </span>
            <span className="lpm-btn small">
              <Copy /> 複製此天
            </span>
          </span>
        </div>
        <div className="lpm-content">
          <RundownCard rows={RUNDOWN.slice(0, 4)} />
        </div>
      </div>
      {collab && (
        <>
          <Cursor p={PEOPLE[0]} x={63} y={45.5} />
          <Cursor p={PEOPLE[1]} x={36} y={73} />
        </>
      )}
    </Canvas>
  )
}

/* ───────── 裝置外框 ───────── */

export function Laptop({ children }: { children: ReactNode }) {
  return (
    <Canvas w={1300} className="lpd-laptop">
      <div className="lpd-lid">
        <div className="lpd-screen">{children}</div>
      </div>
      <div className="lpd-base">
        <i />
      </div>
    </Canvas>
  )
}

/** 手機上的唯讀分享頁：不用登入，直接看到最新的通告表 */
export function SharePhone() {
  return (
    <Canvas w={300} className="lpd-phone">
      <div className="lpd-phone-screen">
        <i className="lpd-island" />
        <div className="lpd-sharebar">
          <b>{PROJECT}</b>
          <span>唯讀・FramePlan</span>
          <span className="lpm-btn small">
            <Printer /> 列印／存成 PDF
          </span>
        </div>
        <div className="lpd-pages">
          {/* 手機上通告表是原尺寸、可左右捲動；這裡停在頁面中段 */}
          <div className="lpd-zoom">
            <CallsheetPageOne />
          </div>
        </div>
      </div>
    </Canvas>
  )
}

/* ───────── 通告表（A4 橫式） ───────── */

export function CallsheetPageOne() {
  return (
    <Canvas w={1122} className="lpc">
      <div className="lpc-head">
        <div className="lpc-title">
          <b>{PROJECT}</b>
          <span>{COMPANY}</span>
        </div>
        <div className="lpc-circle">
          <span>Crew Call</span>
          <strong>06:00</strong>
        </div>
        <div className="lpc-date">
          <span>2026年12月12日 星期六</span>
          <b>第 1 天 / 共 3 天</b>
        </div>
      </div>
      <div className="lpc-top">
        <div className="lpc-key">
          <p>
            <b>導演</b> 林大同
          </p>
          <p>
            <b>製片</b> 張大文
          </p>
          <p>
            <b>副導演</b> 李小華
          </p>
          <p className="meta">現場醫護：隨隊護理師</p>
          <p className="meta">劇本版本：三稿</p>
          <p className="meta">排程版本：2026.12.10 - 21:30:00</p>
        </div>
        <div className="lpc-places">
          <div>
            <h3>停車場</h3>
            <p>遊客中心停車場</p>
          </div>
          <div>
            <h3>最近醫院</h3>
            <p>車程約 25 分鐘</p>
          </div>
          <div>
            <h3>劇組辦公室</h3>
            <p>海堤旁民宿一樓</p>
          </div>
          <div>
            <h3>基地營</h3>
            <p>海水浴場入口廣場</p>
          </div>
          <div className="wide">
            <h3>主拍攝地</h3>
            <p>新北市貢寮區・福隆海灘</p>
          </div>
          <MapPin className="lpc-pin" />
        </div>
        <div className="lpc-weather">
          <h3>天氣</h3>
          <div className="temps">
            <span>
              <b>16 °C</b>
              最低溫
            </span>
            <CloudSun />
            <span>
              <b>21 °C</b>
              最高溫
            </span>
          </div>
          <p>多雲時晴，降雨機率 20%。風速 14 公里/小時 東北風</p>
          <strong>
            <Sunrise /> 日出: 6:27 AM
          </strong>
          <strong>
            <Sunset /> 日落: 5:05 PM
          </strong>
        </div>
      </div>
      <div className="lpc-banner">未經製片許可，不得強迫加班或帶訪客 | 片場禁止吸菸 | 請穿著包覆式鞋子 | 片場禁止拍照</div>
      <div className="lpc-section">
        <h3>演員 Talent</h3>
        <table>
          <thead>
            <tr>
              {['編號', '演員', '角色', '狀態', '接送', '通告', '排練', '梳化/服裝', '到場', '備註'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CAST.map((c) => (
              <tr key={c.no}>
                <td className="c">{c.no}</td>
                <td>{c.actor}</td>
                <td>{c.role}</td>
                <td className="c">{c.status}</td>
                <td className="c">{c.pickup}</td>
                <td className="c">{c.call}</td>
                <td className="c">{c.rhs}</td>
                <td className="c">{c.mu}</td>
                <td className="c">{c.onSet}</td>
                <td>{c.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lpc-bottom">
        <div className="lpc-box">
          <h4 className="solid">臨演／替身 EXTRAS/STANDINS</h4>
          <p>釣客、遊客</p>
        </div>
        <div className="lpc-box">
          <h4>部門備註 DEPARTMENT NOTES</h4>
          <p>
            <b>美術組</b>：海堤欄杆做舊，06:30 前完成。
          </p>
          <p>
            <b>場務組</b>：漲潮時間 11:40，器材請放在堤防內側。
          </p>
        </div>
      </div>
    </Canvas>
  )
}

export function CallsheetPageTwo() {
  return (
    <Canvas w={1122} className="lpc">
      <div className="lpc-section">
        <h3>今日行程 Today&apos;s Schedule</h3>
        <table className="lpc-sched">
          <colgroup>
            {[7, 5, 5, 11, 22, 23, 13, 5, 9].map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {['時間', '場次', '鏡號', '鏡頭運動', '分鏡', '場景／內容', '演員／臨演', '日/夜', '地點'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RUNDOWN.map((r, i) =>
              r.kind === 'break' ? (
                <tr key={i} className="brk">
                  <td>{r.time}</td>
                  <td colSpan={8}>
                    {r.label}（{r.min} 分鐘）
                  </td>
                </tr>
              ) : (
                <tr key={i}>
                  <td>
                    {r.time}–{r.end}
                  </td>
                  <td className="c">{r.scene}</td>
                  <td className="c">{r.shot}</td>
                  <td className="c">{r.cam}</td>
                  <td>
                    <span className="lpc-thumbs">
                      {r.sb.map((k) => (
                        <Sketch key={k} k={k} />
                      ))}
                    </span>
                  </td>
                  <td>
                    <b>
                      {IE_SHORT[r.ie]}. {r.set}
                    </b>
                    <br />
                    {r.desc}
                  </td>
                  <td>
                    <span className="lpc-pills">
                      {r.cast.map((role) => (
                        <span key={role}>
                          {role} - {CAST.find((c) => c.role === role)?.actor}
                        </span>
                      ))}
                      {r.extras && <span>臨演 - {r.extras}</span>}
                    </span>
                  </td>
                  <td className="c">{r.dn}</td>
                  <td>{r.loc}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </Canvas>
  )
}

/* ───────── 各章節的小畫面 ───────── */

/** 演員每日通告 */
export function CastMock() {
  return (
    <Canvas w={640} className="lpm-app lpm-bare">
      <div className="lpm-stack">
        {CAST.slice(0, 2).map((c) => (
          <div key={c.no} className="lpm-person">
            <div className="lpm-person-head">
              <i className="lpm-box on">
                <Check />
              </i>
              <span className="lpm-badge">{c.no}</span>
              <b>{c.role}</b>
              <span className="lpm-muted">{c.actor}</span>
            </div>
            <div className="lpm-grid4">
              <F l="狀態" v={c.status} sel />
              <F l="抵達 (Call)" v={c.call} />
              <F l="梳化／服裝 (H/MU)" v={c.mu} />
              <F l="到達現場 (On Set)" v={c.onSet} />
            </div>
          </div>
        ))}
        <div className="lpm-person off">
          <div className="lpm-person-head">
            <i className="lpm-box" />
            <span className="lpm-badge">4</span>
            <b>阿海父親</b>
            <span className="lpm-muted">本日不出勤</span>
          </div>
        </div>
      </div>
    </Canvas>
  )
}

const CREW = [
  { dept: '導演組', color: '#4a6fa5', rows: [['導演', '林大同', '06:00', true], ['副導演', '李小華', '05:30', true]] },
  { dept: '攝影組', color: '#b5892e', rows: [['攝影指導', '周小芬', '06:00', true], ['跟焦員', '吳大偉', '', false]] },
  { dept: '美術組', color: '#3a7d44', rows: [['美術指導', '鄭小安', '05:00', true]] },
] as const

/** 工作人員：依部門分組，未出勤的列淡化 */
export function CrewMock() {
  return (
    <Canvas w={640} className="lpm-app lpm-bare">
      <div className="lpm-stack">
        {CREW.map((d) => (
          <div key={d.dept} className="lpm-dept">
            <div className="lpm-dept-head">
              <i style={{ background: d.color }} />
              <b>{d.dept}</b>
            </div>
            {d.rows.map(([pos, name, call, working]) => (
              <div key={name} className={cx('lpm-crew', !working && 'off')}>
                <GripVertical className="lpm-grip" />
                <F v={pos} />
                <F v={name} />
                <span className="lpm-check">
                  <i className={cx('lpm-box', working && 'on')}>{working && <Check />}</i>
                  本日出勤
                </span>
                <F l="通告（預設 06:00）" v={call || '—'} w={150} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Canvas>
  )
}

/** 車表：檢查結果 + 一台超載的車 */
export function TransportMock() {
  return (
    <Canvas w={640} className="lpm-app lpm-bare">
      <div className="lpm-stack">
        <div className="lpm-issues">
          <AlertTriangle />
          <ul>
            <li>2 車超載：9 人 / 8 座</li>
            <li>小晴 同時被排在 1 車與 2 車</li>
            <li>3 車尚未填寫司機</li>
            <li>3 車：阿海父親 本日不出勤</li>
          </ul>
        </div>
        <div className="lpm-person">
          <div className="lpm-person-head">
            <i className="lpm-box on">
              <Check />
            </i>
            <span className="lpm-badge">1</span>
            <b>保母車</b>
            <span className="lpm-muted">司機：陳大明</span>
            <span className="lpm-seat">3 / 7 座</span>
          </div>
          <div className="lpm-grid3">
            <F l="出車任務" v="接演員上工" sel />
            <F l="出發時間" v="04:50" />
            <F l="集合地點" v="飯店大廳" />
          </div>
        </div>
        <div className="lpm-person">
          <div className="lpm-person-head">
            <i className="lpm-box on">
              <Check />
            </i>
            <span className="lpm-badge">2</span>
            <b>工作人員接駁車</b>
            <span className="lpm-muted">司機：許小龍</span>
            <span className="lpm-seat over">9 / 8 座</span>
          </div>
          <div className="lpm-grid3">
            <F l="出車任務" v="工作人員接駁" sel />
            <F l="出發時間" v="05:10" />
            <F l="集合地點" v="捷運站 2 號出口" />
          </div>
        </div>
      </div>
    </Canvas>
  )
}

/** 天氣：輸入地點後自動填入；超出預報範圍時改用歷史氣候並標示預估 */
export function WeatherMock() {
  return (
    <Canvas w={560} className="lpm-app lpm-bare">
      <div className="lpm-stack">
        <div className="lpm-card">
          <div className="lpm-card-head">
            <b>天氣</b>
            <span className="lpm-btn small dark">自動填入</span>
          </div>
          <div className="lpm-card-body">
            <div className="lpm-wx">
              <span>
                <b>16 °C</b>
                最低溫
              </span>
              <CloudSun />
              <span>
                <b>21 °C</b>
                最高溫
              </span>
            </div>
            <F l="天氣概況" v="多雲時晴，降雨機率 20%。風速 14 公里/小時 東北風" />
            <div className="lpm-sun">
              <span>
                <Sunrise /> 日出 6:27 AM
              </span>
              <span>
                <Sunset /> 日落 5:05 PM
              </span>
            </div>
          </div>
        </div>
        <div className="lpm-est">
          <b>第 9 天・1/23 (六)</b>
          <span>多雲時晴（預估氣候，氣溫約 14 °C ~ 18 °C）</span>
        </div>
      </div>
    </Canvas>
  )
}

/** 共用視窗裡的唯讀分享連結 */
export function ShareLinkMock({ url }: { url: string }) {
  return (
    <Canvas w={520} className="lpm-app lpm-bare">
      <div className="lpm-card">
        <div className="lpm-card-head">
          <b>唯讀分享連結</b>
          <span className="lpm-saved">
            <Check /> 已開啟
          </span>
        </div>
        <div className="lpm-card-body">
          <div className="lpm-linkrow">
            <span className="lpm-in">
              <Link2 />
              <span>{url}</span>
            </span>
            <span className="lpm-btn dark">
              <Copy /> 複製
            </span>
          </div>
          <span className="lpm-muted">拿到連結的人不用登入就能看，內容永遠是最新版。</span>
        </div>
      </div>
    </Canvas>
  )
}

/** 真的可以掃描的 QR code（指向這個網站） */
export function QrCode({ text }: { text: string }) {
  const qr = useMemo(() => {
    const { size, data } = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules
    let d = ''
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`
    }
    return { size, d }
  }, [text])
  return (
    <svg className="lp-qr" viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} shapeRendering="crispEdges" aria-hidden="true">
      <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} fill="#fff" />
      <path d={qr.d} fill="#000" />
    </svg>
  )
}
