import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { adviceFor } from './advice';
import { activeCoalition, COALITION, coalitionMonth, inCoalition, knownCoalition, launchStrike, strikeTarget } from './coalition';
import { addPact, answerOffer, atWar, pactTargets } from './diplomacy';
import { RENOWN, renown, renownAt, renownMonth, vsPlayerNeed, warlike } from './renown';
import { cityById, createGame, playerForce, type GameState } from './state';
import { runAiForces } from './ai';

/** 플레이어(조조)가 가까운 도시부터 n곳을 가진 189년 */
function grown(n: number, troops = 30000): GameState {
  const s = createGame(SCENARIOS[0], 5, 'normal', 'caocao');
  s.monthsPlayed = 24;
  const own = s.cities.filter((c) => c.forceId === 'caocao').map((c) => c.id);
  for (let i = 0; own.length < n; i++) for (const id of cityById(s, own[i]).neighbors) if (own.length < n && !own.includes(id)) own.push(id);
  for (const id of own) Object.assign(cityById(s, id), { forceId: 'caocao', troops });
  for (const o of s.officers) if (own.includes(o.cityId) && o.forceId !== 'caocao') o.forceId = null;
  return s;
}
/** 결성까지 보낸다 */
function formed(n = 13): GameState {
  const s = grown(n);
  coalitionMonth(s);
  s.monthsPlayed += COALITION.omenMonths;
  coalitionMonth(s);
  return s;
}
/** 드러난 연합 */
function shown(): GameState {
  const s = formed();
  delete s.coalition!.hidden;
  return s;
}

describe('위세', () => {
  it('도시가 늘면 단계가 오르고, 잃으면 바로 내려간다', () => {
    expect([1, 6, 9, 12, 18].map((n) => renown(grown(n)))).toEqual([0, 1, 2, 3, 4]);
    const s = grown(12);
    renownMonth(s);
    const need = vsPlayerNeed(s);
    for (const c of s.cities.filter((x) => x.forceId === 'caocao').slice(4)) c.forceId = null;
    expect(renown(s)).toBe(0);
    expect(vsPlayerNeed(s)).toBeGreaterThan(need);
    const news: string[] = [];
    renownMonth(s, news);
    expect(news[0]).toContain('누그러졌다');
  });
  it('병력이 가장 센 적보다 적으면 한 단계 낮다', () => {
    expect(renown(grown(12, 100))).toBe(2);
  });
  it('큰 세력으로 시작하면 시작보다 늘려야 오른다', () => {
    const s = createGame(SCENARIOS[2], 1, 'normal', 'caocao');
    expect(renown(s)).toBe(0);
    expect(renownAt(s, 1)).toBe(19);
  });
  it('맞닿은 적 도시만 군비가 늘고 맞닿은 세력만 거세진다', () => {
    const s = grown(9), before = structuredClone(s);
    renownMonth(s);
    for (const c of s.cities) {
      const near = !!c.forceId && c.forceId !== 'caocao' && c.neighbors.some((x) => cityById(s, x).forceId === 'caocao');
      expect(c.troops - cityById(before, c.id).troops).toBe(near ? RENOWN[2].troops : 0);
    }
    expect(warlike(s, 'liuyan').aggression).toBeLessThanOrEqual(warlike(s, 'yuanshao').aggression);
  });
});

