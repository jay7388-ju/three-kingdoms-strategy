// 34단계: 적의 차례를 한 부대씩 보여 주기, 기록 순서, 오소로 가는 부대
import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { resolveNotice } from '../game/events';
import { createSolo } from '../game/solo';
import { createGame, playerForce, type GameState } from '../game/state';
import { startExpedition, suggestType } from '../game/war';
import { attackUnit, endBattleTurn, reachable, runAI } from './battle';
import { aiRaid } from './field';
import type { BattleState } from './types';

/** 진류의 조조군이 복양을 친다 */
function siege(seed = 3): GameState {
  const s = createGame(SCENARIOS[0], seed, 'normal', 'caocao');
  const go = s.officers.filter((o) => o.cityId === 'chenliu' && o.forceId === playerForce(s).id).slice(0, 3);
  return startExpedition(s, 'chenliu', 'puyang', go.map((o) => ({ officerId: o.id, type: suggestType(o), troops: 3000 })));
}
const guandu = (seed: number) => {
  let s = createSolo('guandu', 'caocao', 'normal', { seed });
  for (let i = 0; i < 10 && !s.battle; i++) s = resolveNotice(s, 0);
  return s;
};

describe('적의 차례를 한 부대씩', () => {
  it('장면을 받아도 결과는 그대로이고, 장면마다 적 한 부대만 움직인다', () => {
    for (let seed = 1; seed <= 4; seed++) {
      let plain = guandu(seed).battle!, shown = plain;
      const r1 = { seed }, r2 = { seed };
      for (let day = 0; day < 12 && !plain.result; day++) {
        plain = endBattleTurn(plain, r1, 'defend');
        const steps: BattleState[] = [];
        let before = shown;
        shown = endBattleTurn(shown, r2, 'defend', (b) => {
          const walked = b.units.filter((u) => { const p = before.units.find((v) => v.id === u.id)!; return p.x !== u.x || p.y !== u.y; });
          expect(walked.length).toBeLessThanOrEqual(1);
          expect(walked.every((u) => u.side === 'attack')).toBe(true);
          steps.push(b);
          before = b;
        });
        expect(steps.length).toBeGreaterThan(0);
        expect({ ...shown, lastDuel: null }).toEqual({ ...plain, lastDuel: null });
        expect(shown.lastDuel).toBeNull(); // 일기토는 장면에만 남아 두 번 뜨지 않는다
      }
    }
  });
});

describe('전투 기록 순서', () => {
  it('무너뜨린 공격은 피해가 먼저, 무너졌다는 줄이 나중이다 (기록은 새 줄이 위)', () => {
    const b = structuredClone(siege().battle!);
    const a = b.units.find((u) => u.side === 'attack')!, d = b.units.find((u) => u.side === 'defend')!;
    Object.assign(a, { x: d.x - 1, y: d.y });
    d.troops = 1;
    const after = attackUnit(b, { seed: 1 }, a.id, d.id);
    const hit = after.log.findIndex((l) => l.startsWith(`${a.name} → ${d.name}`));
    const fall = after.log.findIndex((l) => l.startsWith(`${d.name} 부대가 무너졌다`));
    expect(fall).toBeGreaterThanOrEqual(0);
    expect(hit).toBeGreaterThan(fall);
  });
});

describe('오소로 가는 수비 AI', () => {
  it('길을 막은 적 옆에 서면 그냥 멈추지 않고 친다', () => {
    const b = structuredClone(guandu(1).battle!);
    b.depot!.known = true;
    const rider = b.units.find((u) => u.side === 'defend' && u.type === 'cavalry')!;
    const foe = b.units.find((u) => u.side === 'attack')!;
    b.units = [rider, foe];
    b.tiles = b.tiles.map(() => 'plain');
    // 창고로 가는 좁은 길: 다가간 자리 바로 앞에 적이 있다
    Object.assign(rider, { x: b.depot!.x + 4, y: b.depot!.y });
    Object.assign(foe, { x: b.depot!.x + 1, y: b.depot!.y });
    b.tiles = b.tiles.map((t, i) => (Math.floor(i / b.width) === b.depot!.y ? t : 'river'));
    const near = aiRaid(b, { seed: 1 }, rider, reachable(b, rider))!;
    expect(near.units[0]).toMatchObject({ x: foe.x + 1, y: foe.y, done: false });
    const after = runAI(b, { seed: 1 }, 'defend');
    expect(after.units[1].troops).toBeLessThan(foe.troops);
  });
});
