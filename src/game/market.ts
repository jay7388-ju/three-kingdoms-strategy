// 47단계: 시장에서 금으로 병량을 산다. 값은 RULES.foodPerGold로 늘 같고, 되팔 수는 없다.
import type { City } from '../data/types';
import { RULES } from './rules';
import { foodUpkeep, type GameState } from './state';

/** 금으로 살 수 있는 병량 */
export const foodFor = (gold: number) => gold * RULES.foodPerGold;

/** 다음 수확까지 모자라는 병량. 넉넉하면 0 */
export const foodShort = (s: GameState, c: City) =>
  Math.max(0, foodUpkeep(c) * ((RULES.harvestMonth - s.month + 12) % 12) - c.food);

/** 다음 수확까지 버틸 병량을 사는 금 (10 단위로 올림). limit을 넘지 않는다 */
export const goldToHarvest = (s: GameState, c: City, limit: number = c.gold) =>
  Math.max(0, Math.min(limit, Math.ceil(foodShort(s, c) / RULES.foodPerGold / 10) * 10));
