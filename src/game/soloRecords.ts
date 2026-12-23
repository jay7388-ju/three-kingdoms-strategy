// 단판 기록: 최고 점수에서 훈장·칭호·본편 보상·맹장전이 모두 나온다 (따로 저장하지 않는다)
import { equip, ITEM_RULES, itemsOf, type Item } from './items';
import { SOLO } from './solo';
import { gradeOf, type Grade, type SoloId } from './soloScore';
import { cityById, playerForce, type GameState } from './state';

/** '전투:세력' 또는 '전투:세력:elite' → 최고 점수 */
export type SoloRecords = Record<string, number>;
export const SOLO_IDS = Object.keys(SOLO) as SoloId[];
export const recordKey = (id: SoloId, forceId: string, elite = false) => `${id}:${forceId}${elite ? ':elite' : ''}`;

const KEY = 'tk-solo-best', OLD = 'tk-cliffs-best'; // OLD: 적벽만 있던 때의 기록 (세력 → 점수)
const load = (key: string): SoloRecords => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}');
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number')) : {};
  } catch { return {}; }
};
export const withScore = (r: SoloRecords, key: string, total: number): SoloRecords => ({ ...r, [key]: Math.max(r[key] ?? 0, total) });
export function readRecords(): SoloRecords {
  return Object.entries(load(OLD)).reduce((r, [f, n]) => withScore(r, recordKey('cliffs', f), n), load(KEY));
}
export function writeRecords(r: SoloRecords) {
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* 저장이 막혀 있으면 넘긴다 */ }
}

// ── 훈장 ──
export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDAL_NAME: Record<Medal, string> = { gold: '금훈장', silver: '은훈장', bronze: '동훈장' };
const MEDAL: Partial<Record<Grade, Medal>> = { S: 'gold', A: 'silver', B: 'bronze' };
/** S는 금, A는 은, B는 동 */
export const medalOf = (r: SoloRecords, id: SoloId, forceId: string, elite = false): Medal | null => {
  const total = r[recordKey(id, forceId, elite)];
  return total === undefined ? null : MEDAL[gradeOf(total)] ?? null;
};
export const medalCount = (r: SoloRecords) => SOLO_IDS.flatMap((id) => SOLO[id].forces.flatMap((f) => [medalOf(r, id, f), medalOf(r, id, f, true)])).filter(Boolean).length;

const RANK = ['D', 'C', 'B', 'A', 'S'];
/** 그 전투를 이 세력들 가운데 하나로 grade 이상 받았는가 */
const got = (r: SoloRecords, id: SoloId, grade: Grade, forces = SOLO[id].forces, modes = [false, true]) =>
  forces.some((f) => modes.some((e) => RANK.indexOf(gradeOf(r[recordKey(id, f, e)] ?? 0)) >= RANK.indexOf(grade)));

/** S를 한 번 받은 전투는 맹장전이 열린다 */
export const eliteOpen = (r: SoloRecords, id: SoloId) => got(r, id, 'S');

// ── 칭호 (뒤로 갈수록 높다) ──
export const TITLES: { name: string; how: string; earned: (r: SoloRecords) => boolean }[] = [
  { name: '동남풍을 부른 자', how: '적벽에서 손권이나 유비로 A 이상', earned: (r) => got(r, 'cliffs', 'A', ['sunquan', 'liubei']) },
  { name: '장강을 건넌 자', how: '적벽에서 조조로 A 이상', earned: (r) => got(r, 'cliffs', 'A', ['caocao']) },
  { name: '오소의 밤손님', how: '관도에서 조조로 A 이상', earned: (r) => got(r, 'guandu', 'A', ['caocao']) },
  { name: '하북의 패자', how: '관도에서 원소로 A 이상', earned: (r) => got(r, 'guandu', 'A', ['yuanshao']) },
  { name: '여포를 꺾은 자', how: '호로관에서 연합군으로 A 이상', earned: (r) => got(r, 'hulao', 'A', ['liubei', 'caocao', 'sunjian']) },
  { name: '철벽의 관문지기', how: '호로관에서 동탁으로 A 이상', earned: (r) => got(r, 'hulao', 'A', ['dongzhuo']) },
  { name: '세 전장의 승자', how: '세 전투 모두 A 이상', earned: (r) => SOLO_IDS.every((id) => got(r, id, 'A')) },
  { name: '맹장을 이긴 맹장', how: '맹장전에서 A 이상', earned: (r) => SOLO_IDS.some((id) => got(r, id, 'A', undefined, [true])) },
  { name: '백전백승', how: '세 전투 모두 S', earned: (r) => SOLO_IDS.every((id) => got(r, id, 'S')) },
  { name: '천하무쌍', how: '세 전투의 맹장전 모두 A 이상', earned: (r) => SOLO_IDS.every((id) => got(r, id, 'A', undefined, [true])) },
];
export const titlesOf = (r: SoloRecords) => TITLES.filter((t) => t.earned(r)).map((t) => t.name);

