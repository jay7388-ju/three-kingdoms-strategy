import { useBack } from '../app/native';
import { useState } from 'react';
import type { UnitType } from '../battle/types';
import { aptitudeOf, aptKeyOf } from '../game/officers';
import { canSendRelief, RELIEF, reliefSources, sendRelief } from '../game/relief';
import { ARMS, tierName, tiersOf } from '../game/siege';
import { cityById, forceOf, type GameState } from '../game/state';
import { expeditionFoodFor, suggestType, type ExpeditionPick } from '../game/war';
import { NumberInput } from './NumberInput';
import { SameTroops } from './SameTroops';
import { troopsAfterToggle } from './evenTroops';

/** 방어 전투 첫날: 이웃한 우리 도시에서 지원군으로 보낼 장수와 병사를 고른다 */
export function ReliefDialog({ state, onSend, onClose }: { state: GameState; onSend: (s: GameState) => void; onClose: () => void }) {
  useBack(true, onClose);
  const b = state.battle!;
  const to = cityById(state, b.cityId);
  const sources = reliefSources(state, to);
  const [picks, setPicks] = useState<ExpeditionPick[]>([]);
  /** 도시마다 「모두 같게」로 맞춘 숫자. 한 부대만 따로 고치면 풀린다 */
  const [same, setSame] = useState<Record<string, number>>({});
  const why = canSendRelief(state, picks);
  const sum = (side: 'attack' | 'defend') => b.units.filter((u) => u.side === side).reduce((a, u) => a + u.troops, 0);

  const upd = (id: string, patch: Partial<ExpeditionPick>) => setPicks(picks.map((p) => (p.officerId === id ? { ...p, ...patch } : p)));
  /** 넣거나 빼면 그 도시 병력의 절반을 고른 부대끼리 고르게 나눈다 (모두 같게 맞춘 숫자가 있으면 그대로 둔다) */
  const toggle = (id: string, type: UnitType, from: (typeof sources)[number]) => {
    const next = picks.some((p) => p.officerId === id) ? picks.filter((p) => p.officerId !== id) : [...picks, { officerId: id, type, troops: 0 }];
    const here = next.filter((p) => from.officers.some((o) => o.id === p.officerId));
    const each = troopsAfterToggle(same[from.city.id] ?? 0, from.city.troops, from.city.troops / 2, here.length);
    setPicks(next.map((p) => (here.includes(p) ? { ...p, troops: each } : p)));
  };

  return (
    <div className="duel relief-wrap">
      <div className="duel-box relief">
        <h2>지원군</h2>
        <p>{forceOf(state, b.attackerForceId)?.name}의 병사 {sum('attack').toLocaleString()}명이 {to.name}에 쳐들어왔어요. 지키는 병사는 {sum('defend').toLocaleString()}명이에요. 이웃 도시에서 지원군을 보낼까요?</p>
        <div className="relief-list">
          {sources.map((src) => {
            const mine = picks.filter((p) => src.officers.some((o) => o.id === p.officerId));
            const sent = mine.reduce((a, p) => a + p.troops, 0);
            const next = state.pendingAttacks.some((p) => p.toCityId === src.city.id);
            return (
              <section key={src.city.id}>
                <h3>{src.city.name} <small>{src.day}일째 도착 · 병사 {src.city.troops.toLocaleString()}{sent > 0 && ` → ${Math.max(0, src.city.troops - sent).toLocaleString()} 남음`}{sent > 0 && ` · 병량 ${expeditionFoodFor(src.city, mine).toLocaleString()} 사용`}</small></h3>
                {next && <p className="warn">이 도시도 곧 공격받아요. 지킬 병사를 남겨 두세요.</p>}
                <SameTroops values={mine.map((p) => p.troops)} available={src.city.troops} label={`${src.city.name} 모두 같게`} onSet={(troops) => {
                  setSame({ ...same, [src.city.id]: troops });
                  setPicks(picks.map((p) => (mine.includes(p) ? { ...p, troops } : p)));
                }} />
                <ul className="exp-list">
                  {src.officers.map((o) => {
                    const v = picks.find((p) => p.officerId === o.id);
                    return (
                      <li key={o.id} className={v ? 'on' : ''}>
                        <label><input type="checkbox" checked={!!v} disabled={!v && picks.length >= RELIEF.maxUnits} onChange={() => toggle(o.id, suggestType(o), src)} /> <b>{o.name}</b> <small>통{o.stats.leadership} 무{o.stats.war} 지{o.stats.intelligence}</small></label>
                        {v && (
                          <span className="row">
                            <select aria-label={`${o.name} 병종`} value={v.type} onChange={(e) => upd(o.id, { type: e.target.value as UnitType })}>
                              {ARMS.map((t) => <option key={t} value={t}>{tierName(t, tiersOf(src.city)[t])} · 적성 {aptitudeOf(o)[aptKeyOf(t)]}</option>)}
                            </select>
                            <NumberInput label={`${o.name} 병력`} step={500} value={v.troops} onChange={(troops) => { setSame({ ...same, [src.city.id]: 0 }); upd(o.id, { troops }); }} /> 명
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
        <p className="small">{RELIEF.maxUnits}부대까지, 첫날에 한 번만 보낼 수 있어요. 보낸 장수는 이번 달 명령을 쓰고, 싸움이 끝나면 남은 병사와 함께 돌아가요.</p>
        {picks.length > 0 && why && <p className="warn">{why}</p>}
        <div className="battle-actions">
          <button className="end-turn" disabled={!!why} onClick={() => onSend(sendRelief(state, picks))}>{picks.length ? `${picks.length}부대 보내기` : '장수를 골라 주세요'}</button>
          <button className="ghost-dark" onClick={onClose}>보내지 않기</button>
        </div>
      </div>
    </div>
  );
}
