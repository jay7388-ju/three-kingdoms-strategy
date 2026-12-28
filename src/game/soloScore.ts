// 단판(결전만 하기)의 점수와 맹장전. 전투만 보고 정한다
import { gateCell } from '../battle/battle';
import { burntShips } from '../battle/river';
import type { BattleState, Side } from '../battle/types';
import { playerForce, type GameState } from './state';

export type SoloId = 'cliffs' | 'guandu' | 'hulao';
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';
export interface SoloScore { won: boolean; total: number; grade: Grade; lines: { label: string; points: number }[] }
/** 단판이면 게임 상태에 붙는다 */
export interface Solo { id: SoloId; elite?: boolean; score?: SoloScore }

export const GRADE_AT: [Grade, number][] = [['S', 85], ['A', 72], ['B', 58], ['C', 35], ['D', 0]];
export const gradeOf = (total: number): Grade => GRADE_AT.find(([, at]) => total >= at)![0];

/** 맹장전: 난이도 '어려움'에 더해 적의 병사를 이만큼 곱한다 */
export const ELITE: Record<SoloId, { base: number } & Record<string, number>> = {
  cliffs: { base: 1.04 },
  guandu: { base: 1.04, yuanshao: 1.03 },
  hulao: { base: 1.05, liubei: 1.03 }, // 유비로 하면 삼형제의 군사가 적어 조금만 올린다
};

const sideOf = (s: GameState, b: BattleState): Side => (b.attackerForceId === playerForce(s).id ? 'attack' : 'defend');

/** 맹장전이면 적을 강하게 한다 (b를 바꿔 돌려준다) */
export function toughen(s: GameState, b: BattleState): BattleState {
  if (!s.solo?.elite) return b;
  const e = ELITE[s.solo.id][playerForce(s).id] ?? ELITE[s.solo.id].base, mine = sideOf(s, b);
  for (const u of b.units) {
    if (u.side === mine) continue;
    u.troops = u.maxTroops = Math.round((u.maxTroops * e) / 100) * 100;
  }
  return b;
}

/** 100점: 승패 40, 남은 군사 20, 무너뜨린 적 20, 전투마다 다른 목표 10, 날짜 10 (호로관을 지키는 쪽은 날짜 대신 여포) */
export function scoreSolo(s: GameState, b: BattleState): SoloScore {
  const side = sideOf(s, b), foe: Side = side === 'attack' ? 'defend' : 'attack';
  const won = (b.result === 'attackerWin') === (side === 'attack');
  const share = (units: BattleState['units']) => {
    const max = units.reduce((a, u) => a + u.maxTroops, 0);
    return max ? Math.min(1, units.reduce((a, u) => a + (u.routed ? 0 : u.troops), 0) / max) : 0;
  };
  /** full만큼 이루면 만점 */
  const line = (label: string, rate: number, points: number, full = 1) => ({ label: `${label} ${Math.round(rate * 100)}%`, points: Math.round(Math.min(1, rate / full) * points) });
  const kept = share(b.units.filter((u) => u.side === side));
  const beaten = 1 - share(b.units.filter((u) => u.side === foe));
  const goals: SoloScore['lines'] = [];
  if (b.setpiece?.id === 'guandu') {
    const burnt = !!b.depot?.burnt;
    goals.push(side === 'attack' ? { label: burnt ? '오소의 군량을 잃음' : '오소의 군량을 지킴', points: burnt ? 0 : 10 } : { label: burnt ? '오소의 군량을 태움' : '오소를 태우지 못함', points: burnt ? 10 : 0 });
  } else if (b.setpiece?.id === 'hulao') {
    const lubu = share(b.units.filter((u) => u.officerId === 'lubu'));
    const gate = b.fort ? (b.fort.hp[gateCell(b.fort)] ?? 0) / b.fort.max[gateCell(b.fort)] : 0;
    if (side === 'attack') goals.push(line('무너뜨린 여포군', 1 - lubu, 10));
    else goals.push(line('지킨 관문', gate, 10, 0.5), line('남은 여포군', lubu, 10, 0.5));
  } else {
    const burnt = b.river ? burntShips(b) / b.river.ships : 0;
    goals.push(side === 'attack' ? line('지킨 배', 1 - burnt, 10) : line('태운 배', burnt, 10, b.river ? b.river.goal / b.river.ships : 1));
  }
  const lines = [
    { label: won ? '승리' : '패배', points: won ? 40 : 0 },
    line('지킨 우리 군사', kept, 20),
    line('무너뜨린 적', beaten, 20),
    ...goals,
  ];
  if (goals.length < 2) lines.push({ label: `${Math.min(b.day, b.maxDays)}일 만에 끝남`, points: won ? Math.max(0, Math.min(10, b.maxDays - b.day)) : 0 });
  const total = lines.reduce((a, l) => a + l.points, 0);
  return { won, total, lines, grade: gradeOf(total) };
}
