import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import { CAMERA_MOVEMENT_CUSTOM, CAMERA_MOVEMENT_GROUPS, cameraMovementText } from './cameraMovementOptions'

interface Props {
  value: string[]
  custom: string
  onChange: (value: string[]) => void
  onCustomChange: (text: string) => void
}

/**
 * 鏡頭運動複選：按下欄位展開勾選清單。
 * 清單用 portal 掛在 body 並以 fixed 定位，因為行程表列有 overflow: hidden 會把它裁掉。
 */
export function CameraMovementPicker({ value, custom, onChange, onCustomChange }: Props) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  const text = cameraMovementText(value, custom) || (value.includes(CAMERA_MOVEMENT_CUSTOM) ? '自訂' : '')

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return
    const r = btnRef.current.getBoundingClientRect()
    const below = window.innerHeight - r.bottom - 12
    const above = r.top - 12
    const width = 280
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    if (below >= 260 || below >= above) setPos({ left, top: r.bottom + 4, maxHeight: below })
    else setPos({ left, top: Math.max(8, r.top - 4 - Math.min(above, 420)), maxHeight: Math.min(above, 420) })
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onScroll = (e: Event) => {
      if (popRef.current?.contains(e.target as Node)) return
      setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])

  return (
    <>
      <div className="field w-lg">
        <span className="field-label">鏡頭運動（可複選）</span>
        <button
          ref={btnRef}
          type="button"
          className="multi-select-btn"
          aria-haspopup="listbox"
          aria-expanded={open}
          title={text || undefined}
          onClick={() => setOpen((o) => !o)}
        >
          <span className={text ? 'multi-select-text' : 'multi-select-text muted'}>{text || '-'}</span>
          <ChevronDown size={14} />
        </button>
      </div>
      {value.includes(CAMERA_MOVEMENT_CUSTOM) && (
        <label className="field">
          <span className="field-label">自訂鏡頭運動</span>
          <input value={custom} onChange={(e) => onCustomChange(e.target.value)} />
        </label>
      )}
      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            className="multi-select-pop"
            role="listbox"
            aria-multiselectable="true"
            style={{ left: pos.left, top: pos.top, maxHeight: pos.maxHeight }}
          >
            {value.length > 0 && (
              <button type="button" className="link-btn multi-select-clear" onClick={() => onChange([])}>
                清除全部
              </button>
            )}
            {CAMERA_MOVEMENT_GROUPS.map((g) => (
              <div key={g.group} className="multi-select-group">
                <span className="field-label">{g.group}</span>
                {g.options.map((o) => {
                  const on = value.includes(o.value)
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="option"
                      aria-selected={on}
                      className={`multi-select-opt${on ? ' on' : ''}`}
                      onClick={() => toggle(o.value)}
                    >
                      <span className="multi-select-check">{on && <Check size={12} />}</span>
                      {o.label}
                    </button>
                  )
                })}
              </div>
            ))}
            {/* 舊資料或其他版本留下、不在選項裡的值也列出來，才能取消 */}
            {value
              .filter((v) => !CAMERA_MOVEMENT_GROUPS.some((g) => g.options.some((o) => o.value === v)))
              .map((v) => (
                <button key={v} type="button" className="multi-select-opt on" onClick={() => toggle(v)}>
                  <span className="multi-select-check">
                    <Check size={12} />
                  </span>
                  {v}
                </button>
              ))}
          </div>,
          document.body,
        )}
    </>
  )
}
