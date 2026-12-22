// 적벽대전: 10월에 전운이 돌고 → 석 달 동안 준비(계략) → 12월 결전 → 뒷이야기(화용도, 형주 다툼)
// 208년의 조조만이 아니라, 북쪽을 통일한 세력이 장강까지 내려오면 어느 판에서나 벌어진다.
import { burntShips, createRiverBattle } from '../battle/river';
import type { BattleState } from '../battle/types';
import type { Officer, Scenario } from '../data/types';
import { addPact, forceAlive, pactBetween } from './diplomacy';
import { succeed, type ChoiceResult, type EventNotice } from './events';
import { j } from './josa';
import { nextRandom, randInt } from './random';
import type { Difficulty } from './rules';
import { autoFight, capTroops, muster, settleSetpiece, takeCity } from './setpiece';
import { cityById, createGame, forceOf, isRuler, playerForce, type GameState } from './state';

type Plot = 'arrows' | 'chain' | 'defector' | 'wind';
export interface Cliffs {
  phase: 'prep' | 'after' | 'over';
  start: number; // 시작한 monthsPlayed
  round: number; // 지금까지 벌인 준비 수 (0~3)
  north: string;
  south: string[]; // 남쪽 연합 (플레이어가 있으면 맨 앞)
  base: string; // 북군이 배를 모은 도시
  tried: Plot[];
  arrows: boolean;
  linked: boolean;
  defector: boolean;
  windDay: number;
  morale: number; // 북군 사기 보정
  blocker?: string; // 화용도를 막은 장수
  solo?: boolean; // 적벽만 따로 하기
  score?: CliffsScore;
}
export interface CliffsScore { won: boolean; total: number; grade: 'S' | 'A' | 'B' | 'C' | 'D'; lines: { label: string; points: number }[] }

export const CLIFFS = {
  prepRounds: 3,
  northNeed: 11, // 북쪽 도시 16곳 중 이만큼을 가지면 '북쪽을 통일했다'
  windDay: 7,
  prayedWind: 5,
  arrowMul: 1.2,
  seasick: -6,
  /** 북군 병력 상한 (남군의 몇 배까지) */
  ratio: {
    south: { easy: 1.22, normal: 1.36, hard: 1.46 }, // 플레이어가 남군
    north: { easy: 1.52, normal: 1.4, hard: 1.3 }, // 플레이어가 북군
  } as Record<'south' | 'north', Record<Difficulty, number>>,
  slack: 0.2, // 남군이 군사를 많이 모았으면 이 비율을 이만큼까지 낮출 수 있다
};

const NORTH = ['beiping', 'nanpi', 'ye', 'pingyuan', 'beihai', 'jinyang', 'luoyang', 'changan', 'chenliu', 'puyang', 'xuchang', 'runan', 'xiaopei', 'xiapi', 'shouchun', 'wan'];
const BASES = ['jiangling', 'xiangyang', 'jiangxia', 'lujiang', 'shouchun', 'xiapi']; // 장강에 배를 띄울 수 있는 곳
const SOUTH = ['jiangling', 'jiangxia', 'lujiang', 'changsha', 'jianye', 'wu', 'kuaiji', 'yuzhang', 'lingling', 'guiyang', 'xiangyang'];
const NAVAL = ['caimao', 'wenpin', 'guanyu', 'ganning', 'huanggai', 'zhouyu', 'lusu', 'chengpu', 'handang', 'lumeng', 'luxun', 'taishici', 'zhoutai', 'jiangqin', 'lingtong', 'xusheng', 'dingfeng', 'sunquan', 'sunjian', 'sunce', 'sunshangxiang'];
const RIVER_FORCES = ['sunquan', 'sunjian'];

const officer = (s: GameState, id: string | undefined): Officer | undefined => s.officers.find((o) => o.id === id);
const owned = (s: GameState, f: string) => s.cities.filter((c) => c.forceId === f);
const nameOf = (s: GameState, f: string) => forceOf(s, f)?.name ?? '';
const bare = (s: GameState, f: string) => nameOf(s, f).replace(/군$/, '');
const best = (list: Officer[], key: 'intelligence' | 'war' | 'leadership') => (list.length ? list.reduce((a, o) => (o.stats[key] > a.stats[key] ? o : a)) : undefined);
const title = (c: Cliffs) => (['jiangling', 'xiangyang', 'jiangxia'].includes(c.base) ? '적벽대전' : '장강대전');

function dropPact(s: GameState, a: string, b: string) {
  s.pacts = (s.pacts ?? []).filter((p) => p.marriage || !((p.a === a && p.b === b) || (p.a === b && p.b === a)));
}

/** 그 도시에서 길로 steps번 안에 닿는, 그 세력의 도시 */
function near(s: GameState, from: string, forceId: string, steps: number): string[] {
  let seen = [from];
  for (let i = 0; i < steps; i++) seen = [...new Set(seen.flatMap((id) => [id, ...cityById(s, id).neighbors]))];
  return seen.filter((id) => cityById(s, id).forceId === forceId);
}
const southCities = (s: GameState, c: Cliffs, f: string) => near(s, c.base, f, 2);
const people = (s: GameState, forces: string[]) => s.officers.filter((o) => o.forceId && forces.includes(o.forceId) && !o.captiveOf);
const strategist = (s: GameState, forces: string[]) => best(people(s, forces), 'intelligence');
/** 거짓 항복에 나설 장수: 황개가 있으면 황개, 없으면 남군에서 무력이 높은 장수 */
const bravo = (s: GameState, c: Cliffs): Officer | undefined => {
  const list = c.south.flatMap((f) => people(s, [f]).filter((o) => southCities(s, c, f).includes(o.cityId) && !isRuler(s, o.id)));
  return list.find((o) => o.id === 'huanggai') ?? best(list.filter((o) => RIVER_FORCES.includes(o.forceId!)), 'war') ?? best(list, 'war');
};

