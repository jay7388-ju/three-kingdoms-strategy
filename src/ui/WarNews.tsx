import { useBack } from '../app/native';
import { knownCoalition } from '../game/coalition';
import { pactBetween, pactName } from '../game/diplomacy';
import { cityById, forceOf, type GameState, type WarReport } from '../game/state';

/** 최근 전투: 지난달(AI 차례)과 이번 달에 있었던 싸움 */
const recentWars = (s: GameState): WarReport[] =>
  (s.wars ?? []).filter((w) => w.turn >= s.monthsPlayed - 1).slice().reverse();

const k = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(1)}만` : n.toLocaleString());

function Side({ s, forceId, general }: { s: GameState; forceId: string | null; general: string | null }) {
  const f = forceOf(s, forceId);
  return (
    <span className="war-side">
      <i style={{ background: f?.color ?? '#9a8f7c' }} />
      <b>{f?.name ?? '공백지'}</b>
      {general && <small>{general}</small>}
    </span>
  );
}

/** 오른쪽 칸의 '전황' 목록: 공격군 → 수비군, 병력과 피해, 결과 */
export function WarNews({ state }: { state: GameState }) {
  const wars = recentWars(state);
  if (!wars.length) return null;
  return (
    <>
      <h3>전황</h3>
      <ul className="war-news">
        {wars.slice(0, 8).map((w, i) => (
          <li key={i} className={w.captured ? 'won' : 'held'}>
            <div className="war-head">
              <span className="war-when">{w.month}월</span>
              <span>{cityById(state, w.fromCityId).name} → <b>{w.field ?? cityById(state, w.cityId).name}</b></span>
              <span className={`war-result ${w.captured || w.fieldWon ? 'won' : 'held'}`}>{w.field ? (w.fieldWon ? '돌파' : '격퇴') : w.captured ? '함락' : '격퇴'}</span>
            </div>
            <div className="war-body">
              <Side s={state} forceId={w.attackerForceId} general={w.attackerGeneral} />
              <span className="war-num">{k(w.attackerTroops)} <em>-{k(w.attackerLoss)}</em></span>
              <Side s={state} forceId={w.defenderForceId} general={w.defenderGeneral} />
              <span className="war-num">{k(w.defenderTroops)} <em>-{k(w.defenderLoss)}</em></span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** 세력 관계표: 모든 세력 쌍의 동맹·휴전·교전 (교전 중인 쌍 중 최근에 싸운 쌍은 표시) */
export function RelationsDialog({ state, onClose }: { state: GameState; onClose: () => void }) {
  useBack(true, onClose);
  const alive = state.forces.filter((f) => state.cities.some((c) => c.forceId === f.id))
    .sort((a, b) => Number(b.isPlayer) - Number(a.isPlayer) || state.cities.filter((c) => c.forceId === b.id).length - state.cities.filter((c) => c.forceId === a.id).length);
  const fought = new Set((state.wars ?? []).filter((w) => w.turn >= state.monthsPlayed - 3 && w.defenderForceId)
    .flatMap((w) => [`${w.attackerForceId}|${w.defenderForceId}`, `${w.defenderForceId}|${w.attackerForceId}`]));
  const touching = (a: string, b: string) => state.cities.some((c) => c.forceId === a && c.neighbors.some((n) => cityById(state, n).forceId === b));
  return (
    <div className="duel" onClick={onClose}>
      <div className="duel-box help-box rel-box" onClick={(e) => e.stopPropagation()}>
        <h2>세력 관계</h2>
        <div className="rel-scroll"><table className="rel-table">
          <thead>
            <tr><th />{alive.map((f) => <th key={f.id} title={f.name}><i style={{ background: f.color }} />{f.name.replace(/군$/, '')}</th>)}</tr>
          </thead>
          <tbody>
            {alive.map((a) => (
              <tr key={a.id} className={a.isPlayer ? 'me' : ''}>
                <th><i style={{ background: a.color }} />{a.name}</th>
                {alive.map((b) => {
                  if (a.id === b.id) return <td key={b.id} className="self" />;
                  const p = pactBetween(state, a.id, b.id);
                  if (p && (!p.coalition || knownCoalition(state))) return <td key={b.id} className={p.kind} title={`${p.until - state.monthsPlayed}개월 남음`}>{p.marriage ? '혼인' : pactName(p)}</td>;
                  const hot = fought.has(`${a.id}|${b.id}`);
                  const near = touching(a.id, b.id);
                  return <td key={b.id} className={hot ? 'hot' : near ? 'war' : 'far'} title={hot ? '최근 석 달 안에 싸웠어요' : near ? '땅이 맞닿아 있어요' : '땅이 떨어져 있어요'}>{hot ? '⚔ 교전' : near ? '교전' : '·'}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table></div>
        <p className="small">동맹·휴전 중인 세력끼리는 서로 공격하지 않아요. ⚔는 최근 석 달 안에 실제로 싸운 사이, '·'는 땅이 맞닿지 않은 사이예요.</p>
        <div className="battle-actions" style={{ justifyContent: 'center' }}>
          <button className="end-turn" onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
