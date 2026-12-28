// 54단계: 반대 연합. 위세(renown.ts)가 「공포」에 이르면 다른 세력들이 맹주를 세워 손을 잡고, 몇 달마다 한 도시를 정해 함께 쳐들어온다.
// 조짐(omen) → 결성(active) → 해산(rest) → 여전히 강하면 다시 조짐
import type { City } from '../data/types';
import { cityCount, pactBetween, strengthOf, forceAlive } from './diplomacy';
import type { ChoiceResult, EventNotice } from './events';
import { j } from './josa';
import { COALITION_RENOWN, RENOWN, renown, renownAt } from './renown';
import { cityById, forceOf, isRuler, playerForce, rulerOf, type GameState } from './state';

export interface Coalition {
  stage: 'omen' | 'active' | 'rest';
  at: number; // omen: 결성되는 달, active: 결성된 달, rest: 다시 조짐이 보일 수 있는 달 (monthsPlayed)
  count: number; // 지금까지 결성된 횟수
  gifted?: boolean; // 이번 조짐에 예물을 보냈다
  leader?: string; // 맹주 세력
  members: string[]; // 맹주를 포함한 세력들
  unity: number; // 결속 0~100. 0이 되면 흩어진다
  next: number; // 다음 총공격을 알리는 달
  strike?: { month: number; cityId: string }; // 이 달을 넘기면 이 도시로 함께 쳐들어온다
  asked: string[]; // 이번 달에 이미 사신을 받은 세력
}

export const COALITION = {
  minMonths: 12, // 시작하고 이만큼은 지나야 한다
  omenMonths: 3, // 조짐이 보이고 결성될 때까지
  giftPerCity: 300, // 예물 값: 내 도시 하나마다 금
  giftMonths: 12, // 예물로 미뤄지는 기간
  minMembers: 2,
  months: 24, // 가장 오래 이어지는 기간
  restMonths: 18, // 흩어진 뒤 다시 조짐이 보일 때까지
  shrunk: 0.7, // 내 도시가 결성 기준의 이만큼 밑으로 줄면 목적을 이루고 흩어진다
  unity: 60, unityPerCount: 10, unityMax: 90,
  // 결속의 변화
  monthly: -1, repelled: -10, lostCity: -10, lostLeaderCity: -18, tookCity: 10, left: -12, lostLeader: -25,
  waver: 30, // 결속이 이보다 낮으면 맹주와도 이야기할 수 있고, 먼저 휴전을 청해 오기도 한다
  waverOffer: 0.2,
  envoyPenalty: 150, // 결속 ÷ 이 값만큼 사신의 성공률이 깎인다
  // 총공격
  gap: 4, // 총공격 사이의 달 수
  gapFeared: 3, // 위세가 가장 높을 때
  volunteers: 300, // 플레이어와 맞닿은 연합 도시에 달마다 더 모이는 의병
  strikeNeed: 0.5, // 노리는 도시를 칠 때 필요한 전력 비에 곱한다
  otherNeed: 1.1, // 플레이어의 다른 도시를 칠 때. 총공격에 힘을 모으느라 덜 건드린다
  outsideNeed: 1.5, // 연합 밖의 다른 세력을 칠 때
  muster: 0.4, // 안쪽 도시에서 앞으로 모으는 병력
  aid: 0.2, // 노리는 도시와 맞닿지 않은 세력이 보태는 병력
  hostRatio: 1.5, // 모이는 병력은 모두 합쳐 노리는 도시 병력의 이만큼까지. 알림을 보고 대비하면 막을 만하게
  hostMin: 15000,
  strikeOfficers: 5,
  loyaltyReward: 5, // 연합을 물리치면 아군 장수 충성
};

const rivals = (s: GameState) => s.forces.filter((f) => !f.isPlayer && forceAlive(s, f.id));

/** 제후들이 두려워할 만큼 앞서 있는가 */
export function feared(s: GameState): boolean {
  const mine = cityCount(s, playerForce(s).id);
  return renown(s) >= COALITION_RENOWN && rivals(s).every((f) => cityCount(s, f.id) < mine);
}

export const activeCoalition = (s: GameState): Coalition | null => (s.coalition?.stage === 'active' ? s.coalition : null);
export const inCoalition = (s: GameState, forceId: string | null) => !!forceId && !!activeCoalition(s)?.members.includes(forceId);
export const coalitionName = (s: GameState) => `반${rulerOf(s, playerForce(s).id)?.name ?? playerForce(s).name} 연합`;

