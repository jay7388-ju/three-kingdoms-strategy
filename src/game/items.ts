import type { Officer, Stats } from '../data/types';
import { j } from './josa';
import { nextRandom, randInt } from './random';
import { isRuler, type GameState } from './state';

/** 보물. 수치는 이 게임만의 것이다. */
export type ItemKind = 'horse' | 'weapon' | 'book' | 'treasure';

export interface Item {
  id: string;
  name: string;
  kind: ItemKind;
  bonus: Partial<Stats>;
  desc: string;
  ownerId: string | null; // 가진 장수
  cityId: string | null; // 아무도 갖지 않았다면 숨겨진 도시 (탐색으로 찾는다)
}

export const KIND_NAME: Record<ItemKind, string> = { horse: '명마', weapon: '무기', book: '서적', treasure: '보물' };

export const ITEM_RULES = {
  maxPerOfficer: 3,
  giftLoyalty: [10, 16] as [number, number], // 하사받은 장수 충성 상승 범위
  takeLoyalty: 8, // 빼앗긴 장수 충성 하락
  findBase: 0.15, // 탐색으로 보물을 찾을 기본 확률
  horseMove: 1, // 명마를 가진 장수의 부대 이동력 +1
};

const STAT_NAME: Record<keyof Stats, string> = { leadership: '통솔', war: '무력', intelligence: '지력', politics: '정치', charisma: '매력' };
export const bonusText = (b: Partial<Stats>) =>
  (Object.keys(b) as (keyof Stats)[]).map((k) => `${STAT_NAME[k]} +${b[k]}`).join(', ');

export const itemsOf = (s: GameState, officerId: string) => (s.items ?? []).filter((i) => i.ownerId === officerId);
export const hasHorse = (s: GameState, officerId: string) => itemsOf(s, officerId).some((i) => i.kind === 'horse');

function applyBonus(o: Officer, b: Partial<Stats>, sign: 1 | -1) {
  o.itemBonus = { ...(o.itemBonus ?? {}) };
  for (const k of Object.keys(b) as (keyof Stats)[]) {
    const v = (b[k] ?? 0) * sign;
    o.stats[k] = Math.max(1, o.stats[k] + v);
    o.itemBonus[k] = (o.itemBonus[k] ?? 0) + v;
    if (!o.itemBonus[k]) delete o.itemBonus[k];
  }
}

/** 보물을 장수에게 준다 (이전 주인에게서는 뗀다). 상태를 직접 바꾼다. */
export function equip(s: GameState, itemId: string, officerId: string | null, dropCityId?: string) {
  const it = (s.items ?? []).find((x) => x.id === itemId);
  if (!it) return;
  const prev = it.ownerId ? s.officers.find((o) => o.id === it.ownerId) : undefined;
  if (prev) applyBonus(prev, it.bonus, -1);
  it.ownerId = officerId;
  it.cityId = officerId ? null : dropCityId ?? prev?.cityId ?? null;
  const next = officerId ? s.officers.find((o) => o.id === officerId) : undefined;
  if (next) applyBonus(next, it.bonus, 1);
}

/** 시나리오 시작: 처음부터 가진 보물의 능력치를 더한다 */
export function initItems(s: GameState) {
  const owned = (s.items ?? []).filter((i) => i.ownerId);
  for (const it of owned) {
    const o = s.officers.find((x) => x.id === it.ownerId);
    if (o) applyBonus(o, it.bonus, 1);
    else { it.cityId = null; it.ownerId = null; }
  }
}

/** 하사: 같은 세력 장수에게 보물을 내린다. 행동을 쓰지 않는다. */
export function grantItem(state: GameState, itemId: string, toId: string): { state: GameState; ok: boolean; message: string } {
  const s = structuredClone(state);
  const it = (s.items ?? []).find((x) => x.id === itemId);
  const to = s.officers.find((o) => o.id === toId);
  const from = it?.ownerId ? s.officers.find((o) => o.id === it.ownerId) : undefined;
  if (!it || !to || !from || !to.forceId || to.forceId !== from.forceId || to.captiveOf || from.captiveOf || to.id === from.id)
    return { state, ok: false, message: '같은 세력의 다른 장수에게만 하사할 수 있다' };
  if (itemsOf(s, to.id).length >= ITEM_RULES.maxPerOfficer) return { state, ok: false, message: `한 장수는 보물을 ${ITEM_RULES.maxPerOfficer}개까지 가질 수 있다` };
  equip(s, it.id, to.id);
  const parts: string[] = [];
  if (!isRuler(s, to.id)) {
    const before = to.loyalty;
    to.loyalty = Math.min(100, to.loyalty + randInt(s, ...ITEM_RULES.giftLoyalty));
    parts.push(`${to.name} 충성 ${before} → ${to.loyalty}`);
  }
  if (!isRuler(s, from.id)) {
    const before = from.loyalty;
    from.loyalty = Math.max(0, from.loyalty - ITEM_RULES.takeLoyalty);
    parts.push(`${from.name} 충성 ${before} → ${from.loyalty}`);
  }
  const message = `${j(it.name, '을를')} ${to.name}에게 하사했다${parts.length ? ` (${parts.join(', ')})` : ''}`;
  s.log = [message, ...s.log].slice(0, 80);
  return { state: s, ok: true, message };
}

/** 탐색 중 그 도시에 숨은 보물을 찾을 수 있다. 찾았으면 문장을 돌려준다. s를 직접 바꾼다. */
export function searchItem(s: GameState, o: Officer): string | null {
  const hidden = (s.items ?? []).filter((i) => !i.ownerId && i.cityId === o.cityId);
  if (!hidden.length || itemsOf(s, o.id).length >= ITEM_RULES.maxPerOfficer) return null;
  if (nextRandom(s) >= ITEM_RULES.findBase + o.stats.intelligence / 500) return null;
  const it = hidden[randInt(s, 0, hidden.length - 1)];
  equip(s, it.id, o.id);
  return `${j(o.name, '이가')} 숨겨진 ${KIND_NAME[it.kind]} ${j(it.name, '을를')} 찾아냈다! (${bonusText(it.bonus)})`;
}

/** 장수가 떠나면 보물은 그 도시에 남는다 (다시 탐색으로 찾을 수 있다) */
export function dropItems(s: GameState, officerId: string, cityId: string) {
  for (const it of itemsOf(s, officerId)) equip(s, it.id, null, cityId);
}
