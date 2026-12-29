import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installUiSounds } from './audio/sound'
import { guardBrowserBack } from './app/native'

// 빈 화면 대신 보여 줄 안내는 index.html에 있다 (이 파일을 못 받아도 떠야 해서)
const notice = (text: string) => (window as unknown as { __bootNotice?: (text: string) => void }).__bootNotice?.(text)

// 여기까지 왔으면 게임 파일을 받은 것이라, 다시 받느라 붙인 retry를 주소에서 뗀다
const url = new URL(location.href)
if (url.searchParams.has('retry')) {
  url.searchParams.delete('retry')
  history.replaceState(null, '', url)
}

installUiSounds()
guardBrowserBack()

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
