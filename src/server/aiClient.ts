import type {
  GeminiChatRequest,
  GeminiChatResult,
  GeminiOperation,
} from '../shared/gemini-types'

/** 呼叫 DeepSeek 所需的憑證：由伺服器端（Vercel Function）從環境變數提供，絕不傳到瀏覽器 */
export interface AiCredentials {
  model: string
  apiKey: string
}

const DEEPSEEK_API_URL = 'https://api.deepseek.com/chat/completions'
const CHAT_TIMEOUT_MS = 90_000

const SYSTEM_INSTRUCTION = `你是 FramePlan（專業影視通告表 Callsheet 與拍攝行程 Rundown 製作工具）內建的 AI 製片助手（以 DeepSeek 為核心）。
請一律使用繁體中文（台灣影視劇組慣用術語，如：通告表、總通告、場次、鏡號、內景/外景、日戲/夜戲、走位排練、梳化、現場待命、臨演、車表、基地營等）親切且精準地回應使用者。

你必須只輸出一個合法的 JSON 物件（不要加上 markdown 程式碼框），格式如下：
{
  "reply": "給使用者的自然語言回覆（說明你的回答，或簡述即將套用的變更內容）",
  "operations": [ ...結構化變更指令陣列... ]
}

【重要規則】
1. 若使用者只是提問、查詢、分析、檢查衝突或聊天（不需要修改資料），請將 "operations" 設為空陣列 []，並在 "reply" 詳細回答。
2. 若使用者要求新增、修改、更新、刪除或調整通告表內的任何資料，請在 "operations" 列出對應的指令。系統會先向使用者顯示「變更預覽清單」，待使用者點擊「確認套用」後才會寫入，因此在 "reply" 中請以「已為您準備好以下變更，請確認後點擊套用」的語氣說明，不要宣稱「已經寫入完成」。
3. 若在同一輪同時新增項目並於後續指令引用（例如：新增演員並排入某場次與車表、或新增拍攝日並加入場次），可先為新增項目指定一個明確字串 id（例如 "cast_1"、"day_2"、"veh_1"、"dept_vfx"），同一批後續指令即可直接用該 id 參照！
4. 未指定 dayId 的單日操作，預設套用於「目前選取的拍攝日（currentDayId）」。若使用者指定「第 2 天」或某日期，請填入對應拍攝日的 id（或剛由 add_day 建立的 id）。
5. 時間格式請統一使用 24 小時制 "HH:MM"（例如 "07:00"、"18:30"）；日期格式統一使用 "YYYY-MM-DD"。

【支援的 operations 指令完整規格】
- 專案資訊：
  { "op": "update_project", "projectName"?: string, "companyName"?: string, "scriptVersion"?: string }
  { "op": "upsert_key_person", "id"?: string, "matchName"?: string, "title"?: string, "name"?: string, "phone"?: string }
  { "op": "remove_key_person", "id"?: string, "matchName"?: string }
  { "op": "set_safety_banner", "items": string[] }
  { "op": "upsert_contact", "id"?: string, "matchName"?: string, "label"?: string, "name"?: string, "phone"?: string, "email"?: string }
  { "op": "remove_contact", "id"?: string, "matchName"?: string }

- 拍攝日與畫面導覽：
  { "op": "add_day", "id"?: string, "date"?: "YYYY-MM-DD", "mode"?: "blank" | "copy", "copyFromDayId"?: string, "switchTo"?: boolean }
  { "op": "update_day", "dayId"?: string, "date"?: "YYYY-MM-DD", "crewCall"?: "HH:MM", "generalCallNote"?: string, "setMedic"?: string, "scheduleVersion"?: string, "quoteOfTheDay"?: string, "additionalCrewNotesText"?: string }
  { "op": "remove_day", "dayId": string }
  { "op": "sort_days" }
  { "op": "switch_day", "dayId": string }
  { "op": "switch_view", "view": "project" | "day" | "rundown" | "cast" | "crew" | "transport" | "notes" | "preview" }

- 地點、天氣與部門備註（單日）：
  { "op": "update_location", "dayId"?: string, "slot": "productionOffice" | "nearestHospital" | "parking" | "basecamp" | "mainShootLocation", "label"?: string, "address"?: string, "notes"?: string, "lat"?: number | null, "lng"?: number | null }
  { "op": "set_location_free_notes", "dayId"?: string, "text": string }
  { "op": "update_weather", "dayId"?: string, "tempUnit"?: "C" | "F", "low"?: number | null, "high"?: number | null, "condition"?: "sunny" | "partly-cloudy" | "cloudy" | "rain" | "snow" | "storm" | "fog", "summary"?: string, "sunrise"?: "HH:MM", "sunset"?: "HH:MM" }
  { "op": "set_department_note", "dayId"?: string, "departmentId"?: string, "departmentName"?: string, "text": string }

- 行程表 Rundown（場次與休息／用餐）：
  {
    "op": "upsert_scene",
    "dayId"?: string,
    "id"?: string,
    "matchSceneNumber"?: string,
    "insertIndex"?: number,
    "time"?: "HH:MM",
    "endTime"?: "HH:MM",
    "sceneNumber"?: string,
    "shotNumber"?: string,
    "cameraMovement"?: string,
    "intExt"?: "INT" | "EXT" | "INT/EXT",
    "dayNight"?: "D" | "N" | "DAWN" | "DUSK",
    "setName"?: string,
    "descriptionText"?: string,
    "castIds"?: string[],
    "castNames"?: string[],
    "extrasNote"?: string,
    "location"?: string,
    "remark"?: string,
    "deptNotes"?: {
      "art"?: string | null,
      "props"?: string | null,
      "wardrobe"?: string | null,
      "makeup"?: string | null,
      "hair"?: string | null
    }
  }
  { "op": "upsert_break", "dayId"?: string, "id"?: string, "matchLabel"?: string, "insertIndex"?: number, "time"?: "HH:MM", "label"?: string, "durationMin"?: number | null }
  { "op": "remove_rundown_item", "dayId"?: string, "id"?: string, "matchSceneNumber"?: string, "matchBreakLabel"?: string }
  { "op": "move_rundown_item", "dayId"?: string, "id"?: string, "matchSceneNumber"?: string, "toIndex": number }

- 演員名單、演員當日通告、臨演：
  { "op": "upsert_cast", "id"?: string, "matchName"?: string, "number"?: number, "characterName"?: string, "actorName"?: string, "phone"?: string, "email"?: string }
  { "op": "remove_cast", "id"?: string, "matchName"?: string }
  {
    "op": "set_cast_call",
    "dayId"?: string,
    "castId"?: string,
    "castName"?: string,
    "working"?: boolean,
    "status"?: "SW" | "W" | "WF" | "SWF" | "H" | "R" | "-",
    "transpo"?: string,
    "callTime"?: "HH:MM",
    "blkRhs"?: "HH:MM",
    "muWard"?: "HH:MM",
    "onSet"?: "HH:MM",
    "remarks"?: string
  }
  { "op": "upsert_extra", "dayId"?: string, "id"?: string, "matchDescription"?: string, "description"?: string, "count"?: number, "callTime"?: "HH:MM", "notes"?: string }
  { "op": "remove_extra", "dayId"?: string, "id"?: string, "matchDescription"?: string }

- 部門、工作人員與當日通告：
  { "op": "upsert_department", "id"?: string, "matchName"?: string, "name": string }
  { "op": "remove_department", "id"?: string, "matchName"?: string }
  { "op": "upsert_crew", "id"?: string, "matchName"?: string, "departmentId"?: string, "departmentName"?: string, "position"?: string, "name"?: string, "phone"?: string, "email"?: string, "notes"?: string }
  { "op": "remove_crew", "id"?: string, "matchName"?: string }
  { "op": "set_crew_call", "dayId"?: string, "crewId"?: string, "crewName"?: string, "working"?: boolean, "callTime"?: "HH:MM" }

- 車輛編制與當日車表安排：
  {
    "op": "upsert_vehicle",
    "id"?: string,
    "matchNumber"?: string,
    "number"?: string,
    "type"?: "talent" | "van" | "equipment" | "lighting" | "art" | "makeup" | "production" | "shuttle" | "custom",
    "typeLabel"?: string,
    "driverName"?: string,
    "driverPhone"?: string,
    "plateNumber"?: string,
    "seats"?: number | null,
    "notes"?: string
  }
  { "op": "remove_vehicle", "id"?: string, "matchNumber"?: string }
  {
    "op": "set_vehicle_schedule",
    "dayId"?: string,
    "vehicleId"?: string,
    "vehicleNumber"?: string,
    "running"?: boolean,
    "purpose"?: "" | "talent-in" | "crew-shuttle" | "equipment" | "transfer" | "wrap" | "errand" | "other",
    "departureTime"?: "HH:MM",
    "pickupLocation"?: string,
    "transferTime"?: "HH:MM",
    "arrivalTime"?: "HH:MM",
    "returnTime"?: "HH:MM",
    "destination"?: string,
    "passengerIds"?: string[],
    "passengerNames"?: string[],
    "passengerDetails"?: [{ "personId"?: string, "personName"?: string, "boardTime"?: "HH:MM", "boardPlace"?: string, "alightPlace"?: string, "note"?: string }],
    "passengersNote"?: string,
    "landmarks"?: string,
    "parking"?: string,
    "unloadingZone"?: string,
    "notes"?: string
  }
`

