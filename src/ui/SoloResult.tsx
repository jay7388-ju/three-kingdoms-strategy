import { useEffect } from 'react';
import type { GameState } from '../game/state';
import { playerForce } from '../game/state';

const KEY = 'tk-cliffs-best';
type Best = Record<string, number>;
const read = (): Best => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
export const bestSolo = (forceId: string): number => read()[forceId] ?? 0;

/** 적벽만 따로 하기: 끝난 뒤 점수 */
export function SoloResult({ state, onRetry, onQuit }: { state: GameState; onRetry: () => void; onQuit: () => void }) {
  const score = state.cliffs!.score!;
  const me = playerForce(state);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [me.id]: Math.max(bestSolo(me.id), score.total) })); } catch { /* 저장이 막혀 있으면 넘긴다 */ }
  }, [me.id, score.total]);
  return (
    <div className="duel">
      <div className="duel-box solo-result">
        <p className="event-date">적벽대전 · {me.name}</p>
        <h2>{score.won ? '승리' : '패배'}</h2>
        <p className={"solo-grade"}>{score.grade}</p>
        <ul>{score.lines.map((l) => <li key={l.label}><span>{l.label}</span><b>+{l.points}</b></li>)}</ul>
        <p className="solo-total">합계 <b>{score.total}</b>점</p>
        <div className="battle-actions" style={{ justifyContent: 'center' }}>
          <button className="end-turn" onClick={onRetry}>다시 하기</button>
          <button className="ghost-dark" onClick={onQuit}>처음 화면</button>
        </div>
      </div>
    </div>
  );
}
