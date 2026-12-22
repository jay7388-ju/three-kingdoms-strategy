import { describe, expect, it } from 'vitest';
import { makeField } from '../battle/battle';
import { guanduField } from '../battle/field';
import { SCENARIOS } from '../data/scenarios';
import { terrainProfile } from '../data/terrain';
import { fordCells } from './fieldArt';

const W = 16, H = 12;
const rows = (cells: number[]) => [...new Set(cells.map((i) => Math.floor(i / W)))];

describe('전장 그림: 여울 자리', () => {
  it('관도의 여울 다섯 줄을 모두 찾는다', () => {
    expect(rows(fordCells(guanduField().tiles, W, H))).toEqual([2, 5, 7, 10, 11]);
  });

  it('여울은 언제나 지나갈 수 있는 평지이고, 강이 없는 도시에는 없다', () => {
    for (const c of SCENARIOS[0].cities) {
      const p = terrainProfile(c.x, c.y);
      const { tiles } = makeField(c.id, p);
      const fords = fordCells(tiles, W, H);
      for (const i of fords) expect(tiles[i]).toBe('plain');
      if (!tiles.includes('river')) expect(fords).toEqual([]);
    }
  });
});
