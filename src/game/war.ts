import { aptitudeOf, aptKeyOf, ultimateOf } from './officers';
import { settleSetpiece } from './setpiece';
import { canMeet, lootOf, takeField, willMeet } from '../battle/pitched';
import { runAI } from '../battle/battle';
import { createBattle, gateCell, type UnitPlan } from '../battle/battle';
import { isWaterCity } from '../battle/maps';
import { BATTLE, UNIT_INFO } from '../battle/rules';
import type { BattleState, Side, UnitType } from '../battle/types';
import type { Officer } from '../data/types';
import { nextRandom, randInt } from './random';
import { cityById, forceOf, isRuler, nearestOwnCity, officerById, type GameState, type WarReport } from './state';
import { j } from './josa';
import { BOND_RULES, countComrades, hasPartnerIn, partnerIds } from './bonds';
import { pactBetween, pactName } from './diplomacy';
import { GROWTH, gainExp } from './growth';
import { hasHorse, ITEM_RULES } from './items';
import { terrainProfile } from '../data/terrain';
import type { City } from '../data/types';
import { cityLevel, dropLevel, towerCount } from './cityLevel';
import { canSendAid, chooseRelief, returnRelief, sendAid, sendRelief } from './relief';
import { ENGINE_INFO, TIER_FOOD, enginesOf, fortDamage, structureMax, tiersOf, wallLevel, type Engine } from './siege';

export interface ExpeditionPick {
  officerId: string;
  type: UnitType;
  troops: number;
}

/** 출진해서 칠 수 있는 자리에 있는 이웃 도시 (우리 땅이 아닌 이웃. 동맹·휴전 중인 곳도 들어간다) */
export const marchTargets = (s: GameState, from: City): City[] =>
  from.neighbors.map((id) => cityById(s, id)).filter((c) => c.forceId !== from.forceId);

/** 장수 능력에 맞는 병종 추천 */
export function suggestType(o: Officer): 'spear' | 'cavalry' | 'archer' {
  const { war, intelligence, leadership } = o.stats;
  const old = intelligence >= war + 10 ? 'archer' : war >= 85 || war > leadership ? 'cavalry' : 'spear';
  // 적성이 가장 높은 병종 중에서 (같으면 능력치로 고르던 병종)
  const a = aptitudeOf(o);
  const rank = (k: 'spear' | 'cavalry' | 'archer') => 'SABC'.indexOf(a[k]);
  const best = Math.min(rank('spear'), rank('cavalry'), rank('archer'));
  if (rank(old) === best) return old;
  return (['cavalry', 'spear', 'archer'] as const).find((k) => rank(k) === best)!;
}

export const MIN_UNIT_TROOPS = 1000;
/** 출진할 때 가져가는 병량 (병사 10명당 1) */
export const expeditionFood = (troops: number) => Math.ceil(troops / 10);
/** 병종 단계를 따진 출진 병량: 높은 단계 병사는 더 먹는다 */
export const expeditionFoodFor = (from: City, picks: ExpeditionPick[]) =>
  picks.reduce((a, p) => a + Math.ceil((p.troops / 10) * (isEngine(p.type) ? 1 : TIER_FOOD[(tiersOf(from)[p.type as 'spear'] ?? 1) - 1])), 0);
export const isEngine = (t: UnitType): t is Engine => t === 'ram' || t === 'catapult';

export function canExpedition(s: GameState, fromId: string, toId: string, picks: ExpeditionPick[]): string | null {
  const from = cityById(s, fromId);
  const to = cityById(s, toId);
  if (s.battle) return '이미 전투 중이다';
  if (!from.neighbors.includes(to.id)) return '이웃한 도시만 공격할 수 있다';
  if (to.forceId === from.forceId) return '아군 도시는 공격할 수 없다';
  const pact = pactBetween(s, from.forceId, to.forceId);
  if (pact) return `${pactName(pact)} 중인 세력은 공격할 수 없다`;
  if (picks.length === 0) return '출진할 장수를 골라야 한다';
  if (picks.length > BATTLE.maxUnits) return `한 번에 ${BATTLE.maxUnits}명까지 출진할 수 있다`;
  for (const p of picks) {
    const o = officerById(s, p.officerId);
    if (o.cityId !== from.id || o.forceId !== from.forceId) return `${j(o.name, '은는')} 이 도시의 아군 장수가 아니다`;
    if (s.acted.includes(o.id)) return `${j(o.name, '은는')} 이번 달에 이미 명령을 받았다`;
    if (p.troops < MIN_UNIT_TROOPS) return `부대마다 병사가 ${MIN_UNIT_TROOPS}명 이상 필요하다`;
  }
  const total = picks.reduce((a, p) => a + p.troops, 0);
  if (total > from.troops) return '병사가 모자란다';
  const food = expeditionFoodFor(from, picks);
  if (food > from.food) return `병량이 모자란다 (${food.toLocaleString()} 필요)`;
  const stock = enginesOf(from);
  for (const e of ['ram', 'catapult'] as Engine[]) {
    const n = picks.filter((p) => p.type === e).length;
    if (n > stock[e]) return `${ENGINE_INFO[e].name}가 모자란다 (${stock[e]}대 있음)`;
  }
  return null;
}

