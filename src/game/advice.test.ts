import { describe, expect, it } from 'vitest';
import { HELP, searchHelp } from '../data/help';
import { SCENARIOS } from '../data/scenarios';
import { adviceFor, adviserOf } from './advice';
import { addPact } from './diplomacy';
import { foodUpkeep, isRuler, playerForce, type GameState, createGame } from './state';
import { autoBattleKeepPlayer } from './autoplay';
import { startNextPending } from './ai';
import { advanceMonth, checkOutcome } from './turn';
import { resolveBattle } from './war';

const start = (i = 0) => createGame(SCENARIOS[i], 7, 'hard');
const home = (s: GameState) => s.cities.find((c) => c.forceId === playerForce(s).id && s.officers.some((o) => o.cityId === c.id && o.forceId === c.forceId))!;

describe('책사의 조언', () => {
  it('모든 이야기에서 3년 동안 늘 할 말이 있고, 갈 곳은 우리 도시이며, 상태를 바꾸지 않는다', () => {
    for (let i = 0; i < SCENARIOS.length; i++) {
      let s = start(i);
      for (let m = 0; m < 36 && !s.outcome; m++) {
        const before = JSON.stringify(s);
        const list = adviceFor(s);
        expect(JSON.stringify(s)).toBe(before);
        expect(list.length).toBeGreaterThan(0);
        expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
        for (const a of list) {
          expect(a.title + a.text).not.toMatch(/undefined|NaN|null|Infinity/);
          if (a.cityId) expect(s.cities.find((c) => c.id === a.cityId)!.forceId).toBe(playerForce(s).id);
        }
        s = advanceMonth(s);
        while (s.battle) {
          s = checkOutcome(resolveBattle(autoBattleKeepPlayer(s)));
          if (!s.outcome) s = startNextPending(s);
        }
      }
    }
  });

  it('떠날 듯한 장수를 가장 먼저 알린다', () => {
    const s = start();
    const o = s.officers.find((x) => x.forceId === playerForce(s).id && !isRuler(s, x.id))!;
    o.loyalty = 20;
    expect(adviceFor(s)[0]).toMatchObject({ id: 'loyalty', urgent: true, building: 'office', cityId: o.cityId });
  });

  it('수확까지 병량이 모자라면 알리고, 넉넉하면 말하지 않는다', () => {
    const s = start();
    const c = home(s);
    s.month = 9;
    c.troops = 20000;
    c.food = foodUpkeep(c) * 2;
    expect(adviceFor(s).find((a) => a.id === `food-${c.id}`)).toMatchObject({ urgent: true, building: 'fields' });
    c.food = foodUpkeep(c) * 12;
    expect(adviceFor(s).some((a) => a.id === `food-${c.id}`)).toBe(false);
  });

  it('강한 적이 맞닿으면 경고하지만, 약속이 있거나 공격받지 않는 기간이면 하지 않는다', () => {
    const s = start();
    const me = playerForce(s).id;
    const c = home(s);
    const foe = s.cities.find((x) => x.id === c.neighbors[0])!;
    foe.forceId = s.forces.find((f) => f.id !== me)!.id;
    foe.troops = 200000;
    foe.training = 90;
    s.officers.find((o) => o.forceId === foe.forceId)!.cityId = foe.id;
    c.troops = 1000;
    const warned = (x: GameState) => adviceFor(x).some((a) => a.id === `threat-${c.id}` && a.urgent);
    expect(warned(s)).toBe(true);
    expect(warned({ ...s, difficulty: 'easy' })).toBe(false);
    for (const f of s.forces) if (f.id !== me) addPact(s, me, f.id, 'truce');
    expect(warned(s)).toBe(false);
    expect(adviceFor(s).some((a) => a.id === `attack-${foe.id}`)).toBe(false);
  });

  it('조언하는 사람은 군주가 아닌 아군이다', () => {
    const s = start();
    const o = adviserOf(s)!;
    expect(o.forceId).toBe(playerForce(s).id);
    expect(isRuler(s, o.id)).toBe(false);
  });
});

describe('도움말', () => {
  it('빈 설명이나 깨진 값이 없다', () => {
    expect(JSON.stringify(HELP)).not.toMatch(/undefined|NaN|Infinity/);
    for (const t of HELP) for (const s of t.sections) expect((s.items ?? s.table?.rows ?? []).length, s.h).toBeGreaterThan(0);
  });
  it('낱말로 찾는다 (띄어쓰기는 가리지 않는다)', () => {
    expect(searchHelp('화공')[0].topic.id).toBe('cliffs');
    expect(searchHelp('충차').length).toBeGreaterThan(0);
    expect(searchHelp('이동취소').length).toBeGreaterThan(0);
    expect(searchHelp('없는낱말')).toEqual([]);
    expect(searchHelp('  ')).toEqual([]);
  });
});
