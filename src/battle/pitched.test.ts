import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { startNextPending } from '../game/ai';
import { autoBattleKeepPlayer } from '../game/autoplay';
import { cityById, createGame, type GameState } from '../game/state';
import { answerField, resolveBattle, startExpedition, type ExpeditionPick } from '../game/war';
import { alive, endBattleTurn, estimateDamage, moveUnit } from './battle';
import { beginSiege, canMeet, fallBack, lootOf, makePitchedField, withdraw } from './pitched';
import { moveCost, PITCHED } from './rules';
import type { BattleState, PitchedLayout } from './types';

/** 동탁의 낙양이 진류를 친다. me가 조조면 내 방어전, 동탁이면 내 공격, 아니면 다른 세력끼리 */
function setup(me: string, troops: number, ram = false) {
  const s = createGame(SCENARIOS[0], 3, 'normal', me);
  for (const c of s.cities) c.forceId = c.id === 'chenliu' ? 'caocao' : 'dongzhuo';
  Object.assign(cityById(s, 'chenliu'), { troops, food: 10000, training: 60, level: 3 });
  Object.assign(cityById(s, 'luoyang'), { troops: 60000, food: 90000, training: 60, engines: { ram: 1, catapult: 0 } });
  for (const o of s.officers) if (o.forceId === 'caocao') o.cityId = 'chenliu';
  const foe = s.officers.filter((o) => o.forceId === 'dongzhuo').slice(0, 3);
  for (const o of foe) o.cityId = 'luoyang';
  const picks: ExpeditionPick[] = foe.map((o, i) => (ram && i === 2 ? { officerId: o.id, type: 'ram', troops: 1000 } : { officerId: o.id, type: 'spear', troops: 10000 }));
  return { s, picks };
}
const go = (me: string, troops: number, ram = false) => { const { s, picks } = setup(me, troops, ram); return startExpedition(s, 'luoyang', 'chenliu', picks); };
const kill = (b: BattleState, side: 'attack' | 'defend') => { for (const u of alive(b, side)) { u.troops = 0; u.routed = true; } };

