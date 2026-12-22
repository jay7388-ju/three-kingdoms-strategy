import { useState, type ReactNode } from 'react';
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

type BuildingId = 'office' | 'fields' | 'market' | 'barracks' | 'workshop' | 'wall' | 'inn';

interface Building { name: string; desc: string; cmds: CommandId[] }
const BUILDINGS: Record<BuildingId, Building> = {
  office: { name: '관청', desc: '외교·계략과 장수 이동, 포상을 맡아요', cmds: ['alliance', 'truce', 'sow', 'rumor', 'move'] },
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
  sow: (o) => o.stats.intelligence, rumor: (o) => o.stats.intelligence,
};

// 게임의 계절(1~3월 봄, 4~6월 여름, 7~9월 가을, 10~12월 겨울)과 맞춘다
const seasonKey = (m: number) => (({ 봄: 'spring', 여름: 'summer', 가을: 'autumn', 겨울: 'winter' }) as const)[seasonOf(m)];
const GROUND = { spring: ['#cfd9a4', '#b9c98a'], summer: ['#b5cc84', '#9bb86c'], autumn: ['#d9c88e', '#c8b072'], winter: ['#e6e3da', '#cfcbc0'] } as const;
const CROP = { spring: '#9fc46a', summer: '#5e9a3a', autumn: '#d9a92e', winter: '#b9ad94' } as const;
const INK = '#2b2520';

