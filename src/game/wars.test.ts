import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { createGame, playerForce } from './state';
import { advanceMonth } from './turn';

describe('전황 기록', () => {
  it('AI 세력끼리 싸우면 공격군·수비군·병력·피해·결과가 남는다', () => {
    let s = createGame(scenarioData as Scenario, 7);
    const me = playerForce(s).id;
    const aiWar = () => (s.wars ?? []).find((w) => w.attackerForceId !== me && w.defenderForceId !== me);
    for (let i = 0; i < 24 && !aiWar(); i++) {
      s = advanceMonth(s);
      s = { ...s, battle: null, pendingAttacks: [] };
    }
    const w = aiWar()!;
    expect(w).toBeTruthy();
    expect(w.attackerTroops).toBeGreaterThan(0);
    expect(w.defenderTroops).toBeGreaterThan(0);
    expect(w.attackerLoss).toBeLessThanOrEqual(w.attackerTroops);
    expect(w.attackerGeneral.length).toBeGreaterThan(0);
    expect(w.year * 12 + w.month).toBeLessThanOrEqual(s.year * 12 + s.month);
  });
});
