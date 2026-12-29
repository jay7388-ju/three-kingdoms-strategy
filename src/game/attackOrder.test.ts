import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { ANY_TARGET, ORDER, orderGovernor, runAttackOrders, setAttackOrder, temperOf, viewOrder } from './attackOrder';
import { marchTargets, resolveBattle } from './war';
import { autoBattleKeepPlayer } from './autoplay';
import { advanceMonth, resumeMonth } from './turn';
import { cityById, createGame, playerForce, type GameState } from './state';

/** 진류의 조조군. 장수 셋을 두고, 병력과 이웃의 병력을 정한다 */
function start(troops: number, foe: number, officers = 3): { s: GameState; to: string } {
  const s = createGame(SCENARIOS[0], 5, 'normal', 'caocao');
  s.pacts = [];
  const c = cityById(s, 'chenliu');
  Object.assign(c, { troops, food: 100000, training: 80, gold: 3000 });
  const ours = s.officers.filter((o) => o.forceId === 'caocao');
  ours.forEach((o, i) => { o.cityId = i < officers ? 'chenliu' : s.cities.find((x) => x.forceId === 'caocao' && x.id !== 'chenliu')?.id ?? 'chenliu'; o.loyalty = 100; });
  for (const o of ours.slice(officers)) if (o.cityId === 'chenliu') s.officers = s.officers.filter((x) => x !== o);
  for (const t of marchTargets(s, c)) t.troops = foe;
  return { s, to: marchTargets(s, c).find((t) => t.forceId)!.id };
}
const order = (x: { s: GameState; to: string }, t = x.to) => setAttackOrder(x.s, 'chenliu', t);

