import { describe, expect, it } from 'vitest';
import { attackUnit, endBattleTurn, moveUnit, reachable } from '../battle/battle';
import { burntShips, commanderOf, fireSpots, fireTargets, fireTiming, onFire, setFire } from '../battle/river';
import { RIVER } from '../battle/rules';
import type { BattleState } from '../battle/types';
import { SCENARIOS } from '../data/scenarios';
import { addPact, pactBetween } from './diplomacy';
import { resolveNotice, runEvents } from './events';
import { autoBattleKeepPlayer } from './autoplay';
import { findCliffs, makeCliffsBattle } from './redCliffs';
import { createSolo } from './solo';
import { cityById, createGame, isRuler, officerById, type GameState } from './state';
import { resolveBattle } from './war';

const s208 = SCENARIOS.find((x) => x.id === '208-red-cliffs')!;
const s189 = SCENARIOS.find((x) => x.id === '189-anti-dongzhuo')!;
const at = (s: GameState, year: number, month: number, played: number): GameState => ({ ...s, year, month, monthsPlayed: played });
const top = (s: GameState) => s.eventQueue![0];
const upTo = (s: GameState, id: string) => { for (let i = 0; i < 30 && s.eventQueue?.length && top(s).eventId !== id; i++) s = resolveNotice(s, top(s).options ? 0 : undefined); return s; };
/** 10·11·12월 준비를 차례로 치르고 결전 전야까지 간다 */
function toEve(player: string, seed = 3): GameState {
  let s = createGame(s208, seed, 'normal', player);
  for (const [m, played] of [[10, 1], [11, 2], [12, 3]]) {
    s = runEvents(at({ ...s, eventQueue: [] }, 208, m, played));
    s = upTo(s, player === 'caocao' ? `cliffs:scout-${['arrows', 'chain', 'defector'][played - 1]}` : 'cliffs:plot');
    expect(top(s).options!.length).toBeGreaterThan(1);
    s = resolveNotice(s, 0);
  }
  return upTo(s, 'cliffs:battle');
}
const win = (s: GameState, result: BattleState['result']): GameState => resolveBattle({ ...s, battle: { ...s.battle!, result } });

describe('적벽대전: 준비', () => {
  it('손권으로 세 번 준비하고 12월에 결전을 직접 지휘한다', () => {
    let s = toEve('sunquan');
    expect(s.cliffs!.round).toBe(3);
    expect(s.cliffs!.tried.length).toBe(3);
    s = resolveNotice(s, 0);
    const b = s.battle!;
    expect(b.setpiece!.title).toBe('적벽대전');
    expect(new Set(b.units.filter((u) => u.side === 'defend').map((u) => u.forceId))).toEqual(new Set(['sunquan', 'liubei']));
    expect(b.units.some((u) => u.officerId === 'caocao')).toBe(true);
    // 같은 칸에 두 부대가 서지 않는다
    expect(new Set(b.units.map((u) => `${u.x},${u.y}`)).size).toBe(b.units.length);
  });
  it('조조로 하면 세 가지 수상한 일을 겪고, 물러날 수도 있다', () => {
    let s = toEve('caocao');
    expect(s.cliffs!.linked).toBe(true);
    s = resolveNotice(s, 2);
    expect(s.battle).toBeNull();
    expect(s.cliffs!.phase).toBe('over');
  });
  it('상관없는 세력으로 하면 11월에 불길 소식만 듣는다', () => {
    let s = createGame(s208, 1, 'normal', 'liuzhang');
    s = runEvents(at(s, 208, 10, 1));
    const before = cityById(s, 'jiangling').troops;
    s = runEvents(at(s, 208, 11, 2));
    expect(cityById(s, 'jiangling').troops).toBeLessThan(before);
    expect(s.eventQueue!.some((n) => n.title === '적벽의 불길')).toBe(true);
  });
  it('조조가 강가의 도시를 잃으면 결전은 없던 일이 된다', () => {
    let s = createGame(s208, 1, 'normal', 'sunquan');
    s = runEvents(at(s, 208, 10, 1));
    s = upTo({ ...s }, 'cliffs:plot');
    s = structuredClone(resolveNotice(s, 0));
    s.eventQueue = [];
    cityById(s, 'jiangling').forceId = 'liubei';
    s = runEvents(at(s, 208, 11, 2));
    expect(s.cliffs!.phase).toBe('over');
  });
});

