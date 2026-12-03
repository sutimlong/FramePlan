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
