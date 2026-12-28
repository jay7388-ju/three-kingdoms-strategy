import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { terrainProfile } from '../data/terrain';
import { resolveNotice } from '../game/events';
import { maxCityLevel, towerCount, towerCountAt } from '../game/cityLevel';
import { createSolo } from '../game/solo';
import { alive, attackStructure, createBattle, distanceField, endBattleTurn, fireTowers, inTowerRange, runAI, structureHp, structuresFrom, tileAt } from './battle';
import { choosePlan, orderFor, PLAN_INFO } from './stance';
import type { BattleState, DefensePlan, UnitType } from './types';

const unit = (type: UnitType, troops = 5000, war = 70, intelligence = 60) => ({ officerId: null, name: type, type, troops, leadership: 70, war, intelligence, training: 60 });
const battle = (cityId: string, troops: number, guards = [unit('spear'), unit('cavalry'), unit('archer'), unit('spear')], towers = 0) => {
  const c = SCENARIOS[0].cities.find((x) => x.id === cityId)!;
  return createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId, cityDefense: 300, profile: terrainProfile(c.x, c.y),
    attackers: [unit('spear', troops), unit('archer', troops), unit('cavalry', troops), unit('spear', troops)], defenders: guards, fort: { level: 1, gate: 320, wall: 500, damage: 0, towers } });
};
const far = (b: BattleState, u: { x: number; y: number }) => Math.abs(u.x - b.keep.x) + Math.abs(u.y - b.keep.y);
const planned = (b0: BattleState, seed: number) => { const b = structuredClone(b0); choosePlan(b, { seed }); return b; };
/** 그 방침이 나올 때까지 도시와 씨앗을 바꿔 본다 */
const withPlan = (want: DefensePlan, troops = 5000) => {
  for (const c of SCENARIOS[0].cities) for (let seed = 1; seed <= 30; seed++) {
    const b = planned(battle(c.id, troops), seed * 7919);
    if (b.defense!.plan === want) return b;
  }
  throw new Error(`${want} 방침이 나오지 않는다`);
};

