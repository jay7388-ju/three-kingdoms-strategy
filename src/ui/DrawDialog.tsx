import { useBack } from '../app/native';
import { useEffect, useState } from 'react';
import { play } from '../audio/sound';
import { DRAW, drawCount, drawnOfficer, drawOfficers, newDraw, type Draw } from '../game/draw';
import { APT_NAME, aptitudeOf, FICTIONAL, ultimateOf, type AptKey } from '../game/officers';
import { STAT_NAME, type StatKey } from '../game/growth';
import { j } from '../game/josa';
import { portraitUrl } from '../render/portrait';

const COUNT_NAME = ['', '한 명', '두 명', '세 명'];
const STICKS = [0, 1, 2];
const odds = (rows: [string, number][]) => rows.map(([k, v]) => `${k} ${v}%`).join(' · ');

export const drawnFace = (id: string, color: string) =>
  portraitUrl({ id, age: 22, ...drawnOfficer(id).stats, color, ruler: false, female: drawnOfficer(id).female });

/** 새 게임 장수 뽑기 창: 산가지로 인원수를 정하고, 그 수만큼 카드를 뒤집는다 */
export function DrawDialog({ draw, color, onDraw, onClose }: { draw: Draw; color: string; onDraw: (d: Draw) => void; onClose: () => void }) {
  useBack(true, onClose);
  const [stick, setStick] = useState<number | null>(null); // 방금 뽑은 산가지 (숫자를 보여 주는 동안)
  const count = draw.ids.length;
  const cards = count > 0 && stick === null;
  const done = cards && draw.shown.length === count;

  // Esc는 이 창만 닫는다 (제목 화면으로 돌아가지 않게 먼저 받는다)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    addEventListener('keydown', onKey, { capture: true });
    return () => removeEventListener('keydown', onKey, { capture: true });
  }, [onClose]);

  const pull = (i: number) => {
    onDraw({ ...draw, ids: drawOfficers(drawCount()), shown: [] });
    setStick(i);
  };
  const flip = (ids: string[]) => {
    if (ids.some((id) => ['SS', 'S'].includes(drawnOfficer(id).grade))) play('victory');
    onDraw({ ...draw, shown: [...draw.shown, ...ids] });
  };

  return (
    <div className="draw" role="dialog" aria-modal="true" aria-label="장수 뽑기">
      <div className="draw-box">
        <h2>{done ? '함께할 장수가 모였어요' : cards ? '카드를 뒤집어 보세요' : stick !== null ? `${COUNT_NAME[count]}이 찾아와요` : '산가지를 하나 뽑으세요'}</h2>
        <p className="draw-step">{cards ? `2단계 · 누가 올까 (${COUNT_NAME[count]})` : '1단계 · 몇 명이 올까'}</p>

        {!cards ? (
          <div className="draw-sticks">
            {STICKS.map((i) => (
              <button key={i} className={`draw-stick ${stick === i ? 'on' : ''}`} disabled={stick !== null} onClick={() => pull(i)} aria-label={`산가지 ${i + 1}`}>
                <span>{stick === i ? COUNT_NAME[count] : ''}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="draw-cards">
            {draw.ids.map((id) => <Card key={id} id={id} color={color} open={draw.shown.includes(id)} onFlip={() => flip([id])} />)}
          </div>
        )}

        <p className="draw-odds">
          {cards ? `한 장마다 ${odds(Object.entries(DRAW.grade).map(([g, v]) => [`${g}급`, v]))}` : odds(Object.entries(DRAW.count).map(([n, v]) => [`${n}명`, v]))}
        </p>
        <div className="draw-actions">
          {stick !== null && <button className="end-turn" autoFocus onClick={() => setStick(null)}>장수 뽑으러 가기</button>}
          {cards && !done && <button className="end-turn" onClick={() => flip(draw.ids.filter((id) => !draw.shown.includes(id)))}>모두 뒤집기</button>}
          {done && <button className="end-turn" autoFocus onClick={onClose}>함께 가기</button>}
          {done && <button className="ng-back" disabled={!draw.left} onClick={() => onDraw(newDraw(draw.left - 1))}>{draw.left ? `인원수부터 다시 뽑기 (${draw.left}번 남음)` : '다시 뽑기를 다 썼어요'}</button>}
          {!count && <button className="ng-back" onClick={onClose}>닫기</button>}
        </div>
      </div>
    </div>
  );
}

function Card({ id, color, open, onFlip }: { id: string; color: string; open: boolean; onFlip: () => void }) {
  const o = drawnOfficer(id);
  const apt = aptitudeOf({ ...o, apt: FICTIONAL.find((f) => f.id === id)!.apt });
  const good = (Object.keys(APT_NAME) as AptKey[]).filter((k) => 'SA'.includes(apt[k]));
  const top = (Object.keys(o.stats) as StatKey[]).reduce((a, k) => (o.stats[k] > o.stats[a] ? k : a));
  const ult = ultimateOf(id);
  return (
    <button className={`draw-card g-${o.grade} ${open ? 'open' : ''}`} disabled={open} onClick={onFlip} aria-label={open ? `${o.name} ${o.grade}급` : '뒤집지 않은 카드'}>
      <span className="draw-turn">
        <span className="draw-back" aria-hidden="true">將</span>
        {open && (
          <span className="draw-front">
            <img src={drawnFace(id, color)} alt="" draggable={false} />
            <span className="draw-info">
              <span className="draw-name"><b>{o.name}</b><i className={`grade grade-${o.grade}`}>{o.grade}급</i></span>
              <span className="draw-stats">{(Object.keys(STAT_NAME) as StatKey[]).map((k) => <span key={k}>{STAT_NAME[k]} <b>{o.stats[k]}</b></span>)}</span>
              <small>{ult ? `필살기 ${ult.name}` : good.length ? `적성 ${good.map((k) => `${APT_NAME[k]} ${apt[k]}`).join(' · ')}` : `${j(STAT_NAME[top], '이가')} 가장 뛰어나요`}</small>
            </span>
          </span>
        )}
      </span>
    </button>
  );
}