/** 이번 달 이 세력이 함께 칠 도시. 총공격 달이 아니면 null */
export function strikeTarget(s: GameState, forceId: string): string | null {
  const c = activeCoalition(s);
  return c?.strike?.month === s.monthsPlayed && c.members.includes(forceId) ? c.strike.cityId : null;
}

/** 연합 세력이 도시를 칠 때 필요한 전력 비에 곱하는 값 */
export function coalitionNeed(s: GameState, forceId: string, to: City): number {
  if (!inCoalition(s, forceId)) return 1;
  if (!forceOf(s, to.forceId)?.isPlayer) return COALITION.outsideNeed;
  return strikeTarget(s, forceId) === to.id ? COALITION.strikeNeed : COALITION.otherNeed;
}

/** 이 연합 세력이 지금은 플레이어의 사신을 받지 않는가 (맹주이거나, 이번 달에 이미 만났다) */
export function refusesEnvoy(s: GameState, forceId: string): boolean {
  const c = activeCoalition(s);
  return !!c?.members.includes(forceId) && (c.asked.includes(forceId) || (c.leader === forceId && c.unity >= COALITION.waver));
}

/** 연합끼리 맺은 약속을 지운다. id를 주면 그 세력의 것만 */
const dropPacts = (s: GameState, id?: string) => { s.pacts = (s.pacts ?? []).filter((p) => !p.coalition || (id && p.a !== id && p.b !== id)); };

/** 연합 세력끼리는 서로 치지 않는다. 이미 맺은 동맹은 그대로 두고, 없으면 연합 약속을 맺는다 */
function bindMembers(s: GameState, c: Coalition) {
  dropPacts(s);
  const until = Math.max(s.monthsPlayed + 1, c.at + COALITION.months);
  for (const [i, a] of c.members.entries()) for (const b of c.members.slice(i + 1)) {
    if (pactBetween(s, a, b)?.kind === 'alliance') continue;
    s.pacts = [...(s.pacts ?? []).filter((p) => !(p.a === a && p.b === b) && !(p.a === b && p.b === a)), { a, b, kind: 'alliance', coalition: true, until }];
  }
}

const strongest = (s: GameState, ids: string[]) => [...ids].sort((a, b) => strengthOf(s, b) - strengthOf(s, a))[0];
const names = (s: GameState, ids: string[]) => ids.map((id) => forceOf(s, id)!.name).join(', ');
const lords = (s: GameState, c: Coalition) => [c.leader!, ...c.members.filter((m) => m !== c.leader)].slice(0, 3).map((id) => forceOf(s, id)!.rulerId);

/** 연합이 흩어진다. 알림을 돌려준다 */
function dissolve(s: GameState, c: Coalition, why: string, beaten: boolean): EventNotice {
  const title = `${coalitionName(s)} 해산`;
  dropPacts(s);
  s.coalition = { stage: 'rest', at: s.monthsPlayed + COALITION.restMonths, count: c.count, members: [], unity: 0, next: 0, asked: [] };
  if (beaten) for (const o of s.officers) if (o.forceId === playerForce(s).id && !o.captiveOf && !isRuler(s, o.id)) o.loyalty = Math.min(100, o.loyalty + COALITION.loyaltyReward);
  return { eventId: 'coalition-end', title, text: `${why}${beaten ? ` 우리 군의 위엄이 천하에 떨쳐 장수들의 충성이 ${COALITION.loyaltyReward} 올랐다.` : ''}` };
}

const change = (c: Coalition, by: number) => { c.unity = Math.max(0, Math.min(100, c.unity + by)); };

/** 떠나거나 망한 세력을 빼고, 맹주가 없으면 새로 세운다. 바뀐 일을 돌려준다 */
function removeMembers(s: GameState, c: Coalition, gone: string[]): string[] {
  const news: string[] = [];
  for (const id of gone) {
    c.members = c.members.filter((m) => m !== id);
    dropPacts(s, id);
    change(c, id === c.leader ? COALITION.lostLeader : COALITION.left);
    news.push(`${j(forceOf(s, id)!.name, '이가')} 연합에서 빠졌다 (결속 ${c.unity})`);
  }
  if (c.members.length && !c.members.includes(c.leader!)) {
    c.leader = strongest(s, c.members);
    news.push(`${j(forceOf(s, c.leader)!.name, '이가')} 연합의 새 맹주가 되었다`);
  }
  return news;
}

