import { useState } from 'react';
import scenarioData from './data/scenario-189.json';
import type { Scenario } from './data/types';
import { createGame, endTurn, forceOf, officersIn } from './game/state';
import { MapView } from './render/MapView';
import './App.css';

const scenario = scenarioData as Scenario;

export default function App() {
  const [state, setState] = useState(() => createGame(scenario));
  const [selected, setSelected] = useState<string | null>(null);
  const player = state.forces.find((f) => f.isPlayer)!;
  const city = state.cities.find((c) => c.id === selected) ?? null;
  const owner = city ? forceOf(state, city.forceId) : null;

  return (
    <div className="game">
      <header className="topbar">
        <span className="date">{state.year}년 {state.month}월</span>
        <span className="player" style={{ color: player.color }}>{player.name}</span>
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
              </ul>
            </>
          ) : (
            <p className="hint">지도에서 도시를 눌러 보세요.</p>
          )}
          <h3>기록</h3>
          <ul className="log">{state.log.slice(0, 8).map((l, i) => <li key={i}>{l}</li>)}</ul>
        </aside>
      </main>
    </div>
  );
}
