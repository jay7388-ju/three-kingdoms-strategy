// 빌드한 게임(dist)을 앱에 담을 모양으로 바꾼다: 글꼴을 인터넷 대신 앱 안에서 읽는다
// 쓰기: node android/prepare-web.mjs <담을 폴더>
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const out = process.argv[2]
const FONTS = { 'noto-serif-kr': [400, 600, 700], 'east-sea-dokdo': [400], 'song-myung': [400] }

rmSync(out, { recursive: true, force: true })
cpSync('dist', out, { recursive: true })
mkdirSync(join(out, 'fonts'))

let css = ''
for (const [font, weights] of Object.entries(FONTS)) {
  const dir = join('node_modules/@fontsource', font)
  cpSync(join(dir, 'LICENSE'), join(out, 'fonts', `${font}-LICENSE.txt`))
  for (const w of weights) {
    // woff2만 담는다 (안드로이드 웹 화면은 모두 읽는다)
    css += readFileSync(join(dir, `${w}.css`), 'utf8').replace(/src:[^;]+;/g, (src) => {
      const file = src.match(/url\(['"]?([^'")]+\.woff2)['"]?\)/)?.[1]
      if (!file) throw new Error(`woff2가 없음: ${font} ${src}`)
      cpSync(join(dir, file), join(out, 'fonts', basename(file)))
      return `src: url(${basename(file)}) format('woff2');`
    })
  }
}
writeFileSync(join(out, 'fonts/fonts.css'), css)

const page = join(out, 'index.html')
const html = readFileSync(page, 'utf8')
const local = html.replace(/https:\/\/fonts\.googleapis\.com\/[^"]+/, '/fonts/fonts.css')
if (local === html) throw new Error('index.html에서 글꼴 주소를 찾지 못했다')
writeFileSync(page, local)
