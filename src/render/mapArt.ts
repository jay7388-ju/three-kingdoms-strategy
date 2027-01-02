// 전략 지도 그림 부품: 성 아이콘, 세력 영역(수채 번짐 + 붓 점선 경계), 휘어진 도로, 안개.
// 그림 파일 없이 코드로 그린다.
import { Graphics } from 'pixi.js';
import { WORLD_H, WORLD_W } from '../data/geography';
import type { City } from '../data/types';

const INK = 0x2b2520;
const WALL = 0xe2d5b6;
const WALL_SHADE = 0xbfae8a;
const ROOF = 0x3a332d;
const GOLD = 0xc9a24a;

/** 내 성 표시 색 */
const OWN_GOLD = 0xffcf3f;

/**
 * 직접 다스리는 성을 이웃보다 크게 그리는 배율. 지도를 줄여 볼수록(휴대폰) 더 키워 화면에서 너무 작아지지 않게 한다.
 * 1.5를 넘기면 가까운 성(복양·진류)을 가린다
 */
export const directScale = (zoom: number) => Math.min(1.5, Math.max(1.3, 0.85 / zoom));

/** 직접 다스리는 성에서 퍼져 나가는 금빛 물결 한 겹 (MapView가 키우며 흐리게 한다) */
export function drawRipple(g: Graphics, level: number) {
  const rx = castleSize(level) + 13;
  g.ellipse(0, 5, rx, rx * 0.5).stroke({ width: 3, color: OWN_GOLD });
}

/** 레벨 1~5의 성벽 반너비 */
const HALF = [10, 12, 14, 15, 17];
/** 성 아이콘의 반지름 (선택 고리·이름 위치에 쓴다) */
export const castleSize = (level: number) => HALF[level - 1] + 1;

/** 겹지붕 전각. 군주가 있으면 붉은 기둥, 아니면 흰 벽 */
function drawHall(g: Graphics, tiers: number, red: boolean, gold: boolean) {
  const wall = red ? 0xa8322d : WALL;
  let y = -4;
  for (let i = 0; i < tiers; i++) {
    const w = 7 - i * 1.8, h = i === 0 ? 8 : 5;
    g.rect(-w, y - h, w * 2, h).fill(wall).stroke({ width: 1.1, color: INK });
    y -= h;
    g.moveTo(-w - 5, y + 1).quadraticCurveTo(0, y - 3, w + 5, y + 1).lineTo(w + 1, y - 4).lineTo(-w - 1, y - 4).closePath().fill(ROOF);
    y -= 4;
  }
  if (gold) g.moveTo(-5, y).lineTo(5, y).stroke({ width: 1.8, color: GOLD });
  return y;
}

/**
 * 성 아이콘을 (0,0) 기준으로 그린다. color = 세력색 (공백지는 null).
 * 레벨이 오르면 모양이 자란다: 1 낮은 담 / 2 귀퉁이 치 / 3 망루 / 4 이층 전각 / 5 겹성벽과 삼층 전각.
 * 군주가 머무는 성은 레벨과 상관없이 전각이 붉고 용마루가 금빛이다. 문 앞의 먹빛 팻말이 레벨이다
 */