/** 북쪽을 통일하고 장강까지 내려온 세력과, 그에 맞설 남쪽 세력들 */
export function findCliffs(s: GameState): Pick<Cliffs, 'north' | 'south' | 'base'> | null {
  if (s.firedEvents?.includes('red-cliffs')) return null; // 예전 방식으로 이미 지나간 판
  if (s.scenarioId.startsWith('207') && s.year < 208) return null; // 역사의 때를 기다린다
  const me = playerForce(s).id;
  for (const f of s.forces) {
    if (NORTH.filter((id) => cityById(s, id).forceId === f.id).length < CLIFFS.northNeed) continue;
    for (const base of BASES) {
      if (cityById(s, base).forceId !== f.id) continue;
      const foes = s.forces.filter((x) => x.id !== f.id && !pactBetween(s, f.id, x.id)
        && near(s, base, x.id, 2).some((id) => SOUTH.includes(id)));
      if (!foes.length || !foes.some((x) => cityById(s, base).neighbors.some((n) => cityById(s, n).forceId === x.id))) continue;
      const troops = (id: string) => near(s, base, id, 2).reduce((a, id2) => a + cityById(s, id2).troops, 0);
      foes.sort((a, b) => Number(b.id === me) - Number(a.id === me) || troops(b.id) - troops(a.id));
      return { north: f.id, south: foes.slice(0, 2).map((x) => x.id), base };
    }
  }
  return null;
}

const roleOf = (s: GameState, c: Cliffs): 'north' | 'south' | null => {
  const me = playerForce(s).id;
  return c.north === me ? 'north' : c.south.includes(me) ? 'south' : null;
};
const makeCliffs = (s: GameState, t: Pick<Cliffs, 'north' | 'south' | 'base'>): Cliffs => ({
  ...t, phase: 'prep', start: s.monthsPlayed, round: 0, tried: [], arrows: false, linked: false, defector: false, windDay: CLIFFS.windDay, morale: 0,
});

/** 새 달이 시작될 때 (runEvents에서 부른다) */
export function runCliffs(s: GameState): EventNotice[] {
  const c = s.cliffs;
  if (!c) {
    if (s.month !== 10) return [];
    const t = findCliffs(s);
    if (!t) return [];
    s.cliffs = makeCliffs(s, t);
    return openCliffs(s, s.cliffs);
  }
  if (c.phase !== 'prep') return [];
  c.south = c.south.filter((f) => forceAlive(s, f) && !pactBetween(s, c.north, f) && southCities(s, c, f).length > 0);
  if (!c.south.length || !forceAlive(s, c.north) || cityById(s, c.base).forceId !== c.north) {
    c.phase = 'over';
    return [{ eventId: 'cliffs:off', title: '걷힌 전운', text: `판세가 바뀌어 ${title(c)}은 벌어지지 않았다. 강에는 빈 배만 남았다.` }];
  }
  const role = roleOf(s, c);
  if (!role) return s.monthsPlayed - c.start >= 1 ? [farFire(s, c)] : [];
  // 답하지 않고 달을 넘기는 일은 없지만, 저장을 고쳐 읽었을 때를 위해 달 수에 맞춘다
  return s.monthsPlayed - c.start >= c.round ? [prepNotice(s, c, role)] : [];
}

function openCliffs(s: GameState, c: Cliffs): EventNotice[] {
  const role = roleOf(s, c);
  const [a, b] = c.south;
  const allied = !b || !!pactBetween(s, a, b);
  const base = cityById(s, c.base).name;
  if (role === 'south' && !allied) {
    const other = c.south.find((f) => f !== playerForce(s).id)!;
    return [{
      eventId: 'cliffs:join', title: '장강의 전운', scene: { bg: 'river', who: [forceOf(s, c.north)!.rulerId, forceOf(s, other)!.rulerId] },
      text: `북쪽을 손에 넣은 ${j(nameOf(s, c.north), '이가')} ${base}에 배를 모으고 강을 건너려 한다. ${j(nameOf(s, other), '이가')} 사신을 보내 함께 막자고 청한다. 응하면 2년 동맹을 맺고, 12월의 결전에 함께 나선다.`,
      options: ['손을 잡는다', '홀로 맞선다'],
    }];
  }
  if (!allied) addPact(s, a, b, 'alliance');
  const out: EventNotice[] = allied ? [] : [{
    eventId: 'cliffs:open', title: '장강의 전운', scene: { bg: 'river', who: [forceOf(s, c.north)!.rulerId, ...c.south.map((f) => forceOf(s, f)!.rulerId)] },
    text: `${j(nameOf(s, c.north), '이가')} 북쪽을 손에 넣고 ${base}에 배를 모았다. ${j(nameOf(s, a), '과와')} ${j(nameOf(s, b), '이가')} 손을 잡고 강을 지킨다.`,
  }];
  return role ? [...out, prepNotice(s, c, role)] : out;
}

/** 불길 그림에는 주유와 제갈량이 있다: 둘 다 이번 결전의 남군에 있을 때만 쓴다 */
export function fireArt(s: GameState, south: string[]): 'cliffs-fire' | undefined {
  return ['zhouyu', 'zhugeliang'].every((id) => { const o = officer(s, id); return !!o?.forceId && !o.captiveOf && south.includes(o.forceId); }) ? 'cliffs-fire' : undefined;
}

