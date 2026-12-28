import { nextRandom, randInt } from '../game/random';
import { afloat, alive, checkEnd, commandFor, damage, earn, isNaval, rout, tileAt } from './battle';
import { igniteUnder } from './river';
import { duelHelpers } from './field';
import { BATTLE, HEAL, SETPIECE, TACTICS, type TacticId } from './rules';
import type { BattleState, BattleUnit, DuelRecord } from './types';
import { j } from '../game/josa';

type Rng = { seed: number };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 계략 성공 확률: 지력 차이로 정해진다. 책사의 지휘를 받는 적에게는 덜 통한다 */
export function tacticChance(b: BattleState, u: BattleUnit, id: TacticId, t: BattleUnit): number {
  const bonus = u.skills?.includes('strategist') ? 0.15 : 0;
  if (id === 'heal') return 1; // 쓰는 횟수가 정해져 있어 늘 통한다
  if (id === 'rally') return Math.min(0.95, 0.5 + u.intelligence / 200 + bonus);
  const base = id === 'fire' ? 0.4 : 0.3;
  const guard = (t.skills?.includes('insight') ? 0.15 : 0) + (commandFor(b, t)?.rate ?? 0);
  return Math.max(0.05, Math.min(0.9, base + (u.intelligence - t.intelligence) / 100 + bonus - guard));
}

/** 이 부대가 쓸 수 있는 계략. 결전은 승률을 따로 맞춰 두어 치료를 뺀다 */
export function availableTactics(b: BattleState, u: BattleUnit): TacticId[] {
  if (!u.officerId || u.spent) return [];
  return (Object.keys(TACTICS) as TacticId[]).filter((id) => u.intelligence >= TACTICS[id].minInt && !(id === 'heal' && b.setpiece));
}

/** 남은 치료 횟수 */
export const healsLeft = (u: BattleUnit) => HEAL.uses - (u.heals ?? 0);
/** 치료로 되찾을 병사 (처음 병력을 넘지 않는다) */
export function healAmount(u: BattleUnit, t: BattleUnit): number {
  const min = TACTICS.heal.minInt, k = Math.max(0, Math.min(1, (u.intelligence - min) / (100 - min)));
  return Math.floor(Math.max(0, t.maxTroops - t.troops) * (HEAL.low + (HEAL.high - HEAL.low) * k));
}

/** 계략이 닿는 거리 */
export const tacticRangeOf = (id: TacticId) => (id === 'heal' ? HEAL.range : BATTLE.tacticRange);

/** 계략 대상이 될 수 있는 부대 */
export function tacticTargets(b: BattleState, u: BattleUnit, id: TacticId): BattleUnit[] {
  const enemy = TACTICS[id].enemy;
  return b.units.filter((o) => !o.routed && (enemy ? o.side !== u.side : o.side === u.side) && dist(o, u) <= tacticRangeOf(id)
    && (id !== 'heal' || (healsLeft(u) > 0 && healAmount(u, o) > 0)));
}

/** 화계가 통했을 때의 예상 피해 (난수 없음). 실패하면 이 가운데 BATTLE.fireMiss만 들어간다 */
export function estimateFire(b: BattleState, u: BattleUnit, t: BattleUnit): number {
  const terrain = tileAt(b, t.x, t.y);
  // 수상전에서는 배에 불이 붙는다
  const mul = isNaval(b) && afloat(b, t) ? 1.3 : terrain === 'forest' ? 1.5 : terrain === 'ship' ? 1.3 : terrain === 'river' || terrain === 'water' || terrain === 'castle' || terrain === 'keep' ? 0.5 : 1;
  return (300 + u.intelligence * 12) * mul * (u.skills?.includes('fireMaster') ? 1.3 : 1);
}

