import { describe, expect, it } from 'vitest';
import { bondMates, estimateDamage } from '../battle/battle';
import { SCENARIOS } from '../data/scenarios';
import { hasPartnerIn, pairKey } from './bonds';
import { canCommand, runCommand } from './commands';
import { addPact, breakPact, pactBetween, pactTargets, sowChance } from './diplomacy';
import { resolveNotice, runEvents } from './events';
import { persuadeChance } from './prisoners';
import { cityById, createGame, officerById, type GameState } from './state';
import { isRecluse } from './story';
import { resolveBattle, startExpedition } from './war';

const [s189, s207, s208] = SCENARIOS;
const top = (s: GameState) => s.eventQueue![0];
/** 그 사건이 맨 앞에 올 때까지 다른 알림을 넘긴다 */
const upTo = (s: GameState, id: string) => { while (s.eventQueue?.length && top(s).eventId !== id) s = resolveNotice(s, top(s).options ? 1 : undefined); return s; };
const clear = (s: GameState): GameState => ({ ...s, eventQueue: [] });
const nextMonth = (s: GameState) => runEvents({ ...clear(s), monthsPlayed: s.monthsPlayed + 1, month: (s.month % 12) + 1, year: s.month === 12 ? s.year + 1 : s.year });

/** 197년, 제갈량이 양양에 숨어 있고 유비가 이웃한 완을 가진 판 */
function sangoGame(player = 'liubei'): GameState {
  const s = createGame(s189, 5, 'normal', player);
  s.year = 197; s.month = 3; s.monthsPlayed = 98;
  s.officers.push({ ...s.reserve!.find((o) => o.id === 'zhugeliang')!, hidden: true });
  s.reserve = s.reserve!.filter((o) => o.id !== 'zhugeliang');
  s.firedEvents = ['coalition', 'move-capital', 'sunjian-death', 'lianhuan', 'taoqian-death', 'liuyan-death'];
  for (const o of s.officers) if (o.cityId === 'wan' && o.forceId === 'yuanshu') o.cityId = 'shouchun';
  cityById(s, 'wan').forceId = 'liubei';
  return s;
}
const zhuge = (s: GameState) => officerById(s, 'zhugeliang');

describe('삼고초려', () => {
  it('세 번 찾아가 기다리면 제갈량이 충성 100으로 들어온다', () => {
    let s = upTo(runEvents(sangoGame()), 'sango-rumor');
    expect(top(s).options).toHaveLength(2);
    s = resolveNotice(s, 0);
    expect(top(s).title).toBe('첫 번째 방문');
    expect(s.acted).toContain('liubei');
    s = resolveNotice(s, 0);
    s = nextMonth(s);
    expect(top(s).title).toBe('두 번째 방문');
    s = nextMonth(resolveNotice(s, 0));
    expect(top(s).title).toBe('세 번째 방문');
    expect(zhuge(s).forceId).toBeNull();
    s = resolveNotice(s, 0);
    expect(zhuge(s)).toMatchObject({ forceId: 'liubei', loyalty: 100, cityId: officerById(s, 'liubei').cityId });
    expect(zhuge(s).hidden).toBeFalsy();
  });
  it('깨우면 충성이 낮다', () => {
    let s = resolveNotice(resolveNotice(upTo(runEvents(sangoGame()), 'sango-rumor'), 0), 0);
    s = nextMonth(resolveNotice(nextMonth(s), 0));
    expect(zhuge(resolveNotice(s, 1)).loyalty).toBe(75);
  });
  it('중간에 포기하면 다시 나오지 않고, 다른 세력이 데려갈 수 있다', () => {
    let s = resolveNotice(upTo(runEvents(sangoGame()), 'sango-rumor'), 0);
    expect(isRecluse(s, 'zhugeliang')).toBe(true);
    s = resolveNotice(s, 1);
    expect(isRecluse(s, 'zhugeliang')).toBe(false);
    for (let i = 0; i < 6; i++) { s = nextMonth(s); expect(s.eventQueue!.some((n) => n.eventId.startsWith('sango'))).toBe(false); }
    expect(zhuge(s).forceId).toBeNull();
  });
  it('근처 도시를 잃으면 멈췄다가, 되찾으면 이어진다', () => {
    let s = resolveNotice(resolveNotice(upTo(runEvents(sangoGame()), 'sango-rumor'), 0), 0);
    cityById(s, 'wan').forceId = 'yuanshu';
    s = nextMonth(s);
    expect(s.eventQueue!.some((n) => n.eventId.startsWith('sango'))).toBe(false);
    cityById(s, 'wan').forceId = 'liubei';
    expect(top(nextMonth(s)).title).toBe('두 번째 방문');
  });
  it('유비가 근처에 없으면 일어나지 않는다', () => {
    const s = sangoGame();
    cityById(s, 'wan').forceId = 'yuanshu';
    expect(runEvents(s).eventQueue!.some((n) => n.eventId.startsWith('sango'))).toBe(false);
  });
  it('유비가 AI면 스스로 얻지만, 플레이어가 그 도시를 쥐고 있으면 얻지 못한다', () => {
    expect(zhuge(runEvents(sangoGame('caocao'))).forceId).toBe('liubei');
    const s = sangoGame('caocao');
    cityById(s, 'xiangyang').forceId = 'caocao';
    expect(zhuge(runEvents(s)).forceId).toBeNull();
    expect(isRecluse(s, 'zhugeliang')).toBe(false);
  });
});

