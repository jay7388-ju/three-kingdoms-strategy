import type { ReactNode } from 'react';

/**
 * 성 안 그림 (10단계 2차, jay "건물을 좀더 현실감 있게"):
 * 모든 것을 비스듬히 내려다보는 한 가지 시점(2:1 쿼터뷰)으로 그린다.
 * 땅 좌표 (x, y)는 칸 단위, 높이 z는 화면 픽셀. 빛은 오른쪽 위에서 와서 +x 면이 밝고 +y 면이 어둡다.
 */

export const K = 15;
const OX = 500, OY = 22;
export const INK = '#2b2520';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const P = (x: number, y: number, z = 0): [number, number] => [OX + (x - y) * K, OY + ((x + y) * K) / 2 - z];
type V = [number, number, number];
export const pts = (...ps: V[]) => ps.map(([x, y, z]) => P(x, y, z).map((n) => n.toFixed(1)).join(',')).join(' ');

export function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  const r = ch(n >> 16), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** 땅 위의 평평한 사각형 */
export function Flat({ x, y, w, d, fill, stroke, sw = 1, z = 0, opacity }: { x: number; y: number; w: number; d: number; fill: string; stroke?: string; sw?: number; z?: number; opacity?: number }) {
  return <polygon points={pts([x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z])} fill={fill} stroke={stroke} strokeWidth={sw} opacity={opacity} />;
}

/** 그림자 (빛이 오른쪽 위에서 오므로 왼쪽 아래(+y)로 늘어진다) */
export function Shadow({ x, y, w, d, len }: { x: number; y: number; w: number; d: number; len: number }) {
  return <polygon points={pts([x + w, y, 0], [x + w, y + d + len, 0], [x - len * 0.25, y + d + len, 0], [x - len * 0.25, y + d * 0.5, 0], [x, y, 0])} fill="#1a1410" opacity={0.2} />;
}

/** 상자: 앞 두 면과 윗면 */
export function Box({ x, y, w, d, h, z = 0, c, stroke = INK, sw = 1, top = true }: { x: number; y: number; w: number; d: number; h: number; z?: number; c: string; stroke?: string; sw?: number; top?: boolean }) {
  const x1 = x + w, y1 = y + d;
  return (
    <g stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
      <polygon points={pts([x, y1, z], [x1, y1, z], [x1, y1, z + h], [x, y1, z + h])} fill={shade(c, -0.22)} />
      <polygon points={pts([x1, y, z], [x1, y1, z], [x1, y1, z + h], [x1, y, z + h])} fill={shade(c, -0.04)} />
      {top && <polygon points={pts([x, y, z + h], [x1, y, z + h], [x1, y1, z + h], [x, y1, z + h])} fill={shade(c, 0.1)} />}
    </g>
  );
}

/**
 * 우진각 기와지붕: 처마를 ov만큼 내밀고, 용마루는 긴 쪽 방향.
 * 앞 두 경사면에 기와 골, 처마 끝은 살짝 들리고, 겨울엔 눈이 쌓인다.
 */
