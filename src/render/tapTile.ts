import type { BattleState } from '../battle/types';
import type { Highlight } from './BattleView';

/** 손가락이 이만큼(화면 픽셀) 빗나가도 그 부대를 누른 것으로 본다 */
export const TAP_SLACK = 24;

type Marks = Pick<Highlight, 'move' | 'attack' | 'special'>;

/**
 * 누른 자리가 뜻하는 칸. (px, py)는 칸 단위 좌표, slack은 봐줄 거리(칸 단위, 마우스는 0).
 * 부대나 색칠한 칸을 바로 눌렀으면 그대로 따르고, 빈 곳이면 가까운 부대로 잇는다.
 * 공격은 되돌릴 수 없으므로 칠 수 있는 적으로는 잇지 않고, 계략 대상을 고르는 중에도 잇지 않는다.
 */
export function tapTile(b: Pick<BattleState, 'width' | 'height' | 'units'>, h: Marks, px: number, py: number, slack: number): { x: number; y: number } | null {
  const x = Math.floor(px), y = Math.floor(py), key = `${x},${y}`;
  const inside = x >= 0 && y >= 0 && x < b.width && y < b.height;
  const up = b.units.filter((u) => !u.routed);
  const exact = inside && (up.some((u) => u.x === x && u.y === y) || h.move.has(key) || h.attack.has(key) || h.special.has(key));
  if (!exact && slack > 0 && !h.special.size) {
    let best: { x: number; y: number } | null = null, near = slack;
    for (const u of up) {
      const d = Math.hypot(u.x + 0.5 - px, u.y + 0.5 - py);
      if (d <= near && !h.attack.has(`${u.x},${u.y}`)) { best = { x: u.x, y: u.y }; near = d; }
    }
    if (best) return best;
  }
  return inside ? { x, y } : null;
}