export function drawCastle(g: Graphics, level: number, capital: boolean, color: number | null) {
  const w = HALF[level - 1];
  // 땅에 번진 세력색 그림자
  g.ellipse(0, 9, w + 7, 6).fill({ color: color ?? INK, alpha: color === null ? 0.18 : 0.45 });
  const tiers = level >= 5 ? 3 : level === 4 || capital ? 2 : 0;
  const top = level === 1 ? 0 : -3; // 고을은 담이 낮다
  // 뒤쪽 성벽 (도성의 겹성벽)
  if (level >= 5) {
    g.rect(-w + 3, -9, w * 2 - 6, 8).fill(WALL_SHADE).stroke({ width: 1.2, color: INK });
    for (let x = -w + 3; x < w - 5; x += 5) g.rect(x, -11, 3, 2.5).fill(WALL_SHADE).stroke({ width: 0.8, color: INK });
  }
  const peak = tiers ? drawHall(g, tiers, capital, capital || level >= 5) : -13;
  // 성벽
  g.rect(-w, top, w * 2, 8 - top).fill(WALL).stroke({ width: 1.6, color: INK });
  g.rect(-w, 5, w * 2, 3).fill(WALL_SHADE);
  if (level > 1) for (let x = -w; x < w - 1; x += 5) g.rect(x, -6, 3, 3).fill(WALL).stroke({ width: 1, color: INK });
  if (level === 2) for (const sx of [-1, 1]) g.rect(sx * (w - 2) - 3, -8, 6, 16).fill(WALL).stroke({ width: 1.3, color: INK });
  if (level >= 3) {
    // 양쪽 망루
    for (const sx of [-1, 1]) {
      const x = sx * (w - 2);
      g.rect(x - 4, -12, 8, 14).fill(WALL).stroke({ width: 1.4, color: INK });
      g.moveTo(x - 6, -12).lineTo(x, -17).lineTo(x + 6, -12).closePath().fill(ROOF);
    }
  }
  if (!tiers) {
    // 문루
    g.rect(-5, top - 6, 10, 6).fill(WALL).stroke({ width: 1.2, color: INK });
    g.moveTo(-8, top - 6).quadraticCurveTo(0, top - 9, 8, top - 6).lineTo(5, top - 10).lineTo(-5, top - 10).closePath().fill(ROOF);
  }
  // 깃발: 전각이 있으면 그 위에, 없으면 오른쪽 끝에
  if (color !== null) {
    const fx = tiers ? 0 : w - 2, base = tiers ? peak : level === 3 ? -17 : level === 2 ? -8 : 0, head = base - (tiers ? 16 : 17);
    g.moveTo(fx, base).lineTo(fx, head).stroke({ width: 1.6, color: INK });
    g.moveTo(fx, head).quadraticCurveTo(fx + 8, head + 1, fx + 15, head + 3).lineTo(fx + 13, head + 7).quadraticCurveTo(fx + 7, head + 9, fx, head + 10).closePath()
      .fill(color).stroke({ width: 1, color: INK });
  }
  // 레벨 팻말 (숫자는 MapView가 얹는다)
  g.roundRect(-6, 1.5, 12, 12, 2.5).fill(INK).stroke({ width: 1.2, color: 0xf3e9d2 });
}

/**
 * 내 성의 바닥 표시 (성 그림보다 먼저 그린다). 세력색은 이웃과 비슷할 수 있어 금빛은 내 성에만 쓴다.
 * 직접 다스리는 성은 이어진 금테, AI에게 맡긴 성은 끊어진 금테. 둘 다 금빛이라 내 진영임이 바로 보인다
 */
export function drawOwnGround(g: Graphics, level: number, delegated: boolean) {
  const rx = castleSize(level) + 13, ry = rx * 0.5, cy = 5;
  for (let i = 7; i >= 1; i--) g.circle(0, -4, 18 + i * 4).fill({ color: 0xffd75e, alpha: delegated ? 0.05 : 0.11 });
  g.ellipse(0, cy, rx, ry).fill({ color: 0xffe08a, alpha: 0.5 });
  if (!delegated) {
    g.ellipse(0, cy, rx, ry).stroke({ width: 5.5, color: INK, alpha: 0.7 });
    g.ellipse(0, cy, rx, ry).stroke({ width: 3.2, color: OWN_GOLD });
    return;
  }
  const n = 10, step = (Math.PI * 2) / n;
  const at = (t: number, k = 1) => [Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k] as const;
  for (const [width, color, alpha] of [[5.5, INK, 0.7], [3.2, OWN_GOLD, 1]] as const) {
    for (let i = 0; i < n; i++) {
      const from = i * step, to = from + step * 0.55;
      g.moveTo(...at(from)).quadraticCurveTo(...at((from + to) / 2, 1.03), ...at(to)).stroke({ width, color, alpha });
    }
  }
}

/** 맡긴 성의 명패 끝에 붙는 「AI」 칸의 너비 */
export const AI_TAG_W = 22;

/** 내 성의 이름 명패. (x, y)는 왼쪽 위. 직접 다스리는 성은 금빛 바탕, 맡긴 성은 세력색 바탕에 오른쪽 끝이 흰 「AI」 칸이다 */
export function drawOwnPlate(g: Graphics, x: number, y: number, w: number, h: number, color: number, delegated: boolean) {
  if (!delegated) {
    g.roundRect(x, y, w, h, 4).fill(0xffd84f).stroke({ width: 3.6, color: INK });
    g.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, 3).stroke({ width: 1.2, color: 0xfff6d0 });
    return;
  }
  g.roundRect(x, y, w, h, 4).fill(color).stroke({ width: 4, color: INK, alpha: 0.75 });
  g.rect(x + w - AI_TAG_W, y, AI_TAG_W, h).fill(0xffffff);
  g.roundRect(x, y, w, h, 4).stroke({ width: 2, color: OWN_GOLD });
}