describe('207년 시나리오', () => {
  const start = (player = 'liubei') => runEvents(createGame(s207, 4, 'normal', player));
  it('유비로 시작하면 첫 화면에 와룡의 소문이 나오고, 석 달째에 제갈량을 얻는다', () => {
    let s = start();
    expect(top(s).eventId).toBe('sango-rumor');
    s = nextMonth(resolveNotice(resolveNotice(s, 0), 0));
    s = nextMonth(resolveNotice(s, 0));
    s = resolveNotice(s, 0);
    expect(zhuge(s)).toMatchObject({ forceId: 'liubei', loyalty: 100 });
    expect(s.month).toBe(3);
  });
  it('유비와 유표는 동맹으로 시작한다', () => {
    expect(pactBetween(createGame(s207, 4), 'liubei', 'liubiao')).toMatchObject({ kind: 'alliance', until: 24 });
  });
  const at208 = (player = 'liubei') => runEvents({ ...clear(start(player)), year: 208, month: 8, monthsPlayed: 19 });
  const sound = (s: GameState) => {
    for (const o of s.officers) if (o.forceId && !o.captiveOf) expect(cityById(s, o.cityId).forceId, o.name).toBe(o.forceId);
    for (const f of s.forces) if (s.cities.some((c) => c.forceId === f.id)) expect(officerById(s, f.rulerId).forceId, f.name).toBe(f.id);
  };
  it('유표의 부탁: 맡으면 양양을, 사양하면 충성을 얻고, 유기가 남은 땅을 잇는다', () => {
    const ask = upTo(at208(), 'liubiao-death');
    expect(top(ask).options).toHaveLength(2);
    const yes = resolveNotice(ask, 0), no = resolveNotice(ask, 1);
    expect([yes, no].map((s) => cityById(s, 'xiangyang').forceId)).toEqual(['liubei', 'caocao']);
    for (const s of [yes, no]) {
      expect(cityById(s, 'jiangling').forceId).toBe('caocao');
      expect(s.forces.find((f) => f.id === 'liubiao')!.rulerId).toBe('liuqi');
      expect(s.officers.some((o) => o.id === 'liubiao')).toBe(false);
      sound(s);
    }
    expect(officerById(no, 'sunqian').loyalty).toBe(officerById(ask, 'sunqian').loyalty + 5);
  });
  it('답하기 전에 유비가 멸망했으면 양양을 물려받지 않는다', () => {
    const ask = structuredClone(upTo(at208(), 'liubiao-death'));
    for (const c of ask.cities) if (c.forceId === 'liubei') c.forceId = 'caocao';
    for (const o of ask.officers) if (o.forceId === 'liubei') { o.forceId = null; o.loyalty = 0; }
    expect(cityById(resolveNotice(ask, 0), 'xiangyang').forceId).toBe('caocao');
  });
  it('유비가 아니면 저절로 갈라지고, 남은 도시가 없으면 유기는 유비에게 간다', () => {
    expect(cityById(at208('sunquan'), 'xiangyang').forceId).toBe('caocao');
    const s = clear(start('sunquan'));
    for (const id of ['jiangxia', 'changsha']) cityById(s, id).forceId = 'sunquan';
    for (const o of s.officers) if (o.forceId === 'liubiao') o.cityId = 'xiangyang';
    const e = runEvents({ ...s, year: 208, month: 8, monthsPlayed: 19 });
    expect(officerById(e, 'liuqi').forceId).toBe('liubei');
    sound(e);
  });
});

/** 조조와 원소가 다섯 도시씩 가진 판 */
function guanduGame(player: string): GameState {
  const s = createGame(s189, 9, 'normal', player);
  s.year = 195; s.month = 2; s.monthsPlayed = 73;
  s.firedEvents = ['coalition', 'move-capital', 'sunjian-death', 'lianhuan', 'taoqian-death', 'liuyan-death'];
  for (const id of ['puyang', 'xuchang', 'beihai', 'lujiang']) cityById(s, id).forceId = 'caocao';
  for (const id of ['jinyang', 'xiangping', 'jianning']) cityById(s, id).forceId = 'yuanshao';
  return s;
}
const total = (s: GameState, f: string, k: 'gold' | 'food' | 'troops') => s.cities.filter((c) => c.forceId === f).reduce((a, c) => a + c[k], 0);

