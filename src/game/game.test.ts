import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { canCommand, recruitChance, recruitTargets, runCommand } from './commands';
import { RULES } from './rules';
import { cityById, createGame, endTurn, officerById } from './state';

const scenario = scenarioData as Scenario;
const fresh = (seed = 1) => createGame(scenario, seed);

describe('시나리오 데이터', () => {
  it('도로는 양방향이고 모든 장수는 있는 도시에 있다', () => {
    const ids = new Set(scenario.cities.map((c) => c.id));
    for (const c of scenario.cities) {
      for (const n of c.neighbors) {
        expect(ids.has(n)).toBe(true);
        expect(scenario.cities.find((x) => x.id === n)!.neighbors).toContain(c.id);
      }
    }
    for (const o of scenario.officers) expect(ids.has(o.cityId)).toBe(true);
  });
  it('군주는 자기 세력에 있다', () => {
    for (const f of scenario.forces) expect(scenario.officers.find((o) => o.id === f.rulerId)!.forceId).toBe(f.id);
  });
});

describe('내정 명령', () => {
  it('농업 개발은 금을 쓰고 농업을 올리며, 한 달에 한 번만 된다', () => {
    const s = fresh();
    const before = cityById(s, 'chenliu');
    const r = runCommand(s, 'caocao', 'farm');
    expect(r.ok).toBe(true);
    const after = cityById(r.state, 'chenliu');
    expect(after.gold).toBe(before.gold - RULES.devCost);
    expect(after.agriculture).toBeGreaterThan(before.agriculture);
    expect(cityById(s, 'chenliu').agriculture).toBe(before.agriculture); // 원래 상태는 그대로
    expect(canCommand(r.state, 'caocao', 'trade')).not.toBeNull();
    expect(canCommand(endTurn(r.state), 'caocao', 'trade')).toBeNull();
  });
  it('징병은 병력을 늘리고 인구와 훈련도를 줄인다', () => {
    const s = fresh();
    const c0 = cityById(s, 'chenliu');
    const c1 = cityById(runCommand(s, 'caoren', 'draft').state, 'chenliu');
    expect(c1.troops).toBeGreaterThan(c0.troops);
    expect(c1.population).toBe(c0.population - (c1.troops - c0.troops));
    expect(c1.training).toBeLessThan(c0.training);
  });
  it('남의 장수나 금이 없을 때는 명령할 수 없다', () => {
    const s = fresh();
    expect(canCommand(s, 'zhaoyun', 'farm')).not.toBeNull(); // 재야
    cityById(s, 'chenliu').gold = 10;
    expect(canCommand(s, 'caocao', 'farm')).toMatch(/금이 부족/);
    expect(canCommand(s, 'caocao', 'train')).toBeNull();
  });
});

