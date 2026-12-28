import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { atWar } from './diplomacy';
import { resolveNotice, runEvents } from './events';
import { autoBattleKeepPlayer } from './autoplay';
import { startNextPending } from './ai';
import { cityById, createGame, isRuler, playerForce, type GameState } from './state';
import { advanceMonth, checkOutcome } from './turn';
import { resolveBattle } from './war';

const [s189, , s208] = SCENARIOS;
const at = (s: GameState, year: number, month: number) => ({ ...s, year, month });

describe('시나리오 데이터', () => {
  for (const sc of SCENARIOS) {
    it(`${sc.title}: 도시 연결, 장수 위치, 군주, 고를 수 있는 세력이 맞다`, () => {
      const ids = new Set(sc.cities.map((c) => c.id));
      for (const c of sc.cities) for (const n of c.neighbors) expect(sc.cities.find((x) => x.id === n)!.neighbors).toContain(c.id);
      for (const o of sc.officers) expect(ids.has(o.cityId), o.name).toBe(true);
      for (const f of sc.forces) {
        const r = sc.officers.find((o) => o.id === f.rulerId)!;
        expect(r.forceId).toBe(f.id);
        expect(sc.cities.find((c) => c.id === r.cityId)!.forceId, `${f.name} 군주 위치`).toBe(f.id);
      }
      for (const o of sc.officers) if (o.forceId) expect(sc.cities.find((c) => c.id === o.cityId)!.forceId, o.name).toBe(o.forceId);
      expect(new Set(sc.officers.map((o) => o.id)).size).toBe(sc.officers.length);
      for (const id of sc.playable ?? []) expect(sc.forces.some((f) => f.id === id)).toBe(true);
    });
  }
  it('고른 세력으로 시작한다', () => {
    const s = createGame(s208, 1, 'normal', 'sunquan');
    expect(playerForce(s).id).toBe('sunquan');
    expect(s.forces.filter((f) => f.isPlayer).length).toBe(1);
  });
});

describe('역사 사건', () => {
  it('도겸이 죽으면 서주는 유비에게 넘어가지만, 내가 도겸이면 후계자가 잇는다', () => {
    for (const me of ['taoqian', 'caocao']) {
      const s0 = at(createGame(s189, 1, 'normal', me), 194, 12);
      for (const n of cityById(s0, 'xiaopei').neighbors) if (cityById(s0, n).forceId !== 'taoqian') cityById(s0, n).forceId = 'liubei';
      s0.firedEvents = ['coalition', 'move-capital', 'sunjian-death', 'lianhuan'];
      const s = checkOutcome(runEvents(s0));
      expect(s.officers.some((o) => o.id === 'taoqian')).toBe(false);
      expect(cityById(s, 'xiapi').forceId).toBe(me === 'taoqian' ? 'taoqian' : 'liubei');
      if (me === 'taoqian') { expect(s.outcome).toBeFalsy(); expect(s.officers.find((o) => o.id === playerForce(s).rulerId)?.forceId).toBe('taoqian'); }
    }
  });
  it('190년 1월 반동탁연합: 제후끼리 동맹, 동탁과는 아니다', () => {
    const s = runEvents(at(createGame(s189, 1), 190, 1));
    expect(atWar(s, 'caocao', 'yuanshao')).toBe(false);
    expect(atWar(s, 'caocao', 'dongzhuo')).toBe(true);
    expect(s.eventQueue!.map((n) => n.title)).toContain('반동탁연합');
    expect(resolveNotice(s).eventQueue!.length).toBe(s.eventQueue!.length - 1);
  });
  it('사건은 한 번만 일어난다', () => {
    let s = runEvents(at(createGame(s189, 1), 190, 1));
    const n = s.eventQueue!.length;
    s = runEvents(s);
    expect(s.eventQueue!.length).toBe(n);
  });
  it('손견이 전사하면 손책이 뒤를 잇는다', () => {
    const s = runEvents(at(createGame(s189, 1), 191, 4));
    expect(s.officers.some((o) => o.id === 'sunjian')).toBe(false);
    expect(isRuler(s, 'sunce')).toBe(true);
  });
  it('연환계: 동탁이 죽고 여포는 떠돌이가 된다', () => {
    const s = runEvents(at(createGame(s189, 1), 192, 4));
    expect(s.officers.some((o) => o.id === 'dongzhuo')).toBe(false);
    expect(s.officers.find((o) => o.id === 'lubu')!.forceId).toBeNull();
    const f = s.forces.find((x) => x.id === 'dongzhuo')!;
    expect(isRuler(s, f.rulerId)).toBe(true);
  });
});

describe('두 시나리오를 오래 돌려도 상태가 어긋나지 않는다', () => {
  for (const sc of SCENARIOS) {
    it(sc.title, () => {
      for (const seed of [2, 8]) {
        let s = createGame(sc, seed, 'normal');
        for (let m = 0; m < 72 && !s.outcome; m++) {
          s = advanceMonth(s);
          while (s.battle || s.eventQueue?.length) {
            if (!s.battle) { s = resolveNotice(s, s.eventQueue![0].options ? 0 : undefined); continue; }
            s = autoBattleKeepPlayer(s);
            s = resolveBattle(s);
            s = checkOutcome(s);
            if (!s.outcome) s = startNextPending(s);
          }
          for (const f of s.forces) {
            if (!s.cities.some((c) => c.forceId === f.id)) continue;
            expect(isRuler(s, f.rulerId), `${s.year}.${s.month} ${f.name}`).toBe(true);
          }
          for (const o of s.officers) {
            const c = cityById(s, o.cityId);
            if (o.forceId && !o.captiveOf) expect(c.forceId, `${o.name} @ ${c.name}`).toBe(o.forceId);
          }
        }
      }
    }, 120000);
  }
});
