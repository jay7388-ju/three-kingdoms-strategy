// 게임 데이터 형식. JSON 데이터 파일은 이 타입을 따른다.

export type ForceId = string;
export type CityId = string;
export type OfficerId = string;

/** 장수 능력치 (1~100) */
export interface Stats {
  leadership: number; // 통솔
  war: number; // 무력
  intelligence: number; // 지력
  politics: number; // 정치
  charisma: number; // 매력
}

export interface Officer {
  id: OfficerId;
  name: string; // 이름 (예: 조조)
  courtesy?: string; // 자 (예: 맹덕)
  birthYear: number;
  stats: Stats;
  forceId: ForceId | null; // null = 재야
  cityId: CityId; // 현재 위치
  loyalty: number; // 충성도 0~100 (군주는 100)
  hidden?: boolean; // 재야 장수 중 아직 탐색으로 찾지 못한 사람
  captiveOf?: string; // 포로라면 붙잡고 있는 세력 id
  captiveRefused?: boolean; // 포로가 등용을 한 번 거절했다
  travel?: number; // 먼 도시로 가는 중이면 도착까지 남은 달. cityId는 가는 도시 (src/game/travel.ts)
  // 6단계 RPG 성장용 (지금은 기본값)
  level: number;
  exp: number;
  skills: string[];
  growth?: Partial<Record<keyof Stats, number>>; // 다음 레벨업 때 오를 능력치를 가리는 단련 점수
  feats?: { battles: number; wins: number; duels: number; captures: number }; // 전공
  itemBonus?: Partial<Stats>; // 가진 보물이 더해 준 능력치 (stats에 이미 들어 있다)
  // 9단계 2차
  female?: boolean; // 초상화·병사 그림을 여성으로
  fictional?: boolean; // 가상 장수
  debutYear?: number; // (예비 장수) 이 해에 나타난다
  apt?: Partial<Record<'spear' | 'cavalry' | 'archer' | 'siege', 'S' | 'A' | 'B' | 'C'>>; // 정해 둔 병종 적성 (나머지는 능력치로)
}

export interface City {
  id: CityId;
  name: string;
  x: number; // 지도 좌표 (0~1000)
  y: number; // 지도 좌표 (0~700)
  forceId: ForceId | null; // null = 공백지
  gold: number; // 금
  food: number; // 병량
  troops: number; // 병력
  population: number; // 인구
  agriculture: number; // 농업 (식량 수입)
  commerce: number; // 상업 (금 수입)
  defense: number; // 성벽 방어도
  training: number; // 병사 훈련도 0~100
  neighbors: CityId[]; // 길로 이어진 도시
  // 9단계 공성전 (없으면 기본값: src/game/siege.ts)
  wallLevel?: number; // 성 단계 1 토성, 2 석성, 3 견고한 성
  fortDamage?: number; // 성문·성벽이 부서진 정도 0~0.8 (보수·시간이 지나면 회복)
  tiers?: Partial<Record<'spear' | 'cavalry' | 'archer', number>>; // 병종 단계 1~3
  engines?: Partial<Record<'ram' | 'catapult', number>>; // 공성 병기 보유 수
  level?: number; // 도시 레벨 1~5 (src/game/cityLevel.ts)
  levelLostAt?: number; // 함락되어 레벨이 떨어진 때의 monthsPlayed
  delegated?: number | true; // 플레이어가 AI에게 맡긴 도시. 숫자는 남은 개월 수, true는 풀 때까지 계속 (src/game/delegation.ts)
  delegateFocus?: 'farm' | 'trade' | 'troops' | 'wall' | 'talent'; // 맡길 때 중점. 없으면 골고루
  attackOrder?: CityId | 'any'; // 플레이어가 내린 공격 지시의 목표. 때는 태수가 정한다 (src/game/attackOrder.ts)
  attackDirect?: true; // 공격 지시로 벌어진 전투를 플레이어가 직접 지휘한다. 없으면 AI가 치른다. 지시가 끝나도 남아 다음에 그대로 쓴다
  governorId?: OfficerId; // 플레이어가 세운 태수. 자리에 있는지는 governorOf로 확인한다 (src/game/governor.ts)
}

export interface Force {
  id: ForceId;
  name: string; // 세력 이름 (예: 조조군)
  rulerId: OfficerId;
  color: string; // 지도 색 (#rrggbb)
  isPlayer: boolean;
}

export interface Scenario {
  id: string;
  title: string;
  startYear: number;
  startMonth: number;
  playable?: ForceId[]; // 고를 수 있는 세력 (없으면 isPlayer 세력만)
  forces: Force[];
  cities: City[];
  officers: Officer[];
  items?: import('../game/items').Item[]; // 보물
  pacts?: { a: ForceId; b: ForceId; kind: 'alliance' | 'truce'; months: number }[]; // 시작할 때 이미 맺은 약속
  reserve?: Officer[]; // 아직 어려서 나오지 않은 인재 (16세가 되면 재야에 나타난다)
}
