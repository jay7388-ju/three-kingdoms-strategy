import type { DefensePlan, Terrain, UnitType } from './types';

export const BATTLE = {
  width: 22,
  height: 15,
  maxDays: 30,
  maxUnits: 5, // 한쪽 최대 부대 수
  baseDamage: 0.22, // 공격력 대비 피해 비율
  counterRate: 0.5, // 자기 사거리 안에서 맞으면 이만큼 반격
  counterTire: 0.6, // 같은 날 다시 반격할 때마다 이만큼으로 약해진다
  massCap: 10000, // 한 부대에서 온 힘으로 싸우는 병사 수
  massOver: 0.2, // 그보다 많은 병사는 이만큼의 힘만 낸다
  rangedRate: 0.8, // 궁병 원거리 공격 배율
  spearReachRate: 0.6, // 창병이 2칸 밖에서 찌를 때 배율
  overWallRate: 0.55, // 공격군 궁병이 성벽 너머로 쏠 때 배율
  counterBonus: 1.3, // 상성 우세
  counterPenalty: 0.8, // 상성 열세
  moraleLossPerTroopShare: 60, // 병력 1% 잃을 때 사기 0.6 감소
  moraleWinGain: 4, // 공격해 이긴 쪽 사기 상승
  captureChance: 0.25, // 장수 부대가 무너질 때 사로잡힐 확률
  duelCaptureBonus: 0.35, // 일기토에서 져서 무너지면 추가 확률
  tacticRange: 3, // 계략 사거리
  fireMiss: 0.3, // 화계가 실패해도 들어가는 피해의 몫
  duelRounds: 10,
};

/** 야전: 수비군이 성을 나와 들판에서 맞서는 싸움 (pitched.ts) */
export const PITCHED = {
  width: 26,
  height: 17,
  days: 12, // 이날까지 승부가 안 나면 수비군이 성으로 물러난다
  siegeDays: 25, // 이어지는 공성전의 날수
  // AI 수비군이 나와 싸우는 병력 비 (수비 ÷ 공격). 용맹한 장수는 적어도, 지략가는 넉넉해야 나온다
  meet: { usual: 0.6, bold: 0.5, sly: 0.75 },
  playerMin: 0.5, // 플레이어도 병력이 적의 이만큼은 되어야 나갈 수 있다
  advise: 0.85, // 책사가 나가 싸우라고 권하는 병력 비
  outnumber: 2.5, // 공격군 부대 수가 수비군의 이만큼을 넘으면 에워싸이므로 나오지 않는다
  retreatAt: 0.4, // 들판에서 병력 비가 이보다 낮아지면 AI 수비군이 성으로 물러난다
  regather: 0.5, // 들판에서 무너진 수비 부대가 성에서 다시 모으는 병사
  minUnit: 300, // 이보다 적으면 흩어진다
  yield: 0.35, // 모은 병사가 공격군의 이만큼도 안 되면 성문이 열린다
  restMorale: 50, // 공성전을 앞두고 추스르는 사기
  heightAttack: 0.1, // 고지를 쥔 쪽의 공격
  siteWalls: 0.3, // 공방 터를 빼앗겼을 때 깎이는 성문·성벽 내구도
  siteMorale: 15, // 군량 창고를 빼앗겼을 때 깎이는 사기
  lootPerTroop: 0.05, // 들판에서 이긴 수비군이 얻는 병량 (공격군 처음 병사 한 명마다. 가져온 병량의 절반)
  engageAt: 7, // AI: 적이 이만큼 가까우면 싸우러 나선다
  marchPace: 4, // AI: 적이 멀 때 하루에 걷는 거리
  siteTaste: 300, // AI: 거점을 밟으며 싸울 때 더하는 점수
  siteLean: 0, // AI: 거점이 적보다 이만큼 더 가까워야 거점으로 간다
  lineAt: 21, // 수비군이 늘어서는 줄 (공격군은 2)
};

/** 성벽 모서리 밖에 붙여 세운 궁병탑. 개수는 도시 레벨이 정한다 (game/cityLevel.ts의 towerCount) */
export const TOWER = {
  max: 4, // 성의 네 모서리
  range: 4, // 높은 곳에서 쏘아 궁병보다 한 칸 멀리 닿는다
  troops: 90, // 탑 하나가 하루에 주는 피해
  maxShare: 0.12, // 작은 부대는 남은 병력의 이만큼까지만 잃는다
  engineShare: 0.1, // 화살은 충차·발석차에 덜 박힌다
  morale: 1,
  hp: 400, // 내구도. 보통 부대는 여러 번, 우리 발석차는 두세 번 쳐야 부서진다
  aiTaste: 0.5, // 공격 AI가 성문에 견주어 탑을 노리는 정도
};

