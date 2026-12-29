import { useBack } from '../app/native';
import { officerGrade } from '../game/officers';
import { statLine } from './commandTargets';
import { useState } from 'react';
import { AttackOrderPanel } from './AttackOrderPanel';
import { ExpeditionPanel } from './ExpeditionPanel';
import { OfficerDialog } from './OfficerDialog';
import { Portrait } from './Portrait';
import { LevelBadge } from './castleParts';
import { grantItem, itemsOf } from '../game/items';
import type { City } from '../data/types';
import { DELEGATE_TERMS, FOCUSES, focusOf, setDelegation, setFocus, termName, type Delegation, type Focus } from '../game/delegation';
import { j } from '../game/josa';
import { runCommand, type CommandResult } from '../game/commands';
import { ARMS, ENGINES, ENGINE_INFO, TIER_NAMES, WALL_LEVELS, enginesOf, fortDamage, structureMax, tiersOf, wallLevel } from '../game/siege';
import { dismissGovernor, governorOf, governorPerk, governorPool } from '../game/governor';
import { travelText } from '../game/travel';
import { cargoText, incoming } from '../game/transport';
import { RULES } from '../game/rules';
import { marchTargets } from '../game/war';
import { cityCaps, cityLevel, levelInfo, maxCityLevel } from '../game/cityLevel';
import { describeProfile, terrainProfile } from '../data/terrain';
import { foodHarvest, foodUpkeep, forceOf, goldIncome, isRuler, playerForce, type GameState } from '../game/state';

interface Props {
  state: GameState;
  city: City;
  onResult: (r: CommandResult) => void;
  onBattle: (s: GameState) => void;
  onWide?: (w: boolean) => void; // 좁은 화면에서 창을 넓힌다
  onEnter?: () => void; // 성 안 화면으로 (내정)
}


