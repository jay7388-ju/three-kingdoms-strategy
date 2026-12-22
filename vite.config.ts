import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// GitHub Pages(https://jay7388-ju.github.io/three-kingdoms-strategy/)에 올릴 때는 하위 경로에서 열린다
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/three-kingdoms-strategy/' : '/',
  plugins: [react()],
})
