import { useEffect, useState } from 'react';
import { SCENARIOS } from './data/scenarios';
import type { CommandResult } from './game/commands';
import { anySave, saveGame } from './game/save';
import { SaveDialog } from './ui/SaveDialog';
import { CastleScreen } from './ui/CastleScreen';
import { TitleScreen } from './ui/TitleScreen';
import { j } from './game/josa';
import { createGame, playerForce, seasonOf, type GameState } from './game/state';
import { advanceMonth } from './game/turn';
import { MapView } from './render/MapView';
import { CityPanel } from './ui/CityPanel';
import { BattleScreen } from './ui/BattleScreen';
import { PrisonerDialog } from './ui/PrisonerDialog';
import { OfferDialog } from './ui/OfferDialog';
import { SoloResult } from './ui/SoloResult';
import { createSolo } from './game/redCliffs';
import { EventDialog } from './ui/EventDialog';
import { breakPact, pactBetween, pactName } from './game/diplomacy';
import { RelationsDialog, WarNews } from './ui/WarNews';
import { InkWipe } from './ui/InkWipe';
import { play, setMood } from './audio/sound';
import { SettingsButton } from './ui/SettingsDialog';
import { Tutorial, resetTutorial } from './ui/Tutorial';
import { HelpDialog } from './ui/HelpDialog';
import { AdvicePanel } from './ui/AdvicePanel';
import type { Advice } from './game/advice';
import type { BuildingId } from './ui/CastleScene';
import './App.css';


export default function App() {
  // 자동 테스트(?debug)는 제목 화면을 건너뛰고 바로 시작한다
  const [game, setGame] = useState<GameState | null>(() => (location.search.includes('debug') ? createGame(SCENARIOS[0]) : null));
  useEffect(() => { if (!game) setMood('title'); }, [game]);
  if (!game) return <TitleScreen scenarios={SCENARIOS} onStart={setGame} />;
  return <Game initial={game} onQuit={() => setGame(null)} />;
}