/** 플레이어와 상관없는 결전: 불길 소식만 들려온다 */
function farFire(s: GameState, c: Cliffs): EventNotice {
  c.phase = 'over';
  const lost = burnBase(s, c, 0.5);
  return { eventId: 'red-cliffs', title: title(c) === '적벽대전' ? '적벽의 불길' : '장강의 불길', scene: { bg: 'fire', who: [forceOf(s, c.north)!.rulerId], art: fireArt(s, c.south) },
    text: `동남풍을 탄 ${c.south.map((f) => nameOf(s, f)).join('·')}의 화공선이 ${nameOf(s, c.north)}의 배를 덮쳤다. ${cityById(s, c.base).name}의 병사 ${lost.toLocaleString()}명을 잃고 병량이 불탔다.` };
}
function burnBase(s: GameState, c: Cliffs, rate: number): number {
  const b = cityById(s, c.base);
  const lost = Math.floor(b.troops * rate);
  b.troops -= lost;
  b.training = Math.max(0, b.training - 20);
  b.food = Math.floor(b.food * 0.6);
  return lost;
}

// ── 준비 ──
const PLOTS: Record<Plot, { label: string; about: string }> = {
  arrows: { label: '화살 얻기', about: '안개 속에 짚단 실은 배를 띄운다 (우리 궁병 피해 +20%)' },
  chain: { label: '배 묶기', about: '사람을 보내 배를 쇠사슬로 묶게 한다 (불이 훨씬 잘 번진다)' },
  defector: { label: '거짓 항복', about: '장수를 거짓으로 항복시킨다 (화공 성공 +15%p, 그 장수는 멀리서도 불을 놓는다)' },
  wind: { label: '동남풍 빌기', about: '제단을 쌓고 바람을 기다린다 (바람이 이틀 일찍 바뀐다)' },
};

export function plotChance(s: GameState, c: Cliffs): number {
  const mine = strategist(s, c.south)?.stats.intelligence ?? 50;
  const theirs = best(s.officers.filter((o) => o.forceId === c.north && o.cityId === c.base && !o.captiveOf), 'intelligence')?.stats.intelligence ?? 50;
  return Math.max(0.3, Math.min(0.9, 0.7 + (mine - theirs) / 100));
}

function prepNotice(s: GameState, c: Cliffs, role: 'north' | 'south'): EventNotice {
  return role === 'south' ? southPrep(s, c) : northPrep(s, c);
}

function southPrep(s: GameState, c: Cliffs): EventNotice {
  const left = (Object.keys(PLOTS) as Plot[]).filter((p) => !c.tried.includes(p) && (p !== 'defector' || bravo(s, c)));
  const who = strategist(s, c.south);
  const turns = CLIFFS.prepRounds - c.round;
  return {
    eventId: 'cliffs:plot', title: `결전 준비 (${c.round + 1}/${CLIFFS.prepRounds})`, scene: { bg: 'river', who: who ? [who.id] : [] },
    text: `${who ? j(who.name, '이가') : '모사들이'} 강 건너 불빛을 바라보며 계책을 올린다. 결전까지 ${turns}번 준비할 수 있다. 성공할 가망은 약 ${Math.round(plotChance(s, c) * 100)}%다.\n${left.map((p) => `· ${PLOTS[p].label}: ${PLOTS[p].about}`).join('\n')}`,
    options: left.map((p) => PLOTS[p].label),
  };
}

const PLOT_OK: Record<Plot, string> = {
  arrows: '짙은 안개 속에서 북을 울리자 북군이 활을 쏘아 댔다. 짚단마다 화살이 빽빽이 꽂혀 돌아왔다. 화살 십만 개를 얻었다!',
  chain: '손님으로 간 모사의 말에 북군이 무릎을 쳤다. 멀미를 막으려고 배와 배를 쇠사슬로 묶기 시작했다.',
  defector: '매를 맞고 앙심을 품은 척한 장수의 편지를 북군이 믿었다. 결전 날, 그의 배는 의심받지 않을 것이다.',
  wind: '제단 위의 깃발이 조금씩 북쪽으로 눕기 시작했다. 바람이 예상보다 일찍 바뀔 것이다.',
};
const PLOT_NO: Record<Plot, string> = {
  arrows: '안개가 너무 일찍 걷혔다. 북군은 활을 쏘지 않았고, 배만 헛되이 돌아왔다.',
  chain: '북군의 모사가 수상히 여겨 손님을 돌려보냈다. 배는 묶이지 않았다.',
  defector: '북군이 편지를 믿지 않았다. 거짓 항복은 들통났다.',
  wind: '제단에 향을 피웠지만 바람은 여전히 북쪽에서 분다. 때가 되어야 바뀔 것이다.',
};

function applyPlot(c: Cliffs, p: Plot) {
  if (p === 'arrows') c.arrows = true;
  else if (p === 'chain') c.linked = true;
  else if (p === 'defector') c.defector = true;
  else c.windDay = CLIFFS.prayedWind;
}

