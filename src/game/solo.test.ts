import { describe, expect, it } from 'vitest';
import { autoBattleKeepPlayer } from './autoplay';
import { resolveNotice } from './events';
import { createSolo, SOLO } from './solo';
import { applyReward, eliteOpen, gains, MEDAL_NAME, medalOf, openRewards, recordKey, SOLO_IDS, titlesOf } from './soloRecords';
import { gradeOf } from './soloScore';
import { SCENARIOS } from '../data/scenarios';
import { createGame, officerById, playerForce, cityById, type GameState } from './state';
import { resolveBattle } from './war';

const toBattle = (s: GameState) => { for (let i = 0; i < 9 && s.eventQueue!.length; i++) s = resolveNotice(s, s.eventQueue![0].options ? 0 : undefined); return s; };
const troops = (s: GameState, side: string) => s.battle!.units.filter((u) => u.side === side).reduce((a, u) => a + u.troops, 0);
const ALL = SOLO_IDS.flatMap((id) => SOLO[id].forces.map((f) => [id, f] as const));

describe('단판 결전', () => {
  it.each(ALL)('%s: %s로 시작하면 바로 싸우고, 끝나면 점수만 남는다', (id, f) => {
    const s = toBattle(createSolo(id, f, 'normal', { seed: 11 }));
    expect(s.battle!.setpiece!.id).toBe(id);
    const mine = s.battle!.attackerForceId === f ? 'attack' : 'defend';
    expect(mine === 'attack' || s.battle!.defenderForceId === f).toBe(true);
    const end = resolveBattle(autoBattleKeepPlayer(JSON.parse(JSON.stringify(s)) as GameState));
    const score = end.solo!.score!;
    expect(end.battle).toBeNull();
    expect(end.eventQueue).toEqual([]);
    expect(end.officers.some((o) => o.captiveOf)).toBe(false);
    expect(score.total).toBe(score.lines.reduce((a, l) => a + l.points, 0));
    expect(score.total).toBeLessThanOrEqual(100);
    if (!score.won) expect(['C', 'D', 'B']).toContain(score.grade); // 지면 A는 받을 수 없다
  });
  it.each(ALL)('%s: %s 맹장전은 어려움보다 적이 많다', (id, f) => {
    const [hard, elite] = [false, true].map((e) => toBattle(createSolo(id, f, 'hard', { elite: e, seed: 11 })));
    const foe = hard.battle!.attackerForceId === f ? 'defend' : 'attack', me = foe === 'attack' ? 'defend' : 'attack';
    expect(troops(elite, foe)).toBeGreaterThan(troops(hard, foe));
    expect(troops(elite, me)).toBe(troops(hard, me));
  });
  it('관도에서 오소를 태우면 조조는 10점을 받고 원소는 잃는다', () => {
    const goal = (f: string, burnt: boolean) => {
      const s = toBattle(createSolo('guandu', f, 'normal', { seed: 1 }));
      s.battle!.depot!.burnt = burnt;
      s.battle!.result = 'defenderWin';
      return resolveBattle(s).solo!.score!.lines.find((l) => l.label.includes('오소'))!.points;
    };
    expect([goal('caocao', true), goal('caocao', false), goal('yuanshao', true), goal('yuanshao', false)]).toEqual([10, 0, 0, 10]);
  });
});

describe('단판 기록과 보상', () => {
  it('훈장 그림이 전투마다 셋씩 있다', () => {
    const files = Object.keys(import.meta.glob('/public/medals/*.webp'));
    for (const id of SOLO_IDS) for (const m of Object.keys(MEDAL_NAME)) expect(files).toContain(`/public/medals/${id}-${m}.webp`);
  });
  const S = 90, A = 75, B = 60;
  it('등급에 따라 훈장이 나오고, S라야 맹장전이 열린다', () => {
    expect([S, A, B, 40, 10].map(gradeOf)).toEqual(['S', 'A', 'B', 'C', 'D']);
    const r = { [recordKey('guandu', 'caocao')]: A };
    expect(medalOf(r, 'guandu', 'caocao')).toBe('silver');
    expect(medalOf(r, 'guandu', 'yuanshao')).toBeNull();
    expect(eliteOpen(r, 'guandu')).toBe(false);
    expect(eliteOpen({ [recordKey('guandu', 'caocao')]: S }, 'guandu')).toBe(true);
    expect(eliteOpen({ [recordKey('guandu', 'caocao')]: S }, 'hulao')).toBe(false);
  });
  it('칭호는 조건을 채운 것만, 기록이 없으면 아무것도 없다', () => {
    expect(titlesOf({})).toEqual([]);
    expect(openRewards({})).toEqual([]);
    expect(titlesOf({ [recordKey('hulao', 'dongzhuo')]: A })).toEqual(['철벽의 관문지기']);
    const all = Object.fromEntries(ALL.flatMap(([id, f]) => [[recordKey(id, f), S], [recordKey(id, f, true), S]]));
    expect(titlesOf(all).at(-1)).toBe('천하무쌍');
  });
  it('새로 얻은 것만 알려 준다', () => {
    const key = recordKey('cliffs', 'sunquan'), after = { [key]: S };
    expect(gains({}, after, 'cliffs', 'sunquan', false)).toEqual(['금훈장', '칭호 「동남풍을 부른 자」', '적벽대전 맹장전이 열렸어요', '새 게임 보상: 군자금, 백우선']);
    expect(gains(after, after, 'cliffs', 'sunquan', false)).toEqual([]);
  });
  it('보상은 고른 것 하나만 들어가고, 보물이 셋인 군주면 다른 장수가 맡는다', () => {
    const game = (sc: string, f: string) => createGame(SCENARIOS.find((x) => x.id === sc)!, 3, 'normal', f);
    const plain = game('189-anti-dongzhuo', 'liubei'), lord = playerForce(plain).rulerId, home = officerById(plain, lord).cityId;
    expect(applyReward(game('189-anti-dongzhuo', 'liubei'), null)).toEqual(plain);
    expect(cityById(applyReward(game('189-anti-dongzhuo', 'liubei'), 'gold'), home).gold).toBe(cityById(plain, home).gold + 1500);
    const fan = applyReward(game('189-anti-dongzhuo', 'liubei'), 'solo-fan');
    expect(officerById(fan, lord).stats.intelligence).toBe(officerById(plain, lord).stats.intelligence + 3);
    const cao = applyReward(game('208-red-cliffs', 'caocao'), 'solo-crown');
    const owner = cao.items!.find((i) => i.id === 'solo-crown')!.ownerId!;
    expect(owner).not.toBe('caocao');
    expect(officerById(cao, owner).forceId).toBe('caocao');
  });
});
