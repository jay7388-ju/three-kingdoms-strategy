import { resolveNotice } from '../game/events';
import type { GameState } from '../game/state';
import { useEffect, useState } from 'react';
import { sceneArt } from '../game/sceneArt';
import { EventScene, ScenePicture } from './EventScene';
import { play } from '../audio/sound';

/** 역사 사건 알림. 선택지가 있으면 고르게 한다. */
export function EventDialog({ state, setState }: { state: GameState; setState: (s: GameState) => void }) {
  const n = (state.eventQueue ?? [])[0];
  const title = n?.title;
  const [broken, setBroken] = useState(''); // 불러오지 못한 그림은 코드로 그린 장면으로 대신한다
  useEffect(() => { if (title) play('event'); }, [title]);
  if (!n) return null;
  const found = sceneArt(state, n.scene);
  const art = found && found.id !== broken ? found : null;
  const head = <><p className="event-date">{state.year}년 {state.month}월</p><h2>{n.title}</h2></>;
  return (
    <div className="duel">
      <div className={`duel-box event ${art ? 'with-art' : n.scene ? 'with-scene' : ''}`}>
        {art ? <ScenePicture key={art.id} art={art} onError={() => setBroken(art.id)}>{head}</ScenePicture> : head}
        {n.scene && !art && <EventScene state={state} bg={n.scene.bg} who={n.scene.who} />}
        <p className="event-text">{n.text}</p>
        <div className="battle-actions">
          {n.options
            ? n.options.map((label, i) => <button key={i} className={i === 0 ? 'end-turn' : 'ghost-dark'} onClick={() => setState(resolveNotice(state, i))}>{label}</button>)
            : <button className="end-turn" onClick={() => setState(resolveNotice(state))}>확인</button>}
        </div>
      </div>
    </div>
  );
}
