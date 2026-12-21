import { useState } from 'react';
import type { Scenario } from '../data/types';
import { DIFFICULTY, type Difficulty } from '../game/rules';
import { loadGame, saveInfo, type SaveSlot } from '../game/save';
import { createGame, type GameState } from '../game/state';

interface Props {
  scenario: Scenario;
  onStart: (s: GameState) => void;
}

const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 제목 화면: 새 게임(난이도 선택) 또는 이어하기 */
export function TitleScreen({ scenario, onStart }: Props) {
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const player = scenario.forces.find((f) => f.isPlayer)!;
  const slots: { slot: SaveSlot; label: string }[] = [
    { slot: 'auto', label: '자동 저장' },
    { slot: 'manual', label: '직접 저장' },
  ];

  return (
    <div className="title-screen">
      <div className="title-box">
        <h1>삼국지 전략</h1>
        <p className="sub">{scenario.title} · {scenario.startYear}년 {scenario.startMonth}월 · {player.name}</p>

        <h3>새 게임</h3>
        <div className="difficulty">
          {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
            <button key={d} className={d === difficulty ? 'on' : ''} onClick={() => setDifficulty(d)}>
              <b>{DIFFICULTY[d].name}</b>
              <small>{DIFFICULTY[d].desc}</small>
            </button>
          ))}
        </div>
        <button className="end-turn big" onClick={() => onStart(createGame(scenario, undefined, difficulty))}>시작</button>

        <h3>이어하기</h3>
        <div className="continue">
          {slots.map(({ slot, label }) => {
            const info = saveInfo(slot);
            return (
              <button key={slot} disabled={!info} onClick={() => { const s = loadGame(slot); if (s) onStart(s); }}>
                <b>{label}</b>
                <small>{info ? `${info.year}년 ${info.month}월 · ${when(info.savedAt)} 저장` : '없음'}</small>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
