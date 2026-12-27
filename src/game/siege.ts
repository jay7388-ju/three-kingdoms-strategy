// 9단계: 성벽·성문 단계와 도시별 내구도, 공성 병기, 병종 강화
import type { City } from '../data/types';
import { TIER } from '../battle/rules';

/** 강화할 수 있는 기본 병종 */
export type Arm = 'spear' | 'cavalry' | 'archer';
export const ARMS: Arm[] = ['spear', 'cavalry', 'archer'];
/** 공성 병기 */
export type Engine = 'ram' | 'catapult';
export const ENGINES: Engine[] = ['ram', 'catapult'];

/** 병종 단계 이름 (1~3단계) */
export const TIER_NAMES: Record<Arm, [string, string, string]> = {
  spear: ['창병', '장창병', '극병'],
  cavalry: ['기병', '철기병', '호표기'],
  archer: ['궁병', '장궁병', '연노병'],
};
/** 전략 지도의 AI가 보는 단계별 값어치 (배율에 고유 능력까지 어림한 것. 전투 규칙은 battle/rules.ts의 TIER) */
export const TIER_WORTH = [1, 1.12, 1.25];
/** 높은 단계는 병량을 더 쓴다 (출진 병량 배율) */
export const TIER_FOOD = [1, 1.2, 1.4];
/** 다음 단계로 올리는 금 (index = 지금 단계) */
export const TIER_COST = [0, 1500, 3000];
/** 단계별 고유 능력 (설명용). 3단계는 2단계 능력도 지닌다 */
export const TIER_PERK: Record<Arm, [string, string, string]> = {
  spear: ['', '달려든 기병을 먼저 찌른다', '곁에 붙은 적까지 함께 벤다. 기병에 더 강하다'],
  cavalry: ['', '멀리 달려와 칠수록 세다', `공격한 뒤 ${TIER.againMove}칸 더 움직인다. 이동 +1`],
  archer: ['', `사거리 +${TIER.bowRange}`, '한 번에 두 번 쏜다. 멀어도 약해지지 않는다'],
};

/** 이 단계의 부대가 지닌 고유 능력들 (1단계와 병기는 없다) */
export const tierPerks = (type: string, tier = 1): string[] =>
  (ARMS as string[]).includes(type) ? TIER_PERK[type as Arm].slice(1, Math.max(1, Math.min(3, tier))) : [];

/** 성 단계: 1 토성, 2 석성, 3 견고한 성. 성문·성벽 한 칸의 기본 내구도 */
export const WALL_LEVELS = [
  { name: '토성', gate: 320, wall: 500 },
  { name: '석성', gate: 1000, wall: 1200 },
  { name: '견고한 성', gate: 1900, wall: 2200 },
];
/** 다음 단계로 개축하는 금 (index = 지금 단계) */
export const WALL_UPGRADE_COST = [0, 2000, 4000];

export const ENGINE_INFO: Record<Engine, { name: string; cost: number; desc: string }> = {
  ram: { name: '충차', cost: 600, desc: '성문에 붙어 크게 부순다. 느리고 부대끼리 싸움에는 약하다' },
  catapult: { name: '발석차', cost: 900, desc: '2~5칸 밖에서 성벽·성문과 적 부대를 친다. 붙으면 약하다' },
};

/**
 * 도시마다 처음 성 단계와 견고함(내구도 배율). 도읍·요충지·험한 곳은 높고 작은 성은 낮다.
 * 이름으로 찾는다 (두 시나리오가 같은 도시를 쓴다). 없으면 토성, 배율 1.
 */
const FORTS: Record<string, [level: number, fort: number]> = {
  낙양: [3, 1.2], 장안: [3, 1.25], 업: [2, 1.15], 허창: [2, 1.1], 성도: [2, 1.2], 한중: [2, 1.35],
  양양: [2, 1.25], 건업: [2, 1.1], 수춘: [2, 1.05], 남피: [2, 1.0], 하비: [2, 1.15], 오: [2, 1.0],
  강릉: [1, 1.2], 영안: [1, 1.3], 진양: [1, 1.15], 천수: [1, 1.1], 강주: [1, 1.15], 무위: [1, 1.05],
  소패: [1, 0.8], 복양: [1, 0.85], 여남: [1, 0.9], 진류: [1, 0.9], 평원: [1, 0.9], 영릉: [1, 0.85], 계양: [1, 0.85],
};
export const baseFort = (name: string) => FORTS[name] ?? [1, 1];

export const wallLevel = (c: City) => c.wallLevel ?? baseFort(c.name)[0];
export const fortFactor = (c: City) => baseFort(c.name)[1];
export const fortDamage = (c: City) => c.fortDamage ?? 0;
export const tiersOf = (c: City): Record<Arm, number> => ({ spear: 1, cavalry: 1, archer: 1, ...(c.tiers ?? {}) });
export const enginesOf = (c: City): Record<Engine, number> => ({ ram: 0, catapult: 0, ...(c.engines ?? {}) });

/** 성문·성벽 한 칸의 최대 내구도. 성 단계 × 도시 견고함 × 방어도(성벽 보수로 오른다) */
export function structureMax(c: City, kind: 'gate' | 'wall'): number {
  const lv = WALL_LEVELS[wallLevel(c) - 1];
  return Math.round(lv[kind] * fortFactor(c) * (0.7 + Math.min(999, c.defense) * 0.0006));
}

/** 전략 지도의 AI 판단용: 성이 수비 전력을 얼마나 키우는가 (부서진 만큼 줄어든다) */
export function wallStrength(c: City): number {
  return 1 + 0.22 * (wallLevel(c) - 1) * fortFactor(c) * (1 - fortDamage(c)) + 0.08 * (fortFactor(c) - 1);
}

export const tierName = (type: string, tier = 1) =>
  (ARMS as string[]).includes(type) ? TIER_NAMES[type as Arm][Math.max(1, Math.min(3, tier)) - 1] : ENGINE_INFO[type as Engine]?.name ?? type;
