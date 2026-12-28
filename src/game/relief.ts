// 32단계: 지원군. 성이 공격받으면 이웃한 같은 세력 도시에서 장수와 병사가 달려온다.
// 며칠 뒤 전장 오른쪽 끝(성 뒤쪽)에 나타나고, 싸움이 끝나면 남은 병사와 함께 원래 도시로 돌아간다.
// 57단계: 플레이어가 칠 때도 목표 도시의 다른 이웃인 내 도시에서 도시마다 한 부대가 온다 (전장 왼쪽 끝).
import { makeUnit } from '../battle/battle';
import type { ReliefUnit, Side } from '../battle/types';
import type { City, Officer } from '../data/types';
import { j } from './josa';
import { cityById, forceOf, officerById, type GameState } from './state';
import { expeditionFoodFor, isEngine, MIN_UNIT_TROOPS, plan, suggestType, type ExpeditionPick } from './war';

export const RELIEF = {
  maxUnits: 3, // 한 전투에 보낼 수 있는 부대 수
  aidPerCity: 1, // 공격할 때 한 도시에서 부를 수 있는 부대 수
  aidMaxUnits: 3, // 공격할 때 모두 합쳐 부를 수 있는 부대 수
  aidMaxTroops: 3000, // 공격 지원군 한 부대의 병사. 5천이면 같은 병력으로 석성을 칠 때 한 부대만 와도 승률이 25 → 79%, 3천이면 57%
  callDay: 1, // 이날까지만 부를 수 있다
  nearDays: 2, // 가까운 이웃에서 오면 이날 도착한다
  farDays: 3, // 먼 이웃
  farDistance: 130, // 지도에서 이보다 멀면 먼 이웃
  // 다른 세력이 보내는 지원군
  aiMaxUnits: 2,
  aiShare: 0.25, // 도시 병력 중 보내는 비율 (뒤쪽의 안전한 도시는 두 배)
  delegatedShare: 0.4, // 내가 맡긴 도시는 더 넉넉히,
  delegatedNeed: 1.2, // 더 일찍 보낸다
  aiNeed: 0.7, // 수비 병력이 공격 병력의 이만큼도 안 되면 지원군을 청한다
};

/** 이웃 도시에서 떠난 지원군이 도착하는 날 */
export const reliefDay = (from: City, to: City) => (Math.hypot(from.x - to.x, from.y - to.y) > RELIEF.farDistance ? RELIEF.farDays : RELIEF.nearDays);

/** 이번 달에 지원을 나갈 수 있는 장수인가. 내 장수는 명령을 하나 쓴다 */
function free(s: GameState, o: Officer): boolean {
  if (o.captiveOf || o.travel) return false;
  if (forceOf(s, o.forceId)?.isPlayer) return !s.acted.includes(o.id);
  // 다른 세력은 달마다 차례가 달라 명령을 이미 쓴 세력이 많다. 그래서 출진이나 지원을 나갔는지만 본다
  return !(s.relieved ?? []).includes(o.id) && !s.pendingAttacks.some((p) => p.picks.some((x) => x.officerId === o.id));
}

export interface ReliefSource { city: City; day: number; officers: Officer[] }

/** 이 도시를 도울 수 있는 이웃 도시와 장수. 통솔이 높은 순서 */
export const reliefSources = (s: GameState, to: City): ReliefSource[] => sourcesOf(s, to, to.forceId);

/** from에서 to를 칠 때 지원군을 보낼 수 있는 도시: to의 이웃 가운데 from이 아닌 우리 도시 */
export const aidSources = (s: GameState, from: City, to: City): ReliefSource[] => sourcesOf(s, to, from.forceId, from.id);

function sourcesOf(s: GameState, to: City, forceId: string | null, except?: string): ReliefSource[] {
  if (!forceId) return [];
  return to.neighbors.map((n) => cityById(s, n))
    .filter((c) => c.id !== except && c.forceId === forceId && c.troops >= MIN_UNIT_TROOPS)
    .map((c) => ({
      city: c, day: reliefDay(c, to),
      officers: s.officers.filter((o) => o.cityId === c.id && o.forceId === c.forceId && free(s, o)).sort((a, b) => b.stats.leadership - a.stats.leadership),
    }))
    .filter((x) => x.officers.length > 0)
    .sort((a, b) => a.day - b.day);
}

