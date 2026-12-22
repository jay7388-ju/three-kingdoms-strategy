// 11단계: 장수들의 인연 (의형제·일가·부부). 같은 편으로 함께 싸우면 세지고, 쉽게 갈라서지 않는다
import type { Officer } from '../data/types';
import type { GameState } from './state';

export interface Bond {
  name: string; // 화면에 보일 이름 (도원결의, 의형제, 부부 …)
  members: string[]; // 장수 id
}

export const BOND_RULES = {
  attack: 1.1, // 인연 있는 장수가 같은 전장에 살아 있으면 공격 배수 (여럿이어도 한 번만)
  leave: 0.25, // 불만으로 떠날 확률에 곱한다
  sow: -0.25, // 이간 성공률
  persuadeAway: -0.2, // 포로가 됐을 때 옛 편에 인연이 남아 있으면 등용 확률
  persuadeTo: 0.25, // 우리 편에 인연이 있으면 등용(재야·포로) 확률
  aiSurrender: 0.1, // AI에게 잡힌 포로가 항복할 확률 (원래 0.4)
  comradeWins: 3, // 함께 이긴 횟수가 이만큼이면 의형제를 맺겠다고 청한다
  comradeLoyalty: 70,
  swornRest: 6, // 의형제 청이 나온 뒤 다음 청까지 쉬는 달
};

/** 처음부터 이어진 인연 */
export const BONDS: Bond[] = [
  { name: '도원결의', members: ['liubei', 'guanyu', 'zhangfei'] },
  { name: '단금지교', members: ['sunce', 'zhouyu'] },
  { name: '하후 일가', members: ['xiahoudun', 'xiahouyuan'] },
  { name: '하북의 쌍벽', members: ['yanliang', 'wenchou'] },
  { name: '마씨 사촌', members: ['machao', 'madai'] },
  { name: '강동의 벗', members: ['zhoutai', 'jiangqin'] },
  { name: '자매', members: ['daqiao', 'xiaoqiao'] },
  { name: '부부', members: ['zhouyu', 'xiaoqiao'] },
];

export const bondsOf = (s: Pick<GameState, 'bonds'>, id: string): Bond[] =>
  [...BONDS, ...(s.bonds ?? [])].filter((b) => b.members.includes(id));

/** 인연 있는 장수들의 id (자기 제외) */
export const partnerIds = (s: Pick<GameState, 'bonds'>, id: string): string[] =>
  [...new Set(bondsOf(s, id).flatMap((b) => b.members))].filter((x) => x !== id);

/** 그 세력에 (포로가 아닌 채) 몸담은 인연이 있는가 */
export function hasPartnerIn(s: GameState, id: string, forceId: string | null): boolean {
  if (!forceId) return false;
  const ids = partnerIds(s, id);
  return s.officers.some((o) => ids.includes(o.id) && o.forceId === forceId && !o.captiveOf);
}

export const pairKey = (a: string, b: string) => [a, b].sort().join('|');

/** 이긴 전투에서 함께 끝까지 싸운 장수들의 횟수를 센다. s를 직접 바꾼다 */
export function countComrades(s: GameState, ids: string[]) {
  const c = { ...(s.comrades ?? {}) };
  for (let i = 0; i < ids.length; i++) for (let k = i + 1; k < ids.length; k++) {
    const key = pairKey(ids[i], ids[k]);
    c[key] = (c[key] ?? 0) + 1;
  }
  s.comrades = c;
}

export const swornName = (a: Officer, b: Officer) => (a.female && b.female ? '의자매' : a.female || b.female ? '의남매' : '의형제');