describe('인사', () => {
  it('탐색을 거듭하면 숨은 인재를 찾고, 등용할 수 있다', () => {
    let s = fresh(3);
    // 순욱(허창 재야)을 진류 장수가 찾도록 조조를 허창으로 옮겨 시험
    const c = cityById(s, 'xuchang');
    c.forceId = 'caocao';
    officerById(s, 'caocao').cityId = 'xuchang';
    for (let i = 0; i < 20 && officerById(s, 'xunyu').hidden; i++) {
      s = endTurn(runCommand(s, 'caocao', 'search').state);
    }
    expect(officerById(s, 'xunyu').hidden).toBe(false);
    for (let i = 0; i < 30 && !officerById(s, 'xunyu').forceId; i++) {
      s = endTurn(runCommand(s, 'caocao', 'recruit', 'xunyu').state);
    }
    expect(officerById(s, 'xunyu').forceId).toBe('caocao');
  });
  it('이웃 도시의 재야 장수도 등용할 수 있고, 성공률은 조금 낮으며, 합류하면 설득한 장수의 도시로 온다', () => {
    let s = fresh(3);
    const caocao = officerById(s, 'caocao');
    const xunyu = officerById(s, 'xunyu'); // 주인이 다른 이웃 허창에 숨어 있다
    expect(cityById(s, 'chenliu').neighbors).toContain(xunyu.cityId);
    expect(runCommand(s, 'caocao', 'recruit', 'xunyu').ok).toBe(false); // 아직 못 찾은 사람
    xunyu.hidden = false;
    expect(recruitTargets(s, cityById(s, 'chenliu')).map((o) => o.id)).toContain('xunyu');
    const far = recruitChance(s, caocao, xunyu);
    expect(recruitChance(s, caocao, { ...xunyu, cityId: 'chenliu' }) - far).toBeCloseTo(RULES.recruitFarPenalty);
    for (let i = 0; i < 30 && !officerById(s, 'xunyu').forceId; i++) {
      s = { ...runCommand(s, 'caocao', 'recruit', 'xunyu').state, acted: [] };
    }
    expect(officerById(s, 'xunyu')).toMatchObject({ forceId: 'caocao', cityId: 'chenliu' });
  });
  it('이웃하지 않은 도시의 재야 장수는 등용할 수 없다', () => {
    const s = fresh();
    const t = officerById(s, 'xunyu');
    t.hidden = false;
    t.cityId = s.cities.find((c) => c.id !== 'chenliu' && !c.neighbors.includes('chenliu'))!.id;
    const r = runCommand(s, 'caocao', 'recruit', 'xunyu');
    expect(r.ok).toBe(false);
    expect(r.state).toBe(s);
  });
  it('이동은 이웃한 아군 도시로만 된다', () => {
    const s = fresh();
    expect(runCommand(s, 'caoren', 'move', 'luoyang').ok).toBe(false);
    const own = cityById(s, 'xuchang');
    own.forceId = 'caocao';
    const r = runCommand(s, 'caoren', 'move', 'xuchang');
    expect(r.ok).toBe(true);
    expect(officerById(r.state, 'caoren').cityId).toBe('xuchang');
  });
  it('포상은 충성도를 올리고 명령 횟수를 쓰지 않는다', () => {
    const s = fresh();
    officerById(s, 'caoren').loyalty = 50;
    const r = runCommand(s, 'caoren', 'reward', 'caoren');
    expect(officerById(r.state, 'caoren').loyalty).toBeGreaterThan(50);
    expect(r.state.acted).not.toContain('caoren');
  });
});

describe('월말', () => {
  it('7월에 수확하고, 병량이 바닥나면 병사가 줄어든다', () => {
    let s = fresh();
    s.month = 6;
    const food6 = cityById(s, 'chenliu').food;
    s = endTurn(s); // 6월 → 7월 (수확 없음)
    s = endTurn(s); // 7월 처리 → 수확
    expect(cityById(s, 'chenliu').food).toBeGreaterThan(food6);
    cityById(s, 'chenliu').food = 0;
    const troops = cityById(s, 'chenliu').troops;
    s = endTurn(s);
    expect(cityById(s, 'chenliu').troops).toBeLessThan(troops);
  });
  it('3년을 넘겨도 수치가 망가지지 않는다', () => {
    let s = fresh();
    for (let i = 0; i < 36; i++) s = endTurn(s);
    expect(s.year).toBe(192);
    for (const c of s.cities) {
      expect(Number.isFinite(c.gold) && c.gold >= 0).toBe(true);
      expect(c.food).toBeGreaterThanOrEqual(0);
      expect(c.population).toBeLessThanOrEqual(RULES.maxPopulation);
    }
  });
});

import { j } from './josa';
describe('조사', () => {
  it('받침에 맞춘다', () => {
    expect(j('여포', '을를')).toBe('여포를');
    expect(j('조인', '을를')).toBe('조인을');
    expect(j('조조군', '이가')).toBe('조조군이');
    expect(j('진류', '으로')).toBe('진류로');
    expect(j('허창', '으로')).toBe('허창으로');
    expect(j('업', '으로')).toBe('업으로');
    expect(j('관우', '과와')).toBe('관우와');
  });
});