/** 물에 익숙한 장수와 세력 (물가 도시에서 온 부대도 배에 익숙하다) */
const SAILORS = ['caimao', 'wenpin', 'guanyu', 'ganning', 'huanggai', 'zhouyu', 'lusu', 'chengpu', 'handang', 'lumeng', 'luxun', 'taishici', 'zhoutai', 'jiangqin', 'lingtong', 'xusheng', 'dingfeng', 'sunquan', 'sunjian', 'sunce', 'sunshangxiang'];
export const RIVER_FORCES = ['sunquan', 'sunjian'];
export const isSailor = (officerId: string | null, forceId: string | null | undefined) => SAILORS.includes(officerId ?? '') || RIVER_FORCES.includes(forceId ?? '');

export const plan = (s: GameState, o: Officer, type: UnitType, troops: number, training: number, city: City): UnitPlan => ({
  officerId: o.id, name: o.name, type, troops, leadership: o.stats.leadership, war: o.stats.war, intelligence: o.stats.intelligence, training,
  skills: o.skills, moveBonus: hasHorse(s, o.id) ? ITEM_RULES.horseMove : 0,
  tier: isEngine(type) ? 1 : tiersOf(city)[type],
  apt: aptitudeOf(o)[aptKeyOf(type)],
  ult: ultimateOf(o.id),
  bonds: partnerIds(s, o.id),
  naval: isSailor(o.id, o.forceId) || isWaterCity(city.id),
});

/** 출진: 전투를 시작한 새 상태를 돌려준다. aid는 목표의 다른 이웃인 우리 도시에서 며칠 뒤 오는 지원군 */
export function startExpedition(state: GameState, fromId: string, toId: string, picks: ExpeditionPick[], aid: ExpeditionPick[] = []): GameState {
  const why = canExpedition(state, fromId, toId, picks) ?? canSendAid(state, fromId, toId, aid);
  if (why) throw new Error(why);
  const s = structuredClone(state);
  const from = cityById(s, fromId);
  const to = cityById(s, toId);
  const total = picks.reduce((a, p) => a + p.troops, 0);
  from.troops -= total;
  from.food -= expeditionFoodFor(from, picks);
  // 공성 병기는 출진할 때 가져가서 전투에서 다 쓴다
  const stock = enginesOf(from);
  for (const p of picks) if (isEngine(p.type)) stock[p.type] -= 1;
  if (picks.some((p) => isEngine(p.type))) from.engines = stock;
  for (const p of picks) s.acted.push(p.officerId);

  // 수비군: 그 도시의 장수 중 통솔이 높은 순으로 최대 5명, 병력은 통솔 비율로 나눈다
  const guards = s.officers
    .filter((o) => o.cityId === to.id && o.forceId === to.forceId && to.forceId && !o.captiveOf && !o.travel)
    .sort((a, b) => b.stats.leadership - a.stats.leadership)
    .slice(0, BATTLE.maxUnits);
  let defenders: UnitPlan[];
  if (guards.length && to.troops > 0) {
    const sum = guards.reduce((a, o) => a + o.stats.leadership, 0);
    defenders = guards.map((o) => plan(s, o, suggestType(o), Math.max(300, Math.floor((to.troops * o.stats.leadership) / sum)), to.training, to));
  } else {
    defenders = [{ officerId: null, name: '수비대', type: 'spear', troops: Math.max(500, to.troops), leadership: 45, war: 45, intelligence: 30, training: to.training, tier: tiersOf(to).spear, naval: isWaterCity(to.id) }];
  }

  s.battle = createBattle({
    attackerForceId: from.forceId!,
    defenderForceId: to.forceId,
    fromCityId: from.id,
    cityId: to.id,
    cityDefense: to.defense,
    profile: terrainProfile(to.x, to.y),
    attackers: picks.map((p) => plan(s, officerById(s, p.officerId), p.type, p.troops, from.training, from)),
    defenders,
    fort: { level: wallLevel(to), gate: structureMax(to, 'gate'), wall: structureMax(to, 'wall'), damage: fortDamage(to), towers: towerCount(to), militia: !!to.forceId && cityLevel(to) === 1 },
  });
  if (aid.length) sendAid(s, aid); // 수비군은 오고 있는 지원군까지 보고 싸울 곳을 정한다
  // 병력 차에 따라 들판에서 맞서거나 성에서 지킨다. 내가 직접 다스리는 도시는 전투 화면에서 고른다
  if (forceOf(s, to.forceId)?.isPlayer && !to.delegated) { if (canMeet(s.battle)) s.battle.askField = true; }
  else if (willMeet(s.battle)) s.battle = takeField(s.battle, terrainProfile(to.x, to.y));
  const atk = forceOf(s, from.forceId)!;
  s.log = [`${j(atk.name, '이가')} ${from.name}에서 ${j(to.name, '으로')} 출진했다 (병사 ${total.toLocaleString()})`, ...s.log].slice(0, 80);
  // 다른 세력의 도시는 이웃에서 지원군을 부른다 (내 도시는 전투 화면에서 직접 고른다)
  const help = forceOf(s, to.forceId)?.isPlayer ? [] : chooseRelief(s);
  return help.length ? sendRelief(s, help) : s;
}

