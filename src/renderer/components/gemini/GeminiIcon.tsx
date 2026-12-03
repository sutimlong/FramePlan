/** 極簡線條 AI 機器人／智慧對話氣泡圖示 */
export function GeminiSparkIcon({
  size = 20,
  className,
}: {
  size?: number
  gradient?: boolean
  className?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* 頂端智慧天線 */}
      <path d="M12 2.5V5.5" />
      <circle cx="12" cy="2" r="1" fill="currentColor" stroke="none" />
      {/* 對話氣泡型機器人主體 */}
      <path d="M6.8 5.5H17.2C19.3 5.5 21 7.2 21 9.3V14.7C21 16.8 19.3 18.5 17.2 18.5H10.2L6.2 21.3C5.6 21.7 4.8 21.2 4.9 20.5L5.2 18.2C3.9 17.5 3 16.2 3 14.7V9.3C3 7.2 4.7 5.5 6.8 5.5Z" />
      {/* 機器人雙眼與微笑曲線 */}
      <line x1="9.2" y1="11" x2="9.2" y2="12.6" strokeWidth="2.1" />
      <line x1="14.8" y1="11" x2="14.8" y2="12.6" strokeWidth="2.1" />
      <path d="M9.7 15.1C10.4 15.7 11.2 16 12 16C12.8 16 13.6 15.7 14.3 15.1" />
    </svg>
  )
}
