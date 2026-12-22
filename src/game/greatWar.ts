// 11단계: 관도대전이 벌어지는 동안의 상태. 두 세력은 서로를 먼저 노린다
import type { GameState } from './state';

export interface GreatWar {
  start: number; // 시작한 monthsPlayed
  cities: { caocao: string[]; yuanshao: string[] }; // 시작할 때 가진 도시
  fought?: boolean; // 관도에서 결판을 냈다 (오소 기습도 그 안에서 벌어졌다)
  battle?: 'caocao' | 'yuanshao'; // 관도 결전에서 이긴 쪽
  side: 'caocao' | 'yuanshao' | null; // 플레이어가 도운 쪽
}

export const WAR_RULES = {
  minCities: 4, // 둘 다 이만큼 도시를 가지면 일어난다
  months: 12,
  winLead: 3, // 상대보다 이만큼 더 빼앗으면 일찍 끝난다
  battleAfter: 2, // 시작 몇 달 뒤 결전이 벌어지는가
  battleLead: 2, // 결전에서 이기면 빼앗은 도시 이만큼으로 친다
  wuchaoAfter: 3, // 시작 몇 달 뒤 오소 이야기가 나오는가
  rivalNeed: 0.8, // 서로를 칠 때 필요한 전력 비에 곱한다
  otherNeed: 1.25, // 그동안 다른 세력을 칠 때
  aggression: 1.5,
};

/** 관도대전 중이라면 그 세력의 맞수, 아니면 null */
export function warRival(s: GameState, forceId: string | null): string | null {
  if (!s.greatWar) return null;
  return forceId === 'caocao' ? 'yuanshao' : forceId === 'yuanshao' ? 'caocao' : null;
}
