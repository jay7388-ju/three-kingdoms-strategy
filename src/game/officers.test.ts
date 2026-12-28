import { describe, expect, it } from 'vitest';
import s189 from '../data/scenario-189.json';
import s207 from '../data/scenario-207.json';
import s208 from '../data/scenario-208.json';
import type { Scenario } from '../data/types';
import { createGame } from './state';
import { advanceMonth } from './turn';
import { aptitudeOf, FICTIONAL, officerGrade, ULTIMATES } from './officers';
import { suggestType } from './war';
import { createBattle, estimateDamage } from '../battle/battle';
import { castUltimate, ultTargets } from '../battle/ultimate';
import type { UnitType } from '../battle/types';

const scenarios = [s189, s207, s208] as unknown as Scenario[];

describe('장수 등급·적성', () => {
  it('합계로도, 한 분야로도 등급이 정해진다', () => {
    const g = createGame(scenarios[0], 1);
    const grade = (id: string) => officerGrade(g.officers.find((o) => o.id === id)!);
    expect(grade('zhangfei')).toBe('S'); // 무력 98
    expect(grade('lubu')).toBe('S');
    expect(grade('caocao')).toBe('S'); // 합계 440
    expect(grade('diaochan')).toBe('C'); // 매력은 '빼어난 분야'로 치지 않는다
    expect(grade('xiahoudun')).toBe('A');
  });

  it('가상 장수는 SS 2 · S 3 · A 4 · B 7 · C 6명이고 합계가 등급 범위 안이다', () => {
    const counts: Record<string, number> = {};
    for (const f of FICTIONAL) {
      const [leadership, war, intelligence, politics, charisma] = f.stats;
      const gr = officerGrade({ id: f.id, stats: { leadership, war, intelligence, politics, charisma } });
      counts[gr] = (counts[gr] ?? 0) + 1;
      const t = f.stats.reduce((a, b) => a + b, 0);
      const [lo, hi] = { SS: [443, 450], S: [400, 430], A: [360, 395], B: [310, 355], C: [260, 305] }[gr]!;
      expect(t, f.name).toBeGreaterThanOrEqual(lo);
      expect(t, f.name).toBeLessThanOrEqual(hi);
    }
    expect(counts).toEqual({ SS: 2, S: 3, A: 4, B: 7, C: 6 });
  });

  it('S 적성은 정해 둔 장수만, 적성이 높은 병종을 고른다', () => {
    const g = createGame(scenarios[1], 1);
    const by = (id: string) => g.officers.find((o) => o.id === id)!;
    expect(aptitudeOf(by('huangzhong')).archer).toBe('S');
    expect(suggestType(by('huangzhong'))).toBe('archer');
    expect(suggestType(by('machao'))).toBe('cavalry');
    for (const o of g.officers) {
      const a = aptitudeOf(o);
      if (Object.values(a).includes('S')) expect(o.apt || ['guanyu', 'zhangfei', 'zhaoyun', 'machao', 'lubu', 'zhangliao', 'gongsunzan', 'xiahouyuan', 'huangzhong', 'taishici', 'xuchu', 'dianwei', 'caoren', 'zhugeliang', 'gaoshun'].includes(o.id), o.name).toBeTruthy();
    }
  });
});

describe('SS급', () => {
  it('책사 주(여)와 무장 재(남) 둘뿐이고, 어느 이야기의 누구보다 합계가 높다', () => {
    for (const sc of scenarios) {
      const g = createGame(sc, 1);
      const all = [...g.officers, ...g.reserve!];
      const total = (o: (typeof all)[number]) => [...Object.values(o.stats), ...Object.values(o.itemBonus ?? {}).map((v) => -v)].reduce((a, b) => a + b, 0); // 보물은 뺀다
      const ss = all.filter((o) => officerGrade(o) === 'SS');
      expect(ss.map((o) => [o.name, !!o.female]).sort()).toEqual([['재', false], ['주', true]]);
      for (const o of all) if (!ss.includes(o)) expect(total(o), o.name).toBeLessThan(Math.min(...ss.map(total)));
    }
  });
});

