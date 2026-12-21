import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { BattleState, Terrain } from '../battle/types';
import { UNIT_INFO } from '../battle/rules';

const T = 52; // 칸 크기
const INK = 0x2b2520;
const FONT = '"Noto Serif KR", "Nanum Myeongjo", serif';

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
  plain: 0xe9dcbc, forest: 0xc9d1a8, hill: 0xddc79b, mountain: 0xc8bda6, river: 0x9fb8bd, castle: 0xc9c2b4, keep: 0xb9ae9c,
};

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function drawTerrain(b: BattleState): Container {
  const c = new Container();
  const g = new Graphics();
  const r = rng(11);
  for (let y = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++) {
      const t = b.tiles[y * b.width + x];
      const px = x * T, py = y * T;
      g.rect(px, py, T, T).fill(TERRAIN_COLOR[t]);
      if (t === 'forest') {
        for (let k = 0; k < 3; k++) {
          const tx = px + 10 + r() * (T - 20), ty = py + 14 + r() * (T - 24);
          g.moveTo(tx, ty - 11).lineTo(tx - 7, ty + 4).lineTo(tx + 7, ty + 4).closePath().fill({ color: 0x4d6b3c, alpha: 0.75 });
          g.moveTo(tx, ty + 4).lineTo(tx, ty + 9).stroke({ width: 1.5, color: INK, alpha: 0.6 });
        }
      } else if (t === 'hill') {
        g.moveTo(px + 6, py + T - 14).quadraticCurveTo(px + T / 2, py + 10, px + T - 6, py + T - 14).stroke({ width: 2, color: 0x8b6d3f, alpha: 0.7 });
      } else if (t === 'mountain') {
        g.moveTo(px + 4, py + T - 8).lineTo(px + T / 2 - 4, py + 8).lineTo(px + T - 4, py + T - 8).closePath().fill({ color: INK, alpha: 0.28 }).stroke({ width: 1.5, color: INK, alpha: 0.6 });
      } else if (t === 'river') {
        for (let k = 0; k < 2; k++) g.moveTo(px + 6, py + 18 + k * 16).bezierCurveTo(px + 18, py + 12 + k * 16, px + 34, py + 24 + k * 16, px + T - 6, py + 18 + k * 16).stroke({ width: 1.5, color: 0x3d5a63, alpha: 0.6 });
      } else if (t === 'castle' || t === 'keep') {
        for (let k = 1; k < 4; k++) g.moveTo(px, py + (k * T) / 4).lineTo(px + T, py + (k * T) / 4).stroke({ width: 1, color: INK, alpha: 0.15 });
      }
    }
  }
  // 칸 선
  for (let x = 0; x <= b.width; x++) g.moveTo(x * T, 0).lineTo(x * T, b.height * T);
  for (let y = 0; y <= b.height; y++) g.moveTo(0, y * T).lineTo(b.width * T, y * T);
  g.stroke({ width: 1, color: INK, alpha: 0.12 });
  // 성벽 테두리와 본성 깃발
  const k = b.keep;
  g.rect((k.x - 2) * T, (k.y - 2) * T, 4 * T, 4 * T).stroke({ width: 4, color: INK, alpha: 0.55 });
  g.rect(k.x * T + 4, k.y * T + 4, T - 8, T - 8).stroke({ width: 2, color: 0xa8322d, alpha: 0.8 });
  c.addChild(g);
  const label = new Text({ text: '본성', style: new TextStyle({ fontFamily: FONT, fontSize: 11, fill: 0xa8322d, fontWeight: '700' }), resolution: 3 });
  label.position.set(k.x * T + 6, k.y * T + 5);
  c.addChild(label);
  return c;
}

