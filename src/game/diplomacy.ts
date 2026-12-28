import type { City, Officer } from '../data/types';
import { j } from './josa';
import { BOND_RULES, hasPartnerIn } from './bonds';
import { activeCoalition, COALITION, inCoalition, knownCoalition, leaveByPact, markAsked, refusesEnvoy } from './coalition';
import { warRival } from './greatWar';
import { hasSkill } from './growth';
import { nextRandom, randInt } from './random';
import { cityById, forceOf, isRuler, playerForce, type GameState } from './state';

/** 세력 사이의 약속. 동맹은 길고 맺기 어렵고, 휴전은 짧고 맺기 쉽다. 둘 다 서로 공격하지 않는다. */
export type PactKind = 'alliance' | 'truce';

export interface Pact {
  a: string;
  b: string;
  kind: PactKind;
  marriage?: boolean; // 혼인으로 맺은 동맹
  coalition?: boolean; // 플레이어에 맞선 연합끼리의 약속 (src/game/coalition.ts)
  until: number; // 이 monthsPlayed가 되면 끝난다
}

/** 청할 수 있는 약속. 혼인은 이미 약속이 있는 사이를 긴 동맹으로 바꾼다 */
export type DealKind = PactKind | 'marriage';

/** AI가 플레이어에게 보낸 제안 (다음 턴 종료까지 답할 수 있다) */
export interface Offer {
  from: string;
  kind: DealKind;
}

export const DIPLO = {
  alliance: { name: '동맹', months: 24, cost: 500, base: 0.15 },
  truce: { name: '휴전', months: 12, cost: 300, base: 0.3 },
  marriage: { name: '혼인', months: 60, cost: 1000, base: 0.2 },
  marriageAllied: 0.2, // 휴전보다 동맹 중일 때 혼담이 잘 이루어진다
  marriageBreakLoss: 12, // 혼인 동맹을 깨면 아군 장수 충성 하락
  aiMarriageOffer: 0.04, // 동맹 중인 AI가 플레이어에게 혼담을 꺼낼 확률 (한 달)
  aiMarriageChance: 0.003, // 동맹 중인 AI끼리 혼인할 확률 (한 달)
  sowCost: 100, // 이간
  rumorCost: 100, // 유언비어
  breakLoyaltyLoss: 5, // 약속을 깨면 아군 장수 충성 하락
  aiPactChance: 0.03, // AI 세력이 이웃 AI 세력과 휴전할 확률 (한 달)
  aiAllianceChance: 0.01,
  aiOfferChance: 0.05, // AI가 플레이어에게 제안할 확률 (이웃 세력마다, 한 달)
  aiSowChance: 0.08, // AI가 플레이어 장수를 이간할 확률 (이웃 세력마다, 한 달)
};

export const pactBetween = (s: GameState, a: string | null, b: string | null): Pact | null =>
  (a && b && (s.pacts ?? []).find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))) || null;

export const pactName = (p: Pact) => (p.marriage ? '혼인 동맹' : p.coalition ? '연합' : DIPLO[p.kind].name);

/** 서로 공격할 수 있는 사이인가 (약속이 없으면 된다) */
export const atWar = (s: GameState, a: string | null, b: string | null) => !pactBetween(s, a, b);

export const forceAlive = (s: GameState, id: string) => s.cities.some((c) => c.forceId === id);

export const cityCount = (s: GameState, id: string) => s.cities.filter((c) => c.forceId === id).length;

/** 세력 병력 합계 */
export const strengthOf = (s: GameState, forceId: string) =>
  s.cities.filter((c) => c.forceId === forceId).reduce((a, c) => a + c.troops, 0);

/** 두 세력의 도시가 길로 맞닿아 있는가 */
export const borders = (s: GameState, a: string, b: string) =>
  s.cities.some((c) => c.forceId === a && c.neighbors.some((n) => cityById(s, n).forceId === b));

/** 두 세력 모두와 맞닿은, 둘보다 강한 제3세력이 있는가 (공동의 적) */
function commonThreat(s: GameState, a: string, b: string): boolean {
  const sa = strengthOf(s, a), sb = strengthOf(s, b);
  return s.forces.some((f) => f.id !== a && f.id !== b && forceAlive(s, f.id)
    && borders(s, f.id, a) && borders(s, f.id, b) && strengthOf(s, f.id) > Math.max(sa, sb));
}

