// 63단계: 공격 지시 (jay "내 도시 공격지시 통해서 자동공격", "시기 태수가 정해서 공격하는거로").
// 도시에 칠 곳을 정해 두면, 태수가 때를 보아 스스로 출진한다. 싸움은 AI가 치르거나 플레이어가 직접 지휘한다. 때가 아니면 징병·훈련으로 준비한다.
import type { City, Officer } from '../data/types';
import { BATTLE } from '../battle/rules';
import { attackRatio, autoBattle, marchPicks } from './ai';
import { canCommand, runCommand } from './commands';
import { pactBetween, pactName } from './diplomacy';
import { governorOf, governorPool } from './governor';
import { j } from './josa';
import { cityById, foodUpkeep, playerForce, type GameState } from './state';
import { canExpedition, marchTargets, startExpedition, type ExpeditionPick } from './war';

/** 목표를 하나로 정하지 않고, 칠 만한 이웃을 태수가 고르게 한다 */
export const ANY_TARGET = 'any';

export const ORDER = {
  // 태수가 때라고 보는 전력 비. AI끼리 싸우면 1.0~1.2배에서 열에 일곱, 1.3배에서 아홉, 1.5배부터는 거의 이긴다
  bold: 1,
  normal: 1.3,
  careful: 1.5,
  boldWar: 80, // 무력이 이만큼이고 지력보다 10 넘게 높으면 대담하다
  carefulInt: 80, // 지력이 이만큼이면 신중하다
  trainTo: 70, // 기다리는 동안 먼저 이만큼 훈련한다
  draftFood: 12, // 병량이 이만큼의 달을 버틸 때만 병사를 더 모은다
};

export interface Temper { name: string; need: number; desc: string }

/** 태수의 성격: 언제를 공격할 때로 보는가 */
export function temperOf(o: Officer): Temper {
  const { war, intelligence } = o.stats;
  if (war >= ORDER.boldWar && war > intelligence + 10) return { name: '대담', need: ORDER.bold, desc: '전력이 적과 비슷해지면 바로 쳐요' };
  if (intelligence >= ORDER.carefulInt) return { name: '신중', need: ORDER.careful, desc: '확실히 이길 만할 때까지 기다려요' };
  return { name: '침착', need: ORDER.normal, desc: '꽤 앞섰다 싶을 때 쳐요' };
}

/** 지시를 맡을 태수. 비어 있으면 턴을 넘길 때 세울 사람 */
export const orderGovernor = (s: GameState, c: City): Officer | null => governorOf(s, c) ?? governorPool(s, c)[0] ?? null;

/** 공격을 지시하거나(목표를 바꾸거나) null로 거둔다. direct를 주면 전투를 직접 지휘할지도 정한다 */
export function setAttackOrder(state: GameState, cityId: string, target: string | null, direct?: boolean): GameState {
  return {
    ...state,
    cities: state.cities.map((c) => {
      if (c.id !== cityId) return c;
      const next = { ...c };
      if (target === null) delete next.attackOrder; else next.attackOrder = target;
      if (direct === true) next.attackDirect = true; else if (direct === false) delete next.attackDirect;
      return next;
    }),
  };
}

export const orderName = (s: GameState, target: string) => (target === ANY_TARGET ? '칠 만한 이웃' : cityById(s, target).name);

export interface OrderView {
  temper: Temper | null;
  target: City | null; // 지금 노리는 도시
  ratio: number; // 우리 전력 ÷ 적 전력 (출진할 수 있는 장수로 셈한다)
  picks: ExpeditionPick[];
  why: string | null; // 이번 달에 떠나지 못하는 까닭. null이면 떠난다
  prepare: boolean; // 기다리는 동안 징병·훈련을 할 것인가
}

/** 지금 턴을 넘기면 태수가 어떻게 할지. 화면과 실제 출진이 같은 판단을 쓴다 */
export function viewOrder(s: GameState, from: City, order: string): OrderView {
  const governor = orderGovernor(s, from);
  const wait = (why: string, extra: Partial<OrderView> = {}): OrderView => ({ temper: governor && temperOf(governor), target: null, ratio: 0, picks: [], why, prepare: false, ...extra });
  const all = order === ANY_TARGET ? marchTargets(s, from) : marchTargets(s, from).filter((c) => c.id === order);
  if (!all.length) return wait('칠 이웃 도시가 없어요');
  if (!governor) return wait('태수로 세울 장수가 없어요');
  const open = all.filter((c) => !pactBetween(s, from.forceId, c.forceId));
  if (!open.length) return wait(`${pactName(pactBetween(s, from.forceId, all[0].forceId)!)} 중이라 끝날 때까지 기다려요`);
  // 태수는 성에 남고, 이번 달 명령을 아직 받지 않은 장수가 통솔 순으로 나선다
  const others = governorPool(s, from).filter((o) => o.id !== governor.id).sort((a, b) => b.stats.leadership - a.stats.leadership);
  const idle = others.filter((o) => !s.acted.includes(o.id)).slice(0, BATTLE.maxUnits);
  // 아무도 못 나가는 달에도 목표와 전력은 보여 준다
  const go = idle.length ? idle : others.slice(0, BATTLE.maxUnits);
  const best = open.map((c) => ({ c, ratio: attackRatio(s, from, c, go) })).sort((a, b) => b.ratio - a.ratio)[0];
  const seen = { target: best.c, ratio: best.ratio, prepare: true };
  if (!others.length) return wait('태수는 성을 지켜야 해서, 나가 싸울 장수가 한 명은 더 있어야 해요', seen);
  if (!idle.length) return wait('나가 싸울 장수들이 이번 달 명령을 이미 받았어요', seen);
  const need = temperOf(governor).need;
  if (best.ratio < need) return wait('아직 때가 아니라고 봐요', seen);
  const picks = marchPicks(from, best.c, go);
  const blocked = canExpedition(s, from.id, best.c.id, picks);
  return { temper: temperOf(governor), ...seen, picks, why: picks.length ? blocked : '병사가 너무 적어요' };
}

