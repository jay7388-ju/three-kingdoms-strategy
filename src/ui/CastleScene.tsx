import type { ReactNode } from 'react';
import { Box, Flag, Flat, Hall, INK, P, Person, Roof, Shadow, Tree, WallRun, pts, rng, shade, type Season } from './castleArt';

export type BuildingId = 'office' | 'fields' | 'market' | 'barracks' | 'workshop' | 'wall' | 'inn';

export interface SceneData {
  cityId: string;
  color: string;
  season: Season;
  lv: number;
  dmg: number;
  /** 0~1 */
  agri: number;
  commerce: number;
  troops: number;
  population: number;
  ram: number;
  catapult: number;
}

const GROUND: Record<Season, [string, string]> = { spring: ['#c9d59c', '#b3c587'], summer: ['#a9c47a', '#93b066'], autumn: ['#d3c288', '#c2ab6c'], winter: ['#e9e6de', '#d6d2c8'] };
const CROP: Record<Season, string> = { spring: '#8fbfa8', summer: '#5e9a3a', autumn: '#d9a92e', winter: '#ddd8cc' };
const CLOTH = ['#7a4a3a', '#4a5a7a', '#6a7a4a', '#8a6a3a', '#d8d0c0', '#5a6a6a'];

// 성벽 안: 6~32 칸. 성문은 동쪽(+x) 벽 가운데.
const W0 = 6, W1 = 32;
const GATE_Y0 = 17.4, GATE_Y1 = 20.6;

/**
 * 성 안 장면. 건물 묶음은 누를 수 있고(onPick), 이름표는 맨 위에 따로 그린다.
 */
