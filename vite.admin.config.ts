import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const r = (p: string) => path.resolve(import.meta.dirname, p)
const pkg = JSON.parse(readFileSync(r('package.json'), 'utf8')) as { version: string }

/** 管理後台：與主網站共用程式碼，但獨立建置、獨立部署 */
export default defineConfig({
  root: r('src/admin'),
  base: '/',
  envDir: r('.'),
  // 沿用主網站的網站圖示
  publicDir: r('src/renderer/public'),
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react()],
  resolve: { alias: { '@shared': r('src/shared'), '@': r('src/renderer') } },
  server: { port: 5174 },
  build: { outDir: r('dist-admin'), emptyOutDir: true, chunkSizeWarningLimit: 900 },
})