/** 공성전의 성: 크기와, 성 안(성벽·성문·성곽·본성)에서 싸우는 수비군의 이점 */
export const CASTLE = {
  half: 3, // 성곽은 본성 칸에서 왼쪽·위로 3칸, 오른쪽·아래로 2칸 (6×6)
  guard: 4, // 성을 지키는 AI 부대가 본성에서 이만큼까지 나가 싸운다. 성문 바로 앞까지다
  defenseMax: 0.2, // 도시 방어로 덜 받는 피해의 한도
  defensePer: 4000, // 도시 방어 ÷ 이 값만큼 덜 받는다
  militia: 0.85, // 고을 의병: 궁병탑이 없는 1레벨 도시의 수비군이 받는 피해에 곱한다 (주인 없는 도시는 빼고)
  breached: 0.5, // 성이 뚫리면 지형과 도시 방어의 이점이 이만큼만 남는다
};

/** 수비 AI의 방침 (stance.ts) */
export const STANCE = {
  /** 수비 병력 ÷ 공격 병력이 from 이상일 때 방침마다 고를 무게 */
  mix: [
    { from: 0.9, weight: { castle: 1, field: 4, choke: 3, ambush: 3, raid: 2, chase: 0 } },
    { from: 0.6, weight: { castle: 3, field: 1, choke: 3, ambush: 3, raid: 3, chase: 0 } },
    { from: 0, weight: { castle: 6, field: 0, choke: 1, ambush: 1, raid: 2, chase: 0 } },
  ] as { from: number; weight: Record<DefensePlan, number> }[],
  temper: 2, // 용맹한 장수는 출성·기습을, 지략가는 길목·매복을 이만큼 더 고른다
  fieldAt: 0.6, // 들판에서 맞설 자리: 공격군이 오는 길의 이만큼
  fieldReach: 6, // 맡은 자리에서 이만큼까지 나가 싸운다
  chokeReach: 3,
  springAt: 4, // 숨은 자리에 적이 이만큼 다가오면 덮친다
  raidAt: 5,
  raidTaste: 400, // 기습 부대가 궁병·병기를 고를 때 더하는 점수
  tired: 0.4, // 병력이 처음의 이만큼도 안 남은 부대는 성으로 돌아온다
  shaken: 30, // 사기가 이보다 낮아도
  fallbackAt: 0.55, // 병력 비가 이보다 낮아지면 모두 성으로
  chaseAt: 1.3, // 이만큼 앞서면 성을 나와 몰아친다
};

/** 책사의 지휘: 지력 높은 장수 곁의 다른 아군은 공격이 세지고, 그만큼 적의 계략에도 덜 걸린다. 여럿이면 가장 높은 하나만 */
export const COMMAND = {
  range: 3,
  minInt: 80, // 관우 같은 무장까지 부채를 들지 않게 치료(70)보다 높다
  from: 50, // (지력 − from) ÷ per: 지력 80이면 6%, 90이면 8%
  per: 500,
  max: 0.1,
};

/** 치료: 이번 전투에서 잃은 병사의 일부를 되찾는다. 지력 minInt에서 low, 100에서 high */
export const HEAL = {
  range: 2, // 다른 계략(3칸)보다 짧다
  uses: 2, // 책사마다 한 전투에 쓰는 횟수
  low: 0.2,
  high: 0.3,
  aiMin: 500, // AI는 이만큼은 되찾을 수 있을 때 쓴다
};

export type TacticId = 'fire' | 'confuse' | 'rally' | 'heal';
export const TACTICS: Record<TacticId, { name: string; desc: string; enemy: boolean; minInt: number }> = {
  fire: { name: '화계', desc: '불을 놓아 병력과 사기를 깎는다. 숲에서 더 강하고 강·성에서는 약하다. 실패해도 조금은 태운다', enemy: true, minInt: 50 },
  confuse: { name: '혼란', desc: '적 부대를 이틀 동안 움직이지 못하게 한다', enemy: true, minInt: 60 },
  rally: { name: '고무', desc: '아군 부대(자신 포함)의 사기를 올린다', enemy: false, minInt: 40 },
  heal: { name: '치료', desc: '아군 부대(자신 포함)가 이번 전투에서 잃은 병사의 일부를 되찾는다. 지력이 높을수록 많이 되찾는다', enemy: false, minInt: 70 },
};

