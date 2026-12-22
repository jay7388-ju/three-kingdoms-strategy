import { describe, expect, it } from 'vitest';
import { alive, damage, moveUnit, reachable } from '../battle/battle';
import { DEPOT, depotDay, HULAO_GATE } from '../battle/field';
import { SETPIECE } from '../battle/rules';
import { duel } from '../battle/tactics';
import type { BattleState } from '../battle/types';
import { SCENARIOS } from '../data/scenarios';
import { resolveNotice, runEvents } from './events';
import { makeGuandu } from './guandu';
import { cityById, createGame, type GameState } from './state';
import { resolveBattle } from './war';

const s189 = SCENARIOS.find((x) => x.id === '189-anti-dongzhuo')!;
const upTo = (s: GameState, id: string) => { for (let i = 0; i < 30 && s.eventQueue?.length && s.eventQueue[0].eventId !== id; i++) s = resolveNotice(s, s.eventQueue[0].options ? 0 : undefined); return s; };
const end = (s: GameState, result: BattleState['result']) => resolveBattle({ ...s, battle: { ...s.battle!, result } });
const noOverlap = (b: BattleState) => expect(new Set(b.units.map((u) => `${u.x},${u.y}`)).size).toBe(b.units.length);

/** 원소가 하북, 조조가 하남을 차지하고 관도대전이 두 달째인 판 */
function rivals(player: string): GameState {
  const s = createGame(s189, 7, 'normal', player);
  for (const id of ['chenliu', 'puyang', 'xuchang', 'runan']) Object.assign(cityById(s, id), { forceId: 'caocao', troops: 20000 });
  for (const id of ['ye', 'nanpi', 'pingyuan', 'jinyang']) Object.assign(cityById(s, id), { forceId: 'yuanshao', troops: 28000 });
  const held = (f: string) => s.cities.filter((c) => c.forceId === f).map((c) => c.id);
  s.greatWar = { start: 10, side: null, cities: { caocao: held('caocao'), yuanshao: held('yuanshao') } };
  return { ...s, year: 195, month: 3, monthsPlayed: 12, eventQueue: [] };
}
const guandu = (player: string) => resolveNotice(upTo(runEvents(rivals(player)), 'guandu-battle'), 0);

/** 190년 2월 */
const hulaoEve = (player: string) => upTo(runEvents({ ...createGame(s189, 3, 'normal', player), year: 190, month: 2, monthsPlayed: 4, eventQueue: [] }), 'hulao');

describe('관도대전', () => {
  it('두 달 뒤 직접 싸우고, 같은 칸에 두 부대가 서지 않는다', () => {
    const b = guandu('caocao').battle!;
    expect(b.setpiece!.id).toBe('guandu');
    noOverlap(b);
    expect(alive(b, 'attack').length).toBeGreaterThan(alive(b, 'defend').length);
  });
  it('허유가 알려 주기 전에는 오소가 타지 않고, 알려 준 뒤 들어가면 타서 사기가 꺾인다', () => {
    const b0 = guandu('caocao').battle!;
    b0.units = b0.units.filter((u) => u.name !== '오소 수비대');
    const raider = b0.units.find((u) => u.side === 'defend')!;
    Object.assign(raider, { x: DEPOT.x + 1, y: DEPOT.y });
    expect(moveUnit(b0, raider.id, DEPOT.x, DEPOT.y).depot!.burnt).toBe(false);
    b0.depot!.known = true;
    const foe = alive(b0, 'attack')[0].id;
    const b = moveUnit(b0, raider.id, DEPOT.x, DEPOT.y);
    const drop = (x: BattleState, y: BattleState) => x.units.find((u) => u.id === foe)!.morale - y.units.find((u) => u.id === foe)!.morale;
    expect(b.depot!.burnt).toBe(true);
    expect(drop(b0, b)).toBe(SETPIECE.depotShock);
    const next = structuredClone(b);
    depotDay(next, { seed: 1 });
    expect(drop(b, next)).toBe(SETPIECE.depotDaily);
  });
  it('오소까지 걸어갈 길이 있다', () => {
    const b = guandu('caocao').battle!;
    b.units = b.units.filter((u) => u.side === 'defend');
    const u = b.units[0];
    const seen = new Set<string>([`${u.x},${u.y}`]);
    for (const at of seen) { const [x, y] = at.split(',').map(Number); for (const k of reachable({ ...b, units: [] }, { ...u, x, y }).keys()) seen.add(k); }
    expect(seen.has(`${DEPOT.x},${DEPOT.y}`)).toBe(true);
  });
  it('승부가 큰 싸움의 결과에 남고 두 번 일어나지 않는다', () => {
    for (const [result, winner] of [['attackerWin', 'yuanshao'], ['defenderWin', 'caocao']] as const) {
      const s = end(guandu('caocao'), result);
      expect(s.battle).toBeNull();
      expect(s.greatWar).toMatchObject({ fought: true, battle: winner });
      expect(s.eventQueue!.some((n) => n.eventId === 'guandu-fought')).toBe(true);
      expect(runEvents({ ...s, eventQueue: [], monthsPlayed: s.monthsPlayed + 1 }).eventQueue!.some((n) => n.eventId === 'guandu-battle' || n.eventId === 'wuchao')).toBe(false);
    }
  });
  it('원소로도 맡겨서 치를 수 있고, 상관없는 세력에게는 일어나지 않는다', () => {
    const s = resolveNotice(upTo(runEvents(rivals('yuanshao')), 'guandu-battle'), 1);
    expect(s.battle).toBeNull();
    expect(s.greatWar!.fought).toBe(true);
    expect(runEvents(rivals('liubiao')).eventQueue!.some((n) => n.eventId === 'guandu-battle')).toBe(false);
  });
  it('맞닿은 땅이 없으면 싸움터를 만들지 않는다', () => {
    const s = rivals('caocao');
    for (const c of s.cities) if (c.forceId === 'caocao') c.forceId = 'liubiao';
    expect(makeGuandu(s)).toBeNull();
  });
});