const SCOUT = [
  { id: 'arrows', title: '안개 속의 북소리', text: '새벽 강에 짙은 안개가 끼었다. 안개 너머에서 북소리와 함성이 울리고, 배 그림자가 다가온다. 정말 쳐들어온 것이라면 막지 않을 때 군사를 잃는다.', options: ['활을 쏘아 막는다', '안개가 걷힐 때까지 지켜본다'] },
  { id: 'chain', title: '흔들리는 배', text: '북쪽에서 온 병사들이 뱃멀미로 쓰러지고 있다. 찾아온 손님이 배를 쇠사슬로 묶으면 땅처럼 편안해진다고 말한다. 묶으면 멀미가 사라지지만, 불이 붙으면 걷잡을 수 없다.', options: ['쇠사슬로 묶는다', '묶지 않는다'] },
  { id: 'defector', title: '강을 건너온 편지', text: '', options: ['항복을 받아들인다', '거짓이다, 물리친다'] },
] as const;

function northPrep(s: GameState, c: Cliffs): EventNotice {
  const e = SCOUT[Math.min(c.round, SCOUT.length - 1)];
  const b = bravo(s, c);
  const text = e.id === 'defector'
    ? `${b ? `남군의 ${j(b.name, '이가')}` : '남군의 장수가'} 몰래 편지를 보내 배를 이끌고 항복하겠다고 한다. 정말이라면 남군의 병사와 속사정을 함께 얻는다. 거짓이라면 결전 날 불을 품고 올 것이다.`
    : e.text;
  return { eventId: `cliffs:scout-${e.id}`, title: `${e.title} (${c.round + 1}/${CLIFFS.prepRounds})`, scene: { bg: 'river', who: e.id === 'defector' && b ? [b.id] : [forceOf(s, c.north)!.rulerId] }, text, options: [...e.options] };
}

function answerScout(s: GameState, c: Cliffs, id: string, option: number): ChoiceResult {
  const base = cityById(s, c.base);
  const trick = nextRandom(s) < 0.6; // 거짓이었는가
  if (id === 'arrows') {
    if (option === 0) {
      if (trick) { c.arrows = true; return { title: '빼앗긴 화살', text: '안개가 걷히자 짚단을 가득 실은 배가 유유히 돌아가고 있었다. 화살 십만 개를 고스란히 내주었다 (결전에서 남군 궁병 피해 +20%).' }; }
      c.morale += 5;
      return { title: '물리친 기습', text: '안개 속의 배는 진짜 기습이었다. 빗발치는 화살에 남군이 물러갔다. 군사들의 기세가 오른다 (결전 사기 +5).' };
    }
    if (trick) return { title: '빈 배', text: '안개가 걷히자 짚단만 실은 배들이 보였다. 화살을 빼앗으려는 꾀였다. 남군은 빈손으로 돌아갔다.' };
    const lost = Math.floor(base.troops * 0.08);
    base.troops -= lost;
    return { title: '안개 속의 기습', text: `안개를 틈탄 진짜 기습이었다. 강가의 진영이 무너져 병사 ${lost.toLocaleString()}명을 잃었다.` };
  }
  if (id === 'chain') {
    c.linked = option === 0;
    return option === 0
      ? { title: '이어진 배', text: '쇠사슬로 묶고 널빤지를 깔자 배 위에서도 말을 달릴 수 있게 되었다. 멀미가 가셨다. 다만 불이 붙으면 함께 탄다.' }
      : { title: '흔들리는 채로', text: '배를 묶지 않기로 했다. 병사들은 멀미에 시달리지만(결전 사기 −6), 불이 나도 옆 배로 쉽게 번지지 않는다.' };
  }
  if (option !== 0) return { title: '돌려보낸 편지', text: '편지를 물리쳤다. 거짓이었든 참이었든, 이제 강 위의 배는 모두 적이다.' };
  if (trick) { c.defector = true; return { title: '항복의 약속', text: '결전 날 푸른 깃발을 단 배로 오겠다는 답장이 왔다. 모사들은 여전히 고개를 갸웃한다.' }; }
  const from = c.south.flatMap((f) => southCities(s, c, f)).map((x) => cityById(s, x)).sort((a, b2) => b2.troops - a.troops)[0];
  const n = Math.floor(from.troops * 0.1);
  from.troops -= n;
  base.troops += n;
  return { title: '진짜 항복', text: `밤중에 배들이 건너와 깃발을 내렸다. 남군 병사 ${n.toLocaleString()}명이 우리 편이 되었다.` };
}

/** 준비를 하나 마쳤다. 모두 마쳤으면 결전으로 이어진다 */
function advance(s: GameState, c: Cliffs, r: ChoiceResult): ChoiceResult {
  c.round += 1;
  const scene = r.scene ?? { bg: 'river' as const, who: [] };
  if (c.round < CLIFFS.prepRounds) {
    if (c.solo) s.eventQueue = [prepNotice(s, c, roleOf(s, c)!), ...(s.eventQueue ?? [])];
    return { ...r, scene };
  }
  const role = roleOf(s, c)!;
  if (role === 'north' && !c.solo && nextRandom(s) < 0.4) c.windDay = CLIFFS.prayedWind + randInt(s, 0, 1);
  s.eventQueue = [eve(s, c, role), ...(s.eventQueue ?? [])];
  return { ...r, scene };
}

function eve(s: GameState, c: Cliffs, role: 'north' | 'south'): EventNotice {
  const goal = role === 'south'
    ? `${c.windDay}일째쯤 바람이 동남풍으로 바뀐다. 그때까지 나루와 본영을 지키고, 바람이 바뀌면 배를 내보내 북군의 배를 태워야 한다.`
    : '강을 건너 남군의 본영을 빼앗아야 한다. 겨울이라 북서풍이 불지만, 언제까지 이 바람이 이어질지는 알 수 없다.';
  return {
    eventId: 'cliffs:battle', title: '결전 전야', scene: { bg: 'river', who: [forceOf(s, c.north)!.rulerId, ...c.south.map((f) => forceOf(s, f)!.rulerId)] },
    text: `두 군대가 강을 사이에 두고 마주 섰다. ${goal}`,
    options: c.solo ? ['싸운다'] : role === 'north' ? ['직접 지휘한다', '장수들에게 맡긴다', '배를 돌려 물러난다'] : ['직접 지휘한다', '장수들에게 맡긴다'],
  };
}

