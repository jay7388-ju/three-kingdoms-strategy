// 54단계: 위세. 플레이어가 커질수록 다른 세력이 단계별로 더 자주, 더 과감하게, 더 많은 병력으로 맞선다.
// 처음에 고른 난이도는 바탕값이고, 위세가 그 위에 얹힌다. 세력이 줄면 단계도 내려간다.
import { SCENARIOS } from '../data/scenarios';
import { borders, cityCount, forceAlive, strengthOf } from './diplomacy';
import type { EventNotice } from './events';
import { DIFFICULTY } from './rules';
import { cityById, playerForce, type GameState } from './state';

export interface RenownLevel {
  name: string;
  share: number; // 온 도시 가운데 이만큼을 가지면 이 단계
  need: number; // 플레이어 도시를 칠 때 필요한 전력 비에 곱한다
  aggression: number; // 플레이어와 맞닿은 세력의 출진 확률에 곱한다
  rest: number; // 출진한 뒤 쉬는 달에서 뺀다
  troops: number; // 플레이어와 맞닿은 적 도시마다 달마다 늘어나는 병사 (병량도 같은 만큼)
  gold: number; // 같은 도시에 달마다 더 들어오는 금
  training: number; // 같은 도시의 훈련도가 달마다 오르는 양
}

export const RENOWN: RenownLevel[] = [
  { name: '평온', share: 0, need: 1, aggression: 1, rest: 0, troops: 0, gold: 0, training: 0 },
  { name: '주목', share: 1 / 6, need: 0.9, aggression: 1.25, rest: 0, troops: 300, gold: 50, training: 1 },
  { name: '경계', share: 1 / 4, need: 0.8, aggression: 1.5, rest: 1, troops: 600, gold: 100, training: 2 },
  { name: '공포', share: 1 / 3, need: 0.72, aggression: 1.7, rest: 1, troops: 800, gold: 200, training: 3 },
  { name: '공적', share: 1 / 2, need: 0.65, aggression: 1.9, rest: 2, troops: 1000, gold: 300, training: 4 },
];
export const RENOWN_TRAINING_MAX = 80; // 위세로 오르는 적의 훈련도는 여기까지
export const COALITION_RENOWN = 3; // 이 단계부터 반대 연합이 생길 수 있다

/** 그 단계가 되는 내 도시 수. 처음부터 도시가 많은 세력은 시작보다 단계 수만큼은 늘려야 한다 */
export function renownAt(s: GameState, level: number): number {
  if (level <= 0) return 0;
  const start = SCENARIOS.find((x) => x.id === s.scenarioId)?.cities.filter((c) => c.forceId === playerForce(s).id).length ?? 0;
  const base = Math.ceil(s.cities.length * RENOWN[level].share);
  return start >= Math.ceil(s.cities.length * RENOWN[1].share) ? Math.max(base, start + level) : base;
}

/** 지금 단계. 도시 수로 정하고, 병력이 가장 센 적보다 적으면 한 단계 낮다. 저장해 두지 않으므로 약해지면 바로 내려간다 */
export function renown(s: GameState): number {
  const me = playerForce(s).id, mine = cityCount(s, me);
  let level = 0;
  while (level + 1 < RENOWN.length && mine >= renownAt(s, level + 1)) level++;
  return Math.max(0, level - (outgunned(s) ? 1 : 0));
}

/** 병력이 가장 센 적보다 적은가 */
export function outgunned(s: GameState): boolean {
  const mine = strengthOf(s, playerForce(s).id);
  return s.forces.some((f) => !f.isPlayer && forceAlive(s, f.id) && strengthOf(s, f.id) > mine);
}

/** 지금 적이 플레이어 도시를 칠 때 필요한 전력 비 (고른 난이도 × 위세) */
export const vsPlayerNeed = (s: GameState) => DIFFICULTY[s.difficulty ?? 'normal'].vsPlayerRatio * RENOWN[renown(s)].need;

/** 이 AI 세력의 출진 확률과 쉬는 달. 플레이어와 맞닿은 세력만 위세의 영향을 받는다 */
export function warlike(s: GameState, forceId: string): { aggression: number; rest: number } {
  const d = DIFFICULTY[s.difficulty ?? 'normal'];
  const r = RENOWN[borders(s, forceId, playerForce(s).id) ? renown(s) : 0];
  return { aggression: d.aggression * r.aggression, rest: Math.max(0, d.aiRest - r.rest) };
}

/** 달이 바뀔 때: 맞닿은 적 도시가 군비를 늘린다. 처음 오른 단계는 알린다. s를 직접 바꾼다 */
export function renownMonth(s: GameState, news: string[] = []): EventNotice | null {
  if (s.solo) return null;
  const me = playerForce(s).id, level = renown(s), r = RENOWN[level];
  if (level > 0) for (const c of s.cities) {
    if (!c.forceId || c.forceId === me || !c.neighbors.some((n) => cityById(s, n).forceId === me)) continue;
    c.troops += r.troops;
    c.food += r.troops;
    c.gold += r.gold;
    c.training = Math.max(c.training, Math.min(RENOWN_TRAINING_MAX, c.training + r.training));
  }
  const was = s.renownNow ?? 0;
  s.renownNow = level;
  if (level < was) news.push(`우리 세력이 약해지자 적의 기세도 누그러졌다 (천하의 경계 ${was} → ${level}단계)`);
  if (level <= (s.renownSeen ?? 0)) return null;
  s.renownSeen = level;
  if (level === COALITION_RENOWN) return null; // 이 단계는 반대 연합의 조짐이 알린다
  return {
    eventId: 'renown', title: `천하의 ${r.name === '공적' ? '공적' : r.name}`,
    text: [
      '', '우리 세력이 커지자 이웃 제후들이 눈여겨보기 시작했다. 맞닿은 적이 군사를 더 모으고 더 쉽게 쳐들어온다.',
      '제후들이 우리를 경계한다. 맞닿은 적의 병력과 훈련이 빠르게 늘고, 쉬는 틈도 짧아진다. 더 커지면 힘을 합쳐 맞설지도 모른다.',
      '', '천하의 절반이 우리 손에 있다. 남은 세력은 모두 우리를 공적으로 여기고 온 힘을 다해 맞선다.',
    ][level],
  };
}