/** 쳐들어온 쪽이 첫날 먼저 움직인다 */
export function firstStrike(state: GameState): GameState {
  const r = { seed: state.seed };
  return { ...state, battle: runAI(state.battle!, r, 'attack'), seed: r.seed };
}

/** 야전이냐 농성이냐에 답한다 (go를 안 주면 다른 세력과 같은 기준으로 정한다). 그 뒤 공격군이 움직인다 */
export function answerField(state: GameState, go = willMeet(state.battle!)): GameState {
  if (!state.battle?.askField) return state;
  const { askField: _, ...b } = state.battle;
  const to = cityById(state, b.cityId);
  return firstStrike({ ...state, battle: go ? takeField(b, terrainProfile(to.x, to.y)) : b });
}

/** 전황 기록: 처음 병력(maxTroops)과 남은 병력으로 피해를 센다 */
export function reportWar(s: GameState, b: BattleState, extra: Pick<WarReport, 'captured' | 'field' | 'fieldWon'>) {
  const sum = (side: Side, k: 'troops' | 'maxTroops') =>
    b.units.filter((u) => u.side === side).reduce((a, u) => a + (k === 'troops' && u.routed ? 0 : u[k]), 0);
  const lead = (side: Side) => {
    const f = side === 'attack' ? b.attackerForceId : b.defenderForceId;
    const us = b.units.filter((u) => u.side === side && u.officerId && (u.forceId ?? f) === f);
    return us.length ? us.reduce((a, u) => (u.leadership > a.leadership ? u : a)).name : null;
  };
  s.wars = [...(s.wars ?? []), {
    turn: s.monthsPlayed, year: s.year, month: s.month,
    attackerForceId: b.attackerForceId, defenderForceId: b.defenderForceId, fromCityId: b.fromCityId, cityId: b.cityId,
    attackerGeneral: lead('attack') ?? forceOf(s, b.attackerForceId)!.name, defenderGeneral: lead('defend'),
    attackerTroops: sum('attack', 'maxTroops'), defenderTroops: sum('defend', 'maxTroops'),
    attackerLoss: Math.max(0, sum('attack', 'maxTroops') - sum('attack', 'troops')),
    defenderLoss: Math.max(0, sum('defend', 'maxTroops') - sum('defend', 'troops')),
    ...extra,
  }].slice(-60);
}

/** 이긴 쪽이 잡은 포로만 남는다. 군주는 끝내 탈출한다. 진 쪽이 잡았던 포로는 풀려난다. 남은 포로 id를 돌려준다 */
export function keepCaptured(s: GameState, b: BattleState, winSide: Side, winForceId: string | null, news: string[]): string[] {
  for (const c of b.captured) {
    if (c.bySide !== winSide) news.push(`사로잡혔던 ${j(officerById(s, c.officerId).name, '이가')} 풀려나 돌아왔다`);
    else if (isRuler(s, c.officerId)) news.push(`${j(officerById(s, c.officerId).name, '은는')} 포위를 뚫고 탈출했다`);
  }
  return b.captured.filter((c) => c.bySide === winSide && winForceId && !isRuler(s, c.officerId)).map((c) => c.officerId);
}

