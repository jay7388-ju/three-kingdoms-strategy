import type { LayoutId } from './maps';

export type Terrain = 'plain' | 'forest' | 'hill' | 'mountain' | 'river' | 'castle' | 'keep' | 'wall' | 'gate' | 'water' | 'ship' | 'cliff' | 'tower';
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
  run?: number; // 이번 차례에 달려온 칸 수 (철기병의 돌격)
  countered?: number; // 오늘 되받아친 횟수 (여러 번이면 지쳐서 약해진다)
  spent?: boolean; // 이번 차례 공격을 마치고 이동만 남았다 (호표기)
  tier?: number; // 병종 단계 1~3
  apt?: 'S' | 'A' | 'B' | 'C'; // 이 병종의 적성
  ult?: { name: string; kind: 'smash' | 'sweep' | 'volley' | 'charge' | 'fire' | 'roar' | 'rally' }; // 필살기
  bonds?: string[]; // 인연 있는 장수 id들 (같은 편으로 전장에 있으면 공격이 세진다)
  ultUsed?: boolean; // 이번 전투에서 필살기를 썼는가
  heals?: number; // 이번 전투에서 치료를 쓴 횟수
  // 결전(적벽 등)과 지원군: 여러 세력·여러 도시의 부대가 한편으로 싸운다
  forceId?: string; // 부대가 속한 세력 (없으면 공격·수비 세력)
  homeCityId?: string; // 병사를 보낸 도시. 끝나면 피해를 여기서 뺀다
  naval?: boolean; // 물에 익숙한 부대
  atkMul?: number; // 준비에서 얻은 공격 배수
  hold?: boolean; // AI일 때 자리를 지킨다 (붙은 적만 친다)
  roam?: number; // AI 수비군이 본영에서 이만큼까지 나간다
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

/** 결전: 성을 치는 싸움이 아니라 이야기로 벌어지는 큰 싸움 */
export interface Setpiece {
  id: 'cliffs' | 'guandu' | 'hulao';
  help: string; // 이기는 법
  champion?: string; // 이 장수가 무너지면 그편의 사기가 꺾인다. 의형제가 에워싸면 함께 일기토를 건다
  title: string; // 화면 제목 (예: 적벽대전)
  attackerName: string; // 연합군이면 세력 이름을 합쳐서
  defenderName: string;
}

/** 강 위의 싸움: 바람과 배, 불 */
export interface RiverState {
  wind: 'nw' | 'se'; // 북서풍(남군이 불을 못 쓴다) → 동남풍
  windDay: number; // 이날 바람이 바뀐다
  linked: boolean; // 배를 쇠사슬로 묶었는가 (멀미가 없지만 불이 잘 번진다)
  defector: string | null; // 거짓 항복이 먹혔다면 그 장수 id (멀리서도 불을 놓는다)
  fire: Record<number, number>; // 불타는 배 칸 → 남은 날
  ships: number; // 처음 배 칸 수
  goal: number; // 이만큼 타면 선단이 무너지고 추격이 시작된다 (예전 저장에서는 그대로 남군 승리)
  /** 대치 → 추격(배가 탄 북군이 북안 진영으로 물러남) → 총공격. 예전 저장에는 없다 */
  phase?: 'standoff' | 'chase' | 'assault';
  fallen?: boolean; // 선단이 무너졌는가
  commander?: string; // 북군 총대장의 부대 id. 무너지면 남군이 이긴다
  camp?: { x: number; y: number }; // 북안의 북군 진영
  assaultDay?: number; // 이날 북군이 모두 강을 건넌다 (북군이 AI일 때만 쓴다)
  posts?: Record<string, { x: number; y: number }>; // AI 북군: 대치하는 동안 부대가 지킬 자리. 없는 부대는 선봉
}

/** 적진 뒤의 군량 창고 (오소). 수비군이 들어가면 불탄다 */
export interface DepotState {
  x: number;
  y: number;
  tipDay: number; // 이날 자리가 알려진다
  known: boolean;
  burnt: boolean;
}