describe('반대 연합', () => {
  it('석 달 뒤 알리지 않고 결성되어 서로 싸우지 않는다', () => {
    const s = grown(13);
    expect(coalitionMonth(s)).toEqual({ notices: [], news: [] });
    s.monthsPlayed += COALITION.omenMonths;
    expect(coalitionMonth(s)).toEqual({ notices: [], news: [] });
    const [a, b] = activeCoalition(s)!.members;
    expect(knownCoalition(s)).toBeNull();
    expect(atWar(s, a, b)).toBe(false);
    expect(atWar(s, a, 'caocao')).toBe(true);
  });
  it('작은 세력에게는 생기지 않는다', () => {
    expect(coalitionMonth(grown(8)).notices).toHaveLength(0);
  });
  it('약속이 있는 세력은 들어가지 않고, 휴전이 끝나면 슬며시 들어온다', () => {
    const s = grown(13);
    const [a, b] = s.forces.filter((f) => !f.isPlayer && s.cities.some((c) => c.forceId === f.id)).map((f) => f.id);
    addPact(s, 'caocao', a, 'alliance');
    addPact(s, 'caocao', b, 'truce');
    coalitionMonth(s);
    s.monthsPlayed += COALITION.omenMonths;
    coalitionMonth(s);
    expect([inCoalition(s, a), inCoalition(s, b)]).toEqual([false, false]);
    s.pacts = s.pacts!.filter((p) => p.kind !== 'truce');
    s.monthsPlayed += 1;
    expect(coalitionMonth(s)).toEqual({ notices: [], news: [] });
    expect([inCoalition(s, a), inCoalition(s, b)]).toEqual([false, true]);
  });
  it('숨어 있는 동안 기록·조언·외교에 흔적이 없다', () => {
    const s = formed();
    const m = activeCoalition(s)!.leader!;
    s.monthsPlayed += 1;
    coalitionMonth(s);
    expect(pactTargets(s, 'caocao', 'truce').some((f) => f.id === m)).toBe(true);
    const after = answerOffer({ ...s, offers: [{ from: m, kind: 'truce' }] }, m, true);
    expect(inCoalition(after, m)).toBe(false);
    for (const x of [s, after, runAiForces(s)]) expect(JSON.stringify([x.log, x.eventQueue, adviceFor(x)]).replaceAll('반동탁연합', '')).not.toMatch(/연합|총공격/);
  });
  it('턴을 마친 뒤에야 군사를 모아 쳐들어오고, 그때 연합이 드러난다', () => {
    const s = formed();
    s.monthsPlayed += 1;
    coalitionMonth(s);
    expect(activeCoalition(s)!.strike).toBeUndefined();
    for (const c of s.cities) if (c.forceId === 'caocao') c.troops = 3000;
    const after = runAiForces(s);
    const target = activeCoalition(after)!.strike!.cityId;
    expect(strikeTarget(after, activeCoalition(after)!.leader!)).toBe(target);
    expect(after.pendingAttacks.some((p) => p.toCityId === target)).toBe(true);
    after.monthsPlayed += 1;
    const { notices } = coalitionMonth(after);
    expect(notices[0].title).toBe('드러난 반조조 연합');
    expect(knownCoalition(after)).not.toBeNull();
  });
  it('군사를 모아도 온 세상의 병사 수는 그대로다', () => {
    const s = formed();
    s.monthsPlayed += 1;
    const sum = () => s.cities.reduce((a, c) => a + c.troops, 0), before = sum();
    launchStrike(s);
    expect(activeCoalition(s)!.strike).toBeDefined();
    expect(sum()).toBe(before);
    expect(s.cities.every((c) => c.troops >= 0 && c.food >= 0)).toBe(true);
  });
  it('물리치고 도시를 빼앗으면 결속이 떨어져 흩어진다', () => {
    const s = shown();
    const c = activeCoalition(s)!;
    const war = { turn: s.monthsPlayed, year: 1, month: 1, attackerForceId: c.leader!, defenderForceId: 'caocao', fromCityId: '', cityId: '', attackerGeneral: '', defenderGeneral: null, attackerTroops: 0, defenderTroops: 0, attackerLoss: 0, defenderLoss: 0, captured: false };
    s.wars = [war];
    s.monthsPlayed += 1;
    coalitionMonth(s);
    expect(activeCoalition(s)!.unity).toBe(COALITION.unity + COALITION.repelled + COALITION.monthly);
    s.wars = Array.from({ length: 4 }, () => ({ ...war, turn: s.monthsPlayed, attackerForceId: 'caocao', defenderForceId: c.leader!, captured: true }));
    s.monthsPlayed += 1;
    expect(coalitionMonth(s).notices[0].title).toContain('해산');
    expect((s.pacts ?? []).some((p) => p.coalition)).toBe(false);
  });
  it('휴전을 맺은 세력은 바로 빠지고, 맹주는 사신을 받지 않는다', () => {
    let s = shown();
    const c = activeCoalition(s)!;
    expect(pactTargets(s, 'caocao', 'truce').some((f) => f.id === c.leader)).toBe(false);
    const m = c.members.find((x) => x !== c.leader)!;
    s = answerOffer({ ...s, offers: [{ from: m, kind: 'truce' }] }, m, true);
    expect(inCoalition(s, m)).toBe(false);
    expect(activeCoalition(s)!.unity).toBe(COALITION.unity + COALITION.left);
  });
  it('내가 크게 약해지면 연합도 물러간다', () => {
    const s = shown();
    for (const c of s.cities.filter((x) => x.forceId === playerForce(s).id).slice(6)) c.forceId = null;
    s.monthsPlayed += 1;
    expect(coalitionMonth(s).notices[0].text).toContain('군사를 거두었다');
    expect(activeCoalition(s)).toBeNull();
  });
  it('드러나지 않은 채 흩어지면 아무것도 알리지 않는다', () => {
    const s = formed();
    for (const c of s.cities.filter((x) => x.forceId === 'caocao').slice(6)) c.forceId = null;
    s.monthsPlayed += 1;
    expect(coalitionMonth(s)).toEqual({ notices: [], news: [] });
    expect(activeCoalition(s)).toBeNull();
  });
});