describe('수비군의 방침', () => {
  it('비슷한 병력이면 여러 방침이 고루 나오고, 크게 밀리면 농성이 가장 많다', () => {
    const count = (troops: number) => {
      const n: Record<string, number> = {};
      for (const c of SCENARIOS[0].cities) for (let s = 1; s <= 8; s++) { const p = planned(battle(c.id, troops), s * 104729).defense!.plan; n[p] = (n[p] ?? 0) + 1; }
      return n;
    };
    const even = count(5000), weak = count(12000);
    expect(Object.keys(even).sort()).toEqual(['ambush', 'castle', 'choke', 'field', 'raid']);
    expect(Math.max(...Object.values(even))).toBeLessThan(36 * 8 * 0.6);
    expect(weak.field ?? 0).toBe(0);
    expect(weak.castle).toBe(Math.max(...Object.values(weak)));
  });

  it('성 밖 자리는 서로 겹치지 않고, 본성의 부대는 남는다', () => {
    for (const plan of ['field', 'choke', 'ambush', 'raid'] as const) {
      const b = withPlan(plan);
      const posts = Object.entries(b.defense!.posts);
      expect(posts.length, plan).toBeGreaterThan(0);
      expect(new Set(posts.map(([, p]) => `${p.x},${p.y}`)).size, plan).toBe(posts.length);
      const keeper = b.units.find((u) => u.side === 'defend' && far(b, u) === 0)!;
      expect(b.defense!.posts[keeper.id], plan).toBeUndefined();
    }
  });

  it('출성하면 며칠 안에 성에서 멀리 나와 싸운다', () => {
    let b = withPlan('field'), most = 0;
    const r = { seed: 5 };
    for (let i = 0; i < 6 && !b.result; i++) { b = runAI(b, r, 'attack'); if (!b.result) b = endBattleTurn(b, r, 'attack'); most = Math.max(most, ...alive(b, 'defend').map((u) => far(b, u))); }
    expect(most).toBeGreaterThan(5);
  });

  it('매복은 적이 다가올 때까지 알리지 않는다', () => {
    const b0 = withPlan('ambush');
    expect(b0.log.join()).not.toContain(PLAN_INFO.ambush.name);
    const b = structuredClone(b0), [id, p] = Object.entries(b.defense!.posts)[0];
    Object.assign(b.units.find((u) => u.id === id)!, p);
    Object.assign(b.units[0], { x: p.x - 2, y: p.y });
    const n = runAI(b, { seed: 1 }, 'defend');
    expect(n.defense!.sprung).toBe(true);
    expect(n.log.join()).toContain('【수비】');
  });

  it('크게 밀리면 성으로 물러나고, 지친 부대는 혼자 돌아온다', () => {
    const b = withPlan('field');
    const id = Object.keys(b.defense!.posts)[0], u = b.units.find((v) => v.id === id)!;
    expect(orderFor(b, u)).not.toBeNull();
    expect(orderFor(b, { ...u, troops: u.maxTroops * 0.3 })).toBeNull();
    for (const v of alive(b, 'defend')) v.troops = 2000;
    // 멀리 나가 있던 부대가 성 쪽으로 걸어온다
    Object.assign(u, { x: 9, y: b.keep.y });
    b.tiles.forEach((t, i) => { if (t !== 'wall' && t !== 'gate' && t !== 'keep' && t !== 'castle') b.tiles[i] = 'plain'; });
    b.units.filter((v) => v.side === 'attack').forEach((v, i) => Object.assign(v, { x: 0, y: i }));
    const n = runAI(b, { seed: 1 }, 'defend');
    expect(n.defense!.plan).toBe('castle');
    expect(far(n, n.units.find((v) => v.id === id)!)).toBeLessThan(far(b, u));
  });

  it('농성하다 크게 앞서면 성을 나와 몰아친다', () => {
    const b = withPlan('castle');
    for (const v of alive(b, 'attack')) v.troops = 1500;
    const n = runAI(b, { seed: 1 }, 'defend');
    expect(n.defense!.plan).toBe('chase');
  });

  it('혼자 지키면 성을 비우지 않고, 싸우던 중에 맡으면 농성한다', () => {
    for (let s = 1; s < 20; s++) expect(planned(battle('ye', 3000, [unit('cavalry')]), s * 7919).defense!.plan).toBe('castle');
    expect(planned({ ...battle('ye', 3000), day: 4 }, 1).defense!.plan).toBe('castle');
  });

  it('결전에는 방침도 궁병탑도 없다', () => {
    let s = createSolo('hulao', 'dongzhuo', 'normal', { seed: 3 });
    for (let i = 0; i < 9 && s.eventQueue?.length; i++) s = resolveNotice(s, s.eventQueue[0].options ? 0 : undefined);
    expect(s.battle!.setpiece).toBeDefined();
    expect(s.battle!.fort?.towers).toBeUndefined();
    expect(runAI(s.battle!, { seed: 1 }, 'defend').defense).toBeUndefined();
  });
});