// ── 결전 ──
export function makeCliffsBattle(s: GameState, c: Cliffs): BattleState | null {
  const role = roleOf(s, c);
  const each = c.south.length > 1 ? 3 : 5;
  const brave = bravo(s, c);
  let south = c.south.flatMap((f) => muster(s, { forceId: f, cities: southCities(s, c, f), slots: each, first: brave && c.defector ? [brave.id] : [] }));
  let north = muster(s, { forceId: c.north, cities: near(s, c.base, c.north, 2), slots: 6, first: [forceOf(s, c.north)!.rulerId] }, 0.9);
  const total = (l: typeof south) => l.reduce((a, p) => a + p.troops, 0);
  if (total(south) < 2000 || total(north) < 2000) return null;
  const ratio = CLIFFS.ratio[role ?? 'south'][s.difficulty ?? 'normal'];
  south = capTroops(south, total(north) / (ratio - CLIFFS.slack));
  north = capTroops(north, total(south) * ratio);
  const naval = (p: (typeof south)[number]) => NAVAL.includes(p.officerId ?? '') || RIVER_FORCES.includes(p.forceId ?? '') || undefined;
  const me = playerForce(s).id;
  const lead = c.south.includes(me) ? me : c.south[0];
  const front = southCities(s, c, lead)[0];
  return createRiverBattle({
    attackerForceId: c.north, defenderForceId: lead, fromCityId: c.base, cityId: front,
    setpiece: { id: 'cliffs', title: title(c), help: '강에서는 배를 타요. 물에 서툰 부대는 느리고 공격도 15% 약해요. 북군은 본영을 빼앗으면 이기고, 남군은 동남풍이 분 뒤 화공으로 배를 65% 태우거나 18일을 버티면 이겨요. 불타는 배에는 오를 수 없고, 그 위에 있으면 다쳐요.', attackerName: nameOf(s, c.north), defenderName: c.south.length > 1 ? `${c.south.map((f) => bare(s, f)).join('·')} 연합군` : nameOf(s, lead) },
    river: { windDay: c.windDay, linked: c.linked, defector: c.defector ? brave?.id ?? null : null },
    north: north.map((p) => ({ ...p, naval: naval(p), moraleBonus: c.morale + (c.linked ? 0 : CLIFFS.seasick) })),
    south: south.map((p) => ({ ...p, naval: naval(p), ...(c.arrows && p.type === 'archer' ? { atkMul: CLIFFS.arrowMul } : {}) })),
  });
}

/** 결전이 끝난 뒤 (setpiece.ts가 피해·포로를 정리한 다음 부른다) */
export function afterCliffs(s: GameState, b: BattleState) {
  const c = s.cliffs;
  if (!c) return;
  c.phase = 'after';
  const role = roleOf(s, c);
  const northWon = b.result === 'attackerWin';
  const burnt = !!b.river && burntShips(b) >= b.river.goal;
  const push = (...n: EventNotice[]) => { s.eventQueue = [...(s.eventQueue ?? []), ...n]; };
  const rulers = [forceOf(s, c.north)!.rulerId, ...c.south.map((f) => forceOf(s, f)!.rulerId)];
  if (c.solo) {
    c.phase = 'over';
    c.score = scoreCliffs(b, role === 'north');
    return;
  }
  if (northWon) {
    for (const o of s.officers) if (o.forceId && c.south.includes(o.forceId) && !isRuler(s, o.id)) o.loyalty = Math.max(0, o.loyalty - 10);
    if (c.south.length > 1) dropPact(s, c.south[0], c.south[1]);
    for (const x of near(s, c.base, c.north, 1)) cityById(s, x).training = Math.min(100, cityById(s, x).training + 10);
    push({
      eventId: 'cliffs:north-won', title: '무너진 강남의 방패', scene: { bg: 'river', who: rulers.slice(0, 1) },
      text: `${j(nameOf(s, c.north), '이가')} 장강을 건너 남군의 본영을 무너뜨렸다. 역사와는 다른 천하가 열린다. ${c.south.length > 1 ? '남쪽의 동맹은 깨지고 ' : ''}남쪽 장수들이 흔들린다 (충성 −10).`,
      ...(role === 'north' ? { options: ['항복을 권한다', '군사를 쉬게 한다'] } : {}),
    });
    if (role !== 'north') c.phase = 'over';
    return;
  }
  const lost = burnt ? burnBase(s, c, 0.25) : 0;
  push({
    eventId: 'cliffs:south-won', title: burnt ? '강을 뒤덮은 불길' : '물러가는 북군', scene: { bg: burnt ? 'fire' : 'river', who: rulers.slice(1), art: burnt ? fireArt(s, c.south) : undefined },
    text: burnt
      ? `동남풍을 탄 불길이 북군의 배를 모두 삼켰다. ${cityById(s, c.base).name}에 남은 군사 ${lost.toLocaleString()}명까지 흩어지고 병량이 불탔다.`
      : `${j(nameOf(s, c.north), '은는')} 끝내 강을 건너지 못하고 물러났다.`,
  });
  const lord = forceOf(s, c.north)!.rulerId;
  if (b.units.some((u) => u.officerId === lord) && cityById(s, c.base).forceId === c.north) push(...huarong(s, c, b, role));
  else push(...afterChase(s, c));
}

