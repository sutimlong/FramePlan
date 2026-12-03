import { describe, expect, it } from 'vitest'
import { CAMERA_MOVEMENT_CUSTOM } from '@/components/rundown/cameraMovementOptions'
import { createEmptyDocument } from '@/lib/defaults'
import { serializeDocumentForGemini } from '@/lib/geminiContext'
import { applyGeminiOperations } from '@/lib/geminiMutations'
import { richToPlain } from '@/lib/utils'

describe('applyGeminiOperations 自然語言變更引擎與預覽乾跑', () => {
  it('乾跑預覽不會改動原始 SchedDocument，且保留既有圖片 assets', () => {
    const original = createEmptyDocument()
    original.assets = {
      img1: { id: 'img1', mime: 'image/png', dataBase64: 'iVBORw0KGgoAAAANSUhEUg==' },
    }
    const day0 = original.days[0].id

    const outcome = applyGeminiOperations(original, day0, [
      { op: 'update_project', projectName: '夏日午後', companyName: '光影映畫', scriptVersion: 'v3' },
      { op: 'upsert_key_person', title: '導演', name: '王大明', phone: '0912-000-111' },
      { op: 'set_safety_banner', items: ['禁止吸菸', '請配戴工作證'] },
    ])

    // 原始物件完全不受影響（符合「先預覽、按確認套用才寫入」）
    expect(original.project.projectName).toBe('未命名專案')
    expect(original.project.keyPeople).toHaveLength(0)

    // 新文件正確更新且保留 assets
    expect(outcome.doc.project.projectName).toBe('夏日午後')
    expect(outcome.doc.project.companyName).toBe('光影映畫')
    expect(outcome.doc.project.scriptVersion).toBe('v3')
    expect(outcome.doc.project.keyPeople).toHaveLength(1)
    expect(outcome.doc.project.keyPeople[0]).toMatchObject({
      title: '導演',
      name: '王大明',
      phone: '0912-000-111',
    })
    expect(outcome.doc.safetyBanner).toEqual(['禁止吸菸', '請配戴工作證'])
    expect(outcome.doc.assets.img1.dataBase64).toBe('iVBORw0KGgoAAAANSUhEUg==')
    expect(outcome.changes.length).toBeGreaterThanOrEqual(3)
  })

  it('支援同一批次以暫時 ID 新增演員、場次、車輛並交叉參照（自動標記演員出勤）', () => {
    const doc = createEmptyDocument()
    const dayId = doc.days[0].id

    const outcome = applyGeminiOperations(doc, dayId, [
      {
        op: 'upsert_cast',
        id: 'cast_azhe',
        characterName: '阿哲',
        actorName: '林小明',
        phone: '0911-222-333',
      },
      {
        op: 'upsert_cast',
        id: 'cast_xiaoyu',
        characterName: '小雨',
        actorName: '張美玲',
      },
      {
        op: 'set_cast_call',
        castId: 'cast_azhe',
        status: 'SW',
        callTime: '06:30',
        muWard: '06:45',
        onSet: '07:30',
      },
      {
        op: 'upsert_scene',
        id: 'scene_1',
        time: '08:00',
        endTime: '10:00',
        sceneNumber: '1A',
        shotNumber: '1-3',
        intExt: 'INT',
        dayNight: 'D',
        setName: '阿哲房間',
        location: '民生社區公寓',
        cameraMovement: '推軌 (Dolly)',
        descriptionText: '阿哲醒來接起電話\n看向窗外',
        castIds: ['cast_azhe'],
        castNames: ['小雨'],
        deptNotes: { props: '復古鬧鐘、手機', wardrobe: '睡衣' },
        remark: '收音注意冷氣噪音',
      },
      {
        op: 'upsert_break',
        time: '12:00',
        label: '午餐放飯',
        durationMin: 60,
      },
      {
        op: 'upsert_vehicle',
        id: 'veh_1',
        number: '1',
        type: 'talent',
        driverName: '趙大哥',
        seats: 6,
      },
      {
        op: 'set_vehicle_schedule',
        vehicleId: 'veh_1',
        running: true,
        purpose: 'talent-in',
        departureTime: '06:00',
        pickupLocation: '台北車站東三門',
        destination: '民生社區公寓',
        passengerIds: ['cast_azhe'],
        passengerNames: ['張美玲'],
        passengerDetails: [
          {
            personId: 'cast_azhe',
            boardTime: '06:00',
            boardPlace: '台北車站東三門',
            alightPlace: '民生社區公寓',
          },
        ],
      },
    ])

    expect(outcome.warnings).toEqual([])
    expect(outcome.doc.cast).toHaveLength(2)
    const [azhe, xiaoyu] = outcome.doc.cast
    expect(azhe.number).toBe(1)
    expect(xiaoyu.number).toBe(2)

    const updatedDay = outcome.doc.days[0]
    expect(updatedDay.rundown).toHaveLength(2)
    const firstItem = updatedDay.rundown[0]
    expect(firstItem.kind).toBe('scene')
    if (firstItem.kind === 'scene') {
      expect(firstItem.sceneNumber).toBe('1A')
      expect(firstItem.cameraMovement).toBe('推軌 (Dolly)')
      expect(firstItem.customCameraMovement).toBe('')
      expect(richToPlain(firstItem.description)).toBe('阿哲醒來接起電話\n看向窗外')
      expect(firstItem.castIds).toEqual([azhe.id, xiaoyu.id])
      expect(firstItem.deptNotes).toEqual({ props: '復古鬧鐘、手機', wardrobe: '睡衣' })
      expect(firstItem.remark).toBe('收音注意冷氣噪音')
      expect(firstItem.remarkOn).toBe(true)
    }

    // 小雨因被排進場次，自動標記本日出勤；阿哲保有明確設定的通告時間
    expect(updatedDay.castCalls[azhe.id]).toMatchObject({
      working: true,
      status: 'SW',
      callTime: '06:30',
      muWard: '06:45',
      onSet: '07:30',
    })
    expect(updatedDay.castCalls[xiaoyu.id]?.working).toBe(true)

    // 車表驗證
    expect(outcome.doc.vehicles).toHaveLength(1)
    const veh = outcome.doc.vehicles[0]
    const vSched = updatedDay.vehicleSchedules[veh.id]
    expect(vSched.running).toBe(true)
    expect(vSched.passengerIds).toEqual([azhe.id, xiaoyu.id])
    expect(vSched.passengerDetails[azhe.id].boardTime).toBe('06:00')
  })

  it('自訂鏡頭運動文字會自動轉為 CAMERA_MOVEMENT_CUSTOM，以相容下拉選單與列印', () => {
    const doc = createEmptyDocument()
    const outcome = applyGeminiOperations(doc, doc.days[0].id, [
      {
        op: 'upsert_scene',
        sceneNumber: '5',
        cameraMovement: '空拍機低空穿越長鏡頭',
      },
    ])
    const scene = outcome.doc.days[0].rundown[0]
    expect(scene.kind).toBe('scene')
    if (scene.kind === 'scene') {
      expect(scene.cameraMovement).toBe(CAMERA_MOVEMENT_CUSTOM)
      expect(scene.customCameraMovement).toBe('空拍機低空穿越長鏡頭')
    }
  })

  it('支援新增拍攝日、跨日編輯地點／天氣／工作人員／部門備註，且禁止刪除唯一拍攝日', () => {
    const doc = createEmptyDocument()
    doc.days[0].date = '2026-11-10'

    const outcome = applyGeminiOperations(doc, doc.days[0].id, [
      // 嘗試在只有 1 天時刪除 → 應發出警告並保留
      { op: 'remove_day', dayId: doc.days[0].id },
      // 新增第 2 天並更新天氣、地點與新增新部門人員
      { op: 'add_day', id: 'day_two', date: '2026-11-11', switchTo: true },
      {
        op: 'update_location',
        dayId: 'day_two',
        slot: 'mainShootLocation',
        label: '陽明山冷水坑',
        address: '台北市士林區菁山路101巷',
      },
      {
        op: 'update_weather',
        dayId: 'day_two',
        condition: 'fog',
        low: 14,
        high: 19,
        sunrise: '06:08',
        sunset: '17:09',
      },
      {
        op: 'upsert_crew',
        id: 'crew_vfx',
        departmentName: '視效組',
        position: '視效指導',
        name: '周杰',
        phone: '0988-777-666',
      },
      {
        op: 'set_crew_call',
        dayId: 'day_two',
        crewId: 'crew_vfx',
        working: true,
        callTime: '08:30',
      },
      {
        op: 'set_department_note',
        dayId: 'day_two',
        departmentName: '視效組',
        text: '準備綠幕追蹤標記點',
      },
    ])

    expect(outcome.warnings).toHaveLength(1)
    expect(outcome.doc.days).toHaveLength(2)
    const day2 = outcome.doc.days[1]
    expect(outcome.currentDayId).toBe(day2.id)
    expect(day2.locations.mainShootLocation).toMatchObject({
      label: '陽明山冷水坑',
      address: '台北市士林區菁山路101巷',
    })
    expect(day2.weather).toMatchObject({
      condition: 'fog',
      low: 14,
      high: 19,
      sunrise: '06:08',
      sunset: '17:09',
    })
    const vfxDept = outcome.doc.departments.find((d) => d.name === '視效組')
    expect(vfxDept).toBeDefined()
    const vfxCrew = outcome.doc.crew.find((c) => c.name === '周杰')
    expect(vfxCrew?.departmentId).toBe(vfxDept?.id)
    expect(day2.crewCalls[vfxCrew!.id]).toEqual({ working: true, callTime: '08:30' })
    expect(day2.departmentNotes).toHaveLength(1)
    expect(richToPlain(day2.departmentNotes[0].content)).toBe('準備綠幕追蹤標記點')
  })

  it('serializeDocumentForGemini 會排除 base64 圖片資料並將富文字轉成純文字', () => {
    const doc = createEmptyDocument()
    doc.assets = {
      bigImg: { id: 'bigImg', mime: 'image/jpeg', dataBase64: 'VERY_LONG_BASE64_DATA' },
    }
    const json = serializeDocumentForGemini(doc, doc.days[0].id, 'rundown')
    expect(json).not.toContain('VERY_LONG_BASE64_DATA')
    const parsed = JSON.parse(json) as { activeContext: { currentView: string } }
    expect(parsed.activeContext.currentView).toBe('rundown')
  })
})

