/** 新增或插入一列後，把它捲到畫面中間（等進場動畫開始、元素有高度再捲） */
export function scrollToRundownItem(id: string): void {
  window.setTimeout(() => {
    const el = document.querySelector(`[data-item-id="${CSS.escape(id)}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, 120)
}
