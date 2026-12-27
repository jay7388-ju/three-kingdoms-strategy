import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// GitHub Pages(https://jay7388-ju.github.io/three-kingdoms-strategy/)에 올릴 때는 하위 경로에서 열린다
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/three-kingdoms-strategy/' : '/',
  plugins: [react()],
  // 게임 코드를 한 파일로 묶는다. 나눠 두면 지도를 그리는 파일을 「시작」을 누를 때에야 받는데,
  // 그사이 새 버전이 올라가면 그 파일이 사라져 게임이 시작되지 않는다 (jay "시작하니 안되네")
  build: { rolldownOptions: { output: { codeSplitting: false } }, chunkSizeWarningLimit: 2000 },
})
