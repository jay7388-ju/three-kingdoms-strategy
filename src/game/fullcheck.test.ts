// 전체 점검: 두 시나리오 × 난이도 × 여러 세력으로 오래 돌리며 상태가 어긋나지 않는지 본다
import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { cityCaps, maxCityLevel } from './cityLevel';
import { startNextPending } from './ai';
import { autoBattleKeepPlayer } from './autoplay';
import { ITEM_RULES } from './items';
import { createGame, isRuler, playerForce, type GameState } from './state';
import { advanceMonth, checkOutcome } from './turn';
import { resolveBattle } from './war';
import { resolveNotice } from './events';
import type { Difficulty } from './rules';

/** 한 달을 진행하고, 전투·알림은 자동으로 처리한다 */
function step(s: GameState): GameState {
  s = advanceMonth(s);
  // 알림의 답이 결전(적벽)을 열기도 하고, 결전이 뒷이야기 알림을 만들기도 한다
  for (let guard = 0; (s.battle || s.eventQueue?.length) && guard < 80; guard++) {
    if (!s.battle) { s = resolveNotice(s, 0); continue; }
    s = autoBattleKeepPlayer(s);
    s = resolveBattle(s);
    s = checkOutcome(s);
    if (!s.outcome) s = startNextPending(s);
  }
  return s;
}

function check(s: GameState, tag: string) {
  const at = `${tag} ${s.year}.${s.month}`;
  const cityIds = new Set(s.cities.map((c) => c.id));
  const forceIds = new Set(s.forces.map((f) => f.id));
  const officerIds = new Set<string>();
  for (const w of s.wars ?? []) {
    expect(cityIds.has(w.fromCityId) && cityIds.has(w.cityId), `${at} 전황 도시`).toBe(true);
    expect(forceIds.has(w.attackerForceId), `${at} 전황 공격 세력`).toBe(true);
    expect(w.attackerLoss >= 0 && w.attackerLoss <= w.attackerTroops && w.defenderLoss >= 0 && w.defenderLoss <= w.defenderTroops, `${at} 전황 피해`).toBe(true);
    expect(w.turn <= s.monthsPlayed, `${at} 전황 시점`).toBe(true);
  }
  expect((s.wars ?? []).length <= 60, `${at} 전황 개수`).toBe(true);
  for (const o of s.officers) {
    expect(officerIds.has(o.id), `${at} 장수 중복 ${o.id}`).toBe(false);
    officerIds.add(o.id);
    expect(cityIds.has(o.cityId), `${at} ${o.name} 도시`).toBe(true);
    if (o.forceId) expect(forceIds.has(o.forceId), `${at} ${o.name} 세력`).toBe(true);
    if (o.captiveOf) expect(forceIds.has(o.captiveOf), `${at} ${o.name} 포로`).toBe(true);
    for (const [k, v] of Object.entries(o.stats)) {
      const cap = 100 + ((o.itemBonus as Record<string, number> | undefined)?.[k] ?? 0);
      expect(Number.isFinite(v) && v >= 1 && v <= cap, `${at} ${o.name} ${k}=${v}`).toBe(true);
    }
    expect(o.level >= 1 && o.level <= 20, `${at} ${o.name} 레벨`).toBe(true);
    expect(o.loyalty >= 0 && o.loyalty <= 100, `${at} ${o.name} 충성 ${o.loyalty}`).toBe(true);
  }
  for (const c of s.cities) {
    for (const k of ['gold', 'food', 'troops', 'population', 'agriculture', 'commerce', 'defense', 'training'] as const) {
      expect(Number.isFinite(c[k]) && c[k] >= 0, `${at} ${c.name} ${k}=${c[k]}`).toBe(true);
    }
    const cap = cityCaps(c);
    expect(c.agriculture <= cap.agriculture && c.commerce <= cap.commerce, `${at} ${c.name} 개발 상한`).toBe(true);
    expect(c.training <= 100, `${at} ${c.name} 훈련`).toBe(true);
    if (c.forceId) expect(forceIds.has(c.forceId), `${at} ${c.name} 주인`).toBe(true);
    expect(c.level! >= 1 && c.level! <= maxCityLevel(c), `${at} ${c.name} 도시 레벨 ${c.level}`).toBe(true);
    // 9~10단계: 성 단계·파손·병종·병기·위임
    const lv = c.wallLevel ?? 1;
    expect(lv >= 1 && lv <= 3, `${at} ${c.name} 성 단계 ${lv}`).toBe(true);
    const dmg = c.fortDamage ?? 0;
    expect(dmg >= 0 && dmg <= 0.8 + 1e-9, `${at} ${c.name} 파손 ${dmg}`).toBe(true);
    for (const [k, v] of Object.entries(c.tiers ?? {})) expect(v! >= 1 && v! <= 3, `${at} ${c.name} ${k} 단계 ${v}`).toBe(true);
    for (const [k, v] of Object.entries(c.engines ?? {})) expect(Number.isInteger(v) && v! >= 0, `${at} ${c.name} ${k} ${v}`).toBe(true);
    if (c.delegated) expect(c.forceId, `${at} ${c.name} 위임인데 주인 없음`).toBe(playerForce(s).id);
  }
  for (const o of s.officers) {
    if (o.debutYear && o.forceId) expect(o.debutYear <= s.year, `${at} ${o.name} 등장 전에 세력에 있음`).toBe(true);
  }
  for (const f of s.forces) {
    if (!s.cities.some((c) => c.forceId === f.id)) continue;
    expect(isRuler(s, f.rulerId), `${at} ${f.name} 군주`).toBe(true);
  }
  const perOwner = new Map<string, number>();
  for (const it of s.items ?? []) {
    if (it.ownerId) {
      expect(officerIds.has(it.ownerId), `${at} ${it.name} 주인`).toBe(true);
      perOwner.set(it.ownerId, (perOwner.get(it.ownerId) ?? 0) + 1);
    } else expect(cityIds.has(it.cityId!), `${at} ${it.name} 숨은 곳`).toBe(true);
  }
  for (const [id, n] of perOwner) expect(n <= ITEM_RULES.maxPerOfficer, `${at} ${id} 보물 ${n}개`).toBe(true);
  for (const p of s.pacts ?? []) {
    expect(p.a !== p.b && forceIds.has(p.a) && forceIds.has(p.b), `${at} 조약`).toBe(true);
  }
}

