import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { createGame } from './state';
import { marchTargets } from './war';

describe('출진할 수 있는 이웃', () => {
  it('우리 땅이 아닌 이웃만 나오고, 모두 우리 땅이면 비어 있다', () => {
    const s = createGame(SCENARIOS[0]);
    const me = s.forces.find((f) => f.isPlayer)!.id;
    const from = s.cities.find((c) => c.forceId === me)!;
    const all = from.neighbors.map((id) => s.cities.find((c) => c.id === id)!);
    all.forEach((c) => { c.forceId = me; });
    expect(marchTargets(s, from)).toEqual([]);
    all[0].forceId = null;
    expect(marchTargets(s, from)).toEqual([all[0]]);
  });
});