function Game({ initial, onQuit }: { initial: GameState; onQuit: () => void }) {
  const [state, setState] = useState<GameState>(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [relations, setRelations] = useState(false);
  const [saveMode, setSaveMode] = useState<null | 'save' | 'load'>(null);
  const [castle, setCastle] = useState<{ id: string; building?: BuildingId } | null>(null); // 성 안 화면에 들어간 도시 (와 먼저 열 건물)
  const [help, setHelp] = useState(false);
  const [coach, setCoach] = useState(0); // 처음 안내를 다시 켤 때마다 하나씩 오른다
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  // 주소에 ?debug를 붙이면 콘솔에서 window.__state로 상태를 볼 수 있다 (자동 테스트용)
  useEffect(() => {
    if (location.search.includes('debug')) Object.assign(window, { __state: state, __setState: setState });
  }, [state]);
  const player = playerForce(state);
  const solo = !!state.cliffs?.solo; // 적벽만 따로 하기
  useEffect(() => { setMood(state.battle ? 'battle' : 'map'); }, [state.battle]);
  const outcome = state.outcome;
  useEffect(() => { if (outcome) play(outcome === 'victory' ? 'victory' : 'defeat'); }, [outcome]);
  const city = state.cities.find((c) => c.id === selected) ?? null;
  const castleCity = state.cities.find((c) => c.id === castle?.id && c.forceId === player.id) ?? null; // 빼앗기면 저절로 지도로

  // F1이나 ?로 도움말 열기 (글을 쓰는 중이면 그대로 둔다)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F1' && (e.key !== '?' || (e.target as HTMLElement).closest?.('input, textarea, select'))) return;
      e.preventDefault();
      setHelp(true);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const helpTopic = state.battle ? (state.battle.river ? 'cliffs' : 'battle') : solo ? 'cliffs' : castleCity ? 'domestic' : 'start';
  const follow = (a: Advice) => {
    if (!a.cityId) return;
    setSelected(a.cityId);
    setCastle(a.building ? { id: a.cityId, building: a.building } : null);
  };

  const idle = state.officers.filter((o) => {
    if (o.forceId !== player.id || state.acted.includes(o.id)) return false;
    const c = state.cities.find((x) => x.id === o.cityId)!;
    return c.forceId === player.id && !c.delegated; // 맡긴 도시의 장수는 세지 않는다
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
      <InkWipe key={state.battle ? 'battle' : 'map'} />
      {help && <HelpDialog topic={helpTopic} onClose={() => setHelp(false)} onTutorial={solo ? undefined : () => { resetTutorial(); setCoach(coach + 1); setHelp(false); }} />}
      {!state.outcome && !solo && <Tutorial key={coach} state={state} selected={selected} />}
      <header className="topbar">
        <span className="date">{state.year}년 {state.month}월</span>
        <span className="season">{seasonOf(state.month)}</span>
        <span className="player" style={{ color: player.color }}>{player.name}</span>
        {!solo && <span className="idle">명령 대기 장수 {idle}명</span>}
        <span className="spacer" />
        <button className="ghost" onClick={() => setHelp(true)} title="F1이나 ? 키로도 열려요">도움말</button>
        <SettingsButton />
        <button className="ghost" onClick={onQuit} title="제목 화면으로 (자동 저장은 남아 있어요)">처음 화면</button>
        {!solo && <button className="ghost" onClick={() => setSaveMode('save')}>저장</button>}
        {!solo && <button className="ghost" disabled={!anySave()} onClick={() => setSaveMode('load')}>불러오기</button>}
        {!solo && <button className="end-turn" disabled={!!state.battle || !!state.outcome} onClick={() => { play('turn'); const next = advanceMonth(state); setState(next); saveGame(next, 'auto'); setToast(null); if ((next.wars ?? []).some((w) => w.turn === state.monthsPlayed)) setSelected(null); }}>턴 종료</button>}
      </header>
      {state.outcome && (
        <div className="duel">
          <div className="duel-box">
            <h2>{state.outcome === 'victory' ? '천하통일' : '멸망'}</h2>
            <p className="duel-result">{state.outcome === 'victory' ? `${state.year}년 ${state.month}월, ${j(player.name, '이가')} 천하를 통일했다!` : `${state.year}년 ${state.month}월, ${j(player.name, '은는')} 모든 도시를 잃었다`}</p>
            <button className="end-turn" onClick={onQuit}>처음 화면으로</button>
          </div>
        </div>
      )}
      {state.cliffs?.score && !state.battle && <SoloResult state={state} onQuit={onQuit} onRetry={() => setState(createSolo(SCENARIOS.find((x) => x.id === state.scenarioId)!, player.id, state.difficulty))} />}
      {state.battle ? <BattleScreen state={state} setState={setState} /> : castleCity ? (
        <CastleScreen key={castleCity.id} state={state} city={castleCity} building={castle?.building} onResult={onResult} onExit={() => setCastle(null)} />
      ) : (
      <main className="body">
        <div className="map-wrap">
          <MapView state={state} selectedCityId={selected} onSelectCity={setSelected} onEnterCity={(id) => { if (state.cities.find((c) => c.id === id)?.forceId === player.id) setCastle({ id }); }} />
          <PrisonerDialog state={state} setState={setState} notify={(text, ok) => setToast({ text, ok })} />
          {(state.eventQueue ?? []).length > 0 ? <EventDialog state={state} setState={setState} />
            : !state.officers.some((o) => o.captiveOf === player.id) && <OfferDialog state={state} setState={setState} />}
          {toast && <div className={`toast ${toast.ok ? '' : 'bad'}`} onClick={() => setToast(null)}>{toast.text}</div>}
        </div>
        <aside className="panel">
          {city ? (
            <CityPanel key={city.id} state={state} city={city} onResult={onResult} onBattle={(s) => { setState(s); setToast(null); }} onEnter={() => setCastle({ id: city.id })} />
          ) : (
            <>
              <AdvicePanel state={state} onFollow={follow} />
              <h2 className="with-btn">천하 정세 <button className="mini-btn" onClick={() => setRelations(true)} title="다른 세력끼리의 동맹·휴전·교전">세력 관계</button></h2>
              <table className="forces">
                <thead><tr><th>세력</th><th>도시</th><th>장수</th><th>병력</th><th>관계</th></tr></thead>
                <tbody>
                  {forceRows.map((r) => (
                    <tr key={r.force.id} className={r.force.isPlayer ? 'me' : ''}>
                      <td><i style={{ background: r.force.color }} />{r.force.name}</td>
                      <td>{r.cities}</td>
                      <td>{r.officers}</td>
                      <td>{r.troops.toLocaleString()}</td>
                      <td>{(() => {
                        const p = r.force.isPlayer ? null : pactBetween(state, player.id, r.force.id);
                        if (!p) return r.force.isPlayer ? '' : <span className="rel war">교전</span>;
                        return (
                          <span className={`rel ${p.kind}`} title={`${p.until - state.monthsPlayed}개월 남음`}>
                            {pactName(p)} {p.until - state.monthsPlayed}개월
                            <button className="mini" title="약속을 깨면 아군 장수 충성이 떨어져요" onClick={() => { const s = breakPact(state, r.force.id); setState(s); setToast({ text: s.log[0], ok: false }); }}>파기</button>
                          </span>
                        );
                      })()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <WarNews state={state} />
              <p className="hint">지도에서 아군 도시를 누르고, 장수를 골라 명령을 내려 보세요. 장수 한 명은 한 달에 명령 하나를 할 수 있어요.</p>
            </>
          )}
          {relations && <RelationsDialog state={state} onClose={() => setRelations(false)} />}
          <h3>기록</h3>
          <ul className="log">{state.log.slice(0, 12).map((l, i) => <li key={i} className={l.startsWith('──') ? 'month' : /점령|멸망|공격해 왔다|떠났다|달아났다/.test(l) ? 'news' : ''}>{l}</li>)}</ul>
        </aside>
      </main>
      )}
      {saveMode && (
        <SaveDialog mode={saveMode} state={state} onClose={() => setSaveMode(null)}
          onSaved={(text, ok) => setToast({ text, ok })}
          onLoad={(s) => { setState(s); setSelected(null); setSaveMode(null); setToast({ text: `불러왔어요 (${s.year}년 ${s.month}월)`, ok: true }); }} />
      )}
    </div>
  );
}
