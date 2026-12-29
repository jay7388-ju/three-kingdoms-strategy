import { runAiForces, runDelegated, startNextPending } from './ai';
import { resumeAttackOrders, runAttackOrders } from './attackOrder';
import { endTurn, playerForce, type GameState } from './state';
import { runEvents } from './events';
import { newYear } from './life';

/** 플레이어가 "턴 종료"를 누르면: 내 도시의 공격 지시 → 맡긴 도시 → AI 세력 행동 → 월말 처리 → 쳐들어온 적과 전투 → 승패 확인 */
export function advanceMonth(state: GameState): GameState {
  return passMonth(runAttackOrders(state));
}

/** 공격 지시의 전투를 직접 지휘하느라 멈춘 턴을, 전투 결과를 반영한 뒤 잇는다 */
export function resumeMonth(state: GameState): GameState {
  const s = checkOutcome(state);
  return s.outcome ? { ...s, turnHold: undefined } : passMonth(resumeAttackOrders(s));
}

function passMonth(state: GameState): GameState {
  if (state.turnHold) return state; // 전투가 먼저다
  let s = runDelegated(state); // 공격 지시가 먼저다. 남은 장수가 맡긴 도시의 내정을 본다
  s = runAiForces(s);
  s = endTurn(s);
  s = runEvents(s);
  s = newYear(s);
  s = checkOutcome(s);
  if (!s.outcome) s = startNextPending(s);
  return s;
}

export function checkOutcome(state: GameState): GameState {
  const me = playerForce(state);
  const mine = state.cities.filter((c) => c.forceId === me.id).length;
  if (mine === 0) return { ...state, outcome: 'defeat', pendingAttacks: [] };
  // 다른 세력이 모두 사라지면 통일 (남은 공백지는 상관없다)
  const rivals = state.forces.some((f) => f.id !== me.id && state.cities.some((c) => c.forceId === f.id));
  if (!rivals) return { ...state, outcome: 'victory', pendingAttacks: [] };
  if (!state.hegemonyShown && mine * 3 >= state.cities.length * 2) {
    return {
      ...state, hegemonyShown: true,
      eventQueue: [...(state.eventQueue ?? []), { eventId: 'hegemony', title: '천하의 패권', text: `천하의 3분의 2를 손에 넣었다. 남은 세력을 모두 꺾으면 통일이다.` }],
    };
  }
  return state;
}
