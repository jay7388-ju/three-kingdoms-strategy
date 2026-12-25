import { useMemo, useState } from 'react';
import type { City } from '../data/types';
import { adviserOf } from '../game/advice';
import { cityAdvice, type CityTask } from '../game/cityAdvice';
import { playerForce, type GameState } from '../game/state';
import { Portrait } from './Portrait';

const KEY = 'tk-castle-advice';
const FIRST = 3;

/** 성 안에서 보는 책사의 조언: 이 도시에서 할 일과 맡길 장수. 누르면 그 명령이 열린다 */
export function CastleAdvice({ state, city, onFollow }: { state: GameState; city: City; onFollow: (t: CityTask) => void }) {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) !== 'off');
  const [all, setAll] = useState(false);
  const list = useMemo(() => cityAdvice(state, city), [state, city]);
  const who = adviserOf(state);
  const toggle = () => { localStorage.setItem(KEY, open ? 'off' : 'on'); setOpen(!open); };

  // 이 성에서 할 일이 없으면 다음에 갈 곳을 알려 준다
  const me = playerForce(state).id;
  const waiting = (c: City) => state.officers.filter((o) => o.cityId === c.id && o.forceId === me && !o.captiveOf && !state.acted.includes(o.id)).length;
  const next = state.cities.filter((c) => c.forceId === me && c.id !== city.id && !c.delegated && waiting(c)).sort((a, b) => waiting(b) - waiting(a))[0];
  const here = state.officers.some((o) => o.cityId === city.id && o.forceId === me && !o.captiveOf);
  const done = `${here ? (waiting(city) ? '지금 이 성에서 급한 일은 없어요.' : '이 성에서 이번 달에 내릴 명령은 다 내렸어요.') : '이 성에는 명령할 장수가 없어요. 길이 이어진 우리 도시의 관청에서 옮겨 오세요.'} ${next ? `${next.name}에 명령을 기다리는 장수가 ${waiting(next)}명 있어요.` : '위쪽의 붉은 「턴 종료」를 누르면 다음 달로 넘어가요.'}`;

  return (
    <section className="advice">
      <div className="advice-head">
        {who && <Portrait state={state} officer={who} head={34} />}
        <b>{who ? `책사 ${who.name}의 조언` : '이 성에서 할 일'}</b>
        <button className="mini-btn" aria-expanded={open} onClick={toggle}>{open ? '접기' : list.length ? `펼치기 (${list.length})` : '펼치기'}</button>
      </div>
      {open && (list.length ? (
        <ul>
          {(all ? list : list.slice(0, FIRST)).map((t) => (
            <li key={`${t.cmd}-${t.target ?? ''}`}><button className={t.urgent ? 'urgent' : ''} onClick={() => onFollow(t)}><b>{t.title}</b>{t.why}</button></li>
          ))}
        </ul>
      ) : <p className="advice-done">{done}</p>)}
      {open && list.length > FIRST && <button className="mini-btn advice-more" onClick={() => setAll(!all)}>{all ? '줄이기' : `${list.length - FIRST}개 더 보기`}</button>}
    </section>
  );
}
