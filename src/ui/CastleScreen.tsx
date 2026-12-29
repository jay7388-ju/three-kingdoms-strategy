import { useBack } from '../app/native';
import { useEffect, useRef, useState } from 'react';
import { CastleAdvice } from './CastleAdvice';
import { useCastleImage } from './castleImage';
import { CastlePicture } from './CastlePicture';
import { getSettings, onSettings } from '../audio/sound';
import { BUILDINGS } from './buildings';
import { CastleScene, type BuildingId } from './CastleScene';
import type { City, Officer } from '../data/types';
import { COMMANDS, KEY_STAT, NEEDS_TARGET, canCommand, costOf, moveOfficers, recruitTargets, runCommand, sendCargo, type CommandId, type CommandResult } from '../game/commands';
import type { CityTask } from '../game/cityAdvice';
import { cityCaps, promotion } from '../game/cityLevel';
import { governorOf, governorPerk } from '../game/governor';
import { RULES } from '../game/rules';
import { ARMS, ENGINES, ENGINE_INFO, TIER_COST, TIER_NAMES, TIER_PERK, WALL_LEVELS, enginesOf, fortDamage, structureMax, tierPerks, tiersOf, wallLevel } from '../game/siege';
import { foodHarvest, foodUpkeep, forceOf, goldIncome, isRuler, playerForce, seasonOf, type GameState } from '../game/state';
import { marchTargets } from '../game/war';
import { travelText } from '../game/travel';
import { officerGrade } from '../game/officers';
import { play } from '../audio/sound';
import { PanelGrip } from './PanelGrip';
import { Portrait } from './Portrait';
import { BuildingCrop, LevelBadge, Meter, OfficerRow, PromotionBox, StatTile, UnitCard } from './castleParts';
import { Toast, type ToastMsg } from './Toast';
import { AttackOrderPanel } from './AttackOrderPanel';
import { ExpeditionPanel } from './ExpeditionPanel';
import { MovePanel } from './MovePanel';
import { BuyFoodPanel } from './BuyFoodPanel';
import { TransportPanel, type TransportPlan } from './TransportPanel';
import { cargoText, incoming } from '../game/transport';
import { OfficerDialog } from './OfficerDialog';
import { commandTargets, TARGET_PROMPT } from './commandTargets';
import './castle.css';

/**
 * 성 안 화면 (10단계 2차, jay 요청 "내정은 성에 들어가서"):
 * 성 안 그림의 건물을 누르면 그 건물의 명령이 나오고, 맡길 장수를 고르면 명령을 내린다.
 * 개발 수치·성 단계·병력·계절에 따라 그림이 달라진다.
 */


/** 단추 대신 그림 카드로 고르는 명령 */
const CARD_CMDS: CommandId[] = ['forge', 'upgrade', 'promote'];
/** 장수 목록 대신 따로 만든 창에서 정하는 명령 */
const PANEL_CMDS: CommandId[] = ['move', 'transport', 'buyfood'];

// 게임의 계절(1~3월 봄, 4~6월 여름, 7~9월 가을, 10~12월 겨울)과 맞춘다
const seasonKey = (m: number) => (({ 봄: 'spring', 여름: 'summer', 가을: 'autumn', 겨울: 'winter' }) as const)[seasonOf(m)];

