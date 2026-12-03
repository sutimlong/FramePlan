import { describe, expect, it } from 'vitest'
import { mergeDocuments } from '@/lib/merge'

describe('三方合併（共同編輯）', () => {
  it('雙方改不同欄位時兩邊的變更都保留', () => {
    const base = { a: 1, b: 1, nested: { x: 'a', y: 'a' } }
    const mine = { a: 2, b: 1, nested: { x: 'mine', y: 'a' } }
    const theirs = { a: 1, b: 3, nested: { x: 'a', y: 'theirs' } }
    const res = mergeDocuments(base, mine, theirs)
    expect(res.conflicts).toEqual([])
    expect(res.merged).toEqual({ a: 2, b: 3, nested: { x: 'mine', y: 'theirs' } })
  })

  it('雙方把同一個欄位改成不同的值時記為衝突', () => {
    const res = mergeDocuments({ a: 1 }, { a: 2 }, { a: 3 })
    expect(res.conflicts).toEqual(['a'])
  })

  it('雙方改成一樣的值不算衝突', () => {
    const res = mergeDocuments({ a: 1 }, { a: 2 }, { a: 2 })
    expect(res.conflicts).toEqual([])
    expect(res.merged).toEqual({ a: 2 })
  })

  it('meta.updatedAt 不算衝突', () => {
    const res = mergeDocuments(
      { meta: { updatedAt: 't0' } },
      { meta: { updatedAt: 't1' } },
      { meta: { updatedAt: 't2' } },
    )
    expect(res.conflicts).toEqual([])
  })

  it('依 id 合併陣列：各自新增的項目都保留在原本的位置', () => {
    const base = { list: [{ id: 'a' }, { id: 'b' }] }
    const mine = { list: [{ id: 'a' }, { id: 'm' }, { id: 'b' }] }
    const theirs = { list: [{ id: 'a' }, { id: 'b' }, { id: 't' }] }
    const res = mergeDocuments(base, mine, theirs)
    expect(res.conflicts).toEqual([])
    expect(res.merged.list.map((x) => x.id)).toEqual(['a', 'm', 'b', 't'])
  })

  it('依 id 合併陣列：任一方刪除的項目就刪除', () => {
    const base = { list: [{ id: 'a', v: 1 }, { id: 'b', v: 1 }] }
    const mine = { list: [{ id: 'a', v: 1 }] }
    const theirs = { list: [{ id: 'a', v: 1 }, { id: 'b', v: 2 }] }
    const res = mergeDocuments(base, mine, theirs)
    expect(res.merged.list).toEqual([{ id: 'a', v: 1 }])
  })

  it('依 id 合併陣列：同一列的不同欄位各自合併', () => {
    const base = { list: [{ id: 'a', time: '', note: '' }] }
    const mine = { list: [{ id: 'a', time: '08:00', note: '' }] }
    const theirs = { list: [{ id: 'a', time: '', note: '帶雨具' }] }
    const res = mergeDocuments(base, mine, theirs)
    expect(res.conflicts).toEqual([])
    expect(res.merged.list).toEqual([{ id: 'a', time: '08:00', note: '帶雨具' }])
  })

  it('自己調整了順序時沿用自己的順序，對方新增的項目跟在它原本的前一項後面', () => {
    const base = { list: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }
    const mine = { list: [{ id: 'c' }, { id: 'a' }, { id: 'b' }] }
    const theirs = { list: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] }
    const res = mergeDocuments(base, mine, theirs)
    expect(res.merged.list.map((x) => x.id)).toEqual(['c', 'd', 'a', 'b'])
  })

  it('沒有 id 的陣列（例如豐富文字）整段視為一個值', () => {
    const base = { text: [{ children: [{ text: 'a' }] }] }
    const mine = { text: [{ children: [{ text: 'mine' }] }] }
    const theirs = { text: [{ children: [{ text: 'theirs' }] }] }
    expect(mergeDocuments(base, mine, theirs).conflicts).toEqual(['text'])
  })

  it('只有一方改了內容時保留原本的物件參考（編輯器不會被重設）', () => {
    const untouched = { id: 'a', v: 1 }
    const base = { list: [untouched], x: 1 }
    const mine = { list: [untouched], x: 1 }
    const theirs = { list: [{ id: 'a', v: 1 }], x: 2 }
    const res = mergeDocuments(base, mine, theirs)
    expect(res.merged.x).toBe(2)
  })
})
