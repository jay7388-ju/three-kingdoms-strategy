import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { executePrisoner, persuadePrisoner, prisonersOf, releasePrisoner } from '../game/prisoners';
import { cityById, createGame, endTurn, officerById } from '../game/state';
import { resolveBattle, startExpedition } from '../game/war';
import { createBattle, endBattleTurn } from './battle';
import { acceptsDuel, availableTactics, duel, tacticChance, castTactic } from './tactics';
import type { UnitType } from './types';

const scenario = scenarioData as Scenario;
const unit = (name: string, type: UnitType, o: Partial<{ war: number; intelligence: number; troops: number }> = {}) => ({
  officerId: name, name, type, troops: o.troops ?? 5000, leadership: 70, war: o.war ?? 70, intelligence: o.intelligence ?? 50, training: 60,
});
const field = (a: ReturnType<typeof unit>[], d: ReturnType<typeof unit>[]) => {
  const b = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'y', cityDefense: 0, attackers: a, defenders: d });
  b.units.forEach((u, i) => { u.x = 3 + i; u.y = 3; });
  return b;
};

describe('계략', () => {
  it('지력이 낮으면 계략을 못 쓰고, 지력 차이가 성공률을 정한다', () => {
    const b = field([unit('책사', 'archer', { intelligence: 95 }), unit('무장', 'spear', { intelligence: 30 })], [unit('적', 'spear', { intelligence: 40 })]);
    expect(availableTactics(b.units[1])).toEqual([]);
    expect(availableTactics(b.units[0])).toContain('fire');
    expect(tacticChance(b.units[0], 'fire', b.units[2])).toBeGreaterThan(0.8);
  });
  it('화계는 병력을 깎고, 혼란에 빠진 부대는 이틀 동안 못 움직인다', () => {
    let hits = 0;
    for (let seed = 1; seed < 20; seed++) {
      const b = field([unit('책사', 'archer', { intelligence: 95 })], [unit('적', 'spear', { intelligence: 30 })]);
      const after = castTactic(b, { seed }, 'attack-0', 'fire', 'defend-0');
      if (after.units[1].troops < 5000) hits++;
    }
    expect(hits).toBeGreaterThan(12);
    let b = field([unit('책사', 'archer', { intelligence: 99 })], [unit('적', 'spear', { intelligence: 10 })]);
    b = castTactic(b, { seed: 2 }, 'attack-0', 'confuse', 'defend-0');
    expect(b.units[1].confused).toBeGreaterThan(0);
    const r = { seed: 5 };
    b = endBattleTurn(b, r, 'attack');
    expect(b.units[1].done).toBe(true);
    b = endBattleTurn(b, r, 'attack');
    expect(b.units[1].done).toBe(true);
    b = endBattleTurn(b, r, 'attack');
    expect(b.units[1].confused).toBe(0);
  });
});

describe('일기토', () => {
  it('무력이 크게 밀리면 피하고, 받으면 승패가 난다', () => {
    const b = field([unit('여포', 'cavalry', { war: 100 })], [unit('약졸', 'spear', { war: 40 }), unit('맹장', 'spear', { war: 92 })]);
    expect(acceptsDuel(b.units[0], b.units[1])).toBe(false);
    b.units[2].x = 3; b.units[2].y = 4; // 여포 옆
    b.units[1].x = 10;
    let wins = 0;
    for (let seed = 1; seed < 30; seed++) {
      const after = duel(b, { seed }, 'attack-0', 'defend-1');
      expect(after.lastDuel).not.toBeNull();
      if (after.lastDuel!.winner === 'a') wins++;
    }
    expect(wins).toBeGreaterThan(10); // 무력 100이 92보다 자주 이긴다
  });
});

describe('포로', () => {
  const capturedGame = () => {
    let s = createGame(scenario, 4);
    s = startExpedition(s, 'chenliu', 'luoyang', [{ officerId: 'caocao', type: 'spear', troops: 5000 }]);
    s.battle!.captured.push({ officerId: 'lubu', bySide: 'attack' }, { officerId: 'dongzhuo', bySide: 'attack' });
    s.battle!.result = 'attackerWin';
    return resolveBattle(s);
  };
  it('이기면 포로를 데려오고, 군주는 탈출한다', () => {
    const s = capturedGame();
    expect(prisonersOf(s, 'caocao').map((o) => o.id)).toEqual(['lubu']);
    expect(officerById(s, 'dongzhuo').captiveOf).toBeUndefined();
    expect(cityById(s, 'luoyang').forceId).toBe('caocao');
  });
  it('등용하거나, 석방하면 자기 세력으로 돌아가고, 처형하면 사라진다', () => {
    const s = capturedGame();
    const r = persuadePrisoner(s, 'lubu');
    const lubu = officerById(r.state, 'lubu');
    if (r.ok) expect(lubu.forceId).toBe('caocao');
    else expect(lubu.captiveRefused).toBe(true);
    const rel = releasePrisoner(s, 'lubu');
    expect(officerById(rel, 'lubu').captiveOf).toBeUndefined();
    expect(cityById(rel, officerById(rel, 'lubu').cityId).forceId).toBe('dongzhuo');
    const ex = executePrisoner(s, 'lubu');
    expect(ex.officers.some((o) => o.id === 'lubu')).toBe(false);
    // 포로는 명령 대상도, 월말 이탈 대상도 아니다
    const next = endTurn(s);
    expect(officerById(next, 'lubu').captiveOf).toBe('caocao');
  });
});
