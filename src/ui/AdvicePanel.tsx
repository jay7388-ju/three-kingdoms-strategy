import { useMemo, useState } from 'react';
import { adviceFor, adviserOf, type Advice } from '../game/advice';
import type { GameState } from '../game/state';
import { Portrait } from './Portrait';

const KEY = 'tk-advice';
const FIRST = 3;

/** 책사의 조언: 이번 달에 챙길 일. 누르면 그 도시나 건물로 간다. 접어 두면 다음에도 접혀 있다 */
export function AdvicePanel({ state, onFollow }: { state: GameState; onFollow: (a: Advice) => void }) {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) !== 'off');
  const [all, setAll] = useState(false);
  const list = useMemo(() => adviceFor(state), [state]);
  const who = adviserOf(state);
  if (!list.length) return null;
  const toggle = () => { localStorage.setItem(KEY, open ? 'off' : 'on'); setOpen(!open); };
  return (
    <section className="advice">
      <div className="advice-head">
        {who && <Portrait state={state} officer={who} head={34} />}
        <b>{who ? `책사 ${who.name}의 조언` : '이번 달 조언'}</b>
        <button className="mini-btn" aria-expanded={open} onClick={toggle}>{open ? '접기' : `펼치기 (${list.length})`}</button>
      </div>
      {open && (
        <ul>
          {(all ? list : list.slice(0, FIRST)).map((a) => {
            const body = <><b>{a.title}</b>{a.text}</>;
            return <li key={a.id}>{a.cityId ? <button className={a.urgent ? 'urgent' : ''} onClick={() => onFollow(a)}>{body}</button> : <div className={a.urgent ? 'urgent' : ''}>{body}</div>}</li>;
          })}
        </ul>
      )}
      {open && list.length > FIRST && <button className="mini-btn advice-more" onClick={() => setAll(!all)}>{all ? '급한 것만 보기' : `${list.length - FIRST}개 더 보기`}</button>}
    </section>
  );
}