// ── 뒷이야기: 화용도 ──
function huarong(s: GameState, c: Cliffs, b: BattleState, role: 'north' | 'south' | null): EventNotice[] {
  const lord = officer(s, forceOf(s, c.north)!.rulerId)!;
  const me = playerForce(s).id;
  const south = b.units.filter((u) => u.side === 'defend' && u.officerId).flatMap((u) => { const o = officer(s, u.officerId!); return o && !o.captiveOf && !isRuler(s, o.id) ? [o] : []; });
  const mine = role === 'south' ? south.filter((o) => o.forceId === me) : south;
  const who = mine.find((o) => o.id === 'guanyu') ?? best(mine, 'war');
  if (!who) return afterChase(s, c);
  c.blocker = who.id;
  const old = lord.id === 'caocao' && who.id === 'guanyu';
  const scene = { bg: 'pass' as const, who: [lord.id, who.id], art: 'huarong' as const }; // 그림은 조조와 관우일 때만 나온다
  if (role === 'north') {
    return [{
      eventId: 'cliffs:flee', title: '화용도', scene,
      text: `진흙길을 헤치며 달아나는 ${lord.name}의 앞을 ${j(who.name, '이가')} 막아섰다. 남은 군사는 지쳐 창을 들 힘도 없다.`,
      options: [old ? '옛정에 호소한다' : '말로 길을 청한다', '힘으로 뚫는다'],
    }];
  }
  return [{
    eventId: 'cliffs:chase', title: '화용도', scene,
    text: `${j(who.name, '이가')} 좁은 길목에서 달아나는 ${j(lord.name, '을를')} 막아섰다. ${old ? '조조가 말에서 내려 옛 은혜를 이야기한다. 관우는 차마 칼을 들지 못한다. ' : ''}잡으면 북쪽은 군주를 잃고 크게 흔들린다. 놓아주면 ${j(who.name, '은는')} 의로운 이름을 얻고, 북쪽은 1년 동안 우리를 치지 않는다.`,
    options: ['사로잡는다', '놓아준다'],
  }];
}

const afterChase = (s: GameState, c: Cliffs): EventNotice[] => {
  if (roleOf(s, c) !== 'south' || cityById(s, c.base).forceId !== c.north) { c.phase = 'over'; return []; }
  const me = playerForce(s).id;
  const ally = c.south.find((f) => f !== me && forceAlive(s, f));
  const base = cityById(s, c.base).name;
  const text = `북군이 떠난 ${base}의 성문이 열려 있다. 형주와 강남을 잇는 요지다.`;
  return [ally
    ? { eventId: 'cliffs:spoils', title: '주인 없는 성', scene: { bg: 'camp', who: [forceOf(s, me)!.rulerId, forceOf(s, ally)!.rulerId] },
      text: `${text} ${nameOf(s, ally)}도 이 성을 노리고 있다.`,
      options: ['먼저 차지한다 (동맹 파기)', '잠시 빌리겠다고 설득한다', '동맹에게 양보한다'] }
    : { eventId: 'cliffs:spoils-alone', title: '주인 없는 성', scene: { bg: 'camp', who: [forceOf(s, me)!.rulerId] }, text, options: ['성을 차지한다', '들어가지 않는다'] }];
};

/** 우리 장수 중 한 명을 새 성에 보낸다 */
function occupy(s: GameState, c: Cliffs, f: string) {
  const g = best(people(s, [f]).filter((o) => !isRuler(s, o.id) && southCities(s, c, f).includes(o.cityId)), 'leadership') ?? best(people(s, [f]), 'leadership');
  takeCity(s, c.base, f, g?.id, 6000);
}

/** 사로잡힌 군주: 포로가 되고 북쪽은 새 군주를 세운다 */
function captureLord(s: GameState, c: Cliffs): string {
  const lord = officer(s, forceOf(s, c.north)!.rulerId)!;
  const me = playerForce(s);
  lord.captiveOf = me.id;
  lord.captiveRefused = false;
  lord.loyalty = 90;
  lord.cityId = officer(s, c.blocker)?.cityId ?? officer(s, me.rulerId)!.cityId;
  const next = succeed(s, c.north);
  for (const o of people(s, [c.north])) if (!isRuler(s, o.id)) o.loyalty = Math.max(0, o.loyalty - 10);
  return next;
}

