import { useState } from 'react';
import { STORY_CARDS, type StoryCard } from '../data/titleCards';
import type { Scenario } from '../data/types';
import { runEvents } from '../game/events';
import { j } from '../game/josa';
import { DIFFICULTY, type Difficulty } from '../game/rules';
import { createSolo } from '../game/solo';
import { applyReward, eliteOpen, MEDAL_NAME, medalOf, openRewards, readRecords, recordKey } from '../game/soloRecords';
import { createGame, type GameState } from '../game/state';
import { PHOTOS, portraitUrl } from '../render/portrait';

/** 새 게임과 단판 결전: 이야기(그림 카드) → 군주(초상화) → 난이도를 한 화면에서 고른다 */
export function NewGame({ scenarios, card, onCard, onStart, onBack }: {
  scenarios: Scenario[];
  card: StoryCard;
  onCard: (c: StoryCard) => void;
  onStart: (s: GameState) => void;
  onBack: () => void;
}) {
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [wantElite, setElite] = useState(false);
  const [reward, setReward] = useState<string | null>(null);
  const [records] = useState(readRecords);
  const [picked, setPicked] = useState<string | null>(null);
  const scenario = scenarios.find((x) => x.id === card.scenarioId)!;
  const ids = Object.keys(card.forces);
  const forceId = picked && ids.includes(picked) ? picked : ids[0]; // 이야기를 바꿔도 같은 군주가 있으면 그대로 둔다
  const force = scenario.forces.find((f) => f.id === forceId)!;

  const solo = card.solo;
  const elite = !!solo && wantElite && eliteOpen(records, solo);
  const rewards = solo ? [] : openRewards(records);
  const start = () => onStart(solo
    ? createSolo(solo, forceId, difficulty, { elite })
    : runEvents(applyReward(createGame(scenario, undefined, difficulty, forceId), reward)));

  return (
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
        <div className={`ng-lords ${rewards.length ? 'short' : ''}`}>
          {ids.map((id) => {
            const f = scenario.forces.find((x) => x.id === id)!;
            const o = scenario.officers.find((x) => x.id === f.rulerId)!;
            const best = solo && records[recordKey(solo, id, elite)];
            const medal = solo ? medalOf(records, solo, id, elite) : null;
            const cities = scenario.cities.filter((c) => c.forceId === id).length;
            const officers = scenario.officers.filter((x) => x.forceId === id).length;
            return (
              <button key={id} className="ng-lord" aria-pressed={id === forceId} onClick={() => setPicked(id)} style={{ borderTopColor: f.color }}>
                <span className={`ng-face ${PHOTOS.has(o.id) ? '' : 'drawn'}`}><img src={portraitUrl({ id: o.id, age: scenario.startYear - o.birthYear, ...o.stats, color: f.color, ruler: true, female: o.female })} alt="" draggable={false} /></span>
                <span className="ng-lord-text">
                  <b>{o.name}</b>
                  <small>{medal && <span className={`medal ${medal} ${elite ? 'elite' : ''}`} role="img" aria-label={MEDAL_NAME[medal]} />}{solo ? (best ? `최고 ${best}점` : '아직 기록 없음') : `도시 ${cities} · 장수 ${officers}`}</small>
                  <span>{card.forces[id]}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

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
  );
}