/**
 * 解析模型回傳的 JSON 文字（相容偶發的 ```json 區塊包裝）。
 */
export function parseGeminiStructuredOutput(rawText: string): {
  reply: string
  operations: GeminiOperation[]
} {
  const trimmed = rawText.trim()
  if (!trimmed) {
    return { reply: '（AI 未回傳內容）', operations: [] }
  }

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  let parsed: unknown
  try {
    parsed = JSON.parse(unfenced)
  } catch {
    const firstBrace = unfenced.indexOf('{')
    const lastBrace = unfenced.lastIndexOf('}')
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(unfenced.slice(firstBrace, lastBrace + 1))
      } catch {
        return { reply: trimmed, operations: [] }
      }
    } else {
      return { reply: trimmed, operations: [] }
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { reply: trimmed, operations: [] }
  }

  const obj = parsed as Record<string, unknown>
  const reply =
    typeof obj.reply === 'string' && obj.reply.trim()
      ? obj.reply.trim()
      : Array.isArray(obj.operations) && obj.operations.length > 0
        ? '已為您整理好變更內容，請確認下方預覽清單後點擊套用。'
        : trimmed

  const operations: GeminiOperation[] = Array.isArray(obj.operations)
    ? obj.operations.filter(
        (item): item is GeminiOperation =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as Record<string, unknown>).op === 'string',
      )
    : []

  return { reply, operations }
}

