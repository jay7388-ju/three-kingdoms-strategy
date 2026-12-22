import { useEffect, useState } from 'react';
import type { DuelRecord } from '../battle/types';
import { j } from '../game/josa';
import type { GameState } from '../game/state';
import { Portrait } from './Portrait';
import { play } from '../audio/sound';

/** 일기토 진행을 한 합씩 보여 준다 */
export function DuelDialog({ state, duel, onClose }: { state: GameState; duel: DuelRecord; onClose: () => void }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown > 0 && shown <= duel.rounds.length) play('clash');
    if (shown >= duel.rounds.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), 550);
    return () => clearTimeout(t);
  }, [shown, duel.rounds.length]);
  const last = duel.rounds[Math.max(0, shown - 1)] ?? { aHp: 100, dHp: 100 };
  const over = shown >= duel.rounds.length;
  const result = duel.refused
    ? `${j(duel.d, '은는')} 일기토를 피했다`
    : duel.winner === 'a' ? `${duel.a} 승리!` : duel.winner === 'd' ? `${duel.d} 승리!` : '무승부';

  return (
    <div className="duel">
      <div className="duel-box">
        <h2>일기토</h2>
        <div className="duel-vs">
          <Fighter state={state} name={duel.a} hp={duel.refused ? 100 : last.aHp} />
          <span className="vs">對</span>
          <Fighter state={state} name={duel.d} hp={duel.refused ? 100 : last.dHp} />
        </div>
        <ul className="duel-log">
          {duel.rounds.slice(0, shown).map((r, i) => <li key={i}>{r.text}</li>).reverse()}
        </ul>
        {(over || duel.refused) && <p className="duel-result">{result}</p>}
        <button className="end-turn" onClick={over || duel.refused ? onClose : () => setShown(duel.rounds.length)}>
          {over || duel.refused ? '확인' : '건너뛰기'}
        </button>
      </div>
    </div>
  );
}

function Fighter({ state, name, hp }: { state: GameState; name: string; hp: number }) {
  const o = state.officers.find((x) => x.name === name);
  return (
    <div className="fighter">
      {o && <Portrait state={state} officer={o} width={110} />}
      <b>{name}</b>
      <span className="hp"><i style={{ width: `${hp}%` }} /></span>
      <small>체력 {hp}</small>
    </div>
  );
}
