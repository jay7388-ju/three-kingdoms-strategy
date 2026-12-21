import { useState } from 'react';
import scenarioData from './data/scenario-189.json';
import type { Scenario } from './data/types';
import { createGame, endTurn, forceOf, officersIn, seasonOf } from './game/state';
import { MapView } from './render/MapView';
import './App.css';

const scenario = scenarioData as Scenario;

export default function App() {
  const [state, setState] = useState(() => createGame(scenario));
  const [selected, setSelected] = useState<string | null>(null);
  const player = state.forces.find((f) => f.isPlayer)!;
  const city = state.cities.find((c) => c.id === selected) ?? null;
  const owner = city ? forceOf(state, city.forceId) : null;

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
        <span className="hint-top">드래그로 이동, 휠로 확대</span>
        <button className="end-turn" onClick={() => setState(endTurn(state))}>턴 종료</button>
      </header>
      <main className="body">
        <MapView state={state} selectedCityId={selected} onSelectCity={setSelected} />
        <aside className="panel">
          {city ? (
            <>
              <h2>{city.name}</h2>
              <p className="owner" style={{ color: owner?.color }}>{owner ? owner.name : '공백지'}</p>
              <table>
                <tbody>
                  <tr><th>금</th><td>{city.gold.toLocaleString()}</td></tr>
                  <tr><th>병량</th><td>{city.food.toLocaleString()}</td></tr>
                  <tr><th>병력</th><td>{city.troops.toLocaleString()}</td></tr>
                  <tr><th>인구</th><td>{city.population.toLocaleString()}</td></tr>
                  <tr><th>농업 / 상업</th><td>{city.agriculture} / {city.commerce}</td></tr>
                  <tr><th>방어</th><td>{city.defense}</td></tr>
                  <tr><th>이웃 도시</th><td>{city.neighbors.map((n) => state.cities.find((c) => c.id === n)!.name).join(', ')}</td></tr>
                </tbody>
              </table>
              <h3>장수</h3>
              <ul className="officers">
                {officersIn(state, city.id).map((o) => (
                  <li key={o.id}>
                    <b>{o.name}</b>
                    <span>통{o.stats.leadership} 무{o.stats.war} 지{o.stats.intelligence} 정{o.stats.politics} 매{o.stats.charisma}</span>
                    {!o.forceId && <em>재야</em>}
                  </li>
                ))}
                {officersIn(state, city.id).length === 0 && <li className="none">없음</li>}
              </ul>
            </>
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
              <p className="hint">지도에서 도시를 누르면 자세한 정보가 나와요.</p>
            </>
          )}
          <h3>기록</h3>
          <ul className="log">{state.log.slice(0, 8).map((l, i) => <li key={i}>{l}</li>)}</ul>
        </aside>
      </main>
    </div>
  );
}
