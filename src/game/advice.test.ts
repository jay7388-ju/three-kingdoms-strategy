import { describe, expect, it } from 'vitest';
import { HELP, searchHelp } from '../data/help';
import { SCENARIOS } from '../data/scenarios';
import { adviceFor, adviserOf } from './advice';
import { cityAdvice, type CityTask } from './cityAdvice';
import { costOf, runCommand, sendCargo } from './commands';
import { j } from './josa';
import { RULES } from './rules';
import { addPact } from './diplomacy';
import { foodUpkeep, isRuler, playerForce, type GameState, createGame } from './state';
import { autoBattleKeepPlayer } from './autoplay';
import { startNextPending } from './ai';
import { advanceMonth, checkOutcome } from './turn';
import { resolveBattle } from './war';

const start = (i = 0) => createGame(SCENARIOS[i], 7, 'hard');
const home = (s: GameState) => s.cities.find((c) => c.forceId === playerForce(s).id && s.officers.some((o) => o.cityId === c.id && o.forceId === c.forceId))!;

describe('책사의 조언', () => {
  // 배포 컴퓨터에서는 오래 걸려서 이야기마다 나누고 시간을 넉넉히 준다
  it.each(SCENARIOS.map((x, i) => [x.title, i] as const))('%s: 3년 동안 늘 할 말이 있고, 갈 곳은 우리 도시이며, 상태를 바꾸지 않는다', (_name, i) => {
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
  }, 30000);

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
    c.gold = 0;
    expect(adviceFor(s).find((a) => a.id === `food-${c.id}`)).toMatchObject({ urgent: true, building: 'fields' });
    c.gold = 3000; // 금이 있으면 병량을 살 수 있는 시장으로 보낸다
    expect(adviceFor(s).find((a) => a.id === `food-${c.id}`)).toMatchObject({ urgent: true, building: 'market' });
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

/** 추천을 그대로 실행한다 */
const follow = (s: GameState, t: CityTask) => (t.cargo ? sendCargo(s, t.officerId, t.target!, t.cargo) : runCommand(s, t.officerId, t.cmd, t.cmd === 'reward' ? t.officerId : t.target));

describe('성 안의 조언', () => {
  // 추천을 하나하나 실행해 보느라 오래 걸려서 이야기마다 나누고 시간을 넉넉히 준다
  it.each(SCENARIOS.map((x, i) => [x.title, i] as const))('%s: 3년 동안 추천이 그대로 실행되고, 장수와 금이 겹치지 않으며, 상태를 바꾸지 않는다', (_name, i) => {
    let s = start(i);
    for (let m = 0; m < 36 && !s.outcome; m++) {
      for (const c of s.cities.filter((x) => x.forceId === playerForce(s).id)) {
        const before = JSON.stringify(s);
        const list = cityAdvice(s, c);
        expect(JSON.stringify(s)).toBe(before);
        const work = list.filter((t) => t.cmd !== 'reward' && t.cmd !== 'appoint'); // 포상과 임명은 명령 횟수를 쓰지 않는다
        expect(new Set(work.map((t) => t.officerId)).size).toBe(work.length);
        expect(list.reduce((a, t) => a + (t.cmd === 'reward' ? RULES.rewardCost : costOf(c, t.cmd, t.target)), 0)).toBeLessThanOrEqual(c.gold);
        for (const t of list) {
          expect(t.title + t.why).not.toMatch(/undefined|NaN|null|Infinity/);
          expect(follow(s, t).ok, t.title).toBe(true);
        }
      }
      // 첫 추천을 하나씩 따라 하며 한 달을 보낸다
      for (const c of s.cities.filter((x) => x.forceId === playerForce(s).id)) {
        const t = cityAdvice(s, c)[0];
        if (t) s = follow(s, t).state;
      }
      s = advanceMonth(s);
      while (s.battle) {
        s = checkOutcome(resolveBattle(autoBattleKeepPlayer(s)));
        if (!s.outcome) s = startNextPending(s);
      }
    }
  }, 30000);

  it('명령을 다 내린 성에서는 할 일을 권하지 않는다', () => {
    const s = start();
    const c = home(s);
    for (const o of s.officers) o.loyalty = 100;
    expect(cityAdvice(s, c).length).toBeGreaterThan(0);
    s.acted = s.officers.map((o) => o.id);
    expect(cityAdvice(s, c).map((t) => t.cmd)).toEqual(['appoint']); // 태수 임명은 명령 횟수를 쓰지 않는다
    c.governorId = playerForce(s).rulerId;
    expect(cityAdvice(s, c)).toEqual([]);
  });

  it('병량이 모자라면 농업을 급한 일로 권하고 징병은 권하지 않는다', () => {
    const s = start();
    const c = home(s);
    s.month = 9;
    c.troops = 20000;
    c.food = foodUpkeep(c) * 2;
    const list = cityAdvice(s, c);
    expect(list.find((t) => t.cmd === 'farm')).toMatchObject({ urgent: true });
    expect(list.some((t) => t.cmd === 'draft')).toBe(false);
  });
});

describe('조사', () => {
  it('숫자는 읽는 소리에 맞춘다', () => {
    expect(['2,500', '382', '43', '7'].map((n) => j(n, '이가'))).toEqual(['2,500이', '382가', '43이', '7이']);
    expect(j('7', '으로')).toBe('7로');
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
