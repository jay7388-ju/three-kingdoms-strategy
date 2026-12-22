export type Terrain = 'plain' | 'forest' | 'hill' | 'mountain' | 'river' | 'castle' | 'keep' | 'wall' | 'gate';
export type UnitType = 'spear' | 'cavalry' | 'archer' | 'ram' | 'catapult';
export type Side = 'attack' | 'defend';

export interface BattleUnit {
  id: string;
  officerId: string | null; // null = 장수 없는 수비대
  name: string; // 표시 이름
  side: Side;
  type: UnitType;
  troops: number;
  maxTroops: number;
  morale: number; // 0~100. 0이 되면 무너진다
  x: number;
  y: number;
  moved: boolean; // 이번 턴에 이동했는가
  done: boolean; // 이번 턴 행동을 마쳤는가
  routed: boolean; // 무너져 전장을 떠났는가
  // 전투력에 쓰는 값 (출진할 때 고정)
  leadership: number;
  war: number;
  intelligence: number;
  training: number;
  confused: number; // 남은 혼란 일수. 혼란 중에는 행동할 수 없다
  skills: string[]; // 장수 특기
  exp: number; // 이번 전투에서 쌓은 경험치 (끝나면 장수에게 준다)
  growth: Partial<Record<'leadership' | 'war' | 'intelligence' | 'politics' | 'charisma', number>>;
  duelWins?: number;
  moveBonus?: number; // 명마: 이동력 추가
  tier?: number; // 병종 단계 1~3
  apt?: 'S' | 'A' | 'B' | 'C'; // 이 병종의 적성
  ult?: { name: string; kind: 'smash' | 'sweep' | 'volley' | 'charge' | 'fire' | 'roar' | 'rally' }; // 필살기
  bonds?: string[]; // 인연 있는 장수 id들 (같은 편으로 전장에 있으면 공격이 세진다)
  ultUsed?: boolean; // 이번 전투에서 필살기를 썼는가
}

export interface Capture {
  officerId: string;
  bySide: Side; // 사로잡은 쪽
}

export interface DuelRecord {
  a: string; // 신청한 장수 이름
  d: string;
  rounds: { aHp: number; dHp: number; text: string }[];
  winner: 'a' | 'd' | null; // null = 무승부
  refused: boolean;
}

export interface BattleState {
  width: number;
  height: number;
  tiles: Terrain[]; // y * width + x
  units: BattleUnit[];
  day: number; // 1부터. 한 턴 = 하루
  maxDays: number;
  attackerForceId: string;
  defenderForceId: string | null;
  fromCityId: string;
  cityId: string; // 공격 대상 도시
  cityDefense: number;
  keep: { x: number; y: number }; // 본성 칸
  log: string[];
  captured: Capture[]; // 전투 중 사로잡은 장수
  lastDuel: DuelRecord | null; // 화면에 보여 줄 마지막 일기토
  result: null | 'attackerWin' | 'defenderWin';
  /** 성문·성벽 칸의 내구도 (칸 번호 → 남은/최대). 부서지면 그 칸은 'castle'(무너진 터)이 된다 */
  fort?: { level: number; hp: Record<number, number>; max: Record<number, number> };
}