export function CityPanel({ state, city, onResult, onBattle, onEnter, onWide }: Props) {
  const [expedition, setExpedition] = useState(false);
  const closeExpedition = () => { setExpedition(false); onWide?.(false); };
  useBack(expedition, closeExpedition);
  const [info, setInfo] = useState<string | null>(null);
  const infoOfficer = info ? state.officers.find((x) => x.id === info) : undefined;
  const me = playerForce(state);
  const caps = cityCaps(city);
  const owner = forceOf(state, city.forceId);
  const governor = governorOf(state, city);
  const mine = city.forceId === me.id;
  const here = state.officers.filter((o) => o.cityId === city.id && !o.hidden);
  const ours = here.filter((o) => o.forceId === city.forceId && city.forceId && !o.captiveOf);
  const free = here.filter((o) => !o.forceId && !o.captiveOf);
  const others = here.filter((o) => o.captiveOf || (o.forceId && o.forceId !== city.forceId));


  return (
    <div className="city-panel">
      <h2>{city.name} <LevelBadge city={city} /></h2>
      <p className="owner" style={{ color: owner?.color }}>{owner ? owner.name : '공백지'}
      </p>
      {mine && <DelegateRow state={state} city={city} onResult={onResult} />}
      <table>
        <tbody>
          {!mine && governor && <tr><th>태수</th><td>{governor.name}</td></tr>}
          <tr><th>레벨</th><td>{cityLevel(city)} {levelInfo(city).name} <small>(이 도시의 최고 {maxCityLevel(city)})</small></td></tr>
          <tr><th>금</th><td>{city.gold.toLocaleString()} {city.forceId && <small>(매달 +{goldIncome(city)})</small>}</td></tr>
          <tr><th>병량</th><td>{city.food.toLocaleString()} {city.forceId && <small>(매달 -{foodUpkeep(city).toLocaleString()}, 7월 +{foodHarvest(city).toLocaleString()})</small>}</td></tr>
          <tr><th>병력</th><td>{city.troops.toLocaleString()} <small>(훈련 {city.training})</small></td></tr>
          {mine && incoming(state, city).map((x, i) => <tr key={i}><th>오는 짐</th><td>{cargoText(x)} <small>({travelText(x.months)})</small></td></tr>)}
          <tr><th>인구</th><td>{city.population.toLocaleString()}</td></tr>
          <tr><th>땅</th><td>{describeProfile(terrainProfile(city.x, city.y))}</td></tr>
          <tr><th>농업</th><td><Bar v={city.agriculture} cap={caps.agriculture} /></td></tr>
          <tr><th>상업</th><td><Bar v={city.commerce} cap={caps.commerce} /></td></tr>
          <tr><th>방어</th><td><Bar v={city.defense} cap={caps.defense} /></td></tr>
          <tr><th>성</th><td>
            <b>{WALL_LEVELS[wallLevel(city) - 1].name}</b>{' '}
            <small title="성문·성벽 한 칸의 내구도 (도시마다 견고함이 다르고, 방어가 높을수록 단단해요)">성문 {structureMax(city, 'gate')} · 성벽 {structureMax(city, 'wall')}</small>
            {fortDamage(city) > 0 && <small className="warn-text"> 파손 {Math.round(fortDamage(city) * 100)}%</small>}
          </td></tr>
          {(mine || ARMS.some((a) => tiersOf(city)[a] > 1)) && <tr><th>병종</th><td><small>{ARMS.map((a) => TIER_NAMES[a][tiersOf(city)[a] - 1]).join(' · ')}</small></td></tr>}
          {mine && ENGINES.some((e) => enginesOf(city)[e] > 0) && <tr><th>병기</th><td><small>{ENGINES.filter((e) => enginesOf(city)[e] > 0).map((e) => `${ENGINE_INFO[e].name} ${enginesOf(city)[e]}`).join(' · ')}</small></td></tr>}
        </tbody>
      </table>

      {/* 휴대폰에서는 이 칸이 도시 이름 바로 아래로 온다 (App.css .city-acts) */}
      <div className="city-acts">
      {mine && !expedition && onEnter && (
        <button className="enter-castle" onClick={onEnter} title="성 안에서 건물을 눌러 내정·군사·외교 명령을 내려요 (지도에서 도시를 두 번 눌러도 돼요)">🏯 성 안으로 <small>내정·명령</small></button>
      )}
      {mine && !expedition && marchTargets(state, city).length > 0 && (
        <button className="expedition-btn" onClick={() => { setExpedition(true); onWide?.(true); }}>⚔ 출진</button>
      )}
      {mine && expedition && <ExpeditionPanel state={state} city={city} onStart={onBattle} onCancel={closeExpedition} />}
      </div>
      {mine && !expedition && <AttackOrderPanel state={state} city={city} onResult={onResult} />}

      <h3>장수 {mine && <small>명령은 성 안에서 · 이름을 누르면 정보</small>}</h3>
      <ul className="officers">
        {ours.map((o) => {
          const done = state.acted.includes(o.id);
          const ruler = isRuler(state, o.id);
          return (
            <li key={o.id} className={`${mine ? 'pick' : ''} ${done ? 'done' : ''}`}
              onClick={() => setInfo(o.id)}>
              <Portrait state={state} officer={o} head={30} />
              <b className="oname" title="장수 정보" onClick={(e) => { e.stopPropagation(); setInfo(o.id); }}>{o.name}<span className={`grade gmini grade-${officerGrade(o)}`}>{officerGrade(o)}</span>{ruler && <span className="tag">군주</span>}{governor?.id === o.id && <span className="tag gov">태수</span>}</b>
              <span className="lv">Lv{o.level}</span>
              {itemsOf(state, o.id).length > 0 && <span className="lv item" title={itemsOf(state, o.id).map((i) => i.name).join(', ')}>보{itemsOf(state, o.id).length}</span>}
              <span className="st">{statLine(o)}</span>
              {!ruler && <span className={`loy ${o.loyalty < RULES.leaveLoyalty ? 'low' : ''}`}>충{o.loyalty}</span>}
              {o.travel ? <span className="tag gray">{travelText(o.travel)}</span> : mine && done && <span className="tag gray">완료</span>}
              {mine && !ruler && o.loyalty < 100 && (
                <button className="mini" title={`금 ${RULES.rewardCost}으로 충성도를 올려요`} disabled={city.gold < RULES.rewardCost}
                  onClick={(e) => { e.stopPropagation(); onResult(runCommand(state, o.id, 'reward', o.id)); }}>포상</button>
              )}
            </li>
          );
        })}
        {free.map((o) => (
          <li key={o.id}><Portrait state={state} officer={o} head={30} /><b className="oname" onClick={() => setInfo(o.id)}>{o.name}<span className={`grade gmini grade-${officerGrade(o)}`}>{officerGrade(o)}</span></b><span className="st">{statLine(o)}</span><em>재야</em></li>
        ))}
        {others.map((o) => (
          <li key={o.id}><Portrait state={state} officer={o} head={30} /><b className="oname" onClick={() => setInfo(o.id)}>{o.name}<span className={`grade gmini grade-${officerGrade(o)}`}>{officerGrade(o)}</span></b><span className="st">{statLine(o)}</span><em>{o.captiveOf ? '포로' : forceOf(state, o.forceId)?.name}</em></li>
        ))}
        {here.length === 0 && <li className="none">없음</li>}
      </ul>

      {infoOfficer && <OfficerDialog state={state} officer={infoOfficer} onClose={() => setInfo(null)} onGrant={(itemId, toId) => onResult(grantItem(state, itemId, toId))} />}
    </div>
  );
}

