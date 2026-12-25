import { useState } from 'react';
import type { City, Officer } from '../data/types';
import { governorOf } from '../game/governor';
import { j } from '../game/josa';
import type { GameState } from '../game/state';
import { reachable, travelMonths, travelText } from '../game/travel';
import { statLine } from './commandTargets';
import { Portrait } from './Portrait';

/** 장수 이동: 보낼 장수를 여럿 고르고, 우리 땅으로 이어진 도시를 골라 함께 보낸다 */
export function MovePanel({ state, city, free, onMove }: { state: GameState; city: City; free: Officer[]; onMove: (ids: string[], destId: string) => void }) {
  const [on, setOn] = useState<string[]>([]);
  const [to, setTo] = useState<string | null>(null);
  const ways = reachable(state, city);
  const picked = free.filter((o) => on.includes(o.id));
  const way = ways.find((x) => x.city.id === to);
  const governor = governorOf(state, city);
  const stay = state.officers.filter((o) => o.cityId === city.id && o.forceId === city.forceId && !o.captiveOf && !o.travel).length - picked.length;
  const count = (c: City) => state.officers.filter((o) => o.cityId === c.id && o.forceId === c.forceId && !o.captiveOf).length;
  const missing = !picked.length ? '보낼 장수를 골라 주세요' : !way ? '갈 도시를 골라 주세요' : null;

  return (
    <div className="targets move-panel">
      <p className="move-head">누구를 보낼까요? <small>여러 명도 돼요</small>
        <button className="mini-btn" onClick={() => setOn(picked.length === free.length ? [] : free.map((o) => o.id))}>{picked.length === free.length ? '모두 빼기' : '모두 고르기'}</button>
      </p>
      {free.map((o) => (
        <button key={o.id} role="checkbox" aria-checked={on.includes(o.id)} className={`pick-officer ${on.includes(o.id) ? 'on' : ''}`} onClick={() => setOn(on.includes(o.id) ? on.filter((x) => x !== o.id) : [...on, o.id])}>
          <i className="tick" aria-hidden>{on.includes(o.id) ? '✓' : ''}</i>
          <Portrait state={state} officer={o} head={26} />
          <b>{o.name}</b>{governor?.id === o.id && <span className="or-tag gov">태수</span>}
          <small>{statLine(o)}</small>
        </button>
      ))}
      <p>어디로 보낼까요?</p>
      <div className="move-to">
        {ways.map(({ city: c, steps }) => (
          <button key={c.id} aria-pressed={to === c.id} className={to === c.id ? 'on' : ''} onClick={() => setTo(c.id)}>
            <b>{c.name}</b><small>{travelText(travelMonths(steps))} · 장수 {count(c)}명</small>
          </button>
        ))}
      </div>
      {picked.length > 0 && stay === 0 && <p className="small warn-text">모두 떠나면 {city.name}에 장수가 남지 않아요.</p>}
      {stay > 0 && picked.some((o) => o.id === governor?.id) && <p className="small warn-text">태수가 떠나면 자리가 비어요.</p>}
      <button className="move-go" disabled={!!missing} onClick={() => onMove(picked.map((o) => o.id), to!)}>
        {missing ?? `${picked.length}명을 ${j(way!.city.name, '으로')} 보내기`}
      </button>
    </div>
  );
}
