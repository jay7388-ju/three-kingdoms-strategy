import { useEffect, useState } from 'react';
import { CastlePicture } from './CastlePicture';
import { getSettings, onSettings } from '../audio/sound';
import { CastleScene, type BuildingId } from './CastleScene';
import type { City, Officer } from '../data/types';
import { COMMANDS, NEEDS_TARGET, canCommand, costOf, runCommand, type CommandId, type CommandResult } from '../game/commands';
import { devCaps } from '../data/terrain';
import { RULES } from '../game/rules';
import { ENGINE_INFO, WALL_LEVELS, enginesOf, fortDamage, structureMax, tiersOf, TIER_NAMES, ARMS, wallLevel } from '../game/siege';
import { foodHarvest, foodUpkeep, forceOf, goldIncome, isRuler, playerForce, seasonOf, type GameState } from '../game/state';
import { officerGrade } from '../game/officers';
import { play } from '../audio/sound';
import { Portrait } from './Portrait';
import { OfficerDialog } from './OfficerDialog';
import { commandTargets, TARGET_PROMPT } from './commandTargets';

/**
 * 성 안 화면 (10단계 2차, jay 요청 "내정은 성에 들어가서"):
 * 성 안 그림의 건물을 누르면 그 건물의 명령이 나오고, 맡길 장수를 고르면 명령을 내린다.
 * 개발 수치·성 단계·병력·계절에 따라 그림이 달라진다.
 */


interface Building { name: string; desc: string; cmds: CommandId[] }
const BUILDINGS: Record<BuildingId, Building> = {
  office: { name: '관청', desc: '외교·계략과 장수 이동, 포상을 맡아요', cmds: ['alliance', 'truce', 'marriage', 'sow', 'rumor', 'move'] },
  fields: { name: '논밭', desc: '농업을 올리면 7월에 병량을 더 거둬요', cmds: ['farm'] },
  market: { name: '시장', desc: '상업을 올리면 매달 금이 더 들어와요', cmds: ['trade'] },
  barracks: { name: '병영', desc: '병사를 모으고 훈련하고, 병종을 강화해요', cmds: ['draft', 'train', 'upgrade'] },
  workshop: { name: '공방', desc: '충차·발석차 같은 공성 병기를 만들어요', cmds: ['forge'] },
  wall: { name: '성벽', desc: '성을 보수하고, 한 단계 높게 다시 쌓아요', cmds: ['wall', 'fortify'] },
  inn: { name: '주막', desc: '사람이 모이는 곳. 인재와 보물을 찾고 재야 장수를 등용해요', cmds: ['search', 'recruit'] },
};

/** 명령에 맞는 능력치 (장수 고를 때 높은 순으로) */
const KEY_STAT: Partial<Record<CommandId, (o: Officer) => number>> = {
  farm: (o) => o.stats.politics, trade: (o) => o.stats.politics, wall: (o) => o.stats.politics, fortify: (o) => o.stats.politics,
  forge: (o) => o.stats.intelligence, upgrade: (o) => o.stats.leadership, train: (o) => o.stats.leadership, draft: (o) => o.stats.charisma,
  search: (o) => (o.stats.intelligence + o.stats.charisma) / 2, recruit: (o) => o.stats.charisma,
  alliance: (o) => (o.stats.politics + o.stats.charisma) / 2, truce: (o) => (o.stats.politics + o.stats.charisma) / 2,
  marriage: (o) => (o.stats.politics + o.stats.charisma) / 2,
  sow: (o) => o.stats.intelligence, rumor: (o) => o.stats.intelligence,
};

// 게임의 계절(1~3월 봄, 4~6월 여름, 7~9월 가을, 10~12월 겨울)과 맞춘다
const seasonKey = (m: number) => (({ 봄: 'spring', 여름: 'summer', 가을: 'autumn', 겨울: 'winter' }) as const)[seasonOf(m)];

