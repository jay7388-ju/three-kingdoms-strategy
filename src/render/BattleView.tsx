import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, RenderTexture, Sprite, Text, TextStyle, type Ticker } from 'pixi.js';
import type { BattleState, BattleUnit, Terrain } from '../battle/types';
import { UNIT_INFO } from '../battle/rules';

const T = 52; // 칸 크기
const INK = 0x2b2520;
const TITLE_FONT = '"Song Myung", "Noto Serif KR", serif';

export interface Highlight {
  move: Set<string>; // "x,y"
  attack: Set<string>; // 공격할 수 있는 적 위치
  special: Set<string>; // 계략·일기토 대상 위치
  selected: string | null; // 선택한 부대 id
}

interface Props {
  battle: BattleState;
  colors: { attack: number; defend: number };
  highlight: Highlight;
  onTile: (x: number, y: number) => void;
}

const TERRAIN_COLOR: Record<Terrain, number> = {
  plain: 0xe9dcbc, forest: 0xd3d6ae, hill: 0xe0cb9e, mountain: 0xcfc4ab, river: 0xa9c0c2, castle: 0xcdc5b4, keep: 0xc2b6a0,
};

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** 색을 조금 밝히거나 어둡게 (칸마다 얼룩지게) */
function shade(c: number, f: number) {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * f)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** 지형 칸을 수묵 담채풍으로 그린다 */
function drawTerrain(b: BattleState): Container {
  const c = new Container();
  const g = new Graphics();
  const r = rng(11);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= b.width || y >= b.height ? null : b.tiles[y * b.width + x]);
  for (let y = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++) {
      const t = b.tiles[y * b.width + x];
      const px = x * T, py = y * T;
      g.rect(px, py, T, T).fill(shade(TERRAIN_COLOR[t], 0.96 + r() * 0.08));
      // 종이 얼룩
      g.circle(px + r() * T, py + r() * T, 8 + r() * 14).fill({ color: 0x8b6d3f, alpha: 0.04 + r() * 0.04 });
      if (t === 'plain') {
        for (let k = 0; k < 2; k++) {
          const gx = px + 6 + r() * (T - 12), gy = py + 10 + r() * (T - 16);
          g.moveTo(gx, gy).lineTo(gx - 2, gy - 5).moveTo(gx, gy).lineTo(gx + 2, gy - 6).stroke({ width: 1, color: 0x6b7a4a, alpha: 0.22 });
        }
      } else if (t === 'forest') {
        for (let k = 0; k < 4; k++) {
          const tx = px + 9 + r() * (T - 18), ty = py + 14 + r() * (T - 22);
          const s = 7 + r() * 4;
          g.moveTo(tx, ty).lineTo(tx, ty + s + 3).stroke({ width: 1.6, color: INK, alpha: 0.55 });
          g.circle(tx, ty - 1, s).fill({ color: 0x3f5a35, alpha: 0.55 });
          g.circle(tx - s * 0.4, ty - s * 0.5, s * 0.55).fill({ color: 0x5f7a4a, alpha: 0.5 });
        }
      } else if (t === 'hill') {
        g.moveTo(px + 4, py + T - 12).quadraticCurveTo(px + T / 2, py + 8, px + T - 4, py + T - 12).fill({ color: 0x9b7d4f, alpha: 0.18 });
        g.moveTo(px + 6, py + T - 12).quadraticCurveTo(px + T / 2, py + 10, px + T - 6, py + T - 12).stroke({ width: 2, color: 0x6b5233, alpha: 0.55 });
      } else if (t === 'mountain') {
        // 두 봉우리, 왼쪽은 먹을 진하게 (빛은 오른쪽 위)
        const peak = (bx: number, w: number, h: number, a: number) => {
          g.moveTo(bx - w, py + T - 6).lineTo(bx, py + T - 6 - h).lineTo(bx + w, py + T - 6).closePath().fill({ color: INK, alpha: a });
          g.moveTo(bx - w, py + T - 6).lineTo(bx, py + T - 6 - h).lineTo(bx - w * 0.2, py + T - 6).closePath().fill({ color: INK, alpha: a * 0.9 });
          g.moveTo(bx - w, py + T - 6).lineTo(bx, py + T - 6 - h).lineTo(bx + w, py + T - 6).stroke({ width: 1.4, color: INK, alpha: 0.6 });
        };
        peak(px + T * 0.62, 16, 30, 0.16);
        peak(px + T * 0.36, 17, 40, 0.24);
      } else if (t === 'river') {
        // 물가: 옆이 땅이면 둑을 그린다
        const bank = { width: 2, color: 0x5b7378, alpha: 0.5 };
        if (at(x, y - 1) && at(x, y - 1) !== 'river') g.moveTo(px, py + 2).lineTo(px + T, py + 2).stroke(bank);
        if (at(x, y + 1) && at(x, y + 1) !== 'river') g.moveTo(px, py + T - 2).lineTo(px + T, py + T - 2).stroke(bank);
        if (at(x - 1, y) && at(x - 1, y) !== 'river') g.moveTo(px + 2, py).lineTo(px + 2, py + T).stroke(bank);
        if (at(x + 1, y) && at(x + 1, y) !== 'river') g.moveTo(px + T - 2, py).lineTo(px + T - 2, py + T).stroke(bank);
        for (let k = 0; k < 3; k++) {
          const wy = py + 12 + k * 13, wx = px + 4 + r() * 10;
          g.moveTo(wx, wy).quadraticCurveTo(wx + 8, wy - 5, wx + 16, wy).quadraticCurveTo(wx + 24, wy + 5, wx + 32, wy).stroke({ width: 1.4, color: 0xf4f1e8, alpha: 0.7 });
        }
      } else if (t === 'castle' || t === 'keep') {
        // 돌벽돌
        for (let k = 0; k < 4; k++) {
          const ry = py + (k * T) / 4;
          g.moveTo(px, ry).lineTo(px + T, ry).stroke({ width: 1, color: INK, alpha: 0.16 });
          for (let m = 0; m < 3; m++) {
            const rx = px + ((m + (k % 2) * 0.5) * T) / 3;
            g.moveTo(rx, ry).lineTo(rx, ry + T / 4).stroke({ width: 1, color: INK, alpha: 0.12 });
          }
        }
      }
    }
  }
  // 칸 선
  for (let x = 0; x <= b.width; x++) g.moveTo(x * T, 0).lineTo(x * T, b.height * T);
  for (let y = 0; y <= b.height; y++) g.moveTo(0, y * T).lineTo(b.width * T, y * T);
  g.stroke({ width: 1, color: INK, alpha: 0.1 });
  // 성벽: 두꺼운 먹선 + 성가퀴
  const k = b.keep;
  const x0 = (k.x - 2) * T, y0 = (k.y - 2) * T, s = 4 * T;
  g.rect(x0, y0, s, s).stroke({ width: 6, color: 0x6f6458 }).stroke({ width: 2, color: INK, alpha: 0.7 });
  for (let i = 0; i < s; i += 13) {
    g.rect(x0 + i, y0 - 6, 7, 5).fill(0x8a7f72).rect(x0 + i, y0 + s + 1, 7, 5).fill(0x8a7f72);
    g.rect(x0 - 6, y0 + i, 5, 7).fill(0x8a7f72).rect(x0 + s + 1, y0 + i, 5, 7).fill(0x8a7f72);
  }
  // 본성: 궁궐 지붕
  const kx = k.x * T + T / 2, ky = k.y * T + T / 2;
  g.rect(kx - 12, ky - 4, 24, 14).fill(0xa8322d).stroke({ width: 1.2, color: INK });
  g.moveTo(kx - 20, ky - 3).quadraticCurveTo(kx, ky - 8, kx + 20, ky - 3).lineTo(kx + 13, ky - 13).lineTo(kx - 13, ky - 13).closePath().fill(0x3a332d);
  g.moveTo(kx - 13, ky - 13).lineTo(kx + 13, ky - 13).stroke({ width: 2, color: 0xc9a24a });
  g.rect(kx - 3, ky + 3, 6, 7).fill(INK);
  c.addChild(g);
  const label = new Text({ text: '본성', style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 12, fill: 0xa8322d }), resolution: 3 });
  label.anchor.set(0.5, 0);
  label.position.set(kx, ky + 11);
  c.addChild(label);
  return c;
}

