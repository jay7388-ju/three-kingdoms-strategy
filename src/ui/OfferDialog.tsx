import { answerOffer, DIPLO } from '../game/diplomacy';
import { forceOf, type GameState } from '../game/state';
import { j } from '../game/josa';

/** AI 세력이 보낸 동맹·휴전 제안에 답한다 */
export function OfferDialog({ state, setState }: { state: GameState; setState: (s: GameState) => void }) {
  const offer = (state.offers ?? [])[0];
  if (!offer) return null;
  const f = forceOf(state, offer.from);
  if (!f) return null;
  const info = DIPLO[offer.kind];
  return (
    <div className="duel">
      <div className="duel-box">
        <h2 style={{ color: f.color }}>{f.name}의 사신</h2>
        <p className="duel-result">{j(f.name, '이가')} {offer.kind === 'marriage' ? '혼인을' : j(info.name, '을를')} 청해 왔습니다.</p>
        <p className="small">{offer.kind === 'marriage' && '두 집안이 맺어지면 지금의 동맹이 혼인 동맹으로 바뀌어 오래 이어져요. '}받아들이면 {info.months}개월 동안 서로 공격할 수 없어요. 깨려면 천하 정세 표에서 파기할 수 있지만, 아군 장수들의 충성이 떨어져요.</p>
        <div className="battle-actions">
          <button className="end-turn" onClick={() => setState(answerOffer(state, offer.from, true))}>받아들인다</button>
          <button className="ghost-dark" onClick={() => setState(answerOffer(state, offer.from, false))}>거절한다</button>
        </div>
      </div>
    </div>
  );
}