describe('궁병탑', () => {
  const guards = () => [unit('spear'), unit('cavalry'), unit('archer'), unit('spear')];
  /** 공격군 첫 부대만 첫 탑에서 n칸 왼쪽에, 나머지는 멀리 */
  const facing = (n: number, towers = 1) => {
    const b = battle('ye', 5000, guards(), towers), at = b.fort!.towers![0].at;
    b.units.filter((u) => u.side === 'attack').forEach((u, i) => Object.assign(u, i ? { x: 0, y: i } : { x: (at % b.width) - n, y: Math.floor(at / b.width) }));
    return b;
  };

  it('수만큼 성벽 모서리 바로 바깥에 선다. 어느 도시든 성문과 본성으로 가는 길은 막지 않는다', () => {
    for (const c of SCENARIOS[0].cities) for (let n = 0; n <= towerCountAt(maxCityLevel(c)); n++) {
      const b = battle(c.id, 5000, guards(), n), open = battle(c.id, 5000);
      expect(b.fort!.towers!.length).toBe(n);
      for (const { at } of b.fort!.towers!) {
        const x = at % b.width, y = Math.floor(at / b.width);
        expect(tileAt(b, x, y)).toBe('tower');
        expect([[1, 1], [1, -1], [-1, 1], [-1, -1]].filter(([dx, dy]) => tileAt(b, x + dx, y + dy) === 'wall').length, `${c.name} ${n}`).toBe(1);
      }
      for (const type of ['spear', 'cavalry', 'catapult'] as const) for (const side of ['attack', 'defend'] as const) {
        const now = distanceField(b, b.keep, type, side), was = distanceField(open, open.keep, type, side);
        b.tiles.forEach((t, i) => { if (t !== 'tower') expect(Number.isFinite(now[i]), `${c.name} ${n} ${type} ${side} ${i % b.width},${Math.floor(i / b.width)}`).toBe(Number.isFinite(was[i])); });
      }
    }
  });

  it('4칸 안의 적을 하루 한 번 쏜다. 바로 옆에 붙어도 맞는다', () => {
    for (const [n, hit] of [[1, true], [4, true], [5, false]] as const) {
      const b0 = facing(n), b = fireTowers(b0, { seed: 1 });
      expect(inTowerRange(b0, b0.units[0].x, b0.units[0].y)).toBe(hit);
      expect(b.units[0].troops < 5000, `${n}칸`).toBe(hit);
      expect(fireTowers(b, { seed: 1 })).toBe(b);
    }
  });

  it('탑마다 따로 쏜다', () => {
    const b = facing(1, 2);
    Object.assign(b.units[0], { x: b.units[0].x + 1, y: b.units[0].y + 3 }); // 문 앞: 두 탑이 모두 닿는 자리
    expect(fireTowers(b, { seed: 1 }).log.filter((l) => l.startsWith('궁병탑')).length).toBe(2);
  });

  it('치면 무너지고, 그 칸은 지나갈 수 있는 땅이 되며 더 쏘지 않는다', () => {
    let b = facing(1);
    const { at } = b.fort!.towers![0], x = at % b.width, y = Math.floor(at / b.width), r = { seed: 1 };
    let hits = 0;
    for (; b.fort!.towers![0].hp > 0 && hits < 30; hits++) {
      const t = structuresFrom(b, b.units[0]).find((v) => v.i === at)!;
      expect(t.kind).toBe('tower');
      expect(structureHp(b, t)).toBe(b.fort!.towers![0].hp);
      b = attackStructure({ ...b, units: b.units.map((u) => ({ ...u, done: false, moved: false })) }, r, b.units[0].id, x, y);
    }
    expect(hits).toBeGreaterThan(2);
    expect(hits).toBeLessThan(30);
    expect(tileAt(b, x, y)).toBe('plain');
    expect(fireTowers(b, { seed: 1 })).toBe(b);
  });

  it('사람이 지킬 때도 하루를 마치면 한 번만 쏜다', () => {
    const shots = (b: BattleState) => b.log.filter((l) => l.startsWith('궁병탑')).length;
    expect(shots(endBattleTurn(facing(3), { seed: 1 }, 'defend'))).toBe(1);
    const auto = runAI(facing(3), { seed: 1 }, 'defend');
    expect(shots(endBattleTurn(auto, { seed: 1 }, 'defend'))).toBe(1);
  });

  it('탑의 수는 도시 레벨을 따른다: 1레벨 0개, 2레벨 1개, 3레벨 2개', () => {
    const c = SCENARIOS[0].cities[0];
    expect([1, 2, 3, 4, 5].map((level) => towerCount({ ...c, level }))).toEqual([0, 1, 2, 3, 4]);
  });
});
