import type { City } from '../data/types';
import { j } from './josa';
import type { GameState } from './state';

/** 도시를 AI에게 맡기는 기간. 숫자는 남은 개월 수(턴 종료 횟수), true는 직접 풀 때까지 계속 */
export type Delegation = number | true;

/** 고를 수 있는 기간 */
export const DELEGATE_TERMS: Delegation[] = [3, 6, 12, true];

export const termName = (t: Delegation) => (t === true ? '계속' : `${t}개월`);

/** 맡길 때의 중점. null은 골고루 */
export type Focus = NonNullable<City['delegateFocus']> | null;

export const FOCUSES: { id: Focus; name: string; desc: string }[] = [
  { id: null, name: '골고루', desc: '도시 형편을 보고 필요한 일부터 해요.' },
  { id: 'farm', name: '농업', desc: '농업을 먼저 올려 7월 수확을 늘려요.' },
  { id: 'trade', name: '상업', desc: '상업을 먼저 올려 매달 금 수입을 늘려요.' },
  { id: 'troops', name: '군사', desc: '훈련과 징병을 먼저 하고, 금이 넉넉하면 병종도 강화해요.' },
  { id: 'wall', name: '성벽', desc: '성벽을 먼저 고치고 쌓아요. 금이 넉넉하면 성도 개축해요.' },
  { id: 'talent', name: '인재', desc: '탐색과 등용을 먼저 해요.' },
];
export const focusOf = (c: City) => FOCUSES.find((f) => f.id === (c.delegateFocus ?? null)) ?? FOCUSES[0];

/** 중점을 정한다. 기간이 끝나도 남아서 다음에 맡길 때 그대로 쓴다 */
export function setFocus(state: GameState, cityId: string, focus: Focus): GameState {
  return { ...state, cities: state.cities.map((c) => (c.id === cityId ? { ...c, delegateFocus: focus ?? undefined } : c)) };
}

/** 도시를 맡기거나(기간을 새로 정하거나) null로 직접 통치로 되돌린다 */
export function setDelegation(state: GameState, cityId: string, term: Delegation | null): GameState {
  return {
    ...state,
    cities: state.cities.map((c) => {
      if (c.id !== cityId) return c;
      const next = { ...c };
      if (term === null) delete next.delegated; else next.delegated = term;
      return next;
    }),
  };
}

/** 한 달이 지났다. 기간이 끝났으면 위임을 풀고 true를 돌려준다 (도시를 직접 고친다) */
export function passDelegatedMonth(c: City): boolean {
  if (typeof c.delegated !== 'number') return false;
  c.delegated -= 1;
  if (c.delegated > 0) return false;
  delete c.delegated;
  return true;
}

/** 턴을 넘기는 사이 기간이 끝나 직접 통치로 돌아온 도시를 알리는 말. 없으면 null */
export function delegationEndedMessage(before: GameState, after: GameState): string | null {
  const names = before.cities.filter((c) => {
    const now = after.cities.find((x) => x.id === c.id);
    return typeof c.delegated === 'number' && now?.forceId === c.forceId && !now.delegated;
  }).map((c) => c.name);
  return names.length ? `${j(names.join('·'), '은는')} 맡긴 기간이 끝나 직접 통치로 돌아왔어요` : null;
}
