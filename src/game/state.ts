import type { City, Force, Officer, Scenario } from '../data/types';

export interface GameState {
  year: number;
  month: number; // 1~12, 한 달 = 한 턴
  forces: Force[];
  cities: City[];
  officers: Officer[];
  log: string[];
}

export function createGame(scenario: Scenario): GameState {
  return {
    year: scenario.startYear,
    month: scenario.startMonth,
    forces: structuredClone(scenario.forces),
    cities: structuredClone(scenario.cities),
    officers: structuredClone(scenario.officers),
    log: [`${scenario.startYear}년 ${scenario.startMonth}월, ${scenario.title} 시작`],
  };
}

/** 월말 처리: 수입을 넣고 다음 달로 넘긴다. 상태를 바꾸지 않고 새 상태를 돌려준다. */
export function endTurn(state: GameState): GameState {
  const next = structuredClone(state);
  for (const city of next.cities) {
    if (!city.forceId) continue;
    city.gold += Math.floor(city.commerce / 2); // 매달 상업 수입
    if (next.month === 7) city.food += city.agriculture * 20; // 7월 수확
    city.food = Math.max(0, city.food - Math.floor(city.troops / 20)); // 병량 소모
  }
  next.month += 1;
  if (next.month > 12) {
    next.month = 1;
    next.year += 1;
  }
  next.log = [`${next.year}년 ${next.month}월`, ...next.log].slice(0, 50);
  return next;
}

export const forceOf = (state: GameState, id: string | null) =>
  state.forces.find((f) => f.id === id) ?? null;

export const officersIn = (state: GameState, cityId: string) =>
  state.officers.filter((o) => o.cityId === cityId);

export const seasonOf = (month: number) =>
  month <= 3 ? '봄' : month <= 6 ? '여름' : month <= 9 ? '가을' : '겨울';
