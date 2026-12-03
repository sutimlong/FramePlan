import { useEffect, useRef } from 'react'
import {
  collaboratorColor,
  collaboratorName,
  sendCursor,
  useCollaborators,
  useRemoteCursors,
  type RemoteCursor,
} from '@/lib/cloud'
import { useProjectStore } from '@/store/useProjectStore'
import { SHARED_VIEWS } from '../layout/PresenceDots'

/** 游標座標的基準：編輯器的內容區（可捲動） */
const ROOT = '.content'
/** 每一幀往目標位置靠近的比例：收到新位置後約 0.1 秒內滑過去，看起來連續而不是一格一格跳 */
const EASE = 0.35

const round = (n: number, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits

/** el 在 root 底下的子元素索引路徑；不在 root 裡面時回傳 null */
export function pathFrom(root: Element, el: Element): number[] | null {
  const path: number[] = []
  let node: Element | null = el
  while (node && node !== root) {
    const parent: Element | null = node.parentElement
    if (!parent) return null
    path.push(Array.prototype.indexOf.call(parent.children, node) as number)
    node = parent
  }
  return node === root ? path.reverse() : null
}

/** 依路徑找回元素；任何一層對不上就回傳 null */
export function resolvePath(root: Element, path: number[]): Element | null {
  let el: Element = root
  for (const i of path) {
    const next = el.children[i]
    if (!next) return null
    el = next
  }
  return el
}

/** 把自己的滑鼠位置送給其他成員（只在內容區裡面才送，離開時收起來） */
function useCursorBroadcast(): void {
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const root = document.querySelector(ROOT)
      const target = e.target instanceof Element ? e.target : null
      if (!root || !target || !root.contains(target)) {
        sendCursor(null)
        return
      }
      // 游標只顯示給同一個畫面（同一天）的人；沒有人跟自己在同一頁就不送，省下即時訊息額度
      const s = useProjectStore.getState()
      const sameView = useCollaborators
        .getState()
        .online.some((o) => o.view === s.view && (SHARED_VIEWS.has(s.view) || o.dayId === s.currentDayId))
      if (!sameView) {
        sendCursor(null)
        return
      }
      const path = pathFrom(root, target)
      if (!path) return
      const r = target.getBoundingClientRect()
      const rr = root.getBoundingClientRect()
      sendCursor({
        view: s.view,
        dayId: s.currentDayId,
        path,
        x: r.width > 0 ? round((e.clientX - r.left) / r.width) : 0,
        y: r.height > 0 ? round((e.clientY - r.top) / r.height) : 0,
        rx: rr.width > 0 ? round((e.clientX - rr.left) / rr.width) : 0,
        ry: Math.round(e.clientY - rr.top + root.scrollTop),
      })
    }
    const onLeave = () => sendCursor(null)
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      sendCursor(null)
    }
  }, [])
}

/** 這個游標現在應該在自己畫面上的哪裡（視窗座標） */
function targetPoint(root: HTMLElement, rr: DOMRect, c: RemoteCursor): { x: number; y: number } {
  const el = resolvePath(root, c.path)
  if (el) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 || r.height > 0) return { x: r.left + c.x * r.width, y: r.top + c.y * r.height }
  }
  return { x: rr.left + c.rx * rr.width, y: rr.top + c.ry - root.scrollTop }
}

/**
 * 像 Canva 一樣顯示其他成員的滑鼠位置與名字。
 * 只顯示和自己在同一個畫面（以及同一個拍攝日）的人；位置每一幀依自己畫面上的元素重新換算，
 * 所以自己捲動或視窗大小不同時，游標仍然停在對方指著的那個欄位上。
 */
export function RemoteCursors() {
  useCursorBroadcast()
  const cursors = useRemoteCursors((s) => s.cursors)
  const online = useCollaborators((s) => s.online)
  const view = useProjectStore((s) => s.view)
  const dayId = useProjectStore((s) => s.currentDayId)

  const shown = Object.values(cursors).flatMap((c) => {
    const who = online.find((o) => o.userId === c.userId)
    if (!who || c.view !== view) return []
    if (!SHARED_VIEWS.has(view) && c.dayId !== dayId) return []
    return [{ c, who }]
  })

  const els = useRef(new Map<string, HTMLDivElement>())
  const pos = useRef(new Map<string, { x: number; y: number }>())
  const latest = useRef(shown)
  latest.current = shown
  const active = shown.length > 0

  useEffect(() => {
    if (!active) return
    let raf = 0
    let scroll: { top: number; left: number } | null = null
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const root = document.querySelector<HTMLElement>(ROOT)
      if (!root) return
      const rr = root.getBoundingClientRect()
      // 自己捲動時游標跟著內容一起移動，不要慢慢滑過去
      const dTop = scroll ? root.scrollTop - scroll.top : 0
      const dLeft = scroll ? root.scrollLeft - scroll.left : 0
      scroll = { top: root.scrollTop, left: root.scrollLeft }

      const ids = new Set<string>()
      for (const { c } of latest.current) {
        ids.add(c.userId)
        const el = els.current.get(c.userId)
        if (!el) continue
        const t = targetPoint(root, rr, c)
        const p = pos.current.get(c.userId)
        let x = t.x
        let y = t.y
        if (p) {
          const px = p.x - dLeft
          const py = p.y - dTop
          x = Math.abs(t.x - px) < 0.5 ? t.x : px + (t.x - px) * EASE
          y = Math.abs(t.y - py) < 0.5 ? t.y : py + (t.y - py) * EASE
        }
        pos.current.set(c.userId, { x, y })
        const inside = x >= rr.left && x <= rr.right && y >= rr.top && y <= rr.bottom
        el.style.opacity = inside ? '1' : '0'
        el.style.transform = `translate(${x}px, ${y}px)`
      }
      // 收起來的游標下次出現時直接跳到位置，不從舊位置滑過去
      for (const id of pos.current.keys()) if (!ids.has(id)) pos.current.delete(id)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      pos.current.clear()
    }
  }, [active])

  if (!active) return null
  return (
    <div className="remote-cursors" aria-hidden="true">
      {shown.map(({ c, who }) => {
        const color = collaboratorColor(c.userId)
        return (
          <div
            key={c.userId}
            className="remote-cursor"
            style={{ color }}
            ref={(el) => {
              if (el) els.current.set(c.userId, el)
              else els.current.delete(c.userId)
            }}
          >
            <svg width="18" height="20" viewBox="0 0 18 20">
              <path
                d="M2 1.5 V16 L5.9 12.3 L8.7 18.4 L11.3 17.2 L8.5 11.2 H13.9 Z"
                fill="currentColor"
                stroke="#fff"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
            <span className="remote-cursor-name" style={{ background: color }}>
              {collaboratorName(who)}
            </span>
          </div>
        )
      })}
    </div>
  )
}
