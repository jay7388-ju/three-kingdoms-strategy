import { endBattleTurn, runAI } from '../battle/battle';
import { answerField } from './war';
import { playerForce, type GameState } from './state';

/** 플레이어 쪽 부대도 AI에게 맡겨 전투를 끝까지 돌린다. 결과 화면은 그대로 보여 준다. */
export function autoBattleKeepPlayer(state0: GameState): GameState {
  const state = answerField(state0);
  let b = state.battle!;
  const mySide = b.attackerForceId === playerForce(state).id ? 'attack' : 'defend';
  const r = { seed: state.seed };
  for (let i = 0; i < b.maxDays + 2 && !b.result; i++) {
    b = runAI(b, r, mySide);
    if (!b.result) b = endBattleTurn(b, r, mySide);
  }
  return { ...state, battle: { ...b, lastDuel: null }, seed: r.seed };
}
