import type { Officer } from '../data/types';
import { headCrop, portraitUrl } from '../render/portrait';
import { forceOf, isRuler, type GameState } from '../game/state';

/** 장수 초상화. head를 주면 얼굴만 잘라 작은 동그라미로 보여 준다 */
export function Portrait({ state, officer: o, width = 120, head }: { state: GameState; officer: Officer; width?: number; head?: number }) {
  const f = forceOf(state, o.forceId);
  // 보물로 오른 능력치는 빼고 본래 능력치로 차림을 정한다 (보물을 주고받아도 얼굴이 바뀌지 않게)
  const b = o.itemBonus ?? {};
  const base = (k: keyof Officer['stats']) => o.stats[k] - (b[k] ?? 0);
  const src = portraitUrl({
    id: o.id, age: state.year - o.birthYear,
    leadership: base('leadership'), war: base('war'), intelligence: base('intelligence'), politics: base('politics'),
    color: f?.color ?? '#8a8178', ruler: isRuler(state, o.id), female: o.female,
  });
  if (head) {
    // 얼굴 부분만 보이게 키워서 자른다
    const crop = headCrop(o.id);
    const w = head / crop.size;
    return (
      <span className="portrait-head" style={{ width: head, height: head, borderColor: f?.color ?? '#8a8178' }}>
        <img src={src} alt="" style={{ width: w, height: w * 1.25, left: -crop.x * w, top: -crop.y * w * 1.25 }} draggable={false} />
      </span>
    );
  }
  return (
    <span className="portrait" style={{ width, height: width * 1.25 }}>
      <img src={src} alt={o.name} draggable={false} />
    </span>
  );
}
