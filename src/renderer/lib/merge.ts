/**
 * 共同編輯用的三方合併：base 是雙方共同的上一版，mine 是自己的版本，theirs 是其他成員剛存的版本。
 *
 * 規則：
 * - 只有一方改的欄位 → 採用改的那一方。
 * - 物件逐欄位遞迴合併。
 * - 元素都帶 id 的陣列（拍攝日、行程表、演員…）依 id 合併：雙方各自新增的都保留，
 *   任一方刪除的就刪除，順序以對方為主、再把自己新增的插在原本的相對位置後面。
 * - 其他陣列（例如豐富文字、勾選清單）視為單一值。
 * - 雙方把同一個欄位改成不同的值 → 記為衝突，暫時採用自己的版本。
 */
export interface MergeResult<T> {
  merged: T
  /** 雙方都改了、而且改得不一樣的欄位路徑 */
  conflicts: string[]
}

type Json = unknown

const isObj = (v: Json): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v)

function equal(a: Json, b: Json): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as Json[]
    return a.length === bb.length && a.every((x, i) => equal(x, bb[i]))
  }
  const ka = Object.keys(a as object).filter((k) => (a as Record<string, Json>)[k] !== undefined)
  const kb = Object.keys(b as object).filter((k) => (b as Record<string, Json>)[k] !== undefined)
  return ka.length === kb.length && ka.every((k) => equal((a as Record<string, Json>)[k], (b as Record<string, Json>)[k]))
}

const hasIds = (v: Json): v is Array<{ id: string }> =>
  Array.isArray(v) && v.length > 0 && v.every((x) => isObj(x) && typeof x.id === 'string')

function mergeIdArrays(
  base: Array<{ id: string }>,
  mine: Array<{ id: string }>,
  theirs: Array<{ id: string }>,
  path: string,
  conflicts: string[],
): Json[] {
  const baseById = new Map(base.map((x) => [x.id, x]))
  const mineById = new Map(mine.map((x) => [x.id, x]))
  const theirsById = new Map(theirs.map((x) => [x.id, x]))

  const keep = (id: string): boolean => {
    const inBase = baseById.has(id)
    const inMine = mineById.has(id)
    const inTheirs = theirsById.has(id)
    if (!inBase) return inMine || inTheirs
    // 任一方刪除就刪除（另一方若同時改了內容也一樣，避免刪掉的項目又冒出來）
    return inMine && inTheirs
  }

  // 自己的順序有沒有變：沒變就沿用對方的順序，有變就沿用自己的
  const order = (arr: Array<{ id: string }>) => arr.map((x) => x.id).filter((id) => baseById.has(id))
  const mineReordered = !equal(order(mine), order(base).filter((id) => mineById.has(id)))
  const primary = mineReordered ? mine : theirs
  const secondary = mineReordered ? theirs : mine

  const ids: string[] = primary.map((x) => x.id)
  // 另一方新增的項目：插在它在原陣列中前一個項目的後面
  secondary.forEach((x, i) => {
    if (ids.includes(x.id)) return
    const prev = secondary
      .slice(0, i)
      .reverse()
      .find((p) => ids.includes(p.id))
    const at = prev ? ids.indexOf(prev.id) + 1 : 0
    ids.splice(at, 0, x.id)
  })

  return ids.filter(keep).map((id) => {
    const b = baseById.get(id)
    const m = mineById.get(id)
    const t = theirsById.get(id)
    if (m && t) return mergeValue(b ?? m, m, t, `${path}[${id}]`, conflicts)
    return (m ?? t) as Json
  })
}

function mergeValue(base: Json, mine: Json, theirs: Json, path: string, conflicts: string[]): Json {
  if (equal(mine, theirs)) return mine
  if (equal(base, mine)) return theirs
  if (equal(base, theirs)) return mine

  if (isObj(base) && isObj(mine) && isObj(theirs)) {
    const out: Record<string, Json> = {}
    const keys = new Set([...Object.keys(mine), ...Object.keys(theirs)])
    for (const k of keys) {
      const v = mergeValue(base[k], mine[k], theirs[k], path ? `${path}.${k}` : k, conflicts)
      if (v !== undefined) out[k] = v
    }
    return out
  }

  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : []
    const idLike = (a: Json[]) => a.length === 0 || hasIds(a)
    if (idLike(mine) && idLike(theirs) && idLike(b) && (hasIds(mine) || hasIds(theirs))) {
      return mergeIdArrays(b as Array<{ id: string }>, mine as Array<{ id: string }>, theirs as Array<{ id: string }>, path, conflicts)
    }
  }

  conflicts.push(path)
  return mine
}

/** 文件的 meta.updatedAt 每次編輯都會變，不算衝突 */
const IGNORED = new Set(['meta.updatedAt'])

export function mergeDocuments<T>(base: T, mine: T, theirs: T): MergeResult<T> {
  const conflicts: string[] = []
  const merged = mergeValue(base, mine, theirs, '', conflicts) as T
  return { merged, conflicts: conflicts.filter((p) => !IGNORED.has(p)) }
}
