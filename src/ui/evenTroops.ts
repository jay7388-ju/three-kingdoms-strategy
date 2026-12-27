import { MIN_UNIT_TROOPS } from '../game/war';

/** 병사를 부대 수로 고르게 나눈 값 (100명 단위, 적어도 부대 최소 병력) */
export const evenShare = (troops: number, units: number) => Math.max(MIN_UNIT_TROOPS, Math.floor(troops / Math.max(1, units) / 100) * 100);

/**
 * 부대를 넣거나 뺀 뒤 저마다 거느릴 병력. 한꺼번에 맞춘 숫자(same)가 있으면 지키되,
 * 도시 병사가 모자라면 나눌 수 있는 만큼으로 줄인다. 없으면 usual을 고르게 나눈다
 */
export const troopsAfterToggle = (same: number, cityTroops: number, usual: number, units: number) =>
  same ? Math.min(same, evenShare(cityTroops, units)) : evenShare(usual, units);
