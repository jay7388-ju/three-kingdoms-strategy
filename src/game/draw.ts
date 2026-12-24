// 새 게임 장수 뽑기: 1단계로 몇 명이 올지, 2단계로 누가 올지 정한다. 뽑힌 가상 장수는 처음부터 우리 편이다
import type { Officer } from '../data/types';
import { FICTIONAL, officerGrade, type OfficerGrade } from './officers';
import { playerForce, type GameState } from './state';

export const DRAW = {
  /** 인원수마다 나올 확률(%) */
  count: { 1: 35, 2: 40, 3: 25 } as Record<number, number>,
  /** 카드 한 장의 등급 확률(%) */
  grade: { SS: 2, S: 5, A: 20, B: 40, C: 33 } as Record<OfficerGrade, number>,
  /** 처음부터 다시 뽑을 수 있는 횟수 */
  redraws: 2,
  loyalty: 85,
};

export interface Draw {
  ids: string[]; // 뽑힌 장수 (길이가 인원수). 비어 있으면 아직 1단계
  shown: string[]; // 카드를 뒤집어 본 장수
  left: number; // 남은 다시 뽑기
}
export const newDraw = (left = DRAW.redraws): Draw => ({ ids: [], shown: [], left });

export interface DrawnOfficer { id: string; name: string; female: boolean; stats: Officer['stats']; grade: OfficerGrade }
const POOL: DrawnOfficer[] = FICTIONAL.map(({ id, name, male, stats: [leadership, war, intelligence, politics, charisma] }) => {
  const stats = { leadership, war, intelligence, politics, charisma };
  return { id, name, female: !male, stats, grade: officerGrade({ id, stats }) };
});
export const drawnOfficer = (id: string) => POOL.find((o) => o.id === id)!;

function weighted<T>(rows: [T, number][], rnd: () => number): T {
  let r = rnd() * rows.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of rows) if ((r -= w) < 0) return v;
  return rows[rows.length - 1][0];
}

/** 1단계: 몇 명이 올까 */
export const drawCount = (rnd: () => number = Math.random) =>
  weighted(Object.entries(DRAW.count).map(([n, w]) => [Number(n), w]), rnd);

/** 2단계: 누가 올까. 장마다 등급을 먼저 정하고 그 등급에서 고른다. 같은 장수는 두 번 나오지 않는다 */
export function drawOfficers(count: number, rnd: () => number = Math.random): string[] {
  const rest = [...POOL], out: string[] = [];
  while (out.length < count && rest.length) {
    const grades = (Object.keys(DRAW.grade) as OfficerGrade[]).filter((g) => rest.some((o) => o.grade === g));
    const grade = weighted(grades.map((g) => [g, DRAW.grade[g]]), rnd);
    const same = rest.filter((o) => o.grade === grade);
    const o = same[Math.floor(rnd() * same.length)];
    rest.splice(rest.indexOf(o), 1);
    out.push(o.id);
  }
  return out;
}

/** 뽑힌 장수를 군주 곁에 세운다 (s를 바꿔 돌려준다). 숨어 있던 자리나 나중에 나올 명단에서는 빠진다 */
export function applyDraw(s: GameState, ids: string[]): GameState {
  const me = playerForce(s);
  const home = s.officers.find((o) => o.id === me.rulerId)!.cityId;
  const names: string[] = [];
  for (const id of ids) {
    const found = [...s.officers, ...(s.reserve ?? [])].find((o) => o.id === id);
    if (!found) continue;
    const { debutYear, hidden: _, ...o } = found;
    // 나중에 나올 장수는 나올 해의 나이로 맞춰져 있으므로, 앞당긴 만큼 먼저 태어난 것으로 한다
    const joined: Officer = { ...o, birthYear: o.birthYear - (debutYear ? debutYear - s.year : 0), forceId: me.id, cityId: home, loyalty: DRAW.loyalty };
    s.reserve = (s.reserve ?? []).filter((x) => x.id !== id);
    s.officers = [...s.officers.filter((x) => x.id !== id), joined];
    names.push(o.name);
  }
  if (names.length) s.log = [`뜻을 함께할 장수 ${names.length}명이 찾아왔다: ${names.join(', ')}`, ...s.log];
  return s;
}
