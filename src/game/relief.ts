// 32단계: 지원군. 성이 공격받으면 이웃한 같은 세력 도시에서 장수와 병사가 달려온다.
// 며칠 뒤 전장 오른쪽 끝(성 뒤쪽)에 나타나고, 싸움이 끝나면 남은 병사와 함께 원래 도시로 돌아간다.
import { makeUnit } from '../battle/battle';
import type { ReliefUnit } from '../battle/types';
import type { City, Officer } from '../data/types';
import { j } from './josa';
import { cityById, forceOf, officerById, type GameState } from './state';
import { expeditionFoodFor, isEngine, MIN_UNIT_TROOPS, plan, suggestType, type ExpeditionPick } from './war';

export const RELIEF = {
  maxUnits: 3, // 한 전투에 보낼 수 있는 부대 수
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

/** 이 도시를 도울 수 있는 이웃 도시와 장수. 통솔이 높은 순서 */
export function reliefSources(s: GameState, to: City): { city: City; day: number; officers: Officer[] }[] {
  if (!to.forceId) return [];
  return to.neighbors.map((n) => cityById(s, n))
    .filter((c) => c.forceId === to.forceId && c.troops >= MIN_UNIT_TROOPS)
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
  if (picks.length > RELIEF.maxUnits) return `지원군은 ${RELIEF.maxUnits}부대까지 보낼 수 있다`;
  if (new Set(picks.map((p) => p.officerId)).size < picks.length) return '같은 장수를 두 번 보낼 수 없다';
  const sources = reliefSources(s, cityById(s, b.cityId));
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
  const to = cityById(s, b.cityId);
  for (const { city } of reliefSources(s, to)) {
    const mine = picks.filter((p) => officerById(s, p.officerId).cityId === city.id);
    city.food -= expeditionFoodFor(city, mine);
  }
  b.relief = picks.map((p, i): ReliefUnit => {
    const o = officerById(s, p.officerId);
    const home = cityById(s, o.cityId);
    home.troops -= p.troops;
    const unit = makeUnit(plan(s, o, p.type, p.troops, home.training, home), 'defend', `relief-${i}`, b.width - 1, 0);
    // 다른 부대와 달리 성에 붙어 있지 않고 적을 찾아 나선다
    return { day: reliefDay(home, to), from: home.name, north: home.y < to.y, unit: { ...unit, homeCityId: home.id, roam: b.width + b.height } };
  });
  const ids = picks.map((p) => p.officerId);
  s.acted.push(...ids);
  s.relieved = [...(s.relieved ?? []), ...ids];
  b.log.unshift(reliefText(b.relief));
  return s;
}

/** '강릉에서 조운(5,000)의 지원군이 떠났다' */
const reliefText = (list: ReliefUnit[]) => `지원군이 떠났다: ${list.map((r) => `${r.from} ${r.unit.name}(${r.unit.troops.toLocaleString()}명, ${r.day}일째)`).join(', ')}`;

/** AI가 고르는 지원군. 수비가 넉넉하거나 보낼 여유가 없으면 빈 목록. 내 도시라면 맡긴 도시에서만 온다 */
export function chooseRelief(s: GameState): ExpeditionPick[] {
  const b = s.battle;
  if (!b || !canCallRelief(s)) return [];
  const to = cityById(s, b.cityId);
  const mine = !!forceOf(s, to.forceId)?.isPlayer;
  const sum = (side: 'attack' | 'defend') => b.units.filter((u) => u.side === side).reduce((a, u) => a + u.troops, 0);
  if (sum('defend') >= sum('attack') * (mine ? RELIEF.delegatedNeed : RELIEF.aiNeed)) return [];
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

/** 싸움이 끝났다: 남은 지원 병사는 떠나온 도시로 돌아간다 (아직 도착하지 못한 부대도). 소식을 돌려준다 */
export function returnRelief(s: GameState): string | null {
  const b = s.battle!;
  const back = [...b.units.filter((u) => u.homeCityId && !u.routed), ...(b.relief ?? []).map((r) => r.unit)];
  for (const u of back) cityById(s, u.homeCityId!).troops += u.troops;
  if (!back.length) return null;
  const names = [...new Set(back.map((u) => cityById(s, u.homeCityId!).name))].join('·');
  return `지원군 ${back.reduce((a, u) => a + u.troops, 0).toLocaleString()}명이 ${j(names, '으로')} 돌아갔다`;
}
