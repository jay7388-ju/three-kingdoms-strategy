// 31단계: 수송. 우리 땅으로 이어진 도시로 금·병량·병력을 보낸다. 거리와 걸리는 달은 장수 이동(travel.ts)과 같다.
import type { City } from '../data/types';
import { j } from './josa';
import { cityById, nearestOwnCity, type GameState } from './state';

export const CARGO = [
  { key: 'gold', name: '금', unit: '' },
  { key: 'food', name: '병량', unit: '' },
  { key: 'troops', name: '병력', unit: '명' },
] as const;
export type CargoKey = (typeof CARGO)[number]['key'];
export type Cargo = Record<CargoKey, number>;

/** 길 위의 수송대. 먼 도시로 보낸 짐은 도착할 때까지 어느 도시에도 없다 */
export interface Shipment extends Cargo {
  forceId: string;
  toCityId: string;
  training: number; // 함께 가는 병사의 훈련도
  months: number; // 도착까지 남은 달
}

/** '금 500 · 병력 3,000명' */
export const cargoText = (c: Cargo) => CARGO.filter((x) => c[x.key] > 0).map((x) => `${x.name} ${c[x.key].toLocaleString()}${x.unit}`).join(' · ');

/** 이 도시로 오고 있는 우리 짐 */
export const incoming = (s: GameState, c: City): Shipment[] => (s.shipments ?? []).filter((x) => x.toCityId === c.id && x.forceId === c.forceId);

/** 짐을 도시에 들인다 (도시를 직접 고친다). 병사가 섞이면 훈련도는 머릿수대로 평균이 된다 */
export function unload(c: City, cargo: Cargo, training: number) {
  c.gold += cargo.gold;
  c.food += cargo.food;
  if (cargo.troops > 0) c.training = Math.round((c.training * c.troops + training * cargo.troops) / (c.troops + cargo.troops));
  c.troops += cargo.troops;
}

/** 새 달: 수송대가 한 달을 더 간다. 가던 도시를 빼앗겼으면 가까운 우리 도시로 들어간다. 도착 소식을 돌려준다 */
export function transportMonth(s: GameState): string[] {
  if (!s.shipments?.length) return [];
  const news: string[] = [];
  const left: Shipment[] = [];
  for (const x of s.shipments) {
    x.months -= 1;
    if (x.months > 0) { left.push(x); continue; }
    const goal = cityById(s, x.toCityId);
    const lost = goal.forceId !== x.forceId;
    const homeId = lost ? nearestOwnCity(s, goal.id, x.forceId) : goal.id;
    if (!homeId) continue; // 돌아갈 도시가 없으면 흩어진다
    const home = cityById(s, homeId);
    unload(home, x, x.training);
    if (s.forces.find((f) => f.id === x.forceId)?.isPlayer) news.push(`${home.name}: ${lost ? `${j(goal.name, '을를')} 빼앗겨 길을 돌린 ` : ''}수송대가 도착했다 (${cargoText(x)})`);
  }
  s.shipments = left;
  return news;
}