function rng(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

/** 기와지붕 (처마가 휘어 올라간 모양) */
function Roof({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) {
  const d = `M${x - w / 2 - 10} ${y + h} Q${x - w / 2} ${y + h - 4} ${x - w / 2 + 8} ${y} L${x + w / 2 - 8} ${y} Q${x + w / 2} ${y + h - 4} ${x + w / 2 + 10} ${y + h} Z`;
  return <><path d={d} fill={fill} stroke={INK} strokeWidth={1.6} /><path d={`M${x - w / 2 + 8} ${y + 2} L${x + w / 2 - 8} ${y + 2}`} stroke="#c9a24a" strokeWidth={2} /></>;
}

export function CastleScreen({ state, city, onResult, onExit }: { state: GameState; city: City; onResult: (r: CommandResult) => void; onExit: () => void }) {
  const [bld, setBld] = useState<BuildingId | null>(null);
  const [cmd, setCmd] = useState<CommandId | null>(null);
  const [officerId, setOfficerId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [info, setInfo] = useState<string | null>(null);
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
      return c === 'recruit' ? '이 도시에 찾아낸 재야 장수가 없어요' : c === 'move' ? '이웃한 아군 도시가 없어요' : '대상이 없어요';
    return null;
  };

  // ── 그림 ──
  const r = rng(city.id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 7));
  const W = 1000, H = 680;
  const wallBox = { x0: 220, y0: 80, x1: 970, y1: 630 };
  const gateX = (wallBox.x0 + wallBox.x1) / 2;
  const fieldsOn = Math.max(2, Math.round((city.agriculture / Math.max(1, caps.agriculture)) * 14));
  const stalls = Math.min(10, 2 + Math.floor(city.commerce / 110));
  const barracks = Math.min(6, 1 + Math.floor(city.troops / 9000));
  const drillers = Math.min(24, Math.floor(city.troops / 2500));
  const eng = enginesOf(city);
  const people = Math.min(28, Math.floor(city.population / 15000));
  const WALL = [
    { face: '#a58a62', top: '#bfa37a', line: '#6b5233' },
    { face: '#9a958a', top: '#b8b2a4', line: '#5c574e' },
    { face: '#7e7a74', top: '#9c978e', line: '#3e3a36' },
  ][lv - 1];

  const hot = (id: BuildingId, children: ReactNode, label: { x: number; y: number; sub: string }) => (
    <g className={`bld ${bld === id ? 'on' : ''}`} onClick={() => pickBuilding(id)} role="button" aria-label={BUILDINGS[id].name}>
      {children}
      <g className="plate" transform={`translate(${label.x} ${label.y})`}>
        <rect x={-62} y={-15} width={124} height={34} rx={4} />
        <text y={0} textAnchor="middle" className="pn">{BUILDINGS[id].name}</text>
        <text y={14} textAnchor="middle" className="ps">{label.sub}</text>
      </g>
    </g>
  );

  // 성벽 한 변 (성가퀴, 금)
  const wallSeg = (x: number, y: number, w: number, h: number) => {
    const out: ReactNode[] = [<rect key="b" x={x} y={y} width={w} height={h} fill={WALL.face} stroke={WALL.line} strokeWidth={2} />];
    const horiz = w > h;
    const n = Math.floor((horiz ? w : h) / 22);
    for (let i = 0; i < n; i++) {
      out.push(horiz
        ? <rect key={i} x={x + i * 22 + 4} y={y - 7} width={12} height={8} fill={lv === 1 ? '#7a5a34' : WALL.top} stroke={WALL.line} strokeWidth={1} />
        : <rect key={i} x={x - 7} y={y + i * 22 + 4} width={8} height={12} fill={lv === 1 ? '#7a5a34' : WALL.top} stroke={WALL.line} strokeWidth={1} />);
    }
    if (lv > 1) for (let i = 1; i < 3; i++) out.push(horiz
      ? <line key={'l' + i} x1={x} y1={y + (h * i) / 3} x2={x + w} y2={y + (h * i) / 3} stroke={WALL.line} strokeOpacity={0.35} />
      : <line key={'l' + i} x1={x + (w * i) / 3} y1={y} x2={x + (w * i) / 3} y2={y + h} stroke={WALL.line} strokeOpacity={0.35} />);
    return out;
  };
  const t = lv === 1 ? 14 : lv === 2 ? 18 : 24; // 성벽 두께
  const cracks: ReactNode[] = [];
  for (let i = 0; i < Math.round(dmg * 14); i++) {
    const side = i % 4;
    const cx = side < 2 ? wallBox.x0 + 40 + r() * (wallBox.x1 - wallBox.x0 - 80) : side === 2 ? wallBox.x0 + t / 2 : wallBox.x1 - t / 2;
    const cy = side === 0 ? wallBox.y0 + t / 2 : side === 1 ? wallBox.y1 - t / 2 : wallBox.y0 + 40 + r() * (wallBox.y1 - wallBox.y0 - 80);
    cracks.push(<path key={i} d={`M${cx} ${cy - 8} l4 6 l-5 5 l4 6`} stroke={INK} strokeWidth={2} fill="none" />);
  }

  const svg = (
    <svg viewBox={`0 0 ${W} ${H}`} className="castle-svg" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="cs-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={GROUND[season][0]} /><stop offset="1" stopColor={GROUND[season][1]} /></linearGradient>
        <pattern id="cs-tile" width="10" height="6" patternUnits="userSpaceOnUse"><path d="M0 6 Q5 0 10 6" fill="none" stroke="#00000033" strokeWidth="1" /></pattern>
      </defs>
      <rect width={W} height={H} fill="url(#cs-ground)" />
      {/* 성 밖: 강과 논밭 */}
      <path d={`M0 ${H} C40 520 10 380 60 260 C100 160 40 80 90 0 L0 0 Z`} fill="#8fb6c4" opacity={0.75} />
      {hot('fields', (
        <g>
          {Array.from({ length: 14 }, (_, i) => {
            const col = i % 2, row = Math.floor(i / 2);
            const x = 92 + col * 62, y = 92 + row * 76;
            const on = i < fieldsOn;
            return (
              <g key={i}>
                <rect x={x} y={y} width={56} height={68} rx={3} fill={on ? CROP[season] : '#a89a7c'} stroke="#6b5a3a" strokeWidth={1.2} opacity={on ? 1 : 0.55} />
                {on && season !== 'winter' && Array.from({ length: 4 }, (_, k) => <line key={k} x1={x + 6} y1={y + 12 + k * 14} x2={x + 50} y2={y + 12 + k * 14} stroke="#00000022" strokeWidth={2} />)}
                {on && season === 'winter' && <rect x={x + 2} y={y + 2} width={52} height={20} fill="#fbfaf6" opacity={0.8} />}
              </g>
            );
          })}
        </g>
      ), { x: 154, y: 650, sub: `농업 ${city.agriculture}/${caps.agriculture}` })}

      {/* 성 안 바닥과 길 */}
      <rect x={wallBox.x0} y={wallBox.y0} width={wallBox.x1 - wallBox.x0} height={wallBox.y1 - wallBox.y0} fill={season === 'winter' ? '#ece8de' : '#d8c9a2'} />
      <path d={`M${gateX - 26} ${wallBox.y1} L${gateX - 26} 250 L${gateX + 26} 250 L${gateX + 26} ${wallBox.y1} Z M${wallBox.x0 + 20} 430 L${wallBox.x1 - 20} 430 L${wallBox.x1 - 20} 460 L${wallBox.x0 + 20} 460 Z`} fill="#c4b088" />
      {/* 백성 */}
      {Array.from({ length: people }, (_, i) => {
        const x = gateX - 20 + r() * 40, y = 270 + r() * 350;
        const x2 = wallBox.x0 + 40 + r() * (wallBox.x1 - wallBox.x0 - 80), y2 = 436 + r() * 18;
        const p = i % 2 ? [x, y] : [x2, y2];
        return <g key={i}><circle cx={p[0]} cy={p[1] - 7} r={3} fill="#3a2a20" /><rect x={p[0] - 3} y={p[1] - 4} width={6} height={9} rx={2} fill={['#7a4a3a', '#4a5a7a', '#6a7a4a', '#8a6a3a'][i % 4]} /></g>;
      })}

      {/* 관청 */}
      {hot('office', (
        <g transform="translate(0 34)">
          <rect x={gateX - 120} y={175} width={240} height={26} fill="#bdb29c" stroke={INK} strokeWidth={1.5} />
          {[-90, -45, 0, 45, 90].map((dx) => <rect key={dx} x={gateX + dx - 5} y={120} width={10} height={56} fill="#a8322d" stroke={INK} />)}
          <rect x={gateX - 100} y={120} width={200} height={56} fill="#f1e6cf" opacity={0.35} />
          <Roof x={gateX} y={92} w={230} h={30} fill="#3a332d" />
          <Roof x={gateX} y={64} w={150} h={26} fill="#3a332d" />
          <line x1={gateX + 130} y1={70} x2={gateX + 130} y2={175} stroke={INK} strokeWidth={2} />
          <path d={`M${gateX + 131} 72 L${gateX + 168} 80 L${gateX + 131} 92 Z`} fill={color} stroke={INK} />
        </g>
      ), { x: gateX, y: 258, sub: `${ours.length}명 · 명령 대기 ${free.length}` })}

      {/* 병영 */}
      {hot('barracks', (
        <g>
          <rect x={250} y={262} width={230} height={140} fill="#cdbb92" stroke="#8a7a5a" strokeDasharray="4 3" />
          {Array.from({ length: barracks }, (_, i) => {
            const x = 270 + (i % 3) * 72, y = 262 + Math.floor(i / 3) * 62;
            return <g key={i}><rect x={x} y={y + 18} width={60} height={26} fill="#8a6a4a" stroke={INK} /><Roof x={x + 30} y={y} w={62} h={20} fill="#4a4038" /></g>;
          })}
          {Array.from({ length: drillers }, (_, i) => {
            const x = 268 + (i % 12) * 17, y = 392 - Math.floor(i / 12) * 16 - 14;
            return <g key={'s' + i}><circle cx={x} cy={y - 5} r={3} fill="#2a2420" /><rect x={x - 3} y={y - 2} width={6} height={8} fill={color} /><line x1={x + 5} y1={y - 12} x2={x + 5} y2={y + 6} stroke="#6a5a4a" /></g>;
          })}
        </g>
      ), { x: 365, y: 420, sub: `병력 ${city.troops.toLocaleString()} · 훈련 ${city.training}` })}

      {/* 시장 */}
      {hot('market', (
        <g>
          {Array.from({ length: stalls }, (_, i) => {
            const x = 700 + (i % 4) * 62, y = 262 + Math.floor(i / 4) * 58;
            const awn = ['#c0503a', '#3a7a6a', '#c9a24a', '#5a5a9a'][i % 4];
            return (
              <g key={i}>
                <rect x={x} y={y + 16} width={50} height={26} fill="#a8875a" stroke={INK} />
                <path d={`M${x - 4} ${y + 18} L${x + 4} ${y} L${x + 46} ${y} L${x + 54} ${y + 18} Z`} fill={awn} stroke={INK} />
                {[0, 1, 2].map((k) => <circle key={k} cx={x + 12 + k * 13} cy={y + 30} r={4} fill={['#d9a92e', '#9fc46a', '#c0503a'][(i + k) % 3]} />)}
              </g>
            );
          })}
        </g>
      ), { x: 820, y: 420, sub: `상업 ${city.commerce}/${caps.commerce} · 금 +${goldIncome(city)}` })}

      {/* 주막 */}
      {hot('inn', (
        <g transform="translate(0 -34)">
          <rect x={300} y={510} width={130} height={60} fill="#9a7a52" stroke={INK} strokeWidth={1.5} />
          <Roof x={365} y={482} w={150} h={30} fill="#5a4a3a" />
          <rect x={350} y={535} width={30} height={35} fill="#3a2a20" />
          <line x1={445} y1={480} x2={445} y2={570} stroke={INK} strokeWidth={2} />
          <rect x={446} y={485} width={22} height={40} fill="#f1e6cf" stroke={INK} />
          <circle cx={315} cy={530} r={7} fill="#e0612a" stroke={INK} />
          <circle cx={415} cy={530} r={7} fill="#e0612a" stroke={INK} />
        </g>
      ), { x: 365, y: 566, sub: `재야 ${state.officers.filter((o) => o.cityId === city.id && !o.forceId && !o.hidden && !o.captiveOf).length}명` })}

      {/* 공방 */}
      {hot('workshop', (
        <g transform="translate(0 -34)">
          <rect x={720} y={505} width={150} height={66} fill="#8a7058" stroke={INK} strokeWidth={1.5} />
          <Roof x={795} y={478} w={170} h={28} fill="#4a4038" />
          <rect x={845} y={450} width={14} height={34} fill="#6a5a4a" stroke={INK} />
          <circle cx={852} cy={438} r={9} fill="#bbb" opacity={0.6} /><circle cx={860} cy={422} r={12} fill="#ccc" opacity={0.45} />
          <rect x={740} y={540} width={30} height={14} fill="#3a3a40" /><rect x={748} y={530} width={14} height={10} fill="#3a3a40" />
          {Array.from({ length: Math.min(3, eng.ram) }, (_, i) => <g key={'r' + i} transform={`translate(${886} ${520 + i * 26})`}><rect width={44} height={14} fill="#7a5a3a" stroke={INK} /><circle cx={8} cy={17} r={5} fill="#3a2a20" /><circle cx={36} cy={17} r={5} fill="#3a2a20" /></g>)}
          {Array.from({ length: Math.min(3, eng.catapult) }, (_, i) => <g key={'c' + i} transform={`translate(${680} ${520 + i * 26})`}><rect width={30} height={10} fill="#7a5a3a" stroke={INK} /><line x1={6} y1={0} x2={30} y2={-18} stroke="#5a3a20" strokeWidth={3} /></g>)}
        </g>
      ), { x: 795, y: 566, sub: `충차 ${eng.ram} · 발석차 ${eng.catapult}` })}

      {/* 성벽과 성문 */}
      {hot('wall', (
        <g>
          {wallSeg(wallBox.x0, wallBox.y0, wallBox.x1 - wallBox.x0, t)}
          {wallSeg(wallBox.x0, wallBox.y0, t, wallBox.y1 - wallBox.y0)}
          {wallSeg(wallBox.x1 - t, wallBox.y0, t, wallBox.y1 - wallBox.y0)}
          {wallSeg(wallBox.x0, wallBox.y1 - t, gateX - 40 - wallBox.x0, t)}
          {wallSeg(gateX + 40, wallBox.y1 - t, wallBox.x1 - gateX - 40, t)}
          {lv >= 3 && [[wallBox.x0, wallBox.y0], [wallBox.x1, wallBox.y0], [wallBox.x0, wallBox.y1], [wallBox.x1, wallBox.y1]].map(([x, y], i) => (
            <g key={i}><rect x={x - 22} y={y - 22} width={44} height={44} fill={WALL.face} stroke={WALL.line} strokeWidth={2} /><Roof x={x} y={y - 40} w={48} h={20} fill="#3a332d" /></g>
          ))}
          {/* 성문 */}
          <rect x={gateX - 40} y={wallBox.y1 - t - 10} width={80} height={t + 12} fill={WALL.face} stroke={WALL.line} strokeWidth={2} />
          <path d={`M${gateX - 18} ${wallBox.y1 + 2} L${gateX - 18} ${wallBox.y1 - t + 2} Q${gateX} ${wallBox.y1 - t - 14} ${gateX + 18} ${wallBox.y1 - t + 2} L${gateX + 18} ${wallBox.y1 + 2} Z`} fill={lv === 3 ? '#4a4a50' : '#6a4020'} stroke={INK} />
          {lv >= 2 && <Roof x={gateX} y={wallBox.y1 - t - 40} w={96} h={26} fill="#3a332d" />}
          {cracks}
        </g>
      ), { x: gateX + 150, y: wallBox.y1 + 26, sub: `${WALL_LEVELS[lv - 1].name} · 방어 ${city.defense}${dmg > 0 ? ` · 파손 ${Math.round(dmg * 100)}%` : ''}` })}
    </svg>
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
