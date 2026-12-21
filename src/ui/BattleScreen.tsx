import { useMemo, useState } from 'react';
import { alive, attackUnit, endBattleTurn, estimateDamage, moveUnit, reachable, targetsFrom, tileAt, unitAt, waitUnit } from '../battle/battle';
import { TERRAIN_NAME, UNIT_INFO } from '../battle/rules';
import type { BattleState, BattleUnit, Side } from '../battle/types';
import { cityById, forceOf, playerForce, type GameState } from '../game/state';
import { resolveBattle } from '../game/war';
import { BattleView, type Highlight } from '../render/BattleView';

interface Props {
  state: GameState;
  setState: (s: GameState) => void;
}

const hex = (c: string | undefined, fallback = 0x8a8178) => (c ? parseInt(c.slice(1), 16) : fallback);

export function BattleScreen({ state, setState }: Props) {
  const b = state.battle!;
  const me = playerForce(state);
  const mySide: Side = b.attackerForceId === me.id ? 'attack' : 'defend';
  const [selId, setSelId] = useState<string | null>(null);
  const sel = b.units.find((u) => u.id === selId && !u.routed) ?? null;
  const city = cityById(state, b.cityId);
  const atk = forceOf(state, b.attackerForceId);
  const def = forceOf(state, b.defenderForceId);

  /** 난수를 쓰는 전투 함수를 부르고, 바뀐 씨앗을 게임 상태에 돌려 놓는다 */
  const apply = (fn: (b: BattleState, r: { seed: number }) => BattleState) => {
    const r = { seed: state.seed };
    const nb = fn(b, r);
    setState({ ...state, battle: nb, seed: r.seed });
  };

  const highlight: Highlight = useMemo(() => {
    const h: Highlight = { move: new Set(), attack: new Set(), selected: sel?.id ?? null };
    if (sel && sel.side === mySide && !sel.done && !b.result) {
      if (!sel.moved) for (const k of reachable(b, sel).keys()) h.move.add(k);
      for (const t of targetsFrom(b, sel)) h.attack.add(`${t.x},${t.y}`);
    }
    return h;
  }, [b, sel, mySide]);

  const onTile = (x: number, y: number) => {
    if (b.result) return;
    const u = unitAt(b, x, y);
    if (sel && sel.side === mySide && !sel.done) {
      if (u && u.side !== mySide && highlight.attack.has(`${x},${y}`)) {
        apply((bb, r) => attackUnit(bb, r, sel.id, u.id));
        setSelId(null);
        return;
      }
      if (!u && highlight.move.has(`${x},${y}`)) {
        apply((bb) => moveUnit(bb, sel.id, x, y));
        return;
      }
    }
    setSelId(u ? u.id : null);
  };

  const finishDay = () => {
    // 아직 행동하지 않은 아군은 그 자리에서 대기
    apply((bb, r) => {
      let nb = bb;
      for (const u of alive(nb, mySide)) if (!u.done) nb = waitUnit(nb, u.id);
      return endBattleTurn(nb, r, mySide);
    });
    setSelId(null);
  };

  const retreat = () => {
    const nb = structuredClone(b);
    nb.result = mySide === 'attack' ? 'defenderWin' : 'attackerWin';
    nb.log.unshift('퇴각했다');
    setState({ ...state, battle: nb });
  };

  const idle = alive(b, mySide).filter((u) => !u.done).length;
  const won = b.result && ((b.result === 'attackerWin') === (mySide === 'attack'));

  return (
    <main className="body">
      <div className="map-wrap">
        <BattleView key={b.cityId + b.fromCityId} battle={b} highlight={highlight} onTile={onTile}
          colors={{ attack: hex(atk?.color), defend: hex(def?.color) }} />
        {b.result && (
          <div className="result">
            <h2>{won ? '승리' : '패배'}</h2>
            <p>{b.log[0]}</p>
            <button className="end-turn" onClick={() => setState(resolveBattle(state))}>전략 지도로 돌아가기</button>
          </div>
        )}
      </div>
      <aside className="panel">
        <h2>{city.name} 공방전</h2>
        <p className="owner">{Math.min(b.day, b.maxDays)}일째 / {b.maxDays}일 · 행동 남은 부대 {idle}</p>
        <div className="sides">
          <SideList title={atk?.name ?? '공격군'} color={atk?.color} units={b.units.filter((u) => u.side === 'attack')} onPick={setSelId} sel={selId} />
          <SideList title={def?.name ?? '수비군'} color={def?.color} units={b.units.filter((u) => u.side === 'defend')} onPick={setSelId} sel={selId} />
        </div>
        {sel && <UnitCard b={b} u={sel} mine={sel.side === mySide} />}
        {sel && sel.side === mySide && !sel.done && !b.result && (
          <div className="battle-actions">
            <button onClick={() => { apply((bb) => waitUnit(bb, sel.id)); setSelId(null); }}>대기</button>
            {highlight.attack.size > 0 && <span className="hint">빨간 칸의 적을 누르면 공격해요</span>}
          </div>
        )}
        {!b.result && (
          <div className="battle-actions">
            <button className="end-turn" onClick={finishDay}>하루 끝내기</button>
            <button className="ghost-dark" onClick={retreat}>퇴각</button>
          </div>
        )}
        <p className="hint">아군 부대를 누르면 파란 칸으로 이동하고, 빨간 칸의 적을 공격할 수 있어요. 공격군은 본성을 차지하거나 수비군을 모두 무너뜨리면 이겨요. 창병은 기병에, 기병은 궁병에, 궁병은 창병에 강해요.</p>
        <h3>전투 기록</h3>
        <ul className="log">{b.log.slice(0, 12).map((l, i) => <li key={i} className={l.startsWith('──') ? 'month' : ''}>{l}</li>)}</ul>
      </aside>
    </main>
  );
}

function SideList({ title, color, units, onPick, sel }: { title: string; color?: string; units: BattleUnit[]; onPick: (id: string) => void; sel: string | null }) {
  return (
    <div className="side">
      <h3 style={{ color }}>{title}</h3>
      <ul className="officers">
        {units.map((u) => (
          <li key={u.id} className={`pick ${u.id === sel ? 'on' : ''} ${u.routed ? 'done' : ''}`} onClick={() => !u.routed && onPick(u.id)}>
            <b>{u.name}</b>
            <span className="st">{UNIT_INFO[u.type].name} {u.routed ? '궤멸' : `${u.troops.toLocaleString()} · 사기 ${u.morale}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UnitCard({ b, u, mine }: { b: BattleState; u: BattleUnit; mine: boolean }) {
  const enemies = targetsFrom(b, u);
  return (
    <div className="unit-card">
      <h3>{u.name} <small>{UNIT_INFO[u.type].name} · {TERRAIN_NAME[tileAt(b, u.x, u.y)]}</small></h3>
      <p>병력 {u.troops.toLocaleString()} / {u.maxTroops.toLocaleString()} · 사기 {u.morale} · 훈련 {u.training}</p>
      <p>통솔 {u.leadership} · 무력 {u.war} · 이동 {UNIT_INFO[u.type].move} · 사거리 {UNIT_INFO[u.type].range}</p>
      {mine && enemies.map((t) => (
        <p key={t.id} className="est">→ {t.name} 공격 시 예상 피해 약 {estimateDamage(b, u, t).toLocaleString()}</p>
      ))}
    </div>
  );
}