describe('관도대전', () => {
  it('한쪽이 작으면 일어나지 않는다', () => {
    const s = guanduGame('liubei');
    for (const id of ['lujiang', 'beihai']) cityById(s, id).forceId = null;
    expect(runEvents(s).greatWar).toBeUndefined();
  });
  it('한쪽을 도우면 병력·금·병량이 옮겨 가고, 동맹이 되며, 이기면 보답을 받는다', () => {
    const s0 = guanduGame('liubei');
    addPact(s0, 'liubei', 'yuanshao', 'truce');
    let s = upTo(runEvents(s0), 'guandu');
    expect(top(s).options).toHaveLength(3);
    const sum = (x: GameState, k: 'gold' | 'food' | 'troops') => total(x, 'liubei', k) + total(x, 'caocao', k);
    const before = s;
    s = resolveNotice(s, 0);
    for (const k of ['gold', 'food', 'troops'] as const) {
      expect(total(s, 'liubei', k)).toBeLessThan(total(before, 'liubei', k));
      expect(sum(s, k)).toBe(sum(before, k));
    }
    expect(pactBetween(s, 'liubei', 'caocao')?.kind).toBe('alliance');
    expect(pactBetween(s, 'liubei', 'yuanshao')).toBeNull();
    for (const id of ['jinyang', 'nanpi', 'ye']) cityById(s, id).forceId = 'caocao';
    const gold = total(s, 'liubei', 'gold');
    const e = nextMonth(s);
    expect(e.greatWar).toBeUndefined();
    expect(e.eventQueue!.some((n) => n.title === '관도대전: 조조의 승리')).toBe(true);
    expect(total(e, 'liubei', 'gold')).toBe(gold + 3000);
  });
  it('원소가 이길 수도 있고, 승부가 안 나면 휴전한다', () => {
    const s = resolveNotice(upTo(runEvents(guanduGame('liubei')), 'guandu'), 2);
    expect(s.greatWar!.side).toBeNull();
    const w = structuredClone(s);
    for (const id of ['puyang', 'xuchang', 'beihai']) cityById(w, id).forceId = 'yuanshao';
    expect(nextMonth(w).eventQueue!.some((n) => n.title === '관도대전: 원소의 승리')).toBe(true);
    const d = nextMonth({ ...s, monthsPlayed: s.greatWar!.start + 12 });
    expect(d.eventQueue!.some((n) => n.title === '관도의 무승부')).toBe(true);
    expect(pactBetween(d, 'caocao', 'yuanshao')?.kind).toBe('truce');
  });
  it('조조로 하면 화친할 수 있고, 맞서면 오소를 칠지 고른다', () => {
    const s = upTo(runEvents(guanduGame('caocao')), 'guandu');
    const peace = resolveNotice(s, 1);
    expect(peace.greatWar).toBeUndefined();
    expect(pactBetween(peace, 'caocao', 'yuanshao')?.kind).toBe('truce');
    let w = resolveNotice(s, 0);
    expect(w.greatWar).toBeDefined();
    expect(pactTargets(w, 'caocao', 'truce').some((f) => f.id === 'yuanshao')).toBe(false);
    w = upTo(nextMonth({ ...w, monthsPlayed: w.greatWar!.start + 2 }), 'guandu-wuchao');
    expect(top(w).options).toHaveLength(2);
    const seen = new Set<string>();
    for (let seed = 1; seed < 30; seed++) seen.add(top(resolveNotice({ ...w, seed }, 0)).title);
    expect([...seen].sort()).toEqual(['막힌 기습', '불타는 오소']);
  });
});