export function BattleView({ battle, colors, highlight, onTile }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<{ world: Container; over: Graphics; units: Container; app: Application } | null>(null);
  const propsRef = useRef({ battle, colors, highlight, onTile });
  propsRef.current = { battle, colors, highlight, onTile };

  useEffect(() => {
    const host = hostRef.current!;
    let destroyed = false;
    const app = new Application();
    (async () => {
      await app.init({ resizeTo: host, background: 0x2b2520, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
      if (destroyed) { app.destroy(true); return; }
      host.appendChild(app.canvas);
      const world = new Container();
      app.stage.addChild(world);
      world.addChild(drawTerrain(propsRef.current.battle));
      const over = new Graphics();
      const units = new Container();
      world.addChild(over, units);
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
      layersRef.current = { world, over, units, app };
      draw();
    })();
    return () => {
      destroyed = true;
      layersRef.current = null;
      if (app.renderer) app.destroy(true, { children: true });
    };
  }, []);

  useEffect(() => { draw(); });

  function draw() {
    const L = layersRef.current;
    if (!L) return;
    const { battle: b, colors, highlight } = propsRef.current;
    L.over.clear();
    for (const key of highlight.move) {
      const [x, y] = key.split(',').map(Number);
      L.over.rect(x * T + 2, y * T + 2, T - 4, T - 4).fill({ color: 0x2e86c1, alpha: 0.22 }).stroke({ width: 1.5, color: 0x2e86c1, alpha: 0.6 });
    }
    for (const key of highlight.attack) {
      const [x, y] = key.split(',').map(Number);
      L.over.rect(x * T + 2, y * T + 2, T - 4, T - 4).fill({ color: 0xa8322d, alpha: 0.25 }).stroke({ width: 2.5, color: 0xa8322d });
    }
    for (const key of highlight.special) {
      const [x, y] = key.split(',').map(Number);
      L.over.rect(x * T + 2, y * T + 2, T - 4, T - 4).fill({ color: 0x7d3c98, alpha: 0.25 }).stroke({ width: 2.5, color: 0x7d3c98 });
    }
    L.units.removeChildren().forEach((c) => c.destroy({ children: true }));
    const nameStyle = new TextStyle({ fontFamily: FONT, fontSize: 17, fill: 0xffffff, fontWeight: '700' });
    const typeStyle = new TextStyle({ fontFamily: FONT, fontSize: 10, fill: INK, fontWeight: '700' });
    for (const u of b.units) {
      if (u.routed) continue;
      const node = new Container();
      node.position.set(u.x * T + T / 2, u.y * T + T / 2);
      const g = new Graphics();
      const col = u.side === 'attack' ? colors.attack : colors.defend;
      if (u.id === highlight.selected) g.circle(0, 0, 24).stroke({ width: 3, color: 0xfff3c4 });
      g.circle(1, 2, 19).fill({ color: INK, alpha: 0.35 });
      g.circle(0, 0, 19).fill(col).stroke({ width: 2, color: INK });
      if (u.done) g.circle(0, 0, 19).fill({ color: 0x000000, alpha: 0.35 });
      if (u.confused > 0) {
        for (let k = 0; k < 3; k++) g.circle(-12 + k * 12, -24, 3.5).fill(0xf4d03f).stroke({ width: 1, color: INK });
      }
      // 병력·사기 막대
      const w = 38;
      g.rect(-w / 2, 20, w, 4).fill({ color: INK, alpha: 0.5 });
      g.rect(-w / 2, 20, (w * u.troops) / u.maxTroops, 4).fill(0x6c9a5a);
      g.rect(-w / 2, 24, w, 3).fill({ color: INK, alpha: 0.5 });
      g.rect(-w / 2, 24, (w * u.morale) / 100, 3).fill(0xd6a33a);
      // 병종 표시
      g.roundRect(9, -23, 18, 14, 3).fill(0xf3e9d2).stroke({ width: 1, color: INK });
      node.addChild(g);
      const label = u.name.slice(0, 3);
      const name = new Text({ text: label, style: nameStyle, resolution: 3 });
      name.anchor.set(0.5);
      name.scale.set(label.length >= 3 ? 0.62 : label.length === 2 ? 0.82 : 1);
      node.addChild(name);
      const tp = new Text({ text: UNIT_INFO[u.type].name.slice(0, 1), style: typeStyle, resolution: 3 });
      tp.anchor.set(0.5);
      tp.position.set(18, -16);
      node.addChild(tp);
      L.units.addChild(node);
    }
  }

  return <div ref={hostRef} className="map-host" />;
}
