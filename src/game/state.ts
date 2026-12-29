import { placeFictional } from './officers';
import type { BattleState } from '../battle/types';
import type { City, Force, Officer, Scenario } from '../data/types';
import { nextRandom, randInt } from './random';
import { RULES, type Difficulty } from './rules';
import { j } from './josa';
import { expirePacts } from './diplomacy';
import { initialSkills } from './growth';
import { BOND_RULES, hasPartnerIn } from './bonds';
import { initItems } from './items';
import { passDelegatedMonth } from './delegation';
import { governMonth, governorOf, governorPop } from './governor';
import { travelMonth } from './travel';
import { transportMonth } from './transport';
import { LEVEL_RULES, cityLevel, levelGrowth, levelIncome, startLevel } from './cityLevel';

export interface GameState {
  scenarioId: string;
  firedEvents?: string[]; // 이미 일어난 역사 사건
  eventQueue?: import('./events').EventNotice[]; // 플레이어에게 보여 줄 사건 알림
  hegemonyShown?: boolean;
  items?: import('./items').Item[];
  reserve?: Officer[];
  year: number;
  month: number; // 1~12, 한 달 = 한 턴
  forces: Force[];
  cities: City[];
  officers: Officer[];
  acted: string[]; // 이번 달에 이미 명령을 받은 장수 id
  seed: number; // 난수 씨앗
  battle: BattleState | null; // 진행 중인 전투
  pendingAttacks: PendingAttack[]; // 이번 달 초에 플레이어 도시로 쳐들어올 AI 군대
  outcome?: 'victory' | 'defeat'; // 게임 끝
  difficulty: Difficulty;
  monthsPlayed: number; // 시작 후 지난 달 수
  pacts?: import('./diplomacy').Pact[]; // 동맹·휴전
  offers?: import('./diplomacy').Offer[]; // AI가 플레이어에게 보낸 외교 제안
  relieved?: string[]; // 이번 달에 지원군으로 나간 장수 id
  aiNextAttack?: Record<string, number>; // AI 세력별로 다음 출진이 가능한 monthsPlayed
  shipments?: import('./transport').Shipment[]; // 먼 도시로 가고 있는 금·병량·병력
  wars?: WarReport[]; // 최근 전투 결과 (전황 소식·지도 표시용, 최근 60건)
  turnHold?: import('./attackOrder').TurnHold; // 턴을 넘기다가 공격 지시의 전투를 직접 지휘하느라 멈춘 자리
  orderReport?: { text: string; ok: boolean }[]; // 지난 턴 종료 때 공격 지시로 벌어진 일 (알림용)
  log: string[];
  // 11단계: 이야기와 인연
  sango?: { step: 'visiting' | 'over'; visits: number; next: number }; // 삼고초려 (유비로 할 때)
  greatWar?: import('./greatWar').GreatWar; // 벌어지고 있는 관도대전
  cliffs?: import('./redCliffs').Cliffs; // 적벽대전 (준비부터 뒷이야기까지)
  renownNow?: number; // 지난달의 위세 단계 (내려갔는지 알리려고)
  renownSeen?: number; // 알린 적 있는 가장 높은 위세 단계
  coalition?: import('./coalition').Coalition; // 플레이어에 맞서는 반대 연합
  solo?: import('./soloScore').Solo; // 단판: 결전만 하고 점수를 받는다
  bonds?: import('./bonds').Bond[]; // 게임 중에 맺은 인연 (처음부터 있는 인연은 bonds.ts)
  comrades?: Record<string, number>; // 함께 이긴 횟수 (장수 id 둘 → 횟수)
  swornNext?: number; // 의형제 청이 다시 나올 수 있는 monthsPlayed
}

/** 한 번의 공성전 결과 (누가 어디서 어디로, 병력과 피해) */
export interface WarReport {
  turn: number; // 싸운 때의 monthsPlayed
  year: number;
  month: number;
  attackerForceId: string;
  defenderForceId: string | null; // null = 공백지
  fromCityId: string;
  cityId: string;
  attackerGeneral: string; // 총대장 이름
  defenderGeneral: string | null;
  attackerTroops: number; // 처음 병력
  defenderTroops: number;
  attackerLoss: number;
  defenderLoss: number;
  captured: boolean; // 공격 쪽이 성을 빼앗았는가
  field?: string; // 성이 아닌 곳에서 벌어진 결전의 이름
  fieldWon?: boolean; // 결전에서 공격 쪽이 이겼는가
}