/** 외교 성공 확률: 사신의 정치·매력, 힘의 차이, 공동의 적 */
export function pactChance(s: GameState, envoy: Officer, targetForceId: string, kind: DealKind): number {
  const me = envoy.forceId!;
  const ratio = strengthOf(s, me) / Math.max(1, strengthOf(s, targetForceId));
  let p = DIPLO[kind].base + (envoy.stats.politics + envoy.stats.charisma - 120) / 300;
  p += Math.max(-0.2, Math.min(0.2, (ratio - 1) * 0.15)); // 우리가 강하면 상대가 응하기 쉽다
  if (commonThreat(s, me, targetForceId)) p += 0.15;
  if (kind === 'marriage' && pactBetween(s, me, targetForceId)?.kind === 'alliance') p += DIPLO.marriageAllied;
  if (hasSkill(envoy, 'eloquence')) p += 0.1;
  const league = knownCoalition(s);
  if (league?.members.includes(targetForceId)) p -= league.unity / COALITION.envoyPenalty; // 결속이 단단할수록 떼어 내기 어렵다
  return Math.max(0.05, Math.min(0.85, p));
}

/** 이간 성공 확률: 지력 차이와 상대의 충성. 인연 있는 장수가 같은 편에 있으면 잘 흔들리지 않는다 */
export const sowChance = (s: GameState, o: Officer, t: Officer) =>
  Math.max(0.05, Math.min(0.85, 0.3 + (o.stats.intelligence - t.stats.intelligence) / 100 + (70 - t.loyalty) / 200
    + (hasPartnerIn(s, t.id, t.forceId) ? BOND_RULES.sow : 0)));

/** 유언비어 성공 확률: 지력과 그 도시 장수 중 가장 높은 지력의 차이 */
export function rumorChance(s: GameState, o: Officer, city: City): number {
  const best = Math.max(30, ...s.officers.filter((x) => x.cityId === city.id && x.forceId === city.forceId && !x.captiveOf && !x.travel).map((x) => x.stats.intelligence));
  return Math.max(0.05, Math.min(0.85, 0.4 + (o.stats.intelligence - best) / 100));
}

/** 이간 대상: 이웃한 적 도시의 군주가 아닌 장수 */
export function sowTargets(s: GameState, o: Officer): Officer[] {
  const c = cityById(s, o.cityId);
  const cities = c.neighbors.map((n) => cityById(s, n)).filter((x) => x.forceId && x.forceId !== o.forceId);
  return s.officers.filter((t) => cities.some((x) => x.id === t.cityId) && t.forceId === cityById(s, t.cityId).forceId
    && !t.captiveOf && !t.hidden && !isRuler(s, t.id));
}

/** 유언비어 대상: 이웃한 적 도시 */
export const rumorTargets = (s: GameState, o: Officer): City[] =>
  cityById(s, o.cityId).neighbors.map((n) => cityById(s, n)).filter((x) => x.forceId && x.forceId !== o.forceId);

/** 외교 대상: 살아 있는 다른 세력 중 아직 같은 약속이 없는 곳 */
export const pactTargets = (s: GameState, forceId: string, kind: DealKind) =>
  s.forces.filter((f) => {
    if (f.id === forceId || !forceAlive(s, f.id) || warRival(s, forceId) === f.id) return false; // 관도대전의 맞수와는 맺을 수 없다
    if (refusesEnvoy(s, f.id)) return false; // 연합의 맹주이거나 이번 달에 이미 사신을 만났다
    const p = pactBetween(s, forceId, f.id);
    return kind === 'marriage' ? !!p && !p.marriage : p?.kind !== kind && p?.kind !== 'alliance';
  });

export function addPact(s: GameState, a: string, b: string, kind: DealKind) {
  if (kind !== 'marriage' && pactBetween(s, a, b)?.marriage) return; // 혼인 동맹을 짧은 약속으로 덮지 않는다
  s.pacts = (s.pacts ?? []).filter((p) => !((p.a === a && p.b === b) || (p.a === b && p.b === a)));
  s.pacts.push({ a, b, kind: kind === 'marriage' ? 'alliance' : kind, until: s.monthsPlayed + DIPLO[kind].months, ...(kind === 'marriage' ? { marriage: true } : {}) });
}

