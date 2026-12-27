import { readCount } from './readCount';

interface Props {
  value: number;
  onChange: (n: number) => void;
  label: string;
  /** 위·아래 화살표 키로 바꾸는 크기 */
  step?: number;
  /** 비어 있을 때 보이는 글자 */
  placeholder?: string;
}

/**
 * 병력·금·병량을 적는 칸. 0이면 비워 두어, 다 지우고 새 숫자를 바로 적을 수 있다.
 * type=number는 지운 자리에 0이 남고 '05000'처럼 보여서 쓰지 않는다.
 */
export function NumberInput({ value, onChange, label, step = 100, placeholder = '0' }: Props) {
  return (
    <input
      type="text" inputMode="numeric" enterKeyHint="done" autoComplete="off" className="num" aria-label={label} placeholder={placeholder}
      value={value || ''}
      onFocus={(e) => e.target.select()}
      onChange={(e) => onChange(readCount(e.target.value))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur(); // 휴대폰 키보드를 닫는다
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        onChange(Math.max(0, value + (e.key === 'ArrowUp' ? step : -step)));
      }}
    />
  );
}