/** 경험치·전공·함께 이긴 정 */
export function rewardOfficers(s: GameState, b: BattleState, winSide: Side, winForceId: string | null, news: string[]) {
  const survivors = b.units.filter((u) => u.side === winSide && !u.routed);
  // 경험치와 전공: 싸운 장수 모두 (사로잡힌 장수도 배운 것은 남는다)
  for (const u of b.units) {
    const o = u.officerId ? s.officers.find((x) => x.id === u.officerId) : undefined;
    if (!o) continue;
    const won = u.side === winSide;
    const g = u.growth ?? {};
    const ups = gainExp(o, (u.exp ?? 0) + GROWTH.battleJoinExp + (won ? GROWTH.battleWinExp : 0), { ...g, leadership: (g.leadership ?? 0) + 1 });
    const f = o.feats ?? { battles: 0, wins: 0, duels: 0, captures: 0 };
    o.feats = { battles: f.battles + 1, wins: f.wins + (won ? 1 : 0), duels: f.duels + (u.duelWins ?? 0), captures: f.captures };
    if (forceOf(s, o.forceId)?.isPlayer) news.push(...ups);
  }
  // 함께 이긴 아군 장수들은 가까워진다 (여러 번이면 의형제를 청한다)
  if (forceOf(s, winForceId)?.isPlayer) countComrades(s, survivors.flatMap((u) => (u.officerId && (u.forceId ?? winForceId) === winForceId ? [u.officerId] : [])));
  for (const c of b.captured) {
    if (c.bySide !== winSide) continue;
    const foe = b.units.find((u) => u.officerId === c.officerId);
    const captor = foe && b.units.filter((u) => u.side === c.bySide && u.officerId && !u.routed)[0];
    const co = captor ? s.officers.find((x) => x.id === captor.officerId) : undefined;
    if (co?.feats) co.feats.captures += 1;
  }
}

/** 포로 처리: 플레이어가 잡았으면 결정을 기다리고, AI는 바로 정한다 */
export function holdPrisoners(s: GameState, prisoners: string[], winForceId: string | null, cityId: string, news: string[]) {
  for (const id of prisoners) {
    const o = officerById(s, id);
    const holder = forceOf(s, winForceId)!;
    o.cityId = cityId;
    if (holder.isPlayer) {
      o.captiveOf = holder.id;
      o.captiveRefused = false;
      news.push(`${j(o.name, '을를')} 포로로 데려왔다`);
    } else if (nextRandom(s) < (hasPartnerIn(s, o.id, o.forceId) ? BOND_RULES.aiSurrender : 0.4)) {
      const was = forceOf(s, o.forceId);
      o.forceId = holder.id;
      o.loyalty = 55 + randInt(s, 0, 15);
      if (was?.isPlayer) news.push(`포로가 된 ${j(o.name, '이가')} ${holder.name}에 항복했다`);
    } else {
      releaseTo(s, o);
      news.push(`${j(holder.name, '이가')} 포로 ${j(o.name, '을를')} 풀어 주었다`);
    }
  }
}

