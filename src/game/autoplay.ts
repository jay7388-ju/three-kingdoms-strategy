import { endBattleTurn, runAI } from '../battle/battle';
import { answerField } from './war';
import { chooseRelief, sendRelief } from './relief';
import { cityById, playerForce, type GameState } from './state';

/** 플레이어 쪽 부대도 AI에게 맡겨 전투를 끝까지 돌린다. 결과 화면은 그대로 보여 준다. */
export function autoBattleKeepPlayer(state0: GameState): GameState {
  const start = answerField(state0); // 야전이냐 농성이냐를 아직 안 골랐으면 AI가 정한다
  const mySide = start.battle!.attackerForceId === playerForce(start).id ? 'attack' : 'defend';
  // 맡긴 도시가 공격받으면 이웃한 맡긴 도시들이 알아서 지원군을 보낸다
  const help = mySide === 'defend' && !start.battle!.setpiece && cityById(start, start.battle!.cityId).delegated ? chooseRelief(start) : [];
  const state = help.length ? sendRelief(start, help) : start;
  let b = state.battle!;
  const r = { seed: state.seed };
  for (let i = 0; i < b.maxDays + 2 && !b.result; i++) {
    b = runAI(b, r, mySide);
    if (!b.result) b = endBattleTurn(b, r, mySide);
  }
  return { ...state, battle: { ...b, lastDuel: null }, seed: r.seed };
}
