import { useCallback, useState } from 'react';
import { STORY_CARDS, type StoryCard } from '../data/titleCards';
import type { Scenario } from '../data/types';
import { runEvents } from '../game/events';
import { j } from '../game/josa';
import { DIFFICULTY, type Difficulty } from '../game/rules';
import { applyDraw, drawnOfficer, type Draw } from '../game/draw';
import { createSolo } from '../game/solo';
import { applyReward, eliteOpen, medalOf, openRewards, readRecords, recordKey } from '../game/soloRecords';
import { createGame, type GameState } from '../game/state';
import { DrawDialog, drawnFace } from './DrawDialog';
import { Medal } from './Medal';
import { portraitUrl } from '../render/portrait';

/** 새 게임과 단판 결전: 이야기(그림 카드) → 군주(초상화) → 난이도를 한 화면에서 고른다 */
export function NewGame({ scenarios, card, draw, onDraw, onCard, onStart, onBack }: {
  scenarios: Scenario[];
  card: StoryCard;
  draw: Draw;
  onDraw: (d: Draw) => void;
  onCard: (c: StoryCard) => void;
  onStart: (s: GameState) => void;
  onBack: () => void;
}) {
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [wantElite, setElite] = useState(false);
  const [reward, setReward] = useState<string | null>(null);
  const [records] = useState(readRecords);
  const [picked, setPicked] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const scenario = scenarios.find((x) => x.id === card.scenarioId)!;
  const ids = Object.keys(card.forces);
  const forceId = picked && ids.includes(picked) ? picked : ids[0]; // 이야기를 바꿔도 같은 군주가 있으면 그대로 둔다
  const force = scenario.forces.find((f) => f.id === forceId)!;

  const solo = card.solo;
  const elite = !!solo && wantElite && eliteOpen(records, solo);
  const rewards = solo ? [] : openRewards(records);
  const closeDraw = useCallback(() => setDrawing(false), []);
  const start = () => onStart(solo
    ? createSolo(solo, forceId, difficulty, { elite })
    : runEvents(applyReward(applyDraw(createGame(scenario, undefined, difficulty, forceId), draw.ids), reward)));

  return (
    <>
    <div className="ng">
      <header className="ng-head">
        <button className="ng-back" onClick={onBack}>처음으로</button>
        <h1>{solo ? '단판 결전' : '새 게임'}</h1>
      </header>

      <section aria-label="이야기">
        <h2>{solo ? '어느 결전에 나설까요' : '어느 이야기로 들어갈까요'}</h2>
        <div className="ng-cards">
          {STORY_CARDS.filter((c) => !!c.solo === !!solo).map((c) => (
            <button key={c.id} className="ng-card" aria-pressed={c.id === card.id} onClick={() => onCard(c)}>
              <img src={`${import.meta.env.BASE_URL}${c.backdrop.src}`} alt="" draggable={false} />
              <span className="ng-card-text">
                <small>{c.year}</small>
                <b>{c.title}</b>
                <span>{c.line}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="군주">
        <h2>{solo ? '누구로 싸울까요' : '누구로 천하에 나설까요'}</h2>
        <div className={`ng-lords ${rewards.length ? 'short' : solo ? '' : 'mid'}`}>
          {ids.map((id) => {
            const f = scenario.forces.find((x) => x.id === id)!;
            const o = scenario.officers.find((x) => x.id === f.rulerId)!;
            const best = solo && records[recordKey(solo, id, elite)];
            const medal = solo ? medalOf(records, solo, id, elite) : null;
            const cities = scenario.cities.filter((c) => c.forceId === id).length;
            const officers = scenario.officers.filter((x) => x.forceId === id).length;
            return (
              <button key={id} className="ng-lord" aria-pressed={id === forceId} onClick={() => setPicked(id)} style={{ borderTopColor: f.color }}>
                <span className="ng-face"><img src={portraitUrl({ id: o.id, age: scenario.startYear - o.birthYear, ...o.stats, color: f.color, ruler: true, female: o.female })} alt="" draggable={false} /></span>
                <span className="ng-lord-text">
                  <b>{o.name}</b>
                  <small>{solo && medal && <Medal battle={solo} metal={medal} elite={elite} />}{solo ? (best ? `최고 ${best}점` : '아직 기록 없음') : `도시 ${cities} · 장수 ${officers}`}</small>
                  <span>{card.forces[id]}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {!solo && (
        <section aria-label="장수 뽑기">
          <h2>처음부터 함께할 장수를 뽑을 수 있어요</h2>
          <div className="ng-draw">
            <button className="ng-draw-open" onClick={() => setDrawing(true)}>
              <b>{!draw.ids.length ? '장수 뽑기' : draw.shown.length < draw.ids.length ? '이어서 뽑기' : '뽑은 장수 보기'}</b>
              <small>{draw.ids.length ? `${draw.ids.length}명이 함께해요` : '몇 명이 올지, 누가 올지 차례로 뽑아요'}</small>
            </button>
            {draw.shown.map((id) => (
              <span key={id} className="ng-drawn"><img src={drawnFace(id, force.color)} alt="" draggable={false} />{drawnOfficer(id).name}<i className={`grade grade-${drawnOfficer(id).grade}`}>{drawnOfficer(id).grade}</i></span>
            ))}
          </div>
        </section>
      )}

      {rewards.length > 0 && (
        <section aria-label="결전 보상">
          <h2>단판 결전의 보상을 하나 가져갈 수 있어요</h2>
          <div className="ng-rewards">
            <button aria-pressed={reward === null} onClick={() => setReward(null)}><b>가져가지 않음</b></button>
            {rewards.map((w) => <button key={w.id} aria-pressed={reward === w.id} onClick={() => setReward(w.id)}><b>{w.name}</b><small>{w.desc}</small></button>)}
          </div>
        </section>
      )}

      <footer className="ng-foot">
        <div className="ng-diff" role="group" aria-label="난이도">
          {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
            <button key={d} aria-pressed={!elite && d === difficulty} onClick={() => { setDifficulty(d); setElite(false); }}>{DIFFICULTY[d].name}</button>
          ))}
          {solo && <button aria-pressed={elite} disabled={!eliteOpen(records, solo)} onClick={() => setElite(true)}>맹장전</button>}
          <p>{!solo ? DIFFICULTY[difficulty].desc : elite ? '어려움보다 적의 군사가 더 많아요' : eliteOpen(records, solo) ? 'S를 받아 맹장전이 열려 있어요' : '이 결전에서 S를 받으면 맹장전이 열려요'}</p>
        </div>
        <button className="end-turn ng-start" onClick={start}>{j(force.name, '으로')} 시작</button>
      </footer>
    </div>
    {drawing && <DrawDialog draw={draw} color={force.color} onDraw={onDraw} onClose={closeDraw} />}
    </>
  );
}
