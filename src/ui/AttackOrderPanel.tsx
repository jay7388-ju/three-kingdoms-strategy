import { useState } from 'react';
import type { City } from '../data/types';
import { ANY_TARGET, orderGovernor, orderName, setAttackOrder, temperOf, viewOrder } from '../game/attackOrder';
import type { CommandResult } from '../game/commands';
import { governorOf } from '../game/governor';
import { j } from '../game/josa';
import { forceOf, type GameState } from '../game/state';
import { marchTargets } from '../game/war';

/** 공격 지시: 칠 도시만 정해 두면 때는 태수가 정해 스스로 출진한다. 고른 목표는 단추를 눌러야 적용된다 */
export function AttackOrderPanel({ state, city, onResult }: { state: GameState; city: City; onResult: (r: CommandResult) => void }) {
  const now = city.attackOrder;
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [draftDirect, setDraftDirect] = useState<boolean | undefined>(undefined);
  const targets = marchTargets(state, city);
  if (!targets.length && !now) return null;
  const governor = orderGovernor(state, city);
  const seated = !!governorOf(state, city);
  const pick = draft ?? now ?? ANY_TARGET;
  const v = viewOrder(state, city, pick);
  const direct = draftDirect ?? !!city.attackDirect;
  const changed = pick !== now || direct !== !!city.attackDirect;
  const apply = (target: string | null) => {
    setDraft(undefined);
    setDraftDirect(undefined);
    onResult({
      state: setAttackOrder(state, city.id, target, target === null ? undefined : direct), ok: true,
      message: target === null ? `${city.name}의 공격 지시를 거뒀어요`
        : `${city.name} 태수 ${governor?.name ?? ''}에게 ${j(orderName(state, target), '을를')} 치라고 지시했어요. 때는 태수가 정하고, 전투는 ${direct ? '직접 지휘해요' : 'AI가 치러요'}`,
    });
  };
  return (
    <div className={`delegate attack-order ${now ? 'on' : ''}`}>
      {now
        ? <p className="delegate-now"><b>공격 지시</b>{orderName(state, now)} 공격 · 때는 {governor ? `태수 ${governor.name}` : '태수'}에게 · 전투는 {city.attackDirect ? '직접' : 'AI가'}</p>
        : <div className="delegate-row"><b>공격 지시 <small>때는 태수가 정해 출진해요</small></b></div>}
      <label className="delegate-row">
        <span>목표</span>
        <select value={pick} onChange={(e) => setDraft(e.target.value)}>
          <option value={ANY_TARGET}>태수가 고르기 (가장 칠 만한 이웃)</option>
          {targets.map((c) => <option key={c.id} value={c.id}>{c.name} ({forceOf(state, c.forceId)?.name ?? '공백지'} · {c.troops.toLocaleString()}명)</option>)}
          {now && now !== ANY_TARGET && !targets.some((c) => c.id === now) && <option value={now}>{orderName(state, now)} (이미 우리 땅)</option>}
        </select>
      </label>
      <div className="delegate-row">
        <span>전투</span>
        <button className={direct ? '' : 'on'} aria-pressed={!direct} onClick={() => setDraftDirect(false)}>AI가 자동으로</button>
        <button className={direct ? 'on' : ''} aria-pressed={direct} onClick={() => setDraftDirect(true)}>내가 직접 지휘</button>
      </div>
      {governor && <p className="small">{seated ? '태수' : '태수가 비어 있어 턴 종료 때 세울 사람:'} <b>{governor.name}</b> · {temperOf(governor).name}한 성격 · {temperOf(governor).desc}</p>}
      <p className={`order-view ${v.why ? '' : 'go'}`}>
        {v.target && <span>{pick === ANY_TARGET && `${v.target.name}: `}우리 전력 <b>{v.ratio.toFixed(1)}배</b>{v.temper && ` (${v.temper.need.toFixed(1)}배부터 출진)`}</span>}
        <span>{v.why ?? (direct ? '턴을 넘기면 출진하고 전투 화면이 열려요' : '턴을 넘기면 바로 출진해요')}</span>
      </p>
      <div className="delegate-act">
        {changed && <button className="go" onClick={() => apply(pick)}>{now ? '이대로 바꾸기' : '공격 지시 내리기'} <small>{orderName(state, pick)} · {direct ? '직접' : 'AI'}</small></button>}
        {now && <button onClick={() => apply(null)}>지시 거두기</button>}
      </div>
      <p className="small">태수는 성에 남고 다른 장수들이 병사 8할로 나가요. {direct ? '출진하면 전투 화면이 열리고, 도중에 「자동 전투」로 맡길 수도 있어요.' : '싸움은 AI가 치르고 결과만 알려 드려요.'} 기다리는 동안 남은 장수는 훈련과 징병을 해요.</p>
    </div>
  );
}
