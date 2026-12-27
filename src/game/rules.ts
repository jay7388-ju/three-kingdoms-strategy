/** 밸런스 수치. 밸런스 조정은 이 파일만 고치면 된다. */
export const RULES = {
  maxStat: 999, // 농업·상업·방어 상한
  devCost: 100, // 농업·상업·성벽 명령 비용 (금)
  devFalloff: 1.25, // 개발 체감: 수치가 최대의 1.25배에 가까울수록 상승량이 줄어든다
  draftCost: 200, // 징병 비용 (금)
  draftBase: 1000, // 징병 기본 병력
  draftPerCharisma: 20, // 매력 1당 추가 병력
  draftMaxPopShare: 0.05, // 한 번에 인구의 5%까지만 징병
  rewardCost: 100, // 포상 비용 (금)
  goldPerCommerce: 0.5, // 상업 1당 월 금 수입 (인구 20만 기준)
  foodPerAgriculture: 25, // 농업 1당 수확 (인구 20만 기준)
  harvestMonth: 7, // 수확하는 달
  foodPerGold: 3, // 시장에서 금 1로 사는 병량. 상업 1은 1년에 금 6, 농업 1은 병량 25라 4쯤이 본전이고, 사는 쪽이 조금 손해다
  troopsPerFood: 20, // 병사 20명이 병량 1 소모
  starvationLoss: 0.1, // 병량이 바닥나면 병사 10% 이탈
  popGrowth: 0.004, // 월 인구 증가율 (농업 500 기준)
  maxPopulation: 800000,
  recruitFarPenalty: 0.15, // 이웃 도시의 재야 장수를 등용할 때 깎이는 성공 확률
  leaveLoyalty: 40, // 충성도가 이보다 낮으면 떠날 수 있다
  // AI
  aiAttackRatio: 0.92, // AI끼리: 상대 전력보다 이만큼 강해야 공격한다 (8단계: 1.25 → 1.12, 9단계 2차: 장수가 늘어 수비가 단단해져서 → 0.92. 공성 승률이 9할이라 조금 대담해도 된다)
  aiAggression: 0.45, // 공격 조건이 맞을 때 실제로 공격할 확률 (한 세력 한 달에 한 번)
  aiKeepTroops: 0.2, // 출진할 때 도시에 남겨 두는 병력 비율
  aiRewardBelow: 65, // 이 충성도보다 낮은 장수에게 포상
};

export type Difficulty = 'easy' | 'normal' | 'hard';

/** 난이도: AI가 플레이어를 얼마나 거세게 노리는가 */
export const DIFFICULTY: Record<Difficulty, {
  name: string;
  desc: string;
  graceMonths: number; // 시작 후 이 기간에는 AI가 플레이어 도시를 공격하지 않는다
  vsPlayerRatio: number; // 플레이어 도시를 칠 때 필요한 전력 비
  aggression: number; // AI 공격 확률
  aiRest: number; // AI 세력이 한 번 출진한 뒤 다음 출진까지 쉬는 달 수
}> = {
  easy: { name: '쉬움', desc: '첫 1년은 공격받지 않고, 적이 신중해요', graceMonths: 12, vsPlayerRatio: 1.7, aggression: 0.3, aiRest: 4 },
  normal: { name: '보통', desc: '첫 6개월은 공격받지 않아요', graceMonths: 6, vsPlayerRatio: 1.4, aggression: 0.4, aiRest: 3 },
  hard: { name: '어려움', desc: '처음부터 사방에서 노려요', graceMonths: 0, vsPlayerRatio: 1.25, aggression: RULES.aiAggression, aiRest: 2 },
};
