// 11단계: 고르는 이야기 (삼고초려, 관도대전, 손유 혼인, 의형제).
// 조건이 맞을 때만 일어나고, 고른 답과 판세에 따라 역사와 다르게 흘러간다.
import type { City, Officer } from '../data/types';
import { BOND_RULES, bondsOf, pairKey, swornName } from './bonds';
import { addPact, borders, forceAlive, pactBetween } from './diplomacy';
import type { ChoiceResult, EventNotice, HistEvent } from './events';
import { inCoalition } from './coalition';
import { WAR_RULES } from './greatWar';
import { dropItems } from './items';
import { j } from './josa';
import { nextRandom } from './random';
import { cityById, forceOf, isRuler, playerForce, type GameState } from './state';

const S189 = '189-anti-dongzhuo', S207 = '207-three-visits', S208 = '208-red-cliffs';
const WOLONG = [S189, S207]; // 제갈량이 아직 융중에 있는 시나리오
const officer = (s: GameState, id: string): Officer | undefined => s.officers.find((o) => o.id === id);
const rules = (s: GameState, id: string) => isRuler(s, id) && officer(s, id)?.forceId === id && forceAlive(s, id);
const citiesOf = (s: GameState, f: string) => s.cities.filter((c) => c.forceId === f);
const cut = (n: number, rate: number) => Math.floor(n * rate);

// ── 삼고초려 ──
const SANGO = { from: 197, until: 215 };

/** 제갈량이 아직 어느 세력에도 들지 않았고, 유비군이 그 근처(그 도시나 이웃 도시)를 가졌는가 */
function nearWolong(s: GameState): boolean {
  const z = officer(s, 'zhugeliang');
  if (!z || z.forceId || z.captiveOf || !rules(s, 'liubei')) return false;
  const c = cityById(s, z.cityId);
  return [c.id, ...c.neighbors].some((id) => cityById(s, id).forceId === 'liubei');
}

/** 삼고초려 이야기가 끝나기 전에는 탐색으로 제갈량을 찾을 수 없다 (유비로 할 때만) */
export function isRecluse(s: GameState, officerId: string): boolean {
  return officerId === 'zhugeliang' && WOLONG.includes(s.scenarioId) && playerForce(s).id === 'liubei'
    && rules(s, 'liubei') && s.year <= SANGO.until && s.sango?.step !== 'over';
}

/** 유비가 직접 다녀온다: 그달 유비의 명령을 쓴다 */
function visit(s: GameState, visits: number) {
  s.sango = { step: 'visiting', visits, next: s.monthsPlayed + 1 };
  if (!s.acted.includes('liubei')) s.acted.push('liubei');
}
const giveUp = (s: GameState, text: string): ChoiceResult => {
  s.sango = { step: 'over', visits: s.sango?.visits ?? 0, next: 0 };
  return { title: '돌아선 발길', text: `${text} 와룡의 이름이 퍼지면 다른 세력이 먼저 데려갈지도 모른다.`, scene: { bg: 'cottage', who: ['liubei'] } };
};
const canVisit = (s: GameState, visits: number) =>
  s.sango?.step === 'visiting' && s.sango.visits === visits && s.monthsPlayed >= s.sango.next && playerForce(s).id === 'liubei' && nearWolong(s);

function joinLiuBei(s: GameState, loyalty: number): boolean {
  const z = officer(s, 'zhugeliang');
  const lord = officer(s, 'liubei');
  s.sango = { step: 'over', visits: 3, next: 0 };
  if (!z || z.forceId || !lord || !rules(s, 'liubei')) return false;
  z.forceId = 'liubei';
  z.cityId = lord.cityId;
  z.loyalty = loyalty;
  delete z.hidden;
  return true;
}
const GONE: ChoiceResult = { title: '비어 있는 초려', text: '초려에는 아무도 없었다. 와룡은 이미 떠난 뒤였다.' };

// ── 관도대전 ──
type Rival = 'caocao' | 'yuanshao';
const other = (f: Rival): Rival => (f === 'caocao' ? 'yuanshao' : 'caocao');
const LORD: Record<Rival, string> = { caocao: '조조', yuanshao: '원소' };
const AID = { gold: 1000, food: 5000, troops: 3000 };
const PRIZE = { gold: 3000, food: 10000 };

