import { executePrisoner, persuadeChance, persuadePrisoner, prisonersOf, releasePrisoner } from '../game/prisoners';
import { Portrait } from './Portrait';
import { forceOf, playerForce, type GameState } from '../game/state';

/** 포로가 있으면 하나씩 처분을 정한다 */
export function PrisonerDialog({ state, setState, notify }: { state: GameState; setState: (s: GameState) => void; notify: (t: string, ok: boolean) => void }) {
  const list = prisonersOf(state, playerForce(state).id);
  if (!list.length) return null;
  return (
    <div className="duel">
      <div className="duel-box prisoner">
        <h2>포로 처분</h2>
        {list.map((o) => (
          <div key={o.id} className="prisoner-row">
            <Portrait state={state} officer={o} head={52} />
            <div style={{ flex: 1 }}>
              <b>{o.name}</b> <small>{forceOf(state, o.forceId)?.name ?? '재야'} · 옛 주군 충성 {o.loyalty}</small>
              <div className="small">통{o.stats.leadership} 무{o.stats.war} 지{o.stats.intelligence} 정{o.stats.politics} 매{o.stats.charisma}</div>
            </div>
            <div className="battle-actions">
              <button disabled={o.captiveRefused} title={o.captiveRefused ? '이미 거절했어요' : ''}
                onClick={() => { const r = persuadePrisoner(state, o.id); setState(r.state); notify(r.state.log[0], r.ok); }}>
                등용 {o.captiveRefused ? '(거절함)' : `${Math.round(persuadeChance(state, o.id) * 100)}%`}
              </button>
              <button onClick={() => { const s = releasePrisoner(state, o.id); setState(s); notify(s.log[0], true); }}>석방</button>
              <button className="danger" onClick={() => { const s = executePrisoner(state, o.id); setState(s); notify(s.log[0], true); }}>처형</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