function formatDeepSeekError(status: number, bodyText: string): string {
  let apiMessage = bodyText
  try {
    const j = JSON.parse(bodyText) as { error?: { message?: string } }
    if (j?.error?.message) apiMessage = j.error.message
  } catch {
    // 保留原始文字
  }
  if (status === 401) {
    return `DeepSeek API Key 驗證失敗（401）：${apiMessage}`
  }
  if (status === 402) {
    return `DeepSeek 帳戶餘額不足（402）：${apiMessage}`
  }
  if (status === 429) {
    return '已達 DeepSeek API 呼叫頻率上限（429），請稍候幾秒再試。'
  }
  return `DeepSeek API 錯誤（HTTP ${status}）：${apiMessage}`
}

export async function callGeminiChat(req: GeminiChatRequest, creds: AiCredentials): Promise<GeminiChatResult> {
  try {
    const userMsg = req.userMessage?.trim() ?? ''
    if (!userMsg) {
      return { ok: false, error: '請輸入訊息內容' }
    }

    const contextHeader = [
      '【目前通告表完整資料（JSON）】',
      req.documentContextJson,
      req.pendingProposalNote ? `\n【提醒】${req.pendingProposalNote}` : '',
      '\n【使用者最新指令（請以 JSON 格式回覆 reply 與 operations）】',
      userMsg,
    ]
      .filter(Boolean)
      .join('\n')

    const messages = [
      { role: 'system' as const, content: SYSTEM_INSTRUCTION },
      ...(req.history ?? []).slice(-16).map((turn) => ({
        role: turn.role === 'model' ? ('assistant' as const) : ('user' as const),
        content: turn.text,
      })),
      { role: 'user' as const, content: contextHeader },
    ]

    const isReasoner = creds.model === 'deepseek-reasoner'
    const payload: Record<string, unknown> = {
      model: creds.model,
      messages,
      response_format: { type: 'json_object' },
      ...(isReasoner ? {} : { temperature: 0.2 }),
    }

    const res = await fetch(DEEPSEEK_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${creds.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    })

    if (!res.ok) {
      const errText = await res.text()
      return { ok: false, error: formatDeepSeekError(res.status, errText) }
    }

    const json = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string | null }
        finish_reason?: string
      }>
    }

    const rawText = json.choices?.[0]?.message?.content ?? ''
    if (!rawText.trim()) {
      return { ok: false, error: 'DeepSeek 回傳空白內容，請換個說法再試一次。' }
    }

    const parsed = parseGeminiStructuredOutput(rawText)
    return {
      ok: true,
      reply: parsed.reply,
      operations: parsed.operations,
    }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    }
  }
}