describe('적벽대전: 전장', () => {
  const battle = (o = {}) => {
    const s = createSolo('cliffs', 'sunquan', 'normal', { seed: 5 });
    Object.assign(s.cliffs!, o);
    return makeCliffsBattle(s, s.cliffs!)!;
  };
  it('바람이 바뀌기 전에는 화공을 쓸 수 없고, 바뀐 뒤에는 쓸 수 있다', () => {
    const b = battle({ linked: true });
    const u = b.units.find((x) => x.officerId === 'zhouyu')!;
    Object.assign(u, { x: 12, y: 6 });
    expect(fireTargets(b, u).length).toBe(0);
    b.river!.wind = 'se';
    expect(fireTargets(b, u).length).toBeGreaterThan(0);
    const t = fireTargets(b, u)[0];
    let lit = b;
    for (let seed = 1; seed < 30 && lit.river!.fire && !Object.keys(lit.river!.fire).length; seed++) lit = setFire(b, { seed }, u.id, t.x, t.y);
    expect(onFire(lit, t.x, t.y)).toBe(true);
    expect(burntShips(lit)).toBeGreaterThan(0);
  });
  it('화공 때를 알린다: 바람까지 남은 날, 떠날 부대, 오늘 불을 놓을 부대', () => {
    let b = battle({ linked: true });
    expect(fireTiming(b)).toEqual({ left: b.river!.windDay - 1, go: [], ready: [] });
    b.units = b.units.map((u) => (u.side === 'attack' ? { ...u, x: 0, y: u.y, confused: 99, troops: 90000, maxTroops: 90000 } : u));
    const r = { seed: 3 };
    while (b.day < b.river!.windDay - 1) b = endBattleTurn(b, r, 'defend');
    const { left, go } = fireTiming(b);
    expect(left).toBe(1);
    expect(go.length).toBeGreaterThan(0);
    // 알림대로 배 쪽으로 간 부대는 바람이 바뀌는 날 불을 놓을 수 있다
    const u = go[0];
    const [x, y] = [...reachable(b, u).keys()].map((k) => k.split(',').map(Number)).reduce((a, c) => (c[0] < a[0] ? c : a));
    b = endBattleTurn(moveUnit(b, u.id, x, y), r, 'defend');
    expect(b.river!.wind).toBe('se');
    expect(b.log.some((l) => l.startsWith('바람이 바뀌었다!'))).toBe(true);
    const ready = fireTiming(b).ready.find((v) => v.id === u.id)!;
    expect(fireTargets(b, ready, fireSpots(b, ready)[0].x, fireSpots(b, ready)[0].y).length).toBeGreaterThan(0);
  });
  it('묶인 배는 흩어진 배보다 빨리 타고, 불타는 배에는 오를 수 없다', () => {
    const burn = (linked: boolean) => {
      let sum = 0;
      for (let seed = 1; seed <= 8; seed++) {
        let b = battle({ linked });
        b.river!.wind = 'se';
        b.units = b.units.filter((u) => u.officerId === 'zhouyu' || u.officerId === 'caocao').map((u) => ({ ...u, ...(u.side === 'attack' ? { x: 0, y: 0, troops: 90000, maxTroops: 90000 } : { ...b.keep }), confused: 99 }));
        const i = b.tiles.findIndex((t, k) => t === 'ship' && k % b.width === 11 && k > b.width * 7);
        b.river!.fire[i] = 2;
        const r = { seed };
        for (let d = 0; d < 4 && !b.result; d++) b = endBattleTurn(b, r, 'defend');
        sum += burntShips(b) / b.river!.ships;
      }
      return sum / 8;
    };
    expect(burn(true)).toBeGreaterThan(burn(false) * 1.5);
    const b = battle({ linked: true });
    const u = b.units.find((x) => x.side === 'attack')!;
    b.river!.fire[(u.y) * b.width + u.x - 1] = 2;
    expect(reachable(b, u).has(`${u.x - 1},${u.y}`)).toBe(false);
  });
  it('대치하는 동안 선봉만 건너오고, 나머지 북군은 배와 진영에 머문다', () => {
    let b = battle({ linked: true });
    const north = b.units.filter((u) => u.side === 'attack'), south = b.units.filter((u) => u.side === 'defend');
    expect(north.reduce((n, u) => n + u.troops, 0)).toBeGreaterThan(south.reduce((n, u) => n + u.troops, 0) * 1.5);
    const r = { seed: 3 };
    for (let d = 0; d < 5; d++) b = endBattleTurn(b, r, 'defend');
    expect(b.river!.phase).toBe('standoff');
    const over = b.units.filter((u) => u.side === 'attack' && !u.routed && u.x > 13);
    expect(over.length).toBeLessThanOrEqual(RIVER.vanguard);
    for (const u of over) expect(b.river!.posts![u.id]).toBeUndefined();
  });
  it('배를 목표만큼 태워도 싸움은 이어지고, 총대장을 무너뜨려야 이긴다', () => {
    let b = battle({ linked: true });
    b.river!.wind = 'se';
    b.tiles.forEach((t, i) => { if (t === 'ship') b.river!.fire[i] = 2; });
    b.units = b.units.map((u) => (u.side === 'attack' && u.id !== b.river!.commander ? { ...u, x: 0, y: u.y } : u));
    b = endBattleTurn(b, { seed: 3 }, 'defend');
    expect(b.result).toBeNull();
    expect(b.river).toMatchObject({ phase: 'chase', fallen: true, assaultDay: b.day + RIVER.regroup });
    const u = b.units.find((x) => x.side === 'defend')!, boss = commanderOf(b)!;
    expect(boss.officerId).toBe('caocao');
    Object.assign(u, { x: boss.x + 1, y: boss.y });
    boss.troops = 1;
    expect(attackUnit(b, { seed: 1 }, u.id, boss.id).result).toBe('defenderWin');
  });
  it('배를 태우지 못하면 북군이 모두 건너온다', () => {
    let b = battle({ linked: true });
    b.day = b.river!.assaultDay! - 1;
    b = endBattleTurn(b, { seed: 3 }, 'defend');
    expect(b.river!.phase).toBe('assault');
    const before = b.units.filter((u) => u.side === 'attack' && b.river!.posts![u.id] && u.id !== b.river!.commander);
    b = endBattleTurn(b, { seed: 3 }, 'defend');
    for (const u of before) expect(b.units.find((v) => v.id === u.id)!.x).toBeGreaterThan(u.x);
  });
  it('조조로 하면 북군은 자리에 묶이지 않는다', () => {
    const s = upTo(createSolo('cliffs', 'caocao', 'normal', { seed: 5 }), 'cliffs:battle');
    expect(resolveNotice(s, 0).battle!.river!.posts).toBeUndefined();
  });
  it('규칙이 바뀌기 전에 저장한 싸움은 예전처럼 배가 타면 끝난다', () => {
    const b = battle({ linked: true });
    const { wind: _w, phase: _p, commander: _c, camp: _k, assaultDay: _a, posts: _o, ...old } = b.river!;
    b.river = { ...old, wind: 'se' };
    b.tiles.forEach((t, i) => { if (t === 'ship') b.river!.fire[i] = 2; });
    expect(endBattleTurn(b, { seed: 3 }, 'defend').result).toBe('defenderWin');
  });
  it('북군이 본영에 들어가면 이긴다', () => {
    const b = battle();
    b.units = b.units.filter((u) => !(u.x === b.keep.x && u.y === b.keep.y));
    const u = b.units.find((x) => x.side === 'attack')!;
    Object.assign(u, { x: b.keep.x + 1, y: b.keep.y });
    expect(moveUnit(b, u.id, b.keep.x, b.keep.y).result).toBe('attackerWin');
  });
  it('자동으로 싸워도 끝이 나고, 저장했다 불러와도 이어진다', () => {
    for (const id of ['sunquan', 'liubei', 'caocao']) {
      let s = upTo(createSolo('cliffs', id, 'normal', { seed: 9 }), 'cliffs:battle');
      s = JSON.parse(JSON.stringify(resolveNotice(s, 0))) as GameState;
      s = resolveBattle(autoBattleKeepPlayer(s));
      expect(s.battle).toBeNull();
      expect(s.solo!.score!.total).toBeGreaterThanOrEqual(0);
      expect(s.solo!.score!.total).toBeLessThanOrEqual(100);
    }
  });
});