/** 도시 id로 정해지는 휘어짐 (늘 같은 모양) */
function bend(a: string, b: string) {
  let h = 7;
  for (const ch of a + b) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ((h % 1000) / 1000 - 0.5) * 0.28;
}

/** 도로: 살짝 휘어진 곡선을 붓 점선으로 그린다 */
export function drawRoad(g: Graphics, a: City, b: City, color: number, alpha: number) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  const k = bend(a.id, b.id);
  const cx = mx - dy * k, cy = my + dx * k;
  const len = Math.hypot(dx, dy);
  const steps = Math.max(4, Math.round(len / 7));
  const pt = (t: number) => [
    (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x,
    (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cy + t * t * b.y,
  ];
  // 짧은 붓질을 이어 점선처럼 (붓질마다 굵기가 조금씩 다르다)
  for (let i = 0; i < steps; i++) {
    if (i % 3 === 2) continue;
    const [x1, y1] = pt(i / steps), [x2, y2] = pt((i + 1) / steps);
    g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 2.2 + ((i * 7) % 5) * 0.25, color, alpha, cap: 'round' });
  }
}

const SCALE = 2; // 영역 계산 해상도 (2 = 세계 좌표의 절반)
const REACH = 150; // 도시에서 이만큼 떨어진 땅까지 그 도시의 영역

/** 세력 영역 그림 두 장: 수채 번짐용 색 칠, 경계 점선. 소유가 바뀔 때만 다시 만든다 */
export function territoryCanvases(cities: City[], colorOf: (forceId: string | null) => string | null) {
  const W = Math.ceil(WORLD_W / SCALE), H = Math.ceil(WORLD_H / SCALE);
  const owner = new Int16Array(W * H).fill(-1);
  const pts = cities.map((c) => [c.x / SCALE, c.y / SCALE]);
  const reach2 = (REACH / SCALE) ** 2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let best = -1, bd = reach2;
      for (let i = 0; i < pts.length; i++) {
        const dx = pts[i][0] - x, dy = pts[i][1] - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
      owner[y * W + x] = best;
    }
  }
  const forceIdx = cities.map((c) => c.forceId);
  const colors = cities.map((c) => colorOf(c.forceId));

  const fill = document.createElement('canvas');
  fill.width = W; fill.height = H;
  const fg = fill.getContext('2d')!;
  const img = fg.createImageData(W, H);
  const rgb = colors.map((c) => (c ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : null));
  for (let p = 0; p < W * H; p++) {
    const o = owner[p];
    const c = o >= 0 ? rgb[o] : null;
    if (!c) continue;
    img.data[p * 4] = c[0]; img.data[p * 4 + 1] = c[1]; img.data[p * 4 + 2] = c[2]; img.data[p * 4 + 3] = 255;
  }
  fg.putImageData(img, 0, 0);

  // 경계: 이웃 칸의 세력이 다르면 점을 찍는다 (몇 칸마다 건너뛰어 점선처럼)
  const line = document.createElement('canvas');
  line.width = WORLD_W; line.height = WORLD_H;
  const lg = line.getContext('2d')!;
  lg.fillStyle = 'rgba(43,37,32,0.42)';
  const fOf = (p: number) => (owner[p] >= 0 ? forceIdx[owner[p]] : undefined);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      const f = fOf(p);
      if (!f) continue; // 공백지·영역 밖에는 선을 긋지 않는다
      // 두 세력이 맞닿은 곳에만 긋는다 (공백지나 빈 땅과의 경계는 번짐만으로 충분)
      const r = fOf(p + 1), d = fOf(p + W);
      if ((r && r !== f && y % 3 < 2) || (d && d !== f && x % 3 < 2)) {
        lg.beginPath();
        lg.arc(x * SCALE + 1, y * SCALE + 1, 1.3, 0, Math.PI * 2);
        lg.fill();
      }
    }
  }
  return { fill, line, scale: SCALE };
}

/** 땅만 불투명한 그림으로 바꾼다 (land.png는 땅이 희고 바다가 검은 그림) */
export function landShape(land: CanvasImageSource): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = WORLD_W; c.height = WORLD_H;
  const g = c.getContext('2d')!;
  g.drawImage(land, 0, 0, WORLD_W, WORLD_H);
  const img = g.getImageData(0, 0, WORLD_W, WORLD_H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i + 3] = d[i]; d[i] = d[i + 1] = d[i + 2] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * 그림을 지도 크기로 펴고 바다로 나간 부분을 잘라 낸다.
 * Pixi 마스크로 자르면 매 프레임 다시 계산하므로(지도에서 가장 무거운 일이었다) 만들 때 한 번만 자른다
 */
