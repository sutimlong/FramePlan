import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/frameplan-test' },
  safeStorage: { isEncryptionAvailable: () => false },
}))

import { DEFAULT_DEEPSEEK_API_KEY, getGeminiAuthState, maskSecret } from '../geminiAuth'
import { parseGeminiStructuredOutput } from '../geminiClient'

describe('DeepSeek API 金鑰與設定狀態', () => {
  it('程式碼中不內建金鑰，未設定時狀態為未就緒', async () => {
    expect(DEFAULT_DEEPSEEK_API_KEY).toBe('')
    const prev = process.env.DEEPSEEK_API_KEY
    delete process.env.DEEPSEEK_API_KEY
    const state = await getGeminiAuthState()
    if (prev !== undefined) process.env.DEEPSEEK_API_KEY = prev
    expect(state.ready).toBe(false)
    expect(state.keySource).toBe('none')
    expect(state.model).toBe('deepseek-chat')
  })

  it('maskSecret 正確遮罩中間字元', () => {
    expect(maskSecret('sk-0123456789abcdef0123456789abcdef', 7, 4)).toBe('sk-0123…cdef')
    expect(maskSecret('')).toBeUndefined()
  })
})

describe('parseGeminiStructuredOutput 回應解析', () => {
  it('可解析標準 JSON 與包裹在 ```json 內的回應', () => {
    const fenced =
      '```json\n{"reply":"已準備好更新專案名稱","operations":[{"op":"update_project","projectName":"新片名"}]}\n```'
    const res = parseGeminiStructuredOutput(fenced)
    expect(res.reply).toBe('已準備好更新專案名稱')
    expect(res.operations).toEqual([{ op: 'update_project', projectName: '新片名' }])
  })

  it('模型回傳純文字時仍安全降級為純對話回覆', () => {
    const res = parseGeminiStructuredOutput('今天共有 3 場日戲與 1 場夜戲。')
    expect(res.reply).toBe('今天共有 3 場日戲與 1 場夜戲。')
    expect(res.operations).toEqual([])
  })
})
