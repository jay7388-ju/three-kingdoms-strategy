import { createBattle, type UnitPlan } from '../battle/battle';
import { BATTLE, UNIT_INFO } from '../battle/rules';
import type { UnitType } from '../battle/types';
import type { Officer } from '../data/types';
import { cityById, forceOf, officerById, type GameState } from './state';

export interface ExpeditionPick {
  officerId: string;
  type: UnitType;
  troops: number;
}

/** 장수 능력에 맞는 병종 추천 */
export function suggestType(o: Officer): UnitType {
  const { war, intelligence, leadership } = o.stats;
  if (intelligence >= war + 10) return 'archer';
  if (war >= 85 || war > leadership) return 'cavalry';
  return 'spear';
}

export const MIN_UNIT_TROOPS = 1000;
/** 출진할 때 가져가는 병량 (병사 10명당 1) */
export const expeditionFood = (troops: number) => Math.ceil(troops / 10);

export function canExpedition(s: GameState, fromId: string, toId: string, picks: ExpeditionPick[]): string | null {
  const from = cityById(s, fromId);
  const to = cityById(s, toId);
  if (s.battle) return '이미 전투 중이다';
  if (!from.neighbors.includes(to.id)) return '이웃한 도시만 공격할 수 있다';
  if (to.forceId === from.forceId) return '아군 도시는 공격할 수 없다';
  if (picks.length === 0) return '출진할 장수를 골라야 한다';
  if (picks.length > BATTLE.maxUnits) return `한 번에 ${BATTLE.maxUnits}명까지 출진할 수 있다`;
  for (const p of picks) {
    const o = officerById(s, p.officerId);
    if (o.cityId !== from.id || o.forceId !== from.forceId) return `${o.name}은(는) 이 도시의 아군 장수가 아니다`;
    if (s.acted.includes(o.id)) return `${o.name}은(는) 이번 달에 이미 명령을 받았다`;
    if (p.troops < MIN_UNIT_TROOPS) return `부대마다 병사가 ${MIN_UNIT_TROOPS}명 이상 필요하다`;
  }
  const total = picks.reduce((a, p) => a + p.troops, 0);
  if (total > from.troops) return '병사가 모자란다';
  if (expeditionFood(total) > from.food) return `병량이 모자란다 (${expeditionFood(total).toLocaleString()} 필요)`;
  return null;
}

const plan = (o: Officer, type: UnitType, troops: number, training: number): UnitPlan => ({
  officerId: o.id, name: o.name, type, troops, leadership: o.stats.leadership, war: o.stats.war, training,
});

/** 출진: 전투를 시작한 새 상태를 돌려준다 */
export function startExpedition(state: GameState, fromId: string, toId: string, picks: ExpeditionPick[]): GameState {
  const why = canExpedition(state, fromId, toId, picks);
  if (why) throw new Error(why);
  const s = structuredClone(state);
  const from = cityById(s, fromId);
  const to = cityById(s, toId);
  const total = picks.reduce((a, p) => a + p.troops, 0);
  from.troops -= total;
  from.food -= expeditionFood(total);
  for (const p of picks) s.acted.push(p.officerId);

  // 수비군: 그 도시의 장수 중 통솔이 높은 순으로 최대 5명, 병력은 통솔 비율로 나눈다
  const guards = s.officers
    .filter((o) => o.cityId === to.id && o.forceId === to.forceId && to.forceId)
    .sort((a, b) => b.stats.leadership - a.stats.leadership)
    .slice(0, BATTLE.maxUnits);
  let defenders: UnitPlan[];
  if (guards.length && to.troops > 0) {
    const sum = guards.reduce((a, o) => a + o.stats.leadership, 0);
    defenders = guards.map((o) => plan(o, suggestType(o), Math.max(300, Math.floor((to.troops * o.stats.leadership) / sum)), to.training));
  } else {
    defenders = [{ officerId: null, name: '수비대', type: 'spear', troops: Math.max(500, to.troops), leadership: 45, war: 45, training: to.training }];
  }

  s.battle = createBattle({
    attackerForceId: from.forceId!,
    defenderForceId: to.forceId,
    fromCityId: from.id,
    cityId: to.id,
    cityDefense: to.defense,
    attackers: picks.map((p) => plan(officerById(s, p.officerId), p.type, p.troops, from.training)),
    defenders,
  });
  const atk = forceOf(s, from.forceId)!;
  s.log = [`${atk.name}이(가) ${from.name}에서 ${to.name}(으)로 출진했다 (병사 ${total.toLocaleString()})`, ...s.log].slice(0, 80);
  return s;
}

/** 전투가 끝난 뒤 결과를 전략 지도에 반영한다 */
export function resolveBattle(state: GameState): GameState {
  const s = structuredClone(state);
  const b = s.battle;
  if (!b || !b.result) return state;
  const from = cityById(s, b.fromCityId);
  const city = cityById(s, b.cityId);
  const atkForce = forceOf(s, b.attackerForceId)!;
  const defForce = forceOf(s, b.defenderForceId);
  const survivors = (side: 'attack' | 'defend') => b.units.filter((u) => u.side === side && !u.routed);
  const atkTroops = survivors('attack').reduce((a, u) => a + u.troops, 0);
  const defTroops = survivors('defend').reduce((a, u) => a + u.troops, 0);
  const news: string[] = [];

  if (b.result === 'attackerWin') {
    // 수비 장수는 이웃한 자기 세력 도시로 달아나고, 갈 곳이 없으면 재야가 된다
    const refuge = city.neighbors.map((n) => cityById(s, n)).find((c) => c.forceId && c.forceId === city.forceId);
    for (const o of s.officers.filter((x) => x.cityId === city.id && x.forceId && x.forceId === city.forceId)) {
      if (refuge) {
        o.cityId = refuge.id;
      } else {
        o.forceId = null;
        o.loyalty = 0;
      }
    }
    if (refuge) refuge.troops += Math.floor(defTroops / 2);
    city.forceId = atkForce.id;
    city.troops = atkTroops;
    city.training = Math.min(city.training, from.training);
    for (const u of b.units) if (u.side === 'attack' && u.officerId) officerById(s, u.officerId).cityId = city.id;
    news.push(`${atkForce.name}이(가) ${city.name}을(를) 점령했다!`);
    if (defForce && !s.cities.some((c) => c.forceId === defForce.id)) {
      for (const o of s.officers.filter((x) => x.forceId === defForce.id)) { o.forceId = null; o.loyalty = 0; }
      news.push(`${defForce.name}이(가) 멸망했다`);
    }
  } else {
    from.troops += atkTroops;
    city.troops = defTroops;
    news.push(`${atkForce.name}의 ${city.name} 공략은 실패했다`);
  }
  s.battle = null;
  s.log = [...news, ...s.log].slice(0, 80);
  return s;
}

export const unitTypeName = (t: UnitType) => UNIT_INFO[t].name;
