import type { Terrain, UnitType } from './types';

export const BATTLE = {
  width: 16,
  height: 12,
  maxDays: 30,
  maxUnits: 5, // 한쪽 최대 부대 수
  baseDamage: 0.22, // 공격력 대비 피해 비율
  counterRate: 0.5, // 근접 공격을 받으면 이만큼 반격
  rangedRate: 0.8, // 궁병 원거리 공격 배율
  counterBonus: 1.3, // 상성 우세
  counterPenalty: 0.8, // 상성 열세
  moraleLossPerTroopShare: 60, // 병력 1% 잃을 때 사기 0.6 감소
  moraleWinGain: 4, // 공격해 이긴 쪽 사기 상승
  captureChance: 0.25, // 장수 부대가 무너질 때 사로잡힐 확률
  duelCaptureBonus: 0.35, // 일기토에서 져서 무너지면 추가 확률
  tacticRange: 3, // 계략 사거리
  duelRounds: 10,
};

export type TacticId = 'fire' | 'confuse' | 'rally';
export const TACTICS: Record<TacticId, { name: string; desc: string; enemy: boolean; minInt: number }> = {
  fire: { name: '화계', desc: '불을 놓아 병력과 사기를 깎는다. 숲에서 더 강하고 강·성에서는 약하다', enemy: true, minInt: 50 },
  confuse: { name: '혼란', desc: '적 부대를 이틀 동안 움직이지 못하게 한다', enemy: true, minInt: 60 },
  rally: { name: '고무', desc: '아군 부대(자신 포함)의 사기를 올린다', enemy: false, minInt: 40 },
};

export const UNIT_INFO: Record<UnitType, { name: string; move: number; range: number; atk: number; def: number; beats: UnitType }> = {
  spear: { name: '창병', move: 4, range: 1, atk: 1.0, def: 1.15, beats: 'cavalry' },
  cavalry: { name: '기병', move: 6, range: 1, atk: 1.2, def: 0.95, beats: 'archer' },
  archer: { name: '궁병', move: 3, range: 2, atk: 0.9, def: 0.85, beats: 'spear' },
};

/** 이동 비용. Infinity = 못 들어감 */
export function moveCost(t: Terrain, type: UnitType): number {
  switch (t) {
    case 'plain': return 1;
    case 'forest': return type === 'cavalry' ? 3 : 2;
    case 'hill': return 2;
    case 'mountain': return type === 'cavalry' ? Infinity : 3;
    case 'river': return Infinity;
    case 'castle': return 1;
    case 'keep': return 1;
  }
}

/** 지형 방어 배율 (받는 피해에 곱함) */
export const TERRAIN_DEFENSE: Record<Terrain, number> = {
  plain: 1, forest: 0.85, hill: 0.85, mountain: 0.75, river: 1, castle: 0.8, keep: 0.7,
};

export const TERRAIN_NAME: Record<Terrain, string> = {
  plain: '평지', forest: '숲', hill: '언덕', mountain: '산', river: '강', castle: '성곽', keep: '본성',
};
