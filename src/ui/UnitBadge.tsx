import type { UnitType } from '../battle/types';
import { fanIconSvg, unitIconSvg } from '../render/unitIcon';

/** 병종 표지. 옆에 병종 이름이 글로 있으므로 읽기 프로그램에는 숨긴다 */
export function UnitBadge({ type }: { type: UnitType }) {
  return <img className="unit-badge" alt="" aria-hidden src={`data:image/svg+xml,${encodeURIComponent(unitIconSvg(type))}`} />;
}

/** 책사 표지 (흰 깃털 부채) */
export function FanBadge() {
  return <img className="unit-badge" alt="책사" title="책사" src={`data:image/svg+xml,${encodeURIComponent(fanIconSvg)}`} />;
}