export function castTactic(b0: BattleState, r: Rng, unitId: string, id: TacticId, targetId: string): BattleState {
  const b = structuredClone(b0);
  const u = b.units.find((v) => v.id === unitId)!;
  const t = b.units.find((v) => v.id === targetId)!;
  if (u.done || b.result || !availableTactics(b, u).includes(id) || !tacticTargets(b, u, id).some((x) => x.id === t.id)) return b0;
  u.moved = true;
  u.done = true;
  const name = TACTICS[id].name;
  if (nextRandom(r) >= tacticChance(b, u, id, t)) {
    earn(u, 3, { intelligence: 1 });
    if (id === 'fire') {
      const loss = Math.min(t.troops, Math.floor(estimateFire(b, u, t) * BATTLE.fireMiss * (0.9 + nextRandom(r) * 0.2)));
      b.log.unshift(`${u.name}의 화계 → ${t.name}: 크게 번지지 못해 병사 ${loss.toLocaleString()} 피해`);
      damage(b, r, t, loss, 0);
      checkEnd(b);
    } else b.log.unshift(`${u.name}의 ${name} → ${t.name}: 실패`);
    return b;
  }
  earn(u, 10, { intelligence: 2 });
  if (id === 'fire') {
    const loss = Math.min(t.troops, Math.floor(estimateFire(b, u, t) * (0.9 + nextRandom(r) * 0.2)));
    b.log.unshift(`${u.name}의 화계 → ${t.name}: 불길에 병사 ${loss.toLocaleString()} 피해!`);
    damage(b, r, t, loss, 8);
    if (u.side === 'defend') igniteUnder(b, t);
  } else if (id === 'confuse') {
    t.confused = 3; // 이번 날 + 다음 이틀 → 날이 바뀔 때 줄어 실제로 이틀
    t.moved = true;
    t.done = true;
    b.log.unshift(`${u.name}의 혼란 → ${t.name}: 부대가 혼란에 빠졌다!`);
  } else if (id === 'heal') {
    const back = healAmount(u, t);
    u.heals = (u.heals ?? 0) + 1;
    t.troops += back;
    b.log.unshift(`${u.name}의 치료 → ${t.name}: 병사 ${back.toLocaleString()} 회복`);
  } else {
    const gain = Math.round((10 + Math.floor(u.intelligence / 10)) * (u.skills?.includes('inspire') ? 1.5 : 1));
    t.morale = Math.min(100, t.morale + gain);
    b.log.unshift(`${u.name}의 고무 → ${t.name}: 사기 +${gain}`);
  }
  checkEnd(b);
  return b;
}

/** 일기토 신청이 가능한 이웃 적 장수 부대 */
export function duelTargets(b: BattleState, u: BattleUnit): BattleUnit[] {
  if (!u.officerId || u.spent) return [];
  return b.units.filter((o) => !o.routed && o.side !== u.side && o.officerId && dist(o, u) === 1);
}

/** 상대가 일기토를 받아들이는가: 자기 무력이 크게 밀리지 않으면 받는다 */
export const acceptsDuel = (challenger: BattleUnit, target: BattleUnit) => target.war >= challenger.war - 12;