export const front = (s: GameState, f: Rival): City[] => citiesOf(s, f).filter((c) => c.neighbors.some((n) => cityById(s, n).forceId === other(f)));

function dropPact(s: GameState, a: string, b: string) {
  const p = pactBetween(s, a, b);
  if (p) s.pacts = s.pacts!.filter((x) => x !== p);
}

function startWar(s: GameState) {
  dropPact(s, 'caocao', 'yuanshao');
  s.greatWar = { start: s.monthsPlayed, side: null, cities: { caocao: citiesOf(s, 'caocao').map((c) => c.id), yuanshao: citiesOf(s, 'yuanshao').map((c) => c.id) } };
}

/** 세력의 도시들에서 넉넉한 곳부터 거둔다. 도시마다 절반까지만. 거둔 양을 돌려준다 */
function collect(s: GameState, f: string, key: 'gold' | 'food' | 'troops', amount: number): number {
  let left = amount;
  for (const c of citiesOf(s, f).sort((a, b) => b[key] - a[key])) {
    const take = Math.min(left, cut(c[key], 0.5));
    c[key] -= take;
    left -= take;
  }
  return amount - left;
}

function aid(s: GameState, side: Rival): ChoiceResult {
  const me = playerForce(s).id;
  if (!s.greatWar || !forceAlive(s, side)) return { title: '늦은 원군', text: '원군이 닿기 전에 싸움은 끝나 있었다.' };
  s.greatWar.side = side;
  dropPact(s, me, other(side));
  if (!pactBetween(s, me, side)?.marriage) addPact(s, me, side, 'alliance');
  const to = front(s, side)[0] ?? citiesOf(s, side)[0];
  const gold = collect(s, me, 'gold', AID.gold), food = collect(s, me, 'food', AID.food), troops = collect(s, me, 'troops', AID.troops);
  to.gold += gold;
  to.food += food;
  to.troops += troops;
  return {
    title: `${j(LORD[side], '을를')} 돕다`, scene: { bg: 'camp', who: [side] },
    text: `병사 ${troops.toLocaleString()}명과 금 ${gold.toLocaleString()}, 병량 ${food.toLocaleString()}을 ${j(to.name, '으로')} 보냈다. ${j(LORD[side], '과와')} 동맹을 맺었고, ${j(LORD[other(side)], '은는')} 우리를 적으로 여긴다. ${j(LORD[side], '이가')} 이기면 보답이 있을 것이다.`,
  };
}

/** 오소 기습의 결과 */
export function wuchao(s: GameState, success: boolean): ChoiceResult {
  if (success) {
    for (const c of citiesOf(s, 'yuanshao')) c.food = cut(c.food, 0.6);
    for (const c of front(s, 'yuanshao')) { c.troops = cut(c.troops, 0.75); c.training = Math.max(0, c.training - 20); }
    return { title: '불타는 오소', text: '조조의 기병이 밤길로 오소를 덮쳐 곡식을 모두 태웠다. 원소군의 병량이 크게 줄고, 접경의 군사들이 흩어진다 (병량 −40%, 접경 병력 −25%·훈련 −20).', scene: { bg: 'fire', who: ['caocao', 'yuanshao'], art: 'wuchao' } };
  }
  for (const c of front(s, 'caocao')) c.troops = cut(c.troops, 0.85);
  return { title: '막힌 기습', text: '오소의 수비가 단단했다. 기습에 나선 조조군이 병사를 잃고 물러났다 (접경 병력 −15%).', scene: { bg: 'camp', who: ['yuanshao', 'caocao'] } };
}
const raidChance = (s: GameState) => 0.6 + (['guojia', 'xunyu', 'jiaxu'].some((id) => officer(s, id)?.forceId === 'caocao') ? 0.15 : 0);

const captured = (s: GameState, by: Rival) => (s.greatWar!.battle === by ? WAR_RULES.battleLead : 0) + s.greatWar!.cities[other(by)].filter((id) => cityById(s, id).forceId === by).length;

