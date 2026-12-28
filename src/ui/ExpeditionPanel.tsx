import { aptitudeOf, aptKeyOf, ultimateOf } from '../game/officers';
import { BOND_RULES, partnerIds } from '../game/bonds';
import { useState } from 'react';
import type { City } from '../data/types';
import type { UnitType } from '../battle/types';
import { commandOf } from '../battle/battle';
import { BATTLE, COMMAND, HEAL, TACTICS, UNIT_INFO } from '../battle/rules';
import { enoughUnits, meetAt } from '../battle/pitched';
import { isWaterCity } from '../battle/maps';
import { attackRatio } from '../game/ai';
import { atWar } from '../game/diplomacy';
import { forceOf, playerForce, type GameState } from '../game/state';
import { MIN_UNIT_TROOPS, canExpedition, expeditionFoodFor, isEngine, startExpedition, suggestType, type ExpeditionPick } from '../game/war';
import { towerCount } from '../game/cityLevel';
import { aidSources, canSendAid, RELIEF, reliefSources, type ReliefSource } from '../game/relief';
import { ARMS, ENGINE_INFO, WALL_LEVELS, enginesOf, fortDamage, structureMax, tierName, tiersOf, wallLevel } from '../game/siege';
import { FanBadge } from './UnitBadge';
import { j } from '../game/josa';
import { NumberInput } from './NumberInput';
import { SameTroops } from './SameTroops';
import { evenShare, troopsAfterToggle } from './evenTroops';

interface Props {
  state: GameState;
  city: City;
  onStart: (s: GameState) => void;
  onCancel: () => void;
}

