import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { runDelegated } from './ai';
import { moveOfficers, runCommand } from './commands';
import { setDelegation } from './delegation';
import { GOVERNOR, dismissGovernor, governorDev, governorOf, governorPool } from './governor';
import { cityById, createGame, endTurn, officerById, officersIn, type GameState } from './state';
import { reachable, travelMonths } from './travel';
import { startExpedition } from './war';

const start = () => createGame(SCENARIOS[0], 3, 'normal', 'caocao');
/** 진류에서 한 줄로 이어진 우리 땅 n칸을 만든다. 마지막 도시를 돌려준다 */
function road(s: GameState, n: number): string {
  for (const c of s.cities) c.forceId = c.id === 'chenliu' ? 'caocao' : 'dongzhuo';
  const dist = new Map([['chenliu', 0]]), prev = new Map<string, string>(), queue = ['chenliu'];
  for (const id of queue) for (const m of cityById(s, id).neighbors) if (!dist.has(m)) { dist.set(m, dist.get(id)! + 1); prev.set(m, id); queue.push(m); }
  const end = [...dist].find(([, d]) => d === n)![0];
  for (let id: string | undefined = end; id; id = prev.get(id)) cityById(s, id).forceId = 'caocao';
  return end;
}
const team = (s: GameState) => officersIn(s, 'chenliu').filter((o) => o.forceId === 'caocao').slice(0, 3).map((o) => o.id);

describe('장수 이동', () => {
  it('멀수록 오래 걸리고, 한 칸씩 옮기는 것보다 늦지 않다', () => {
    expect([1, 2, 3, 4, 5, 6].map(travelMonths)).toEqual([0, 2, 2, 3, 3, 4]);
  });

  it('여러 장수가 함께 떠나 정한 달에 도착하고, 그동안은 명령을 받지 못한다', () => {
    let s = start();
    const to = road(s, 3), ids = team(s);
    expect(ids).toHaveLength(3);
    const r = moveOfficers(s, ids, to);
    expect(r.ok).toBe(true);
    s = endTurn(r.state);
    for (const id of ids) {
      expect(officerById(s, id).travel).toBe(1);
      expect(runCommand(s, id, 'train').message).toContain('이동 중');
    }
    s = endTurn(s);
    for (const id of ids) {
      expect(officerById(s, id).travel).toBeUndefined();
      expect(officerById(s, id).cityId).toBe(to);
      expect(s.acted).not.toContain(id);
    }
    expect(s.log.some((l) => l.includes('도착했다'))).toBe(true);
  });

  it('남의 땅을 지나야 하는 도시로는 못 가고, 한 명이라도 안 되면 아무도 떠나지 않는다', () => {
    const s = start();
    const to = road(s, 3), ids = team(s);
    const cut = structuredClone(s);
    cityById(cut, reachable(s, cityById(s, 'chenliu'))[0].city.id).forceId = 'dongzhuo';
    expect(moveOfficers(cut, ids, to).ok).toBe(false);
    const busy = { ...s, acted: [ids[2]] };
    const r = moveOfficers(busy, ids, to);
    expect(r.ok).toBe(false);
    expect(r.state).toBe(busy);
  });

  it('길 위의 장수는 도시를 지키지 못한다', () => {
    const s = start();
    const to = road(s, 3), ids = team(s);
    for (const o of s.officers) if (o.cityId === to) o.cityId = 'chenliu';
    const moved = moveOfficers(s, ids, to).state;
    const foe = cityById(moved, to).neighbors.map((n) => cityById(moved, n)).find((c) => c.forceId === 'dongzhuo')!;
    const g = moved.officers.find((o) => o.forceId === 'dongzhuo')!;
    g.cityId = foe.id;
    Object.assign(foe, { troops: 9000, food: 90000 });
    const b = startExpedition(moved, foe.id, to, [{ officerId: g.id, type: 'spear', troops: 5000 }]).battle!;
    expect(b.units.filter((u) => u.side === 'defend').some((u) => ids.includes(u.officerId!))).toBe(false);
  });
});

describe('태수', () => {
  it('임명은 명령 횟수를 쓰지 않고, 능력만큼 도시가 더 자란다', () => {
    const s = start(), best = governorPool(s, cityById(s, 'chenliu'))[0];
    const r = runCommand(s, best.id, 'appoint');
    expect(r.ok).toBe(true);
    expect(r.state.acted).toHaveLength(0);
    const without = cityById(endTurn(s), 'chenliu'), withGov = cityById(endTurn(r.state), 'chenliu');
    expect(withGov.agriculture - without.agriculture).toBe(governorDev(best));
    expect(withGov.population).toBeGreaterThan(without.population);
    expect(withGov.training).toBeGreaterThanOrEqual(without.training);
    expect(governorOf(dismissGovernor(r.state, 'chenliu'), cityById(dismissGovernor(r.state, 'chenliu'), 'chenliu'))).toBeNull();
  });

  it('훈련도는 정한 데까지만 올리고, 이미 높은 훈련도는 깎지 않는다', () => {
    const s = start(), best = governorPool(s, cityById(s, 'chenliu'))[0];
    const set = runCommand(s, best.id, 'appoint').state;
    cityById(set, 'chenliu').training = GOVERNOR.trainUntil - 1;
    expect(cityById(endTurn(set), 'chenliu').training).toBe(GOVERNOR.trainUntil);
    cityById(set, 'chenliu').training = 90;
    expect(cityById(endTurn(set), 'chenliu').training).toBe(90);
  });

  it('태수가 떠나거나 붙잡히면 자리가 비고, 붙잡혔을 때는 알려 준다', () => {
    const s = start();
    const to = road(s, 1), [id] = team(s);
    const set = runCommand(s, id, 'appoint').state;
    expect(cityById(moveOfficers(set, [id], to).state, 'chenliu').governorId).toBeUndefined();
    officerById(set, id).captiveOf = 'dongzhuo';
    const next = endTurn(set);
    expect(cityById(next, 'chenliu').governorId).toBeUndefined();
    expect(next.log.some((l) => l.includes('자리가 비었다'))).toBe(true);
  });

  it('맡긴 도시에 태수가 없으면 세우고, 내가 고른 태수는 바꾸지 않는다', () => {
    const s = setDelegation(start(), 'chenliu', 3);
    const pool = governorPool(s, cityById(s, 'chenliu'));
    expect(cityById(runDelegated(s), 'chenliu').governorId).toBe(pool[0].id);
    const mine = runCommand(s, pool[1].id, 'appoint').state;
    expect(cityById(runDelegated(mine), 'chenliu').governorId).toBe(pool[1].id);
  });

  it('다른 세력의 도시는 가장 어울리는 장수가 태수를 맡는다', () => {
    const s = start(), c = cityById(s, 'luoyang');
    expect(governorOf(s, c)?.id).toBe(governorPool(s, c)[0].id);
  });
});