export function duel(b0: BattleState, r: Rng, unitId: string, targetId: string): BattleState {
  const b = structuredClone(b0);
  const a = b.units.find((v) => v.id === unitId)!;
  const d = b.units.find((v) => v.id === targetId)!;
  if (a.done || b.result || !duelTargets(b, a).some((x) => x.id === d.id)) return b0;
  a.moved = true;
  a.done = true;
  const rec: DuelRecord = { a: a.name, d: d.name, rounds: [], winner: null, refused: false };
  if (!acceptsDuel(a, d)) {
    rec.refused = true;
    a.morale = Math.min(100, a.morale + 5);
    d.morale = Math.max(0, d.morale - 10);
    b.log.unshift(`${j(d.name, '은는')} ${a.name}의 일기토를 피했다 (사기 하락)`);
    b.lastDuel = rec;
    if (d.morale <= 0) rout(b, r, d);
    checkEnd(b);
    return b;
  }
  // 의형제가 함께 에워쌌으면 셋이 번갈아 덤빈다 (호로관의 여포)
  const helpers = duelHelpers(b, a, d);
  const warOf = (u: BattleUnit) => u.war + (u.id === a.id ? helpers.length * SETPIECE.helperWar : 0);
  if (helpers.length) b.log.unshift(`${[a, ...helpers].map((h) => h.name).join('·')} — 의형제가 함께 ${j(d.name, '을를')} 에워쌌다!`);
  let aHp = 100, dHp = 100;
  const strike = (atk: BattleUnit, def: BattleUnit) => {
    const roll = nextRandom(r);
    const hitChance = 0.55 + (warOf(atk) - warOf(def)) / 120 + (atk.skills?.includes('duelist') ? 0.08 : 0);
    if (roll > hitChance) return { dmg: 0, text: `${j(def.name, '이가')} ${atk.name}의 공격을 막아냈다` };
    const crit = nextRandom(r) < 0.12 + Math.max(0, warOf(atk) - 85) / 100;
    const dmg = Math.floor((8 + warOf(atk) / 8 + randInt(r, 0, 6)) * (crit ? 2 : 1));
    return { dmg, text: crit ? `${atk.name}의 회심의 일격! ${def.name}에게 ${dmg}` : `${atk.name}의 공격이 ${def.name}에게 ${dmg}` };
  };
  for (let i = 0; i < BATTLE.duelRounds && aHp > 0 && dHp > 0; i++) {
    const s1 = strike(a, d);
    dHp = Math.max(0, dHp - s1.dmg);
    rec.rounds.push({ aHp, dHp, text: s1.text });
    if (dHp <= 0) break;
    const s2 = strike(d, a);
    aHp = Math.max(0, aHp - s2.dmg);
    rec.rounds.push({ aHp, dHp, text: s2.text });
  }
  const finish = (win: BattleUnit, lose: BattleUnit) => {
    win.morale = Math.min(100, win.morale + 20);
    earn(win, 25, { war: 3 });
    win.duelWins = (win.duelWins ?? 0) + 1;
    earn(lose, 5, { war: 1 });
    b.log.unshift(`일기토: ${j(win.name, '이가')} ${j(lose.name, '을를')} 꺾었다!`);
    lose.morale = 0;
    damage(b, r, lose, Math.floor(lose.troops * 0.1), 0, BATTLE.duelCaptureBonus);
  };
  if (dHp <= 0) { rec.winner = 'a'; finish(a, d); }
  else if (aHp <= 0) { rec.winner = 'd'; finish(d, a); }
  else {
    b.log.unshift(`일기토: ${j(a.name, '과와')} ${j(d.name, '은는')} 승부를 내지 못했다`);
  }
  b.lastDuel = rec;
  checkEnd(b);
  return b;
}

/** AI: 가장 많이 되찾을 아군을 치료한다. 공격하는 편(attack)이 낫거나 되찾을 병사가 적으면 null */
export function aiHeal(b: BattleState, r: Rng, u: BattleUnit, attack: number): BattleState | null {
  if (!availableTactics(b, u).includes('heal')) return null;
  const list = tacticTargets(b, u, 'heal');
  if (!list.length) return null;
  const t = list.reduce((x, y) => (healAmount(u, y) > healAmount(u, x) ? y : x)), back = healAmount(u, t);
  return back >= HEAL.aiMin && back > attack ? castTactic(b, r, u.id, 'heal', t.id) : null;
}

/** AI 보조: 공격 대신 쓸 만한 계략이나 일기토가 있으면 실행한다. 아무것도 안 했으면 null */
export function aiSpecial(b: BattleState, r: Rng, u: BattleUnit): BattleState | null {
  // 일기토: 무력이 크게 앞서면 가끔 신청
  for (const t of duelTargets(b, u)) {
    if (u.war + duelHelpers(b, u, t).length * SETPIECE.helperWar >= t.war + 8 && acceptsDuel(u, t) && nextRandom(r) < 0.35) return duel(b, r, u.id, t.id);
  }
  // 계략: 지력이 높으면 성공 확률이 좋은 대상에게
  for (const id of availableTactics(b, u)) {
    if (id === 'heal') continue; // aiHeal이 따로 정한다
    if (id === 'rally') {
      const low = tacticTargets(b, u, id).find((t) => t.morale < 45);
      if (low) return castTactic(b, r, u.id, id, low.id);
      continue;
    }
    const cands = tacticTargets(b, u, id).filter((t) => tacticChance(b, u, id, t) >= 0.55);
    if (!cands.length) continue;
    const t = cands.reduce((x, y) => (y.troops > x.troops ? y : x));
    if (id === 'confuse' && t.confused > 0) continue;
    if (nextRandom(r) < 0.6) return castTactic(b, r, u.id, id, t.id);
  }
  return null;
}

export const enemiesLeft = (b: BattleState, side: 'attack' | 'defend') => alive(b, side).length;
