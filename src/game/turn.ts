import { runAiForces, startNextPending } from './ai';
import { endTurn, playerForce, type GameState } from './state';

/** 플레이어가 "턴 종료"를 누르면: AI 세력 행동 → 월말 처리 → 쳐들어온 적과 전투 → 승패 확인 */
export function advanceMonth(state: GameState): GameState {
  let s = runAiForces(state);
  s = endTurn(s);
  s = checkOutcome(s);
  if (!s.outcome) s = startNextPending(s);
  return s;
}

export function checkOutcome(state: GameState): GameState {
  const me = playerForce(state);
  const mine = state.cities.filter((c) => c.forceId === me.id).length;
  if (mine === 0) return { ...state, outcome: 'defeat', pendingAttacks: [] };
  if (mine === state.cities.length) return { ...state, outcome: 'victory', pendingAttacks: [] };
  return state;
}
