import { create } from 'zustand'
import type { SchedDocument, ShootDay } from '@shared/schema'
import { createEmptyDocument } from '@/lib/defaults'
import { createDayActions, selectCurrentDay } from './dayActions'
import { createSharedActions } from './sharedActions'
import type { ProjectState } from './types'

export type { ViewKey, PrintScope } from './types'
export { selectCurrentDay }

const touch = (d: SchedDocument): SchedDocument => ({
  ...d,
  meta: { ...d.meta, updatedAt: new Date().toISOString() },
})

export const useProjectStore = create<ProjectState>((set, get) => {
  const patch = (fn: (d: SchedDocument) => SchedDocument) =>
    set((s) => ({ doc: touch(fn(s.doc)), dirty: true }))

  const patchDay = (fn: (day: ShootDay) => ShootDay) =>
    patch((doc) => {
      const target = selectCurrentDay({ doc, currentDayId: get().currentDayId })
      return { ...doc, days: doc.days.map((x) => (x.id === target.id ? fn(x) : x)) }
    })

  const initial = createEmptyDocument()

  return {
    doc: initial,
    currentDayId: initial.days[0].id,
    loadCount: 0,
    projectId: null,
    version: 0,
    isOwner: false,
    shareToken: null,
    readOnly: false,
    dirty: false,
    saving: false,
    conflict: false,
    view: 'project',
    printScope: 'day',
    toast: null,
    shareQr: null,
    printDayIds: null,

    setView: (view) => set({ view }),
    setPrintScope: (printScope) => set({ printScope }),
    setShareQr: (shareQr) => set({ shareQr }),
    setPrintDayIds: (printDayIds) => set({ printDayIds }),
    showToast: (kind, text) => set({ toast: { kind, text } }),
    clearToast: () => set({ toast: null }),
    setCurrentDay: (id) => set({ currentDayId: id }),
    loadDocument: (doc, source, keepPosition = false) =>
      set((s) => ({
        doc,
        projectId: source.projectId,
        version: source.version,
        isOwner: source.isOwner,
        shareToken: source.shareToken,
        readOnly: source.readOnly ?? false,
        dirty: false,
        conflict: false,
        currentDayId:
          keepPosition && doc.days.some((d) => d.id === s.currentDayId) ? s.currentDayId : doc.days[0].id,
        view: keepPosition ? s.view : source.readOnly ? 'preview' : 'project',
        loadCount: s.loadCount + 1,
      })),
    markSaved: (version, savedDoc) =>
      set((s) => ({ version, dirty: s.doc !== savedDoc, conflict: false })),
    applyRemote: (doc, version, dirty) =>
      set((s) => ({
        doc,
        version,
        dirty,
        conflict: false,
        currentDayId: doc.days.some((d) => d.id === s.currentDayId) ? s.currentDayId : doc.days[0].id,
      })),
    applyLive: (doc) =>
      set((s) => ({
        doc,
        currentDayId: doc.days.some((d) => d.id === s.currentDayId) ? s.currentDayId : doc.days[0].id,
      })),
    setCloudState: (p) => set(p),
    patch,
    patchDay,

    ...createDayActions(set, get, patch, patchDay),
    ...createSharedActions(patch, patchDay),
  }
})

/** 目前選取的拍攝日（用於 selector） */
export const useCurrentDay = (): ShootDay => useProjectStore(selectCurrentDay)
