// 22단계: 도시 레벨 (jay "각 도시별 레벨 시스템"). 레벨은 개발 상한·수입과 병종·성 단계를 여는 열쇠다.
// 땅이 정하는 상한(data/terrain.ts의 devCaps)은 그대로 두고, 그 안에서 레벨만큼만 개발할 수 있다.
import { devCaps } from '../data/terrain';
import { TOWER } from '../battle/rules';
import type { City } from '../data/types';

export const MAX_CITY_LEVEL = 5;

export const LEVEL_RULES = {
  devShare: 0.85, // 승격하려면 농업·상업이 지금 상한의 이만큼은 되어야 한다
  income: 0.05, // 레벨이 하나 오를 때마다 금·수확
  growth: 0.15, // 레벨이 하나 오를 때마다 인구 증가 속도
  draft: 1.25, // 대도시의 징병
  loyalty: 1, // 도성에 있는 장수의 충성이 달마다 오르는 양
  dropRest: 12, // 한 번 함락되어 레벨이 떨어지면 이 달 수 동안은 다시 떨어지지 않는다
};

export interface CityLevelInfo {
  name: string;
  cap: number; // 농업·상업 상한 (땅의 상한이 더 낮으면 그쪽)
  population: number; // 이 레벨로 승격할 때 필요한 인구
  cost: number; // 이 레벨로 승격하는 금
  perk: string; // 이 레벨에서 새로 열리는 것
}

/** 1~5레벨 (index = 레벨 − 1) */
export const CITY_LEVELS: CityLevelInfo[] = [
  { name: '고을', cap: 450, population: 0, cost: 0, perk: '' },
  { name: '군성', cap: 600, population: 150000, cost: 1200, perk: '궁병탑 1개, 석성 개축, 병종 2단계' },
  { name: '주성', cap: 750, population: 210000, cost: 3000, perk: '궁병탑 2개, 견고한 성 개축, 병종 3단계' },
  { name: '대도시', cap: 880, population: 330000, cost: 6000, perk: `궁병탑 3개, 징병 +${Math.round((LEVEL_RULES.draft - 1) * 100)}%` },
  { name: '도성', cap: 999, population: 420000, cost: 10000, perk: `궁병탑 4개, 이 도시 장수의 충성이 달마다 +${LEVEL_RULES.loyalty}` },
];

/** 병종 단계·성 단계(1~3)를 올리는 데 필요한 도시 레벨 (index = 올라갈 단계 − 1) */
export const LEVEL_FOR_STAGE = [1, 2, 3];

/**
 * 도시마다 [189년의 레벨, 207·208년의 레벨, 최고 레벨]. 여기 없는 작은 도시는 [1, 2, 3].
 * 같은 자리의 도시 이름이 시나리오마다 다를 수 있어(완·신야) id로 찾는다.
 */
const PLACES: Record<string, [early: number, late: number, max: number]> = {
  luoyang: [4, 3, 5], changan: [3, 3, 5], ye: [3, 4, 5], xuchang: [2, 4, 5], chengdu: [3, 3, 5], jianye: [2, 3, 5],
  xiangyang: [3, 3, 4], shouchun: [3, 3, 4], nanpi: [2, 3, 4], wu: [2, 3, 4],
  chenliu: [1, 2, 4], xiapi: [1, 2, 4], wan: [1, 2, 4], jiangling: [1, 2, 4], beiping: [1, 2, 4], changsha: [1, 2, 4], hanzhong: [1, 2, 4],
};
const placeOf = (id: string) => PLACES[id] ?? [1, 2, 3];

export const maxCityLevel = (c: City) => placeOf(c.id)[2];
export const cityLevel = (c: City) => c.level ?? 1;
/** 성벽 모서리에 서는 궁병탑: 2레벨부터 레벨마다 하나씩 */
export const towerCountAt = (level: number) => Math.min(TOWER.max, Math.max(0, level - 1));
export const towerCount = (c: City) => towerCountAt(cityLevel(c));
export const levelInfo = (c: City) => CITY_LEVELS[cityLevel(c) - 1];

/** 그 레벨에서의 농업·상업 상한: 레벨의 상한과 땅의 상한 중 낮은 쪽 */
export function capsAt(c: City, level: number): { agriculture: number; commerce: number; defense: number } {
  const land = devCaps(c), cap = CITY_LEVELS[level - 1].cap;
  return { agriculture: Math.min(land.agriculture, cap), commerce: Math.min(land.commerce, cap), defense: land.defense };
}
export const cityCaps = (c: City) => capsAt(c, cityLevel(c));

/** 레벨에 따른 수입·수확, 인구 증가, 징병 배율 */
export const levelIncome = (c: City) => 1 + LEVEL_RULES.income * (cityLevel(c) - 1);
export const levelGrowth = (c: City) => 1 + LEVEL_RULES.growth * (cityLevel(c) - 1);
export const levelDraft = (c: City) => (cityLevel(c) >= 4 ? LEVEL_RULES.draft : 1);

export interface Need { label: string; now: number; need: number; ok: boolean }

/** 다음 레벨로 승격하는 조건. 이 도시의 최고 레벨이면 null */
export function promotion(c: City): { level: number; info: CityLevelInfo; needs: Need[]; ready: boolean } | null {
  const level = cityLevel(c) + 1;
  if (level > maxCityLevel(c)) return null;
  const info = CITY_LEVELS[level - 1], caps = cityCaps(c);
  const need = (label: string, now: number, n: number): Need => ({ label, now, need: n, ok: now >= n });
  const needs = [
    need('농업', c.agriculture, Math.ceil(caps.agriculture * LEVEL_RULES.devShare)),
    need('상업', c.commerce, Math.ceil(caps.commerce * LEVEL_RULES.devShare)),
    need('인구', c.population, info.population),
  ];
  return { level, info, needs, ready: needs.every((n) => n.ok) };
}

/** 싸워서 함락된 도시는 한 레벨 떨어지고, 개발도 새 상한까지 줄어든다. 떨어졌으면 새 레벨을 돌려준다 */
export function dropLevel(c: City, turn: number): number | null {
  if (cityLevel(c) <= 1 || (c.levelLostAt !== undefined && turn - c.levelLostAt < LEVEL_RULES.dropRest)) return null;
  c.level = cityLevel(c) - 1;
  c.levelLostAt = turn;
  const caps = cityCaps(c);
  c.agriculture = Math.min(c.agriculture, caps.agriculture);
  c.commerce = Math.min(c.commerce, caps.commerce);
  return c.level;
}

/** 새 게임의 도시 레벨 */
export const startLevel = (c: City, startYear: number) => placeOf(c.id)[startYear < 200 ? 0 : 1];

/** 레벨이 없던 예전 저장: 시작 레벨에서, 이미 개발한 만큼 올려 준다 (개발 수치는 깎지 않는다) */
export function legacyLevel(c: City, startYear: number): number {
  let level = startLevel(c, startYear);
  while (level < maxCityLevel(c) && (c.agriculture > capsAt(c, level).agriculture || c.commerce > capsAt(c, level).commerce)) level++;
  return level;
}
