import { arrayMove } from '@dnd-kit/sortable'
import {
  SCENE_DEPT_NOTE_KEYS,
  TALENT_STATUS_LABELS,
  VEHICLE_PURPOSE_LABELS,
  VEHICLE_TYPE_LABELS,
  WEATHER_CONDITION_LABELS,
  type BreakItem,
  type CastMember,
  type CrewMember,
  type Department,
  type ExtraGroup,
  type KeyPerson,
  type PassengerDetail,
  type RichText,
  type RundownItem,
  type SceneDeptNotes,
  type SceneItem,
  type SchedDocument,
  type ShootDay,
  type Vehicle,
} from '@shared/schema'
import type { GeminiOperation, LocationSlotKey } from '@shared/gemini-types'
import type { ViewKey } from '@/store/types'
import {
  CAMERA_MOVEMENT_CUSTOM,
  CAMERA_MOVEMENT_GROUPS,
} from '@/components/rundown/cameraMovementOptions'
import {
  cloneDay,
  createEmptyDay,
  defaultCastCall,
  defaultCrewCall,
  defaultPassengerDetail,
  defaultVehicleSchedule,
} from './defaults'
import { schedSchema } from './schedSchema'
import { addDaysIso, emptyRich, omitKey, uid } from './utils'

export interface GeminiChangeItem {
  category: string
  summary: string
}

export interface GeminiApplyOutcome {
  doc: SchedDocument
  currentDayId: string
  targetView?: ViewKey
  changes: GeminiChangeItem[]
  warnings: string[]
}

const LOCATION_SLOT_LABELS: Record<LocationSlotKey, string> = {
  productionOffice: '製片辦公室',
  nearestHospital: '最近醫院',
  parking: '停車場',
  basecamp: '基地營',
  mainShootLocation: '主拍攝地',
}

const PRESET_CAMERA_MOVEMENTS = new Set(
  CAMERA_MOVEMENT_GROUPS.flatMap((g) =>
    g.options.map((o) => o.value).filter((v) => v !== CAMERA_MOVEMENT_CUSTOM),
  ),
)

/** 將多行純文字轉為 Slate RichText 段落陣列 */
export function richFromMultiline(text: string): RichText {
  const normalized = text.replace(/\r\n/g, '\n')
  if (!normalized.trim()) return emptyRich()
  return normalized.split('\n').map((line) => ({
    type: 'paragraph' as const,
    children: [{ text: line }],
  }))
}

function normalizeCameraMovement(raw: string): {
  cameraMovement: string
  customCameraMovement: string
} {
  const trimmed = raw.trim()
  if (!trimmed) return { cameraMovement: '', customCameraMovement: '' }
  if (PRESET_CAMERA_MOVEMENTS.has(trimmed)) {
    return { cameraMovement: trimmed, customCameraMovement: '' }
  }
  return { cameraMovement: CAMERA_MOVEMENT_CUSTOM, customCameraMovement: trimmed }
}

function resolveId(raw: string | undefined, idMap: Map<string, string>): string | undefined {
  if (!raw) return undefined
  const t = raw.trim()
  if (!t) return undefined
  return idMap.get(t) ?? t
}

function allocId(hint: string | undefined, existingIds: Set<string>, idMap: Map<string, string>): string {
  const next = uid()
  if (hint && hint.trim() && !existingIds.has(hint.trim())) {
    idMap.set(hint.trim(), next)
  }
  existingIds.add(next)
  return next
}

function resolveDay(
  days: ShootDay[],
  rawDayId: string | undefined,
  currentDayId: string,
  idMap: Map<string, string>,
): ShootDay {
  if (rawDayId && rawDayId.trim()) {
    const mapped = resolveId(rawDayId, idMap)!
    const byId = days.find((d) => d.id === mapped)
    if (byId) return byId
    const byDate = days.find((d) => d.date === rawDayId.trim())
    if (byDate) return byDate
    const numMatch = rawDayId.trim().match(/^(?:day[_:\s-]*)?(\d+)$/i)
    if (numMatch) {
      const idx = Number(numMatch[1]) - 1
      if (idx >= 0 && idx < days.length) return days[idx]
    }
  }
  return days.find((d) => d.id === currentDayId) ?? days[0]
}

function dayLabel(days: ShootDay[], day: ShootDay): string {
  const idx = days.findIndex((d) => d.id === day.id)
  return `Day ${idx >= 0 ? idx + 1 : '?'}${day.date ? ` (${day.date})` : ''}`
}

