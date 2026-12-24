import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { runDelegated } from './ai';
import { delegationEndedMessage, FOCUSES, setDelegation, setFocus, type Focus } from './delegation';
import { cityById, createGame, endTurn } from './state';

const start = () => createGame(SCENARIOS[0], 3, 'normal', 'caocao');

describe('맡기는 기간', () => {
  it('고른 달 수만큼 맡긴 뒤 직접 통치로 돌아오고 알려 준다', () => {
    let s = setDelegation(start(), 'chenliu', 3);
    for (const left of [2, 1]) {
      const next = endTurn(s);
      expect(cityById(next, 'chenliu').delegated).toBe(left);
      expect(delegationEndedMessage(s, next)).toBeNull();
      s = next;
    }
    const done = endTurn(s);
    expect(cityById(done, 'chenliu').delegated).toBeUndefined();
    expect(delegationEndedMessage(s, done)).toContain('진류');
    expect(done.log.some((l) => l.includes('진류') && l.includes('직접 통치'))).toBe(true);
  });

  it('「계속」(예전 저장 포함)은 저절로 끝나지 않는다', () => {
    let s = setDelegation(start(), 'chenliu', true);
    for (let i = 0; i < 15; i++) s = endTurn(s);
    expect(cityById(s, 'chenliu').delegated).toBe(true);
  });

  it('도중에 풀거나 기간을 새로 정할 수 있다', () => {
    const s = endTurn(setDelegation(start(), 'chenliu', 3));
    expect(cityById(setDelegation(s, 'chenliu', 6), 'chenliu').delegated).toBe(6);
    expect(cityById(setDelegation(s, 'chenliu', null), 'chenliu').delegated).toBeUndefined();
  });

  it('빼앗긴 도시는 기간이 끝났다고 알리지 않는다', () => {
    const s = setDelegation(start(), 'chenliu', 1);
    const lost = { ...s, cities: s.cities.map((c) => (c.id === 'chenliu' ? { ...c, forceId: 'dongzhuo' } : c)) };
    const next = endTurn(lost);
    expect(cityById(next, 'chenliu').delegated).toBeUndefined();
    expect(delegationEndedMessage(s, next)).toBeNull();
    expect(next.log.some((l) => l.includes('직접 통치'))).toBe(false);
  });
});

describe('중점', () => {
  /** 1년 동안 맡긴 뒤의 진류와 기록 */
  const year = (focus: Focus) => {
    let s = setFocus(setDelegation(start(), 'chenliu', true), 'chenliu', focus);
    let log = '';
    for (let i = 0; i < 12; i++) {
      s = structuredClone(s);
      Object.assign(cityById(s, 'chenliu'), { gold: 3000, food: 200000 });
      s = { ...s, log: [] };
      s = runDelegated(s);
      log += s.log.join('\n');
      s = endTurn(s);
    }
    return { city: cityById(s, 'chenliu'), log };
  };

  it('고른 일을 골고루 할 때보다 더 많이 한다', () => {
    const base = year(null);
    expect(year('farm').city.agriculture).toBeGreaterThan(base.city.agriculture);
    expect(year('trade').city.commerce).toBeGreaterThan(base.city.commerce);
    expect(year('wall').city.defense).toBeGreaterThan(base.city.defense);
    const army = year('troops').city;
    expect(army.troops * army.training).toBeGreaterThan(base.city.troops * base.city.training);
    const searches = (log: string) => log.split('탐색').length;
    expect(searches(year('talent').log)).toBeGreaterThan(searches(base.log));
  });

  it('병량이 급하면 중점보다 농업이 먼저다', () => {
    const s = structuredClone(setFocus(setDelegation(start(), 'chenliu', 3), 'chenliu', 'wall'));
    const c = cityById(s, 'chenliu');
    Object.assign(c, { gold: 3000, food: 0, troops: 20000 });
    const next = cityById(runDelegated(s), 'chenliu');
    expect(next.agriculture).toBeGreaterThan(c.agriculture);
    expect(next.defense).toBe(c.defense);
  });

  it('어떤 중점이든 5년을 맡겨도 수치가 망가지지 않는다', () => {
    for (const f of FOCUSES) {
      let s = start();
      for (const c of s.cities.filter((x) => x.forceId === 'caocao')) s = setFocus(setDelegation(s, c.id, true), c.id, f.id);
      for (let i = 0; i < 60; i++) s = endTurn(runDelegated(s));
      for (const c of s.cities.filter((x) => x.forceId === 'caocao')) {
        expect(c.gold, f.name).toBeGreaterThanOrEqual(0);
        expect(c.troops, f.name).toBeGreaterThan(0);
        expect(c.population, f.name).toBeGreaterThan(20000);
      }
    }
  });
});
