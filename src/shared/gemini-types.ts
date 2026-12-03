import type {
  DayNight,
  IntExt,
  SceneDeptNoteKey,
  TalentStatus,
  VehiclePurpose,
  VehicleType,
  WeatherCondition,
} from './schema'

/** 可選用的 DeepSeek 模型清單 */
export const GEMINI_MODELS = [
  { id: 'deepseek-chat', label: 'DeepSeek V3 (deepseek-chat・預設快速)' },
  { id: 'deepseek-reasoner', label: 'DeepSeek R1 (deepseek-reasoner・深度推理)' },
] as const

export type GeminiModelId = (typeof GEMINI_MODELS)[number]['id'] | string

/** 渲染端可安全讀取的 AI 設定狀態（不含任何 API Key 明文） */
export interface GeminiAuthState {
  /** 是否已有可用的 DeepSeek API Key（內建預設金鑰即為 true） */
  ready: boolean
  /** 金鑰來源：內建預設金鑰或使用者自訂金鑰 */
  keySource: 'builtin' | 'custom' | 'none'
  /** 部分遮罩後的 API Key 供介面確認 */
  apiKeyHint?: string
  model: GeminiModelId
}

export type GeminiActionResult =
  | { ok: true; state: GeminiAuthState }
  | { ok: false; canceled?: boolean; error: string; state?: GeminiAuthState }

/** 傳給主程序的歷史對話訊息（精簡文字） */
export interface GeminiHistoryTurn {
  role: 'user' | 'model'
  text: string
}

export interface GeminiChatRequest {
  userMessage: string
  history: GeminiHistoryTurn[]
  /** 序列化後的目前通告表內容（不含 base64 圖片資產） */
  documentContextJson: string
  /** 若有尚未確認套用的上一輪變更說明，一併告知模型避免誤判 */
  pendingProposalNote?: string
}

/** 地點區塊的五個固定欄位名稱 */
export type LocationSlotKey =
  | 'productionOffice'
  | 'nearestHospital'
  | 'parking'
  | 'basecamp'
  | 'mainShootLocation'

export interface PassengerDetailPatch {
  personId?: string
  personName?: string
  boardTime?: string
  boardPlace?: string
  alightPlace?: string
  note?: string
}

/**
 * Gemini 可回傳的結構化資料變更指令（涵蓋 SchedDocument 所有欄位）。
 * 所有新增／修改皆先於渲染端模擬預覽，待使用者按下「確認套用」才寫入 Store。
 */