/** 지금 지원군을 부를 수 있는 전투인가 (한 전투에 한 번, 첫날에만) */
export const canCallRelief = (s: GameState) => !!s.battle && !s.battle.setpiece && !s.battle.result && !s.battle.relief && s.battle.day <= RELIEF.callDay;

export function canSendRelief(s: GameState, picks: ExpeditionPick[]): string | null {
  const b = s.battle;
  if (!b || !canCallRelief(s)) return '지금은 지원군을 부를 수 없다';
  if (!picks.length) return '보낼 장수를 골라야 한다';
  return checkPicks(s, reliefSources(s, cityById(s, b.cityId)), picks, RELIEF.maxUnits);
}

/** 출진에 이 지원군을 붙일 수 있는가 (없어도 된다) */
export function canSendAid(s: GameState, fromId: string, toId: string, picks: ExpeditionPick[]): string | null {
  const sources = aidSources(s, cityById(s, fromId), cityById(s, toId));
  const full = sources.find((x) => picks.filter((p) => officerById(s, p.officerId).cityId === x.city.id).length > RELIEF.aidPerCity);
  if (full) return `지원군은 도시마다 ${RELIEF.aidPerCity}부대만 보낼 수 있다 (${full.city.name})`;
  if (picks.some((p) => p.troops > RELIEF.aidMaxTroops)) return `지원군은 한 부대에 ${RELIEF.aidMaxTroops.toLocaleString()}명까지 보낼 수 있다`;
  return checkPicks(s, sources, picks, RELIEF.aidMaxUnits);
}

function checkPicks(s: GameState, sources: ReliefSource[], picks: ExpeditionPick[], max: number): string | null {
  if (picks.length > max) return `지원군은 ${max}부대까지 보낼 수 있다`;
  if (new Set(picks.map((p) => p.officerId)).size < picks.length) return '같은 장수를 두 번 보낼 수 없다';
  for (const p of picks) {
    const o = officerById(s, p.officerId);
    if (!sources.some((x) => x.officers.includes(o))) return `${j(o.name, '은는')} 지원을 나갈 수 없다`;
    if (isEngine(p.type)) return '지원군은 병기를 가져갈 수 없다';
    if (!Number.isInteger(p.troops) || p.troops < MIN_UNIT_TROOPS) return `부대마다 병사가 ${MIN_UNIT_TROOPS.toLocaleString()}명 이상 필요하다`;
  }
  for (const { city } of sources) {
    const mine = picks.filter((p) => officerById(s, p.officerId).cityId === city.id);
    if (mine.reduce((a, p) => a + p.troops, 0) > city.troops) return `${city.name}의 병사가 모자란다`;
    const food = expeditionFoodFor(city, mine);
    if (food > city.food) return `${city.name}의 병량이 모자란다 (${food.toLocaleString()} 필요)`;
  }
  return null;
}

/** 지원군을 떠나보낸다. 병사는 바로 도시를 떠나고, 도착할 때까지 전장 밖에서 기다린다 */
export function sendRelief(state: GameState, picks: ExpeditionPick[]): GameState {
  const why = canSendRelief(state, picks);
  if (why) throw new Error(why);
  const s = structuredClone(state);
  const b = s.battle!;
  b.relief = depart(s, picks, 'defend');
  b.log.unshift(reliefText(b.relief));
  return s;
}

/** 출진한 전투에 공격 쪽 지원군을 붙인다 (s를 바로 고친다) */
export function sendAid(s: GameState, picks: ExpeditionPick[]) {
  const b = s.battle!;
  b.aid = depart(s, picks, 'attack');
  b.log.unshift(reliefText(b.aid));
}

