// 결전 틀: 성을 치는 싸움이 아니라 이야기로 벌어지는 큰 싸움 (적벽대전·관도대전·호로관)
// 여러 세력·여러 도시의 장수가 한편으로 나서고, 끝나면 병사를 보낸 도시에서 피해를 뺀다.
import { endBattleTurn, runAI } from '../battle/battle';
import { BATTLE } from '../battle/rules';
import type { BattleState } from '../battle/types';
import type { RiverPlan } from '../battle/river';
import type { Officer } from '../data/types';
import { suggestType } from './war';
import { afterGuandu } from './guandu';
import { afterHulao } from './hulao';
import { afterCliffs } from './redCliffs';
import { scoreSolo } from './soloScore';
import { cityById, nearestOwnCity, type GameState } from './state';
import { holdPrisoners, keepCaptured, plan, releaseTo, reportWar, rewardOfficers } from './war';

export interface Muster {
  forceId: string;
  cities: string[]; // 병사와 장수를 보내는 도시
  slots: number;
  first?: string[]; // 있으면 꼭 나서는 장수
  land?: boolean; // 땅 위의 싸움: 기병도 나선다
}

const MAX_UNIT = 12000;
/** 결전에 나설 부대를 모은다: 통솔이 높은 순으로, 병사는 그 장수가 있는 도시에서 rate만큼 */
export function muster(s: GameState, m: Muster, rate = 0.75, minTroops = 1000): RiverPlan[] {
  const isFirst = (o: Officer) => Number(m.first?.includes(o.id) ?? false);
  const all = s.officers.filter((o) => o.forceId === m.forceId && !o.captiveOf && m.cities.includes(o.cityId));
  const here = all.filter((o) => !o.travel); // 길 위의 장수는 빠진다 (모두 길 위라면 급히 불러 모은다)
  const picks = (here.length ? here : all)
    .sort((a, b) => isFirst(b) - isFirst(a) || b.stats.leadership - a.stats.leadership)
    .slice(0, m.slots);
  return picks.flatMap((o) => {
    const c = cityById(s, o.cityId);
    const lead = picks.filter((x) => x.cityId === c.id).reduce((a, x) => a + x.stats.leadership, 0);
    const troops = Math.min(MAX_UNIT, Math.floor((c.troops * rate * o.stats.leadership) / lead / 100) * 100); // 한 부대가 너무 커지지 않게
    if (troops < minTroops) return [];
    if (m.land) return [{ ...plan(s, o, suggestType(o), troops, c.training, c), forceId: m.forceId, homeCityId: c.id }];
    const p = plan(s, o, 'spear', troops, c.training, c);
    const archer = plan(s, o, 'archer', troops, c.training, c);
    const rank = (x: typeof p) => 'SABC'.indexOf(x.apt ?? 'B');
    const useBow = rank(archer) < rank(p) || (rank(archer) === rank(p) && o.stats.intelligence >= o.stats.war);
    return [{ ...(useBow ? archer : p), forceId: m.forceId, homeCityId: c.id }];
  });
}

/** 한쪽이 너무 많으면 cap에 맞춰 줄인다 */
export function capTroops(list: RiverPlan[], cap: number): RiverPlan[] {
  const total = list.reduce((a, p) => a + p.troops, 0);
  return total <= cap ? list : list.map((p) => ({ ...p, troops: Math.max(500, Math.floor((p.troops * cap) / total / 100) * 100) }));
}

/** 양쪽 모두 AI로 끝까지 싸운다 (s를 바꾼다) */
export function autoFight(s: GameState) {
  let b = s.battle!;
  const r = { seed: s.seed };
  for (let i = 0; i < BATTLE.maxDays + 2 && !b.result; i++) {
    b = runAI(b, r, 'attack');
    if (!b.result) b = endBattleTurn(b, r, 'attack');
  }
  s.battle = { ...b, lastDuel: null };
  s.seed = r.seed;
}

/** 무너진 부대도 절반은 흩어졌다가 고향으로 돌아온다 */
const RETURN = 0.5;
function settleLosses(s: GameState, b: BattleState) {
  for (const u of b.units) {
    if (!u.homeCityId) continue;
    const c = cityById(s, u.homeCityId);
    const back = u.routed ? Math.floor(u.troops * RETURN) : u.troops;
    c.troops = Math.max(0, c.troops - (u.maxTroops - back));
  }
}

/** 결전이 끝난 뒤 결과를 반영한다 (s를 바꾼다) */
export function settleSetpiece(s: GameState) {
  const b = s.battle!;
  if (s.solo) { // 단판은 점수만 매기고 끝난다
    s.solo.score = scoreSolo(s, b);
    s.battle = null;
    return;
  }
  const winSide = b.result === 'attackerWin' ? 'attack' : 'defend';
  const winForceId = winSide === 'attack' ? b.attackerForceId : b.defenderForceId;
  const news: string[] = [];
  reportWar(s, b, { captured: false, field: b.setpiece!.title, fieldWon: winSide === 'attack' });
  settleLosses(s, b);
  const prisoners = keepCaptured(s, b, winSide, winForceId, news);
  rewardOfficers(s, b, winSide, winForceId, news);
  const hold = b.units.find((u) => u.side === winSide && u.forceId === winForceId && u.homeCityId)?.homeCityId ?? b.fromCityId;
  holdPrisoners(s, prisoners, winForceId, hold, news);
  s.battle = null;
  ({ cliffs: afterCliffs, guandu: afterGuandu, hulao: afterHulao })[b.setpiece!.id](s, b);
  s.log = [...news, ...s.log].slice(0, 80);
}

/** 싸움 없이 도시의 주인이 바뀐다: 있던 장수는 가까운 자기 도시로 물러나고, 갇혀 있던 포로는 풀려난다 */
export function takeCity(s: GameState, cityId: string, forceId: string, general: string | undefined, troops: number) {
  const c = cityById(s, cityId);
  const old = c.forceId;
  if (old) {
    const refuge = nearestOwnCity(s, cityId, old);
    for (const o of s.officers.filter((x) => x.cityId === cityId && x.forceId === old && !x.captiveOf)) {
      if (refuge) o.cityId = refuge;
      else { o.forceId = null; o.loyalty = 0; }
    }
    if (refuge) cityById(s, refuge).troops += c.troops;
    for (const o of s.officers.filter((x) => x.cityId === cityId && x.captiveOf === old)) releaseTo(s, o);
  }
  c.forceId = forceId;
  c.troops = 0;
  delete c.delegated;
  const o = s.officers.find((x) => x.id === general);
  if (o) {
    const home = cityById(s, o.cityId);
    const n = Math.min(troops, Math.floor(home.troops * 0.5));
    if (home.forceId === forceId) { home.troops -= n; c.troops = n; }
    o.cityId = cityId;
  }
}