// ── 본편 보상: 새 게임을 시작할 때 하나만 가져간다 ──
export interface Reward { id: string; name: string; desc: string; from?: SoloId; gold?: number; item?: Omit<Item, 'ownerId' | 'cityId'> }
const relic = (from: SoloId, item: Omit<Item, 'ownerId' | 'cityId'>, desc: string): Reward => ({ id: item.id, name: item.name, desc, from, item });
export const REWARDS: Reward[] = [
  { id: 'gold', name: '군자금', desc: '금 +1,500', gold: 1500 },
  relic('cliffs', { id: 'solo-fan', name: '백우선', kind: 'treasure', bonus: { intelligence: 3 }, desc: '적벽의 바람을 부르던 흰 깃털 부채' }, '지력 +3'),
  relic('guandu', { id: 'solo-banner', name: '관도의 군기', kind: 'treasure', bonus: { leadership: 3 }, desc: '관도수 위에 끝까지 서 있던 깃발' }, '통솔 +3'),
  relic('hulao', { id: 'solo-crown', name: '자금관', kind: 'treasure', bonus: { war: 3 }, desc: '호로관에서 여포가 쓰던 금빛 관' }, '무력 +3'),
];
/** 어느 전투든 A 이상이면 군자금, 그 전투의 보물은 그 전투에서 A 이상이면 */
export const openRewards = (r: SoloRecords) => REWARDS.filter((w) => (w.from ? [w.from] : SOLO_IDS).some((id) => got(r, id, 'A')));

/** 새 게임에 보상을 넣는다 (s를 바꿔 돌려준다). 보물은 군주가 갖고, 군주가 이미 셋을 가졌으면 곁의 장수가 맡는다 */
export function applyReward(s: GameState, rewardId: string | null): GameState {
  const w = REWARDS.find((x) => x.id === rewardId);
  const lord = s.officers.find((o) => o.id === playerForce(s).rulerId)!;
  if (w?.gold) cityById(s, lord.cityId).gold += w.gold;
  if (w?.item) {
    const near = s.officers.filter((o) => o.forceId === lord.forceId && o.cityId === lord.cityId && o.id !== lord.id).sort((a, b) => b.stats.leadership - a.stats.leadership);
    const keeper = [lord, ...near].find((o) => itemsOf(s, o.id).length < ITEM_RULES.maxPerOfficer) ?? lord;
    s.items = [...(s.items ?? []), { ...structuredClone(w.item), ownerId: null, cityId: null }];
    equip(s, w.item.id, keeper.id);
  }
  return s;
}

/** 이번 점수로 새로 얻은 것들 (결과 화면에 보여 줄 문장) */
export function gains(before: SoloRecords, after: SoloRecords, id: SoloId, forceId: string, elite: boolean): string[] {
  const out: string[] = [];
  const medal = medalOf(after, id, forceId, elite);
  if (medal && medal !== medalOf(before, id, forceId, elite)) out.push(`${elite ? '맹장전 ' : ''}${MEDAL_NAME[medal]}`);
  const had = titlesOf(before);
  out.push(...titlesOf(after).filter((t) => !had.includes(t)).map((t) => `칭호 「${t}」`));
  if (!eliteOpen(before, id) && eliteOpen(after, id)) out.push(`${SOLO[id].title} 맹장전이 열렸어요`);
  const open = openRewards(before);
  const fresh = openRewards(after).filter((w) => !open.includes(w));
  if (fresh.length) out.push(`새 게임 보상: ${fresh.map((w) => w.name).join(', ')}`);
  return out;
}