describe('장수 수와 배치', () => {
  it.each(scenarios.map((s) => [s.startYear, s] as const))('%i년: 역사 장수와 가상 장수 합쳐 80~95명, id가 겹치지 않고 세력 장수는 자기 도시에 있다', (_, sc) => {
    const g = createGame(sc, 1);
    const all = [...g.officers, ...(g.reserve ?? []).filter((o) => o.fictional)]; // 시나리오의 젊은 인재(예비)는 빼고 센다
    expect(all.length).toBeGreaterThanOrEqual(80);
    expect(all.length).toBeLessThanOrEqual(95);
    expect(new Set(all.map((o) => o.id)).size).toBe(all.length);
    for (const o of g.officers) {
      const c = g.cities.find((x) => x.id === o.cityId);
      expect(c, `${o.name} ${o.cityId}`).toBeTruthy();
      if (o.forceId) expect(c!.forceId, o.name).toBe(o.forceId);
    }
  });

  it('가상 장수는 새 게임마다 자리가 바뀌고, 절반은 처음부터 숨어 있으며 S급은 한 명만 처음부터 있다', () => {
    const where = (seed: number) => {
      const g = createGame(scenarios[0], seed);
      const now = g.officers.filter((o) => o.fictional);
      const later = (g.reserve ?? []).filter((o) => o.fictional);
      expect(now.length).toBe(10);
      expect(later.length).toBe(12);
      expect(later.filter((o) => officerGrade(o) === 'SS').length).toBe(2); // SS급은 처음부터 있지 않다
      expect(now.every((o) => o.hidden && !o.forceId)).toBe(true);
      expect(now.filter((o) => officerGrade(o) === 'S').length).toBe(1);
      for (const o of later) { expect(o.debutYear).toBeGreaterThan(189); expect(o.debutYear).toBeLessThanOrEqual(193); expect(189 + (o.debutYear! - 189) - o.birthYear).toBeGreaterThanOrEqual(18); }
      // S급 셋은 서로 멀리
      const ss = [...now, ...later].filter((o) => officerGrade(o) === 'S').map((o) => g.cities.find((c) => c.id === o.cityId)!);
      for (let i = 0; i < 3; i++) for (let k = i + 1; k < 3; k++) expect(Math.hypot(ss[i].x - ss[k].x, ss[i].y - ss[k].y)).toBeGreaterThan(250);
      return [...now, ...later].map((o) => o.cityId).join();
    };
    expect(where(1)).not.toBe(where(2));
  });

  it('나중에 나오는 가상 장수는 정해진 해에 소문과 함께 숨은 재야로 나타난다', () => {
    let g = createGame(scenarios[0], 7);
    const s = (g.reserve ?? []).find((o) => o.fictional && officerGrade(o) === 'S')!;
    for (let i = 0; i < 12 * (s.debutYear! - 189) + 1 && !g.officers.some((x) => x.id === s.id); i++) g = { ...advanceMonth(g), battle: null, pendingAttacks: [], eventQueue: [], offers: [] };
    // 나온 바로 그달에 본다 (그 뒤로는 다른 세력이 찾아낼 수 있다)
    const o = g.officers.find((x) => x.id === s.id)!;
    expect(g.year).toBe(s.debutYear);
    expect(o.hidden).toBe(true);
    expect(o.debutYear).toBeUndefined();
    expect(g.log.some((l) => l.includes('기재가 숨어 있다'))).toBe(true);
  });

  it('필살기를 가진 장수가 어느 시나리오에든 있다', () => {
    const ids = new Set(scenarios.flatMap((sc) => { const g = createGame(sc, 1); return [...g.officers, ...(g.reserve ?? [])].map((o) => o.id); }));
    for (const id of Object.keys(ULTIMATES)) expect(ids.has(id), id).toBe(true);
  });
});

