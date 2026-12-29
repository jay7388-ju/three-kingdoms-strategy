import { useCallback, useEffect, useRef, useState } from 'react';
import { native, touchDevice, useBack } from './app/native';
import { SCENARIOS } from './data/scenarios';
import type { CommandResult } from './game/commands';
import { anySave, saveGame } from './game/save';
import { SaveDialog } from './ui/SaveDialog';
import { CastleScreen } from './ui/CastleScreen';
import { TitleScreen } from './ui/TitleScreen';
import { Toast, type ToastMsg } from './ui/Toast';
import { SeasonBadge } from './ui/SeasonBadge';
import { createGame, playerForce, type GameState } from './game/state';
import { advanceMonth, resumeMonth } from './game/turn';
import { j } from './game/josa';
import { delegationEndedMessage } from './game/delegation';
import { Ending } from './ui/Ending';
import { MapView } from './render/MapView';
import { CityPanel } from './ui/CityPanel';
import { BattleScreen } from './ui/BattleScreen';
import { PrisonerDialog } from './ui/PrisonerDialog';
import { OfferDialog } from './ui/OfferDialog';
import { SoloResult } from './ui/SoloResult';
import { createSolo } from './game/solo';
import { EventDialog } from './ui/EventDialog';
import { breakPact, pactBetween, pactName } from './game/diplomacy';
import { RelationsDialog, WarNews } from './ui/WarNews';
import { RenownPanel } from './ui/RenownPanel';
import { PanelGrip } from './ui/PanelGrip';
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
  const [breaking, setBreaking] = useState<string | null>(null); // 파기를 한 번 누른 세력 (한 번 더 눌러야 깨진다)
  const [relations, setRelations] = useState(false);
  const [saveMode, setSaveMode] = useState<null | 'save' | 'load'>(null);
  const [castle, setCastle] = useState<{ id: string; building?: BuildingId } | null>(null); // 성 안 화면에 들어간 도시 (와 먼저 열 건물)
  const [help, setHelp] = useState(false);
  const [coach, setCoach] = useState(0); // 처음 안내를 다시 켤 때마다 하나씩 오른다
  const [toast, setToast] = useState<ToastMsg | null>(null);
  // 주소에 ?debug를 붙이면 콘솔에서 window.__state로 상태를 볼 수 있다 (자동 테스트용)
  useEffect(() => {
    if (location.search.includes('debug')) Object.assign(window, { __state: state, __setState: setState });
  }, [state]);
  const player = playerForce(state);
  const solo = !!state.solo; // 단판 (결전 하나만)
  useEffect(() => { setMood(state.battle ? 'battle' : 'map'); }, [state.battle]);
  const outcome = state.outcome;
  useEffect(() => { if (outcome) play(outcome === 'victory' ? 'victory' : 'defeat'); }, [outcome]);
  const city = state.cities.find((c) => c.id === selected) ?? null;
  const castleCity = state.cities.find((c) => c.id === castle?.id && c.forceId === player.id) ?? null; // 빼앗기면 저절로 지도로

  const panelRef = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(false); // 좁은 화면: 아래 창을 지도 위로 넓게
  // 전투나 성 안을 오가면 다시 좁게
  const place = state.battle ? 'battle' : castleCity?.id ?? 'map';
  const [lastPlace, setLastPlace] = useState(place);
  if (lastPlace !== place) { setLastPlace(place); setWide(false); }
  // 다른 도시를 고르면 창을 맨 위부터 보여 준다 (아래로 넘겨 둔 채면 도시 이름이 안 보인다)
  useEffect(() => { panelRef.current?.scrollTo(0, 0); }, [selected]);

  // 내리거나 나갈 때 지금 상태를 자동 저장에 남긴다. 휴대폰은 뒤에 둔 게임을 언제든 끌 수 있다
  const latest = useRef(state);
  useEffect(() => { latest.current = state; }, [state]);
  const keep = useCallback(() => { const s = latest.current; if (!s.solo && !s.outcome) saveGame(s, 'auto'); }, []);
  useEffect(() => {
    if (!touchDevice()) return;
    const onHide = () => { if (document.hidden) keep(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [keep]);

  // 휴대폰의 뒤로 가기: 열린 것부터 닫고, 닫을 것이 없으면 한 번 더 눌렀을 때 처음 화면으로
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { if (!leaving) return; const t = setTimeout(() => setLeaving(false), 2500); return () => clearTimeout(t); }, [leaving]);
  const quit = () => { if (touchDevice()) keep(); onQuit(); };
  useBack(!native(), () => { if (leaving) quit(); else setLeaving(true); });
  useBack(!!city && !castleCity && !state.battle, () => { setSelected(null); setWide(false); });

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

  const helpTopic = state.battle?.river ? 'cliffs' : solo ? 'solo' : state.battle ? 'battle' : castleCity ? 'domestic' : 'start';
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

  // 사건 창은 지도에만 뜬다. 닫지 않고 달을 넘기면 창이 쌓여 닫아도 또 나오므로, 먼저 보게 한다
  const eventOpen = (state.eventQueue ?? []).length > 0;
  const endTurn = () => {
    if (eventOpen) { setCastle(null); return; }
    play('turn');
    passTurn(state, advanceMonth(state));
  };
  /** 턴을 넘긴 결과를 보여 준다. 공격 지시의 전투를 직접 지휘하느라 멈췄으면 전투가 끝난 뒤 다시 온다 */
  const passTurn = (state: GameState, next: GameState) => {
    setState(next);
    saveGame(next, 'auto');
    if (next.turnHold) { setCastle(null); setToast(null); return; }
    const ended = delegationEndedMessage(state, next);
    const news = [...(next.orderReport ?? []), ...(ended ? [{ text: ended, ok: true }] : [])];
    setToast(news.length ? { text: news.map((x) => x.text).join('\n'), ok: news.every((x) => x.ok) } : null);
    if ((next.wars ?? []).some((w) => w.turn === state.monthsPlayed)) setSelected(null);
    if (next.eventQueue?.length) setCastle(null); // 성 안에 있었으면 지도로 나와 사건을 본다
  };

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
        troops: cs.reduce((a, c) => a + c.troops, 0) + (state.shipments ?? []).reduce((a, x) => a + (x.forceId === f.id ? x.troops : 0), 0), // 길 위의 병력도
        officers: state.officers.filter((o) => o.forceId === f.id).length,
      };
    })
    .filter((r) => r.cities > 0)
    .sort((a, b) => b.cities - a.cities || b.troops - a.troops);

  return (
    <div className={`game ${state.battle ? 'battling' : ''}`}>
      {leaving && <div className="toast leave" role="status">한 번 더 누르면 처음 화면으로 나가요{solo ? ' (이 결전은 저장되지 않아요)' : ''}</div>}
      <InkWipe key={state.battle ? 'battle' : 'map'} />
      {help && <HelpDialog topic={helpTopic} onClose={() => setHelp(false)} onTutorial={solo ? undefined : () => { resetTutorial(); setCoach(coach + 1); setHelp(false); }} />}
      {!state.outcome && !solo && <Tutorial key={coach} state={state} selected={selected} />}
      <header className="topbar">
        <SeasonBadge year={state.year} month={state.month} />
        <span className="who">
        <span className="player" style={{ color: player.color }}>{player.name}</span>
        {!solo && <span className="idle"><span className="wide">명령 </span>대기<span className="wide"> 장수</span> {idle}명</span>}
        </span>
        <span className="spacer" />
        <button className="ghost" onClick={() => setHelp(true)} title="F1이나 ? 키로도 열려요">도움말</button>
        <SettingsButton />
        <button className="ghost" onClick={quit} title="제목 화면으로 (자동 저장은 남아 있어요)">처음 화면</button>
        {!solo && <button className="ghost" onClick={() => setSaveMode('save')}>저장</button>}
        {!solo && <button className="ghost load" disabled={!anySave()} onClick={() => setSaveMode('load')}>불러오기</button>}
        {!solo && <button className="end-turn" disabled={!!state.battle || !!state.outcome || (eventOpen && !castleCity)} title={eventOpen ? '사건 창을 먼저 닫아 주세요' : undefined} onClick={endTurn}>턴 종료</button>}
      </header>
      {state.outcome && (
        <Ending state={state} onQuit={onQuit} />
      )}
      {state.solo?.score && !state.battle && <SoloResult state={state} onQuit={onQuit} onRetry={() => setState(createSolo(state.solo!.id, player.id, state.difficulty, { elite: state.solo!.elite }))} />}
      {state.battle ? <BattleScreen key={`${state.monthsPlayed} ${state.battle.fromCityId} ${state.battle.cityId}`} state={state} setState={setState} onResume={(s) => passTurn(s, resumeMonth(s))} /> : castleCity ? (
        <CastleScreen key={castleCity.id} state={state} city={castleCity} building={castle?.building} onResult={onResult}
          // 전투가 끝나면 포로·사건 창이 뜨는 지도로 나간다
          onBattle={(s) => { setState(s); setSelected(castleCity.id); setCastle(null); setToast(null); }}
          onExit={() => { setCastle(null); setToast(null); }} wide={wide} onWide={setWide} />
      ) : (
      <main className={`body ${wide ? 'wide' : ''}`}>
        <div className="map-wrap">
          <MapView state={state} selectedCityId={selected} onSelectCity={setSelected} onEnterCity={(id) => { if (state.cities.find((c) => c.id === id)?.forceId === player.id) setCastle({ id }); }} />
          <PrisonerDialog state={state} setState={setState} notify={(text, ok) => setToast({ text, ok })} />
          {eventOpen ? <EventDialog state={state} setState={setState} />
            : !state.officers.some((o) => o.captiveOf === player.id) && <OfferDialog state={state} setState={setState} />}
          <Toast msg={toast} onClose={() => setToast(null)} />
        </div>
        <aside className="panel" ref={panelRef}>
          <PanelGrip wide={wide} onWide={setWide} />
          {city ? (
            <CityPanel key={city.id} state={state} city={city} onResult={onResult} onBattle={(s) => { setState(s); setToast(null); }} onEnter={() => setCastle({ id: city.id })} onWide={setWide} />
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
                            <button className={`mini ${breaking === r.force.id ? 'sure' : ''}`} title="약속을 깨면 아군 장수 충성이 떨어져요" onClick={() => { if (breaking !== r.force.id) { setBreaking(r.force.id); setToast({ text: `${j(pactName(p), '을를')} 깨면 아군 장수 충성이 떨어져요. 깨려면 「정말 파기」를 눌러 주세요`, ok: false }); return; } setBreaking(null); const s = breakPact(state, r.force.id); setState(s); setToast({ text: s.log[0], ok: false }); }}>{breaking === r.force.id ? '정말 파기' : '파기'}</button>
                          </span>
                        );
                      })()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <RenownPanel state={state} />
              <WarNews state={state} />
              <p className="hint">지도에서 아군 도시를 누르고, 장수를 골라 명령을 내려 보세요. 장수 한 명은 한 달에 명령 하나를 할 수 있어요.</p>
            </>
          )}
          {relations && <RelationsDialog state={state} onClose={() => setRelations(false)} />}
          <h3>기록</h3>
          <ul className="log">{state.log.slice(0, 12).map((l, i) => <li key={i} className={l.startsWith('──') ? 'month' : /점령|멸망|공격해 왔다|떠났다|달아났다|직접 통치로/.test(l) ? 'news' : ''}>{l}</li>)}</ul>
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