export function CastleScene({ s, bld, onPick, plates }: { s: SceneData; bld: BuildingId | null; onPick: (b: BuildingId) => void; plates: Record<BuildingId, { name: string; sub: string }> }) {
  const r = rng(s.cityId.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 100000 + 11);
  const snow = s.season === 'winter';
  const wh = s.lv === 1 ? 16 : s.lv === 2 ? 22 : 28;
  const roofGray = '#4b5258';
  const items: { d: number; n: ReactNode }[] = [];
  const add = (d: number, n: ReactNode) => items.push({ d, n });

  const hot = (id: BuildingId, children: ReactNode) => (
    <g key={id} className={`bld ${bld === id ? 'on' : ''}`} onClick={() => onPick(id)} role="button" aria-label={plates[id].name}>
      <g>{children}</g>
    </g>
  );

  // ── 바깥 땅: 먼 산, 강, 논밭, 길 ──
  const ground = (
    <g>
      <defs>
        <linearGradient id="cs-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={GROUND[s.season][0]} /><stop offset="1" stopColor={GROUND[s.season][1]} /></linearGradient>
        <linearGradient id="cs-mtn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={snow ? '#d8d6d0' : '#7d8a7a'} /><stop offset="1" stopColor={GROUND[s.season][0]} stopOpacity={0} /></linearGradient>
        <linearGradient id="cs-water" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7fa9b8" /><stop offset="1" stopColor="#5f8ea0" /></linearGradient>
        <pattern id="cs-stone" width="12" height="6" patternUnits="userSpaceOnUse"><rect width="12" height="6" fill={snow ? '#e4e1da' : '#bdb5a4'} /><path d="M0 0 L12 0 M0 3 L12 3 M3 0 L3 3 M9 3 L9 6" stroke="#8f8676" strokeWidth="0.6" /></pattern>
        <pattern id="cs-dirt" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill={snow ? '#ebe8e0' : '#d6c59c'} /><circle cx="2" cy="3" r="0.7" fill="#a8956a" /><circle cx="7" cy="7" r="0.6" fill="#a8956a" /></pattern>
      </defs>
      <rect width={1000} height={680} fill="url(#cs-ground)" />
      {/* 먼 산 (수묵) */}
      <path d="M0 150 L0 40 Q60 0 120 50 Q170 10 230 60 Q290 20 340 80 L340 150 Z" fill="url(#cs-mtn)" opacity={0.7} />
      <path d="M660 150 L660 70 Q720 10 790 55 Q850 0 910 45 Q960 15 1000 40 L1000 150 Z" fill="url(#cs-mtn)" opacity={0.7} />
      {/* 강 (서남쪽) */}
      <polygon points={pts([-20, 45.5, 0], [60, 45.5, 0], [60, 50.5, 0], [-20, 50.5, 0])} fill="url(#cs-water)" />
      <polyline points={pts([-20, 45.5, 0], [60, 45.5, 0])} stroke="#e8e0c8" strokeWidth={3} fill="none" />
      {Array.from({ length: 14 }, (_, i) => { const [a, b] = P(4 + i * 3.4, 47.2 + (i % 3) * 0.9); return <path key={i} d={`M${a} ${b} q6 -3 12 0`} stroke="#d8ecf2" strokeWidth={1} fill="none" opacity={0.7} />; })}
      {/* 성문에서 나가는 길 */}
      <polygon points={pts([W1, 18, 0], [60, 18, 0], [60, 20, 0], [W1, 20, 0])} fill="url(#cs-dirt)" stroke="#a8956a" strokeWidth={0.6} />
      {/* 해자 */}
      {s.lv >= 2 && <g>
        <polygon points={pts([W0 - 2.2, W1 + 1, 0], [W1 + 1, W1 + 1, 0], [W1 + 1, W1 + 2.2, 0], [W0 - 2.2, W1 + 2.2, 0])} fill="url(#cs-water)" opacity={0.9} />
        <polygon points={pts([W1 + 1, W0 - 2.2, 0], [W1 + 2.2, W0 - 2.2, 0], [W1 + 2.2, GATE_Y0 + 0.4, 0], [W1 + 1, GATE_Y0 + 0.4, 0])} fill="url(#cs-water)" opacity={0.9} />
        <polygon points={pts([W1 + 1, GATE_Y1 - 0.4, 0], [W1 + 2.2, GATE_Y1 - 0.4, 0], [W1 + 2.2, W1 + 2.2, 0], [W1 + 1, W1 + 2.2, 0])} fill="url(#cs-water)" opacity={0.9} />
        <polygon points={pts([W1 + 0.8, 18, 0.5], [W1 + 2.4, 18, 0.5], [W1 + 2.4, 20, 0.5], [W1 + 0.8, 20, 0.5])} fill="#8a6a44" stroke={INK} strokeWidth={0.8} />
      </g>}
      {/* 성 안 바닥 */}
      <polygon points={pts([W0, W0, 0], [W1, W0, 0], [W1, W1, 0], [W0, W1, 0])} fill="url(#cs-dirt)" />
      {/* 큰길 (성문 → 관청 앞) 과 남북 길 */}
      <polygon points={pts([W0 + 1, 18, 0], [W1, 18, 0], [W1, 20, 0], [W0 + 1, 20, 0])} fill="url(#cs-stone)" stroke="#8f8676" strokeWidth={0.8} />
      <polygon points={pts([18, W0 + 1, 0], [20, W0 + 1, 0], [20, W1 - 1, 0], [18, W1 - 1, 0])} fill="url(#cs-stone)" stroke="#8f8676" strokeWidth={0.8} />
    </g>
  );

  // ── 논밭 (성 밖 서남쪽): 농업만큼 심긴 칸이 늘어난다 ──
  const cols = 11, rows = 4;
  const planted = Math.round(s.agri * cols * rows);
  const paddies: ReactNode[] = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const i = row * cols + col;
    const x = 5 + col * 2.4, y = 34 + row * 2.6;
    const on = i < planted;
    const fill = on ? CROP[s.season] : snow ? '#e6e1d6' : '#b9a27a';
    paddies.push(
      <g key={i}>
        <Flat x={x} y={y} w={2.2} d={2.4} fill={fill} stroke={snow ? '#cfc8b8' : '#8a7448'} sw={1.6} />
        {on && !snow && Array.from({ length: 5 }, (_, k) => { const a = P(x + 0.2, y + 0.3 + k * 0.45), b = P(x + 2, y + 0.3 + k * 0.45); return <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={shade(fill, -0.3)} strokeWidth={1.2} strokeDasharray="2 2" />; })}
        {on && s.season === 'spring' && <polyline points={pts([x + 0.3, y + 0.4, 0], [x + 1.2, y + 0.4, 0])} stroke="#e8f4f0" strokeWidth={1.5} />}
      </g>,
    );
  }
  const farmers = Math.min(6, Math.round(s.agri * 7));
  const fieldsNode = hot('fields', (
    <g>
      <Flat x={4.6} y={33.6} w={cols * 2.4 + 0.3} d={rows * 2.6 + 0.2} fill={snow ? '#d8d2c4' : '#a7905e'} />
      {paddies}
      {!snow && Array.from({ length: farmers }, (_, i) => <Person key={i} x={6.2 + i * 4.1} y={35.2 + (i % 3) * 2.6} c="#c8b896" hat />)}
    </g>
  ));

  // ── 뒤쪽 성벽 (북·서) ──
  const backWalls = (
    <g>
      <WallRun x={W0} y={W0} w={W1 - W0} d={1} h={wh} lv={s.lv} snow={snow} />
      <WallRun x={W0} y={W0 + 1} w={1} d={W1 - W0 - 1} h={wh} lv={s.lv} snow={snow} />
    </g>
  );

  // ── 관청 (서북) ──
  const ow = 8.6;
  add(34, hot('office', (
    <g>
      <polygon points={pts([ow, ow, 0], [17, ow, 0], [17, 17, 0], [ow, 17, 0])} fill="url(#cs-stone)" />
      <Box x={ow} y={ow} w={17 - ow} d={0.3} h={9} c="#d8cfbe" sw={0.8} />
      <Box x={ow} y={ow + 0.3} w={0.3} d={17 - ow - 0.3} h={9} c="#d8cfbe" sw={0.8} />
      <Tree x={10} y={10} s={0.9} season={s.season} kind={1} />
      <Hall x={10.2} y={9.6} w={5.8} d={3.6} h={20} rh={30} base={9} tiers={2} roof={roofGray} snow={snow} />
      <Flag x={16.3} y={9.2} h={70} c={s.color} />
      <Hall x={9.3} y={14.2} w={2.4} d={1.8} h={12} rh={12} base={3} roof={roofGray} snow={snow} />
      <Hall x={13.9} y={14.2} w={2.4} d={1.8} h={12} rh={12} base={3} roof={roofGray} snow={snow} />
      <Box x={16.7} y={ow + 0.3} w={0.3} d={17 - ow - 0.3} h={9} c="#d8cfbe" sw={0.8} />
      <Box x={ow} y={16.7} w={4} d={0.3} h={9} c="#d8cfbe" sw={0.8} />
      <Box x={14} y={16.7} w={3} d={0.3} h={9} c="#d8cfbe" sw={0.8} />
      {/* 솟을대문 */}
      <Hall x={12.5} y={16.5} w={1.6} d={0.7} h={13} rh={9} base={2} roof={roofGray} snow={snow} door={false} shadow={false} />
    </g>
  )));

  // ── 시장 (동북): 상업만큼 가게가 늘어난다 ──
  const stalls = Math.min(12, 2 + Math.floor(s.commerce / 85));
  const awnC = ['#b8452f', '#2f7a6a', '#c9a24a', '#5a5a9a', '#9a4a6a'];
  const mk: { d: number; n: ReactNode }[] = [];
  const slots: [number, number][] = [];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) slots.push([21 + col * 2.5, 11.4 + row * 2.1]);
  slots.slice(0, stalls).forEach(([x, y], i) => mk.push({ d: x + y, n: (
    <g key={i}>
      <Shadow x={x} y={y} w={1.4} d={0.9} len={0.5} />
      <Box x={x} y={y} w={1.4} d={0.9} h={7} c="#a8875a" sw={0.7} />
      <Roof x={x - 0.05} y={y - 0.1} w={1.5} d={1.1} zb={14} rh={6} ov={0.15} c={awnC[i % awnC.length]} tiles={false} curl={false} />
      <line x1={P(x, y + 1)[0]} y1={P(x, y + 1)[1]} x2={P(x, y + 1, 14)[0]} y2={P(x, y + 1, 14)[1]} stroke="#5a3e2a" strokeWidth={1.2} />
      <line x1={P(x + 1.5, y + 1)[0]} y1={P(x + 1.5, y + 1)[1]} x2={P(x + 1.5, y + 1, 14)[0]} y2={P(x + 1.5, y + 1, 14)[1]} stroke="#5a3e2a" strokeWidth={1.2} />
      {[0, 1, 2].map((k) => { const [a, b] = P(x + 0.3 + k * 0.45, y + 0.95, 7); return <circle key={k} cx={a} cy={b} r={2.2} fill={['#d9a92e', '#9fc46a', '#c0503a', '#e8e0c8'][(i + k) % 4]} stroke={INK} strokeWidth={0.4} />; })}
    </g>
  ) }));
  // 큰 상점 (상업이 높으면 2층)
  mk.push({ d: 27 + 10.2, n: <Hall key="shop" x={21} y={7.6} w={4.2} d={2.4} h={15} rh={18} base={3} roof={roofGray} wall="#e8dcc0" tiers={s.commerce >= 500 ? 2 : 1} snow={snow} /> });
  if (s.commerce >= 300) mk.push({ d: 30 + 10, n: <Hall key="shop2" x={26.4} y={7.6} w={3.6} d={2.4} h={13} rh={15} base={3} roof="#5a4a3a" wall="#e8dcc0" snow={snow} /> });
  const shoppers = Math.min(14, 2 + Math.floor(s.commerce / 70));
  for (let i = 0; i < shoppers; i++) { const x = 21 + r() * 9.5, y = 10.6 + Math.floor(r() * 3) * 2.1 + r() * 0.3; mk.push({ d: x + y + 0.5, n: <Person key={'p' + i} x={x} y={y + 1.25} c={CLOTH[i % CLOTH.length]} /> }); }
  mk.sort((a, b) => a.d - b.d);
  add(47, hot('market', <g>{mk.map((m) => m.n)}</g>));

  // ── 병영 (서남): 병력만큼 막사·병사가 늘어난다 ──
  const halls = Math.min(5, 1 + Math.floor(s.troops / 12000));
  const soldiers = Math.min(48, Math.floor(s.troops / 1500));
  const bk: ReactNode[] = [];
  bk.push(<polygon key="yard" points={pts([7.6, 21, 0], [17, 21, 0], [17, 31, 0], [7.6, 31, 0])} fill={snow ? '#efece5' : '#cdb98a'} stroke="#9a8558" strokeWidth={1} />);
  // 울타리
  bk.push(<polyline key="fence" points={pts([7.6, 21, 4], [17, 21, 4])} stroke="#6a4a2a" strokeWidth={1.5} fill="none" />);
  for (let i = 0; i < Math.min(3, halls); i++) bk.push(<Hall key={'h' + i} x={8.2 + i * 2.95} y={21.4} w={2.6} d={1.8} h={11} rh={11} base={2} roof="#55524c" wall="#c8b48e" pillar="#6a4a2a" snow={snow} />);
  for (let i = 3; i < halls; i++) bk.push(<Hall key={'h' + i} x={8.1} y={24.4 + (i - 3) * 2.9} w={1.8} d={2.5} h={11} rh={11} base={2} roof="#55524c" wall="#c8b48e" pillar="#6a4a2a" snow={snow} />);
  // 장대 (지휘대)
  bk.push(<Box key="stage" x={15.2} y={23.6} w={1.4} d={1.4} h={8} c="#8a6a44" sw={0.8} />);
  bk.push(<Flag key="sf" x={16.4} y={23.7} z={8} h={34} c={s.color} />);
  // 무기 걸이
  for (let i = 0; i < 2; i++) { const [a, b] = P(10.5 + i * 2.2, 30.6); bk.push(<g key={'rack' + i} stroke="#5a3e2a" strokeWidth={1.2}><line x1={a - 8} y1={b} x2={a - 8} y2={b - 12} /><line x1={a + 8} y1={b - 0} x2={a + 8} y2={b - 12} /><line x1={a - 9} y1={b - 11} x2={a + 9} y2={b - 11} />{[-5, -1, 3, 7].map((k) => <line key={k} x1={a + k} y1={b - 2} x2={a + k + 1} y2={b - 20} stroke="#7a6a5a" strokeWidth={0.9} />)}</g>); }
  // 병사 대열
  const sx0 = halls > 3 ? 10.6 : 9.2;
  for (let i = 0; i < soldiers; i++) {
    const col = i % 8, row = Math.floor(i / 8);
    bk.push(<Person key={'s' + i} x={sx0 + col * 0.72} y={25 + row * 0.85} c={s.color} spear hat />);
  }
  add(48, hot('barracks', <g>{bk}</g>));

  // ── 주막 (동남, 큰길 쪽) ──
  add(21 + 23.5 + 1, hot('inn', (
    <g>
      <Hall x={21.2} y={21.3} w={3.8} d={2.6} h={14} rh={16} base={3} roof="#5a4a3a" wall="#e6d6b4" pillar="#7a3a2a" tiers={2} snow={snow} />
      {[[21.6, 24.1], [24.6, 24.1]].map(([x, y], i) => { const [a, b] = P(x, y, 16); return <g key={i}><line x1={a} y1={b - 6} x2={a} y2={b - 2} stroke={INK} /><ellipse cx={a} cy={b + 2} rx={3.2} ry={4} fill="#e0612a" stroke={INK} strokeWidth={0.6} /></g>; })}
      {(() => { const [a, b] = P(25.6, 24.4); return <g><line x1={a} y1={b} x2={a} y2={b - 40} stroke={INK} strokeWidth={1.6} /><rect x={a + 1} y={b - 38} width={12} height={22} fill="#f1e6cf" stroke={INK} strokeWidth={0.8} /><text x={a + 7} y={b - 23} textAnchor="middle" fontSize={11} fill="#a8322d" fontWeight={700}>酒</text></g>; })()}
      <Box x={22.2} y={24.5} w={0.6} d={0.5} h={4} c="#8a6a44" sw={0.5} />
      <Box x={23.5} y={24.5} w={0.6} d={0.5} h={4} c="#8a6a44" sw={0.5} />
      <Person x={22.9} y={25.1} c="#4a5a7a" /><Person x={24.4} y={25.3} c="#8a6a3a" />
    </g>
  )));

  // ── 공방 (동남) ──
  const wk: ReactNode[] = [];
  wk.push(<polygon key="yard" points={pts([21, 26.4, 0], [25, 26.4, 0], [25, 30.8, 0], [21, 30.8, 0])} fill={snow ? '#ece9e2' : '#c9b48a'} stroke="#9a8558" />);
  wk.push(<Hall key="hall" x={25.8} y={25.6} w={4.6} d={3.4} h={14} rh={16} base={3} roof="#55524c" wall="#b8a58a" pillar="#5a3e2a" snow={snow} />);
  // 굴뚝과 연기
  wk.push(<Box key="chim" x={29.2} y={26} w={0.6} d={0.6} h={46} c="#7a6a5a" sw={0.8} />);
  { const [a, b] = P(29.5, 26.3, 46); wk.push(<g key="smoke" fill="#c8c4bc" opacity={0.6}><circle cx={a + 3} cy={b - 8} r={6} /><circle cx={a + 10} cy={b - 18} r={8} /><circle cx={a + 20} cy={b - 28} r={10} opacity={0.6} /></g>); }
  // 화덕 불빛
  { const [a, b] = P(27.4, 29, 6); wk.push(<ellipse key="fire" cx={a} cy={b} rx={5} ry={3} fill="#f08a3a" opacity={0.9} />); }
  // 병기: 충차·발석차 (만든 만큼)
  for (let i = 0; i < Math.min(2, s.ram); i++) {
    const x = 21.4 + i * 1.9, y = 27;
    wk.push(<g key={'ram' + i}>
      <Box x={x} y={y} w={1.6} d={0.9} h={6} z={3} c="#7a5a3a" sw={0.7} />
      <Roof x={x} y={y} w={1.6} d={0.9} zb={9} rh={7} ov={0.1} c="#6a5a48" tiles={false} curl={false} />
      {[[x + 0.3, y + 0.9], [x + 1.3, y + 0.9]].map(([a, b], k) => { const [px, py] = P(a, b, 3); return <circle key={k} cx={px} cy={py} r={3.2} fill="#3a2a20" stroke={INK} strokeWidth={0.5} />; })}
    </g>);
  }
  for (let i = 0; i < Math.min(2, s.catapult); i++) {
    const x = 21.5 + i * 1.9, y = 29.3;
    const [ax, ay] = P(x + 0.6, y + 0.4, 10), [bx, by] = P(x + 0.1, y + 0.4, 34);
    wk.push(<g key={'cat' + i}>
      <Box x={x} y={y} w={1.3} d={0.9} h={4} c="#7a5a3a" sw={0.7} />
      <Box x={x + 0.5} y={y + 0.1} w={0.25} d={0.7} h={8} z={4} c="#6a4a2a" sw={0.5} />
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#4a3220" strokeWidth={2.5} />
      <rect x={ax + 1} y={ay - 1} width={6} height={6} fill="#5a5a5a" stroke={INK} strokeWidth={0.5} />
    </g>);
  }
  if (s.ram + s.catapult === 0) { const [a, b] = P(23, 28.6); wk.push(<g key="logs" stroke={INK} strokeWidth={0.5}>{[0, 1, 2].map((k) => <rect key={k} x={a - 14 + k * 3} y={b - 4 - k * 3} width={26} height={4} rx={2} fill="#9a7a52" />)}</g>); }
  wk.push(<Person key="smith" x={25.3} y={29.6} c="#5a4a3a" />);
  add(61, hot('workshop', <g>{wk}</g>));

  // ── 민가 (인구만큼) · 나무 · 우물 ──
  const houseSlots: [number, number, number, number][] = [
    [26.2, 21.3, 2, 1.5], [28.8, 21.3, 2, 1.5], [26.2, 23.3, 2, 1.4], [28.8, 23.3, 1.9, 1.4],
    [W1 + 3, 22, 2, 1.5], [W1 + 5.6, 22.5, 2, 1.5], [W1 + 3.2, 24.6, 2.2, 1.6], [W1 + 6, 25.4, 2, 1.5],
    [W1 + 3, 13.5, 2, 1.5], [W1 + 5.8, 14.2, 2.2, 1.6], [W1 + 3.4, 11, 2, 1.4], [W1 + 8.6, 23.5, 2, 1.5],
  ];
  const houses = Math.min(houseSlots.length, 3 + Math.floor(s.population / 60000));
  houseSlots.slice(0, houses).forEach(([x, y, w, d], i) => add(x + w + y + d, (
    <Hall key={'house' + i} x={x} y={y} w={w} d={d} h={9} rh={i % 3 === 2 ? 8 : 10} base={1.5} thatch={i % 3 === 2} roof={i % 2 ? '#55524c' : roofGray} wall="#e8dcc0" pillar="#6a4a2a" snow={snow} />
  )));
  add(19 + 17 + 2.2, (
    <g key="well"><Box x={18.6} y={16.2} w={0.8} d={0.8} h={5} c="#a39a8a" sw={0.8} />{(() => { const [a, b] = P(19, 16.6, 5); return <ellipse cx={a} cy={b} rx={6} ry={3} fill="#4a6a78" />; })()}</g>
  ));
  const treeSpots: [number, number, number][] = [
    [20.8, 9.4, 1], [24.6, 17.2, 0.8], [31, 17, 0.8], [17.6, 24.2, 0.9], [17.6, 29, 0.9],
    [36, 9, 1.1], [39, 12, 1], [42, 16.5, 1.2], [37.5, 28, 1], [41, 27, 1.2], [44, 22, 1], [35.5, 31.5, 1],
    [3, 8, 1.1], [2, 14, 1], [3.5, 20, 1.2], [1.5, 26, 1], [3, 31, 1.1], [10, 3, 1], [16, 2.5, 1.1], [23, 3, 1], [29, 2.5, 1.1],
    [36, 35, 1], [40, 33, 1.2], [33.5, 38.5, 1.1],
  ];
  treeSpots.forEach(([x, y, sc], i) => add(x + y, <Tree key={'t' + i} x={x} y={y} s={sc} season={s.season} kind={i} />));
  // 길 위 백성
  const walkers = Math.min(26, Math.floor(s.population / 14000));
  for (let i = 0; i < walkers; i++) {
    const onAvenue = i % 2 === 0;
    const x = onAvenue ? 8 + r() * 23 : 18.3 + r() * 1.4, y = onAvenue ? 18.3 + r() * 1.4 : 7.5 + r() * 23;
    add(x + y, <Person key={'w' + i} x={x} y={y} c={CLOTH[i % CLOTH.length]} />);
  }
  // 문 밖 수레
  add(W1 + 4 + 19.5, (() => { const [a, b] = P(W1 + 4, 18.8); return <g key="cart"><Shadow x={W1 + 3.3} y={18.5} w={1.4} d={0.7} len={0.3} /><Box x={W1 + 3.3} y={18.4} w={1.4} d={0.8} h={5} z={4} c="#9a7a52" sw={0.7} /><circle cx={a - 6} cy={b + 1} r={4} fill="none" stroke="#3a2a20" strokeWidth={1.6} /><Person x={W1 + 5.2} y={19.4} c="#6a7a4a" hat /></g>; })());

  items.sort((a, b) => a.d - b.d);

  // ── 앞쪽 성벽 (남·동) + 성문, 성 단계 3이면 망루 ──
  const towers = s.lv >= 3;
  const crack = (x: number, y: number, z: number, k: number) => { const [a, b] = P(x, y, z); return <path key={k} d={`M${a} ${b} l3 5 l-4 4 l3 6 l-2 4`} stroke={INK} strokeWidth={1.6} fill="none" />; };
  const cracks: ReactNode[] = [];
  const nCr = Math.round(s.dmg * 16);
  for (let i = 0; i < nCr; i++) cracks.push(i % 2 ? crack(W0 + 2 + r() * (W1 - W0 - 4), W1, 4 + r() * (wh - 12), i) : crack(W1, W0 + 2 + r() * (W1 - W0 - 4), 4 + r() * (wh - 12), i));
  const rubble: ReactNode[] = [];
  for (let i = 0; i < Math.round(s.dmg * 10); i++) { const [a, b] = P(W1 + 0.6 + r() * 0.6, W0 + 2 + r() * 24); rubble.push(<circle key={i} cx={a} cy={b} r={2 + r() * 2} fill="#8a857c" stroke={INK} strokeWidth={0.5} />); }
  const Tower = ({ x, y }: { x: number; y: number }) => (
    <g>
      <Box x={x - 1} y={y - 1} w={2} d={2} h={wh + 14} c="#8c877e" sw={1.2} />
      <TopHall x={x - 0.7} y={y - 0.7} w={1.4} d={1.4} z={wh + 14} snow={snow} />
    </g>
  );
  const gateH = wh + 6;
  const gate = (
    <g>
      <Box x={W1 - 0.4} y={GATE_Y0} w={1.8} d={GATE_Y1 - GATE_Y0} h={gateH} c={s.lv === 1 ? '#a88e62' : s.lv === 2 ? '#9d978b' : '#827d74'} sw={1.2} />
      {(() => {
        const xf = W1 + 1.4, hA = gateH * 0.62;
        const [a0, b0] = P(xf, 18.3, 0), [a1, b1] = P(xf, 18.3, hA), [m0, m1] = P(xf, 19, hA + 7), [c0, c1] = P(xf, 19.7, hA), [d0, d1] = P(xf, 19.7, 0);
        return <path d={`M${a0} ${b0} L${a1} ${b1} Q${m0} ${m1 - 4} ${c0} ${c1} L${d0} ${d1} Z`} fill={s.lv === 3 ? '#3a3a40' : '#5a3418'} stroke={INK} strokeWidth={1} />;
      })()}
      {/* 문루: 석성부터 */}
      {s.lv >= 2 ? (
        <TopHall x={W1 - 0.2} y={GATE_Y0 + 0.3} w={1.4} d={GATE_Y1 - GATE_Y0 - 0.6} z={gateH} snow={snow} />
      ) : (
        <g>{[0, 1, 2].map((k) => <Box key={k} x={W1 - 0.2 + 0.1} y={GATE_Y0 + 0.4 + k * 1} w={0.3} d={0.4} h={5} z={gateH} c="#a88e62" sw={0.6} />)}</g>
      )}
      <Flag x={W1 + 0.4} y={GATE_Y0 + 0.2} z={gateH} h={34} c={s.color} />
    </g>
  );
  const frontWalls = (
    <g>
      <WallRun x={W0} y={W1 - 1} w={W1 - W0 - 1} d={1} h={wh} lv={s.lv} snow={snow} />
      {towers && <Tower x={W0} y={W1} />}
      <WallRun x={W1 - 1} y={W0} w={1} d={GATE_Y0 - W0} h={wh} lv={s.lv} snow={snow} />
      {towers && <Tower x={W1} y={W0} />}
      {gate}
      <WallRun x={W1 - 1} y={GATE_Y1} w={1} d={W1 - GATE_Y1} h={wh} lv={s.lv} snow={snow} />
      {towers && <Tower x={W1} y={W1} />}
      {cracks}
      {rubble}
    </g>
  );

  // ── 이름표 ──
  // 이름표는 지붕 위(z)에 작게. 고른 건물만 자세한 줄을 함께 보인다.
  const PLATE: Record<BuildingId, [number, number, number]> = {
    office: [13.1, 11.4, 112], market: [23.1, 8.8, 70], barracks: [9.6, 22.3, 48], inn: [23.1, 22.6, 74],
    workshop: [28.6, 29.6, 40], fields: [16, 38.4, 10], wall: [W1 + 0.5, 19, gateH + (s.lv >= 2 ? 42 : 22)],
  };
  const plateNodes = (Object.keys(PLATE) as BuildingId[]).map((id) => {
    const [x, y] = P(PLATE[id][0], PLATE[id][1], PLATE[id][2]);
    const on = bld === id;
    const w = on ? 150 : 58;
    return (
      <g key={id} className={`plate ${on ? 'on' : ''}`} transform={`translate(${x.toFixed(0)} ${y.toFixed(0)})`} onClick={() => onPick(id)} role="button">
        <title>{plates[id].name} · {plates[id].sub}</title>
        <rect x={-w / 2} y={-14} width={w} height={on ? 36 : 24} rx={4} />
        <text y={3} textAnchor="middle" className="pn">{plates[id].name}</text>
        {on && <text y={17} textAnchor="middle" className="ps">{plates[id].sub}</text>}
      </g>
    );
  });

  return (
    <svg viewBox="0 0 1000 680" className="castle-svg" preserveAspectRatio="xMidYMid slice">
      {ground}
      {fieldsNode}
      {hot('wall', <g>{backWalls}</g>)}
      {s.lv >= 3 && <g>{(() => { const T = ({ x, y }: { x: number; y: number }) => <g><Box x={x - 1} y={y - 1} w={2} d={2} h={wh + 14} c="#8c877e" sw={1.2} /><TopHall x={x - 0.7} y={y - 0.7} w={1.4} d={1.4} z={wh + 14} snow={snow} /></g>; return <T x={W0} y={W0} />; })()}</g>}
      {items.map((it, i) => <g key={i}>{it.n}</g>)}
      <g className={`bld ${bld === 'wall' ? 'on' : ''}`} onClick={() => onPick('wall')} role="button" aria-label="성벽"><g>{frontWalls}</g></g>
      <g className="plates">{plateNodes}</g>
    </svg>
  );
}

/** 성벽 위 누각 (문루·망루) */
function TopHall({ x, y, w, d, z, snow }: { x: number; y: number; w: number; d: number; z: number; snow: boolean }) {
  const h = 10;
  const posts: ReactNode[] = [];
  for (let i = 0; i <= 2; i++) { const a = P(x + (w * i) / 2, y + d, z), b = P(x + (w * i) / 2, y + d, z + h); posts.push(<line key={'a' + i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />); }
  for (let i = 0; i <= 2; i++) { const a = P(x + w, y + (d * i) / 2, z), b = P(x + w, y + (d * i) / 2, z + h); posts.push(<line key={'b' + i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />); }
  return (
    <g>
      <Box x={x} y={y} w={w} d={d} h={h} z={z} c="#e8dcc0" top={false} sw={0.8} />
      <g stroke="#9c2f28" strokeWidth={2.4}>{posts}</g>
      <Roof x={x} y={y} w={w} d={d} zb={z + h} rh={13} ov={0.5} c="#4b5258" snow={snow} />
    </g>
  );
}