export function CastleScreen({ state, city, building, onResult, onBattle, onExit, wide, onWide }: { state: GameState; city: City; building?: BuildingId; onResult: (r: CommandResult) => void; onBattle: (s: GameState) => void; onExit: () => void; wide: boolean; onWide: (w: boolean) => void }) {
  const [bld, setBld] = useState<BuildingId | null>(building ?? null);
  const [cmd, setCmd] = useState<CommandId | null>(null);
  const [target, setTarget] = useState<string | null>(null); // 그림 카드로 먼저 고른 병기·병종, 조언이 정해 준 병량 살 금
  const [officerId, setOfficerId] = useState<string | null>(null);
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const [advised, setAdvised] = useState<string | null>(null); // 책사의 조언을 따라왔으면 추천받은 장수
  const [plan, setPlan] = useState<TransportPlan | null>(null); // 조언이 미리 채워 준 수송
  const [march, setMarch] = useState(false); // 출진 준비 창을 열었는지
  const marchRef = useRef<HTMLDivElement>(null);
  const pickRef = useRef<HTMLDivElement>(null); // 장수나 대상을 고르는 칸
  const panelRef = useRef<HTMLElement>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [picked, setPicked] = useState(getSettings().castle);
  useEffect(() => onSettings((x) => setPicked(x.castle)), []);
  const season = seasonKey(state.month);
  // 그림을 못 읽으면 코드로 그린 성으로 대신한다
  const { failed } = useCastleImage(season, picked !== 'code');
  const mode = failed ? 'code' : picked;
  const me = playerForce(state);
  const force = forceOf(state, city.forceId);
  const color = force?.color ?? '#8a8178';
  const ours = state.officers.filter((o) => o.cityId === city.id && o.forceId === me.id && !o.captiveOf);
  const free = ours.filter((o) => !state.acted.includes(o.id));
  const governor = governorOf(state, city);
  const caps = cityCaps(city);
  const lv = wallLevel(city);
  const dmg = fortDamage(city);
  const selected = ours.find((o) => o.id === officerId) ?? null;

  const choose = (c: CommandId | null, t: string | null = null) => { setCmd(c); setTarget(t); setOfficerId(null); setAdvised(null); setPlan(null); };
  const closeMarch = () => { setMarch(false); onWide(false); };
  useBack(true, () => { if (march) closeMarch(); else if (cmd) choose(null); else if (bld) setBld(null); else onExit(); });
  // 조언을 누르면 그 건물의 명령을 열고 고를 칸까지 내려 준다
  const follow = (a: CityTask) => {
    setBld((Object.keys(BUILDINGS) as BuildingId[]).find((id) => a.cmd !== 'reward' && BUILDINGS[id].cmds.includes(a.cmd)) ?? 'office');
    setMsg(null);
    play('click');
    if (a.cmd === 'reward') { choose(null); setAdvised(a.officerId); return; }
    // 병기·병종은 대상을 먼저, 등용·휴전은 장수를 먼저 골라 둔다 (성공 확률을 보고 대상을 누르게)
    const byCard = CARD_CMDS.includes(a.cmd) || a.cmd === 'buyfood';
    choose(a.cmd, byCard ? a.target ?? null : null);
    if (!byCard && NEEDS_TARGET.includes(a.cmd)) setOfficerId(a.officerId);
    if (a.cargo && a.target) setPlan({ officerId: a.officerId, to: a.target, cargo: a.cargo });
    setAdvised(a.officerId);
  };
  useEffect(() => { if (advised) pickRef.current?.scrollIntoView({ block: plan ? 'start' : 'center' }); }, [advised, plan]);
  // 관청은 창이 길어서 장수 고르는 칸이 아래에 숨는다. 명령을 누르면 그 칸을 보여 준다
  useEffect(() => { if (cmd && bld === 'office' && !advised) pickRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [cmd, bld, advised]);
  useEffect(() => { if (march) marchRef.current?.scrollIntoView({ block: 'start' }); }, [march]);
  const openMarch = () => { choose(null); setMsg(null); setMarch(true); onWide(true); play('click'); };
  const pickBuilding = (b: BuildingId) => { setMarch(false); setBld(b); choose(null); setMsg(null); play('click'); };
  const finish = (r: CommandResult) => {
    onResult(r);
    setMsg({ text: r.message, ok: r.ok });
    // 조언을 따라 마쳤으면 다음 조언이 보이게 처음으로 돌아간다
    if (advised && r.ok) { setBld(null); panelRef.current?.scrollTo({ top: 0 }); }
    choose(null);
  };
  const run = (o: Officer, c: CommandId, target?: string) => finish(runCommand(state, o.id, c, target));
  const chooseOfficer = (o: Officer) => {
    if (!cmd) return;
    if (target) { run(o, cmd, target); return; }
    if (NEEDS_TARGET.includes(cmd)) { setOfficerId(o.id); return; }
    run(o, cmd);
  };
  /** 이 명령을 맡길 수 있는 장수. 태수 임명은 이미 명령한 장수도 된다 */
  const poolFor = (c: CommandId) => (c === 'appoint' ? ours.filter((o) => !o.travel) : free);
  const whyCmd = (c: CommandId, t?: string): string | null => {
    const pool = poolFor(c);
    if (!pool.length) return '이번 달에 명령할 수 있는 장수가 없어요';
    const reasons = pool.map((o) => canCommand(state, o.id, c, t));
    if (reasons.every((x) => x)) return reasons[0];
    if (NEEDS_TARGET.includes(c) && commandTargets(state, city, free[0], c).length === 0)
      return c === 'recruit' ? '이 도시와 이웃 도시에 찾아낸 재야 장수가 없어요' : c === 'move' || c === 'transport' ? '우리 땅으로 이어진 다른 도시가 없어요' : c === 'marriage' ? '동맹이나 휴전 중인 세력이 있어야 해요' : '대상이 없어요';
    return null;
  };

  const coming = incoming(state, city);
  const recruits = recruitTargets(state, city);
  const far = recruits.filter((o) => o.cityId !== city.id).length;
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
        inn: { name: '주막', sub: `재야 ${recruits.length - far}명${far ? ` · 이웃 ${far}명` : ''}` },
      }}
    />
  );

  // ── 오른쪽 창 ──
  const whyMarch = !marchTargets(state, city).length ? '이웃 도시가 모두 우리 땅이라 칠 곳이 없어요' : !free.length ? '이번 달에 출진할 수 있는 장수가 없어요' : null;
  const marchButton = (
    <>
      <button className="expedition-btn" disabled={!!whyMarch} onClick={openMarch}>⚔ 출진</button>
      {whyMarch && <p className="march-why">{whyMarch}</p>}
    </>
  );
  const b = bld ? BUILDINGS[bld] : null;
  const keyStat = cmd ? KEY_STAT[cmd] : undefined;
  const able = cmd ? poolFor(cmd).filter((o) => canCommand(state, o.id, cmd, target ?? undefined) === null).sort((x, y) => (keyStat ? keyStat(y) - keyStat(x) : 0)) : [];
  const targets = cmd && selected ? commandTargets(state, city, selected, cmd) : [];

  return (
    <main className={`body castle ${wide ? 'wide' : ''}`}>
      <div className="map-wrap castle-wrap">
        {svg}
        <button className="castle-exit" onClick={onExit}>← 지도로</button>
        <Toast msg={msg} onClose={() => setMsg(null)} />
      </div>
      <aside className="panel" ref={panelRef}>
        <PanelGrip wide={wide} onWide={onWide} />
        <header className="castle-title">
          <span className="castle-flag" style={{ background: color }} aria-hidden>{force?.name.slice(0, 1)}</span>
          <h2>{city.name}</h2>
          <LevelBadge city={city} />
          <small>{force?.name} · {WALL_LEVELS[lv - 1].name} · 성문 {structureMax(city, 'gate')} · 성벽 {structureMax(city, 'wall')}</small>
          {(bld || march) && <button className="mini-btn castle-back" onClick={() => { setMarch(false); setBld(null); choose(null); }}>건물 목록</button>}
        </header>
        {!b && !march && <div className="march-top">{marchButton}</div>}
        {!b && !march && <CastleAdvice state={state} city={city} onFollow={follow} />}
        <div className="res-grid">
          <StatTile icon="gold" label="금" value={city.gold} sub={<>매달 <span className="plus">+{goldIncome(city).toLocaleString()}</span></>} />
          <StatTile icon="food" label="병량" value={city.food} sub={<>매달 <span className="minus">−{foodUpkeep(city).toLocaleString()}</span> · 7월 <span className="plus">+{foodHarvest(city).toLocaleString()}</span></>} />
          <StatTile icon="troops" label="병력" value={city.troops} sub={`훈련 ${city.training}`} />
          <StatTile icon="people" label="인구" value={city.population} sub={`농업 ${city.agriculture} · 상업 ${city.commerce}`} />
        </div>
        {coming.length > 0 && <p className="gov-line"><b>오는 짐</b>{coming.map((x, i) => <span key={i}>{cargoText(x)} <small>{travelText(x.months)}</small></span>)}</p>}
        {march && <div ref={marchRef}><ExpeditionPanel state={state} city={city} onStart={onBattle} onCancel={closeMarch} /></div>}
        {!b && !march && (
          <>
            <h3>어디로 갈까요? <small>그림의 건물을 눌러도 돼요</small></h3>
            <div className="bld-list">
              {(Object.keys(BUILDINGS) as BuildingId[]).map((id) => (
                <button key={id} className={mode === 'code' ? 'no-pic' : ''} title={BUILDINGS[id].desc} onClick={() => pickBuilding(id)}>
                  {mode !== 'code' && <BuildingCrop id={id} ratio={1.35} span={270} season={season} />}
                  {BUILDINGS[id].name}
                </button>
              ))}
            </div>
          </>
        )}
        {b && !march && (
          <div className="bld-box">
            {mode === 'code'
              ? <div className="bld-banner plain"><div className="bld-name"><h3>{b.name}</h3><p>{b.desc}</p></div></div>
              : <div className="bld-banner"><BuildingCrop id={bld!} ratio={3.3} span={470} season={season}><div className="bld-name"><h3>{b.name}</h3><p>{b.desc}</p></div></BuildingCrop></div>}
            {bld === 'office' && (
              <PromotionBox city={city}>
                <button className={`promo-btn ${cmd === 'promote' ? 'on' : ''}`} disabled={!!whyCmd('promote')} onClick={() => choose(cmd === 'promote' ? null : 'promote')}>
                  승격 <small>금 {(promotion(city)?.info.cost ?? 0).toLocaleString()}</small>
                </button>
                {whyCmd('promote') && <p className="promo-why">{whyCmd('promote')}</p>}
              </PromotionBox>
            )}
            {bld === 'office' && (
              <p className="gov-line"><b>태수</b>{governor ? <>{governor.name} <small>달마다 {governorPerk(governor)}</small></> : <small>아직 없어요. 임명하면 도시가 달마다 저절로 자라요.</small>}</p>
            )}
            {bld === 'fields' && <Meter label="농업" value={city.agriculture} cap={caps.agriculture} note={`7월에 병량 +${foodHarvest(city).toLocaleString()}`} />}
            {bld === 'market' && <Meter label="상업" value={city.commerce} cap={caps.commerce} note={`매달 금 +${goldIncome(city).toLocaleString()}`} />}
            {bld === 'barracks' && <Meter label="훈련" value={city.training} cap={100} note={`병력 ${city.troops.toLocaleString()}`} />}
            {bld === 'wall' && <Meter label="방어" value={city.defense} cap={caps.defense} note={dmg > 0 ? `파손 ${Math.round(dmg * 100)}%` : '부서진 곳 없음'} />}
            {bld === 'workshop' && (
              <div className="unit-choices">
                {ENGINES.map((e) => (
                  <UnitCard key={e} type={e} tier={1} color={color} name={ENGINE_INFO[e].name} count={`보유 ${eng[e]}대`} desc={ENGINE_INFO[e].desc}
                    action={`만들기 · 금 ${ENGINE_INFO[e].cost.toLocaleString()}`} off={whyCmd('forge', e)} on={cmd === 'forge' && target === e}
                    onClick={() => (target === e ? choose(null) : choose('forge', e))} />
                ))}
              </div>
            )}
            <div className="commands grid">
              {b.cmds.filter((c) => !CARD_CMDS.includes(c)).map((c) => {
                const info = COMMANDS.find((x) => x.id === c)!;
                const why = whyCmd(c);
                const cost = costOf(city, c);
                return (
                  <button key={c} disabled={!!why} className={cmd === c ? 'on' : ''} title={why ?? info.desc}
                    onClick={() => choose(cmd === c ? null : c)}>
                    {info.label}
                    <small>{c === 'buyfood' ? `금 1에 병량 ${RULES.foodPerGold}` : cost ? `금 ${cost.toLocaleString()}` : info.stat === '-' ? '무료' : info.stat}</small>
                  </button>
                );
              })}
            </div>
            {bld === 'barracks' && marchButton}
            {bld === 'barracks' && <AttackOrderPanel state={state} city={city} onResult={(r) => { onResult(r); setMsg({ text: r.message, ok: r.ok }); }} />}
            {bld === 'barracks' && (
              <div className="unit-choices">
                {ARMS.map((a) => {
                  const t = tiersOf(city)[a];
                  return (
                    <UnitCard key={a} type={a} tier={t} color={color} name={TIER_NAMES[a][t - 1]} count={`${t}단계`}
                      desc={t < 3 ? `다음은 ${TIER_NAMES[a][t]}: ${TIER_PERK[a][t]}` : tierPerks(a, 3).join('. ')}
                      action={`강화 · 금 ${(TIER_COST[t] ?? 0).toLocaleString()}`} off={t >= 3 ? '최고 단계' : whyCmd('upgrade', a)} on={cmd === 'upgrade' && target === a}
                      onClick={() => (target === a ? choose(null) : choose('upgrade', a))} />
                  );
                })}
              </div>
            )}
            {cmd === 'move' && <div ref={pickRef}><MovePanel state={state} city={city} free={free} onMove={(ids, to) => finish(moveOfficers(state, ids, to))} /></div>}
            {cmd === 'transport' && <div ref={pickRef}><TransportPanel key={plan ? `${plan.to}-${plan.officerId}` : 'new'} state={state} city={city} free={free} plan={plan ?? undefined} onSend={(p) => finish(sendCargo(state, p.officerId, p.to, p.cargo))} /></div>}
            {cmd === 'buyfood' && <div ref={pickRef}><BuyFoodPanel key={`${target}-${advised}`} state={state} city={city} free={free} gold={target ? Number(target) : undefined} officerId={advised ?? undefined} onBuy={(id, gold) => finish(runCommand(state, id, 'buyfood', String(gold)))} /></div>}
            {cmd && !PANEL_CMDS.includes(cmd) && !selected && (
              <div className="targets" ref={pickRef}>
                <p>{cmd === 'appoint' ? '누구를 태수로 세울까요?' : '누구에게 맡길까요?'} <small>{COMMANDS.find((x) => x.id === cmd)!.stat} 높은 순</small></p>
                {able.length === 0 && <p className="small">이 명령을 할 수 있는 장수가 없어요</p>}
                {able.map((o) => (
                  <button key={o.id} className={`pick-officer ${o.id === advised ? 'advised' : ''}`} onClick={() => chooseOfficer(o)}>
                    <Portrait state={state} officer={o} head={26} />
                    <b>{o.name}</b><span className={`grade gmini grade-${officerGrade(o)}`}>{officerGrade(o)}</span>
                    {o.id === advised && <em>추천</em>}
                    <small>{cmd === 'appoint' ? governorPerk(o) : `${COMMANDS.find((x) => x.id === cmd)!.stat} ${keyStat ? Math.round(keyStat(o)) : ''}`}</small>
                  </button>
                ))}
              </div>
            )}
            {cmd && !PANEL_CMDS.includes(cmd) && selected && (
              <div className="targets" ref={pickRef}>
                <p>{selected.name}: {TARGET_PROMPT[cmd]}</p>
                {targets.map((tg) => <button key={tg.id} disabled={!!tg.off} onClick={() => run(selected, cmd, tg.id)}>{tg.label}</button>)}
                <button className="ghost-dark" onClick={() => setOfficerId(null)}>다른 장수</button>
              </div>
            )}
            {bld === 'office' && (
              <div className="targets rewards" ref={cmd ? undefined : pickRef}>
                <p>포상 <small>금 {RULES.rewardCost}으로 충성을 올려요</small></p>
                {ours.filter((o) => !isRuler(state, o.id) && o.loyalty < 100).sort((x, y) => x.loyalty - y.loyalty).map((o) => (
                  <button key={o.id} className={!cmd && o.id === advised ? 'advised' : ''} disabled={city.gold < RULES.rewardCost} onClick={() => finish(runCommand(state, o.id, 'reward', o.id))}><b>{o.name}</b><small>충성 {o.loyalty}</small></button>
                ))}
              </div>
            )}
          </div>
        )}
        <h3>이 성의 장수 <small>이번 달 명령 {ours.length - free.length}/{ours.length}</small></h3>
        <ul className="officer-list">
          {ours.map((o) => <OfficerRow key={o.id} state={state} officer={o} onClick={() => setInfo(o.id)} />)}
        </ul>
        {info && state.officers.find((x) => x.id === info) && <OfficerDialog state={state} officer={state.officers.find((x) => x.id === info)!} onClose={() => setInfo(null)} />}
      </aside>
    </main>
  );
}