export function cutToLand(src: HTMLCanvasElement, land: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = WORLD_W; c.height = WORLD_H;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0, WORLD_W, WORLD_H);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(land, 0, 0);
  return c;
}

/** 안개 구름 무늬 (가로로 이어 붙여도 이음매가 안 보이게) */
export function fogCanvas(): HTMLCanvasElement {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d')!;
  let seed = 19;
  const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 70; i++) {
    const x = r() * S, y = r() * S, s = 40 + r() * 110;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
      grad.addColorStop(0, `rgba(250,246,236,${0.18 + r() * 0.12})`);
      grad.addColorStop(1, 'rgba(250,246,236,0)');
      g.fillStyle = grad;
      g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2);
    }
  }
  return c;
}

/** 화면 가장자리만 보이게 하는 안개 가리개 (가운데는 투명) */
export function edgeMaskCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h));
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.32, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.62);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** 계절 빛: 지도 위에 곱하기로 얹는 색 */
export const SEASON_TINT: Record<string, { color: number; alpha: number }> = {
  봄: { color: 0xf7eee8, alpha: 0.35 },
  여름: { color: 0xe6efd8, alpha: 0.4 },
  가을: { color: 0xf2d9b4, alpha: 0.45 },
  겨울: { color: 0xdfe6ee, alpha: 0.55 },
};

/** 계절 날씨 알갱이: 봄 꽃잎, 여름 비, 가을 낙엽, 겨울 눈. 화면에 붙어 흘러간다 */
export interface Weather {
  layer: import('pixi.js').Container;
  season: string;
  parts: { g: Graphics; vx: number; vy: number; spin: number; sway: number }[];
}

const WEATHER_LOOK: Record<string, { n: number; draw: (g: Graphics, r: () => number) => void; vx: [number, number]; vy: [number, number] }> = {
  봄: { n: 45, vx: [0.3, 0.8], vy: [0.35, 0.8], draw: (g, r) => { g.ellipse(0, 0, 4 + r() * 2, 2.4).fill({ color: r() < 0.5 ? 0xf2b8c6 : 0xf7d4dc, alpha: 0.85 }); } },
  여름: { n: 70, vx: [-0.6, -0.3], vy: [7, 10], draw: (g) => { g.moveTo(0, 0).lineTo(-1.5, 14).stroke({ width: 1, color: 0x6c8790, alpha: 0.35 }); } },
  가을: { n: 35, vx: [0.4, 1.1], vy: [0.5, 1.1], draw: (g, r) => { const c = [0xc8642c, 0xd99a3c, 0x9c4a26][Math.floor(r() * 3)]; g.moveTo(0, -5).quadraticCurveTo(4, 0, 0, 5).quadraticCurveTo(-4, 0, 0, -5).fill({ color: c, alpha: 0.85 }); } },
  겨울: { n: 90, vx: [-0.3, 0.3], vy: [0.4, 1.0], draw: (g, r) => { g.circle(0, 0, 1.2 + r() * 2).fill({ color: 0xffffff, alpha: 0.9 }); } },
};

export function makeWeather(layer: import('pixi.js').Container, season: string, w: number, h: number): Weather {
  layer.removeChildren().forEach((c) => c.destroy());
  const look = WEATHER_LOOK[season] ?? WEATHER_LOOK['봄'];
  let seed = season.charCodeAt(0);
  const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const parts: Weather['parts'] = [];
  for (let i = 0; i < look.n; i++) {
    const g = new Graphics();
    look.draw(g, r);
    g.position.set(r() * w, r() * h);
    g.rotation = r() * Math.PI;
    layer.addChild(g);
    parts.push({ g, vx: look.vx[0] + r() * (look.vx[1] - look.vx[0]), vy: look.vy[0] + r() * (look.vy[1] - look.vy[0]), spin: (r() - 0.5) * 0.06, sway: r() * 6 });
  }
  return { layer, season, parts };
}

export function stepWeather(wx: Weather, dt: number, w: number, h: number, time: number) {
  for (const p of wx.parts) {
    p.g.x += (p.vx + Math.sin(time * 0.02 + p.sway) * 0.3) * dt;
    p.g.y += p.vy * dt;
    p.g.rotation += p.spin * dt;
    if (p.g.y > h + 20) { p.g.y = -20; p.g.x = Math.random() * w; }
    if (p.g.x > w + 20) p.g.x = -20;
    if (p.g.x < -20) p.g.x = w + 20;
  }
}