export type GeminiOperation =
  | {
      op: 'update_project'
      projectName?: string
      companyName?: string
      scriptVersion?: string
    }
  | {
      op: 'upsert_key_person'
      id?: string
      matchName?: string
      title?: string
      name?: string
      phone?: string
    }
  | {
      op: 'remove_key_person'
      id?: string
      matchName?: string
    }
  | {
      op: 'set_safety_banner'
      items: string[]
    }
  | {
      op: 'upsert_contact'
      id?: string
      matchName?: string
      label?: string
      name?: string
      phone?: string
      email?: string
    }
  | {
      op: 'remove_contact'
      id?: string
      matchName?: string
    }
  | {
      op: 'add_day'
      id?: string
      date?: string
      mode?: 'blank' | 'copy'
      copyFromDayId?: string
      switchTo?: boolean
    }
  | {
      op: 'update_day'
      dayId?: string
      date?: string
      crewCall?: string
      generalCallNote?: string
      setMedic?: string
      scheduleVersion?: string
      quoteOfTheDay?: string
      additionalCrewNotesText?: string
    }
  | {
      op: 'remove_day'
      dayId: string
    }
  | {
      op: 'sort_days'
    }
  | {
      op: 'switch_day'
      dayId: string
    }
  | {
      op: 'switch_view'
      view: 'project' | 'day' | 'rundown' | 'cast' | 'crew' | 'transport' | 'notes' | 'preview'
    }
  | {
      op: 'update_location'
      dayId?: string
      slot: LocationSlotKey
      label?: string
      address?: string
      notes?: string
      lat?: number | null
      lng?: number | null
    }
  | {
      op: 'set_location_free_notes'
      dayId?: string
      text: string
    }
  | {
      op: 'update_weather'
      dayId?: string
      tempUnit?: 'C' | 'F'
      low?: number | null
      high?: number | null
      condition?: WeatherCondition
      summary?: string
      sunrise?: string
      sunset?: string
    }
  | {
      op: 'set_department_note'
      dayId?: string
      departmentId?: string
      departmentName?: string
      text: string
    }
  | {
      op: 'upsert_scene'
      dayId?: string
      id?: string
      matchSceneNumber?: string
      insertIndex?: number
      time?: string
      endTime?: string
      sceneNumber?: string
      shotNumber?: string
      cameraMovement?: string
      intExt?: IntExt
      dayNight?: DayNight
      setName?: string
      descriptionText?: string
      castIds?: string[]
      castNames?: string[]
      extrasNote?: string
      location?: string
      remark?: string
      deptNotes?: Partial<Record<SceneDeptNoteKey, string | null>>
    }
  | {
      op: 'upsert_break'
      dayId?: string
      id?: string
      matchLabel?: string
      insertIndex?: number
      time?: string
      label?: string
      durationMin?: number | null
    }
  | {
      op: 'remove_rundown_item'
      dayId?: string
      id?: string
      matchSceneNumber?: string
      matchBreakLabel?: string
    }
  | {
      op: 'move_rundown_item'
      dayId?: string
      id?: string
      matchSceneNumber?: string
      toIndex: number
    }
  | {
      op: 'upsert_cast'
      id?: string
      matchName?: string
      number?: number
      characterName?: string
      actorName?: string
      phone?: string
      email?: string
    }
  | {
      op: 'remove_cast'
      id?: string
      matchName?: string
    }
  | {
      op: 'set_cast_call'
      dayId?: string
      castId?: string
      castName?: string
      working?: boolean
      status?: TalentStatus
      transpo?: string
      callTime?: string
      blkRhs?: string
      muWard?: string
      onSet?: string
      remarks?: string
    }
  | {
      op: 'upsert_extra'
      dayId?: string
      id?: string
      matchDescription?: string
      description?: string
      count?: number
      callTime?: string
      notes?: string
    }
  | {
      op: 'remove_extra'
      dayId?: string
      id?: string
      matchDescription?: string
    }
  | {
      op: 'upsert_department'
      id?: string
      matchName?: string
      name: string
    }
  | {
      op: 'remove_department'
      id?: string
      matchName?: string
    }
  | {
      op: 'upsert_crew'
      id?: string
      matchName?: string
      departmentId?: string
      departmentName?: string
      position?: string
      name?: string
      phone?: string
      email?: string
      notes?: string
    }
  | {
      op: 'remove_crew'
      id?: string
      matchName?: string
    }
  | {
      op: 'set_crew_call'
      dayId?: string
      crewId?: string
      crewName?: string
      working?: boolean
      callTime?: string
    }
  | {
      op: 'upsert_vehicle'
      id?: string
      matchNumber?: string
      number?: string
      type?: VehicleType
      typeLabel?: string
      driverName?: string
      driverPhone?: string
      plateNumber?: string
      seats?: number | null
      notes?: string
    }
  | {
      op: 'remove_vehicle'
      id?: string
      matchNumber?: string
    }
  | {
      op: 'set_vehicle_schedule'
      dayId?: string
      vehicleId?: string
      vehicleNumber?: string
      running?: boolean
      purpose?: VehiclePurpose
      departureTime?: string
      pickupLocation?: string
      transferTime?: string
      arrivalTime?: string
      returnTime?: string
      destination?: string
      passengerIds?: string[]
      passengerNames?: string[]
      passengerDetails?: PassengerDetailPatch[]
      passengersNote?: string
      landmarks?: string
      parking?: string
      unloadingZone?: string
      notes?: string
    }

export type GeminiChatResult =
  | {
      ok: true
      reply: string
      operations: GeminiOperation[]
    }
  | {
      ok: false
      error: string
      authExpired?: boolean
    }