/** 무너질 때가 되었으면 흩어지게 한다 */
function checkEnd(s: GameState, c: Coalition): EventNotice | null {
  if (c.members.length < COALITION.minMembers) return dissolve(s, c, '함께하던 세력이 하나둘 떨어져 나가 연합이 무너졌다.', true);
  if (c.unity <= 0) return dissolve(s, c, '거듭 패한 제후들이 서로를 탓하다 저마다 군사를 돌렸다.', true);
  if (cityCount(s, playerForce(s).id) < renownAt(s, COALITION_RENOWN) * COALITION.shrunk) return dissolve(s, c, '우리 세력이 크게 꺾이자 제후들은 뜻을 이루었다며 군사를 거두었다.', false);
  if (s.monthsPlayed >= c.at + COALITION.months) return dissolve(s, c, `${COALITION.months / 12}년을 버티자 군량이 바닥난 제후들이 끝내 물러갔다.`, true);
  return null;
}

/** 플레이어와 약속을 맺은 세력은 연합에서 빠진다. 사신이 돌아온 그 자리에서 부른다 */
export function leaveByPact(s: GameState, forceId: string): string {
  const c = activeCoalition(s);
  if (!c?.members.includes(forceId)) return '';
  const news = removeMembers(s, c, [forceId]);
  const end = checkEnd(s, c);
  if (end) s.eventQueue = [...(s.eventQueue ?? []), end];
  s.log = [...news, ...s.log].slice(0, 80);
  return ` ${news[0]}`;
}

export function markAsked(s: GameState, forceId: string) {
  const c = activeCoalition(s);
  if (c?.members.includes(forceId)) c.asked = [...c.asked, forceId];
}