function endWar(s: GameState): EventNotice {
  const w = s.greatWar!;
  const me = playerForce(s).id;
  const lead = captured(s, 'caocao') - captured(s, 'yuanshao');
  const winner: Rival | null = !forceAlive(s, 'yuanshao') ? 'caocao' : !forceAlive(s, 'caocao') ? 'yuanshao' : lead > 0 ? 'caocao' : lead < 0 ? 'yuanshao' : null;
  s.greatWar = undefined;
  if (!winner) {
    addPact(s, 'caocao', 'yuanshao', 'truce');
    return { eventId: 'guandu-end', title: '관도의 무승부', text: '해를 넘긴 대치 끝에 조조와 원소는 승부를 내지 못하고 물러났다. 두 세력이 1년 동안 싸움을 멈춘다.', scene: { bg: 'camp', who: ['caocao', 'yuanshao'] } };
  }
  const loser = other(winner);
  for (const o of s.officers) if (o.forceId === loser && !isRuler(s, o.id)) o.loyalty = Math.max(0, o.loyalty - 15);
  for (const c of citiesOf(s, loser)) c.troops = cut(c.troops, 0.85);
  for (const c of citiesOf(s, winner)) c.training = Math.min(100, c.training + 10);
  let text = `관도의 큰 싸움은 ${LORD[winner]}의 승리로 끝났다. ${LORD[loser]}군의 장수와 병사들이 흔들린다 (장수 충성 −15, 병력 −15%).`;
  if (winner === 'yuanshao') text += ' 역사와는 다른 천하가 열리고 있다.';
  if (w.side === winner && forceAlive(s, me)) {
    const home = cityById(s, officer(s, playerForce(s).rulerId)!.cityId);
    home.gold += PRIZE.gold;
    home.food += PRIZE.food;
    text += ` ${j(LORD[winner], '이가')} 도움에 보답해 금 ${PRIZE.gold.toLocaleString()}과 병량 ${PRIZE.food.toLocaleString()}을 보내왔다.`;
  } else if (w.side === loser) text += ' 우리가 보낸 원군은 헛되이 돌아왔다.';
  return { eventId: 'guandu-end', title: `관도대전: ${LORD[winner]}의 승리`, text, scene: { bg: 'camp', who: [winner] } };
}

// ── 손유 혼인 ──
function sunLiuWedding(s: GameState): ChoiceResult {
  const lady = officer(s, 'sunshangxiang'), lord = officer(s, 'liubei');
  if (!lady || lady.forceId !== 'sunquan' || lady.captiveOf || !lord || !rules(s, 'liubei') || !forceAlive(s, 'sunquan')) return { title: '깨진 혼담', text: '그사이 형편이 달라져 혼담은 없던 일이 되었다.' };
  lady.forceId = 'liubei';
  lady.cityId = lord.cityId;
  lady.loyalty = 90;
  addPact(s, 'sunquan', 'liubei', 'marriage');
  s.bonds = [...(s.bonds ?? []), { name: '부부', members: ['liubei', 'sunshangxiang'] }];
  return { title: '손유 혼인', text: '유비와 손상향이 혼례를 올렸다. 손권군과 유비군은 5년 동안 혼인 동맹을 맺고, 손상향이 유비군에 들어갔다.', scene: { bg: 'wedding', who: ['liubei', 'sunshangxiang'] } };
}

// ── 유표의 죽음 (207년 시나리오) ──
/** 유표는 '유표의 죽음' 이야기가 나올 때까지 병으로 먼저 죽지 않는다 */
export const isFated = (s: GameState, officerId: string) =>
  officerId === 'liubiao' && s.scenarioId === S207 && s.year <= 208 && !s.firedEvents?.includes('liubiao-death');

/** 도시와 그곳 장수를 넘긴다. keep은 따라가지 않는 장수, 갇혀 있던 포로는 새 주인이 맡는다 */
function handOver(s: GameState, cityId: string, to: string, keep: string[], loyalty: number) {
  const c = cityById(s, cityId), from = c.forceId;
  c.forceId = to;
  delete c.delegated;
  for (const o of s.officers) {
    if (o.cityId !== cityId) continue;
    if (o.captiveOf === from) {
      if (o.forceId === to) { delete o.captiveOf; delete o.captiveRefused; } else o.captiveOf = to;
    } else if (o.forceId === from && !o.captiveOf && !keep.includes(o.id)) { o.forceId = to; o.loyalty = loyalty; }
  }
}