export function ExpeditionPanel({ state, city, onStart, onCancel }: Props) {
  const me = playerForce(state);
  const ready = state.officers.filter((o) => o.cityId === city.id && o.forceId === me.id && !state.acted.includes(o.id));
  // 칠 수 있는 곳 가운데 가장 쉬운 도시를 먼저 고른다 (책사의 조언과 같은 기준)
  const [targets] = useState(() => {
    const go = [...ready].sort((a, b) => b.stats.leadership - a.stats.leadership).slice(0, BATTLE.maxUnits);
    return city.neighbors.map((n) => state.cities.find((c) => c.id === n)!).filter((c) => c.forceId !== me.id)
      .map((c) => ({ c, open: atWar(state, me.id, c.forceId), ratio: attackRatio(state, city, c, go) }))
      .sort((a, b) => Number(b.open) - Number(a.open) || b.ratio - a.ratio).map((x) => x.c);
  });
  const [target, setTarget] = useState(targets[0]?.id ?? '');
  const [picked, setPicked] = useState<Record<string, { on: boolean; type: UnitType; troops: number }>>(() => {
    const top = [...ready].sort((a, b) => b.stats.leadership - a.stats.leadership).slice(0, 3);
    const each = Math.floor(Math.min(city.troops * 0.8, city.troops) / Math.max(1, top.length) / 100) * 100;
    return Object.fromEntries(ready.map((o) => [o.id, { on: top.includes(o), type: suggestType(o), troops: Math.max(MIN_UNIT_TROOPS, each) }]));
  });

  /** 「모두 같게」로 맞춘 숫자. 한 부대만 따로 고치면 0으로 풀린다 */
  const [same, setSame] = useState(0);

  const picks: ExpeditionPick[] = Object.entries(picked).filter(([, v]) => v.on).map(([id, v]) => ({ officerId: id, type: v.type, troops: v.troops }));
  const total = picks.reduce((a, p) => a + p.troops, 0);
  const tc = state.cities.find((c) => c.id === target);
  /** 목표의 다른 이웃인 우리 도시에서 부를 지원군 (도시마다 한 부대) */
  const [aidBy, setAidBy] = useState<Record<string, ExpeditionPick>>({});
  const aidFrom = tc ? aidSources(state, city, tc) : [];
  const aids = aidFrom.flatMap((x) => aidBy[x.city.id] ?? []);
  const setAid = (src: ReliefSource, id: string) => setAidBy((all) => {
    const { [src.city.id]: old, ...rest } = all;
    const o = src.officers.find((x) => x.id === id);
    if (!o) return rest;
    return { ...rest, [src.city.id]: { officerId: id, type: suggestType(o), troops: old?.troops ?? Math.min(RELIEF.aidMaxTroops, evenShare(src.city.troops / 2, 1)) } };
  });
  const why = target ? canExpedition(state, city.id, target, picks) ?? canSendAid(state, city.id, target, aids) : '공격할 이웃 도시가 없다';
  const guards = tc ? state.officers.filter((o) => o.cityId === tc.id && o.forceId && o.forceId === tc.forceId && !o.captiveOf && !o.travel) : [];

  // 병력 차를 보면 적이 들판으로 나올지 짐작할 수 있다
  const lead = [...guards].sort((a, b) => b.stats.leadership - a.stats.leadership)[0];
  const force = [...picks, ...aids].reduce((a, p) => a + (isEngine(p.type) ? 0 : p.troops), 0);
  const canStand = enoughUnits(Math.min(guards.length, BATTLE.maxUnits), picks.filter((p) => !isEngine(p.type)).length);
  const meets = !!tc && canStand && force > 0 && tc.troops / force >= meetAt(lead.stats);

  const helpers = tc ? reliefSources(state, tc) : [];

  const bonded = ready.filter((o) => picked[o.id].on && partnerIds(state, o.id).some((id) => picked[id]?.on));

  const smart = ready.filter((o) => commandOf(o.stats.intelligence) > 0).sort((a, b) => b.stats.intelligence - a.stats.intelligence);
  const advisor = smart.find((o) => picked[o.id].on), advisable = smart[0];

  const upd = (id: string, patch: Partial<{ on: boolean; type: UnitType; troops: number }>) => {
    if ('troops' in patch) setSame(0);
    setPicked((p) => {
      const next = { ...p, [id]: { ...p[id], ...patch } };
      // 출진 장수를 넣거나 빼면 병력을 다시 고르게 나눈다 (모두 같게 맞춘 숫자가 있으면 그대로 둔다)
      if ('on' in patch) {
        const on = Object.keys(next).filter((k) => next[k].on);
        const each = troopsAfterToggle(same, city.troops, city.troops * 0.9, on.length);
        for (const k of on) next[k] = { ...next[k], troops: each };
      }
      return next;
    });
  };
  const setAll = (troops: number) => {
    setSame(troops);
    setPicked((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.on ? { ...v, troops } : v])));
  };

  return (
    <div className="expedition">
      <h3>출진</h3>
      <label>목표 도시{' '}
        <select value={target} onChange={(e) => { setTarget(e.target.value); setAidBy({}); }}>
          {targets.map((c) => <option key={c.id} value={c.id}>{c.name} ({forceOf(state, c.forceId)?.name ?? '공백지'} · {c.troops.toLocaleString()}명)</option>)}
        </select>
      </label>
      {tc && <p className="small">수비: 병력 {tc.troops.toLocaleString()}, 장수 {guards.length ? guards.map((o) => o.name).join(', ') : '없음'}<br />
        성: {WALL_LEVELS[wallLevel(tc) - 1].name} (성문 {Math.round(structureMax(tc, 'gate') * (1 - fortDamage(tc)))} · 성벽 {Math.round(structureMax(tc, 'wall') * (1 - fortDamage(tc)))}{towerCount(tc) > 0 && ` · 궁병탑 ${towerCount(tc)}개`}){wallLevel(tc) >= 2 && ' — 충차·발석차가 있으면 수월해요'}{helpers.length > 0 && <><br />지원군: {helpers.map((h) => h.city.name).join(', ')}에서 {helpers[0].day}일째부터 올 수 있어요</>}{isWaterCity(tc.id) && <><br />수상전: 배를 타고 싸워요. 기병은 물 위에서 약하고, 화계가 잘 통해요</>}</p>}
      {tc && force > 0 && <p className="small">{meets ? <><b>야전이 될 듯해요.</b> 병력 차가 크지 않아 수비군이 성을 나와 맞서요. 크게 이기면 성이 문을 열고, 병기는 이어지는 공성전에서만 써요</> : <><b>공성전이 될 듯해요.</b> {canStand ? '우리 병력이 훨씬 많아 수비군이 성에서 지켜요' : '적의 장수가 우리 부대보다 훨씬 적어 성에서 지켜요'}</>}</p>}
      <SameTroops values={picks.map((p) => p.troops)} available={city.troops} onSet={setAll} />
      {picks.some((p) => p.troops > BATTLE.massCap) && <p className="small">한 부대에서 {BATTLE.massCap.toLocaleString()}명을 넘는 병사는 공격 힘을 {Math.round(BATTLE.massOver * 100)}%만 내요. 장수를 더 데려가 나누면 좋아요</p>}
      <ul className="exp-list">
        {ready.map((o) => {
          const v = picked[o.id];
          return (
            <li key={o.id} className={v.on ? 'on' : ''}>
              <label><input type="checkbox" checked={v.on} onChange={(e) => upd(o.id, { on: e.target.checked })} /> <b>{o.name}</b>{ultimateOf(o.id) && <small className="ult-line"> ★{ultimateOf(o.id)!.name}</small>} <small>통{o.stats.leadership} 무{o.stats.war} 지{o.stats.intelligence}</small></label>
              {v.on && (
                <span className="row">
                  <select value={v.type} onChange={(e) => upd(o.id, { type: e.target.value as UnitType })}>
                    {(Object.keys(UNIT_INFO) as UnitType[]).filter((t) => !isEngine(t) || enginesOf(city)[t] > 0 || v.type === t).map((t) => (
                      <option key={t} value={t}>{isEngine(t) ? `${ENGINE_INFO[t].name} (${enginesOf(city)[t]}대)` : tierName(t, tiersOf(city)[t])} · 적성 {aptitudeOf(o)[aptKeyOf(t)]}</option>
                    ))}
                  </select>
                  <NumberInput label={`${o.name} 병력`} step={500} value={v.troops} onChange={(troops) => upd(o.id, { troops })} /> 명
                </span>
              )}
            </li>
          );
        })}
        {ready.length === 0 && <li className="none">이번 달에 출진할 수 있는 장수가 없어요</li>}
      </ul>
      {aidFrom.length > 0 && (
        <div className="aid-pick">
          <b>지원군</b> <small>이웃한 우리 도시마다 {RELIEF.aidPerCity}부대, {RELIEF.aidMaxTroops.toLocaleString()}명까지{aidFrom.length > RELIEF.aidMaxUnits ? ` · 모두 ${RELIEF.aidMaxUnits}부대까지` : ''}</small>
          {aidFrom.map((src) => {
            const v = aidBy[src.city.id], upAid = (patch: Partial<ExpeditionPick>) => setAidBy({ ...aidBy, [src.city.id]: { ...v, ...patch } });
            return (
              <div key={src.city.id} className="aid-city">
                <label><b>{src.city.name}</b> <small>{src.day}일째 도착 · 병사 {src.city.troops.toLocaleString()}</small>
                  <select aria-label={`${src.city.name} 지원군 장수`} value={v?.officerId ?? ''} disabled={!v && aids.length >= RELIEF.aidMaxUnits} onChange={(e) => setAid(src, e.target.value)}>
                    <option value="">부르지 않기</option>
                    {src.officers.map((o) => <option key={o.id} value={o.id}>{o.name} (통{o.stats.leadership} 무{o.stats.war} 지{o.stats.intelligence})</option>)}
                  </select>
                </label>
                {v && (
                  <span className="row">
                    <select aria-label={`${src.city.name} 지원군 병종`} value={v.type} onChange={(e) => upAid({ type: e.target.value as UnitType })}>
                      {ARMS.map((t) => <option key={t} value={t}>{tierName(t, tiersOf(src.city)[t])} · 적성 {aptitudeOf(src.officers.find((o) => o.id === v.officerId)!)[aptKeyOf(t)]}</option>)}
                    </select>
                    <NumberInput label={`${src.city.name} 지원군 병력`} step={500} value={v.troops} onChange={(troops) => upAid({ troops })} /> 명
                    <small>병량 {expeditionFoodFor(src.city, [v]).toLocaleString()} 사용</small>
                  </span>
                )}
              </div>
            );
          })}
          <p className="small">전장 왼쪽 끝으로 들어오고, 싸움이 끝나면 남은 병사와 함께 돌아가요. 보낸 장수는 이번 달 명령을 써요.</p>
        </div>
      )}
      <p className="small">출진 병력 {total.toLocaleString()} / {city.troops.toLocaleString()} · 병량 {expeditionFoodFor(city, picks).toLocaleString()} 사용</p>
      {bonded.length > 0 && <p className="small bond-line">인연: {bonded.map((o) => o.name).join(', ')} — 함께 싸우면 공격 +{Math.round((BOND_RULES.attack - 1) * 100)}%</p>}
      {advisor && <p className="small command-line"><FanBadge /> 책사 {advisor.name}: 곁 {COMMAND.range}칸 안의 아군 공격 +{Math.round(commandOf(advisor.stats.intelligence) * 100)}%, {TACTICS.heal.name} {HEAL.uses}번</p>}
      {!advisor && advisable && <p className="small command-line">지력 {COMMAND.minInt} 이상인 {j(advisable.name, '을를')} 데려가면 책사로 곁의 아군을 도와요</p>}
      {why && <p className="warn">{why}</p>}
      <div className="battle-actions">
        <button className="end-turn" disabled={!!why} onClick={() => onStart(startExpedition(state, city.id, target, picks, aids))}>출진!</button>
        <button className="ghost-dark" onClick={onCancel}>취소</button>
      </div>
    </div>
  );
}
