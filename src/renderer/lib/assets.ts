import { useEffect, useSyncExternalStore } from 'react'
import type { ImageAsset, SchedDocument } from '@shared/schema'
import { STORYBOARD_BUCKET, supabase } from './supabase'

/**
 * 分鏡圖的網址來源：
 * - 內嵌 base64（剛匯入、尚未上傳的舊檔）→ data URL
 * - Storage 路徑 → 私有 bucket 的簽名網址（有效 1 小時，快取 50 分鐘後重新簽）
 * - 剛上傳的圖片先用本機 data URL 顯示，不必等簽名網址
 */
const SIGN_TTL_SEC = 3600
const CACHE_MS = 50 * 60 * 1000

const cache = new Map<string, { url: string; expires: number }>()
const pending = new Set<string>()
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((l) => l())
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

const EXT: Record<ImageAsset['mime'], string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export function storagePathFor(projectId: string, asset: Pick<ImageAsset, 'id' | 'mime'>): string {
  return `${projectId}/${asset.id}.${EXT[asset.mime]}`
}

function cachedUrl(path: string): string | undefined {
  const hit = cache.get(path)
  return hit && hit.expires > Date.now() ? hit.url : undefined
}

/** 目前就能拿到的網址；Storage 圖片還沒簽名時回傳 undefined */
export function assetSrcSync(asset: ImageAsset | undefined): string | undefined {
  if (!asset) return undefined
  if (asset.dataBase64) return `data:${asset.mime};base64,${asset.dataBase64}`
  return asset.storagePath ? cachedUrl(asset.storagePath) : undefined
}

/** 一次替多張 Storage 圖片簽名（列印前預先呼叫，確保所有圖片都有網址） */
export async function prefetchAssetUrls(assets: Array<ImageAsset | undefined>): Promise<void> {
  const paths = [
    ...new Set(
      assets
        .filter((a): a is ImageAsset => !!a && !a.dataBase64 && !!a.storagePath)
        .map((a) => a.storagePath!)
        .filter((p) => !cachedUrl(p) && !pending.has(p)),
    ),
  ]
  if (paths.length === 0) return
  paths.forEach((p) => pending.add(p))
  try {
    const { data, error } = await supabase.storage.from(STORYBOARD_BUCKET).createSignedUrls(paths, SIGN_TTL_SEC)
    if (error) throw error
    const expires = Date.now() + CACHE_MS
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) cache.set(item.path, { url: item.signedUrl, expires })
    }
    emit()
  } catch {
    // 簽名失敗（網路或權限）：圖片先不顯示，下次重新渲染時會再試
  } finally {
    paths.forEach((p) => pending.delete(p))
  }
}

/** 取得單張分鏡圖網址；需要簽名時自動在背景取得並重新渲染 */
export function useAssetSrc(asset: ImageAsset | undefined): string | undefined {
  const src = useSyncExternalStore(
    subscribe,
    () => assetSrcSync(asset),
    () => assetSrcSync(asset),
  )
  useEffect(() => {
    if (asset && !src) void prefetchAssetUrls([asset])
  }, [asset, src])
  return src
}

/** base64（不含 data: 前綴）轉成可上傳的 Blob */
function base64ToBlob(base64: string, mime: string): Blob {
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]+;base64,/, ''))
    reader.onerror = () => reject(new Error('無法讀取圖片'))
    reader.readAsDataURL(blob)
  })
}

/**
 * 把內嵌 base64 的圖片上傳到 Storage，回傳只含 storagePath 的資產。
 * 上傳後先把本機 data URL 放進快取，畫面不用等簽名網址就能顯示。
 */
export async function uploadAsset(projectId: string, asset: ImageAsset): Promise<ImageAsset> {
  if (!asset.dataBase64) return asset
  const path = storagePathFor(projectId, asset)
  const { error } = await supabase.storage
    .from(STORYBOARD_BUCKET)
    .upload(path, base64ToBlob(asset.dataBase64, asset.mime), { contentType: asset.mime, upsert: true })
  if (error) throw error
  cache.set(path, { url: `data:${asset.mime};base64,${asset.dataBase64}`, expires: Number.POSITIVE_INFINITY })
  return { id: asset.id, mime: asset.mime, storagePath: path }
}

/** 匯入 .sched 後：把所有內嵌圖片上傳到 Storage，文件裡只留路徑 */
export async function uploadDocAssets(projectId: string, doc: SchedDocument): Promise<SchedDocument> {
  const entries = await Promise.all(
    Object.values(doc.assets).map(async (a) => [a.id, await uploadAsset(projectId, a)] as const),
  )
  return { ...doc, assets: Object.fromEntries(entries) }
}

/** 匯出 .sched 前：把 Storage 圖片下載回 base64 內嵌，檔案離線也能開 */
export async function inlineDocAssets(doc: SchedDocument): Promise<SchedDocument> {
  const entries = await Promise.all(
    Object.values(doc.assets).map(async (a): Promise<readonly [string, ImageAsset]> => {
      if (a.dataBase64 || !a.storagePath) return [a.id, { id: a.id, mime: a.mime, dataBase64: a.dataBase64 ?? '' }]
      const { data, error } = await supabase.storage.from(STORYBOARD_BUCKET).download(a.storagePath)
      if (error || !data) throw error ?? new Error('無法下載分鏡圖')
      return [a.id, { id: a.id, mime: a.mime, dataBase64: await blobToBase64(data) }]
    }),
  )
  return { ...doc, assets: Object.fromEntries(entries) }
}

/** 刪除專案前清掉它在 Storage 的所有分鏡圖 */
export async function removeProjectAssets(projectId: string): Promise<void> {
  const bucket = supabase.storage.from(STORYBOARD_BUCKET)
  for (;;) {
    const { data, error } = await bucket.list(projectId, { limit: 100 })
    if (error || !data || data.length === 0) return
    const { error: rmError } = await bucket.remove(data.map((f) => `${projectId}/${f.name}`))
    if (rmError) return
  }
}