function Bar({ v, cap }: { v: number; cap: number }) {
  return (
    <span className="bar" title={`지금 상한 ${cap}`}>
      <i style={{ width: `${(v / RULES.maxStat) * 100}%` }} />
      {cap < RULES.maxStat && <u style={{ left: `${(cap / RULES.maxStat) * 100}%` }} />}
      <b>{v}</b>
    </span>
  );
}

/** 태수와 맡기기: 도시를 책임질 장수를 고르고, 중점과 기간을 골라 맡기고, 맡긴 동안에는 남은 달 수를 보여 준다 */
function DelegateRow({ state, city, onResult }: Pick<Props, 'state' | 'city' | 'onResult'>) {
  const now = city.delegated;
  // 고른 중점·기간은 「맡기기」를 눌러야 적용된다. undefined면 아직 고르지 않은 것
  const [draftFocus, setDraftFocus] = useState<Focus | undefined>(undefined);
  const [draftTerm, setDraftTerm] = useState<Delegation | undefined>(undefined);
  const focus = draftFocus === undefined ? focusOf(city) : FOCUSES.find((f) => f.id === draftFocus)!;
  const term = draftTerm ?? now ?? DELEGATE_TERMS[0];
  const changed = focus !== focusOf(city) || term !== now;
  const governor = governorOf(state, city);
  const who = governor ? `태수 ${governor.name}` : 'AI';
  const appoint = (id: string) => onResult(id ? runCommand(state, id, 'appoint') : { state: dismissGovernor(state, city.id), ok: true, message: `${city.name}의 태수를 물러나게 했어요` });
  const apply = (next: Delegation | null) => {
    setDraftFocus(undefined);
    setDraftTerm(undefined);
    onResult({
      state: setDelegation(next === null ? state : setFocus(state, city.id, focus.id), city.id, next), ok: true,
      message: next === null ? `${j(city.name, '을를')} 다시 직접 다스려요`
        : now ? `${city.name} 맡기기를 바꿨어요: 중점 ${focus.name}, ${next === true ? '계속' : `${next}개월 남음`}`
          : `${j(city.name, '을를')} ${next === true ? '직접 풀 때까지' : `${next}개월 동안`} ${who}에게 맡겼어요 (중점 ${focus.name})`,
    });
  };
  return (
    <div className={`delegate ${now ? 'on' : ''}`}>
      <label className="delegate-row">
        <span>태수</span>
        <select value={governor?.id ?? ''} onChange={(e) => appoint(e.target.value)}>
          <option value="">없음</option>
          {governorPool(state, city).map((o) => <option key={o.id} value={o.id}>{o.name} (정치 {o.stats.politics} · 통솔 {o.stats.leadership} · 매력 {o.stats.charisma})</option>)}
        </select>
      </label>
      <p className="small gov-perk">{governor ? `달마다 ${governorPerk(governor)}. 임명은 명령 횟수를 쓰지 않아요.` : '태수를 세우면 능력만큼 도시가 달마다 저절로 자라요. 명령 횟수를 쓰지 않아요.'}</p>
      {now
        ? <p className="delegate-now"><b>맡긴 도시</b>{who} · {now === true ? '계속' : `${now}개월 남음`} · 중점 {focusOf(city).name}</p>
        : <div className="delegate-row"><b>{who}에게 맡기기</b></div>}
      <div className="delegate-row">
        <span>중점</span>
        {FOCUSES.map((f) => (
          <button key={f.name} className={f === focus ? 'on' : ''} aria-pressed={f === focus} title={f.desc} onClick={() => setDraftFocus(f.id)}>{f.name}</button>
        ))}
      </div>
      <div className="delegate-row">
        <span>기간</span>
        {DELEGATE_TERMS.map((t) => (
          <button key={String(t)} className={t === term ? 'on' : ''} aria-pressed={t === term} onClick={() => setDraftTerm(t)}>{termName(t)}</button>
        ))}
      </div>
      <div className="delegate-act">
        {(!now || changed) && <button className="go" onClick={() => apply(term)}>{now ? '이대로 바꾸기' : `${who}에게 맡기기`} <small>{focus.name} · {termName(term)}</small></button>}
        {now && <button onClick={() => apply(null)}>직접 다스리기</button>}
      </div>
      <p className="small">{focus.desc} {now ? '중점이나 기간을 새로 고르면 바꿀 수 있어요. 직접 명령한 장수는 그대로 두고, 남은 장수만 알아서 명령해요.' : `턴 종료 때 남은 장수에게 내정·징병·방어 명령을 알아서 내려요. 출진은 공격 지시를 내렸을 때만 하고, 이동·수송·외교는 하지 않아요.${governor ? '' : ' 태수가 없으면 어울리는 장수를 세워요.'}`}</p>
    </div>
  );
}
