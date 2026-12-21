import { useEffect, useState } from 'react';
import scenarioData from './data/scenario-189.json';
import type { Scenario } from './data/types';
import type { CommandResult } from './game/commands';
import { loadGame, saveGame, savedAt } from './game/save';
import { createGame, playerForce, seasonOf, type GameState } from './game/state';
import { advanceMonth } from './game/turn';
import { MapView } from './render/MapView';
import { CityPanel } from './ui/CityPanel';
import { BattleScreen } from './ui/BattleScreen';
import { PrisonerDialog } from './ui/PrisonerDialog';
import './App.css';

const scenario = scenarioData as Scenario;

export default function App() {
  const [state, setState] = useState<GameState>(() => createGame(scenario));
  const [selected, setSelected] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  // 주소에 ?debug를 붙이면 콘솔에서 window.__state로 상태를 볼 수 있다 (자동 테스트용)
  useEffect(() => {
    if (location.search.includes('debug')) Object.assign(window, { __state: state, __setState: setState });
  }, [state]);
  const player = playerForce(state);
  const city = state.cities.find((c) => c.id === selected) ?? null;

  const idle = state.officers.filter((o) => {
    if (o.forceId !== player.id || state.acted.includes(o.id)) return false;
    return state.cities.find((c) => c.id === o.cityId)!.forceId === player.id;
  }).length;

  const onResult = (r: CommandResult) => {
    setState(r.state);
    setToast({ text: r.message, ok: r.ok });
  };

  const forceRows = state.forces
    .map((f) => {
      const cs = state.cities.filter((c) => c.forceId === f.id);
      return {
        force: f,
        cities: cs.length,
        troops: cs.reduce((a, c) => a + c.troops, 0),
        officers: state.officers.filter((o) => o.forceId === f.id).length,
      };
    })
    .filter((r) => r.cities > 0)
    .sort((a, b) => b.cities - a.cities || b.troops - a.troops);

  return (
    <div className="game">
      <header className="topbar">
        <span className="date">{state.year}년 {state.month}월</span>
        <span className="season">{seasonOf(state.month)}</span>
        <span className="player" style={{ color: player.color }}>{player.name}</span>
        <span className="idle">명령 대기 장수 {idle}명</span>
        <span className="spacer" />
        <button className="ghost" onClick={() => { saveGame(state); setToast({ text: '저장했어요', ok: true }); }}>저장</button>
        <button className="ghost" disabled={!savedAt()} onClick={() => {
          const s = loadGame();
          if (s) { setState(s); setSelected(null); setToast({ text: `불러왔어요 (${s.year}년 ${s.month}월)`, ok: true }); }
        }}>불러오기</button>
        <button className="end-turn" disabled={!!state.battle || !!state.outcome} onClick={() => { setState(advanceMonth(state)); setToast(null); }}>턴 종료</button>
      </header>
      {state.outcome && (
        <div className="duel">
          <div className="duel-box">
            <h2>{state.outcome === 'victory' ? '천하통일' : '멸망'}</h2>
            <p className="duel-result">{state.outcome === 'victory' ? `${state.year}년 ${state.month}월, ${player.name}이 천하를 통일했다!` : `${state.year}년 ${state.month}월, ${player.name}은 모든 도시를 잃었다`}</p>
            <button className="end-turn" onClick={() => { setState(createGame(scenario)); setSelected(null); }}>처음부터 다시</button>
          </div>
        </div>
      )}
      {state.battle ? <BattleScreen state={state} setState={setState} /> : (
      <main className="body">
        <div className="map-wrap">
          <MapView state={state} selectedCityId={selected} onSelectCity={setSelected} />
          <PrisonerDialog state={state} setState={setState} notify={(text, ok) => setToast({ text, ok })} />
          {toast && <div className={`toast ${toast.ok ? '' : 'bad'}`} onClick={() => setToast(null)}>{toast.text}</div>}
        </div>
        <aside className="panel">
          {city ? (
            <CityPanel key={city.id} state={state} city={city} onResult={onResult} onBattle={(s) => { setState(s); setToast(null); }} />
          ) : (
            <>
              <h2>천하 정세</h2>
              <table className="forces">
                <thead><tr><th>세력</th><th>도시</th><th>장수</th><th>병력</th></tr></thead>
                <tbody>
                  {forceRows.map((r) => (
                    <tr key={r.force.id} className={r.force.isPlayer ? 'me' : ''}>
                      <td><i style={{ background: r.force.color }} />{r.force.name}</td>
                      <td>{r.cities}</td>
                      <td>{r.officers}</td>
                      <td>{r.troops.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint">지도에서 아군 도시를 누르고, 장수를 골라 명령을 내려 보세요. 장수 한 명은 한 달에 명령 하나를 할 수 있어요.</p>
            </>
          )}
          <h3>기록</h3>
          <ul className="log">{state.log.slice(0, 12).map((l, i) => <li key={i} className={l.startsWith('──') ? 'month' : ''}>{l}</li>)}</ul>
        </aside>
      </main>
      )}
    </div>
  );
}
