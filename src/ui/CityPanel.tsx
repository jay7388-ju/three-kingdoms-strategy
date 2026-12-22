import { officerGrade } from '../game/officers';
import { useState } from 'react';
import { ExpeditionPanel } from './ExpeditionPanel';
import { OfficerDialog } from './OfficerDialog';
import { Portrait } from './Portrait';
import { grantItem, itemsOf } from '../game/items';
import type { City, Officer } from '../data/types';
import { COMMANDS, NEEDS_TARGET, canCommand, costOf, runCommand, type CommandId, type CommandResult } from '../game/commands';
import { ARMS, ENGINES, ENGINE_INFO, TIER_COST, TIER_NAMES, TIER_PERK, WALL_LEVELS, enginesOf, fortDamage, structureMax, tiersOf, wallLevel } from '../game/siege';
import { pactChance, pactTargets, rumorChance, rumorTargets, sowChance, sowTargets } from '../game/diplomacy';
import { RULES } from '../game/rules';
import { describeProfile, devCaps, terrainProfile } from '../data/terrain';
import { foodHarvest, foodUpkeep, forceOf, goldIncome, isRuler, playerForce, type GameState } from '../game/state';

interface Props {
  state: GameState;
  city: City;
  onResult: (r: CommandResult) => void;
  onBattle: (s: GameState) => void;
}

const statLine = (o: Officer) =>
  `통${o.stats.leadership} 무${o.stats.war} 지${o.stats.intelligence} 정${o.stats.politics} 매${o.stats.charisma}`;

