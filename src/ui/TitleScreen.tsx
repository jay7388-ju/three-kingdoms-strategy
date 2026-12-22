import { SettingsButton } from './SettingsDialog';
import { InkWipe } from './InkWipe';
import { useState } from 'react';
import type { Scenario } from '../data/types';
import { DIFFICULTY, type Difficulty } from '../game/rules';
import { loadGame, MANUAL_SLOTS, saveInfo, type SaveSlot } from '../game/save';
import { SaveDialog } from './SaveDialog';
import { createGame, type GameState } from '../game/state';
import { bestSolo } from './SoloResult';
import { createSolo, SOLO_FORCES } from '../game/redCliffs';
import { runEvents } from '../game/events';

interface Props {
  scenarios: Scenario[];
  onStart: (s: GameState) => void;
}

const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 제목 화면: 새 게임(난이도 선택) 또는 이어하기 */
export function TitleScreen({ scenarios, onStart }: Props) {
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [scenarioId, setScenarioId] = useState(scenarios[0].id);
  const scenario = scenarios.find((x) => x.id === scenarioId)!;
  const playable = scenario.forces.filter((f) => (scenario.playable ?? []).includes(f.id) || f.isPlayer);
  const [forceId, setForceId] = useState(playable[0].id);
  const force = playable.find((f) => f.id === forceId) ?? playable[0];
  const cityCount = (fid: string) => scenario.cities.filter((c) => c.forceId === fid).length;
  const officerCount = (fid: string) => scenario.officers.filter((o) => o.forceId === fid).length;
  const slots: { slot: SaveSlot; label: string }[] = [
    { slot: 'auto', label: '자동 저장' },
    ...MANUAL_SLOTS.map((n) => ({ slot: n, label: `${n}번 칸` })),
  ];
  const cliffs = scenarios.find((x) => x.id === '208-red-cliffs');
  const [fileLoad, setFileLoad] = useState(false);

  return (
    <div className="title-screen">
      <InkWipe />
      <div className="title-corner"><SettingsButton className="ghost-title" /></div>
      <div className="title-box">
        <h1>삼국지 전략</h1>
        <p className="sub">수묵으로 그린 천하를 다투는 턴제 전략</p>

        <h3>새 게임</h3>
        <div className="scenarios">
          {scenarios.map((sc) => (
            <button key={sc.id} className={sc.id === scenarioId ? 'on' : ''}
              onClick={() => { setScenarioId(sc.id); setForceId((sc.playable ?? [])[0] ?? sc.forces.find((f) => f.isPlayer)!.id); }}>
              <b>{sc.title}</b>
              <small>{sc.startYear}년 {sc.startMonth}월 시작 · {sc.forces.length}개 세력</small>
            </button>
          ))}
        </div>
        <div className="forces-pick">
          {playable.map((f) => (
            <button key={f.id} className={f.id === force.id ? 'on' : ''} onClick={() => setForceId(f.id)}>
              <i style={{ background: f.color }} />{f.name} <small>도시 {cityCount(f.id)} · 장수 {officerCount(f.id)}</small>
            </button>
          ))}
        </div>
        <div className="difficulty">
          {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
            <button key={d} className={d === difficulty ? 'on' : ''} onClick={() => setDifficulty(d)}>
              <b>{DIFFICULTY[d].name}</b>
              <small>{DIFFICULTY[d].desc}</small>
            </button>
          ))}
        </div>
        <button className="end-turn big" onClick={() => onStart(runEvents(createGame(scenario, undefined, difficulty, force.id)))}>{force.name}으로 시작</button>

        {cliffs && (
          <>
            <h3>적벽대전만 하기</h3>
            <p className="small">준비 세 번과 결전 한 판만 짧게 즐기고 점수를 받아요. 난이도는 위에서 고른 대로예요.</p>
            <div className="forces-pick">
              {SOLO_FORCES.map((id) => {
                const f = cliffs.forces.find((x) => x.id === id)!;
                const best = bestSolo(id);
                return (
                  <button key={id} onClick={() => onStart(createSolo(cliffs, id, difficulty))}>
                    <i style={{ background: f.color }} />{f.name} <small>{id === 'caocao' ? '강을 건넌다' : '불을 놓는다'}{best ? ` · 최고 ${best}점` : ''}</small>
                  </button>
                );
              })}
            </div>
          </>
        )}

        <h3>이어하기</h3>
        <div className="continue">
          {slots.filter(({ slot }) => slot === 'auto' || saveInfo(slot)).map(({ slot, label }) => {
            const info = saveInfo(slot);
            return (
              <button key={slot} disabled={!info} onClick={() => { const s = loadGame(slot); if (s) onStart(s); }}>
                <b>{label}</b>
                <small>{info ? `${info.force ? info.force + ' · ' : ''}${info.year}년 ${info.month}월 · ${when(info.savedAt)} 저장` : '없음'}</small>
              </button>
            );
          })}
          <button onClick={() => setFileLoad(true)}><b>파일에서</b><small>내보낸 저장 파일 불러오기</small></button>
        </div>
        {fileLoad && <SaveDialog mode="load" onLoad={onStart} onClose={() => setFileLoad(false)} />}
      </div>
    </div>
  );
}