/** 부대 하나를 그리는 패. 움직임 상태를 함께 들고 있다 */
interface Token {
  node: Container;
  body: Container; // 흔들림·돌진은 이 안쪽만 움직인다
  flag: Graphics;
  tx: number; ty: number; // 가야 할 곳 (픽셀)
  shake: number; // 남은 흔들림 시간
  lunge: { dx: number; dy: number; t: number } | null;
  fade: number; // 무너질 때 사라지는 정도
  phase: number;
}

interface Snap { troops: number; x: number; y: number; done: boolean; routed: boolean; side: string }

const WOOD = 0xd9b98a;
const WOOD_DARK = 0xb08a58;

function drawToken(t: Token, u: BattleUnit, col: number, selected: boolean) {
  const { body } = t;
  body.removeChildren().forEach((c) => c.destroy({ children: true }));
  const g = new Graphics();
  if (selected) g.circle(0, 0, 27).fill({ color: 0xfff3c4, alpha: 0.35 }).stroke({ width: 3, color: 0xfff3c4 });
  // 그림자
  g.ellipse(2, 18, 20, 6).fill({ color: INK, alpha: 0.35 });
  // 팔각 나무 패: 세력색 테두리
  const oct = (r: number) => {
    const pts: number[] = [];
    for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4; pts.push(Math.cos(a) * r, Math.sin(a) * r); }
    return pts;
  };
  g.poly(oct(21)).fill(col).stroke({ width: 1.6, color: INK });
  g.poly(oct(17)).fill(WOOD).stroke({ width: 1, color: WOOD_DARK });
  g.poly(oct(14)).stroke({ width: 1, color: WOOD_DARK, alpha: 0.6 });
  if (u.done) g.poly(oct(21)).fill({ color: 0x000000, alpha: 0.32 });
  // 병과 인장 (오른쪽 위)
  g.roundRect(10, -25, 16, 16, 2).fill(0xa8322d).stroke({ width: 1, color: INK });
  if (u.confused > 0) for (let k = 0; k < 3; k++) g.circle(-12 + k * 12, -28, 3.5).fill(0xf4d03f).stroke({ width: 1, color: INK });
  // 병력·사기 막대
  const w = 38;
  g.rect(-w / 2, 22, w, 4).fill({ color: INK, alpha: 0.55 });
  g.rect(-w / 2, 22, (w * u.troops) / u.maxTroops, 4).fill(0x6c9a5a);
  g.rect(-w / 2, 26, w, 3).fill({ color: INK, alpha: 0.55 });
  g.rect(-w / 2, 26, (w * u.morale) / 100, 3).fill(0xd6a33a);
  body.addChild(g);
  const label = u.name.slice(0, 3);
  const name = new Text({ text: label, style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 17, fill: INK }), resolution: 3 });
  name.anchor.set(0.5);
  name.scale.set(label.length >= 3 ? 0.64 : label.length === 2 ? 0.86 : 1.05);
  body.addChild(name);
  const tp = new Text({ text: UNIT_INFO[u.type].name.slice(0, 1), style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 12, fill: 0xfff4e6 }), resolution: 3 });
  tp.anchor.set(0.5);
  tp.position.set(18, -17);
  body.addChild(tp);
  // 깃발 (뒤쪽 왼편, 바람에 흔들린다)
  t.flag.clear();
  t.flag.moveTo(-16, -8).lineTo(-16, -38).stroke({ width: 1.6, color: INK });
  t.flag.moveTo(-16, -38).lineTo(-2, -35).lineTo(-4, -28).lineTo(-16, -27).closePath().fill(col).stroke({ width: 1, color: INK });
}