export interface PendingAttack {
  fromCityId: string;
  toCityId: string;
  picks: { officerId: string; type: import('../battle/types').UnitType; troops: number }[];
}

export function createGame(scenario: Scenario, seed = Date.now() >>> 0, difficulty: Difficulty = 'normal', playerForceId?: string): GameState {
  const forces = structuredClone(scenario.forces);
  if (playerForceId) for (const f of forces) f.isPlayer = f.id === playerForceId;
  const g: GameState = {
    scenarioId: scenario.id,
    firedEvents: [],
    eventQueue: [],
    difficulty,
    monthsPlayed: 0,
    pacts: (scenario.pacts ?? []).map(({ a, b, kind, months }) => ({ a, b, kind, until: months })),
    offers: [],
    items: structuredClone(scenario.items ?? []),
    reserve: structuredClone(scenario.reserve ?? []).map((o) => (o.skills.length ? o : { ...o, skills: initialSkills(o) })),
    year: scenario.startYear,
    month: scenario.startMonth,
    forces,
    cities: structuredClone(scenario.cities).map((c) => ({ ...c, level: c.level ?? startLevel(c, scenario.startYear) })),
    officers: structuredClone(scenario.officers).map((o) => (o.skills.length ? o : { ...o, skills: initialSkills(o) })),
    acted: [],
    seed,
    battle: null,
    pendingAttacks: [],
    log: [`${scenario.startYear}년 ${scenario.startMonth}월, ${scenario.title} 시작`],
  };
  // 가상 장수: 새 게임마다 자리와 등장 시기를 정한다
  const fic = placeFictional(scenario.startYear, g.cities, () => nextRandom(g));
  g.officers.push(...fic.now.map((o) => (o.skills.length ? o : { ...o, skills: initialSkills(o) })));
  g.reserve = [...(g.reserve ?? []), ...fic.later.map((o) => (o.skills.length ? o : { ...o, skills: initialSkills(o) }))];
  initItems(g);
  return g;
}

export const playerForce = (s: GameState) => s.forces.find((f) => f.isPlayer)!;
export const forceOf = (s: GameState, id: string | null) => s.forces.find((f) => f.id === id) ?? null;
export const cityById = (s: GameState, id: string) => s.cities.find((c) => c.id === id)!;
export const officerById = (s: GameState, id: string) => s.officers.find((o) => o.id === id)!;
export const officersIn = (s: GameState, cityId: string) => s.officers.filter((o) => o.cityId === cityId && !o.captiveOf);
/** 지금 세력을 이끄는 군주인가 (멸망해 재야가 된 옛 군주는 아니다) */
export const isRuler = (s: GameState, officerId: string) => {
  const o = s.officers.find((x) => x.id === officerId);
  return !!o?.forceId && s.forces.some((f) => f.rulerId === officerId && f.id === o.forceId);
};

/** 도로를 따라 가장 가까운 그 세력의 도시 (자기 자신 제외). 없으면 null */
export function nearestOwnCity(s: GameState, fromId: string, forceId: string): string | null {
  const seen = new Set([fromId]);
  let frontier = [fromId];
  while (frontier.length) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const n of cityById(s, id).neighbors) {
        if (seen.has(n)) continue;
        seen.add(n);
        if (cityById(s, n).forceId === forceId) return n;
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
}
export const rulerOf = (s: GameState, forceId: string) => officerById(s, forceOf(s, forceId)!.rulerId);

export const seasonOf = (month: number) =>
  month <= 3 ? '봄' : month <= 6 ? '여름' : month <= 9 ? '가을' : '겨울';

/** 인구에 따른 수입 배율 (인구 20만 = 1.0) */
const popFactor = (c: City) => 0.5 + c.population / 400000;