/** 함께 칠 도시: 맞닿은 연합군 병력에 견주어 가장 약한 내 도시 */
function pickTarget(s: GameState, c: Coalition): City | null {
  const near = (to: City) => c.members.reduce((a, m) => a + Math.max(0, ...to.neighbors.map((n) => cityById(s, n)).filter((x) => x.forceId === m).map((x) => x.troops)), 0);
  const score = (to: City) => near(to) / ((to.troops + 2000) * (1 + to.defense / 800));
  return s.cities.filter((x) => x.forceId === playerForce(s).id && near(x) > 0).sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** 노리는 도시 앞으로 군사를 모은다: 안쪽 도시의 병력과 장수, 멀리 있는 세력의 원군 */
function muster(s: GameState, c: Coalition, target: City): string[] {
  const me = playerForce(s).id;
  const camps: City[] = [];
  const safe = (x: City) => !x.neighbors.some((n) => cityById(s, n).forceId === me);
  let room = Math.max(COALITION.hostMin, target.troops * COALITION.hostRatio)
    - target.neighbors.map((n) => cityById(s, n)).filter((x) => c.members.includes(x.forceId ?? '')).reduce((a, x) => a + x.troops, 0);
  const send = (from: City, to: City, share: number) => {
    const troops = Math.max(0, Math.floor(Math.min(from.troops * share, room) / 100) * 100);
    if (!troops) return;
    room -= troops;
    const food = Math.min(from.food, Math.floor(troops / 4));
    to.training = Math.round((to.training * to.troops + from.training * troops) / Math.max(1, to.troops + troops));
    from.troops -= troops; from.food -= food;
    to.troops += troops; to.food += food;
  };
  const free = (x: City) => s.officers.filter((o) => o.cityId === x.id && o.forceId === x.forceId && !o.captiveOf && !o.travel);
  for (const m of c.members) {
    const camp = target.neighbors.map((n) => cityById(s, n)).filter((x) => x.forceId === m).sort((a, b) => b.troops - a.troops)[0];
    if (!camp) continue;
    camps.push(camp);
    for (const from of s.cities.filter((x) => x.forceId === m && x.id !== camp.id && safe(x))) {
      send(from, camp, COALITION.muster);
      // 통솔이 높은 장수부터 앞으로. 도시마다 한 명은 남긴다
      const pool = free(from).filter((o) => !isRuler(s, o.id)).sort((a, b) => b.stats.leadership - a.stats.leadership);
      while (pool.length && free(from).length > 1 && free(camp).length <= COALITION.strikeOfficers) pool.shift()!.cityId = camp.id;
    }
  }
  const main = [...camps].sort((a, b) => b.troops - a.troops)[0];
  if (main) for (const m of c.members.filter((x) => !camps.some((k) => k.forceId === x))) {
    for (const from of s.cities.filter((x) => x.forceId === m && safe(x))) send(from, main, COALITION.aid);
  }
  return camps.map((x) => x.id);
}

/** 결성: 동맹·혼인을 맺은 세력은 들어가지 않고, 휴전은 깨진다 */
function form(s: GameState, old: Coalition): EventNotice {
  const me = playerForce(s).id;
  const members = rivals(s).filter((f) => pactBetween(s, me, f.id)?.kind !== 'alliance').map((f) => f.id);
  if (members.length < COALITION.minMembers) {
    s.coalition = { ...old, stage: 'rest', at: s.monthsPlayed + COALITION.restMonths };
    return { eventId: 'coalition-fail', title: '모이지 못한 제후들', text: '연합을 꾀하던 제후들은 뜻을 함께할 세력을 찾지 못하고 흩어졌다. 미리 맺어 둔 동맹이 힘을 냈다.' };
  }
  const broke = members.filter((m) => pactBetween(s, me, m));
  s.pacts = (s.pacts ?? []).filter((p) => !((p.a === me && broke.includes(p.b)) || (p.b === me && broke.includes(p.a))));
  s.offers = (s.offers ?? []).filter((o) => !members.includes(o.from));
  const c: Coalition = {
    stage: 'active', at: s.monthsPlayed, count: old.count + 1, leader: strongest(s, members), members,
    unity: Math.min(COALITION.unityMax, COALITION.unity + COALITION.unityPerCount * old.count), next: s.monthsPlayed + 1, asked: [],
  };
  s.coalition = c;
  bindMembers(s, c);
  return {
    eventId: 'coalition-form', title: `${coalitionName(s)} 결성`, scene: { bg: 'camp', who: lords(s, c) },
    text: `${j(forceOf(s, c.leader!)!.name, '을를')} 맹주로 ${j(names(s, members), '이가')} 손을 잡았다.${broke.length ? ` ${names(s, broke)}과의 휴전은 깨졌다.` : ''} 서로 싸움을 멈추고 몇 달마다 한 도시로 함께 쳐들어온다. 쳐들어온 적을 물리치거나, 도시를 빼앗거나, 사신을 보내 한 세력씩 떼어 내면 결속이 무너진다.`,
  };
}

/** 지난달 전투로 결속이 오르내린다 */
function countWars(s: GameState, c: Coalition): string[] {
  const me = playerForce(s).id;
  const before = c.unity;
  for (const w of s.wars ?? []) {
    if (w.turn !== s.monthsPlayed - 1 || w.turn < c.at) continue;
    const won = w.captured || !!w.fieldWon;
    if (w.defenderForceId === me && c.members.includes(w.attackerForceId)) change(c, won ? COALITION.tookCity : COALITION.repelled);
    if (w.attackerForceId === me && w.defenderForceId && c.members.includes(w.defenderForceId) && won) change(c, w.defenderForceId === c.leader ? COALITION.lostLeaderCity : COALITION.lostCity);
  }
  return c.unity === before ? [] : [`지난달의 싸움으로 연합의 결속이 ${before} → ${j(String(c.unity), '이가')} 되었다`];
}

function activeMonth(s: GameState, c: Coalition): { notices: EventNotice[]; news: string[] } {
  const me = playerForce(s).id;
  c.asked = [];
  if (c.strike && c.strike.month < s.monthsPlayed) c.strike = undefined;
  const news = countWars(s, c);
  news.push(...removeMembers(s, c, c.members.filter((m) => !forceAlive(s, m) || pactBetween(s, me, m))));
  if (s.monthsPlayed > c.at) change(c, COALITION.monthly);
  const end = checkEnd(s, c);
  if (end) return { notices: [end], news };
  bindMembers(s, c);

  // 의병: 플레이어와 맞닿은 연합 도시에 병사와 병량이 모인다
  for (const x of s.cities) if (inCoalition(s, x.forceId) && x.neighbors.some((n) => cityById(s, n).forceId === me)) { x.troops += COALITION.volunteers; x.food += COALITION.volunteers; }

  if (s.monthsPlayed < c.next || s.cliffs?.phase === 'prep') return { notices: [], news };
  const target = pickTarget(s, c);
  if (!target) return { notices: [], news };
  const camps = muster(s, c, target).map((id) => cityById(s, id));
  c.strike = { month: s.monthsPlayed, cityId: target.id };
  c.next = s.monthsPlayed + (renown(s) >= RENOWN.length - 1 ? COALITION.gapFeared : COALITION.gap);
  return {
    news,
    notices: [{
      eventId: 'coalition-strike', title: '연합군 총공격', scene: { bg: 'camp', who: lords(s, c) },
      text: `연합군이 ${j(target.name, '을를')} 노리고 모여든다. ${camps.map((x) => `${x.name}(${forceOf(s, x.forceId)!.name}) ${x.troops.toLocaleString()}명`).join(', ')}. 이번 달이 끝날 때 지키는 힘이 모자라면 쳐들어올 것이다. 병력을 보내 지키거나, 모인 곳을 먼저 치거나, 사신을 보내 떼어 놓을 수 있다.`,
    }],
  };
}

const giftCost = (s: GameState) => COALITION.giftPerCity * cityCount(s, playerForce(s).id);
const treasury = (s: GameState) => s.cities.filter((c) => c.forceId === playerForce(s).id).reduce((a, c) => a + c.gold, 0);

/** 달이 바뀔 때마다. s를 직접 바꾸고 알림과 소식을 돌려준다 */
export function coalitionMonth(s: GameState): { notices: EventNotice[]; news: string[] } {
  const none = { notices: [], news: [] };
  if (s.solo) return none;
  const c = s.coalition;
  if (c?.stage === 'active') return activeMonth(s, c);
  if (s.greatWar || s.cliffs?.phase === 'prep') return none; // 큰 이야기가 벌어지는 동안은 미룬다
  if (c?.stage === 'omen') {
    if (s.monthsPlayed < c.at) return none;
    if (feared(s)) return { notices: [form(s, c)], news: [] };
    s.coalition = { ...c, stage: 'rest', at: s.monthsPlayed + COALITION.omenMonths };
    return { notices: [], news: ['우리 세력이 주춤하자 연합을 꾀하던 제후들의 움직임이 잦아들었다'] };
  }
  if (s.monthsPlayed < Math.max(COALITION.minMonths, c?.at ?? 0) || !feared(s) || rivals(s).length < COALITION.minMembers) return none;
  s.coalition = { stage: 'omen', at: s.monthsPlayed + COALITION.omenMonths, count: c?.count ?? 0, members: [], unity: 0, next: 0, asked: [] };
  const cost = giftCost(s);
  return {
    news: [],
    notices: [{
      eventId: 'coalition:omen', title: '두려워하는 제후들',
      text: `우리 세력이 천하의 으뜸이 되자 제후들 사이에 밀사가 오간다. 이대로면 ${COALITION.omenMonths}달 뒤 우리에게 맞서는 연합이 생길 것이다. 동맹이나 혼인을 맺은 세력은 들어가지 않지만, 휴전은 깨진다. 예물을 돌리면 ${COALITION.giftMonths}달쯤 미룰 수 있다.`,
      options: ['맞설 준비를 한다', ...(treasury(s) >= cost ? [`예물을 돌린다 (금 ${cost.toLocaleString()})`] : [])],
    }],
  };
}

/** 조짐 알림에서 고른 결과 */
export function chooseCoalition(s: GameState, option: number): ChoiceResult | null {
  const c = s.coalition;
  if (c?.stage !== 'omen') return null;
  const cost = giftCost(s), all = treasury(s);
  if (option === 1 && !c.gifted && all >= cost) {
    // 도시마다 가진 금에 맞춰 나누어 낸다
    let left = cost;
    for (const x of s.cities.filter((y) => y.forceId === playerForce(s).id).sort((a, b) => b.gold - a.gold)) {
      const pay = Math.min(left, x.gold, Math.ceil((cost * x.gold) / all));
      x.gold -= pay; left -= pay;
    }
    c.gifted = true;
    c.at = s.monthsPlayed + COALITION.giftMonths;
    return { title: '예물', text: `제후들에게 금 ${cost.toLocaleString()}어치 예물을 돌렸다. 밀사의 발길이 뜸해졌지만 두려움이 사라진 것은 아니다. ${COALITION.giftMonths}달쯤 시간을 벌었다.` };
  }
  return { title: '맞설 준비', text: '올 테면 오라. 접경 도시의 병력과 성벽을 살피고, 떼어 놓을 만한 세력에는 미리 동맹을 청해 두자.' };
}
