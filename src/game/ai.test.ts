import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { runAiForces } from './ai';
import { createGame, playerForce } from './state';
import { advanceMonth, checkOutcome } from './turn';

const scenario = scenarioData as Scenario;

/** 플레이어는 아무것도 하지 않고, 방어 전투는 자동으로 넘긴다 */
function idleYears(seed: number, months: number) {
  let s = createGame(scenario, seed);
  const owners: Record<string, number>[] = [];
  let defended = 0;
  for (let m = 0; m < months && !s.outcome; m++) {
    s = advanceMonth(s);
    while (s.battle) {
      defended++;
      s.battle.result = 'defenderWin'; // 플레이어가 막아냈다고 치고 넘긴다
      s = { ...s };
      s = resolveAndNext(s);
    }
    if (m % 12 === 11) {
      const count: Record<string, number> = {};
      for (const c of s.cities) count[c.forceId ?? '-'] = (count[c.forceId ?? '-'] ?? 0) + 1;
      owners.push(count);
    }
  }
  return { s, owners, defended };
}

import { resolveBattle } from './war';
import { startNextPending } from './ai';
const resolveAndNext = (s: ReturnType<typeof createGame>) => startNextPending(checkOutcome(resolveBattle(s)));

describe('AI 세력', () => {
  it('한 달 동안 AI 장수들이 명령을 수행한다', () => {
    const s = runAiForces(createGame(scenario, 1));
    const aiOfficers = s.officers.filter((o) => o.forceId && o.forceId !== playerForce(s).id);
    const acted = aiOfficers.filter((o) => s.acted.includes(o.id)).length;
    expect(acted).toBeGreaterThan(aiOfficers.length * 0.7);
  });
  it('플레이어가 가만히 있어도 10년 동안 영토가 바뀌고, 수치가 망가지지 않는다', () => {
    const { s, owners, defended } = idleYears(11, 120);
    const changed = s.cities.filter((c, i) => c.forceId !== scenario.cities[i].forceId).length;
    console.log('10년 뒤 도시 주인', owners.at(-1), '바뀐 도시', changed, '플레이어 방어전', defended);
    expect(changed).toBeGreaterThan(5);
    for (const c of s.cities) {
      expect(c.troops).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(c.gold)).toBe(true);
    }
    for (const o of s.officers) expect(s.cities.some((c) => c.id === o.cityId)).toBe(true);
  }, 120000);
});