describe('적벽대전: 뒷이야기', () => {
  /** 유비로 이긴 뒤 화용도까지 */
  const chase = (seed: number) => {
    const s = win(resolveNotice(toEve('liubei', seed), 0), 'defenderWin');
    return upTo(s, 'cliffs:chase');
  };
  it('관우가 조조를 놓아주면 충성이 오르고 휴전이 된다', () => {
    let s = chase(3);
    expect(s.cliffs!.blocker).toBe('guanyu');
    s = resolveNotice(s, 1);
    expect(officerById(s, 'guanyu').loyalty).toBe(100);
    expect(pactBetween(s, 'liubei', 'caocao')?.kind).toBe('truce');
  });
  it('조조를 사로잡으면 포로가 되고 북쪽은 새 군주를 세운다', () => {
    const caught = [3, 4, 5, 6, 7, 8].map((seed) => resolveNotice(chase(seed), 0)).find((s) => officerById(s, 'caocao').captiveOf === 'liubei')!;
    expect(caught).toBeTruthy();
    const f = caught.forces.find((x) => x.id === 'caocao')!;
    expect(f.rulerId).not.toBe('caocao');
    expect(isRuler(caught, f.rulerId)).toBe(true);
  });
  it('이긴 뒤 강릉을 먼저 차지하면 동맹이 깨지고, 양보하면 동맹이 이어진다', () => {
    const s = upTo(chase(3), 'cliffs:spoils');
    const mine = resolveNotice(s, 0);
    expect(cityById(mine, 'jiangling').forceId).toBe('liubei');
    expect(cityById(mine, 'jiangling').troops).toBeGreaterThan(0);
    expect(pactBetween(mine, 'liubei', 'sunquan')).toBeNull();
    const given = resolveNotice(s, 2);
    expect(cityById(given, 'jiangling').forceId).toBe('sunquan');
    expect(pactBetween(given, 'liubei', 'sunquan')?.kind).toBe('alliance');
  });
  it('조조가 이기면 남쪽 동맹이 깨진다', () => {
    const s = win(resolveNotice(toEve('caocao'), 0), 'attackerWin');
    expect(pactBetween(s, 'sunquan', 'liubei')).toBeNull();
    expect(top(upTo(s, 'cliffs:north-won')).options!.length).toBe(2);
  });
});

