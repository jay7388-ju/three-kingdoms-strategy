import { useEffect } from 'react';
import type { Officer } from '../data/types';
import type { GameState } from '../game/state';
import { Portrait } from './Portrait';
import { play } from '../audio/sound';

/** 계략 컷인: 장수 초상화가 옆에서 들어오고 먹 붓자국 위에 계략 이름이 찍힌다. 잠시 뒤 저절로 사라진다 */
export function CutIn({ state, officer, title, sub, side, onDone }: {
  state: GameState; officer: Officer | null; title: string; sub: string; side: 'left' | 'right'; onDone: () => void;
}) {
  useEffect(() => { play('cutin'); }, []);
  useEffect(() => {
    const t = setTimeout(onDone, 1500);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className={`cutin ${side}`} onClick={onDone}>
      <div className="cutin-band">
        {officer && <div className="cutin-portrait"><Portrait state={state} officer={officer} width={140} /></div>}
        <div className="cutin-text">
          <b>{title}</b>
          <small>{sub}</small>
        </div>
      </div>
    </div>
  );
}