/** 유표가 죽고 형주가 갈라진다. 유비가 물려받으면 양양은 유비에게, 아니면 조조에게 넘어간다. 나머지는 유기가 잇는다 */
function splitJing(s: GameState, accepted: boolean): ChoiceResult {
  const toLiuBei = accepted && rules(s, 'liubei'); // 답하기 전에 유비가 무너졌으면 물려받을 사람이 없다
  const biao = officer(s, 'liubiao'), qi = officer(s, 'liuqi');
  if (!biao || !rules(s, 'liubiao') || !qi || qi.forceId !== 'liubiao' || qi.captiveOf) return { title: '엇갈린 형주', text: '그사이 형주의 형편이 달라졌다.' };
  const mine = (id: string) => cityById(s, id).forceId === 'liubiao';
  const parts: string[] = [];
  const cao = forceAlive(s, 'caocao');
  if (mine('xiangyang') && (toLiuBei || cao)) {
    handOver(s, 'xiangyang', toLiuBei ? 'liubei' : 'caocao', ['liubiao', 'liuqi'], toLiuBei ? 60 : 65);
    parts.push(toLiuBei ? '양양이 유비군에 들어왔다.' : '채모의 무리가 양양을 들어 조조에게 항복했다.');
  }
  if (mine('jiangling') && cao) {
    handOver(s, 'jiangling', 'caocao', ['liubiao', 'liuqi'], 65);
    parts.push(toLiuBei ? '이에 반발한 강릉은 조조에게 항복했다.' : '강릉도 뒤를 따랐다.');
  }
  dropItems(s, 'liubiao', biao.cityId);
  s.officers = s.officers.filter((o) => o.id !== 'liubiao');
  const left = citiesOf(s, 'liubiao');
  if (left.length) {
    // 도시를 잃은 사람(유기, 넘어간 도시에 남은 사람)은 남은 도시로 모인다
    const home = left.find((c) => c.id === 'jiangxia') ?? left[0];
    for (const o of s.officers) if (o.forceId === 'liubiao' && !o.captiveOf && cityById(s, o.cityId).forceId !== 'liubiao') o.cityId = home.id;
    forceOf(s, 'liubiao')!.rulerId = 'liuqi';
    qi.loyalty = 100;
    parts.push(`맏아들 유기가 ${left.map((c) => c.name).join('·')}에서 뒤를 이었다.`);
  } else {
    for (const o of s.officers) if (o.forceId === 'liubiao') { o.forceId = null; o.loyalty = 0; }
    if (rules(s, 'liubei')) { qi.forceId = 'liubei'; qi.cityId = officer(s, 'liubei')!.cityId; qi.loyalty = 85; parts.push('갈 곳을 잃은 유기는 유비에게 몸을 맡겼다.'); }
  }
  return { title: toLiuBei ? '형주를 물려받다' : '갈라진 형주', scene: { bg: 'camp', who: toLiuBei ? ['liubei', 'liuqi'] : ['caimao', 'liuqi'] }, text: parts.join(' ') };
}

