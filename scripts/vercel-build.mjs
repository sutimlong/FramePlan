// Vercel 建置進入點：兩個 Vercel 專案共用同一份 vercel.json，
// 用環境變數 FRAMEPLAN_SITE 決定建置主網站或管理後台，輸出都放在 dist/。
import { execSync } from 'node:child_process'
import path from 'node:path'

const site = process.env.FRAMEPLAN_SITE === 'admin' ? 'admin' : 'main'
const run = (cmd) => execSync(cmd, { stdio: 'inherit' })

console.log(`[vercel-build] 建置目標：${site === 'admin' ? '管理後台' : '主網站'}`)
if (site === 'admin') {
  run('npx tsc --noEmit -p tsconfig.json')
  // Vite 的相對 outDir 是以 root（src/admin）為基準，所以給絕對路徑
  run(`npx vite build --config vite.admin.config.ts --outDir ${JSON.stringify(path.resolve('dist'))} --emptyOutDir`)
} else {
  run('npm run build')
}
