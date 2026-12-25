import type { ReactNode } from 'react';
import { seasonOf } from '../game/state';

const KEY: Record<string, string> = { 봄: 'spring', 여름: 'summer', 가을: 'autumn', 겨울: 'winter' };

const turn = (n: number, node: ReactNode) => Array.from({ length: n }, (_, i) => <g key={i} transform={`rotate(${(360 / n) * i} 12 12)`}>{node}</g>);

const ICON: Record<string, ReactNode> = {
  spring: <>{turn(5, <ellipse cx={12} cy={6.6} rx={3.3} ry={4.3} fill="currentColor" />)}<circle cx={12} cy={12} r={2.2} fill="#f6d46a" /></>,
  summer: <><circle cx={12} cy={12} r={4.8} fill="currentColor" />{turn(8, <path d="M12 1.6V4.8" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />)}</>,
  autumn: <><path d="M12 2C18 6 19.5 12 12 18.5C4.5 12 6 6 12 2Z" fill="currentColor" /><path d="M12 7V22.5" stroke="#5a2408" strokeWidth={1.5} strokeLinecap="round" /></>,
  winter: <>{turn(6, <path d="M12 12V2M12 5.8L9.4 3.4M12 5.8L14.6 3.4" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" fill="none" />)}</>,
};

/** 위 막대의 날짜: 큰 달 글자, 계절 색 표지, 한 해 열두 달 중 지금 자리 */
export function SeasonBadge({ year, month }: { year: number; month: number }) {
  const season = seasonOf(month);
  return (
    <span className="when">
      <span className="date">{year}년 <b>{month}월</b></span>
      <span className={`season ${KEY[season]}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{ICON[KEY[season]]}</svg>{season}
      </span>
      <span className="months" aria-hidden="true" title={`한 해 열두 달 중 ${month}월`}>
        {Array.from({ length: 12 }, (_, i) => <i key={i} className={`${KEY[seasonOf(i + 1)]} ${i + 1 === month ? 'now' : ''}`} />)}
      </span>
    </span>
  );
}