export function BattleView({ battle, colors, highlight, onTile }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<{ world: Container; over: Graphics; units: Container; fx: Container; app: Application } | null>(null);
  const tokensRef = useRef(new Map<string, Token>());
  const prevRef = useRef<{ snap: Map<string, Snap>; logLen: number; log0: string } | null>(null);
  const propsRef = useRef({ battle, colors, highlight, onTile });

  useEffect(() => {
    const host = hostRef.current!;
    let destroyed = false;
    const app = new Application();
    const tokens = tokensRef.current;
    (async () => {
      await app.init({ resizeTo: host, background: 0x2b2520, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
      if (destroyed) { app.destroy(true); return; }
      host.appendChild(app.canvas);
      const world = new Container();
      app.stage.addChild(world);
      // 지형은 한 장으로 구워 둔다
      const b0 = propsRef.current.battle;
      const terrain = drawTerrain(b0);
      const baked = RenderTexture.create({ width: b0.width * T, height: b0.height * T, resolution: 2 });
      app.renderer.render({ container: terrain, target: baked });
      terrain.destroy({ children: true });
      world.addChild(new Sprite(baked));
      const over = new Graphics();
      const units = new Container();
      units.sortableChildren = true;
      const fx = new Container();
      world.addChild(over, units, fx);
      world.eventMode = 'static';
      world.on('pointertap', (e) => {
        const p = world.toLocal(e.global);
        const x = Math.floor(p.x / T), y = Math.floor(p.y / T);
        const b = propsRef.current.battle;
        if (x >= 0 && y >= 0 && x < b.width && y < b.height) propsRef.current.onTile(x, y);
      });
      const fit = () => {
        const b = propsRef.current.battle;
        const s = Math.min(app.screen.width / (b.width * T + 24), app.screen.height / (b.height * T + 24));
        world.scale.set(s);
        world.position.set((app.screen.width - b.width * T * s) / 2, (app.screen.height - b.height * T * s) / 2);
      };
      fit();
      app.renderer.on('resize', fit);
      layersRef.current = { world, over, units, fx, app };

      // 움직임: 미끄러지는 이동, 돌진, 흔들림, 깃발 펄럭임
      app.ticker.add((tk: Ticker) => {
        const dt = tk.deltaTime;
        for (const [id, t] of tokens) {
          const k = 1 - Math.pow(0.82, dt);
          t.node.x += (t.tx - t.node.x) * k;
          t.node.y += (t.ty - t.node.y) * k;
          let ox = 0, oy = 0;
          if (t.lunge) {
            t.lunge.t += dt / 22;
            const p = t.lunge.t < 0.4 ? t.lunge.t / 0.4 : Math.max(0, 1 - (t.lunge.t - 0.4) / 0.6);
            ox += t.lunge.dx * p; oy += t.lunge.dy * p;
            if (t.lunge.t >= 1) t.lunge = null;
          }
          if (t.shake > 0) {
            t.shake -= dt;
            ox += Math.sin(t.shake * 2.2) * 4 * Math.min(1, t.shake / 10);
          }
          t.body.position.set(ox, oy);
          t.phase += dt * 0.08;
          t.flag.skew.y = Math.sin(t.phase) * 0.06;
          t.node.zIndex = t.node.y;
          if (t.fade > 0) {
            t.fade -= dt / 40;
            t.node.alpha = Math.max(0, t.fade);
            if (t.fade <= 0) { t.node.destroy({ children: true }); tokens.delete(id); }
          }
        }
        // 효과(피해 숫자·불꽃·화살)
        for (const f of [...fx.children]) {
          const d = f as Container & { life?: number; vy?: number; vx?: number };
          d.life = (d.life ?? 60) - dt;
          d.y += (d.vy ?? -0.6) * dt;
          d.x += (d.vx ?? 0) * dt;
          d.alpha = Math.min(1, d.life / 20);
          if (d.life <= 0) d.destroy({ children: true });
        }
      });
      draw();
    })();
    return () => {
      destroyed = true;
      layersRef.current = null;
      tokens.clear();
      prevRef.current = null;
      if (app.renderer) app.destroy(true, { children: true });
    };
  }, []);

  // 새 props를 넣고 다시 그린다 (렌더 중에는 ref를 건드리지 않는다)
  useEffect(() => { propsRef.current = { battle, colors, highlight, onTile }; draw(); });

  function floatText(text: string, x: number, y: number, color: number) {
    const L = layersRef.current!;
    const t = new Text({ text, style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 20, fill: color, stroke: { color: 0xf3e9d2, width: 4 } }), resolution: 3 });
    t.anchor.set(0.5);
    t.position.set(x, y);
    Object.assign(t, { life: 70, vy: -0.55 });
    L.fx.addChild(t);
  }

  function burst(x: number, y: number, fire: boolean) {
    const L = layersRef.current!;
    const r = rng(Math.floor(x * 31 + y * 17 + Date.now() % 1000));
    for (let i = 0; i < (fire ? 16 : 8); i++) {
      const g = new Graphics();
      if (fire) g.circle(0, 0, 3 + r() * 5).fill({ color: r() < 0.5 ? 0xe2572a : 0xf2b33d, alpha: 0.85 });
      else g.circle(0, 0, 1.5 + r() * 2.5).fill({ color: INK, alpha: 0.7 }); // 먹 튀기
      g.position.set(x + (r() - 0.5) * 30, y + (r() - 0.5) * 24);
      Object.assign(g, { life: 30 + r() * 30, vy: fire ? -0.5 - r() * 0.8 : (r() - 0.5) * 1.6, vx: (r() - 0.5) * (fire ? 0.6 : 1.6) });
      L.fx.addChild(g);
    }
  }

  function arrow(from: Token, to: Token) {
    const L = layersRef.current!;
    for (let i = 0; i < 5; i++) {
      const g = new Graphics();
      g.moveTo(-7, 0).lineTo(7, 0).stroke({ width: 1.5, color: INK });
      const dx = to.tx - from.tx, dy = to.ty - from.ty;
      g.rotation = Math.atan2(dy, dx);
      g.position.set(from.tx + (i - 2) * 4, from.ty - 10 + i * 3);
      const life = 22;
      Object.assign(g, { life, vx: dx / life, vy: dy / life });
      L.fx.addChild(g);
    }
  }

  function draw() {
    const L = layersRef.current;
    if (!L) return;
    const { battle: b, colors, highlight } = propsRef.current;
    L.over.clear();
    const box = (key: string, color: number, a: number, w: number) => {
      const [x, y] = key.split(',').map(Number);
      L.over.rect(x * T + 2, y * T + 2, T - 4, T - 4).fill({ color, alpha: a }).stroke({ width: w, color, alpha: 0.75 });
    };
    for (const key of highlight.move) box(key, 0x2e86c1, 0.2, 1.5);
    for (const key of highlight.attack) box(key, 0xa8322d, 0.25, 2.5);
    for (const key of highlight.special) box(key, 0x7d3c98, 0.25, 2.5);

    const tokens = tokensRef.current;
    const prev = prevRef.current;
    const newLines = prev ? b.log.slice(0, Math.max(0, b.log.indexOf(prev.log0) === -1 ? b.log.length - prev.logLen : b.log.indexOf(prev.log0))) : [];
    const fireHit = newLines.some((l) => l.includes('화계') && l.includes('피해'));

    for (const u of b.units) {
      let t = tokens.get(u.id);
      const px = u.x * T + T / 2, py = u.y * T + T / 2;
      if (u.routed) {
        if (t && t.fade === 0) { t.fade = 1; t.shake = 18; burst(t.tx, t.ty, false); }
        continue;
      }
      if (!t) {
        const node = new Container();
        const body = new Container();
        const flag = new Graphics();
        node.addChild(flag, body);
        node.position.set(px, py);
        L.units.addChild(node);
        t = { node, body, flag, tx: px, ty: py, shake: 0, lunge: null, fade: 0, phase: Math.random() * 6 };
        tokens.set(u.id, t);
      }
      t.tx = px; t.ty = py;
      drawToken(t, u, u.side === 'attack' ? colors.attack : colors.defend, u.id === highlight.selected);
    }

    // 지난 그림과 비교해 맞은 부대·친 부대를 찾아 연출한다
    if (prev) {
      for (const u of b.units) {
        const p = prev.snap.get(u.id);
        if (!p) continue;
        const loss = p.troops - u.troops;
        if (loss <= 0) continue;
        const t = tokens.get(u.id);
        if (!t) continue;
        t.shake = 22;
        floatText(`-${loss.toLocaleString()}`, t.tx, t.ty - 26, 0xa8322d);
        burst(t.tx, t.ty, fireHit);
        // 사거리 안의 적 중 이번에 행동을 마친 부대를 먼저, 없으면 가장 가까운 부대를 친 쪽으로 본다
        let best: { t: Token; score: number; archer: boolean } | null = null;
        for (const a of b.units) {
          if (a.side === u.side || a.routed) continue;
          const d = Math.abs(a.x - u.x) + Math.abs(a.y - u.y);
          const ta = tokens.get(a.id);
          if (!ta || d > UNIT_INFO[a.type].range) continue;
          const pa = prev.snap.get(a.id);
          const score = d - (pa && !pa.done && a.done ? 10 : 0);
          if (!best || score < best.score) best = { t: ta, score, archer: a.type === 'archer' && d > 1 };
        }
        if (best) {
          if (best.archer) arrow(best.t, t);
          else best.t.lunge = { dx: (t.tx - best.t.tx) * 0.35, dy: (t.ty - best.t.ty) * 0.35, t: 0 };
        }
      }
    }
    prevRef.current = {
      snap: new Map(b.units.map((u) => [u.id, { troops: u.troops, x: u.x, y: u.y, done: u.done, routed: u.routed, side: u.side }])),
      logLen: b.log.length, log0: b.log[0] ?? '',
    };
  }

  return <div ref={hostRef} className="map-host" />;
}

