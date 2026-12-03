/**
 * 即時協作用的文件差異：把「自己上次送出後改了什麼」算成一組小的變更（op），
 * 透過即時頻道送給其他成員，對方套用在自己畫面上的文件。
 *
 * 路徑設計成對方的文件和自己不完全一樣時也能套用：
 * - 物件用欄位名稱。
 * - 元素都帶 id 的陣列（拍攝日、行程表、演員…）用 { id } 指到元素，而不是索引，
 *   所以對方剛新增或重新排序過也不會改錯列；找不到該 id（對方已刪除）就略過。
 * - 其他陣列（豐富文字、勾選清單…）整個替換。
 * 同一個欄位兩人同時改時，後送到的為準；存檔時的三方合併會再把大家對齊。
 */

export type Seg = string | { id: string }

/** 設定某個路徑的值；沒有 v 代表刪除該欄位 */
export interface SetOp {
  p: Seg[]
  v?: unknown
}

/** 帶 id 陣列的結構變更：新的順序、新增的元素、刪除的 id */
export interface ArrOp {
  p: Seg[]
  ids: string[]
  add: Array<{ id: string }>
  del: string[]
}

export type PatchOp = SetOp | ArrOp

type Rec = Record<string, unknown>
type Item = { id: string } & Rec

const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isArrOp = (op: PatchOp): op is ArrOp => 'ids' in op

const hasIds = (v: unknown[]): v is Item[] => v.length > 0 && v.every((x) => isObj(x) && typeof x.id === 'string')
/** 兩邊都是「空的或全部帶 id」，而且至少一邊有元素：當成帶 id 的陣列處理 */
const idArrays = (a: unknown[], b: unknown[]): boolean =>
  (a.length === 0 || hasIds(a)) && (b.length === 0 || hasIds(b)) && (a.length > 0 || b.length > 0)

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as unknown[]
    return a.length === bb.length && a.every((x, i) => equal(x, bb[i]))
  }
  const ka = Object.keys(a).filter((k) => (a as Rec)[k] !== undefined)
  const kb = Object.keys(b).filter((k) => (b as Rec)[k] !== undefined)
  return ka.length === kb.length && ka.every((k) => equal((a as Rec)[k], (b as Rec)[k]))
}

function diffInto(a: unknown, b: unknown, path: Seg[], out: PatchOp[]): void {
  // store 一律以不可變方式更新，沒動到的部分是同一個參照，可以整段跳過
  if (a === b) return
  if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (a[k] === b[k]) continue
      if (b[k] === undefined) out.push({ p: [...path, k] })
      else diffInto(a[k], b[k], [...path, k], out)
    }
    return
  }
  if (Array.isArray(a) && Array.isArray(b) && idArrays(a, b)) {
    const before = a as Item[]
    const after = b as Item[]
    const beforeById = new Map(before.map((x) => [x.id, x]))
    const afterIds = new Set(after.map((x) => x.id))
    const orderChanged = before.length !== after.length || before.some((x, i) => x.id !== after[i].id)
    if (orderChanged) {
      out.push({
        p: path,
        ids: after.map((x) => x.id),
        add: after.filter((x) => !beforeById.has(x.id)),
        del: before.filter((x) => !afterIds.has(x.id)).map((x) => x.id),
      })
    }
    for (const x of after) {
      const old = beforeById.get(x.id)
      if (old && old !== x) diffInto(old, x, [...path, { id: x.id }], out)
    }
    return
  }
  if (equal(a, b)) return
  out.push({ p: path, v: b })
}

/** 算出從 prev 變成 next 的變更 */
export function diffDocs(prev: unknown, next: unknown): PatchOp[] {
  const out: PatchOp[] = []
  diffInto(prev, next, [], out)
  return out
}

/** 依對方的新順序重排自己的陣列；自己新增、對方還不知道的元素保留在原本相對位置後面 */
function applyArr(local: unknown, op: ArrOp): unknown {
  const mine = Array.isArray(local) && (local.length === 0 || hasIds(local)) ? (local as Item[]) : []
  const mineById = new Map(mine.map((x) => [x.id, x]))
  const addById = new Map(op.add.map((x) => [x.id, x as Item]))
  const del = new Set(op.del)

  const ids = op.ids.filter((id) => addById.has(id) || mineById.has(id))
  mine.forEach((x, i) => {
    if (ids.includes(x.id) || del.has(x.id)) return
    const prev = mine
      .slice(0, i)
      .reverse()
      .find((p) => ids.includes(p.id))
    ids.splice(prev ? ids.indexOf(prev.id) + 1 : 0, 0, x.id)
  })
  // 自己已經有的元素沿用自己的內容（內容的變更另有 op）；新增的才用對方送來的
  return ids.map((id) => mineById.get(id) ?? addById.get(id))
}

function applyAt(node: unknown, op: PatchOp, i: number): unknown {
  if (i === op.p.length) return isArrOp(op) ? applyArr(node, op) : op.v
  const seg = op.p[i]
  const last = i === op.p.length - 1
  if (typeof seg === 'string') {
    if (!isObj(node)) return node
    // 中間層不存在：路徑在自己這邊已經不成立，略過這個 op
    if (!last && !isObj(node[seg]) && !Array.isArray(node[seg])) return node
    if (last && !isArrOp(op) && !('v' in op)) {
      if (!(seg in node)) return node
      const copy = { ...node }
      delete copy[seg]
      return copy
    }
    const child = applyAt(node[seg], op, i + 1)
    return child === node[seg] ? node : { ...node, [seg]: child }
  }
  if (!Array.isArray(node)) return node
  const idx = node.findIndex((x) => isObj(x) && x.id === seg.id)
  if (idx < 0) return node
  const child = applyAt(node[idx], op, i + 1)
  if (child === node[idx]) return node
  const copy = node.slice()
  copy[idx] = child
  return copy
}

/** 把對方送來的變更套用到自己的文件；路徑在自己這邊不存在的 op 會略過 */
export function applyPatch<T>(doc: T, ops: PatchOp[]): T {
  let out: unknown = doc
  for (const op of ops) {
    if (!op || !Array.isArray(op.p)) continue
    out = applyAt(out, op, 0)
  }
  return out as T
}
