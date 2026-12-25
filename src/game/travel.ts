// 26단계: 먼 도시로 이동. 내 땅으로 이어진 도시면 어디든 가고, 멀수록 오래 걸린다.
import type { City, Officer } from '../data/types';
import { j } from './josa';
import { cityById, type GameState } from './state';

export const TRAVEL = { citiesPerMonth: 2 }; // 이웃 도시를 지난 뒤로는 한 달에 이만큼씩 더 간다

/** 우리 도시만 지나서 갈 수 있는 우리 도시와 거리(길 수). 가까운 순서 */
export function reachable(s: GameState, from: City): { city: City; steps: number }[] {
  const seen = new Set([from.id]);
  const out: { city: City; steps: number }[] = [];
  let edge = [from];
  for (let steps = 1; edge.length; steps++) {
    const next: City[] = [];
    for (const c of edge) for (const id of c.neighbors) {
      if (seen.has(id)) continue;
      seen.add(id);
      const to = cityById(s, id);
      if (!from.forceId || to.forceId !== from.forceId) continue;
      next.push(to);
      out.push({ city: to, steps });
    }
    edge = next;
  }
  return out;
}

/** 도착할 때까지 턴을 몇 번 넘기는가. 0이면 바로 도착해서 다음 달부터 명령할 수 있다 */
export const travelMonths = (steps: number) => (steps <= 1 ? 0 : 1 + Math.ceil((steps - 1) / TRAVEL.citiesPerMonth));
export const travelText = (months: number) => (months ? `${months}달 뒤 도착` : '바로 도착');

/** 길을 떠난다 (장수를 직접 고친다). 오는 중인 장수는 cityId가 가는 도시이고 travel이 붙어 있다 */
export function depart(o: Officer, to: City, steps: number) {
  o.cityId = to.id;
  const months = travelMonths(steps);
  if (months) o.travel = months;
}

/** 새 달: 길 위의 장수가 한 달을 더 간다. 아직 못 닿았으면 이번 달에는 명령을 받지 못한다. 도착 소식을 돌려준다 */
export function travelMonth(s: GameState): string[] {
  const home = new Map<string, string[]>();
  for (const o of s.officers) {
    if (!o.travel) continue;
    // 그사이 주인을 잃거나 붙잡혔으면 이동은 없던 일이 된다
    if (!o.forceId || o.captiveOf) { delete o.travel; continue; }
    o.travel -= 1;
    if (o.travel > 0) { s.acted.push(o.id); continue; }
    delete o.travel;
    if (s.forces.find((f) => f.id === o.forceId)?.isPlayer) home.set(o.cityId, [...(home.get(o.cityId) ?? []), o.name]);
  }
  return [...home].map(([id, names]) => `${cityById(s, id).name}: ${j(names.join('·'), '이가')} 도착했다`);
}