/** 이번 달 예상 금 수입 */
export const goldIncome = (c: City) => Math.floor(c.commerce * RULES.goldPerCommerce * popFactor(c) * levelIncome(c));
/** 7월 예상 수확량 */
export const foodHarvest = (c: City) => Math.floor(c.agriculture * RULES.foodPerAgriculture * popFactor(c) * levelIncome(c));
/** 이번 달 병량 소모 */
export const foodUpkeep = (c: City) => Math.floor(c.troops / RULES.troopsPerFood);

/** 월말 처리: 수입, 수확, 병량 소모, 인구 증가, 충성도 낮은 장수 이탈. 새 상태를 돌려준다. */
export function endTurn(state: GameState): GameState {
  const s = structuredClone(state);
  const me = playerForce(s);
  const news: string[] = [];

  for (const c of s.cities) {
    // 부서진 성문·성벽은 달마다 조금씩 저절로 고쳐진다
    if (c.fortDamage) c.fortDamage = Math.max(0, Math.round((c.fortDamage - 0.08) * 100) / 100) || undefined;
    if (c.delegated && c.forceId !== me.id) delete c.delegated; // 빼앗긴 도시는 위임이 풀린다
    if (c.attackOrder && c.forceId !== me.id) delete c.attackOrder; // 공격 지시도 풀린다
    if (passDelegatedMonth(c)) news.push(`${c.name}: 맡긴 기간이 끝나 직접 통치로 돌아왔다`);
    const vacant = governMonth(s, c);
    if (vacant) news.push(vacant);
    if (!c.forceId) continue;
    c.gold += goldIncome(c);
    if (s.month === RULES.harvestMonth) c.food += foodHarvest(c);
    c.food -= foodUpkeep(c);
    if (c.food < 0) {
      const lost = Math.floor(c.troops * RULES.starvationLoss);
      c.troops -= lost;
      c.food = 0;
      if (c.forceId === me.id) news.push(`${c.name}: 병량이 떨어져 병사 ${lost.toLocaleString()}명이 달아났다`);
    }
    c.population = Math.min(RULES.maxPopulation, Math.floor(c.population * (1 + RULES.popGrowth * levelGrowth(c) * governorPop(governorOf(s, c)) * (c.agriculture / 500))));
  }
  if (s.month === RULES.harvestMonth) news.push('가을 수확으로 병량이 들어왔다');

  // 도성에 머무는 장수는 마음이 조금씩 굳어진다
  const courts = new Set(s.cities.filter((c) => c.forceId && cityLevel(c) >= 5).map((c) => c.id));
  for (const o of s.officers) if (o.forceId && !o.captiveOf && courts.has(o.cityId)) o.loyalty = Math.max(o.loyalty, Math.min(100, o.loyalty + LEVEL_RULES.loyalty));

  // 충성도가 낮은 장수는 떠날 수 있다
  for (const o of s.officers) {
    if (!o.forceId || o.captiveOf || isRuler(s, o.id) || o.loyalty >= RULES.leaveLoyalty) continue;
    // 인연 있는 장수가 곁에 있으면 쉽게 떠나지 않는다
    if (nextRandom(s) < ((RULES.leaveLoyalty - o.loyalty) / 100) * (hasPartnerIn(s, o.id, o.forceId) ? BOND_RULES.leave : 1)) {
      const f = forceOf(s, o.forceId)!;
      if (f.isPlayer) news.push(`${j(o.name, '이가')} 불만을 품고 떠났다`);
      o.forceId = null;
      o.loyalty = 0;
    }
  }

  s.acted = [];
  s.relieved = [];
  news.push(...travelMonth(s), ...transportMonth(s));
  s.monthsPlayed += 1;
  news.push(...expirePacts(s));
  s.month += 1;
  if (s.month > 12) {
    s.month = 1;
    s.year += 1;
  }
  s.log = [`── ${s.year}년 ${s.month}월 ──`, ...news, ...s.log].slice(0, 80);
  randInt(s, 0, 0); // 턴마다 씨앗을 한 번 굴려 같은 행동이 다른 결과를 낼 수 있게
  return s;
}