describe('다른 판에서도 벌어지는 큰 강 싸움', () => {
  const north = () => {
    const s = createGame(s189, 1, 'normal', 'sunjian');
    for (const c of s.cities) if (c.y < 600 && c.forceId !== 'mateng') c.forceId = 'yuanshao';
    for (const id of ['jianye', 'lujiang']) { cityById(s, id).forceId = 'sunjian'; cityById(s, id).troops = 20000; }
    for (const o of s.officers) if (o.forceId === 'sunjian') o.cityId = 'lujiang';
    return s;
  };
  it('189년에도 원소가 북쪽을 통일하면 손견이 강에서 맞선다', () => {
    const s = north();
    expect(findCliffs(s)).toMatchObject({ north: 'yuanshao', base: 'shouchun' });
    const t = runEvents(at(s, 200, 10, 130));
    expect(t.cliffs?.north).toBe('yuanshao');
    expect(t.eventQueue!.some((n) => n.eventId.startsWith('cliffs:'))).toBe(true);
  });
  it('북쪽 세력과 동맹이면 일어나지 않고, 처음 189년에도 일어나지 않는다', () => {
    const s = north();
    for (const f of s.forces) if (f.id !== 'yuanshao') addPact(s, 'yuanshao', f.id, 'alliance');
    expect(findCliffs(s)).toBeNull();
    expect(findCliffs(createGame(s189, 1))).toBeNull();
  });
});

describe('207년 시나리오와 함께', () => {
  it('207년 10월에는 조용하고, 208년에 조조가 강가에 이르면 준비가 시작된다', () => {
    const s = createGame(SCENARIOS.find((x) => x.id === '207-three-visits')!, 3, 'normal', 'sunquan');
    cityById(s, 'jiangling').forceId = 'caocao';
    expect(findCliffs({ ...s, year: 207, month: 10 })).toBeNull();
    expect(runEvents(at(s, 208, 10, 12)).cliffs).toBeDefined();
  });
});
