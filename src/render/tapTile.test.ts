import { describe, expect, it } from 'vitest';
import type { BattleUnit } from '../battle/types';
import { tapTile } from './tapTile';

const unit = (id: string, x: number, y: number, routed = false) => ({ id, x, y, routed }) as BattleUnit;
const field = (...units: BattleUnit[]) => ({ width: 20, height: 15, units });
const marks = (m: Partial<Record<'move' | 'attack' | 'special', string[]>> = {}) => ({ move: new Set(m.move), attack: new Set(m.attack), special: new Set(m.special) });

describe('전장 누르기', () => {
  const b = field(unit('a', 19, 14));
  it('오른쪽 아래 구석 부대는 전장 밖을 살짝 눌러도 골라진다', () => {
    expect(tapTile(b, marks(), 20.3, 15.4, 1.4)).toEqual({ x: 19, y: 14 });
    expect(tapTile(b, marks(), 18.6, 14.5, 1.4)).toEqual({ x: 19, y: 14 });
  });
  it('멀거나 마우스면 누른 칸 그대로다', () => {
    expect(tapTile(b, marks(), 10.5, 5.5, 1.4)).toEqual({ x: 10, y: 5 });
    expect(tapTile(b, marks(), 18.6, 14.5, 0)).toEqual({ x: 18, y: 14 });
    expect(tapTile(b, marks(), 20.3, 14.5, 0)).toBeNull();
  });
  it('이동할 칸이나 다른 부대를 바로 누르면 그 칸이다', () => {
    expect(tapTile(b, marks({ move: ['18,14'] }), 18.9, 14.5, 1.4)).toEqual({ x: 18, y: 14 });
    expect(tapTile(field(unit('a', 19, 14), unit('b', 18, 14)), marks(), 18.9, 14.5, 1.4)).toEqual({ x: 18, y: 14 });
  });
  it('빗나간 손가락으로 공격하거나 계략을 쓰지 않는다', () => {
    expect(tapTile(b, marks({ attack: ['19,14'] }), 18.9, 14.5, 1.4)).toEqual({ x: 18, y: 14 });
    expect(tapTile(b, marks({ special: ['19,14'] }), 18.9, 14.5, 1.4)).toEqual({ x: 18, y: 14 });
  });
  it('무너진 부대로는 잇지 않는다', () => {
    expect(tapTile(field(unit('a', 19, 14, true)), marks(), 18.9, 14.5, 1.4)).toEqual({ x: 18, y: 14 });
  });
});
