import { j } from '../game/josa';
import { playerForce, type GameState } from '../game/state';

/** 걸린 시간: 달 수를 '3년 2개월'로 */
const spanText = (months: number) => [Math.floor(months / 12) && `${Math.floor(months / 12)}년`, months % 12 && `${months % 12}개월`].filter(Boolean).join(' ') || '한 달';

/** 천하통일·멸망: 화면을 채우는 그림 위에 결과를 얹는다 */
export function Ending({ state, onQuit }: { state: GameState; onQuit: () => void }) {
  const won = state.outcome === 'victory';
  const me = playerForce(state);
  const when = `${state.year}년 ${state.month}월`;
  return (
    <div className={`ending ${won ? 'won' : 'lost'}`} role="dialog" aria-label={won ? '천하통일' : '멸망'}>
      <img src={`${import.meta.env.BASE_URL}endings/${won ? 'victory' : 'defeat'}.webp`} alt="" draggable={false} />
      <div className="ending-text">
        <h2>{won ? '천하통일' : '멸망'}</h2>
        <p>{won ? `${when}, ${j(me.name, '이가')} 천하를 통일했다!` : `${when}, ${j(me.name, '은는')} 모든 도시를 잃었다`}</p>
        <small>난세에 나선 지 {spanText(state.monthsPlayed)}</small>
        <button className="end-turn" onClick={onQuit}>처음 화면으로</button>
      </div>
    </div>
  );
}
