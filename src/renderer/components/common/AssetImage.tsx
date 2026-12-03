import type { ImgHTMLAttributes } from 'react'
import type { ImageAsset } from '@shared/schema'
import { useAssetSrc } from '@/lib/assets'

/**
 * 分鏡圖：內嵌 base64 直接顯示；存在 Storage 的圖片取得簽名網址後才顯示，
 * 取得前先放一個同尺寸的空白佔位，避免版面跳動。
 */
export function AssetImage({
  asset,
  ...img
}: { asset: ImageAsset } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const src = useAssetSrc(asset)
  if (!src) return <span className={`asset-pending ${img.className ?? ''}`} aria-label="圖片載入中" />
  return <img {...img} src={src} />
}