export const STORY_EVENTS: HistEvent[] = [
  {
    id: 'taoyuan', scenario: S189, year: 189, month: 2, until: 189,
    when: (s) => playerForce(s).id === 'liubei' && ['liubei', 'guanyu', 'zhangfei'].every((id) => officer(s, id)?.forceId === 'liubei'),
    run: () => ({
      eventId: 'taoyuan', title: '도원의 맹세', scene: { bg: 'peach', who: ['liubei', 'guanyu', 'zhangfei'], art: 'taoyuan' },
      text: '“한날한시에 태어나지는 못했어도, 한날한시에 죽기를 바란다.” 복숭아밭에서 의형제를 맺은 세 사람이 천하로 나선다. 의형제가 한 전장에 서면 공격이 10% 세지고, 이간이나 회유에도 잘 흔들리지 않는다.',
    }),
  },
  {
    id: 'sango-rumor', scenario: WOLONG, year: SANGO.from, month: 1, until: SANGO.until,
    when: (s) => playerForce(s).id === 'liubei' && nearWolong(s),
    run: (s) => ({
      eventId: 'sango-rumor', title: '와룡의 소문', scene: { bg: 'cottage', who: ['liubei'] },
      text: `${cityById(s, officer(s, 'zhugeliang')!.cityId).name} 근처 융중에 와룡이라 불리는 인재가 숨어 산다고 한다. “그를 얻으면 천하를 얻을 수 있습니다. 다만 부른다고 올 사람은 아닙니다.” 직접 찾아가면 이번 달 유비는 다른 명령을 할 수 없다.`,
      options: ['직접 찾아간다', '찾지 않는다'],
    }),
    choose: (s, option) => {
      if (option !== 0) return giveUp(s, '유비는 소문을 흘려들었다.');
      visit(s, 1);
      return {
        eventId: 'sango-visit', title: '첫 번째 방문', scene: { bg: 'cottage', who: ['liubei', 'guanyu', 'zhangfei'] },
        text: '초려의 사립문을 두드리자 아이가 나왔다. “선생님은 오늘 아침에 나가셨습니다. 언제 오실지는 모릅니다.” 장비가 투덜거린다. “없다니 그만 돌아갑시다!”',
        options: ['다음 달 다시 찾아간다', '포기한다'],
      };
    },
  },
  {
    // 방문 뒤의 '다시 찾아간다 / 포기한다' (저절로 일어나지는 않고, 위아래 사건이 이어서 띄운다)
    id: 'sango-visit', scenario: WOLONG, year: SANGO.from, month: 1,
    when: () => false,
    run: () => null,
    choose: (s, option) => (option === 0
      ? { title: '다음을 기약하며', text: '유비는 편지를 남기고 돌아섰다. 다음 달에 다시 찾아가기로 한다.', scene: { bg: 'cottage', who: ['liubei'] } }
      : giveUp(s, '유비는 발길을 돌려 다시 찾지 않기로 했다.')),
  },
  {
    id: 'sango-2', scenario: WOLONG, year: SANGO.from, month: 1, until: SANGO.until,
    when: (s) => canVisit(s, 1),
    run: (s) => {
      visit(s, 2);
      return {
        eventId: 'sango-visit', title: '두 번째 방문', scene: { bg: 'cottage-snow', who: ['liubei', 'guanyu', 'zhangfei'] },
        text: '눈보라를 뚫고 찾아갔지만 집에는 동생뿐이었다. “형님은 벗을 만나러 나가셨습니다.” 관우도 고개를 젓는다. “헛된 이름만 높아 피하는 것이 아닐까요?”',
        options: ['다음 달 다시 찾아간다', '포기한다'],
      };
    },
  },
  {
    id: 'sango-3', scenario: WOLONG, year: SANGO.from, month: 1, until: SANGO.until,
    when: (s) => canVisit(s, 2),
    run: (s) => {
      visit(s, 3);
      return {
        eventId: 'sango-3', title: '세 번째 방문', scene: { bg: 'cottage-snow', who: ['liubei', 'zhugeliang'], art: 'sango-visit' },
        text: '드디어 와룡이 집에 있었다. 그런데 초당에서 낮잠을 자고 있다. 장비가 “집에 불이라도 놓아 깨우겠다”며 씩씩거린다.',
        options: ['깰 때까지 기다린다', '흔들어 깨운다'],
      };
    },
    choose: (s, option) => {
      if (!joinLiuBei(s, option === 0 ? 100 : 75)) return GONE;
      return option === 0
        ? { title: '삼고초려', scene: { bg: 'cottage-snow', who: ['zhugeliang', 'liubei'] }, text: '해가 기울도록 눈 쌓인 섬돌 아래 서 있던 유비를 보고 제갈량이 옷깃을 여몄다. “장군의 뜻이 이러하시니 견마의 수고를 다하겠습니다.” 천하를 셋으로 나누는 계책과 함께 제갈량이 유비군에 들어왔다. (충성 100)' }
        : { title: '깨어난 와룡', scene: { bg: 'cottage-snow', who: ['zhugeliang', 'liubei'] }, text: '잠을 깬 제갈량이 언짢은 얼굴로 손님을 맞았다. 그래도 세 번이나 찾아온 정성에 마음을 열어 유비군에 들어왔다. (충성 75)' };
    },
  },
  {
    // 유비가 AI일 때: 근처에 자리 잡으면 스스로 제갈량을 얻는다. 플레이어가 그 도시를 쥐고 있으면 먼저 찾을 수 있게 둔다
    id: 'sango-ai', scenario: WOLONG, year: SANGO.from, month: 3, until: SANGO.until,
    when: (s) => playerForce(s).id !== 'liubei' && nearWolong(s) && cityById(s, officer(s, 'zhugeliang')!.cityId).forceId !== playerForce(s).id,
    run: (s) => {
      joinLiuBei(s, 100);
      return { eventId: 'sango-ai', title: '삼고초려', scene: { bg: 'cottage-snow', who: ['liubei', 'zhugeliang'], art: 'sango-visit' }, text: '유비가 융중의 초려를 세 번 찾아가 와룡 제갈량을 얻었다는 소식이 들려온다.' };
    },
  },
  {
    id: 'guandu', scenario: S189, year: 193, month: 1, until: 215,
    when: (s) => rules(s, 'caocao') && rules(s, 'yuanshao') && borders(s, 'caocao', 'yuanshao') && !pactBetween(s, 'caocao', 'yuanshao')?.marriage
      && citiesOf(s, 'caocao').length >= WAR_RULES.minCities && citiesOf(s, 'yuanshao').length >= WAR_RULES.minCities
      && !(inCoalition(s, 'caocao') && inCoalition(s, 'yuanshao')), // 함께 연합에 든 동안은 싸우지 않는다
    run: (s) => {
      const me = playerForce(s).id;
      const base = { eventId: 'guandu', title: '관도대전', scene: { bg: 'camp' as const, who: ['caocao', 'yuanshao'] } };
      if (me === 'caocao') return { ...base, text: '하북을 쥔 원소가 대군을 일으켜 남하한다. 물러서면 뒤가 없다는 말과, 아직 맞설 때가 아니라는 말이 엇갈린다. 화친하려면 가진 금과 병량의 3할을 내주어야 한다.', options: ['관도에서 맞선다', '재물을 바치고 화친한다'] };
      if (me === 'yuanshao') return { ...base, text: '조조의 세력이 더 커지기 전에 쳐야 한다는 말과, 몇 해 더 힘을 길러야 한다는 전풍의 간언이 맞선다.', options: ['대군을 일으켜 남하한다', '때를 기다리며 힘을 기른다'] };
      startWar(s);
      return {
        ...base,
        text: `중원의 조조와 하북의 원소가 관도에서 맞붙었다. 두 세력은 1년 동안 서로를 먼저 노린다. 도우려면 병사 ${AID.troops.toLocaleString()}명, 금 ${AID.gold.toLocaleString()}, 병량 ${AID.food.toLocaleString()}까지 보내게 된다. 도운 쪽과는 2년 동맹을 맺지만 상대와의 약속은 깨진다.`,
        options: ['조조를 돕는다', '원소를 돕는다', '지켜본다'],
      };
    },
    choose: (s, option) => {
      const me = playerForce(s).id;
      if (me === 'caocao' || me === 'yuanshao') {
        if (option === 0) {
          startWar(s);
          return { title: '관도의 대치', scene: { bg: 'camp', who: [me] }, text: `${j(LORD[other(me)], '과와')}의 큰 싸움이 시작되었다. 1년 동안 상대의 도시를 더 많이 빼앗는 쪽이 이긴다. 적은 전보다 거세게 쳐들어올 것이다.` };
        }
        if (me === 'caocao') {
          let gold = 0, food = 0;
          for (const c of citiesOf(s, 'caocao')) { const g = cut(c.gold, 0.3), f = cut(c.food, 0.3); c.gold -= g; c.food -= f; gold += g; food += f; }
          const to = citiesOf(s, 'yuanshao')[0];
          if (to) { to.gold += gold; to.food += food; }
          if (forceAlive(s, 'yuanshao')) addPact(s, 'caocao', 'yuanshao', 'truce');
          return { title: '관도의 화친', text: `금 ${gold.toLocaleString()}과 병량 ${food.toLocaleString()}을 원소에게 보내고 1년 휴전을 맺었다. 큰 싸움은 일어나지 않았다.` };
        }
        for (const c of citiesOf(s, 'yuanshao')) c.training = Math.min(100, c.training + 10);
        return { title: '때를 기다리다', text: '전풍의 말을 따라 군사를 기르기로 했다. 모든 도시의 훈련이 10 올랐다. 관도의 싸움은 일어나지 않았다.' };
      }
      if (option === 0) return aid(s, 'caocao');
      if (option === 1) return aid(s, 'yuanshao');
      return { title: '강 건너 불구경', text: '어느 쪽도 돕지 않고 지켜보기로 했다. 두 세력이 서로에게 매달린 동안 다른 곳에는 틈이 생길 것이다.' };
    },
  },
  {
    id: 'guandu-wuchao', scenario: S189, year: 193, month: 1,
    when: (s) => !!s.greatWar && !s.greatWar.fought && s.monthsPlayed >= s.greatWar.start + WAR_RULES.wuchaoAfter && forceAlive(s, 'caocao') && forceAlive(s, 'yuanshao'),
    run: (s) => {
      const me = playerForce(s).id;
      const base = { eventId: 'guandu-wuchao', title: '오소의 곡식', scene: { bg: 'camp' as const, who: ['caocao', 'yuanshao'] } };
      if (me === 'caocao') return { ...base, text: `원소의 모사 허유가 밤중에 투항해 왔다. “원소군의 곡식은 모두 오소에 있고, 지키는 군사는 허술합니다.” (성공할 가망 약 ${Math.round(raidChance(s) * 100)}%)`, options: ['밤길로 오소를 친다', '함정이다, 움직이지 않는다'] };
      if (me === 'yuanshao') return { ...base, text: '모사 허유가 사라졌다. 그는 군량이 모두 오소에 있다는 것을 안다. 수비를 늘리려면 금 800이 든다.', options: ['오소의 수비를 늘린다', '별일 아니다, 그대로 둔다'] };
      return { ...wuchao(s, nextRandom(s) < raidChance(s)), eventId: 'guandu-wuchao' };
    },
    choose: (s, option) => {
      if (!s.greatWar) return { title: '끝난 싸움', text: '그사이 관도의 싸움은 끝나 있었다.' };
      if (playerForce(s).id === 'caocao') {
        return option === 0 ? wuchao(s, nextRandom(s) < raidChance(s)) : { title: '보내 버린 밤', text: '허유의 말을 믿지 않고 진영을 지켰다. 두 군대의 대치가 이어진다.' };
      }
      if (option === 0) {
        const paid = collect(s, 'yuanshao', 'gold', 800);
        return wuchao(s, nextRandom(s) < (paid >= 800 ? 0.1 : 0.4));
      }
      return wuchao(s, nextRandom(s) < raidChance(s));
    },
  },
  {
    id: 'guandu-end', scenario: S189, year: 193, month: 1,
    when: (s) => !!s.greatWar && (s.monthsPlayed >= s.greatWar.start + WAR_RULES.months || !forceAlive(s, 'caocao') || !forceAlive(s, 'yuanshao')
      || Math.abs(captured(s, 'caocao') - captured(s, 'yuanshao')) >= WAR_RULES.winLead),
    run: endWar,
  },
  {
    id: 'liubiao-death', scenario: S207, year: 208, month: 8, until: 209,
    when: (s) => rules(s, 'liubiao') && officer(s, 'liuqi')?.forceId === 'liubiao' && !officer(s, 'liuqi')?.captiveOf,
    run: (s) => {
      if (playerForce(s).id === 'liubei' && rules(s, 'liubei') && cityById(s, 'xiangyang').forceId === 'liubiao' && !!pactBetween(s, 'liubei', 'liubiao')) {
        return {
          eventId: 'liubiao-death', title: '유표의 부탁', scene: { bg: 'cottage', who: ['liubiao', 'liubei'] },
          text: '병이 깊은 유표가 유비의 손을 잡는다. “내 아들들은 형주를 지킬 그릇이 못 되오. 그대가 맡아 주시오.” 맡으면 양양을 얻지만 채모의 무리가 등을 돌린다. 사양하면 조조가 형주를 노릴 것이다.',
          options: ['형주를 맡는다', '의리를 지켜 사양한다'],
        };
      }
      const r = splitJing(s, false);
      return { ...r, eventId: 'liubiao-death', title: '유표의 죽음', text: `형주목 유표가 병으로 세상을 떠났다. ${r.text}` };
    },
    choose: (s, option) => {
      const r = splitJing(s, option === 0);
      if (option !== 0) for (const o of s.officers) if (o.forceId === 'liubei' && !isRuler(s, o.id)) o.loyalty = Math.min(100, o.loyalty + 5);
      return option === 0 ? r : { ...r, text: `유비가 끝내 사양하자 장수들은 그 의리에 감복했다 (충성 +5). 얼마 뒤 유표가 숨을 거두었다. ${r.text}` };
    },
  },
  {
    id: 'sun-liu-wedding', scenario: [S207, S208], year: 209, month: 1, until: 211,
    when: (s) => rules(s, 'sunquan') && rules(s, 'liubei') && pactBetween(s, 'sunquan', 'liubei')?.kind === 'alliance'
      && officer(s, 'sunshangxiang')?.forceId === 'sunquan' && !officer(s, 'sunshangxiang')?.captiveOf,
    run: (s) => {
      const me = playerForce(s).id;
      const base = { eventId: 'sun-liu-wedding', title: '강동의 혼담', scene: { bg: 'wedding' as const, who: ['liubei', 'sunshangxiang'] } };
      if (me === 'liubei') return { ...base, text: '손권이 누이 손상향과의 혼인을 청해 왔다. 받아들이면 5년 혼인 동맹을 맺고 손상향이 우리 편이 된다. 다만 강동에 붙잡으려는 계략이라는 말도 들린다.', options: ['강동으로 건너가 혼인한다', '정중히 사양한다'] };
      if (me === 'sunquan') return { ...base, text: '유비와의 동맹을 굳히려면 누이 손상향을 시집보내자고 한다. 5년 혼인 동맹을 맺는 대신 손상향은 유비군으로 떠난다.', options: ['혼인을 맺는다', '누이를 보내지 않는다'] };
      return { ...sunLiuWedding(s), eventId: 'sun-liu-wedding' };
    },
    choose: (s, option) => {
      if (option === 0) return sunLiuWedding(s);
      return { title: '거둔 혼담', text: '혼담은 없던 일이 되었다. 지금의 동맹은 기한까지 이어진다.' };
    },
  },
];

