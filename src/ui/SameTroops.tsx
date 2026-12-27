import { evenShare } from './evenTroops';
import { NumberInput } from './NumberInput';

/** 고른 부대의 병력을 숫자 하나로 한꺼번에 맞추는 줄. 부대가 둘 이상일 때만 나온다 */
export function SameTroops({ values, available, label = '모두 같게', onSet }: { values: number[]; available: number; label?: string; onSet: (troops: number) => void }) {
  if (values.length < 2) return null;
  const same = values.every((v) => v === values[0]);
  return (
    <div className="same-troops">
      <b>{label}</b>
      <span><NumberInput label={`${label}: 부대마다 병력`} step={500} value={same ? values[0] : 0} placeholder={same ? '0' : '제각각'} onChange={onSet} /> 명씩</span>
      <span>
        <button type="button" className="mini-btn" onClick={() => onSet(evenShare(available / 2, values.length))}>절반 나누기</button>
        <button type="button" className="mini-btn" onClick={() => onSet(evenShare(available, values.length))}>전부 나누기</button>
      </span>
    </div>
  );
}
