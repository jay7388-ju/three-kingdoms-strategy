import { activeCoalition, COALITION, coalitionName } from '../game/coalition';
import { cityCount } from '../game/diplomacy';
import { COALITION_RENOWN, outgunned, RENOWN, renown, renownAt } from '../game/renown';
import { cityById, forceOf, playerForce, type GameState } from '../game/state';

/** 천하의 경계(내가 커질수록 오르는 난이도)와 반대 연합의 상태 */
export function RenownPanel({ state, onSelect }: { state: GameState; onSelect: (cityId: string) => void }) {
  const level = renown(state), top = RENOWN.length - 1;
  const mine = cityCount(state, playerForce(state).id);
  const c = activeCoalition(state);
  const omen = state.coalition?.stage === 'omen' ? state.coalition : null;
  const next = level < top ? renownAt(state, level + 1) : 0;
  return (
    <section className="renown">
      <h3>천하의 경계 <span className="renown-dots" role="img" aria-label={`${top}단계 가운데 ${level}단계`}>{RENOWN.slice(1).map((r, i) => <i key={r.name} className={i < level ? 'on' : ''} />)}</span> <b>{RENOWN[level].name}</b></h3>
      <p className="small">
        {level === 0 ? '세력이 커지면 적들이 우리를 경계해 더 거세져요. ' : `맞닿은 적 도시마다 달마다 병사가 ${RENOWN[level].troops.toLocaleString()}명 늘고, 더 쉽게 쳐들어와요. 세력이 줄면 다시 누그러져요. `}
        {level < top && (mine >= next && outgunned(state) ? '우리보다 병력이 많은 적이 있어 한 단계 낮아요.' : `도시 ${next}곳이면 다음 단계예요 (지금 ${mine}곳).`)}
        {!c && !omen && level === COALITION_RENOWN - 1 && ' 다음 단계에서는 반대 연합이 생길 수 있어요.'}
      </p>
      {omen && <p className="renown-omen">{Math.max(1, omen.at - state.monthsPlayed)}달 뒤 우리에게 맞서는 연합이 생길 수 있어요. 동맹을 맺은 세력은 들어가지 않아요.</p>}
      {c && (
        <div className="coalition">
          <h4>{coalitionName(state)} <small>길어도 {Math.max(0, c.at + COALITION.months - state.monthsPlayed)}개월 남음</small></h4>
          <p>{c.members.map((m) => { const f = forceOf(state, m)!; return <span key={m} className="coalition-member"><i style={{ background: f.color }} />{f.name}{m === c.leader && ' (맹주)'}</span>; })}</p>
          <div className="unity"><span>결속</span><div className="unity-bar"><div style={{ width: `${c.unity}%` }} /></div><b>{c.unity}</b></div>
          {c.strike?.month === state.monthsPlayed
            ? <button className="strike" onClick={() => onSelect(c.strike!.cityId)}>이번 달이 끝나면 {cityById(state, c.strike.cityId).name} 총공격</button>
            : <p className="small">다음 총공격 소식까지 {Math.max(1, c.next - state.monthsPlayed)}달쯤</p>}
          <p className="small">물리치거나 도시를 빼앗으면 결속이 떨어지고, 0이 되면 흩어져요. 휴전·동맹을 맺은 세력은 빠져요. 한 세력에 사신은 한 달에 한 번이고, 맹주는 결속이 {COALITION.waver}보다 낮아야 만나 줘요.</p>
        </div>
      )}
    </section>
  );
}