/** 여러 번 함께 이긴 아군 장수 둘이 의형제를 맺겠다고 청한다. 없으면 null */
export function swornNotice(s: GameState): EventNotice | null {
  if ((s.swornNext ?? 0) > s.monthsPlayed) return null;
  const me = playerForce(s).id;
  const ready = (id: string) => {
    const o = officer(s, id);
    return o && o.forceId === me && !o.captiveOf && !bondsOf(s, id).length && (isRuler(s, id) || o.loyalty >= BOND_RULES.comradeLoyalty) ? o : null;
  };
  for (const [key, n] of Object.entries(s.comrades ?? {}).sort((a, b) => b[1] - a[1])) {
    if (n < BOND_RULES.comradeWins) break;
    const [a, b] = key.split('|').map(ready);
    if (!a || !b) continue;
    s.swornNext = s.monthsPlayed + BOND_RULES.swornRest;
    const kind = swornName(a, b);
    return {
      eventId: `sworn:${key}`, title: `${kind}의 맹세`, scene: { bg: 'peach', who: [a.id, b.id] },
      text: `${n}번의 승리를 함께한 ${j(a.name, '과와')} ${j(b.name, '이가')} ${j(kind, '을를')} 맺고 싶다고 청한다. 맺으면 한 전장에서 공격이 10% 세지고 쉽게 배신하지 않는다.`,
      options: ['잔치를 열어 축하한다', '군율을 들어 말린다'],
    };
  }
  return null;
}