describe('공격 지시', () => {
  it('충분히 앞서면 스스로 쳐서 빼앗고, 지시를 마치고, 태수는 성에 남는다', () => {
    const x = start(40000, 2000), s = order(x), gov = orderGovernor(s, cityById(s, 'chenliu'))!;
    const n = runAttackOrders(s);
    expect(cityById(n, x.to).forceId).toBe('caocao');
    expect(cityById(n, 'chenliu').attackOrder).toBeUndefined();
    expect(cityById(n, 'chenliu').governorId).toBe(gov.id);
    expect(n.officers.find((o) => o.id === gov.id)!.cityId).toBe('chenliu');
    expect(cityById(n, 'chenliu').troops).toBeGreaterThanOrEqual(8000);
    expect(n.battle).toBeNull();
    expect(n.orderReport).toHaveLength(1);
    expect(n.orderReport![0].ok).toBe(true);
    expect(runAttackOrders(n).orderReport).toBeUndefined();
  });

  it('때가 아니면 치지 않고 준비한다', () => {
    const x = start(8000, 40000), s = order(x);
    expect(viewOrder(s, cityById(s, 'chenliu'), x.to).why).toContain('때가 아니');
    const n = runAttackOrders(s);
    expect(n.wars ?? []).toHaveLength(0);
    expect(cityById(n, 'chenliu').attackOrder).toBe(x.to);
    expect(cityById(n, 'chenliu').troops).toBeGreaterThan(8000);
  });

  it('지시가 없으면 아무 일도 없다', () => {
    const { s } = start(40000, 2000);
    expect(runAttackOrders(s)).toBe(s);
  });

  it('휴전 중이거나, 태수뿐이거나, 모두 명령을 받았으면 떠나지 않는다', () => {
    const x = start(40000, 2000), s = order(x);
    const foe = cityById(s, x.to).forceId!;
    const truce = { ...s, pacts: [{ a: 'caocao', b: foe, kind: 'truce' as const, until: 9 }] };
    expect(runAttackOrders(truce).wars ?? []).toHaveLength(0);
    expect(cityById(runAttackOrders(truce), 'chenliu').troops).toBe(40000);
    const busy = { ...s, acted: s.officers.map((o) => o.id) };
    expect(runAttackOrders(busy).wars ?? []).toHaveLength(0);
    const alone = start(40000, 2000, 1);
    expect(runAttackOrders(order(alone)).wars ?? []).toHaveLength(0);
  });

  it('태수가 고르기는 이긴 뒤에도 이어진다', () => {
    const n = runAttackOrders(order(start(40000, 2000), ANY_TARGET));
    expect(n.orderReport![0].ok).toBe(true);
    expect(cityById(n, 'chenliu').attackOrder).toBe(ANY_TARGET);
  });

  it('이미 우리 땅이 된 목표는 지시를 마친다', () => {
    const x = start(40000, 2000), s = structuredClone(order(x));
    cityById(s, x.to).forceId = 'caocao';
    expect(cityById(runAttackOrders(s), 'chenliu').attackOrder).toBeUndefined();
  });

  it('직접 지휘를 고르면 전투에서 멈췄다가, 끝나면 이어서 달이 넘어간다', () => {
    const x = start(40000, 2000), s = setAttackOrder(x.s, 'chenliu', x.to, true);
    const held = advanceMonth(s);
    expect(held.battle?.cityId).toBe(x.to);
    expect(held.monthsPlayed).toBe(s.monthsPlayed);
    expect(held.turnHold?.fromId).toBe('chenliu');
    const back = JSON.parse(JSON.stringify(held)) as GameState; // 저장했다 불러와도 이어진다
    const n = resumeMonth(resolveBattle(autoBattleKeepPlayer(back)));
    expect(n.turnHold).toBeUndefined();
    expect(n.monthsPlayed).toBe(s.monthsPlayed + 1);
    expect(n.orderReport!.filter((r) => r.ok)).toHaveLength(1);
    expect(cityById(n, 'chenliu').attackOrder).toBeUndefined();
    expect(cityById(n, 'chenliu').attackDirect).toBe(true);
  });

  it('직접 지휘하는 도시가 둘이면 하나씩 이어진다', () => {
    const x = start(40000, 2000);
    const s = structuredClone(setAttackOrder(x.s, 'chenliu', ANY_TARGET, true));
    const c = cityById(s, 'chenliu'), two = s.cities.find((o) => o.id !== 'chenliu' && !c.neighbors.includes(o.id) && o.neighbors.length > 1)!;
    Object.assign(two, { forceId: 'caocao', troops: 40000, food: 100000, training: 80, attackOrder: ANY_TARGET, attackDirect: true });
    s.officers = s.officers.filter((o) => o.cityId !== two.id);
    for (const [i, id] of ['p', 'q', 'r'].entries()) s.officers.push({ ...structuredClone(s.officers.find((o) => o.forceId === 'caocao')!), id, name: `장수${i}`, cityId: two.id });
    for (const id of two.neighbors) cityById(s, id).troops = 1000;
    let n = advanceMonth(s), fights = 0;
    while (n.turnHold && fights < 5) { fights++; expect(n.monthsPlayed).toBe(s.monthsPlayed); n = resumeMonth(resolveBattle(autoBattleKeepPlayer(n))); }
    expect(fights).toBe(2);
    expect(n.monthsPlayed).toBe(s.monthsPlayed + 1);
    expect(n.orderReport).toHaveLength(2);
  });

  it('태수의 성격이 때를 정한다', () => {
    const o = createGame(SCENARIOS[0], 1).officers[0];
    const t = (war: number, intelligence: number) => temperOf({ ...o, stats: { ...o.stats, war, intelligence } }).need;
    expect(t(95, 40)).toBe(ORDER.bold);
    expect(t(60, 90)).toBe(ORDER.careful);
    expect(t(60, 60)).toBe(ORDER.normal);
  });

  it('모든 도시에 지시하고 5년을 넘겨도 멈추거나 망가지지 않는다', () => {
    let wins = 0;
    for (const sc of SCENARIOS) {
      let s = createGame(sc, 11);
      const me = playerForce(s).id;
      for (let m = 0; m < 60 && !s.outcome; m++) {
        for (const c of s.cities) if (c.forceId === me) s = setAttackOrder(s, c.id, ANY_TARGET);
        s = { ...advanceMonth(s), battle: null, eventQueue: [] };
        wins += (s.orderReport ?? []).filter((r) => r.ok).length;
        for (const c of s.cities) { expect(c.troops).toBeGreaterThanOrEqual(0); expect(c.food).toBeGreaterThanOrEqual(0); if (c.forceId !== me) expect(c.attackOrder).toBeUndefined(); }
        expect(new Set(s.officers.map((o) => o.id)).size).toBe(s.officers.length);
      }
    }
    expect(wins).toBeGreaterThan(0);
  }, 30000);
});