/** 플레이어의 답 (eventId가 cliffs:로 시작하는 알림) */
export function chooseCliffs(s: GameState, eventId: string, option: number): ChoiceResult | null {
  const c = s.cliffs;
  if (!c) return null;
  const me = playerForce(s).id;
  const id = eventId.slice('cliffs:'.length);
  if (id === 'join') {
    const other = c.south.find((f) => f !== me)!;
    if (option === 0) addPact(s, me, other, 'alliance');
    else c.south = [me];
    s.eventQueue = [southPrep(s, c), ...(s.eventQueue ?? [])];
    return option === 0
      ? { title: '맞잡은 손', text: `${j(nameOf(s, other), '과와')} 2년 동맹을 맺었다. 두 군대가 함께 강을 지킨다.` }
      : { title: '홀로 선 깃발', text: '남의 힘을 빌리지 않고 강을 지키기로 했다.' };
  }
  if (id === 'plot') {
    const left = (Object.keys(PLOTS) as Plot[]).filter((p) => !c.tried.includes(p) && (p !== 'defector' || bravo(s, c)));
    const p = left[option] ?? left[0];
    c.tried.push(p);
    const ok = nextRandom(s) < plotChance(s, c);
    if (ok) applyPlot(c, p);
    return advance(s, c, { title: `${PLOTS[p].label}: ${ok ? '성공' : '실패'}`, text: ok ? PLOT_OK[p] : PLOT_NO[p] });
  }
  if (id.startsWith('scout-')) return advance(s, c, answerScout(s, c, id.slice('scout-'.length), option));
  if (id === 'battle') {
    if (option === 2) {
      c.phase = 'over';
      const b = cityById(s, c.base);
      b.training = Math.max(0, b.training - 10);
      return { title: '돌린 뱃머리', text: `강을 건너지 않고 배를 돌렸다. 싸우지 못한 군사들의 기운이 빠진다 (${b.name} 훈련 −10). ${title(c)}은 벌어지지 않았다.` };
    }
    const b = makeCliffsBattle(s, c);
    if (!b) {
      c.phase = 'over';
      return { title: '걷힌 전운', text: '강을 사이에 둔 두 군대 모두 싸울 군사가 모자랐다. 결전은 벌어지지 않았다.' };
    }
    s.battle = b;
    if (option === 0) return null; // 바로 전투 화면으로
    autoFight(s);
    settleSetpiece(s);
    return { title: '강에서 온 소식', text: `결전이 끝났다. ${b.setpiece!.title}의 승자는 ${s.wars![s.wars!.length - 1].fieldWon ? b.setpiece!.attackerName : b.setpiece!.defenderName}이다.` };
  }
  if (id === 'chase') {
    const lord = officer(s, forceOf(s, c.north)!.rulerId)!;
    const who = officer(s, c.blocker);
    const next = afterChase(s, c);
    s.eventQueue = [...next, ...(s.eventQueue ?? [])];
    if (option === 0) {
      if (nextRandom(s) < 0.65) {
        const heir = captureLord(s, c);
        return { title: `사로잡힌 ${lord.name}`, scene: { bg: 'pass', who: [lord.id] }, text: `달아날 길이 막힌 ${j(lord.name, '이가')} 끝내 사로잡혔다. ${heir}. 북쪽 장수들이 크게 흔들린다 (충성 −10). 포로를 어떻게 할지는 이제 우리 손에 달렸다.` };
      }
      return { title: '놓친 길목', text: `호위 장수들이 몸을 던져 막는 사이 ${j(lord.name, '은는')} 진흙길을 빠져나갔다.` };
    }
    if (who) { who.loyalty = 100; who.stats.charisma = Math.min(Math.max(who.stats.charisma, 100), who.stats.charisma + 3); }
    addPact(s, c.north, me, 'truce');
    return { title: '열린 길', text: `${j(who?.name ?? '장수', '이가')} 말머리를 돌려 길을 열어 주었다. 의로운 이름이 천하에 퍼진다 (매력 +3, 충성 100). ${j(nameOf(s, c.north), '은는')} 1년 동안 우리를 치지 않는다.` };
  }
  if (id === 'flee') {
    c.phase = 'over';
    const lord = officer(s, forceOf(s, c.north)!.rulerId)!;
    const who = officer(s, c.blocker);
    const old = lord.id === 'caocao' && who?.id === 'guanyu';
    const p = option === 0 ? (old ? 0.9 : 0.25 + lord.stats.charisma / 250) : 0.55;
    const base = cityById(s, c.base);
    if (nextRandom(s) < p) return { title: '화용도를 지나', text: option === 0 ? `${j(who?.name ?? '적장', '은는')} 한참을 말없이 서 있다가 길을 비켜 주었다. ${j(lord.name, '은는')} 무사히 돌아왔다.` : `마지막 힘을 짜내 길을 뚫었다. ${j(lord.name, '은는')} 무사히 돌아왔다.` };
    const lost = Math.floor(base.troops * 0.3);
    base.troops -= lost;
    base.gold = Math.floor(base.gold * 0.5);
    return { title: '진흙 속의 패주', text: `길을 열기 위해 군사 ${lost.toLocaleString()}명과 싣고 가던 재물을 버려야 했다. ${j(lord.name, '은는')} 겨우 목숨만 건져 돌아왔다.` };
  }
  if (id === 'spoils' || id === 'spoils-alone') {
    c.phase = 'over';
    const base = cityById(s, c.base);
    if (base.forceId !== c.north) return { title: '닫힌 성문', text: '그사이 성에는 다른 깃발이 올랐다.' };
    if (id === 'spoils-alone') {
      if (option !== 0) return { title: '강을 지키다', text: '군사를 거두어 강 남쪽을 지키기로 했다. 북군이 다시 성으로 돌아온다.' };
      occupy(s, c, me);
      return { title: `${base.name} 입성`, text: `우리 군사가 ${base.name}에 들어가 깃발을 올렸다.` };
    }
    const ally = c.south.find((f) => f !== me && forceAlive(s, f));
    if (!ally) { occupy(s, c, me); return { title: `${base.name} 입성`, text: `우리 군사가 ${base.name}에 들어가 깃발을 올렸다.` }; }
    if (option === 0) {
      const wed = pactBetween(s, me, ally)?.marriage;
      dropPact(s, me, ally);
      occupy(s, c, me);
      return { title: '먼저 오른 깃발', text: `밤새 군사를 몰아 ${j(base.name, '을를')} 차지했다. ${j(nameOf(s, ally), '이가')} 크게 노했다${wed ? '. 혼인으로 맺은 사이라 동맹만은 이어진다' : ' (동맹 파기)'}.` };
    }
    if (option === 1) {
      const mine = strategist(s, [me])?.stats.intelligence ?? 50, theirs = strategist(s, [ally])?.stats.intelligence ?? 50;
      if (nextRandom(s) < Math.max(0.2, Math.min(0.85, 0.5 + (mine - theirs) / 60))) {
        occupy(s, c, me);
        return { title: `빌린 ${base.name}`, text: `“서쪽에 자리를 잡으면 꼭 돌려드리겠소.” ${j(nameOf(s, ally), '이가')} 마지못해 고개를 끄덕였다. ${j(base.name, '을를')} 얻고 동맹도 지켰다.` };
      }
      occupy(s, c, ally);
      return { title: '통하지 않은 말', text: `${j(nameOf(s, ally), '이가')} 속셈을 꿰뚫고 먼저 군사를 보냈다. ${j(base.name, '은는')} ${nameOf(s, ally)}의 차지가 되었다. 동맹은 이어진다.` };
    }
    occupy(s, c, ally);
    if (!pactBetween(s, me, ally)?.marriage) addPact(s, me, ally, 'alliance');
    const home = cityById(s, officer(s, playerForce(s).rulerId)!.cityId);
    home.gold += 2000;
    home.food += 8000;
    return { title: '양보한 성', text: `${j(base.name, '을를')} ${nameOf(s, ally)}에 양보했다. 고마움의 표시로 금 2,000과 병량 8,000을 보내왔고, 동맹이 다시 2년으로 늘었다.` };
  }
  if (id === 'north-won') {
    c.phase = 'over';
    if (option !== 0) {
      for (const x of near(s, c.base, me, 1)) { const k = cityById(s, x); k.training = Math.min(100, k.training + 5); k.food += 3000; }
      return { title: '쉬어 가는 군사', text: '강가에서 군사를 쉬게 하고 병량을 거두었다 (가까운 도시 훈련 +5, 병량 +3,000).' };
    }
    const weak = c.south.filter((f) => owned(s, f).length > 1).sort((a, b) => owned(s, a).length - owned(s, b).length)[0];
    const target = weak && owned(s, weak).filter((x) => x.id !== officer(s, forceOf(s, weak)!.rulerId)?.cityId && x.neighbors.some((n) => cityById(s, n).forceId === me))[0];
    if (target && nextRandom(s) < 0.45) {
      const g = best(people(s, [me]).filter((o) => o.cityId === c.base && !isRuler(s, o.id)), 'leadership');
      takeCity(s, target.id, me, g?.id, 5000);
      return { title: `${target.name}의 항복`, text: `${nameOf(s, weak)}의 ${target.name} 태수가 성문을 열고 항복했다.` };
    }
    return { title: '돌아온 사신', text: '남쪽은 끝까지 싸우겠다며 사신을 돌려보냈다.' };
  }
  return null;
}

