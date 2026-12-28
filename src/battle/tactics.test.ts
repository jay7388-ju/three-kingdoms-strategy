import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { executePrisoner, persuadePrisoner, prisonersOf, releasePrisoner } from '../game/prisoners';
import { cityById, createGame, endTurn, officerById } from '../game/state';
import { resolveBattle, startExpedition } from '../game/war';
import { commandFor, createBattle, endBattleTurn, estimateDamage } from './battle';
import { BATTLE, HEAL } from './rules';
import { acceptsDuel, availableTactics, duel, estimateFire, healAmount, tacticChance, tacticTargets, castTactic } from './tactics';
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
    expect(availableTactics(b, b.units[1])).toEqual([]);
    expect(availableTactics(b, b.units[0])).toContain('fire');
    expect(tacticChance(b, b.units[0], 'fire', b.units[2])).toBeGreaterThan(0.8);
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

describe('책사', () => {
  const team = () => field([unit('책사', 'archer', { intelligence: 100 }), unit('무장', 'spear', { intelligence: 30 })], [unit('적', 'archer', { intelligence: 90 })]);
  it('곁의 다른 아군만 지휘하고, 멀거나 혼란에 빠지거나 결전이면 끊긴다', () => {
    const b = team(), [a, m, e] = b.units;
    expect(commandFor(b, m)).toMatchObject({ by: { id: a.id }, rate: 0.1 });
    expect(commandFor(b, a)).toBeNull();
    const led = estimateDamage(b, m, e), risk = tacticChance(b, e, 'fire', m);
    a.x = 9; // 네 칸 넘게 떨어졌다
    expect(commandFor(b, m)).toBeNull();
    expect(led / estimateDamage(b, m, e)).toBeCloseTo(1.1, 1);
    expect(tacticChance(b, e, 'fire', m) - risk).toBeGreaterThanOrEqual(0);
    a.x = 3;
    a.confused = 2;
    expect(commandFor(b, m)).toBeNull();
    a.confused = 0;
    b.setpiece = { id: 'hulao', help: '', title: '', attackerName: '', defenderName: '' };
    expect(commandFor(b, m)).toBeNull();
    expect(availableTactics(b, a)).not.toContain('heal');
  });
  it('책사 곁의 부대에는 적의 계략이 덜 통한다', () => {
    const b = team(), [a, m, e] = b.units;
    m.intelligence = 80;
    const near = tacticChance(b, e, 'fire', m);
    a.x = 9;
    expect(tacticChance(b, e, 'fire', m) - near).toBeCloseTo(0.1);
  });
  it('화계는 실패해도 피해의 일부가 들어간다', () => {
    let missed = 0;
    for (let seed = 1; seed < 30; seed++) {
      const b = field([unit('책사', 'archer', { intelligence: 60 })], [unit('적', 'spear', { intelligence: 95 })]);
      const after = castTactic(b, { seed }, 'attack-0', 'fire', 'defend-0');
      const loss = 5000 - after.units[1].troops, full = estimateFire(b, b.units[0], b.units[1]);
      if (!after.log[0].includes('크게 번지지 못해')) continue;
      missed++;
      expect(loss).toBeGreaterThan(full * BATTLE.fireMiss * 0.85);
      expect(loss).toBeLessThan(full * BATTLE.fireMiss * 1.15);
    }
    expect(missed).toBeGreaterThan(5);
  });
  it('치료는 잃은 병사의 일부를 되찾고, 정해진 횟수만 쓴다', () => {
    let b = team();
    expect(tacticTargets(b, b.units[0], 'heal')).toEqual([]); // 다친 부대가 없다
    b.units[1].troops = 1000;
    b.units[1].x = 6; // 세 칸은 멀다
    expect(tacticTargets(b, b.units[0], 'heal')).toEqual([]);
    b.units[1].x = 5;
    expect(tacticTargets(b, b.units[0], 'heal')).toHaveLength(1);
    expect(healAmount(b.units[0], b.units[1])).toBe(4000 * HEAL.high);
    for (let i = 0; i < HEAL.uses; i++) {
      const had = b.units[1].troops;
      b = castTactic(b, { seed: 1 }, 'attack-0', 'heal', 'attack-1');
      expect(b.units[1].troops).toBeGreaterThan(had);
      expect(b.units[1].troops).toBeLessThan(5000);
      b.units[0].done = false;
    }
    expect(castTactic(b, { seed: 1 }, 'attack-0', 'heal', 'attack-1')).toBe(b);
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