export function CityPanel({ state, city, onResult, onBattle }: Props) {
  const [expedition, setExpedition] = useState(false);
  const [officerId, setOfficerId] = useState<string | null>(null);
  const [pending, setPending] = useState<CommandId | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const infoOfficer = info ? state.officers.find((x) => x.id === info) : undefined;
  const me = playerForce(state);
  const caps = devCaps(city);
  const owner = forceOf(state, city.forceId);
  const mine = city.forceId === me.id;
  const here = state.officers.filter((o) => o.cityId === city.id && !o.hidden);
  const ours = here.filter((o) => o.forceId === city.forceId && city.forceId && !o.captiveOf);
  const free = here.filter((o) => !o.forceId && !o.captiveOf);
  const others = here.filter((o) => o.captiveOf || (o.forceId && o.forceId !== city.forceId));
  const selected = ours.find((o) => o.id === officerId) ?? null;

  const run = (cmd: CommandId, target?: string) => {
    if (!selected) return;
    const r = runCommand(state, selected.id, cmd, target);
    setPending(null);
    onResult(r);
  };

  const targets = (cmd: CommandId) => {
    if (cmd === 'recruit') return free.map((o) => ({ id: o.id, label: `${o.name} (${statLine(o)})` }));
    if (cmd === 'move')
      return city.neighbors
        .map((n) => state.cities.find((c) => c.id === n)!)
        .filter((c) => c.forceId === me.id)
        .map((c) => ({ id: c.id, label: c.name }));
    if (!selected) return [];
    const pct = (p: number) => `${Math.round(p * 100)}%`;
    if (cmd === 'alliance' || cmd === 'truce')
      return pactTargets(state, me.id, cmd).map((f) => ({ id: f.id, label: `${f.name} · 성공 ${pct(pactChance(state, selected, f.id, cmd))}` }));
    if (cmd === 'sow')
      return sowTargets(state, selected).map((o) => ({ id: o.id, label: `${o.name} (${forceOf(state, o.forceId)?.name}, 충성 ${o.loyalty}) · 성공 ${pct(sowChance(selected, o))}` }));
    if (cmd === 'forge')
      return ENGINES.map((e) => ({ id: e, label: `${ENGINE_INFO[e].name} · 금 ${ENGINE_INFO[e].cost} (보유 ${enginesOf(city)[e]}) — ${ENGINE_INFO[e].desc}`, off: city.gold < ENGINE_INFO[e].cost }));
    if (cmd === 'upgrade')
      return ARMS.filter((a) => tiersOf(city)[a] < 3).map((a) => {
        const t = tiersOf(city)[a];
        return { id: a, label: `${TIER_NAMES[a][t - 1]} → ${TIER_NAMES[a][t]} · 금 ${TIER_COST[t]} (${TIER_PERK[a][t]})`, off: city.gold < TIER_COST[t] };
      });
    if (cmd === 'rumor')
      return rumorTargets(state, selected).map((c) => ({ id: c.id, label: `${c.name} (${forceOf(state, c.forceId)?.name}) · 성공 ${pct(rumorChance(state, selected, c))}` }));
    return [];
  };
  const prompt: Partial<Record<CommandId, string>> = {
    recruit: '누구를 등용할까요?', move: '어디로 옮길까요?', alliance: '어느 세력에 동맹을 청할까요?',
    truce: '어느 세력에 휴전을 청할까요?', sow: '누구를 이간할까요?', rumor: '어느 도시에 소문을 퍼뜨릴까요?',
    forge: '무엇을 만들까요?', upgrade: '어느 병종을 강화할까요?',
  };

  return (
    <>
      <h2>{city.name}</h2>
      <p className="owner" style={{ color: owner?.color }}>{owner ? owner.name : '공백지'}
        {mine && (
          <label className="delegate" title="맡기면 턴 종료 때 아직 명령하지 않은 장수에게 AI가 내정·징병·방어 명령을 내려요. 출진·이동·외교는 하지 않아요.">
            <input type="checkbox" checked={!!city.delegated} onChange={(e) => {
              const s = structuredClone(state);
              const c = s.cities.find((x) => x.id === city.id)!;
              if (e.target.checked) c.delegated = true; else delete c.delegated;
              onResult({ state: s, ok: true, message: e.target.checked ? `${city.name}을(를) AI에게 맡겼어요. 턴 종료 때 남은 장수에게 명령을 내려요` : `${city.name} 위임을 풀었어요` });
            }} /> AI에게 맡기기
          </label>
        )}
      </p>
      {mine && city.delegated && <p className="small delegate-note">맡긴 도시예요. 직접 명령한 장수는 그대로 두고, 남은 장수만 AI가 명령해요.</p>}
      <table>
        <tbody>
          <tr><th>금</th><td>{city.gold.toLocaleString()} {city.forceId && <small>(매달 +{goldIncome(city)})</small>}</td></tr>
          <tr><th>병량</th><td>{city.food.toLocaleString()} {city.forceId && <small>(매달 -{foodUpkeep(city).toLocaleString()}, 7월 +{foodHarvest(city).toLocaleString()})</small>}</td></tr>
          <tr><th>병력</th><td>{city.troops.toLocaleString()} <small>(훈련 {city.training})</small></td></tr>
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

      {mine && !expedition && city.neighbors.some((n) => state.cities.find((c) => c.id === n)!.forceId !== me.id) && (
        <button className="expedition-btn" onClick={() => setExpedition(true)}>⚔ 출진</button>
      )}
      {mine && expedition && <ExpeditionPanel state={state} city={city} onStart={onBattle} onCancel={() => setExpedition(false)} />}

      <h3>장수 {mine && <small>누르면 명령을 내려요</small>}</h3>
      <ul className="officers">
        {ours.map((o) => {
          const done = state.acted.includes(o.id);
          const ruler = isRuler(state, o.id);
          return (
            <li key={o.id} className={`${mine ? 'pick' : ''} ${o.id === officerId ? 'on' : ''} ${done ? 'done' : ''}`}
              onClick={() => { if (mine) { setOfficerId(o.id === officerId ? null : o.id); setPending(null); } }}>
              <Portrait state={state} officer={o} head={30} />
              <b className="oname" title="장수 정보" onClick={(e) => { e.stopPropagation(); setInfo(o.id); }}>{o.name}<span className={`grade gmini grade-${officerGrade(o)}`}>{officerGrade(o)}</span>{ruler && <span className="tag">군주</span>}</b>
              <span className="lv">Lv{o.level}</span>
              {itemsOf(state, o.id).length > 0 && <span className="lv item" title={itemsOf(state, o.id).map((i) => i.name).join(', ')}>보{itemsOf(state, o.id).length}</span>}
              <span className="st">{statLine(o)}</span>
              {!ruler && <span className={`loy ${o.loyalty < RULES.leaveLoyalty ? 'low' : ''}`}>충{o.loyalty}</span>}
              {mine && done && <span className="tag gray">완료</span>}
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

      {selected && (
        <div className="commands">
          <h3>{selected.name}에게 명령</h3>
          <div className="grid">
            {COMMANDS.map((cmd) => {
              let why = canCommand(state, selected.id, cmd.id);
              if (!why && NEEDS_TARGET.includes(cmd.id) && targets(cmd.id).length === 0)
                why = cmd.id === 'recruit' ? '이 도시에 찾아낸 재야 장수가 없다' : cmd.id === 'move' ? '이웃한 아군 도시가 없다' : '대상이 없다';
              return (
                <button key={cmd.id} disabled={!!why} title={why ?? `${cmd.desc} (${cmd.stat}${costOf(city, cmd.id) ? `, 금 ${costOf(city, cmd.id)}` : ''})`}
                  className={pending === cmd.id ? 'on' : ''}
                  onClick={() => (NEEDS_TARGET.includes(cmd.id) ? setPending(pending === cmd.id ? null : cmd.id) : run(cmd.id))}>
                  {cmd.label}
                  <small>{costOf(city, cmd.id) ? `금 ${costOf(city, cmd.id)}${cmd.id === 'forge' || cmd.id === 'upgrade' ? '~' : ''}` : cmd.stat}</small>
                </button>
              );
            })}
          </div>
          {pending && (
            <div className="targets">
              <p>{prompt[pending]}</p>
              {targets(pending).map((t) => <button key={t.id} disabled={'off' in t && !!t.off} onClick={() => run(pending, t.id)}>{t.label}</button>)}
            </div>
          )}
        </div>
      )}
      {infoOfficer && <OfficerDialog state={state} officer={infoOfficer} onClose={() => setInfo(null)} onGrant={(itemId, toId) => onResult(grantItem(state, itemId, toId))} />}
    </>
  );
}

function Bar({ v, cap }: { v: number; cap: number }) {
  return (
    <span className="bar" title={`이 땅의 상한 ${cap}`}>
      <i style={{ width: `${(v / RULES.maxStat) * 100}%` }} />
      {cap < RULES.maxStat && <u style={{ left: `${(cap / RULES.maxStat) * 100}%` }} />}
      <b>{v}</b>
    </span>
  );
}
