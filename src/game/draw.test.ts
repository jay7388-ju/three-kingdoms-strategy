import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { applyDraw, DRAW, drawCount, drawnOfficer, drawOfficers } from './draw';
import { FICTIONAL } from './officers';
import { nextRandom } from './random';
import { createGame, officerById, playerForce } from './state';

const roll = (seed: number) => { const s = { seed }; return () => nextRandom(s); };

describe('새 게임 장수 뽑기', () => {
  it('인원수와 등급이 정해 둔 확률대로 나온다', () => {
    const rnd = roll(1), n = 20000;
    const counts: Record<string, number> = {}, grades: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const c = drawCount(rnd), g = drawnOfficer(drawOfficers(1, rnd)[0]).grade;
      counts[c] = (counts[c] ?? 0) + 100 / n;
      grades[g] = (grades[g] ?? 0) + 100 / n;
    }
    for (const [k, v] of Object.entries(DRAW.count)) expect(Math.abs(counts[k] - v), `${k}명`).toBeLessThan(1.5);
    for (const [k, v] of Object.entries(DRAW.grade)) expect(Math.abs(grades[k] - v), k).toBeLessThan(1.5);
    expect(Object.keys(counts)).toEqual(['1', '2', '3']); // 다섯은 많다 (jay)
  });

  it('뽑은 수만큼 나오고 같은 장수는 두 번 나오지 않는다', () => {
    for (let seed = 0; seed < 300; seed++) {
      const ids = drawOfficers(5, roll(seed));
      expect(new Set(ids).size).toBe(5);
    }
    expect(new Set(drawOfficers(99, roll(1))).size).toBe(FICTIONAL.length);
  });

  it.each(SCENARIOS.flatMap((sc) => (sc.playable ?? [sc.forces.find((f) => f.isPlayer)!.id]).map((f) => [sc, f] as const)))('$id %s: 뽑힌 장수는 군주 곁에서 시작하고 어디에도 두 번 나오지 않는다', (sc, f) => {
    const plain = createGame(sc, 5, 'normal', f);
    const ids = [plain.officers.find((o) => o.fictional)!.id, ...plain.reserve!.filter((o) => o.fictional).slice(0, 4).map((o) => o.id)];
    const s = applyDraw(createGame(sc, 5, 'normal', f), ids);
    const home = officerById(s, playerForce(s).rulerId).cityId;
    const all = [...s.officers, ...s.reserve!].map((o) => o.id);
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(plain.officers.length + plain.reserve!.length);
    for (const id of ids) {
      const o = officerById(s, id);
      expect(o).toMatchObject({ forceId: f, cityId: home, loyalty: DRAW.loyalty });
      expect(o.hidden).toBeUndefined();
      expect(o.debutYear).toBeUndefined();
      expect(s.year - o.birthYear).toBeGreaterThanOrEqual(18);
      expect(s.year - o.birthYear).toBeLessThanOrEqual(26);
    }
  });

  it('뽑지 않으면 예전과 똑같이 시작한다', () => {
    expect(applyDraw(createGame(SCENARIOS[0], 5), [])).toEqual(createGame(SCENARIOS[0], 5));
  });
});