export function Roof({ x, y, w, d, zb, rh, ov = 0.6, c = '#4b5258', snow = false, tiles = true, curl = true }: { x: number; y: number; w: number; d: number; zb: number; rh: number; ov?: number; c?: string; snow?: boolean; tiles?: boolean; curl?: boolean }) {
  const x0 = x - ov, y0 = y - ov, x1 = x + w + ov, y1 = y + d + ov;
  const we = x1 - x0, de = y1 - y0;
  const half = Math.min(we, de) / 2;
  const alongX = we >= de;
  const xc = (x0 + x1) / 2, yc = (y0 + y1) / 2, zr = zb + rh;
  const Ra: V = alongX ? [x0 + half, yc, zr] : [xc, y0 + half, zr];
  const Rb: V = alongX ? [x1 - half, yc, zr] : [xc, y1 - half, zr];
  const E00: V = [x0, y0, zb], E10: V = [x1, y0, zb], E11: V = [x1, y1, zb], E01: V = [x0, y1, zb];
  const S = alongX ? pts(E01, E11, Rb, Ra) : pts(E01, E11, Rb);
  const E = alongX ? pts(E10, E11, Rb) : pts(E10, E11, Rb, Ra);
  const N = alongX ? pts(E00, E10, Rb, Ra) : pts(E00, E10, Ra);
  const Wf = alongX ? pts(E00, E01, Ra) : pts(E00, E01, Rb, Ra);
  const lines: ReactNode[] = [];
  if (tiles) {
    const step = 0.32;
    for (let px = x0 + step; px < x1 - 0.05; px += step) {
      const t = Math.min(1, (px - x0) / half, (x1 - px) / half);
      lines.push(<line key={'s' + px} x1={P(px, y1, zb)[0]} y1={P(px, y1, zb)[1]} x2={P(px, y1 - t * half, zb + t * rh)[0]} y2={P(px, y1 - t * half, zb + t * rh)[1]} />);
    }
    for (let py = y0 + step; py < y1 - 0.05; py += step) {
      const t = Math.min(1, (py - y0) / half, (y1 - py) / half);
      lines.push(<line key={'e' + py} x1={P(x1, py, zb)[0]} y1={P(x1, py, zb)[1]} x2={P(x1 - t * half, py, zb + t * rh)[0]} y2={P(x1 - t * half, py, zb + t * rh)[1]} />);
    }
  }
  const [ax, ay] = P(...Ra), [bx, by] = P(...Rb);
  const [lx, ly] = P(...E01), [fx, fy] = P(...E11), [rx, ry] = P(...E10);
  const lip = 3.5;
  return (
    <g strokeLinejoin="round">
      <polygon points={N} fill={shade(c, -0.1)} stroke={INK} />
      <polygon points={Wf} fill={shade(c, -0.25)} stroke={INK} />
      {/* 처마 두께 */}
      <polygon points={`${lx},${ly} ${fx},${fy} ${rx},${ry} ${rx},${ry + lip} ${fx},${fy + lip} ${lx},${ly + lip}`} fill={shade(c, -0.55)} stroke={INK} />
      <polygon points={S} fill={shade(c, -0.18)} stroke={INK} />
      <polygon points={E} fill={c} stroke={INK} />
      {tiles && <g stroke={shade(c, -0.45)} strokeWidth={1.1} opacity={0.75}>{lines}</g>}
      {snow && <g fill="#fbfaf6" opacity={0.78}><polygon points={S} /><polygon points={E} /></g>}
      {/* 내림마루와 용마루 */}
      <g stroke={shade(c, -0.6)} strokeWidth={2.2} strokeLinecap="round">
        <line x1={lx} y1={ly} x2={ax} y2={ay} /><line x1={fx} y1={fy} x2={bx} y2={by} /><line x1={rx} y1={ry} x2={bx} y2={by} />
      </g>
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke={shade(c, -0.6)} strokeWidth={4} strokeLinecap="round" />
      {curl && (
        <g stroke={shade(c, -0.6)} strokeWidth={2.2} fill="none" strokeLinecap="round">
          <path d={`M${lx + 2} ${ly} q-4 0 -6 -6`} /><path d={`M${rx - 2} ${ry} q4 0 6 -6`} /><path d={`M${fx} ${fy} q0 2 0 -5`} />
          <path d={`M${ax} ${ay} q-3 -1 -4 -7`} /><path d={`M${bx} ${by} q3 -1 4 -7`} />
        </g>
      )}
    </g>
  );
}

/**
 * 기와집 한 채: 돌 기단 → 흰 벽과 붉은 기둥 → 문·창살 → 지붕(겹지붕 가능)
 */