/** 사신을 보내 동맹·휴전을 청한다. s는 이미 복사된 상태 (commands.ts가 부른다) */
export function sendEnvoy(s: GameState, o: Officer, kind: DealKind, targetForceId: string): { ok: boolean; message: string } {
  const c = cityById(s, o.cityId);
  const target = forceOf(s, targetForceId);
  if (!target || !pactTargets(s, o.forceId!, kind).some((f) => f.id === targetForceId)) return { ok: false, message: '그 세력과는 맺을 수 없다' };
  c.gold -= DIPLO[kind].cost;
  const name = DIPLO[kind].name;
  const chance = pactChance(s, o, targetForceId, kind);
  markAsked(s, targetForceId);
  if (nextRandom(s) < chance) {
    addPact(s, o.forceId!, targetForceId, kind);
    const left = leaveByPact(s, targetForceId);
    return { ok: true, message: `${j(o.name, '이가')} ${target.name}과 ${j(name, '을를')} 맺었다! (${DIPLO[kind].months}개월)${left}` };
  }
  return { ok: true, message: `${j(target.name, '이가')} ${o.name}의 ${name} 제안을 거절했다` };
}

export function sow(s: GameState, o: Officer, targetId: string): { ok: boolean; message: string } {
  const t = s.officers.find((x) => x.id === targetId);
  if (!t || !sowTargets(s, o).some((x) => x.id === targetId)) return { ok: false, message: '이웃한 적 도시의 장수를 골라야 한다' };
  cityById(s, o.cityId).gold -= DIPLO.sowCost;
  if (nextRandom(s) < sowChance(s, o, t)) {
    const before = t.loyalty;
    t.loyalty = Math.max(0, t.loyalty - (8 + randInt(s, 0, 8) + Math.floor(o.stats.intelligence / 20)));
    return { ok: true, message: `${o.name}의 이간: ${t.name}의 충성 ${before} → ${t.loyalty}` };
  }
  return { ok: true, message: `${o.name}의 이간은 ${t.name}에게 통하지 않았다` };
}

export function rumor(s: GameState, o: Officer, cityId: string): { ok: boolean; message: string } {
  const city = s.cities.find((x) => x.id === cityId);
  if (!city || !rumorTargets(s, o).some((x) => x.id === cityId)) return { ok: false, message: '이웃한 적 도시를 골라야 한다' };
  cityById(s, o.cityId).gold -= DIPLO.rumorCost;
  if (nextRandom(s) < rumorChance(s, o, city)) {
    const drop = 10 + randInt(s, 0, 10);
    city.training = Math.max(0, city.training - drop);
    const lostGold = Math.floor(city.gold * 0.15);
    city.gold -= lostGold;
    city.population = Math.floor(city.population * 0.98);
    return { ok: true, message: `${o.name}의 유언비어로 ${j(city.name, '이가')} 술렁인다 (훈련 -${drop}, 금 -${lostGold})` };
  }
  return { ok: true, message: `${o.name}의 유언비어는 ${city.name}에서 먹히지 않았다` };
}

/** 플레이어가 약속을 깬다. 아군 장수들의 신뢰가 떨어진다. */
export function breakPact(state: GameState, forceId: string): GameState {
  const s = structuredClone(state);
  const me = playerForce(s);
  const p = pactBetween(s, me.id, forceId);
  if (!p) return state;
  s.pacts = s.pacts!.filter((x) => x !== p && !(x.a === p.a && x.b === p.b));
  const loss = p.marriage ? DIPLO.marriageBreakLoss : DIPLO.breakLoyaltyLoss;
  for (const o of s.officers) if (o.forceId === me.id && !isRuler(s, o.id)) o.loyalty = Math.max(0, o.loyalty - loss);
  s.log = [`${forceOf(s, forceId)!.name}과의 ${j(pactName(p), '을를')} 깼다. 장수들이 술렁인다 (충성 -${loss})`, ...s.log].slice(0, 80);
  return s;
}

/** 플레이어가 AI의 제안에 답한다 */
export function answerOffer(state: GameState, from: string, accept: boolean): GameState {
  const s = structuredClone(state);
  const offer = (s.offers ?? []).find((o) => o.from === from);
  if (!offer) return state;
  s.offers = s.offers!.filter((o) => o !== offer && o.from !== from);
  const f = forceOf(s, from)!;
  const name = DIPLO[offer.kind].name;
  if (accept && forceAlive(s, from)) {
    addPact(s, playerForce(s).id, from, offer.kind);
    s.log = [`${f.name}과 ${j(name, '을를')} 맺었다 (${DIPLO[offer.kind].months}개월)`, ...s.log].slice(0, 80);
    leaveByPact(s, from);
  } else {
    s.log = [`${f.name}의 ${name} 제안을 거절했다`, ...s.log].slice(0, 80);
  }
  return s;
}

