import { useBack } from '../app/native';
import { SCENARIOS } from '../data/scenarios';
import { SOLO } from '../game/solo';
import { medalOf, openRewards, recordKey, REWARDS, SOLO_IDS, TITLES, type SoloRecords } from '../game/soloRecords';
import { Medal } from './Medal';
import type { SoloId } from '../game/soloScore';

function Slot({ records, id, forceId, elite }: { records: SoloRecords; id: SoloId; forceId: string; elite: boolean }) {
  const medal = medalOf(records, id, forceId, elite), best = records[recordKey(id, forceId, elite)];
  return (
    <td>
      <Medal battle={id} metal={medal} elite={elite} />
      <small>{best === undefined ? '없음' : `${best}점`}</small>
    </td>
  );
}

/** 제목 화면의 전적: 훈장, 칭호, 새 게임에 가져갈 수 있는 보상 */
export function RecordsDialog({ records, onClose }: { records: SoloRecords; onClose: () => void }) {
  useBack(true, onClose);
  const open = openRewards(records);
  return (
    <div className="duel" onClick={onClose}>
      <div className="duel-box records" role="dialog" aria-label="훈장과 칭호" onClick={(e) => e.stopPropagation()}>
        <h2>훈장과 칭호</h2>
        <table>
          <thead><tr><th>결전</th><th>세력</th><th>훈장</th><th>맹장전</th></tr></thead>
          <tbody>
            {SOLO_IDS.flatMap((id) => SOLO[id].forces.map((f, i) => (
              <tr key={id + f}>
                {i === 0 && <th rowSpan={SOLO[id].forces.length}>{SOLO[id].title}</th>}
                <td>{SCENARIOS.find((x) => x.id === SOLO[id].scenarioId)!.forces.find((x) => x.id === f)!.name}</td>
                <Slot records={records} id={id} forceId={f} elite={false} />
                <Slot records={records} id={id} forceId={f} elite />
              </tr>
            )))}
          </tbody>
        </table>
        <p className="small">S는 금, A는 은, B는 동훈장이에요. S를 받은 결전은 맹장전이 열려요.</p>
        <h3>칭호</h3>
        <ul className="records-titles">
          {TITLES.map((t) => <li key={t.name} className={t.earned(records) ? 'on' : ''}><b>{t.name}</b><span>{t.how}</span></li>)}
        </ul>
        <h3>새 게임 보상</h3>
        <ul className="records-titles">
          {REWARDS.map((w) => (
            <li key={w.id} className={open.includes(w) ? 'on' : ''}><b>{w.name} <small>{w.desc}</small></b><span>{w.from ? SOLO[w.from].title : '어느 결전이든'} A 이상</span></li>
          ))}
        </ul>
        <div className="battle-actions" style={{ justifyContent: 'center' }}><button className="end-turn" onClick={onClose}>닫기</button></div>
      </div>
    </div>
  );
}
