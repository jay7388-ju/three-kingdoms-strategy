import { officerGrade } from './officers';
import type { Officer, Stats } from '../data/types';
import { killOfficer } from './events';
import { isFated } from './story';
import { j } from './josa';
import { nextRandom, randInt } from './random';
import { forceOf, isRuler, playerForce, type GameState } from './state';

/** 나이와 수명. 해마다 1월에 한 번 처리한다. */
export const LIFE = {
  deathFromAge: 60, // 이 나이부터 병으로 세상을 떠날 수 있다
  deathPerYear: 0.015, // 59세를 넘긴 한 해마다 오르는 사망 확률
  deathMax: 0.4,
  agingFrom: 55, // 이 나이부터 무력·통솔이 조금씩 줄어든다
  youthUntil: 24, // 이 나이까지는 해마다 조금씩 자란다
  debutAge: 16, // 젊은 인재가 재야에 나타나는 나이
  statFloor: 30,
};

export const ageOf = (s: GameState, o: Officer) => s.year - o.birthYear;

/** 사망 확률 (한 해) */
export const deathChance = (age: number) =>
  age < LIFE.deathFromAge ? 0 : Math.min(LIFE.deathMax, (age - (LIFE.deathFromAge - 2)) * LIFE.deathPerYear);

function bump(o: Officer, k: keyof Stats, d: number) {
  const bonus = o.itemBonus?.[k] ?? 0;
  o.stats[k] = Math.max(LIFE.statFloor + bonus, Math.min(100 + bonus, o.stats[k] + d));
}

/** 새해: 노쇠·성장, 병사, 젊은 인재 등장. 새 상태를 돌려준다. */
export function newYear(state: GameState): GameState {
  if (state.month !== 1) return state;
  const s = structuredClone(state);
  const me = playerForce(s).id;
  const news: string[] = [];

  // 병사: 나이 든 장수부터 굴린다 (군주가 죽으면 뒤를 잇는다)
  for (const o of [...s.officers]) {
    if (!s.officers.includes(o) || o.captiveOf || isFated(s, o.id)) continue;
    const age = ageOf(s, o);
    if (nextRandom(s) >= deathChance(age)) continue;
    const f = forceOf(s, o.forceId);
    const ruler = isRuler(s, o.id);
    const next = killOfficer(s, o.id);
    if (f?.isPlayer || ruler) {
      const line = `${f ? f.name + '의 ' : ''}${j(o.name, '이가')} 병으로 세상을 떠났다 (향년 ${age})${next ? '. ' + next : ''}`;
      news.push(line);
      if (f?.id === me && ruler) s.eventQueue = [...(s.eventQueue ?? []), { eventId: `death-${o.id}`, title: '군주의 죽음', text: line }];
    }
  }

  // 노쇠와 성장
  for (const o of s.officers) {
    const age = ageOf(s, o);
    if (age >= LIFE.agingFrom) {
      if (nextRandom(s) < 0.5) bump(o, 'war', -1);
      if (nextRandom(s) < 0.3) bump(o, 'leadership', -1);
    } else if (age <= LIFE.youthUntil) {
      const top = (Object.keys(o.stats) as (keyof Stats)[]).sort((a, b) => o.stats[b] - o.stats[a]).slice(0, 2);
      bump(o, top[randInt(s, 0, 1)], 1);
    }
  }

  // 젊은 인재 등장: 재야에 숨은 채로 나타나 탐색으로 찾을 수 있다
  // 가상 장수는 정해 둔 해(debutYear)에 나타난다
  const ready = (s.reserve ?? []).filter((o) => (o.debutYear ? s.year >= o.debutYear : s.year - o.birthYear >= LIFE.debutAge));
  if (ready.length) {
    s.reserve = (s.reserve ?? []).filter((o) => !ready.includes(o));
    for (const o of ready) {
      const { debutYear: _, ...rest } = o;
      s.officers.push({ ...rest, forceId: null, loyalty: 0, hidden: true });
      const city = s.cities.find((c) => c.id === o.cityId);
      const name = city?.name ?? '어딘가';
      if (officerGrade(o) === 'SS') news.push(`${name}에 하늘의 별이 내려왔다는 소문이 천하에 퍼진다!`);
      else if (o.fictional && officerGrade(o) === 'S') news.push(`${name}에 천하를 뒤흔들 기재가 숨어 있다는 소문이 돈다!`);
      else if (o.fictional) news.push(`${name} 근처에 재주 있는 인재가 숨어 있다는 소문이 돈다`);
      else news.push(`${name} 근처에 뛰어난 젊은이가 있다는 소문이 돈다`);
    }
  }

  s.log = [...news, ...s.log].slice(0, 80);
  return s;
}