/** 때를 기다리는 동안: 아직 명령하지 않은 장수들이 훈련하고 병사를 모은다 (병량이 모자라면 모으지 않는다) */
function prepare(state: GameState, cityId: string): GameState {
  let s = state;
  for (const o of governorPool(s, cityById(s, cityId))) {
    const c = cityById(s, cityId);
    const ok = (cmd: 'train' | 'draft') => canCommand(s, o.id, cmd) === null;
    const months = c.food / Math.max(1, foodUpkeep(c));
    const room = c.troops < 15000 + c.population / 10 && months >= ORDER.draftFood;
    const cmd = c.training < ORDER.trainTo && ok('train') ? 'train' : room && ok('draft') ? 'draft' : c.training < 100 && ok('train') ? 'train' : null;
    if (cmd) s = runCommand(s, o.id, cmd).state;
  }
  return s;
}

export interface OrderReport { text: string; ok: boolean }
/** 직접 지휘하는 전투 때문에 멈춘 턴: 싸우러 나간 도시와 아직 차례가 오지 않은 도시 */
export interface TurnHold { fromId: string; targetId: string; governor: string; rest: string[]; report: OrderReport[] }

const resultOf = (s: GameState, fromId: string, targetId: string, governor: string): OrderReport => {
  const from = cityById(s, fromId), to = cityById(s, targetId), ok = to.forceId === playerForce(s).id;
  return {
    text: ok ? `${from.name} 태수 ${governor}의 명으로 출진한 군대가 ${j(to.name, '을를')} 점령했어요!`
      : `${from.name} 태수 ${governor}의 명으로 ${j(to.name, '을를')} 쳤지만 물러났어요. 다시 때를 봐요`,
    ok,
  };
};

/** 이겼으면 지정한 목표의 지시는 끝난다 */
const settle = (s: GameState, fromId: string, ok: boolean) => (ok && cityById(s, fromId).attackOrder !== ANY_TARGET ? setAttackOrder(s, fromId, null) : s);

/**
 * 턴 종료: 공격을 지시받은 도시마다 태수가 때를 보아 출진하거나 준비한다. 결과는 orderReport에 남긴다.
 * 직접 지휘하기로 한 전투가 벌어지면 battle과 turnHold를 붙여 거기서 멈춘다 (resumeAttackOrders로 잇는다)
 */
export function runAttackOrders(state: GameState): GameState {
  const me = playerForce(state).id;
  return carryOut(state.orderReport ? { ...state, orderReport: undefined } : state, state.cities.filter((c) => c.forceId === me && c.attackOrder).map((c) => c.id), []);
}

/** 직접 지휘한 전투가 끝난 뒤(resolveBattle까지 마친 상태) 남은 도시의 지시를 이어서 한다 */
export function resumeAttackOrders(state: GameState): GameState {
  if (!state.turnHold) return state;
  const { turnHold: hold, ...s } = state;
  const done = resultOf(s, hold.fromId, hold.targetId, hold.governor);
  return carryOut(settle(s, hold.fromId, done.ok), hold.rest, [...hold.report, done]);
}

function carryOut(state: GameState, ids: string[], report: OrderReport[]): GameState {
  let s = state;
  const me = playerForce(s);
  for (const [i, id] of ids.entries()) {
    let c = cityById(s, id);
    const order = c.attackOrder;
    if (!order || c.forceId !== me.id) continue;
    if (order !== ANY_TARGET && cityById(s, order).forceId === me.id) {
      s = setAttackOrder(s, id, null);
      report.push({ text: `${j(cityById(s, order).name, '은는')} 이미 우리 땅이라 ${c.name}의 공격 지시를 마쳤어요`, ok: true });
      continue;
    }
    const first = orderGovernor(s, c);
    if (first && !governorOf(s, c)) { s = runCommand(s, first.id, 'appoint').state; c = cityById(s, id); }
    const v = viewOrder(s, c, order);
    if (v.why || !v.target) { if (v.prepare) s = prepare(s, id); continue; }
    s = startExpedition(s, id, v.target.id, v.picks);
    if (c.attackDirect) return { ...s, turnHold: { fromId: id, targetId: v.target.id, governor: first!.name, rest: ids.slice(i + 1), report } };
    s = autoBattle(s);
    const done = resultOf(s, id, v.target.id, first!.name);
    s = settle(s, id, done.ok);
    report.push(done);
  }
  return report.length ? { ...s, orderReport: report } : s;
}
