import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { adviceFor } from './advice';
import { CITY_LEVELS, LEVEL_RULES, capsAt, cityCaps, cityLevel, dropLevel, maxCityLevel, promotion } from './cityLevel';
import { canCommand, runCommand } from './commands';
import { importSave } from './save';
import { cityById, createGame, endTurn, goldIncome, officersIn, playerForce, type GameState } from './state';
import { resolveBattle, startExpedition } from './war';

const start = () => createGame(SCENARIOS[0], 3, 'normal', 'caocao');
const home = (s: GameState) => cityById(s, 'chenliu');
const ripe = { agriculture: 450, commerce: 450, population: 200000, gold: 20000 };

describe('도시 레벨', () => {
  it('모든 이야기에서 시작 개발 수치가 레벨 상한 안이고, 시작 레벨이 최고 레벨을 넘지 않는다', () => {
    for (const sc of SCENARIOS) for (const c of createGame(sc, 1).cities) {
      const caps = cityCaps(c);
      expect(c.agriculture <= caps.agriculture && c.commerce <= caps.commerce, `${sc.id} ${c.name}`).toBe(true);
      expect(cityLevel(c), `${sc.id} ${c.name}`).toBeLessThanOrEqual(maxCityLevel(c));
    }
  });

  it('조건을 채우면 금을 내고 승격하고, 상한과 수입이 오른다', () => {
    const s = start(), c = home(s), o = officersIn(s, c.id)[0];
    expect(canCommand(s, o.id, 'promote')).toMatch(/농업.*이상/);
    Object.assign(c, ripe);
    expect(adviceFor(s).some((a) => a.id === 'promote-chenliu')).toBe(true);
    expect(canCommand(s, o.id, 'farm')).toMatch(/승격하면/);
    const r = runCommand(s, o.id, 'promote');
    expect(r.ok).toBe(true);
    const after = home(r.state);
    expect(cityLevel(after)).toBe(2);
    expect(after.gold).toBe(20000 - CITY_LEVELS[1].cost);
    expect(cityCaps(after).agriculture).toBeGreaterThan(450);
    expect(goldIncome(after)).toBeGreaterThan(goldIncome(c));
  });

  it('금이나 인구가 모자라거나 최고 레벨이면 승격할 수 없다', () => {
    const s = start(), c = home(s), o = officersIn(s, c.id)[0];
    Object.assign(c, ripe, { gold: 100 });
    expect(canCommand(s, o.id, 'promote')).toMatch(/금이 부족/);
    Object.assign(c, ripe, { population: 100000 });
    expect(canCommand(s, o.id, 'promote')).toMatch(/인구/);
    c.level = maxCityLevel(c);
    expect(promotion(c)).toBeNull();
    expect(canCommand(s, o.id, 'promote')).toMatch(/가장 높은/);
  });

  it('병종과 성의 단계는 도시 레벨이 되어야 올린다', () => {
    const s = start(), c = home(s), o = officersIn(s, c.id)[0];
    c.gold = 20000;
    expect(canCommand(s, o.id, 'upgrade', 'spear')).toMatch(/레벨 2/);
    expect(canCommand(s, o.id, 'fortify')).toMatch(/레벨 2/);
    c.level = 2;
    expect(canCommand(s, o.id, 'upgrade', 'spear')).toBeNull();
    expect(canCommand(s, o.id, 'fortify')).toBeNull();
    Object.assign(c, { tiers: { spear: 2 }, wallLevel: 2 });
    expect(canCommand(s, o.id, 'upgrade', 'spear')).toMatch(/레벨 3/);
    expect(canCommand(s, o.id, 'upgrade')).toBeNull(); // 기병·궁병은 아직 올릴 수 있다
    expect(canCommand(s, o.id, 'fortify')).toMatch(/레벨 3/);
  });

  it('싸워서 함락되면 한 레벨 떨어지고, 1년 안에는 다시 떨어지지 않는다', () => {
    let s = start();
    const c = home(s), foe = cityById(s, 'luoyang');
    Object.assign(c, { level: 3, agriculture: 700, commerce: 500, tiers: { spear: 3 } });
    foe.troops = 30000;
    const g = officersIn(s, foe.id).find((o) => o.forceId === foe.forceId)!;
    expect(c.neighbors).toContain(foe.id);
    s = startExpedition(s, foe.id, c.id, [{ officerId: g.id, type: 'spear', troops: 5000 }]);
    s = resolveBattle({ ...s, battle: { ...s.battle!, result: 'attackerWin' } });
    const t = home(s);
    expect(t).toMatchObject({ level: 2, agriculture: capsAt(t, 2).agriculture, commerce: 500, tiers: { spear: 3 } });
    expect(s.log.join()).toMatch(/도시 레벨 3 → 2/);
    expect(dropLevel(t, s.monthsPlayed + LEVEL_RULES.dropRest - 1)).toBeNull();
    expect(dropLevel(t, s.monthsPlayed + LEVEL_RULES.dropRest)).toBe(1);
    expect(dropLevel(t, 999)).toBeNull();
  });

  it('도성에 있는 장수는 달마다 충성이 오른다', () => {
    const s = start(), c = home(s), o = officersIn(s, c.id).find((x) => x.id !== playerForce(s).rulerId)!;
    o.loyalty = 70;
    c.level = 5;
    expect(endTurn(s).officers.find((x) => x.id === o.id)!.loyalty).toBe(71);
  });

  it('레벨이 없는 예전 저장도 열리고, 개발 수치는 그대로다', () => {
    const s = start();
    Object.assign(home(s), { agriculture: 700, commerce: 500 });
    Object.assign(cityById(s, 'pingyuan'), { agriculture: 990 });
    for (const c of s.cities) delete c.level;
    for (const version of [3, 4]) {
      const old = importSave(JSON.stringify({ version, savedAt: '', state: s }))!;
      expect(home(old)).toMatchObject({ level: 3, agriculture: 700 });
      expect(cityById(old, 'pingyuan')).toMatchObject({ level: 3, agriculture: 990 });
      expect(cityLevel(cityById(old, 'luoyang'))).toBe(4);
      expect(endTurn(old).cities.every((c) => c.level! >= 1)).toBe(true);
    }
  });
});
