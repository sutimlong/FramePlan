import { beforeEach, describe, expect, it } from 'vitest'
import type { SceneItem } from '@shared/schema'
import { applyPatch, diffDocs } from '@/lib/docPatch'
import { createEmptyDocument } from '@/lib/defaults'
import { useProjectStore } from '@/store/useProjectStore'

const store = () => useProjectStore.getState()
const day = () => store().doc.days.find((d) => d.id === store().currentDayId)!
const fresh = () => {
  store().loadDocument(createEmptyDocument(), { projectId: 'p', version: 1, isOwner: true, shareToken: null })
}

describe('即時協作：文件差異', () => {
  beforeEach(fresh)

  it('套用算出來的變更後和對方的文件完全一樣（一般編輯流程）', () => {
    const before = store().doc
    const a = store().addScene()
    store().updateRundownItem(a, { sceneNumber: '12', extrasNote: '天台對峙' })
    const b = store().addBreak(a)
    store().addScene(b)
    store().moveRundownItem(0, 2)
    store().removeRundownItem(b)
    store().addDay('copy')
    const after = store().doc

    const ops = diffDocs(before, after)
    expect(applyPatch(before, ops)).toEqual(after)
    // 經過 JSON（即時頻道傳輸）也一樣
    expect(applyPatch(before, JSON.parse(JSON.stringify(ops)))).toEqual(after)
  })

  it('沒有變更時不產生任何 op；只改一格時只送那一格', () => {
    const doc = store().doc
    expect(diffDocs(doc, doc)).toEqual([])

    const id = store().addScene()
    const mid = store().doc
    store().updateRundownItem(id, { sceneNumber: '7' })
    const ops = diffDocs(mid, store().doc)
    const paths = ops.map((o) => JSON.stringify(o.p))
    expect(paths).toContain(JSON.stringify(['days', { id: day().id }, 'rundown', { id }, 'sceneNumber']))
    // 其他頂多是 meta.updatedAt（同一毫秒內的兩次編輯時間相同，就不會有）
    for (const p of paths.filter((x) => !x.includes('sceneNumber'))) {
      expect(p).toBe(JSON.stringify(['meta', 'updatedAt']))
    }
  })

  it('雙方同時改不同列：互相套用後兩邊一致', () => {
    const s1 = store().addScene()
    const s2 = store().addScene()
    const base = store().doc
    const dayId = day().id

    // A 改第一場
    store().updateRundownItem(s1, { sceneNumber: 'A 寫的' })
    const docA = store().doc
    // B 從同一份開始改第二場
    store().applyRemote(base, 1, false)
    store().updateRundownItem(s2, { sceneNumber: 'B 寫的' })
    const docB = store().doc

    const fromA = diffDocs(base, docA)
    const fromB = diffDocs(base, docB)
    const aSees = applyPatch(docA, fromB)
    const bSees = applyPatch(docB, fromA)
    const scenes = (d: typeof base) =>
      d.days.find((x) => x.id === dayId)!.rundown.map((r) => (r as SceneItem).sceneNumber)
    expect(scenes(aSees)).toEqual(['A 寫的', 'B 寫的'])
    expect(scenes(bSees)).toEqual(['A 寫的', 'B 寫的'])
  })

  it('對方改的列在自己這邊已刪除時略過，不會讓刪掉的列冒出來', () => {
    const s1 = store().addScene()
    const base = store().doc
    store().updateRundownItem(s1, { sceneNumber: '對方改的' })
    const ops = diffDocs(base, store().doc)

    store().applyRemote(base, 1, false)
    store().removeRundownItem(s1)
    const mine = store().doc
    const out = applyPatch(mine, ops)
    expect(out.days.find((d) => d.id === day().id)!.rundown).toHaveLength(0)
  })

  it('對方新增或重排時，自己剛新增、對方還沒收到的列保留在原本位置', () => {
    const s1 = store().addScene()
    const s2 = store().addScene()
    const base = store().doc
    const theirNew = store().addScene(s1) // 對方：在第一場後面插入
    const ops = diffDocs(base, store().doc)

    store().applyRemote(base, 1, false)
    const myNew = store().addScene(s2) // 自己：在第二場後面插入
    const out = applyPatch(store().doc, ops)
    const ids = out.days.find((d) => d.id === day().id)!.rundown.map((r) => r.id)
    expect(ids).toEqual([s1, theirNew, s2, myNew])
  })

  it('刪除欄位與整個替換的陣列（豐富文字）', () => {
    const a = { keep: 1, gone: 2, rich: [{ type: 'paragraph', children: [{ text: '舊' }] }] }
    const b = { keep: 1, rich: [{ type: 'paragraph', children: [{ text: '新' }] }] }
    const ops = diffDocs(a, b)
    expect(ops).toEqual([{ p: ['gone'] }, { p: ['rich'], v: b.rich }])
    expect(applyPatch(a, JSON.parse(JSON.stringify(ops)))).toEqual(b)
  })

  it('路徑在自己這邊不存在時不會出錯，也不會改動文件', () => {
    const doc = { a: { b: 1 } }
    const out = applyPatch(doc, [
      { p: ['x', 'y'], v: 1 },
      { p: ['list', { id: 'nope' }, 'name'], v: 'z' },
      { p: ['a', 'missing'] },
    ])
    expect(out).toBe(doc)
  })
})
