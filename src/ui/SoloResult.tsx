import { useEffect, useState } from 'react';
import { SOLO } from '../game/solo';
import { gains, medalOf, readRecords, recordKey, withScore, writeRecords } from '../game/soloRecords';
import { Medal } from './Medal';
import { playerForce, type GameState } from '../game/state';

/** 단판이 끝난 뒤: 점수와 새로 얻은 것 */
export function SoloResult({ state, onRetry, onQuit }: { state: GameState; onRetry: () => void; onQuit: () => void }) {
  const { id, elite = false, score } = state.solo!;
  const { lines, total, grade, won } = score!;
  const me = playerForce(state);
  const key = recordKey(id, me.id, elite);
  const medal = medalOf({ [key]: total }, id, me.id, elite); // 이번 판의 점수로 받는 훈장
  const [{ after, fresh }] = useState(() => {
    const before = readRecords();
    const next = withScore(before, key, total);
    return { after: next, fresh: gains(before, next, id, me.id, elite) };
  });
  useEffect(() => writeRecords(after), [after]);
  return (
    <div className="duel">
      <div className="duel-box solo-result">
        <p className="event-date">{SOLO[id].title}{elite ? ' 맹장전' : ''} · {me.name}</p>
        <h2>{won ? '승리' : '패배'}</h2>
        <p className="solo-grade">{grade}{medal && <Medal battle={id} metal={medal} elite={elite} />}</p>
        <ul>{lines.map((l) => <li key={l.label}><span>{l.label}</span><b>+{l.points}</b></li>)}</ul>
        <p className="solo-total">합계 <b>{total}</b>점</p>
        {fresh.length > 0 && (
          <div className="solo-gains">
            <b>새로 얻었어요</b>
            {fresh.map((g) => <p key={g}>{g}</p>)}
          </div>
        )}
        <div className="battle-actions" style={{ justifyContent: 'center' }}>
          <button className="end-turn" onClick={onRetry}>다시 하기</button>
          <button className="ghost-dark" onClick={onQuit}>처음 화면</button>
        </div>
      </div>
    </div>
  );
}
