export type Terrain = 'plain' | 'forest' | 'hill' | 'mountain' | 'river' | 'castle' | 'keep';
export type UnitType = 'spear' | 'cavalry' | 'archer';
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
  training: number;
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
  result: null | 'attackerWin' | 'defenderWin';
}