describe('호로관 전투', () => {
  it('유비로 하면 삼형제가 앞장서고 여포가 관문 앞에 선다', () => {
    const b = resolveNotice(hulaoEve('liubei'), 0).battle!;
    const ids = b.units.map((u) => u.officerId);
    for (const id of ['liubei', 'guanyu', 'zhangfei', 'lubu']) expect(ids).toContain(id);
    expect(b.fort!.hp[HULAO_GATE]).toBeGreaterThan(0);
    noOverlap(b);
  });
  it('삼형제가 여포를 에워싸면 함께 일기토를 건다', () => {
    const b = resolveNotice(hulaoEve('liubei'), 0).battle!;
    const u = (id: string) => b.units.find((v) => v.officerId === id)!;
    Object.assign(u('lubu'), { x: 5, y: 6 }); Object.assign(u('zhangfei'), { x: 4, y: 6 }); Object.assign(u('guanyu'), { x: 5, y: 5 }); Object.assign(u('liubei'), { x: 4, y: 5 });
    const out = duel(b, { seed: 1 }, u('zhangfei').id, u('lubu').id);
    expect(out.log.some((l) => l.includes('의형제가 함께'))).toBe(true);
    Object.assign(u('guanyu'), { x: 0, y: 0 }); Object.assign(u('liubei'), { x: 0, y: 1 });
    expect(duel(b, { seed: 1 }, u('zhangfei').id, u('lubu').id).log.some((l) => l.includes('의형제가 함께'))).toBe(false);
  });
  it('여포가 무너지면 동탁군의 사기가 꺾인다', () => {
    const b = resolveNotice(hulaoEve('liubei'), 0).battle!;
    const lubu = b.units.find((v) => v.officerId === 'lubu')!, mate = b.units.find((v) => v.side === 'defend' && v !== lubu)!;
    const before = mate.morale;
    damage(b, { seed: 1 }, lubu, lubu.troops, 0);
    expect(mate.morale).toBe(before - SETPIECE.championFall);
  });
  it('이기면 낙양이 흔들리고, 동탁으로도 싸울 수 있다', () => {
    const eve = resolveNotice(hulaoEve('caocao'), 0);
    const won = end(eve, 'attackerWin');
    expect(cityById(won, 'luoyang').troops).toBeLessThan(cityById(eve, 'luoyang').troops);
    expect(cityById(won, 'luoyang').forceId).toBe('dongzhuo');
    expect(won.eventQueue!.some((n) => n.eventId === 'hulao-after')).toBe(true);
    const dong = end(resolveNotice(hulaoEve('dongzhuo'), 0), 'defenderWin');
    expect(dong.eventQueue!.find((n) => n.eventId === 'hulao-after')!.title).toBe('흩어지는 연합');
  });
  it('낙양을 동탁이 잃었으면 일어나지 않는다', () => {
    const s = { ...createGame(s189, 3, 'normal', 'liubei'), year: 190, month: 2, monthsPlayed: 4 };
    cityById(s, 'luoyang').forceId = 'yuanshao';
    expect(runEvents(s).eventQueue!.some((n) => n.eventId === 'hulao')).toBe(false);
  });
});