/** 전투가 끝난 뒤 결과를 전략 지도에 반영한다 */
export function resolveBattle(state: GameState): GameState {
  const s = structuredClone(state);
  const b = s.battle;
  if (!b || !b.result) return state;
  if (b.setpiece) { settleSetpiece(s); return s; }
  if (b.pitched?.rear.length) b.units.push(...b.pitched.rear.splice(0)); // 들판 뒤에 두었던 병기 부대
  const from = cityById(s, b.fromCityId);
  const city = cityById(s, b.cityId);
  const atkForce = forceOf(s, b.attackerForceId)!;
  const defForce = forceOf(s, b.defenderForceId);
  // 본대가 모두 무너지고 지원군만으로 이겼으면 지원군이 돌아가지 않고 빼앗은 성을 지킨다
  if (b.result === 'attackerWin' && !b.units.some((u) => u.side === 'attack' && !u.routed && !u.homeCityId)) for (const u of b.units) if (u.side === 'attack' && !u.routed) delete u.homeCityId;
  const survivors = (side: Side) => b.units.filter((u) => u.side === side && !u.routed && !u.homeCityId);
  const atkTroops = survivors('attack').reduce((a, u) => a + u.troops, 0);
  // 지원군의 병사는 이 도시의 것이 아니라서 따로 돌려보낸다
  const defTroops = survivors('defend').reduce((a, u) => a + u.troops, 0);
  const news: string[] = [];
  reportWar(s, b, { captured: b.result === 'attackerWin' });
  // 성문·성벽이 부서진 정도는 도시에 남는다 (수비 측이 급히 손봐서 70%만). 보수 명령과 시간이 지나면 회복
  if (b.fort) {
    let lost = 0, all = 0, gate = 0;
    for (const k of Object.keys(b.fort.max)) {
      const i = Number(k), max = b.fort.max[i], left = b.fort.hp[i] ?? 0;
      all += max; lost += max - left;
      if (i === gateCell(b.fort!)) gate = 1 - left / max; // 성문 칸
    }
    if (all > 0) city.fortDamage = Math.min(0.8, Math.round(Math.max(gate * 0.6, lost / all) * 0.7 * 100) / 100);
  }
  // 들판에서 물리쳤으면 적이 버린 병량을 거둔다
  const loot = lootOf(b);
  if (loot > 0 && city.forceId) {
    city.food += loot;
    if (defForce?.isPlayer) news.push(`${city.name}: 적이 버리고 간 병량 ${loot.toLocaleString()}을 거두었다`);
  }
  const goHome = { attack: returnRelief(s, 'attack'), defend: returnRelief(s, 'defend') };
  if (goHome.attack && atkForce.isPlayer) news.push(goHome.attack);
  if (goHome.defend && defForce?.isPlayer) news.push(goHome.defend);
  const winSide = b.result === 'attackerWin' ? 'attack' : 'defend';
  const winForceId = b.result === 'attackerWin' ? b.attackerForceId : b.defenderForceId;
  const prisoners = keepCaptured(s, b, winSide, winForceId, news);

  if (b.result === 'attackerWin') {
    // 수비 장수는 가장 가까운 자기 세력 도시로 달아나고, 갈 곳이 없으면 재야가 된다
    const refugeId = city.forceId ? nearestOwnCity(s, city.id, city.forceId) : null;
    const refuge = refugeId ? cityById(s, refugeId) : null;
    for (const o of s.officers.filter((x) => x.cityId === city.id && x.forceId && x.forceId === city.forceId && !prisoners.includes(x.id) && !x.captiveOf)) {
      if (refuge) {
        o.cityId = refuge.id;
      } else {
        o.forceId = null;
        o.loyalty = 0;
      }
    }
    // 이웃 도시로 물러났으면 남은 병사 절반이 따라간다
    if (refuge && city.neighbors.includes(refuge.id)) refuge.troops += Math.floor(defTroops / 2);
    // 이 도시에 갇혀 있던 수비 세력의 포로는 풀려난다
    for (const o of s.officers.filter((x) => x.cityId === city.id && x.captiveOf && x.captiveOf === city.forceId)) {
      releaseTo(s, o);
      news.push(`갇혀 있던 ${j(o.name, '이가')} 성이 무너진 틈에 풀려났다`);
    }
    const lost = city.forceId && !b.pitched ? dropLevel(city, s.monthsPlayed) : null; // 주인 없던 도시와, 들판에서 져 문을 연 도시는 그대로
    city.forceId = atkForce.id;
    delete city.delegated; // 빼앗긴 도시는 위임이 풀린다 (다시 찾아도 내가 다시 맡겨야 한다)
    delete city.attackOrder;
    city.troops = atkTroops;
    city.training = Math.min(city.training, from.training);
    for (const u of b.units) if (u.side === 'attack' && u.officerId && !u.homeCityId) officerById(s, u.officerId).cityId = city.id;
    news.push(`${j(atkForce.name, '이가')} ${j(city.name, '을를')} 점령했다!`);
    if (lost && (atkForce.isPlayer || defForce?.isPlayer)) news.push(`${city.name}: 싸움에 상해 도시 레벨 ${lost + 1} → ${lost}`);
    if (defForce && !s.cities.some((c) => c.forceId === defForce.id)) {
      for (const o of s.officers.filter((x) => x.forceId === defForce.id)) { o.forceId = null; o.loyalty = 0; }
      news.push(`${j(defForce.name, '이가')} 멸망했다`);
    }
  } else {
    from.troops += atkTroops;
    city.troops = defTroops;
    news.push(`${atkForce.name}의 ${city.name} 공략은 실패했다`);
  }
  rewardOfficers(s, b, winSide, winForceId, news);
  holdPrisoners(s, prisoners, winForceId, city.id, news);
  s.battle = null;
  s.log = [...news, ...s.log].slice(0, 80);
  return s;
}

/** 포로를 자기 세력 도시로 돌려보낸다. 세력이 없으면 재야가 된다. */
export function releaseTo(s: GameState, o: Officer) {
  o.captiveOf = undefined;
  o.captiveRefused = undefined;
  const homeId = o.forceId ? (cityById(s, o.cityId).forceId === o.forceId ? o.cityId : nearestOwnCity(s, o.cityId, o.forceId)) : null;
  if (homeId) o.cityId = homeId;
  else { o.forceId = null; o.loyalty = 0; o.hidden = false; }
}

export const unitTypeName = (t: UnitType) => UNIT_INFO[t].name;
