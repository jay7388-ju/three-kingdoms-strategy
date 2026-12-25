// 26단계: 태수 (jay "도시 맡기기는 안되나"). 도시마다 장수 한 명을 태수로 세우면, 그 능력만큼 도시가 달마다 저절로 자란다.
import type { City, Officer } from '../data/types';
import { cityCaps } from './cityLevel';
import { j } from './josa';
import { forceOf, type GameState } from './state';

export const GOVERNOR = {
  devPer: 25, // 정치가 이만큼일 때마다 달마다 농업·상업 +1
  trainPer: 30, // 통솔이 이만큼일 때마다 달마다 훈련도 +1
  trainUntil: 60, // 태수가 저절로 올려 주는 훈련도는 여기까지
  popPer: 200, // 매력 100이면 인구가 1 + 100/200배로 는다
};

export const governorDev = (o: Officer) => Math.round(o.stats.politics / GOVERNOR.devPer);
export const governorTrain = (o: Officer) => Math.floor(o.stats.leadership / GOVERNOR.trainPer);
export const governorPop = (o: Officer | null) => (o ? 1 + o.stats.charisma / GOVERNOR.popPer : 1);
/** 태수에 어울리는 정도: 도시를 키우는 정치를 가장 크게 본다 */
export const governorScore = (o: Officer) => (o.stats.politics * 3 + o.stats.leadership + o.stats.charisma) / 5;
/** 화면에 보여 줄 태수의 효과 */
export const governorPerk = (o: Officer) => `농업·상업 +${governorDev(o)}, 훈련 +${governorTrain(o)}, 인구 증가 +${Math.round((governorPop(o) - 1) * 100)}%`;

/** 태수가 될 수 있는 장수: 그 도시에 있는 그 세력 사람 (오는 중이거나 포로면 안 된다). 어울리는 순서 */
export const governorPool = (s: GameState, c: City): Officer[] =>
  !c.forceId ? [] : s.officers.filter((o) => o.cityId === c.id && o.forceId === c.forceId && !o.captiveOf && !o.travel).sort((a, b) => governorScore(b) - governorScore(a));

/** 지금 도시를 다스리는 태수. 플레이어는 직접 고른 사람, 다른 세력은 그 도시에서 가장 어울리는 사람 */
export function governorOf(s: GameState, c: City): Officer | null {
  const pool = governorPool(s, c);
  return (forceOf(s, c.forceId)?.isPlayer ? pool.find((o) => o.id === c.governorId) : pool[0]) ?? null;
}

/** 태수를 물러나게 한다 (세우는 것은 'appoint' 명령) */
export function dismissGovernor(state: GameState, cityId: string): GameState {
  return { ...state, cities: state.cities.map((c) => { if (c.id !== cityId) return c; const next = { ...c }; delete next.governorId; return next; }) };
}

/** 월말: 태수가 도시를 돌본다 (도시를 직접 고친다). 태수가 자리를 비웠으면 알리는 말을 돌려준다 */
export function governMonth(s: GameState, c: City): string | null {
  const o = governorOf(s, c);
  if (o) {
    const caps = cityCaps(c);
    for (const k of ['agriculture', 'commerce'] as const) c[k] = Math.max(c[k], Math.min(caps[k], c[k] + governorDev(o)));
    if (c.troops > 0) c.training = Math.max(c.training, Math.min(GOVERNOR.trainUntil, c.training + governorTrain(o)));
    return null;
  }
  if (!c.governorId) return null;
  const old = s.officers.find((x) => x.id === c.governorId);
  delete c.governorId;
  return forceOf(s, c.forceId)?.isPlayer ? `${c.name}: ${old ? `태수 ${j(old.name, '이가')} 떠나` : '태수를 잃어'} 자리가 비었다` : null;
}