describe('의형제와 인연', () => {
  it('인연 있는 장수와 한 전장에 있으면 공격이 10% 세고, 무너지면 사라진다', () => {
    let s = createGame(s189, 3, 'normal', 'liubei');
    s.pacts = [];
    cityById(s, 'pingyuan').troops = 20000; cityById(s, 'pingyuan').food = 50000;
    s = startExpedition(s, 'pingyuan', 'puyang', [{ officerId: 'guanyu', type: 'spear', troops: 5000 }, { officerId: 'zhangfei', type: 'spear', troops: 5000 }]);
    const b = s.battle!, u = b.units.find((x) => x.officerId === 'guanyu')!, foe = b.units.find((x) => x.side === 'defend')!;
    expect(bondMates(b, u).map((x) => x.officerId)).toEqual(['zhangfei']);
    const withMate = estimateDamage(b, u, foe);
    b.units.find((x) => x.officerId === 'zhangfei')!.routed = true;
    expect(bondMates(b, u)).toEqual([]);
    expect(withMate / estimateDamage(b, u, foe)).toBeCloseTo(1.1, 2);
  });
  it('인연이 곁에 있으면 이간과 포로 설득이 잘 통하지 않는다', () => {
    const s = createGame(s189, 3, 'normal', 'caocao');
    const guan = officerById(s, 'guanyu'), agent = officerById(s, 'xiahoudun');
    guan.loyalty = 60;
    expect(hasPartnerIn(s, 'guanyu', 'liubei')).toBe(true);
    const near = [sowChance(s, agent, guan), persuadeChance(s, 'guanyu')];
    for (const id of ['liubei', 'zhangfei']) officerById(s, id).forceId = null;
    const alone = [sowChance(s, agent, guan), persuadeChance(s, 'guanyu')];
    expect(near[0]).toBeLessThan(alone[0]);
    expect(near[1]).toBeLessThan(alone[1]);
  });
  it('함께 이기면 횟수가 쌓이고, 세 번이면 의형제를 청한다', () => {
    let s = createGame(s189, 3, 'normal', 'caocao');
    s.pacts = [];
    cityById(s, 'chenliu').troops = 20000; cityById(s, 'chenliu').food = 50000;
    s = startExpedition(s, 'chenliu', 'puyang', [{ officerId: 'caoren', type: 'spear', troops: 5000 }, { officerId: 'dianwei', type: 'spear', troops: 5000 }]);
    s = resolveBattle({ ...s, battle: { ...s.battle!, result: 'attackerWin' } });
    const key = pairKey('caoren', 'dianwei');
    expect(s.comrades![key]).toBe(1);
    s.comrades![key] = 3;
    const ask = upTo(nextMonth(s), `sworn:${key}`);
    expect(top(ask).title).toBe('의형제의 맹세');
    const yes = resolveNotice(ask, 0);
    expect(hasPartnerIn(yes, 'caoren', 'caocao')).toBe(true);
    expect(officerById(yes, 'dianwei').loyalty).toBeGreaterThan(officerById(ask, 'dianwei').loyalty);
    const no = resolveNotice(ask, 1);
    expect(hasPartnerIn(no, 'caoren', 'caocao')).toBe(false);
    expect(no.comrades![key]).toBe(0);
  });
});

describe('혼인', () => {
  it('약속이 있는 세력하고만 맺고, 60개월 동맹이 되며, 짧은 약속으로 덮이지 않는다', () => {
    let s = createGame(s189, 3, 'normal', 'caocao');
    cityById(s, 'chenliu').gold = 9999;
    expect(pactTargets(s, 'caocao', 'marriage')).toEqual([]);
    addPact(s, 'caocao', 'taoqian', 'alliance');
    expect(pactTargets(s, 'caocao', 'marriage').map((f) => f.id)).toEqual(['taoqian']);
    expect(canCommand(s, 'caocao', 'marriage')).toBeNull();
    let won = false;
    for (let seed = 1; seed < 40 && !won; seed++) {
      const r = runCommand({ ...s, seed }, 'caocao', 'marriage', 'taoqian');
      if (pactBetween(r.state, 'caocao', 'taoqian')!.marriage) { s = r.state; won = true; }
    }
    expect(won).toBe(true);
    expect(pactBetween(s, 'caocao', 'taoqian')).toMatchObject({ kind: 'alliance', until: s.monthsPlayed + 60 });
    addPact(s, 'caocao', 'taoqian', 'truce');
    expect(pactBetween(s, 'caocao', 'taoqian')!.marriage).toBe(true);
    const c = runEvents({ ...s, year: 190, month: 1 }); // 반동탁연합도 혼인 동맹 기한을 줄이지 않는다
    expect(pactBetween(c, 'caocao', 'taoqian')!.until).toBe(s.monthsPlayed + 60);
    const loy = officerById(s, 'caoren').loyalty;
    expect(officerById(breakPact(s, 'taoqian'), 'caoren').loyalty).toBe(loy - 12);
  });
  it('208년 손유 혼인: 받아들이면 손상향이 유비군으로 온다', () => {
    const s = createGame(s208, 3, 'normal', 'liubei');
    s.year = 209; s.month = 1;
    addPact(s, 'sunquan', 'liubei', 'alliance');
    const ask = upTo(runEvents(s), 'sun-liu-wedding');
    const yes = resolveNotice(ask, 0), no = resolveNotice(ask, 1);
    expect(officerById(yes, 'sunshangxiang').forceId).toBe('liubei');
    expect(pactBetween(yes, 'sunquan', 'liubei')!.marriage).toBe(true);
    expect(hasPartnerIn(yes, 'sunshangxiang', 'liubei')).toBe(true);
    expect(officerById(no, 'sunshangxiang').forceId).toBe('sunquan');
  });
});
