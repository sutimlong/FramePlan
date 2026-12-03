import { arrayMove } from '@dnd-kit/sortable'
import type { BreakItem, RundownItem, SceneItem, SchedDocument, ShootDay } from '@shared/schema'
import { cloneDay, createEmptyDay, defaultCastCall } from '@/lib/defaults'
import { addDaysIso, emptyRich, uid } from '@/lib/utils'
import type { GetState, ProjectState, SetState } from './types'

export const selectCurrentDay = (s: Pick<ProjectState, 'doc' | 'currentDayId'>): ShootDay =>
  s.doc.days.find((d) => d.id === s.currentDayId) ?? s.doc.days[0]

/** afterId 那一列的下一個位置；找不到或省略則為最後 */
function insertIndex(rundown: RundownItem[], afterId: string | undefined): number {
  if (!afterId) return rundown.length
  const i = rundown.findIndex((r) => r.id === afterId)
  return i < 0 ? rundown.length : i + 1
}

const insertAt = <T,>(arr: T[], at: number, item: T): T[] => [...arr.slice(0, at), item, ...arr.slice(at)]

export type DayActions = Pick<
  ProjectState,
  | 'setProject'
  | 'setDay'
  | 'addDay'
  | 'removeDay'
  | 'sortDays'
  | 'addScene'
  | 'addBreak'
  | 'updateRundownItem'
  | 'removeRundownItem'
  | 'moveRundownItem'
>

export function createDayActions(
  set: SetState,
  get: GetState,
  patch: (fn: (d: SchedDocument) => SchedDocument) => void,
  patchDay: (fn: (day: ShootDay) => ShootDay) => void,
): DayActions {
  return {
    setProject: (p) => patch((d) => ({ ...d, project: { ...d.project, ...p } })),
    setDay: (p) => patchDay((day) => ({ ...day, ...p })),

    addDay: (mode) => {
      const s = get()
      const cur = selectCurrentDay(s)
      const last = s.doc.days[s.doc.days.length - 1]
      const date = addDaysIso(last.date || cur.date, 1)
      const day: ShootDay =
        mode === 'copy' ? cloneDay(cur, date) : { ...createEmptyDay(date), crewCall: cur.crewCall }
      patch((d) => ({ ...d, days: [...d.days, day] }))
      set({ currentDayId: day.id })
    },
    removeDay: (id) => {
      const s = get()
      if (s.doc.days.length <= 1) return
      const idx = s.doc.days.findIndex((d) => d.id === id)
      if (idx < 0) return
      const next = s.doc.days[idx === 0 ? 1 : idx - 1]
      patch((d) => ({ ...d, days: d.days.filter((x) => x.id !== id) }))
      if (s.currentDayId === id) set({ currentDayId: next.id })
    },
    sortDays: () =>
      patch((d) => ({ ...d, days: [...d.days].sort((a, b) => a.date.localeCompare(b.date)) })),

    addScene: (afterId) => {
      const id = uid()
      patchDay((day) => {
        const at = insertIndex(day.rundown, afterId)
        const scenes = day.rundown.filter((r): r is SceneItem => r.kind === 'scene')
        // 插在中間時，沿用上方最近一場的內/外景、日/夜、地點；加在最後則沿用最後一場
        const above = day.rundown.slice(0, at).filter((r): r is SceneItem => r.kind === 'scene')
        const last = above[above.length - 1] ?? scenes[scenes.length - 1]
        const item: SceneItem = {
          id,
          kind: 'scene',
          time: '',
          sceneNumber: afterId ? '' : String(scenes.length + 1),
          shotNumber: '',
          cameraMovement: [],
          customCameraMovement: '',
          intExt: last?.intExt ?? 'INT',
          dayNight: last?.dayNight ?? 'D',
          setName: '',
          description: emptyRich(),
          castIds: [],
          extrasNote: '',
          location: last?.location ?? '',
          remark: '',
          remarkOn: false,
          deptNotes: {},
          storyboardAssetIds: [],
        }
        return { ...day, rundown: insertAt(day.rundown, at, item) }
      })
      return id
    },
    addBreak: (afterId) => {
      const id = uid()
      patchDay((day) => {
        const item: BreakItem = { id, kind: 'break', time: '', label: '午餐', durationMin: 60 }
        return { ...day, rundown: insertAt(day.rundown, insertIndex(day.rundown, afterId), item) }
      })
      return id
    },
    updateRundownItem: (id, p) =>
      patchDay((day) => {
        const prev = day.rundown.find((r) => r.id === id)
        let castCalls = day.castCalls
        // 把演員加進場次時，自動標記該演員本日出勤
        if (prev?.kind === 'scene' && 'castIds' in p && p.castIds) {
          for (const cid of p.castIds.filter((x) => !prev.castIds.includes(x))) {
            const cur = castCalls[cid] ?? defaultCastCall()
            if (!cur.working) castCalls = { ...castCalls, [cid]: { ...cur, working: true } }
          }
        }
        return {
          ...day,
          castCalls,
          rundown: day.rundown.map((r) => (r.id === id ? ({ ...r, ...p } as RundownItem) : r)),
        }
      }),
    removeRundownItem: (id) =>
      patchDay((day) => ({ ...day, rundown: day.rundown.filter((r) => r.id !== id) })),
    moveRundownItem: (from, to) =>
      patchDay((day) => ({ ...day, rundown: arrayMove(day.rundown, from, to) })),
  }
}