/** 강 위의 싸움 (적벽) */
export const RIVER = {
  maxDays: 32,
  waterAtk: 0.85, // 물에 서툰 부대가 배 위에서 칠 때
  boat: { naval: 5, other: 4 }, // 수상전에서 배로 하루에 가는 칸 수 (병종과 상관없다)
  cavalryAfloat: 0.8, // 수상전에서 기병이 물 위에서 칠 때
  boatDef: 1.25, // 수상전에서 작은 배에 탄 부대가 받는 피해 배수
  deckDef: 0.7, // 수상전에서 매어 둔 큰 배 위의 부대가 받는 피해 배수
  fleetRoam: 6, // 수비 함대가 성에서 이만큼까지 나간다
  fireRange: 2, // 화공선이 닿는 거리
  defectorRange: 4, // 거짓 항복한 장수
  fireBase: 0.4, // 화공 성공률 = 이 값 + 지력/300 + (거짓 항복·화신·수군)
  burnDays: 2,
  burnTroops: 0.12, // 불타는 배 위의 부대가 하루에 잃는 병력 (처음 병력 대비)
  burnMorale: 10,
  spread: { linked: { down: 0.6, other: 0.25 }, loose: { down: 0.4, other: 0.14 } }, // 하루에 옆 배로 번질 확률 (바람 쪽/나머지)
  fearMax: 10, // 배가 타는 날마다 북군 모두가 잃는 사기 (타는 배 수만큼, 최대)
  looseGoal: 0.35, // 흩어진 배는 더디 타는 대신 이만큼만 타도 무너진다
  goal: 0.65, // 배가 이만큼 타면 선단이 무너진다 (추격 시작)
  // 이야기의 흐름: 선봉만 건너오는 대치 → 화공 → 달아나는 북군을 추격. 늦으면 북군이 모두 건너온다
  northUnits: 12, // 북군이 나설 수 있는 부대 수
  vanguard: 3, // 대치하는 동안 건너오는 선봉
  reserve: 2, // 총대장 곁을 지키는 부대
  deckReach: 3, // 대치하는 부대가 제자리에서 이만큼까지 움직여 싸운다
  campReach: 6, // 추격당하는 부대가 진영에서 이만큼까지 나가 싸운다
  guardReach: 8, // 남군이 진영에 이만큼 다가오면 배에 있던 부대도 막으러 온다
  bodyguard: 0.5, // 선단이 무너지기 전에 총대장이 받는 피해 배수
  assaultAfter: 7, // 바람이 바뀌고 이만큼 지나도록 배가 남아 있으면 총공격
  sail: 0.6, // 추격과 총공격 때 물 한 칸에 드는 이동력 (양쪽 모두)
  regroup: 5, // 선단이 무너지고 이만큼 지나면 남은 북군이 총공격
  shock: 15, // 선단이 무너질 때 북군이 잃는 사기 (총대장은 빼고)
  rally: 60, // 총공격에 나설 때 추스르는 사기 (이보다 높으면 그대로)
  regather: 0.7, // 추격을 피한 북군이 총공격 때 되찾는 병사 (잃은 병사 가운데)
  disarray: 1.25, // 추격당하는 북군이 받는 피해 배수
  fearFloor: 25, // 배가 타는 것을 보고 떨어지는 사기의 바닥
  chaseMin: 0.55, // 남군 AI: 병력이 북군의 이만큼은 되어야 추격한다
  chaseTaste: 500, // 남군 AI가 총대장을 고를 때 더하는 점수
};

/** 결전 공통 */
export const SETPIECE = {
  width: 32, // 큰 싸움답게 보통 전장(22×15)보다 넓다
  height: 22,
  attackers: 10, // 나설 수 있는 부대 수 (장수나 병사가 모자라면 줄어든다)
  defenders: 8,
  championFall: 20, // 으뜸 장수가 무너질 때 그편이 잃는 사기
  championGuard: 0.45, // 으뜸 장수가 받는 병사 피해 배수 (일기토는 그대로)
  helperWar: 7, // 함께 에워싼 의형제 한 명마다 일기토 무력
  depotShock: 35, // 군량이 탈 때 공격군이 잃는 사기
  depotDaily: 8, // 그 뒤로 날마다
};

