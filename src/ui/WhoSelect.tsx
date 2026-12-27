import type { Officer } from '../data/types';
import { statLine } from './commandTargets';

const total = (o: Officer) => Object.values(o.stats).reduce((a, b) => a + b, 0);

/** 누가 맡아도 결과가 같은 일에는, 다른 일에 덜 아까운 장수를 먼저 권한다 */
export const leastNeeded = (free: Officer[]) => [...free].sort((a, b) => total(a) - total(b));

/** 누가 맡아도 결과가 같은 명령(수송·병량 사기)의 장수 고르기 */
export function WhoSelect({ list, value, onChange }: { list: Officer[]; value: string | null; onChange: (id: string) => void }) {
  return (
    <label className="cargo-who"><span>맡을 장수</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {list.map((o) => <option key={o.id} value={o.id}>{o.name} ({statLine(o)})</option>)}
      </select>
      <small>이번 달 명령을 하나 쓰고 도시에 남아요. 누가 맡아도 결과는 같아요.</small>
    </label>
  );
}