describe('야전', () => {
  it('병력이 비슷하면 다른 세력은 들판으로 나오고, 크게 모자라면 성에서 지킨다', () => {
    const near = go('dongzhuo', 30000).battle!, far = go('dongzhuo', 8000).battle!;
    expect(near.pitched).toBeTruthy();
    expect(near.fort).toBeUndefined();
    expect([near.width, near.height, near.tiles.length]).toEqual([PITCHED.width, PITCHED.height, PITCHED.width * PITCHED.height]);
    expect(far.pitched).toBeUndefined();
    expect(far.fort).toBeTruthy();
  });

  it('내가 지키는 도시는 고를 때까지 기다리고, 맡긴 도시는 알아서 정한다', () => {
    const { s, picks } = setup('caocao', 30000);
    const g = startNextPending({ ...s, pendingAttacks: [{ fromCityId: 'luoyang', toCityId: 'chenliu', picks }] });
    expect(g.battle!.askField).toBe(true);
    const start = g.battle!.units.filter((u) => u.side === 'attack').map((u) => u.x);
    expect(new Set(start).size).toBe(1); // 아직 아무도 움직이지 않았다
    const out = answerField(g, true).battle!, stay = answerField(g, false).battle!;
    expect(out.askField).toBeUndefined();
    expect(out.pitched).toBeTruthy();
    expect(stay.pitched).toBeUndefined();
    expect(stay.units.some((u) => u.side === 'attack' && u.x > 2)).toBe(true);
    expect(go('caocao', 8000).battle!.askField).toBeUndefined(); // 차이가 크면 묻지 않는다
    cityById(s, 'chenliu').delegated = true;
    const d = startExpedition(s, 'luoyang', 'chenliu', picks).battle!;
    expect(d.askField).toBeUndefined();
    expect(d.pitched).toBeTruthy();
  });

  it('모든 들판에서 기병이 거점 셋과 맞은편까지 갈 수 있다', () => {
    for (const layout of ['plains', 'ford', 'woodland', 'ridge', 'lanes', 'lakes'] as PitchedLayout[]) for (const c of SCENARIOS[0].cities) {
      const { tiles, sites } = makePitchedField(c.id, undefined, layout);
      const W = PITCHED.width, seen = new Set([0]), q = [0];
      while (q.length) {
        const i = q.pop()!, x = i % W, y = Math.floor(i / W);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, n = ny * W + nx;
          if (nx < 0 || ny < 0 || nx >= W || ny >= PITCHED.height || seen.has(n) || !Number.isFinite(moveCost(tiles[n], 'cavalry'))) continue;
          seen.add(n);
          q.push(n);
        }
      }
      for (const s of sites) expect(seen.has(s.y * W + s.x), `${layout} ${c.id} ${s.kind}`).toBe(true);
      expect(seen.has(8 * W + PITCHED.lineAt)).toBe(true);
    }
  });

  it('거점에 들어서면 차지하고, 고지를 쥔 쪽은 공격이 세진다', () => {
    const b = structuredClone(go('dongzhuo', 30000).battle!);
    const u = alive(b, 'attack')[0], foe = alive(b, 'defend')[0], hill = b.pitched!.sites.find((s) => s.kind === 'height')!;
    Object.assign(u, { x: hill.x - 1, y: hill.y });
    const before = estimateDamage(b, u, foe);
    const nb = moveUnit(b, u.id, hill.x, hill.y);
    expect(nb.pitched!.sites.find((s) => s.kind === 'height')!.side).toBe('attack');
    expect(estimateDamage(nb, u, foe) / before).toBeCloseTo(1 + PITCHED.heightAttack, 2);
  });

  it('성으로 물러나면 남은 부대로 공성전이 이어지고, 빼앗긴 거점만큼 불리하다', () => {
    const base = structuredClone(go('dongzhuo', 30000, true).battle!);
    expect(base.pitched!.rear).toHaveLength(1); // 충차는 뒤에서 기다린다
    alive(base, 'defend')[0].troops -= 1000;
    const troops = alive(base, 'defend').reduce((a, u) => a + u.troops, 0);
    const calm = withdraw(base);
    expect(calm.pitched).toBeUndefined();
    expect(calm.maxDays).toBe(calm.day + PITCHED.siegeDays);
    expect(alive(calm, 'defend').reduce((a, u) => a + u.troops, 0)).toBe(troops);
    expect(alive(calm, 'attack').some((u) => u.type === 'ram')).toBe(true);
    const at = alive(calm, 'defend').map((u) => u.y * calm.width + u.x);
    expect(new Set(at).size).toBe(at.length);
    for (const i of at) expect(['castle', 'keep']).toContain(calm.tiles[i]);
    for (const s of base.pitched!.sites) s.side = 'attack';
    const hard = structuredClone(base);
    beginSiege(hard, '');
    for (const k of Object.keys(calm.fort!.hp).map(Number)) expect(hard.fort!.hp[k]).toBe(Math.round(calm.fort!.hp[k] - calm.fort!.max[k] * PITCHED.siteWalls));
    expect(alive(hard, 'defend')[0].morale).toBe(alive(calm, 'defend')[0].morale - PITCHED.siteMorale);
  });

  it('정한 날이 지나면 공성전으로 넘어가고, 그날 바로 움직일 수 있다', () => {
    const g = go('dongzhuo', 30000);
    const b = { ...g.battle!, day: PITCHED.days, units: g.battle!.units.map((u) => ({ ...u, confused: u.side === 'defend' ? 5 : 0 })) };
    const nb = endBattleTurn(b, { seed: 1 }, 'attack');
    expect(nb.pitched).toBeUndefined();
    expect(alive(nb, 'attack').every((u) => !u.done)).toBe(true);
  });

  it('남은 수비군이 너무 적으면 성이 문을 열고, 도시 레벨은 그대로다', () => {
    const g = structuredClone(go('dongzhuo', 30000));
    for (const u of alive(g.battle!, 'defend')) u.troops = 500;
    fallBack(g.battle!, '');
    expect(g.battle!.result).toBe('attackerWin');
    const after = cityById(resolveBattle(g), 'chenliu');
    expect(after).toMatchObject({ forceId: 'dongzhuo', level: 3 });
  });

  it('들판에서 물리치면 적이 버린 병량을 얻고, 병기 부대의 병사는 돌아간다', () => {
    const g = structuredClone(go('caocao', 30000, true));
    const ask = answerField(g, true);
    kill(ask.battle!, 'attack');
    ask.battle!.result = 'defenderWin';
    expect(lootOf(ask.battle!)).toBe(Math.floor(20000 * PITCHED.lootPerTroop));
    const food = cityById(ask, 'chenliu').food, home = cityById(ask, 'luoyang').troops;
    const after = resolveBattle(ask);
    expect(cityById(after, 'chenliu').food).toBe(food + Math.floor(21000 * PITCHED.lootPerTroop));
    expect(cityById(after, 'luoyang').troops).toBe(home + 1000);
    expect(cityById(after, 'chenliu').fortDamage ?? 0).toBe(0);
  });

  it('자동 전투로도 끝까지 가고 병사 수가 어긋나지 않는다', () => {
    for (let k = 0; k < 6; k++) {
      const g: GameState = { ...go(k % 2 ? 'caocao' : 'dongzhuo', 18000 + k * 3000, k > 2), seed: k * 7 + 1 };
      const b = autoBattleKeepPlayer(g).battle!;
      expect(b.result).toBeTruthy();
      expect(b.units.filter((u) => u.side === 'attack')).toHaveLength(3);
      for (const u of b.units) expect(u.troops).toBeLessThanOrEqual(u.maxTroops);
    }
    expect(canMeet(go('dongzhuo', 30000).battle!)).toBe(false); // 이미 야전이다
  });
});