function eqLoose(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

function findCast(
  cast: CastMember[],
  rawId: string | undefined,
  rawName: string | undefined,
  idMap: Map<string, string>,
): CastMember | undefined {
  const rid = resolveId(rawId, idMap)
  if (rid) {
    const byId = cast.find((c) => c.id === rid)
    if (byId) return byId
  }
  const q = (rawName ?? rawId ?? '').trim()
  if (!q) return undefined
  const numMatch = q.match(/^#?(\d+)$/)
  if (numMatch) {
    const byNum = cast.find((c) => c.number === Number(numMatch[1]))
    if (byNum) return byNum
  }
  return cast.find(
    (c) =>
      eqLoose(c.characterName, q) ||
      eqLoose(c.actorName, q) ||
      eqLoose(`${c.characterName}（${c.actorName}）`, q),
  )
}

function findDepartment(
  departments: Department[],
  rawId: string | undefined,
  rawName: string | undefined,
  idMap: Map<string, string>,
): Department | undefined {
  const rid = resolveId(rawId, idMap)
  if (rid) {
    const byId = departments.find((d) => d.id === rid)
    if (byId) return byId
  }
  const q = (rawName ?? rawId ?? '').trim()
  if (!q) return undefined
  return departments.find((d) => eqLoose(d.name, q))
}

function findCrew(
  crew: CrewMember[],
  rawId: string | undefined,
  rawName: string | undefined,
  idMap: Map<string, string>,
): CrewMember | undefined {
  const rid = resolveId(rawId, idMap)
  if (rid) {
    const byId = crew.find((c) => c.id === rid)
    if (byId) return byId
  }
  const q = (rawName ?? rawId ?? '').trim()
  if (!q) return undefined
  return crew.find((c) => eqLoose(c.name, q) || eqLoose(c.position, q))
}

function findVehicle(
  vehicles: Vehicle[],
  rawId: string | undefined,
  rawNumber: string | undefined,
  idMap: Map<string, string>,
): Vehicle | undefined {
  const rid = resolveId(rawId, idMap)
  if (rid) {
    const byId = vehicles.find((v) => v.id === rid)
    if (byId) return byId
  }
  const q = (rawNumber ?? rawId ?? '').trim()
  if (!q) return undefined
  const cleanNum = q.replace(/號?車$/, '').trim()
  return vehicles.find(
    (v) =>
      eqLoose(v.number, q) ||
      eqLoose(v.number, cleanNum) ||
      eqLoose(v.driverName, q) ||
      eqLoose(v.plateNumber, q),
  )
}

function findPersonId(
  doc: SchedDocument,
  rawId: string | undefined,
  rawName: string | undefined,
  idMap: Map<string, string>,
): string | undefined {
  const c = findCast(doc.cast, rawId, rawName, idMap)
  if (c) return c.id
  const m = findCrew(doc.crew, rawId, rawName, idMap)
  if (m) return m.id
  return undefined
}

function stripPassengerFromDay(day: ShootDay, personId: string): ShootDay {
  return {
    ...day,
    vehicleSchedules: Object.fromEntries(
      Object.entries(day.vehicleSchedules).map(([vid, s]) => [
        vid,
        {
          ...s,
          passengerIds: s.passengerIds.filter((x) => x !== personId),
          passengerDetails: omitKey(s.passengerDetails, personId),
        },
      ]),
    ),
  }
}

/**
 * 將 Gemini 回傳的操作清單套用到通告表副本上（純函式，不會直接修改原輸入物件），
 * 同時產生可供使用者在對話框檢視的「變更預覽清單」。
 */
export function applyGeminiOperations(
  sourceDoc: SchedDocument,
  sourceDayId: string,
  operations: GeminiOperation[],
): GeminiApplyOutcome {
  // 複製除 assets 外的結構，assets 以參照保留以節省記憶體並確保圖片不被動到
  const { assets, ...docWithoutAssets } = sourceDoc
  let doc: SchedDocument = {
    ...structuredClone(docWithoutAssets),
    assets,
  }
  let activeDayId = doc.days.some((d) => d.id === sourceDayId) ? sourceDayId : doc.days[0].id
  let targetView: ViewKey | undefined

  const idMap = new Map<string, string>()
  const knownIds = new Set<string>([
    ...doc.project.keyPeople.map((x) => x.id),
    ...doc.cast.map((x) => x.id),
    ...doc.crew.map((x) => x.id),
    ...doc.departments.map((x) => x.id),
    ...doc.vehicles.map((x) => x.id),
    ...doc.usefulContacts.map((x) => x.id),
    ...doc.days.map((x) => x.id),
    ...doc.days.flatMap((d) => [
      ...d.rundown.map((r) => r.id),
      ...d.extras.map((e) => e.id),
      ...d.departmentNotes.map((n) => n.id),
    ]),
  ])

  const changes: GeminiChangeItem[] = []
  const warnings: string[] = []

  const updateTargetDay = (rawDayId: string | undefined, updater: (day: ShootDay) => ShootDay): ShootDay => {
    const target = resolveDay(doc.days, rawDayId, activeDayId, idMap)
    const updated = updater(target)
    doc = {
      ...doc,
      days: doc.days.map((d) => (d.id === target.id ? updated : d)),
    }
    return updated
  }

  for (const op of operations) {
    switch (op.op) {
      case 'update_project': {
        const parts: string[] = []
        if (op.projectName !== undefined && op.projectName !== doc.project.projectName) {
          parts.push(`專案名稱 →「${op.projectName}」`)
          doc.project.projectName = op.projectName
        }
        if (op.companyName !== undefined && op.companyName !== doc.project.companyName) {
          parts.push(`製片公司 →「${op.companyName}」`)
          doc.project.companyName = op.companyName
        }
        if (op.scriptVersion !== undefined && op.scriptVersion !== doc.project.scriptVersion) {
          parts.push(`劇本版本 →「${op.scriptVersion}」`)
          doc.project.scriptVersion = op.scriptVersion
        }
        if (parts.length > 0) {
          changes.push({ category: '專案設定', summary: parts.join('、') })
        }
        break
      }

      case 'upsert_key_person': {
        const rid = resolveId(op.id, idMap)
        const existing =
          (rid ? doc.project.keyPeople.find((k) => k.id === rid) : undefined) ??
          (op.matchName
            ? doc.project.keyPeople.find(
                (k) => eqLoose(k.name, op.matchName) || eqLoose(k.title, op.matchName),
              )
            : undefined)

        if (existing) {
          if (op.title !== undefined) existing.title = op.title
          if (op.name !== undefined) existing.name = op.name
          if (op.phone !== undefined) existing.phone = op.phone
          changes.push({
            category: '主創人員',
            summary: `更新主創：${existing.title || '職稱未填'} ${existing.name}`,
          })
        } else {
          const item: KeyPerson = {
            id: allocId(op.id, knownIds, idMap),
            title: op.title ?? '',
            name: op.name ?? '',
            phone: op.phone,
          }
          doc.project.keyPeople.push(item)
          changes.push({
            category: '主創人員',
            summary: `新增主創：${item.title} ${item.name}`.trim(),
          })
        }
        break
      }

      case 'remove_key_person': {
        const rid = resolveId(op.id, idMap)
        const target =
          (rid ? doc.project.keyPeople.find((k) => k.id === rid) : undefined) ??
          doc.project.keyPeople.find(
            (k) => eqLoose(k.name, op.matchName) || eqLoose(k.title, op.matchName),
          )
        if (!target) {
          warnings.push(`找不到要移除的主創人員：${op.matchName || op.id || ''}`)
          break
        }
        doc.project.keyPeople = doc.project.keyPeople.filter((k) => k.id !== target.id)
        changes.push({
          category: '主創人員',
          summary: `移除主創：${target.title} ${target.name}`.trim(),
        })
        break
      }

      case 'set_safety_banner': {
        doc.safetyBanner = op.items.map((s) => String(s))
        changes.push({
          category: '專案設定',
          summary: `更新安全標語（共 ${doc.safetyBanner.length} 條）`,
        })
        break
      }

      case 'upsert_contact': {
        const rid = resolveId(op.id, idMap)
        const existing =
          (rid ? doc.usefulContacts.find((c) => c.id === rid) : undefined) ??
          (op.matchName
            ? doc.usefulContacts.find(
                (c) => eqLoose(c.name, op.matchName) || eqLoose(c.label, op.matchName),
              )
            : undefined)
        if (existing) {
          if (op.label !== undefined) existing.label = op.label
          if (op.name !== undefined) existing.name = op.name
          if (op.phone !== undefined) existing.phone = op.phone
          if (op.email !== undefined) existing.email = op.email
          changes.push({
            category: '常用聯絡人',
            summary: `更新聯絡人：${existing.label} ${existing.name}`.trim(),
          })
        } else {
          const item = {
            id: allocId(op.id, knownIds, idMap),
            label: op.label ?? '',
            name: op.name ?? '',
            phone: op.phone,
            email: op.email,
          }
          doc.usefulContacts.push(item)
          changes.push({
            category: '常用聯絡人',
            summary: `新增聯絡人：${item.label} ${item.name}`.trim(),
          })
        }
        break
      }

      case 'remove_contact': {
        const rid = resolveId(op.id, idMap)
        const target =
          (rid ? doc.usefulContacts.find((c) => c.id === rid) : undefined) ??
          doc.usefulContacts.find(
            (c) => eqLoose(c.name, op.matchName) || eqLoose(c.label, op.matchName),
          )
        if (!target) {
          warnings.push(`找不到要移除的聯絡人：${op.matchName || op.id || ''}`)
          break
        }
        doc.usefulContacts = doc.usefulContacts.filter((c) => c.id !== target.id)
        changes.push({
          category: '常用聯絡人',
          summary: `移除聯絡人：${target.label} ${target.name}`.trim(),
        })
        break
      }

      case 'add_day': {
        const lastDay = doc.days[doc.days.length - 1]
        const curDay = resolveDay(doc.days, op.copyFromDayId, activeDayId, idMap)
        const date = op.date?.trim() || addDaysIso(lastDay.date || curDay.date, 1)
        const newDayId = allocId(op.id, knownIds, idMap)
        const baseDay: ShootDay =
          op.mode === 'copy'
            ? cloneDay(curDay, date)
            : { ...createEmptyDay(date), crewCall: curDay.crewCall }
        const created: ShootDay = { ...baseDay, id: newDayId }
        doc.days.push(created)
        if (op.switchTo !== false) activeDayId = created.id
        changes.push({
          category: '拍攝日',
          summary: `新增拍攝日 Day ${doc.days.length}（${date}${op.mode === 'copy' ? '，複製既有設定' : ''}）`,
        })
        break
      }

      case 'update_day': {
        const targetBefore = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const label = dayLabel(doc.days, targetBefore)
        const parts: string[] = []
        updateTargetDay(op.dayId, (day) => {
          const next = { ...day }
          if (op.date !== undefined) {
            next.date = op.date
            parts.push(`日期 → ${op.date}`)
          }
          if (op.crewCall !== undefined) {
            next.crewCall = op.crewCall
            parts.push(`總通告 → ${op.crewCall}`)
          }
          if (op.generalCallNote !== undefined) {
            next.generalCallNote = op.generalCallNote
            parts.push('更新總通告補充說明')
          }
          if (op.setMedic !== undefined) {
            next.setMedic = op.setMedic
            parts.push(`隨組醫護 →「${op.setMedic}」`)
          }
          if (op.scheduleVersion !== undefined) {
            next.scheduleVersion = op.scheduleVersion
            parts.push(`排程版本 →「${op.scheduleVersion}」`)
          }
          if (op.quoteOfTheDay !== undefined) {
            next.quoteOfTheDay = op.quoteOfTheDay
            parts.push(`今日金句 →「${op.quoteOfTheDay}」`)
          }
          if (op.additionalCrewNotesText !== undefined) {
            next.additionalCrewNotes = richFromMultiline(op.additionalCrewNotesText)
            parts.push('更新本日全體注意事項')
          }
          return next
        })
        if (parts.length > 0) {
          changes.push({ category: '本日資訊', summary: `[${label}] ${parts.join('、')}` })
        }
        break
      }

      case 'remove_day': {
        if (doc.days.length <= 1) {
          warnings.push('至少需保留 1 個拍攝日，無法刪除最後一天')
          break
        }
        const target = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const label = dayLabel(doc.days, target)
        const idx = doc.days.findIndex((d) => d.id === target.id)
        const fallback = doc.days[idx === 0 ? 1 : idx - 1]
        doc.days = doc.days.filter((d) => d.id !== target.id)
        if (activeDayId === target.id) activeDayId = fallback.id
        changes.push({ category: '拍攝日', summary: `移除拍攝日 ${label}` })
        break
      }

      case 'sort_days': {
        doc.days = [...doc.days].sort((a, b) => a.date.localeCompare(b.date))
        changes.push({ category: '拍攝日', summary: '依日期重新排序所有拍攝日' })
        break
      }

      case 'switch_day': {
        const target = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        activeDayId = target.id
        changes.push({ category: '拍攝日', summary: `切換檢視至 ${dayLabel(doc.days, target)}` })
        break
      }

      case 'switch_view': {
        targetView = op.view
        const viewLabels: Record<ViewKey, string> = {
          project: '專案設定',
          day: '本日資訊',
          rundown: '行程表',
          cast: '演員',
          crew: '工作人員',
          transport: '車表安排',
          notes: '本日備註',
          preview: '通告表預覽',
        }
        changes.push({
          category: '畫面切換',
          summary: `切換畫面至「${viewLabels[op.view] ?? op.view}」`,
        })
        break
      }

      case 'update_location': {
        const target = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const label = dayLabel(doc.days, target)
        const slotName = LOCATION_SLOT_LABELS[op.slot] ?? op.slot
        updateTargetDay(op.dayId, (day) => {
          const prev = day.locations[op.slot]
          return {
            ...day,
            locations: {
              ...day.locations,
              [op.slot]: {
                ...prev,
                ...(op.label !== undefined ? { label: op.label } : {}),
                ...(op.address !== undefined ? { address: op.address } : {}),
                ...(op.notes !== undefined ? { notes: op.notes } : {}),
                ...(op.lat !== undefined ? { lat: op.lat ?? undefined } : {}),
                ...(op.lng !== undefined ? { lng: op.lng ?? undefined } : {}),
              },
            },
          }
        })
        changes.push({
          category: '地點資訊',
          summary: `[${label}] 更新${slotName}：${[op.label, op.address].filter(Boolean).join(' ')}`.trim(),
        })
        break
      }

      case 'set_location_free_notes': {
        const target = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        updateTargetDay(op.dayId, (day) => ({
          ...day,
          locations: {
            ...day.locations,
            freeNotes: richFromMultiline(op.text),
          },
        }))
        changes.push({
          category: '地點資訊',
          summary: `[${dayLabel(doc.days, target)}] 更新地點補充備註`,
        })
        break
      }

      case 'update_weather': {
        const target = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const parts: string[] = []
        updateTargetDay(op.dayId, (day) => {
          const w = { ...day.weather }
          if (op.tempUnit !== undefined) w.tempUnit = op.tempUnit
          if (op.low !== undefined) {
            w.low = op.low
            parts.push(`低溫 ${op.low ?? '—'}°`)
          }
          if (op.high !== undefined) {
            w.high = op.high
            parts.push(`高溫 ${op.high ?? '—'}°`)
          }
          if (op.condition !== undefined) {
            w.condition = op.condition
            parts.push(WEATHER_CONDITION_LABELS[op.condition] ?? op.condition)
          }
          if (op.summary !== undefined) {
            w.summary = op.summary
            parts.push(`概況「${op.summary}」`)
          }
          if (op.sunrise !== undefined) {
            w.sunrise = op.sunrise
            parts.push(`日出 ${op.sunrise}`)
          }
          if (op.sunset !== undefined) {
            w.sunset = op.sunset
            parts.push(`日落 ${op.sunset}`)
          }
          return { ...day, weather: w }
        })
        changes.push({
          category: '天氣資訊',
          summary: `[${dayLabel(doc.days, target)}] 更新天氣：${parts.join('、') || '已更新'}`,
        })
        break
      }

      case 'set_department_note': {
        let dept = findDepartment(doc.departments, op.departmentId, op.departmentName, idMap)
        if (!dept && op.departmentName?.trim()) {
          dept = { id: allocId(op.departmentId, knownIds, idMap), name: op.departmentName.trim() }
          doc.departments.push(dept)
        }
        if (!dept) {
          warnings.push(`找不到部門以設定部門備註：${op.departmentName || op.departmentId || ''}`)
          break
        }
        const target = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const deptId = dept.id
        updateTargetDay(op.dayId, (day) => {
          const content = richFromMultiline(op.text)
          const exists = day.departmentNotes.some((n) => n.departmentId === deptId)
          return {
            ...day,
            departmentNotes: exists
              ? day.departmentNotes.map((n) => (n.departmentId === deptId ? { ...n, content } : n))
              : [...day.departmentNotes, { id: uid(), departmentId: deptId, content }],
          }
        })
        changes.push({
          category: '本日備註',
          summary: `[${dayLabel(doc.days, target)}] 設定「${dept.name}」部門備註`,
        })
        break
      }

      case 'upsert_scene': {
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const rid = resolveId(op.id, idMap)
        const existingScene = targetDay.rundown.find(
          (r): r is SceneItem =>
            r.kind === 'scene' &&
            ((rid !== undefined && r.id === rid) ||
              (op.matchSceneNumber !== undefined && eqLoose(r.sceneNumber, op.matchSceneNumber))),
        )

        // 解析參演演員（合併 castIds 與 castNames）
        let resolvedCastIds: string[] | undefined
        if (op.castIds !== undefined || op.castNames !== undefined) {
          const list: string[] = []
          for (const cid of op.castIds ?? []) {
            const c = findCast(doc.cast, cid, cid, idMap)
            if (c && !list.includes(c.id)) list.push(c.id)
          }
          for (const cname of op.castNames ?? []) {
            const c = findCast(doc.cast, undefined, cname, idMap)
            if (c && !list.includes(c.id)) list.push(c.id)
          }
          resolvedCastIds = list
        }

        const mergeDeptNotes = (prev: SceneDeptNotes): SceneDeptNotes => {
          if (!op.deptNotes) return prev
          const next: SceneDeptNotes = { ...prev }
          for (const key of SCENE_DEPT_NOTE_KEYS) {
            if (key in op.deptNotes) {
              const val = op.deptNotes[key]
              if (val === null || val === undefined) delete next[key]
              else next[key] = String(val)
            }
          }
          return next
        }

        if (existingScene) {
          updateTargetDay(op.dayId, (day) => {
            let castCalls = day.castCalls
            if (resolvedCastIds) {
              for (const cid of resolvedCastIds) {
                const cur = castCalls[cid] ?? defaultCastCall()
                if (!cur.working) castCalls = { ...castCalls, [cid]: { ...cur, working: true } }
              }
            }
            const camPatch =
              op.cameraMovement !== undefined ? normalizeCameraMovement(op.cameraMovement) : {}
            return {
              ...day,
              castCalls,
              rundown: day.rundown.map((r) => {
                if (r.id !== existingScene.id || r.kind !== 'scene') return r
                const nextRemark = op.remark !== undefined ? op.remark : r.remark
                return {
                  ...r,
                  ...(op.time !== undefined ? { time: op.time } : {}),
                  ...(op.endTime !== undefined ? { endTime: op.endTime || undefined } : {}),
                  ...(op.sceneNumber !== undefined ? { sceneNumber: op.sceneNumber } : {}),
                  ...(op.shotNumber !== undefined ? { shotNumber: op.shotNumber } : {}),
                  ...camPatch,
                  ...(op.intExt !== undefined ? { intExt: op.intExt } : {}),
                  ...(op.dayNight !== undefined ? { dayNight: op.dayNight } : {}),
                  ...(op.setName !== undefined ? { setName: op.setName } : {}),
                  ...(op.descriptionText !== undefined
                    ? { description: richFromMultiline(op.descriptionText) }
                    : {}),
                  ...(resolvedCastIds !== undefined ? { castIds: resolvedCastIds } : {}),
                  ...(op.extrasNote !== undefined ? { extrasNote: op.extrasNote } : {}),
                  ...(op.location !== undefined ? { location: op.location } : {}),
                  remark: nextRemark,
                  remarkOn: nextRemark.trim() !== '' ? true : r.remarkOn,
                  deptNotes: mergeDeptNotes(r.deptNotes),
                }
              }),
            }
          })
          changes.push({
            category: '行程表',
            summary: `[${dayLabel(doc.days, targetDay)}] 更新第 ${op.sceneNumber ?? existingScene.sceneNumber} 場${op.setName ? `「${op.setName}」` : ''}`,
          })
        } else {
          const scenes = targetDay.rundown.filter((r): r is SceneItem => r.kind === 'scene')
          const last = scenes[scenes.length - 1]
          const cam = normalizeCameraMovement(op.cameraMovement ?? '')
          const remark = op.remark ?? ''
          const newScene: SceneItem = {
            id: allocId(op.id, knownIds, idMap),
            kind: 'scene',
            time: op.time ?? '',
            endTime: op.endTime || undefined,
            sceneNumber: op.sceneNumber ?? String(scenes.length + 1),
            shotNumber: op.shotNumber ?? '',
            cameraMovement: cam.cameraMovement,
            customCameraMovement: cam.customCameraMovement,
            intExt: op.intExt ?? last?.intExt ?? 'INT',
            dayNight: op.dayNight ?? last?.dayNight ?? 'D',
            setName: op.setName ?? '',
            description: op.descriptionText ? richFromMultiline(op.descriptionText) : emptyRich(),
            castIds: resolvedCastIds ?? [],
            extrasNote: op.extrasNote ?? '',
            location: op.location ?? last?.location ?? '',
            remark,
            remarkOn: remark.trim() !== '',
            deptNotes: mergeDeptNotes({}),
            storyboardAssetIds: [],
          }

          updateTargetDay(op.dayId, (day) => {
            let castCalls = day.castCalls
            for (const cid of newScene.castIds) {
              const cur = castCalls[cid] ?? defaultCastCall()
              if (!cur.working) castCalls = { ...castCalls, [cid]: { ...cur, working: true } }
            }
            const nextRundown = [...day.rundown]
            if (
              typeof op.insertIndex === 'number' &&
              op.insertIndex >= 0 &&
              op.insertIndex <= nextRundown.length
            ) {
              nextRundown.splice(op.insertIndex, 0, newScene)
            } else {
              nextRundown.push(newScene)
            }
            return { ...day, castCalls, rundown: nextRundown }
          })
          changes.push({
            category: '行程表',
            summary: `[${dayLabel(doc.days, targetDay)}] 新增第 ${newScene.sceneNumber} 場（${[newScene.time, newScene.intExt, newScene.setName || newScene.location].filter(Boolean).join('・') || '未填細節'}）`,
          })
        }
        break
      }

      case 'upsert_break': {
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const rid = resolveId(op.id, idMap)
        const existingBreak = targetDay.rundown.find(
          (r): r is BreakItem =>
            r.kind === 'break' &&
            ((rid !== undefined && r.id === rid) ||
              (op.matchLabel !== undefined && eqLoose(r.label, op.matchLabel))),
        )
        if (existingBreak) {
          updateTargetDay(op.dayId, (day) => ({
            ...day,
            rundown: day.rundown.map((r) =>
              r.id === existingBreak.id && r.kind === 'break'
                ? {
                    ...r,
                    ...(op.time !== undefined ? { time: op.time } : {}),
                    ...(op.label !== undefined ? { label: op.label } : {}),
                    ...(op.durationMin !== undefined
                      ? { durationMin: op.durationMin ?? undefined }
                      : {}),
                  }
                : r,
            ),
          }))
          changes.push({
            category: '行程表',
            summary: `[${dayLabel(doc.days, targetDay)}] 更新休息／用餐「${op.label ?? existingBreak.label}」`,
          })
        } else {
          const brk: BreakItem = {
            id: allocId(op.id, knownIds, idMap),
            kind: 'break',
            time: op.time ?? '',
            label: op.label ?? '午餐',
            durationMin: op.durationMin === null ? undefined : (op.durationMin ?? 60),
          }
          updateTargetDay(op.dayId, (day) => {
            const next = [...day.rundown]
            if (
              typeof op.insertIndex === 'number' &&
              op.insertIndex >= 0 &&
              op.insertIndex <= next.length
            ) {
              next.splice(op.insertIndex, 0, brk)
            } else {
              next.push(brk)
            }
            return { ...day, rundown: next }
          })
          changes.push({
            category: '行程表',
            summary: `[${dayLabel(doc.days, targetDay)}] 新增休息／用餐「${brk.label}」${brk.time ? `（${brk.time}）` : ''}`,
          })
        }
        break
      }

      case 'remove_rundown_item': {
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const rid = resolveId(op.id, idMap)
        const found = targetDay.rundown.find(
          (r) =>
            (rid !== undefined && r.id === rid) ||
            (r.kind === 'scene' &&
              op.matchSceneNumber !== undefined &&
              eqLoose(r.sceneNumber, op.matchSceneNumber)) ||
            (r.kind === 'break' &&
              op.matchBreakLabel !== undefined &&
              eqLoose(r.label, op.matchBreakLabel)),
        )
        if (!found) {
          warnings.push(`找不到要刪除的行程項目：${op.matchSceneNumber || op.matchBreakLabel || op.id || ''}`)
          break
        }
        updateTargetDay(op.dayId, (day) => ({
          ...day,
          rundown: day.rundown.filter((r) => r.id !== found.id),
        }))
        changes.push({
          category: '行程表',
          summary: `[${dayLabel(doc.days, targetDay)}] 移除${found.kind === 'scene' ? `第 ${found.sceneNumber} 場` : `休息「${found.label}」`}`,
        })
        break
      }

      case 'move_rundown_item': {
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const rid = resolveId(op.id, idMap)
        const fromIdx = targetDay.rundown.findIndex(
          (r) =>
            (rid !== undefined && r.id === rid) ||
            (r.kind === 'scene' &&
              op.matchSceneNumber !== undefined &&
              eqLoose(r.sceneNumber, op.matchSceneNumber)),
        )
        if (fromIdx < 0) {
          warnings.push(`找不到要移動的行程項目：${op.matchSceneNumber || op.id || ''}`)
          break
        }
        const toIdx = Math.max(0, Math.min(targetDay.rundown.length - 1, op.toIndex))
        if (fromIdx !== toIdx) {
          updateTargetDay(op.dayId, (day) => ({
            ...day,
            rundown: arrayMove<RundownItem>(day.rundown, fromIdx, toIdx),
          }))
          changes.push({
            category: '行程表',
            summary: `[${dayLabel(doc.days, targetDay)}] 調整行程項目順序（第 ${fromIdx + 1} 列 → 第 ${toIdx + 1} 列）`,
          })
        }
        break
      }

      case 'upsert_cast': {
        const existing = findCast(doc.cast, op.id, op.matchName, idMap)
        if (existing) {
          if (op.number !== undefined) existing.number = op.number
          if (op.characterName !== undefined) existing.characterName = op.characterName
          if (op.actorName !== undefined) existing.actorName = op.actorName
          if (op.phone !== undefined) existing.phone = op.phone
          if (op.email !== undefined) existing.email = op.email
          changes.push({
            category: '演員',
            summary: `更新演員 #${existing.number} ${existing.characterName}${existing.actorName ? `（${existing.actorName}）` : ''}`,
          })
        } else {
          const nextNumber =
            op.number ?? doc.cast.reduce((mx, c) => Math.max(mx, c.number), 0) + 1
          const item: CastMember = {
            id: allocId(op.id, knownIds, idMap),
            number: nextNumber,
            characterName: op.characterName ?? '',
            actorName: op.actorName ?? '',
            phone: op.phone,
            email: op.email,
          }
          doc.cast.push(item)
          changes.push({
            category: '演員',
            summary: `新增演員 #${item.number} ${item.characterName}${item.actorName ? `（${item.actorName}）` : ''}`,
          })
        }
        break
      }

      case 'remove_cast': {
        const target = findCast(doc.cast, op.id, op.matchName, idMap)
        if (!target) {
          warnings.push(`找不到要刪除的演員：${op.matchName || op.id || ''}`)
          break
        }
        doc.cast = doc.cast.filter((c) => c.id !== target.id)
        doc.days = doc.days.map((day) =>
          stripPassengerFromDay(
            {
              ...day,
              castCalls: omitKey(day.castCalls, target.id),
              rundown: day.rundown.map((r) =>
                r.kind === 'scene'
                  ? { ...r, castIds: r.castIds.filter((x) => x !== target.id) }
                  : r,
              ),
            },
            target.id,
          ),
        )
        changes.push({
          category: '演員',
          summary: `移除演員 #${target.number} ${target.characterName || target.actorName}`,
        })
        break
      }

      case 'set_cast_call': {
        const targetCast = findCast(doc.cast, op.castId, op.castName, idMap)
        if (!targetCast) {
          warnings.push(`找不到演員以設定當日通告：${op.castName || op.castId || ''}`)
          break
        }
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        updateTargetDay(op.dayId, (day) => {
          const prev = day.castCalls[targetCast.id] ?? defaultCastCall()
          const next = {
            ...prev,
            working: op.working !== undefined ? op.working : true,
            ...(op.status !== undefined ? { status: op.status } : {}),
            ...(op.transpo !== undefined ? { transpo: op.transpo } : {}),
            ...(op.callTime !== undefined ? { callTime: op.callTime } : {}),
            ...(op.blkRhs !== undefined ? { blkRhs: op.blkRhs } : {}),
            ...(op.muWard !== undefined ? { muWard: op.muWard } : {}),
            ...(op.onSet !== undefined ? { onSet: op.onSet } : {}),
            ...(op.remarks !== undefined ? { remarks: op.remarks } : {}),
          }
          return {
            ...day,
            castCalls: { ...day.castCalls, [targetCast.id]: next },
          }
        })
        const info = [
          op.working === false ? '不出勤' : '出勤',
          op.status ? TALENT_STATUS_LABELS[op.status] : '',
          op.callTime ? `到場 ${op.callTime}` : '',
          op.muWard ? `梳化 ${op.muWard}` : '',
          op.onSet ? `現場 ${op.onSet}` : '',
        ]
          .filter(Boolean)
          .join('・')
        changes.push({
          category: '演員通告',
          summary: `[${dayLabel(doc.days, targetDay)}] 演員「${targetCast.characterName || targetCast.actorName}」：${info}`,
        })
        break
      }

      case 'upsert_extra': {
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const rid = resolveId(op.id, idMap)
        const existing = targetDay.extras.find(
          (x) =>
            (rid !== undefined && x.id === rid) ||
            (op.matchDescription !== undefined && eqLoose(x.description, op.matchDescription)),
        )
        if (existing) {
          updateTargetDay(op.dayId, (day) => ({
            ...day,
            extras: day.extras.map((x) =>
              x.id === existing.id
                ? {
                    ...x,
                    ...(op.description !== undefined ? { description: op.description } : {}),
                    ...(op.count !== undefined ? { count: op.count } : {}),
                    ...(op.callTime !== undefined ? { callTime: op.callTime } : {}),
                    ...(op.notes !== undefined ? { notes: op.notes } : {}),
                  }
                : x,
            ),
          }))
          changes.push({
            category: '臨演',
            summary: `[${dayLabel(doc.days, targetDay)}] 更新臨演「${op.description ?? existing.description}」`,
          })
        } else {
          const item: ExtraGroup = {
            id: allocId(op.id, knownIds, idMap),
            description: op.description ?? '',
            count: op.count ?? 1,
            callTime: op.callTime ?? '',
            notes: op.notes,
          }
          updateTargetDay(op.dayId, (day) => ({ ...day, extras: [...day.extras, item] }))
          changes.push({
            category: '臨演',
            summary: `[${dayLabel(doc.days, targetDay)}] 新增臨演「${item.description}」（${item.count} 人）`,
          })
        }
        break
      }

      case 'remove_extra': {
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        const rid = resolveId(op.id, idMap)
        const target = targetDay.extras.find(
          (x) =>
            (rid !== undefined && x.id === rid) ||
            (op.matchDescription !== undefined && eqLoose(x.description, op.matchDescription)),
        )
        if (!target) {
          warnings.push(`找不到要移除的臨演組：${op.matchDescription || op.id || ''}`)
          break
        }
        updateTargetDay(op.dayId, (day) => ({
          ...day,
          extras: day.extras.filter((x) => x.id !== target.id),
        }))
        changes.push({
          category: '臨演',
          summary: `[${dayLabel(doc.days, targetDay)}] 移除臨演「${target.description}」`,
        })
        break
      }

      case 'upsert_department': {
        const existing = findDepartment(doc.departments, op.id, op.matchName ?? op.name, idMap)
        if (existing) {
          const oldName = existing.name
          existing.name = op.name
          changes.push({ category: '工作人員', summary: `部門名稱更新：「${oldName}」→「${op.name}」` })
        } else {
          const dep: Department = {
            id: allocId(op.id, knownIds, idMap),
            name: op.name,
          }
          doc.departments.push(dep)
          changes.push({ category: '工作人員', summary: `新增部門「${dep.name}」` })
        }
        break
      }

      case 'remove_department': {
        const dept = findDepartment(doc.departments, op.id, op.matchName, idMap)
        if (!dept) {
          warnings.push(`找不到要刪除的部門：${op.matchName || op.id || ''}`)
          break
        }
        const goneCrewIds = new Set(
          doc.crew.filter((c) => c.departmentId === dept.id).map((c) => c.id),
        )
        doc.departments = doc.departments.filter((d) => d.id !== dept.id)
        doc.crew = doc.crew.filter((c) => c.departmentId !== dept.id)
        doc.days = doc.days.map((day) => {
          let next: ShootDay = {
            ...day,
            crewCalls: Object.fromEntries(
              Object.entries(day.crewCalls).filter(([k]) => !goneCrewIds.has(k)),
            ),
            departmentNotes: day.departmentNotes.filter((n) => n.departmentId !== dept.id),
          }
          for (const gid of goneCrewIds) next = stripPassengerFromDay(next, gid)
          return next
        })
        changes.push({ category: '工作人員', summary: `移除部門「${dept.name}」及其人員` })
        break
      }

      case 'upsert_crew': {
        const existing = findCrew(doc.crew, op.id, op.matchName, idMap)
        let dept = findDepartment(doc.departments, op.departmentId, op.departmentName, idMap)
        if (!dept && op.departmentName?.trim()) {
          dept = { id: uid(), name: op.departmentName.trim() }
          doc.departments.push(dept)
        }

        if (existing) {
          if (dept) existing.departmentId = dept.id
          if (op.position !== undefined) existing.position = op.position
          if (op.name !== undefined) existing.name = op.name
          if (op.phone !== undefined) existing.phone = op.phone
          if (op.email !== undefined) existing.email = op.email
          if (op.notes !== undefined) existing.notes = op.notes
          changes.push({
            category: '工作人員',
            summary: `更新人員：${existing.position} ${existing.name}`.trim(),
          })
        } else {
          const targetDept = dept ?? doc.departments[0] ?? (() => {
            const d: Department = { id: uid(), name: '製片組' }
            doc.departments.push(d)
            return d
          })()
          const item: CrewMember = {
            id: allocId(op.id, knownIds, idMap),
            departmentId: targetDept.id,
            position: op.position ?? '',
            name: op.name ?? '',
            phone: op.phone,
            email: op.email,
            notes: op.notes,
          }
          doc.crew.push(item)
          changes.push({
            category: '工作人員',
            summary: `新增「${targetDept.name}」人員：${item.position} ${item.name}`.trim(),
          })
        }
        break
      }

      case 'remove_crew': {
        const target = findCrew(doc.crew, op.id, op.matchName, idMap)
        if (!target) {
          warnings.push(`找不到要刪除的工作人員：${op.matchName || op.id || ''}`)
          break
        }
        doc.crew = doc.crew.filter((c) => c.id !== target.id)
        doc.days = doc.days.map((day) =>
          stripPassengerFromDay({ ...day, crewCalls: omitKey(day.crewCalls, target.id) }, target.id),
        )
        changes.push({
          category: '工作人員',
          summary: `移除工作人員：${target.position} ${target.name}`.trim(),
        })
        break
      }

      case 'set_crew_call': {
        const targetCrew = findCrew(doc.crew, op.crewId, op.crewName, idMap)
        if (!targetCrew) {
          warnings.push(`找不到工作人員以設定通告：${op.crewName || op.crewId || ''}`)
          break
        }
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)
        updateTargetDay(op.dayId, (day) => ({
          ...day,
          crewCalls: {
            ...day.crewCalls,
            [targetCrew.id]: {
              ...defaultCrewCall(),
              ...day.crewCalls[targetCrew.id],
              ...(op.working !== undefined ? { working: op.working } : {}),
              ...(op.callTime !== undefined ? { callTime: op.callTime } : {}),
            },
          },
        }))
        changes.push({
          category: '人員通告',
          summary: `[${dayLabel(doc.days, targetDay)}] 工作人員「${targetCrew.name || targetCrew.position}」：${op.working === false ? '不出勤' : `出勤${op.callTime ? `（${op.callTime}）` : ''}`}`,
        })
        break
      }

      case 'upsert_vehicle': {
        const existing = findVehicle(doc.vehicles, op.id, op.matchNumber, idMap)
        if (existing) {
          if (op.number !== undefined) existing.number = op.number
          if (op.type !== undefined) existing.type = op.type
          if (op.typeLabel !== undefined) existing.typeLabel = op.typeLabel
          if (op.driverName !== undefined) existing.driverName = op.driverName
          if (op.driverPhone !== undefined) existing.driverPhone = op.driverPhone
          if (op.plateNumber !== undefined) existing.plateNumber = op.plateNumber
          if (op.seats !== undefined) existing.seats = op.seats ?? undefined
          if (op.notes !== undefined) existing.notes = op.notes
          changes.push({
            category: '車輛編制',
            summary: `更新 ${existing.number} 號車（${VEHICLE_TYPE_LABELS[existing.type]}${existing.driverName ? `・司機 ${existing.driverName}` : ''}）`,
          })
        } else {
          const item: Vehicle = {
            id: allocId(op.id, knownIds, idMap),
            number: op.number ?? String(doc.vehicles.length + 1),
            type: op.type ?? 'talent',
            typeLabel: op.typeLabel,
            driverName: op.driverName ?? '',
            driverPhone: op.driverPhone,
            plateNumber: op.plateNumber,
            seats: op.seats ?? undefined,
            notes: op.notes,
          }
          doc.vehicles.push(item)
          changes.push({
            category: '車輛編制',
            summary: `新增 ${item.number} 號車（${VEHICLE_TYPE_LABELS[item.type]}${item.driverName ? `・司機 ${item.driverName}` : ''}）`,
          })
        }
        break
      }

      case 'remove_vehicle': {
        const target = findVehicle(doc.vehicles, op.id, op.matchNumber, idMap)
        if (!target) {
          warnings.push(`找不到要刪除的車輛：${op.matchNumber || op.id || ''}`)
          break
        }
        doc.vehicles = doc.vehicles.filter((v) => v.id !== target.id)
        doc.days = doc.days.map((day) => ({
          ...day,
          vehicleSchedules: omitKey(day.vehicleSchedules, target.id),
        }))
        changes.push({ category: '車輛編制', summary: `移除 ${target.number} 號車` })
        break
      }

      case 'set_vehicle_schedule': {
        const veh = findVehicle(doc.vehicles, op.vehicleId, op.vehicleNumber, idMap)
        if (!veh) {
          warnings.push(`找不到車輛以設定當日車表：${op.vehicleNumber || op.vehicleId || ''}`)
          break
        }
        const targetDay = resolveDay(doc.days, op.dayId, activeDayId, idMap)

        let nextPassengerIds: string[] | undefined
        if (op.passengerIds !== undefined || op.passengerNames !== undefined) {
          const list: string[] = []
          for (const pid of op.passengerIds ?? []) {
            const resolved = findPersonId(doc, pid, pid, idMap)
            if (resolved && !list.includes(resolved)) list.push(resolved)
          }
          for (const pname of op.passengerNames ?? []) {
            const resolved = findPersonId(doc, undefined, pname, idMap)
            if (resolved && !list.includes(resolved)) list.push(resolved)
          }
          nextPassengerIds = list
        }

        updateTargetDay(op.dayId, (day) => {
          const prev = day.vehicleSchedules[veh.id] ?? defaultVehicleSchedule()
          const mergedIds = nextPassengerIds ?? prev.passengerIds
          const nextDetails: Record<string, PassengerDetail> = { ...prev.passengerDetails }
          if (op.passengerDetails) {
            for (const d of op.passengerDetails) {
              const pid = findPersonId(doc, d.personId, d.personName, idMap)
              if (!pid) continue
              if (!mergedIds.includes(pid)) mergedIds.push(pid)
              nextDetails[pid] = {
                ...defaultPassengerDetail(),
                ...nextDetails[pid],
                ...(d.boardTime !== undefined ? { boardTime: d.boardTime } : {}),
                ...(d.boardPlace !== undefined ? { boardPlace: d.boardPlace } : {}),
                ...(d.alightPlace !== undefined ? { alightPlace: d.alightPlace } : {}),
                ...(d.note !== undefined ? { note: d.note } : {}),
              }
            }
          }
          return {
            ...day,
            vehicleSchedules: {
              ...day.vehicleSchedules,
              [veh.id]: {
                ...prev,
                running: op.running !== undefined ? op.running : true,
                ...(op.purpose !== undefined ? { purpose: op.purpose } : {}),
                ...(op.departureTime !== undefined ? { departureTime: op.departureTime } : {}),
                ...(op.pickupLocation !== undefined ? { pickupLocation: op.pickupLocation } : {}),
                ...(op.transferTime !== undefined ? { transferTime: op.transferTime } : {}),
                ...(op.arrivalTime !== undefined ? { arrivalTime: op.arrivalTime } : {}),
                ...(op.returnTime !== undefined ? { returnTime: op.returnTime } : {}),
                ...(op.destination !== undefined ? { destination: op.destination } : {}),
                passengerIds: [...new Set(mergedIds)],
                passengerDetails: nextDetails,
                ...(op.passengersNote !== undefined ? { passengersNote: op.passengersNote } : {}),
                ...(op.landmarks !== undefined ? { landmarks: op.landmarks } : {}),
                ...(op.parking !== undefined ? { parking: op.parking } : {}),
                ...(op.unloadingZone !== undefined ? { unloadingZone: op.unloadingZone } : {}),
                ...(op.notes !== undefined ? { notes: op.notes } : {}),
              },
            },
          }
        })

        const schedSummary = [
          op.running === false ? '本日不出車' : '出車',
          op.purpose ? VEHICLE_PURPOSE_LABELS[op.purpose] : '',
          op.departureTime ? `${op.departureTime} 出發` : '',
          op.destination ? `前往${op.destination}` : '',
        ]
          .filter(Boolean)
          .join('・')
        changes.push({
          category: '車表安排',
          summary: `[${dayLabel(doc.days, targetDay)}] ${veh.number} 號車：${schedSummary}`,
        })
        break
      }
    }
  }

  // 最後透過 schedSchema 驗證並正規化（保留原本的圖片 assets）
  const parsed = schedSchema.safeParse({ ...doc, assets: {} })
  if (parsed.success) {
    doc = { ...(parsed.data as SchedDocument), assets }
  }

  if (!doc.days.some((d) => d.id === activeDayId)) {
    activeDayId = doc.days[0].id
  }

  return {
    doc,
    currentDayId: activeDayId,
    targetView,
    changes,
    warnings,
  }
}