export const UNIT_INFO: Record<UnitType, { name: string; move: number; range: number; minRange: number; atk: number; def: number; beats: UnitType | null }> = {
  spear: { name: '창병', move: 4, range: 2, minRange: 1, atk: 1.0, def: 1.15, beats: 'cavalry' },
  cavalry: { name: '기병', move: 6, range: 1, minRange: 1, atk: 1.3, def: 0.95, beats: 'archer' },
  archer: { name: '궁병', move: 3, range: 3, minRange: 1, atk: 0.9, def: 0.85, beats: 'spear' },
  ram: { name: '충차', move: 3, range: 1, minRange: 1, atk: 0.35, def: 0.75, beats: null },
  catapult: { name: '발석차', move: 2, range: 5, minRange: 2, atk: 0.6, def: 0.6, beats: null },
};

/** 병종 단계(1~3)의 힘. 고유 능력은 아래 단계 것도 그대로 지닌다 */
export const TIER = {
  // 단계별 공격 배율. 고유 능력이 센 병종은 덜 오른다
  atk: { spear: [1, 1.05, 1.1], cavalry: [1, 1.03, 1.05], archer: [1, 1.02, 1.05], ram: [1, 1, 1], catapult: [1, 1, 1] } as Record<UnitType, number[]>,
  def: [1, 1.05, 1.1], // 단계별 방어 배율
  sweepRate: 0.4, // 극병: 곁에 붙은 다른 적에게 주는 피해
  chargePerTile: 0.03, // 철기병·호표기: 이번 차례에 달려온 한 칸마다 피해 증가
  chargeMax: 0.15,
  againMove: 1, // 호표기: 공격한 뒤 다시 움직이는 거리
  bowRange: 1, // 장궁병·연노병: 늘어나는 사거리
  secondShot: 0.15, // 연노병: 두 번째 화살의 피해
};

/**
 * 성문·성벽을 칠 때의 힘. 보통 부대는 (전투력 × 0.022 × 배율), 병기는 정해진 값 × (남은 병력 비율에 따라 0.6~1).
 * 토성 성문(약 300)은 창병 한 부대가 5~6번, 충차는 한두 번에 부순다.
 */
export const STRUCT_HIT: Record<UnitType, { gate: number; wall: number; tower: number; fixed: boolean }> = {
  spear: { gate: 1, wall: 0.5, tower: 0.8, fixed: false },
  cavalry: { gate: 0.6, wall: 0.3, tower: 0.6, fixed: false },
  archer: { gate: 0.35, wall: 0.2, tower: 0.8, fixed: false },
  ram: { gate: 300, wall: 120, tower: 120, fixed: true },
  catapult: { gate: 170, wall: 210, tower: 170, fixed: true },
};

/** 이동 비용. Infinity = 못 들어감 */
export function moveCost(t: Terrain, type: UnitType, side: 'attack' | 'defend' = 'attack'): number {
  const engine = type === 'ram' || type === 'catapult';
  switch (t) {
    case 'plain': return 1;
    case 'forest': return type === 'cavalry' || engine ? 3 : 2;
    case 'hill': return engine ? 3 : 2;
    case 'mountain': return type === 'cavalry' || engine ? Infinity : 3;
    // 성벽·성문: 수비군은 성 위를 오가지만, 공격군은 부수기 전에는 못 들어간다
    case 'wall':
    case 'gate': return side === 'defend' && !engine ? 1 : Infinity;
    case 'tower':
    case 'cliff':
    case 'river': return Infinity;
    case 'water': return 2; // 물에 익숙한 부대는 1 (battle.ts의 stepCost)
    case 'ship': return 1;
    case 'castle': return 1;
    case 'keep': return 1;
  }
}

/** 지형 방어 배율 (받는 피해에 곱함) */
export const TERRAIN_DEFENSE: Record<Terrain, number> = {
  plain: 1, forest: 0.85, hill: 0.85, mountain: 0.75, river: 1, castle: 0.8, keep: 0.7, wall: 0.65, gate: 0.72, water: 1.05, ship: 0.95, cliff: 1, tower: 1,
};

export const TERRAIN_NAME: Record<Terrain, string> = {
  plain: '평지', forest: '숲', hill: '언덕', mountain: '산', river: '강', castle: '성곽', keep: '본성', wall: '성벽', gate: '성문', water: '물 위', ship: '배', cliff: '절벽', tower: '궁병탑',
};