describe('전체 점검', () => {
  for (const sc of SCENARIOS) {
    for (const diff of ['easy', 'normal', 'hard'] as Difficulty[]) {
      it(`${sc.title} · ${diff}: 10년 동안 상태가 어긋나지 않고, 저장했다 불러와도 이어진다`, () => {
        let s = createGame(sc, 7, diff);
        for (let m = 0; m < 120 && !s.outcome; m++) {
          s = step(s);
          check(s, `${sc.id}/${diff}`);
          if (m % 30 === 29) s = JSON.parse(JSON.stringify(s)) as GameState; // 저장·불러오기와 같은 과정
        }
      }, 120000);
    }
  }

  it('내 도시를 모두 AI에게 맡기고 8년 진행해도 문제가 없다', () => {
    for (const sc of SCENARIOS) {
      let s = createGame(sc, 23, 'normal');
      for (let m = 0; m < 96 && !s.outcome; m++) {
        s = { ...s, cities: s.cities.map((c) => (c.forceId === playerForce(s).id ? { ...c, delegated: true } : c)) };
        s = step(s);
        check(s, `${sc.id}/위임`);
      }
    }
  }, 180000);

  it('고를 수 있는 모든 세력으로 2년씩 진행해도 문제가 없다', () => {
    for (const sc of SCENARIOS) {
      for (const fid of sc.playable ?? []) {
        let s = createGame(sc, 11, 'normal', fid);
        for (let m = 0; m < 24 && !s.outcome; m++) {
          s = step(s);
          check(s, `${sc.id}/${fid}`);
        }
      }
    }
  }, 180000);
});
