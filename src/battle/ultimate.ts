// 9단계 2차: 명장 필살기. 전투마다 한 번, 쓰면 그날 행동을 마친다 (단기 돌파류는 한 번 더 움직인다)
import { alive, checkEnd, earn, estimateDamage, hit, logBefore, targetsFrom } from './battle';
import { igniteUnder } from './river';
import { UNIT_INFO } from './rules';
import type { BattleState, BattleUnit } from './types';
import { ULT_KIND } from '../game/officers';
import { j } from '../game/josa';

type Rng = { seed: number };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const foes = (b: BattleState, u: BattleUnit) => alive(b, u.side === 'attack' ? 'defend' : 'attack');

export const canUltimate = (b: BattleState, u: BattleUnit) => !!u.ult && !u.ultUsed && !u.done && !u.routed && u.confused <= 0 && !b.result;

/** 필살기 대상 (대상 없이 쓰는 필살기는 빈 목록) */
export function ultTargets(b: BattleState, u: BattleUnit): BattleUnit[] {
  if (!u.ult) return [];
  switch (u.ult.kind) {
    case 'smash': return targetsFrom(b, u).filter((t) => dist(t, u) === 1);
    case 'charge': return targetsFrom(b, u);
    case 'volley': return foes(b, u).filter((t) => dist(t, u) <= Math.max(2, UNIT_INFO[u.type].range + 1) && dist(t, u) >= 1);
    case 'fire': return foes(b, u).filter((t) => dist(t, u) <= 3);
    default: return [];
  }
}
/** 대상 없이 쓰는 필살기가 지금 효과가 있는가 */
export function ultSelfUseful(b: BattleState, u: BattleUnit): boolean {
  if (!u.ult) return false;
  if (u.ult.kind === 'sweep') return foes(b, u).some((t) => dist(t, u) === 1);
  if (u.ult.kind === 'roar') return foes(b, u).some((t) => dist(t, u) <= 2);
  if (u.ult.kind === 'rally') return alive(b, u.side).some((t) => dist(t, u) <= 3 && (t.morale < 100 || t.confused > 0));
  return false;
}

export function castUltimate(b0: BattleState, r: Rng, unitId: string, targetId?: string): BattleState {
  const b = structuredClone(b0);
  const u = b.units.find((v) => v.id === unitId)!;
  if (!canUltimate(b, u)) return b0;
  const { name, kind } = u.ult!;
  const needs = ULT_KIND[kind].target === 'enemy';
  const t = needs ? b.units.find((v) => v.id === targetId) : undefined;
  if (needs && (!t || !ultTargets(b, u).some((x) => x.id === t.id))) return b0;
  if (!needs && !ultSelfUseful(b, u)) return b0;
  u.ultUsed = true;
  const head = `【필살기】 ${u.name}의 ${name}!`;
  let msg = head;
  const before = b.log.length;
  switch (kind) {
    case 'smash': case 'volley': case 'charge': {
      const rate = kind === 'smash' ? 2.2 : kind === 'volley' ? 2 : 1.6;
      const dmg = hit(b, r, u, t!, rate);
      msg += ` ${t!.name}에게 병사 ${dmg.toLocaleString()} 피해`;
      break;
    }
    case 'sweep': {
      const near = foes(b, u).filter((x) => dist(x, u) === 1);
      let total = 0;
      for (const x of near) total += hit(b, r, u, x, 1.3);
      msg += ` 둘레의 적 ${near.length}부대에 병사 ${total.toLocaleString()} 피해`;
      break;
    }
    case 'fire': {
      const area = foes(b, u).filter((x) => dist(x, t!) <= 1);
      const rate = 0.9 * (u.intelligence / 90);
      let total = 0;
      for (const x of area) {
        total += hit(b, r, u, x, x.id === t!.id ? rate * 1.4 : rate);
        if (!x.routed) x.morale = Math.max(1, x.morale - 10);
        if (u.side === 'defend') igniteUnder(b, x);
      }
      msg += ` 불길이 ${area.length}부대를 덮쳐 병사 ${total.toLocaleString()} 피해`;
      break;
    }
    case 'roar': {
      const near = foes(b, u).filter((x) => dist(x, u) <= 2);
      let stunned = 0;
      for (const x of near) {
        x.morale = Math.max(1, x.morale - 20);
        if (x.war < u.war || x.intelligence < u.intelligence - 10) { x.confused = Math.max(x.confused, 2); stunned++; }
      }
      msg += ` 적 ${near.length}부대의 사기가 꺾였다${stunned ? ` (${stunned}부대 혼란)` : ''}`;
      break;
    }
    case 'rally': {
      const near = alive(b, u.side).filter((x) => dist(x, u) <= 3);
      for (const x of near) { x.morale = Math.min(100, x.morale + 25); x.confused = 0; }
      msg += ` 아군 ${near.length}부대의 사기가 올랐다`;
      break;
    }
  }
  earn(u, 15, kind === 'fire' || kind === 'roar' || kind === 'rally' ? { intelligence: 2 } : { war: 2 });
  logBefore(b, before, msg);
  if (kind === 'charge' && !u.routed) {
    // 한 번 더: 이동과 행동을 되돌려 준다
    u.moved = false;
    u.done = false;
    b.log.unshift(`${j(u.name, '이가')} 적진을 뚫고 다시 움직인다`);
  } else {
    u.moved = true;
    u.done = true;
  }
  checkEnd(b);
  return b;
}

/** AI: 효과가 클 때 필살기를 쓴다. 쓸 만하지 않으면 null */
export function aiUltimate(b: BattleState, r: Rng, u: BattleUnit): BattleState | null {
  if (!canUltimate(b, u)) return null;
  const kind = u.ult!.kind;
  if (ULT_KIND[kind].target === 'enemy') {
    const ts = ultTargets(b, u);
    if (!ts.length) return null;
    const score = (t: BattleUnit) => (kind === 'fire' ? foes(b, u).filter((x) => dist(x, t) <= 1).length * 1000 : 0) + Math.min(t.troops, estimateDamage(b, u, t) * 2);
    const t = ts.reduce((a, c) => (score(c) > score(a) ? c : a));
    if (kind !== 'fire' && t.troops < 800) return null;
    return castUltimate(b, r, u.id, t.id);
  }
  if (kind === 'sweep' && foes(b, u).filter((x) => dist(x, u) === 1).length < 2) return null;
  if (kind === 'roar' && foes(b, u).filter((x) => dist(x, u) <= 2).length < 2) return null;
  if (kind === 'rally' && !alive(b, u.side).some((x) => dist(x, u) <= 3 && (x.morale < 55 || x.confused > 0))) return null;
  return castUltimate(b, r, u.id);
}
