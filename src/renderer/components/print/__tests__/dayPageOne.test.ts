import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ShootDay } from '@shared/schema'
import { createEmptyDocument } from '@/lib/defaults'
import { DayPageOne } from '../DayPageOne'

/** 以 SSR 渲染通告表第一頁（node 環境、不需 DOM），回傳其 HTML 字串 */
const render = (over: Partial<ShootDay> = {}): string => {
  const doc = createEmptyDocument()
  const day: ShootDay = { ...doc.days[0], ...over }
  return renderToStaticMarkup(createElement(DayPageOne, { doc, day, index: 0 }))
}

/**
 * 「本日資訊」的通告備註（generalCallNote）要出現在通告表預覽（第一頁）：
 * 位置固定在重要聯絡人欄位的「排程版本」下一行，並沿用 .meta 字體樣式。
 */
describe('通告表：通告備註', () => {
  it('有填通告備註時接在排程版本下方，並使用 .meta 樣式', () => {
    const html = render({ generalCallNote: '颱風備案：改拍室內', scheduleVersion: 'A 版' })
    const keyPeople = html.match(/<div class="cs-keypeople">[\s\S]*?<\/div>/)?.[0] ?? ''

    expect(keyPeople).toContain('<p class="meta">通告備註：颱風備案：改拍室內</p>')
    expect(keyPeople).toContain('<p class="meta">排程版本：A 版</p>')
    expect(keyPeople).toContain(
      '<p class="meta">排程版本：A 版</p><p class="meta">通告備註：颱風備案：改拍室內</p>',
    )
    expect(html).not.toContain('cs-callnote')
  })

  it('未填或只有空白時不印出通告備註', () => {
    for (const note of ['', '   ', undefined]) {
      const html = render({ generalCallNote: note })

      expect(html).not.toContain('通告備註')
    }
  })

  it('前後空白會先去除再印出', () => {
    const html = render({ generalCallNote: '  記得帶證件  ' })

    expect(html).toContain('通告備註：記得帶證件</p>')
    expect(html).not.toContain('  記得帶證件  ')
  })
})

/**
 * 部門備註太長而跨頁時，續頁頂端要有「部門備註（續）」：
 * 續頁標題放在表格 thead（列印時每頁重複），正式標題另外疊在最上方蓋住第一頁的表頭。
 */
describe('通告表：部門備註續頁標題', () => {
  const para = (text: string) => [{ type: 'paragraph' as const, children: [{ text }] }]
  const renderNotes = () => {
    const doc = createEmptyDocument()
    const [a, b] = doc.departments
    const day: ShootDay = {
      ...doc.days[0],
      departmentNotes: [
        { id: 'n1', departmentId: a.id, content: para('備註一') },
        { id: 'n2', departmentId: b.id, content: para('備註二') },
        { id: 'n3', departmentId: b.id, content: para('') },
      ],
    }
    return { html: renderToStaticMarkup(createElement(DayPageOne, { doc, day, index: 0 })), a, b }
  }

  it('正式標題只出現一次，續頁標題放在會重複的表頭裡', () => {
    const { html } = renderNotes()
    const box = html.match(/<div class="cs-dnotes">[\s\S]*<\/table><\/div>/)?.[0] ?? ''

    expect(box.match(/部門備註 DEPARTMENT NOTES/g)).toHaveLength(1)
    expect(box).toMatch(/<h3 class="cs-bar outline cs-dnotes-title">部門備註 DEPARTMENT NOTES<\/h3><table/)
    expect(box).toMatch(/<thead aria-hidden="true"><tr><th><div class="cs-bar outline">部門備註（續）DEPARTMENT NOTES \(CONT\.\)<\/div><\/th><\/tr><\/thead>/)
  })

  it('每個部門的備註各佔一列，空白備註不印', () => {
    const { html, a, b } = renderNotes()
    const box = html.match(/<div class="cs-dnotes">[\s\S]*<\/table><\/div>/)?.[0] ?? ''
    const rows = box.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0].match(/<tr>/g) ?? []

    expect(rows).toHaveLength(2)
    expect(html).toContain(`<td><div class="cs-dnote"><b>${a.name}</b>：`)
    expect(html).toContain(`<td><div class="cs-dnote"><b>${b.name}</b>：`)
  })

  it('沒有任何部門備註時整個區塊不出現', () => {
    expect(render({ departmentNotes: [] })).not.toContain('cs-dnotes')
  })
})
