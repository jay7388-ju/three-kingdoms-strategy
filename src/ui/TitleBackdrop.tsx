import type { CSSProperties } from 'react';
import { HOME_BACKDROP, STORY_CARDS, type Backdrop } from '../data/titleCards';

const ALL = [...new Map([HOME_BACKDROP, ...STORY_CARDS.map((c) => c.backdrop)].map((b) => [b.src, b])).values()];
const COUNT = { ember: 26, snow: 40, dust: 16, rain: 60 };

/** 0~1 사이의 늘 같은 값 (다시 그려도 불티 자리가 튀지 않게) */
const rnd = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

/** 제목 화면 배경: 그림을 겹쳐 두고 고른 것만 드러낸다. 그림은 아주 천천히 움직이고 불티나 눈이 날린다 */
export function TitleBackdrop({ now, preload }: { now: Backdrop; preload: boolean }) {
  return (
    <div className="tb" aria-hidden>
      {ALL.filter((b) => preload || b.src === now.src).map((b) => (
        <img key={b.src} src={`${import.meta.env.BASE_URL}${b.src}`} alt="" draggable={false}
          className={b.src === now.src ? 'on' : ''} style={{ objectPosition: b.focus }} />
      ))}
      <div className={`tb-air ${now.air}`} key={now.air}>
        {Array.from({ length: COUNT[now.air] }, (_, i) => (
          <i key={i} style={{
            left: `${rnd(i, 1) * 100}%`,
            '--s': `${2 + rnd(i, 2) * 4}px`,
            '--x': `${(rnd(i, 3) - 0.35) * 26}vw`,
            animationDuration: now.air === 'rain' ? `${0.7 + rnd(i, 4) * 0.5}s` : `${7 + rnd(i, 4) * 9}s`,
            animationDelay: `${-rnd(i, 5) * 16}s`,
          } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}