// ── 적벽만 따로 하기 ──
export const SOLO_FORCES = ['sunquan', 'liubei', 'caocao'];
export function createSolo(scenario: Scenario, forceId: string, difficulty: Difficulty, seed?: number): GameState {
  const s = createGame(scenario, seed, difficulty, forceId);
  s.month = 12;
  if (!pactBetween(s, 'sunquan', 'liubei')) addPact(s, 'sunquan', 'liubei', 'alliance');
  s.cliffs = { ...makeCliffs(s, { north: 'caocao', south: forceId === 'liubei' ? ['liubei', 'sunquan'] : ['sunquan', 'liubei'], base: 'jiangling' }), solo: true };
  s.eventQueue = [prepNotice(s, s.cliffs, roleOf(s, s.cliffs)!)];
  return s;
}

function scoreCliffs(b: BattleState, north: boolean): CliffsScore {
  const side = north ? 'attack' : 'defend';
  const won = (b.result === 'attackerWin') === north;
  const sum = (sd: string, k: 'troops' | 'maxTroops') => b.units.filter((u) => u.side === sd).reduce((a, u) => a + (k === 'troops' && u.routed ? 0 : u[k]), 0);
  const kept = sum(side, 'troops') / sum(side, 'maxTroops');
  const foe = side === 'attack' ? 'defend' : 'attack';
  const beaten = 1 - sum(foe, 'troops') / sum(foe, 'maxTroops');
  const burnt = b.river ? burntShips(b) / b.river.ships : 0;
  const lines = [
    { label: won ? '승리' : '패배', points: won ? 40 : 0 },
    { label: `지킨 우리 군사 ${Math.round(kept * 100)}%`, points: Math.round(kept * 20) },
    { label: `무너뜨린 적 ${Math.round(beaten * 100)}%`, points: Math.round(beaten * 20) },
    north ? { label: `지킨 배 ${Math.round((1 - burnt) * 100)}%`, points: Math.round((1 - burnt) * 10) } : { label: `태운 배 ${Math.round(burnt * 100)}%`, points: Math.round(Math.min(1, burnt / 0.65) * 10) },
    { label: `${Math.min(b.day, b.maxDays)}일 만에 끝남`, points: won ? Math.max(0, Math.min(10, b.maxDays - b.day)) : 0 },
  ];
  const total = lines.reduce((a, l) => a + l.points, 0);
  return { won, total, lines, grade: total >= 85 ? 'S' : total >= 72 ? 'A' : total >= 58 ? 'B' : total >= 35 ? 'C' : 'D' };
}
