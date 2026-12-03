import { beforeEach, describe, expect, it } from 'vitest'
import { createEmptyDocument } from '@/lib/defaults'
import { useProjectStore } from '../useProjectStore'

const source = { projectId: 'p1', version: 3, isOwner: true, shareToken: null }

describe('雲端存檔狀態', () => {
  beforeEach(() => {
    useProjectStore.getState().loadDocument(createEmptyDocument(), source)
  })

  it('載入專案後記住版本號，且沒有未存變更', () => {
    const s = useProjectStore.getState()
    expect(s.projectId).toBe('p1')
    expect(s.version).toBe(3)
    expect(s.dirty).toBe(false)
  })

  it('存檔成功後更新版本號並清除未存標記', () => {
    useProjectStore.getState().setProject({ projectName: '夏日午後' })
    const saved = useProjectStore.getState().doc
    useProjectStore.getState().markSaved(4, saved)
    expect(useProjectStore.getState().version).toBe(4)
    expect(useProjectStore.getState().dirty).toBe(false)
  })

  it('存檔途中又有新編輯時，存完仍保持未存狀態（不會漏存）', () => {
    useProjectStore.getState().setProject({ projectName: '第一版' })
    const sending = useProjectStore.getState().doc
    // 存檔請求還在路上，使用者又改了一次
    useProjectStore.getState().setProject({ projectName: '第二版' })
    useProjectStore.getState().markSaved(4, sending)
    expect(useProjectStore.getState().version).toBe(4)
    expect(useProjectStore.getState().dirty).toBe(true)
  })

  it('重新載入他人的更新時保留目前選取的拍攝日', () => {
    useProjectStore.getState().addDay('blank')
    const doc = useProjectStore.getState().doc
    const secondDay = doc.days[1].id
    useProjectStore.getState().setCurrentDay(secondDay)
    useProjectStore.getState().loadDocument(doc, { ...source, version: 5 }, true)
    expect(useProjectStore.getState().currentDayId).toBe(secondDay)
    expect(useProjectStore.getState().version).toBe(5)
  })
})

describe('行程表插入位置', () => {
  beforeEach(() => {
    useProjectStore.getState().loadDocument(createEmptyDocument(), source)
  })

  const ids = () => {
    const s = useProjectStore.getState()
    return s.doc.days.find((d) => d.id === s.currentDayId)!.rundown.map((r) => r.id)
  }

  it('不指定位置時加在最後', () => {
    const a = useProjectStore.getState().addScene()
    const b = useProjectStore.getState().addScene()
    expect(ids()).toEqual([a, b])
  })

  it('指定 afterId 時插在那一列的下方', () => {
    const a = useProjectStore.getState().addScene()
    const b = useProjectStore.getState().addScene()
    const c = useProjectStore.getState().addScene(a)
    const d = useProjectStore.getState().addBreak(a)
    expect(ids()).toEqual([a, d, c, b])
  })

  it('插入的場次沿用上方最近一場的內外景與地點', () => {
    const a = useProjectStore.getState().addScene()
    useProjectStore.getState().updateRundownItem(a, { intExt: 'EXT', location: '海邊' })
    useProjectStore.getState().addScene()
    const c = useProjectStore.getState().addScene(a)
    const s = useProjectStore.getState()
    const item = s.doc.days[0].rundown.find((r) => r.id === c)!
    expect(item).toMatchObject({ intExt: 'EXT', location: '海邊', cameraMovement: [] })
  })
})

describe('套用其他成員的更新', () => {
  it('不重新掛載畫面，並保留目前的拍攝日', () => {
    useProjectStore.getState().loadDocument(createEmptyDocument(), source)
    const before = useProjectStore.getState()
    const remote = { ...before.doc, project: { ...before.doc.project, projectName: '對方改的' } }
    before.applyRemote(remote, 9, false)
    const after = useProjectStore.getState()
    expect(after.loadCount).toBe(before.loadCount)
    expect(after.version).toBe(9)
    expect(after.doc.project.projectName).toBe('對方改的')
    expect(after.currentDayId).toBe(before.currentDayId)
  })
})
