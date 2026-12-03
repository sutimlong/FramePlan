import type { SchedDocument } from '@shared/schema'
import { cameraMovementText } from '@/components/rundown/cameraMovementOptions'
import { richToPlain } from './utils'

/**
 * 將目前通告表（SchedDocument）序列化為精簡且語意清楚的 JSON 字串供 Gemini 理解。
 * - 移除所有 base64 圖片資料（doc.assets），避免佔用大量 token。
 * - 將所有 Slate RichText 富文字欄位轉為純文字字串，方便模型直接閱讀與修改。
 */
export function serializeDocumentForGemini(
  doc: SchedDocument,
  currentDayId: string,
  currentView: string,
): string {
  const currentDayIndex = Math.max(
    0,
    doc.days.findIndex((d) => d.id === currentDayId),
  )
  const currentDay = doc.days[currentDayIndex] ?? doc.days[0]

  const payload = {
    activeContext: {
      currentDayId: currentDay?.id ?? currentDayId,
      currentDayNumber: currentDayIndex + 1,
      currentDayDate: currentDay?.date ?? '',
      currentView,
    },
    project: doc.project,
    safetyBanner: doc.safetyBanner,
    departments: doc.departments,
    cast: doc.cast.map(({ photoAssetId: _photo, ...c }) => c),
    crew: doc.crew.map(({ photoAssetId: _photo, ...m }) => m),
    vehicles: doc.vehicles,
    usefulContacts: doc.usefulContacts,
    days: doc.days.map((day, idx) => ({
      id: day.id,
      dayNumber: idx + 1,
      date: day.date,
      crewCall: day.crewCall,
      generalCallNote: day.generalCallNote ?? '',
      setMedic: day.setMedic,
      scheduleVersion: day.scheduleVersion,
      quoteOfTheDay: day.quoteOfTheDay,
      locations: {
        productionOffice: day.locations.productionOffice,
        nearestHospital: day.locations.nearestHospital,
        parking: day.locations.parking,
        basecamp: day.locations.basecamp,
        mainShootLocation: day.locations.mainShootLocation,
        freeNotesText: richToPlain(day.locations.freeNotes),
      },
      weather: day.weather,
      rundown: day.rundown.map((item) =>
        item.kind === 'scene'
          ? {
              id: item.id,
              kind: 'scene' as const,
              time: item.time,
              endTime: item.endTime,
              sceneNumber: item.sceneNumber,
              shotNumber: item.shotNumber,
              cameraMovement: cameraMovementText(item.cameraMovement, item.customCameraMovement),
              intExt: item.intExt,
              dayNight: item.dayNight,
              setName: item.setName,
              descriptionText: richToPlain(item.description),
              castIds: item.castIds,
              extrasNote: item.extrasNote,
              location: item.location,
              remark: item.remark,
              deptNotes: item.deptNotes,
              storyboardCount: item.storyboardAssetIds.length,
            }
          : {
              id: item.id,
              kind: 'break' as const,
              time: item.time,
              label: item.label,
              durationMin: item.durationMin,
            },
      ),
      extras: day.extras,
      castCalls: day.castCalls,
      crewCalls: day.crewCalls,
      vehicleSchedules: day.vehicleSchedules,
      departmentNotes: day.departmentNotes.map((n) => ({
        id: n.id,
        departmentId: n.departmentId,
        text: richToPlain(n.content),
      })),
      additionalCrewNotesText: richToPlain(day.additionalCrewNotes),
    })),
  }

  return JSON.stringify(payload, null, 2)
}