export function chooseSworn(s: GameState, eventId: string, option: number): ChoiceResult {
  const key = eventId.slice('sworn:'.length);
  const [a, b] = key.split('|').map((id) => officer(s, id));
  s.comrades = { ...s.comrades, [pairKey(...(key.split('|') as [string, string]))]: 0 };
  if (!a || !b || a.forceId !== b.forceId) return { title: '못다 한 맹세', text: '그사이 두 사람의 길이 갈렸다.' };
  const kind = swornName(a, b);
  const move = (o: Officer, d: number) => { if (!isRuler(s, o.id)) o.loyalty = Math.max(0, Math.min(100, o.loyalty + d)); };
  if (option !== 0) {
    move(a, -3);
    move(b, -3);
    return { title: '거두어진 잔', text: `${j(a.name, '과와')} ${j(b.name, '이가')} 아쉬워하며 물러났다 (충성 −3).` };
  }
  s.bonds = [...(s.bonds ?? []), { name: kind, members: [a.id, b.id] }];
  move(a, 10);
  move(b, 10);
  return { title: `${kind}를 맺다`, scene: { bg: 'peach', who: [a.id, b.id] }, text: `${j(a.name, '과와')} ${j(b.name, '이가')} 하늘에 술을 올리고 ${kind}가 되었다 (충성 +10).` };
}