/** 월말: 기한이 지난 약속을 지우고, 멸망한 세력의 약속도 지운다. 플레이어 관련 소식을 돌려준다. */
export function expirePacts(s: GameState): string[] {
  const me = playerForce(s).id;
  const news: string[] = [];
  const keep: Pact[] = [];
  for (const p of s.pacts ?? []) {
    const dead = !forceAlive(s, p.a) || !forceAlive(s, p.b);
    if (!dead && p.until > s.monthsPlayed) { keep.push(p); continue; }
    if (!dead && (p.a === me || p.b === me)) {
      const other = forceOf(s, p.a === me ? p.b : p.a)!;
      news.push(`${other.name}과의 ${pactName(p)} 기한이 끝났다`);
    }
  }
  s.pacts = keep;
  return news;
}

/** AI 세력의 외교: AI끼리 휴전·동맹, 플레이어에게 제안, 플레이어 장수 이간. s를 직접 바꾸고 뉴스를 돌려준다. */
export function aiDiplomacy(s: GameState, forceId: string): string[] {
  const news: string[] = [];
  const f = forceOf(s, forceId)!;
  const me = playerForce(s);
  const neighbors = s.forces.filter((x) => x.id !== f.id && forceAlive(s, x.id) && borders(s, f.id, x.id));
  for (const other of neighbors) {
    if (warRival(s, f.id) === other.id) continue; // 관도대전 중인 맞수와는 이야기하지 않는다
    const allied = pactBetween(s, f.id, other.id);
    if (allied?.kind === 'alliance' && !allied.marriage) {
      // 동맹이 이어지면 혼담이 오간다
      if (other.isPlayer) {
        if (!(s.offers ?? []).some((o) => o.from === f.id) && nextRandom(s) < DIPLO.aiMarriageOffer) s.offers = [...(s.offers ?? []), { from: f.id, kind: 'marriage' }];
      } else if (nextRandom(s) < DIPLO.aiMarriageChance) {
        addPact(s, f.id, other.id, 'marriage');
        news.push(`${f.name}과 ${j(other.name, '이가')} 혼인으로 동맹을 굳혔다`);
      }
    }
    if (other.isPlayer && inCoalition(s, f.id)) {
      // 연합 세력은 결속이 흔들릴 때만 몰래 휴전을 청한다
      if (knownCoalition(s) && activeCoalition(s)!.unity < COALITION.waver && nextRandom(s) < COALITION.waverOffer) s.offers = [...(s.offers ?? []), { from: f.id, kind: 'truce' }];
    } else if (other.isPlayer) {
      // 플레이어에게 제안: 플레이어가 만만치 않거나 공동의 적이 있을 때
      if (!pactBetween(s, f.id, me.id) && !(s.offers ?? []).some((o) => o.from === f.id) && nextRandom(s) < DIPLO.aiOfferChance) {
        const respect = strengthOf(s, me.id) >= strengthOf(s, f.id) * 0.7;
        const threat = commonThreat(s, f.id, me.id);
        if (threat || respect) s.offers = [...(s.offers ?? []), { from: f.id, kind: threat && nextRandom(s) < 0.5 ? 'alliance' : 'truce' }];
      }
    }
    if (other.isPlayer) {
      // 이간: 접경의 플레이어 장수 중 충성이 아주 높지 않은 장수
      if (atWar(s, f.id, me.id) && nextRandom(s) < DIPLO.aiSowChance) {
        const agents = s.officers.filter((o) => o.forceId === f.id && !o.captiveOf).sort((a, b) => b.stats.intelligence - a.stats.intelligence);
        const agent = agents[0];
        const targets = agent ? s.officers.filter((t) => t.forceId === me.id && !t.captiveOf && !isRuler(s, t.id) && t.loyalty < 85
          && cityById(s, t.cityId).neighbors.some((n) => cityById(s, n).forceId === f.id)) : [];
        if (agent && targets.length) {
          const t = targets[randInt(s, 0, targets.length - 1)];
          if (nextRandom(s) < sowChance(s, agent, t)) {
            const before = t.loyalty;
            t.loyalty = Math.max(0, t.loyalty - (6 + randInt(s, 0, 6)));
            news.push(`${f.name}의 이간질로 ${t.name}의 충성이 흔들린다 (${before} → ${t.loyalty})`);
          }
        }
      }
      continue;
    }
    if (pactBetween(s, f.id, other.id)) continue;
    const roll = nextRandom(s);
    if (roll < DIPLO.aiAllianceChance && commonThreat(s, f.id, other.id)) {
      addPact(s, f.id, other.id, 'alliance');
      news.push(`${f.name}과 ${j(other.name, '이가')} 동맹을 맺었다`);
    } else if (roll < DIPLO.aiPactChance) {
      addPact(s, f.id, other.id, 'truce');
    }
  }
  return news;
}

