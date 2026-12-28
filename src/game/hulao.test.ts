import { expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { makeHulao } from './hulao';
import { createGame } from './state';

it('연합군인 플레이어가 보낼 군사가 없으면 호로관 전투가 열리지 않고, 게임도 멈추지 않는다', () => {
  const s = createGame(scenarioData as Scenario, 3, 'normal', 'caocao');
  expect(makeHulao(s)?.attackerForceId).toBe('caocao');
  for (const c of s.cities) if (c.forceId === 'caocao') c.troops = 500;
  expect(makeHulao(s)).toBeNull();
});
