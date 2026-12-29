import { useBack } from '../app/native';
import { useEffect, useState } from 'react';
import { HOME_BACKDROP, STORY_CARDS } from '../data/titleCards';
import type { Scenario } from '../data/types';
import { newDraw } from '../game/draw';
import { loadGame, latestSave } from '../game/save';
import type { GameState } from '../game/state';
import { medalCount, readRecords, titlesOf } from '../game/soloRecords';
import { HelpDialog } from './HelpDialog';
import { InkWipe } from './InkWipe';
import { NewGame } from './NewGame';
import { RecordsDialog } from './RecordsDialog';
import { SaveDialog } from './SaveDialog';
import { SettingsDialog } from './SettingsDialog';
import { TitleBackdrop } from './TitleBackdrop';

interface Props {
  scenarios: Scenario[];
  onStart: (s: GameState) => void;
}

/** 제목 화면: 첫 화면(이어하기·새 게임·단판 결전·훈장·불러오기·설정·도움말)과 새 게임 고르기 */
export function TitleScreen({ scenarios, onStart }: Props) {
  const [page, setPage] = useState<'home' | 'new'>('home');
  const [card, setCard] = useState(STORY_CARDS[0]);
  const [draw, setDraw] = useState(() => newDraw()); // 처음으로 나갔다 와도 뽑은 것과 남은 횟수는 그대로
  const [dialog, setDialog] = useState<null | 'load' | 'settings' | 'records' | 'help'>(null);
  const [ready, setReady] = useState(false); // 첫 화면이 뜬 뒤에 나머지 배경을 미리 받는다
  useEffect(() => { const t = setTimeout(() => setReady(true), 1200); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (dialog) setDialog(null);
      else setPage('home');
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [dialog]);

  useBack(page === 'new', () => setPage('home'));

  const last = latestSave();
  const records = readRecords();
  const honor = titlesOf(records).at(-1);
  const medals = medalCount(records);
  const openNew = (id: string) => { setCard(STORY_CARDS.find((c) => c.id === id)!); setPage('new'); };
  const resume = () => { const s = last && loadGame(last.slot); if (s) onStart(s); };

  return (
    <div className={`title-screen ${page}`}>
      <TitleBackdrop now={page === 'home' ? HOME_BACKDROP : card.backdrop} preload={ready || page === 'new'} />
      <InkWipe />
      {page === 'home' ? (
        <main className="th">
          <h1>삼국지 전략</h1>
          <p className="th-sub">난세의 한복판에서 천하를 다툰다</p>
          <nav className="th-menu">
            {last && (
              <button className="main" onClick={resume}>
                <b>이어하기</b><small>{last.info.force ? `${last.info.force} · ` : ''}{last.info.year}년 {last.info.month}월</small>
              </button>
            )}
            <button className={last ? '' : 'main'} onClick={() => openNew('189')}><b>새 게임</b></button>
            <button onClick={() => openNew('solo-cliffs')}><b>단판 결전</b><small>적벽 · 관도 · 호로관</small></button>
            <button onClick={() => setDialog('records')}><b>훈장과 칭호</b>{medals > 0 && <small>{honor ? `「${honor}」` : `훈장 ${medals}개`}</small>}</button>
            <button onClick={() => setDialog('load')}><b>불러오기</b></button>
            <button onClick={() => setDialog('settings')}><b>설정</b></button>
            <button onClick={() => setDialog('help')}><b>도움말</b></button>
          </nav>
        </main>
      ) : (
        <NewGame scenarios={scenarios} card={card} draw={draw} onDraw={setDraw} onCard={setCard} onStart={onStart} onBack={() => setPage('home')} />
      )}
      {dialog === 'load' && <SaveDialog mode="load" onLoad={onStart} onClose={() => setDialog(null)} />}
      {dialog === 'records' && <RecordsDialog records={records} onClose={() => setDialog(null)} />}
      {dialog === 'help' && <HelpDialog topic="start" onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