/** 병사·병량·명령을 쓰고 길을 떠난다 */
function depart(s: GameState, picks: ExpeditionPick[], side: Side): ReliefUnit[] {
  const b = s.battle!;
  const to = cityById(s, b.cityId);
  const list = picks.map((p, i): ReliefUnit => {
    const o = officerById(s, p.officerId);
    const home = cityById(s, o.cityId);
    home.troops -= p.troops;
    home.food -= expeditionFoodFor(home, [p]);
    const unit = makeUnit(plan(s, o, p.type, p.troops, home.training, home), side, side === 'attack' ? `relief-a${i}` : `relief-${i}`, side === 'attack' ? 0 : b.width - 1, 0);
    // 다른 부대와 달리 성에 붙어 있지 않고 적을 찾아 나선다
    return { day: reliefDay(home, to), from: home.name, north: home.y < to.y, unit: { ...unit, homeCityId: home.id, ...(side === 'defend' ? { roam: b.width + b.height } : {}) } };
  });
  const ids = picks.map((p) => p.officerId);
  s.acted.push(...ids);
  s.relieved = [...(s.relieved ?? []), ...ids];
  return list;
}

/** '강릉에서 조운(5,000)의 지원군이 떠났다' */
const reliefText = (list: ReliefUnit[]) => `지원군이 떠났다: ${list.map((r) => `${r.from} ${r.unit.name}(${r.unit.troops.toLocaleString()}명, ${r.day}일째)`).join(', ')}`;

/** AI가 고르는 지원군. 수비가 넉넉하거나 보낼 여유가 없으면 빈 목록. 내 도시라면 맡긴 도시에서만 온다 */
export function chooseRelief(s: GameState): ExpeditionPick[] {
  const b = s.battle;
  if (!b || !canCallRelief(s)) return [];
  const to = cityById(s, b.cityId);
  const mine = !!forceOf(s, to.forceId)?.isPlayer;
  const sum = (side: Side) => b.units.filter((u) => u.side === side).reduce((a, u) => a + u.troops, 0);
  // 공격군이 지원군까지 부르면 그 병력도 보고 청한다
  const foes = sum('attack') + (b.aid ?? []).reduce((a, r) => a + r.unit.troops, 0);
  if (sum('defend') >= foes * (mine ? RELIEF.delegatedNeed : RELIEF.aiNeed)) return [];
  const out: (ExpeditionPick & { lead: number })[] = [];
  for (const { city, officers } of reliefSources(s, to)) {
    if (mine && !city.delegated) continue;
    // 도시마다 한 부대. 장수 한 명과 병력 대부분은 남겨 둔다
    const stay = s.officers.filter((o) => o.cityId === city.id && o.forceId === city.forceId && !o.captiveOf && !o.travel).length;
    if (stay < 2) continue;
    const border = city.neighbors.some((n) => cityById(s, n).forceId !== city.forceId);
    const troops = Math.floor((city.troops * (mine ? RELIEF.delegatedShare : RELIEF.aiShare) * (border ? 1 : 2)) / 100) * 100;
    const pick = { officerId: officers[0].id, type: suggestType(officers[0]), troops };
    if (troops >= MIN_UNIT_TROOPS && expeditionFoodFor(city, [pick]) <= city.food) out.push({ ...pick, lead: officers[0].stats.leadership });
  }
  return out.sort((a, b2) => b2.troops * b2.lead - a.troops * a.lead).slice(0, mine ? RELIEF.maxUnits : RELIEF.aiMaxUnits).map(({ officerId, type, troops }) => ({ officerId, type, troops }));
}

/** 싸움이 끝났다: 남은 지원 병사는 떠나온 도시로 돌아간다 (아직 도착하지 못한 부대도). 그편의 소식을 돌려준다 */
export function returnRelief(s: GameState, side: Side): string | null {
  const b = s.battle!;
  const back = [...b.units.filter((u) => u.side === side && u.homeCityId && !u.routed), ...((side === 'attack' ? b.aid : b.relief) ?? []).map((r) => r.unit)];
  for (const u of back) cityById(s, u.homeCityId!).troops += u.troops;
  if (!back.length) return null;
  const names = [...new Set(back.map((u) => cityById(s, u.homeCityId!).name))].join('·');
  return `지원군 ${back.reduce((a, u) => a + u.troops, 0).toLocaleString()}명이 ${j(names, '으로')} 돌아갔다`;
}