export function Hall({ x, y, w, d, h, rh, base = 5, roof = '#4b5258', wall = '#efe6d2', pillar = '#9c2f28', stone = '#b8b0a0', snow = false, tiers = 1, door = true, shadow = true, thatch = false }: {
  x: number; y: number; w: number; d: number; h: number; rh: number; base?: number; roof?: string; wall?: string; pillar?: string; stone?: string; snow?: boolean; tiers?: 1 | 2; door?: boolean; shadow?: boolean; thatch?: boolean;
}) {
  const x1 = x + w, y1 = y + d, z0 = base, z1 = base + h;
  const fy = (u: number, z: number) => P(x + u, y1, z);
  const fx = (v: number, z: number) => P(x1, y + v, z);
  const nu = Math.max(2, Math.round(w / 1.2)), nv = Math.max(2, Math.round(d / 1.2));
  const posts: ReactNode[] = [];
  for (let i = 0; i <= nu; i++) { const a = fy((w * i) / nu, z0), b = fy((w * i) / nu, z1); posts.push(<line key={'u' + i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />); }
  for (let i = 1; i <= nv; i++) { const a = fx((d * i) / nv, z0), b = fx((d * i) / nv, z1); posts.push(<line key={'v' + i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />); }
  // 창살 창 (기둥 사이마다)
  const wins: ReactNode[] = [];
  const winH = Math.min(9, h * 0.38);
  for (let i = 0; i < nu; i++) {
    const u0 = (w * i) / nu + 0.22, u1 = (w * (i + 1)) / nu - 0.22;
    const mid = door && i === Math.floor(nu / 2);
    const zt = mid ? z0 + h * 0.8 : z1 - 3, zbm = mid ? z0 : zt - winH;
    wins.push(<polygon key={'w' + i} points={pts([x + u0, y1, zbm], [x + u1, y1, zbm], [x + u1, y1, zt], [x + u0, y1, zt])} fill={mid ? '#5a3a22' : '#d9c7a2'} stroke={INK} strokeWidth={0.8} />);
    const a = fy((u0 + u1) / 2, zbm), b = fy((u0 + u1) / 2, zt);
    wins.push(<line key={'wl' + i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={mid ? '#2b1a10' : '#7a5a3a'} strokeWidth={0.8} />);
  }
  for (let i = 0; i < nv; i++) {
    const v0 = (d * i) / nv + 0.22, v1 = (d * (i + 1)) / nv - 0.22, zt = z1 - 3;
    wins.push(<polygon key={'x' + i} points={pts([x1, y + v0, zt - winH], [x1, y + v1, zt - winH], [x1, y + v1, zt], [x1, y + v0, zt])} fill="#e3d3b0" stroke={INK} strokeWidth={0.8} />);
  }
  const roofC = thatch ? '#b89a5e' : roof;
  return (
    <g>
      {shadow && <Shadow x={x - 0.4} y={y - 0.4} w={w + 0.8} d={d + 0.8} len={(h + rh) / 22} />}
      {base > 0 && <Box x={x - 0.35} y={y - 0.35} w={w + 0.7} d={d + 0.7} h={base} c={stone} sw={0.8} />}
      <Box x={x} y={y} w={w} d={d} h={h} z={z0} c={wall} top={false} />
      <g stroke={thatch ? '#6a4a2a' : pillar} strokeWidth={thatch ? 2 : 3}>{posts}</g>
      {wins}
      {/* 도리 (지붕 밑 가로대) */}
      <polygon points={pts([x, y1, z1 - 2.5], [x1, y1, z1 - 2.5], [x1, y, z1 - 2.5], [x1, y, z1], [x1, y1, z1], [x, y1, z1])} fill={thatch ? '#6a4a2a' : '#3f6a5a'} stroke={INK} strokeWidth={0.6} />
      {tiers === 2 ? (
        <>
          <Roof x={x} y={y} w={w} d={d} zb={z1} rh={rh * 0.45} ov={0.75} c={roofC} snow={snow} />
          <Box x={x + w * 0.18} y={y + d * 0.18} w={w * 0.64} d={d * 0.64} h={h * 0.55} z={z1 + rh * 0.3} c={wall} top={false} />
          <Roof x={x + w * 0.18} y={y + d * 0.18} w={w * 0.64} d={d * 0.64} zb={z1 + rh * 0.3 + h * 0.55} rh={rh * 0.7} ov={0.6} c={roofC} snow={snow} />
        </>
      ) : (
        <Roof x={x} y={y} w={w} d={d} zb={z1} rh={rh} ov={thatch ? 0.35 : 0.55} c={roofC} snow={snow} tiles={!thatch} curl={!thatch} />
      )}
    </g>
  );
}

/** 나무 (계절 색) */
export function Tree({ x, y, s = 1, season, kind = 0 }: { x: number; y: number; s?: number; season: Season; kind?: number }) {
  const [sx, sy] = P(x, y);
  const leaf = {
    spring: kind % 3 === 0 ? ['#e8b4c0', '#f3d2da'] : ['#8fbf5a', '#b5d77a'],
    summer: ['#4f8a3a', '#6fa84c'],
    autumn: kind % 2 ? ['#c8602a', '#e08a3a'] : ['#c9a02e', '#e0bf4a'],
    winter: ['#8a7a6a', '#a8998a'],
  }[season];
  const r = 9 * s;
  return (
    <g>
      <ellipse cx={sx - 3 * s} cy={sy + 2} rx={r * 0.9} ry={r * 0.4} fill="#1a1410" opacity={0.18} />
      <path d={`M${sx} ${sy} L${sx} ${sy - 12 * s}`} stroke="#5a3e2a" strokeWidth={2.4 * s} />
      {season === 'winter' ? (
        <g stroke="#5a4a3a" strokeWidth={1.2} fill="none">
          <path d={`M${sx} ${sy - 10 * s} l-7 -9 M${sx} ${sy - 12 * s} l6 -11 M${sx} ${sy - 16 * s} l-2 -10 M${sx - 5} ${sy - 17 * s} l-4 -4 M${sx + 4} ${sy - 19 * s} l4 -3`} />
          <ellipse cx={sx} cy={sy - 20 * s} rx={r * 0.8} ry={r * 0.35} fill="#fbfaf6" stroke="none" opacity={0.8} />
        </g>
      ) : (
        <g stroke={INK} strokeWidth={0.6}>
          <circle cx={sx - r * 0.55} cy={sy - 14 * s - r * 0.6} r={r * 0.75} fill={leaf[0]} />
          <circle cx={sx + r * 0.55} cy={sy - 14 * s - r * 0.55} r={r * 0.75} fill={leaf[0]} />
          <circle cx={sx} cy={sy - 14 * s - r * 1.1} r={r * 0.8} fill={leaf[1]} />
        </g>
      )}
    </g>
  );
}

/** 사람 하나 (병사는 창을 든다) */
export function Person({ x, y, c, spear = false, hat = false }: { x: number; y: number; c: string; spear?: boolean; hat?: boolean }) {
  const [sx, sy] = P(x, y);
  return (
    <g>
      <ellipse cx={sx - 1} cy={sy + 0.5} rx={3} ry={1.2} fill="#1a1410" opacity={0.25} />
      <path d={`M${sx - 2.6} ${sy} L${sx - 2} ${sy - 7} L${sx + 2} ${sy - 7} L${sx + 2.6} ${sy} Z`} fill={c} stroke={INK} strokeWidth={0.5} />
      <circle cx={sx} cy={sy - 9} r={2.2} fill="#e8c9a0" stroke={INK} strokeWidth={0.5} />
      {hat ? <path d={`M${sx - 3} ${sy - 10} L${sx} ${sy - 13} L${sx + 3} ${sy - 10} Z`} fill="#3a3a40" /> : <circle cx={sx} cy={sy - 10.4} r={1.6} fill="#2a2018" />}
      {spear && <line x1={sx + 3} y1={sy + 1} x2={sx + 3} y2={sy - 17} stroke="#5a4a3a" strokeWidth={1} />}
      {spear && <path d={`M${sx + 3} ${sy - 20} l-1 3 l2 0 Z`} fill="#c8c8c8" />}
    </g>
  );
}

/** 깃발 */
export function Flag({ x, y, z = 0, h = 46, c }: { x: number; y: number; z?: number; h?: number; c: string }) {
  const [sx, sy] = P(x, y, z);
  return (
    <g>
      <line x1={sx} y1={sy} x2={sx} y2={sy - h} stroke={INK} strokeWidth={2} />
      <path d={`M${sx + 1} ${sy - h + 1} q12 4 26 0 q-4 8 0 16 q-14 4 -26 0 Z`} fill={c} stroke={INK} strokeWidth={0.8} />
    </g>
  );
}

/** 성벽 한 줄 (판축 흙 → 벽돌 → 두꺼운 돌), 성가퀴 포함 */
export function WallRun({ x, y, w, d, h, lv, snow }: { x: number; y: number; w: number; d: number; h: number; lv: number; snow: boolean }) {
  const c = lv === 1 ? '#b39a6e' : lv === 2 ? '#a7a196' : '#8c877e';
  const x1 = x + w, y1 = y + d;
  const lines: ReactNode[] = [];
  const gap = lv === 1 ? 5 : 4;
  for (let z = gap; z < h; z += gap) {
    lines.push(<polyline key={'z' + z} points={pts([x, y1, z], [x1, y1, z], [x1, y, z])} />);
  }
  if (lv >= 2) {
    // 벽돌 이음새
    const along = w > d ? w : d;
    for (let i = 0.6; i < along; i += 0.9) for (let z = 0, k = 0; z + gap <= h; z += gap, k++) {
      const off = k % 2 ? 0.45 : 0;
      const a = w > d ? P(x + i + off, y1, z) : P(x1, y + i + off, z);
      lines.push(<line key={`b${i}-${z}`} x1={a[0]} y1={a[1]} x2={a[0]} y2={a[1] - gap} />);
    }
  }
  const merlons: ReactNode[] = [];
  const mh = lv === 1 ? 4 : 6;
  if (w > d) for (let i = 0.15; i < w - 0.3; i += 0.8) merlons.push(<Box key={i} x={x + i} y={y} w={0.45} d={0.28} h={mh} z={h} c={c} sw={0.6} />);
  else for (let i = 0.15; i < d - 0.3; i += 0.8) merlons.push(<Box key={i} x={x} y={y + i} w={0.28} d={0.45} h={mh} z={h} c={c} sw={0.6} />);
  return (
    <g>
      <Box x={x} y={y} w={w} d={d} h={h} c={c} sw={1.2} />
      <g stroke={shade(c, -0.45)} strokeWidth={0.7} opacity={0.55} fill="none">{lines}</g>
      {snow && <polygon points={pts([x, y, h], [x1, y, h], [x1, y1, h], [x, y1, h])} fill="#fbfaf6" opacity={0.85} />}
      {merlons}
    </g>
  );
}
