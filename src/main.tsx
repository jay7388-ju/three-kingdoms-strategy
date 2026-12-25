import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installUiSounds } from './audio/sound'

// 빈 화면 대신 보여 줄 안내는 index.html에 있다 (이 파일을 못 받아도 떠야 해서)
const notice = (text: string) => (window as unknown as { __bootNotice?: (text: string) => void }).__bootNotice?.(text)

// 여기까지 왔으면 게임 파일을 받은 것이라, 다시 받느라 붙인 retry를 주소에서 뗀다
const url = new URL(location.href)
if (url.searchParams.has('retry')) {
  url.searchParams.delete('retry')
  history.replaceState(null, '', url)
}

// 켜 둔 사이 새 버전이 올라가 지도를 그리는 파일이 사라졌을 때
addEventListener('vite:preloadError', () => notice('게임이 새 버전으로 바뀌었어요. 다시 열어 주세요.'))

installUiSounds()

createRoot(document.getElementById('root')!, {
  onUncaughtError: (error) => {
    console.error(error)
    notice('게임에 문제가 생겨 멈췄어요.')
  },
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