/** 길 위의 지원군 한 부대. 어느 편인지는 unit.side */
export interface ReliefUnit {
  day: number; // 이날 아침에 도착한다
  from: string; // 떠나온 도시 이름
  north: boolean; // 전장 위쪽 모서리로 들어오는가 (아니면 아래쪽). 수비군은 오른쪽 끝, 공격군은 왼쪽 끝
  unit: BattleUnit;
}

/** 성벽 모서리 밖의 궁병탑. 칸을 막고 서서 날마다 한 번 저절로 쏜다. 부서지면 그 칸은 평지가 된다 */
export interface ArcherTower {
  at: number; // 칸 번호
  hp: number; // 남은 내구도. 0이면 부서졌다
  day: number; // 마지막으로 쏜 날
  target: string | null; // 마지막으로 맞힌 부대 (화면 연출용)
}

/** 공격군이 칠 수 있는 성의 시설 */
export type StructureKind = 'gate' | 'wall' | 'tower';

/** 수비 AI의 방침 (stance.ts). chase는 싸움 중에 앞설 때만 나온다 */
export type DefensePlan = 'castle' | 'field' | 'choke' | 'ambush' | 'raid' | 'chase';
export interface DefenseState {
  plan: DefensePlan;
  first: DefensePlan; // 처음 고른 방침
  posts: Record<string, { x: number; y: number }>; // 성 밖으로 나간 부대 → 설 자리
  sprung: boolean; // 매복이 드러났는가
}

/** 야전(성 밖 들판의 싸움)의 거점 */
export type SiteKind = 'height' | 'works' | 'granary';
export type PitchedLayout = 'plains' | 'ford' | 'woodland' | 'ridge' | 'lanes' | 'lakes';
export interface Site { kind: SiteKind; x: number; y: number; side: Side | null } // side: 차지한 쪽 (null이면 아직 아무도)
/** 야전 (pitched.ts). 끝나면 home의 성에서 공성전이 이어진다 */
export interface PitchedState {
  until: number; // 이날까지 승부가 안 나면 수비군이 성으로 물러난다
  layout: PitchedLayout;
  sites: Site[];
  rear: BattleUnit[]; // 들판에서는 뒤에 두는 병기 부대
  home: Pick<BattleState, 'width' | 'height' | 'tiles' | 'keep' | 'layout' | 'fort'>;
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
  layout?: LayoutId; // 공성전 전장의 틀 (예전 저장에는 없다)
  log: string[];
  captured: Capture[]; // 전투 중 사로잡은 장수
  lastDuel: DuelRecord | null; // 화면에 보여 줄 마지막 일기토
  result: null | 'attackerWin' | 'defenderWin';
  setpiece?: Setpiece;
  pitched?: PitchedState; // 있으면 지금은 야전
  askField?: boolean; // 플레이어가 야전과 농성 가운데 고르기를 기다린다 (공격군은 아직 움직이지 않았다)
  river?: RiverState;
  depot?: DepotState;
  /** 오고 있는 지원군. 도착하면 units로 옮긴다. 없으면(undefined) 아직 부르지 않은 것 */
  relief?: ReliefUnit[];
  /** 오고 있는 공격 쪽 지원군. 출진할 때 정한다 */
  aid?: ReliefUnit[];
  /** 수비 AI가 정한 방침. 수비를 사람이 맡았거나 결전이면 없다 */
  defense?: DefenseState;
  /** 성문·성벽 칸의 내구도 (칸 번호 → 남은/최대). 부서지면 그 칸은 'castle'(무너진 터)이 된다 */
  fort?: { level: number; hp: Record<number, number>; max: Record<number, number>; towers?: ArcherTower[]; open?: boolean; militia?: boolean }; // open: 본성까지 길이 뚫렸다, militia: 고을 의병이 거든다 (1레벨 도시)
}