export function CastleScreen({ state, city, onResult, onExit }: { state: GameState; city: City; onResult: (r: CommandResult) => void; onExit: () => void }) {
  const [bld, setBld] = useState<BuildingId | null>(null);
  const [cmd, setCmd] = useState<CommandId | null>(null);
  const [officerId, setOfficerId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [mode, setMode] = useState(getSettings().castle);
  useEffect(() => onSettings((x) => setMode(x.castle)), []);
  const me = playerForce(state);
  const force = forceOf(state, city.forceId);
  const color = force?.color ?? '#8a8178';
  const ours = state.officers.filter((o) => o.cityId === city.id && o.forceId === me.id && !o.captiveOf);
  const free = ours.filter((o) => !state.acted.includes(o.id));
  const season = seasonKey(state.month);
  const caps = devCaps(city);
  const lv = wallLevel(city);
  const dmg = fortDamage(city);
  const selected = ours.find((o) => o.id === officerId) ?? null;

  const pickBuilding = (b: BuildingId) => { setBld(b); setCmd(null); setOfficerId(null); play('click'); };
  const finish = (r: CommandResult) => {
    onResult(r);
    setMsg({ text: r.message, ok: r.ok });
    setCmd(null);
    setOfficerId(null);
  };
  const run = (o: Officer, c: CommandId, target?: string) => finish(runCommand(state, o.id, c, target));
  const chooseOfficer = (o: Officer) => {
    if (!cmd) return;
    if (NEEDS_TARGET.includes(cmd)) { setOfficerId(o.id); return; }
    run(o, cmd);
  };
  const whyCmd = (c: CommandId): string | null => {
    if (!free.length) return '이번 달에 명령할 수 있는 장수가 없어요';
    const reasons = free.map((o) => canCommand(state, o.id, c));
    if (reasons.every((x) => x)) return reasons[0];
    if (NEEDS_TARGET.includes(c) && commandTargets(state, city, free[0], c).length === 0)
      return c === 'recruit' ? '이 도시에 찾아낸 재야 장수가 없어요' : c === 'move' ? '이웃한 아군 도시가 없어요' : c === 'marriage' ? '동맹이나 휴전 중인 세력이 있어야 해요' : '대상이 없어요';
    return null;
  };

  const eng = enginesOf(city);
  const Scene = mode === 'code' ? CastleScene : CastlePicture;
  const svg = (
    <Scene
      s={{ cityId: city.id, color, season, lv, dmg, agri: city.agriculture / Math.max(1, caps.agriculture), commerce: city.commerce, troops: city.troops, population: city.population, ram: eng.ram, catapult: eng.catapult }}
      bld={bld}
      onPick={pickBuilding}
      plates={{
        office: { name: '관청', sub: `${ours.length}명 · 명령 대기 ${free.length}` },
        fields: { name: '논밭', sub: `농업 ${city.agriculture}/${caps.agriculture}` },
        market: { name: '시장', sub: `상업 ${city.commerce}/${caps.commerce} · 금 +${goldIncome(city)}` },
        barracks: { name: '병영', sub: `병력 ${city.troops.toLocaleString()} · 훈련 ${city.training}` },
        workshop: { name: '공방', sub: `충차 ${eng.ram} · 발석차 ${eng.catapult}` },
        wall: { name: '성벽', sub: `${WALL_LEVELS[lv - 1].name} · 방어 ${city.defense}${dmg > 0 ? ` · 파손 ${Math.round(dmg * 100)}%` : ''}` },
        inn: { name: '주막', sub: `재야 ${state.officers.filter((o) => o.cityId === city.id && !o.forceId && !o.hidden && !o.captiveOf).length}명` },
      }}
    />
  );

  // ── 오른쪽 창 ──
  const b = bld ? BUILDINGS[bld] : null;
  const keyStat = cmd ? KEY_STAT[cmd] : undefined;
  const able = cmd ? free.filter((o) => canCommand(state, o.id, cmd) === null).sort((x, y) => (keyStat ? keyStat(y) - keyStat(x) : 0)) : [];
  const targets = cmd && selected ? commandTargets(state, city, selected, cmd) : [];

  return (
    <main className="body castle">
      <div className="map-wrap castle-wrap">
        {svg}
        <button className="castle-exit" onClick={onExit}>← 지도로</button>
        {msg && <div className={`toast ${msg.ok ? '' : 'bad'}`} onClick={() => setMsg(null)}>{msg.text}</div>}
      </div>
      <aside className="panel">
        <h2>{city.name} <small>성 안</small></h2>
        <p className="small castle-stats">
          금 {city.gold.toLocaleString()} (+{goldIncome(city)}) · 병량 {city.food.toLocaleString()} (−{foodUpkeep(city).toLocaleString()}, 7월 +{foodHarvest(city).toLocaleString()})<br />
          병력 {city.troops.toLocaleString()} · 인구 {city.population.toLocaleString()} · 성문 {structureMax(city, 'gate')} · 성벽 {structureMax(city, 'wall')}<br />
          병종 {ARMS.map((a) => TIER_NAMES[a][tiersOf(city)[a] - 1]).join(' · ')}
        </p>
        {!b && <p className="hint">성 안의 건물을 눌러 명령을 내려요. 논밭은 성 밖 서쪽, 성벽은 성문을 눌러도 돼요.</p>}
        {b && (
          <div className="bld-box">
            <h3>{b.name} <small>{b.desc}</small></h3>
            <div className="grid commands">
              {b.cmds.map((c) => {
                const info = COMMANDS.find((x) => x.id === c)!;
                const why = whyCmd(c);
                const cost = costOf(city, c);
                return (
                  <button key={c} disabled={!!why} className={cmd === c ? 'on' : ''} title={why ?? info.desc}
                    onClick={() => { setCmd(cmd === c ? null : c); setOfficerId(null); }}>
                    {info.label}
                    <small>{cost ? `금 ${cost}${c === 'forge' || c === 'upgrade' ? '~' : ''}` : info.stat}</small>
                  </button>
                );
              })}
            </div>
            {cmd && !selected && (
              <div className="targets">
                <p>누구에게 맡길까요? <small>{COMMANDS.find((x) => x.id === cmd)!.stat} 높은 순</small></p>
                {able.length === 0 && <p className="small">이 명령을 할 수 있는 장수가 없어요</p>}
                {able.map((o) => (
                  <button key={o.id} className="pick-officer" onClick={() => chooseOfficer(o)}>
                    <Portrait state={state} officer={o} head={26} />
                    <b>{o.name}</b><span className={`grade gmini grade-${officerGrade(o)}`}>{officerGrade(o)}</span>
                    <small>{COMMANDS.find((x) => x.id === cmd)!.stat} {keyStat ? Math.round(keyStat(o)) : ''}</small>
                  </button>
                ))}
              </div>
            )}
            {cmd && selected && (
              <div className="targets">
                <p>{selected.name}: {TARGET_PROMPT[cmd]}</p>
                {targets.map((tg) => <button key={tg.id} disabled={!!tg.off} onClick={() => run(selected, cmd, tg.id)}>{tg.label}</button>)}
                <button className="ghost-dark" onClick={() => setOfficerId(null)}>다른 장수</button>
              </div>
            )}
            {bld === 'office' && (
              <div className="targets">
                <p>포상 <small>금 {RULES.rewardCost}으로 충성을 올려요</small></p>
                {ours.filter((o) => !isRuler(state, o.id) && o.loyalty < 100).sort((x, y) => x.loyalty - y.loyalty).map((o) => (
                  <button key={o.id} disabled={city.gold < RULES.rewardCost} onClick={() => finish(runCommand(state, o.id, 'reward', o.id))}>{o.name} · 충성 {o.loyalty}</button>
                ))}
              </div>
            )}
            {bld === 'workshop' && (ENGINE_INFO.ram && <p className="small">{ENGINE_INFO.ram.name}: {ENGINE_INFO.ram.desc}<br />{ENGINE_INFO.catapult.name}: {ENGINE_INFO.catapult.desc}</p>)}
          </div>
        )}
        <h3>이 성의 장수 <small>이번 달 명령 {ours.length - free.length}/{ours.length}</small></h3>
        <ul className="officers">
          {ours.map((o) => (
            <li key={o.id} className={state.acted.includes(o.id) ? 'done' : ''}>
              <Portrait state={state} officer={o} head={30} />
              <b className="oname" onClick={() => setInfo(o.id)}>{o.name}<span className={`grade gmini grade-${officerGrade(o)}`}>{officerGrade(o)}</span>{isRuler(state, o.id) && <span className="tag">군주</span>}</b>
              <span className="st">통{o.stats.leadership} 무{o.stats.war} 지{o.stats.intelligence} 정{o.stats.politics} 매{o.stats.charisma}</span>
              {state.acted.includes(o.id) && <span className="tag gray">완료</span>}
            </li>
          ))}
        </ul>
        {info && state.officers.find((x) => x.id === info) && <OfficerDialog state={state} officer={state.officers.find((x) => x.id === info)!} onClose={() => setInfo(null)} />}
      </aside>
    </main>
  );
}