describe('적성·필살기 전투', () => {
  const unit = (name: string, type: UnitType, extra: object = {}) => ({ officerId: name, name, type, troops: 5000, leadership: 80, war: 85, intelligence: 70, training: 60, ...extra });
  const mk = (a: object[], d: object[]) => createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'y', cityDefense: 0, attackers: a as never, defenders: d as never });

  it('적성 S는 C보다 세다', () => {
    const b = mk([unit('S', 'spear', { apt: 'S' }), unit('C', 'spear', { apt: 'C' })], [unit('적', 'archer')]);
    const [s, c, foe] = b.units;
    expect(estimateDamage(b, s, foe)).toBeGreaterThan(estimateDamage(b, c, foe) * 1.2);
  });

  it('일격은 보통 공격의 2배가 넘고, 전투마다 한 번뿐이다', () => {
    const b = mk([unit('관', 'spear', { ult: { name: '청룡언월', kind: 'smash' } })], [unit('적', 'archer', { troops: 20000 })]);
    const [a, d] = b.units;
    a.x = 5; a.y = 5; d.x = 6; d.y = 5;
    expect(ultTargets(b, a).map((t) => t.id)).toEqual([d.id]);
    const n = estimateDamage(b, a, d);
    const after = castUltimate(b, { seed: 3 }, a.id, d.id);
    expect(20000 - after.units[1].troops).toBeGreaterThan(n * 1.9);
    expect(after.log[0]).toContain('【필살기】');
    const again = structuredClone(after); again.units[0].done = false; again.units[0].moved = false;
    expect(castUltimate(again, { seed: 4 }, a.id, d.id)).toBe(again);
  });

  it('돌파는 쓰고 나서 다시 움직이고, 호령은 아군 사기를 올린다', () => {
    const b = mk([unit('조', 'cavalry', { ult: { name: '단기 돌파', kind: 'charge' } }), unit('유', 'spear', { ult: { name: '인덕의 깃발', kind: 'rally' } })], [unit('적', 'archer', { troops: 20000 })]);
    const [a, r2, d] = b.units;
    a.x = 5; a.y = 5; d.x = 6; d.y = 5; r2.x = 4; r2.y = 5; a.morale = 40; r2.morale = 40;
    const c = castUltimate(b, { seed: 1 }, a.id, d.id);
    expect(c.units[0].done).toBe(false);
    expect(c.units[0].ultUsed).toBe(true);
    const r = castUltimate(c, { seed: 1 }, r2.id);
    expect(r.units[0].morale).toBeGreaterThanOrEqual(c.units[0].morale + 25 - 1);
    expect(r.units[1].done).toBe(true);
  });
});

describe('도시 위임', () => {
  it('맡긴 도시는 턴 종료 때 남은 장수에게 AI가 명령을 내리고, 빼앗기면 풀린다', async () => {
    const { runDelegated } = await import('./ai');
    const g0 = createGame(scenarios[0], 3, 'normal', 'caocao');
    const g = structuredClone(g0);
    const c = g.cities.find((x) => x.id === 'chenliu')!;
    c.delegated = true; c.gold = 5000;
    const ours = g.officers.filter((o) => o.cityId === 'chenliu' && o.forceId === 'caocao');
    g.acted = [ours[1].id]; // 직접 명령한 장수는 그대로
    const s = runDelegated(g);
    const acted = ours.filter((o) => s.acted.includes(o.id));
    expect(acted.length).toBeGreaterThanOrEqual(ours.length - 1); // 군주는 빠질 수 있다
    expect(s.log[0]).toContain('맡긴 도시');
    // 다른 도시는 건드리지 않는다
    expect(s.officers.filter((o) => o.forceId === 'caocao' && o.cityId !== 'chenliu' && s.acted.includes(o.id))).toHaveLength(0);
    const lost = structuredClone(s); lost.cities.find((x) => x.id === 'chenliu')!.forceId = 'dongzhuo';
    const { endTurn } = await import('./state');
    expect(endTurn(lost).cities.find((x) => x.id === 'chenliu')!.delegated).toBeUndefined();
  });
});
