import { describe, expect, it } from 'vitest'

import { parseGeminiStructuredOutput } from '../aiClient'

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
