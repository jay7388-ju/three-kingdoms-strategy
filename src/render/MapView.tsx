import { useEffect, useRef, useState } from 'react';
import {
  Application, Assets, BlurFilter, Container, FederatedPointerEvent, Graphics, Rectangle, RenderTexture, Sprite, Text, TextStyle, Texture, TilingSprite,
} from 'pixi.js';
import { cityLevel } from '../game/cityLevel';
import { viewOrder } from '../game/attackOrder';
import { isRuler, playerForce, seasonOf, type GameState } from '../game/state';
import { getSettings, onSettings } from '../audio/sound';
import { SEASON_TINT, castleSize, drawCastle, AI_TAG_W, directScale, drawOwnGround, drawOwnPlate, drawRipple, drawRoad, edgeMaskCanvas, fogCanvas, landShape, cutToLand, territoryCanvases, makeWeather, stepWeather, type Weather } from './mapArt';
import { OwnTextures } from './ownTextures';
import { COAST, ISLANDS, LAKES, MOUNTAINS, REGIONS, RIVERS, STREAMS, WORLD_H, WORLD_W, project } from '../data/geography';

const PAPER = '#efe3c8';
const INK = 0x2b2520;
const SEA = 0x9fb3ad;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.4;
const PHONE_ZOOM = 0.74; // 좁은 화면은 도시 이름이 읽히는 크기로 시작한다 (오므리면 전체가 보인다)
/** 성 안이나 전투에 다녀와도 보던 자리 그대로. 판이 바뀌면(game이 다르면) 처음부터 */
let lastView: { game: string; scale: number; x: number; y: number } | null = null;
const gameKey = (s: GameState) => `${s.scenarioId} ${playerForce(s).id}`;
const FONT = '"Noto Serif KR", "Nanum Myeongjo", serif';

interface Props {
  state: GameState;
  selectedCityId: string | null;
  onSelectCity: (id: string | null) => void;
  onEnterCity?: (id: string) => void; // 같은 도시를 두 번 누르면 (성 안으로)
}

/** 병력 표시: 12,345 → 1.2만 */
const troopLabel = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(1)}만` : n.toLocaleString());

/** 늘 같은 그림이 나오도록 씨앗이 있는 난수 */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** 종이 질감: 얼룩과 섬유 무늬를 캔버스로 한 번 그린다 */
function paperCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = WORLD_W;
  c.height = WORLD_H;
  const g = c.getContext('2d')!;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, WORLD_W, WORLD_H);
  const r = rng(7);
  for (let i = 0; i < 260; i++) {
    const x = r() * WORLD_W, y = r() * WORLD_H, s = 30 + r() * 160;
    const grad = g.createRadialGradient(x, y, 0, x, y, s);
    grad.addColorStop(0, `rgba(120,95,60,${0.025 + r() * 0.035})`);
    grad.addColorStop(1, 'rgba(120,95,60,0)');
    g.fillStyle = grad;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(80,60,40,${r() * 0.08})`;
    g.fillRect(r() * WORLD_W, r() * WORLD_H, 1 + r() * 2, 1);
  }
  const v = g.createRadialGradient(WORLD_W / 2, WORLD_H / 2, WORLD_H * 0.35, WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.75);
  v.addColorStop(0, 'rgba(60,40,20,0)');
  v.addColorStop(1, 'rgba(60,40,20,0.28)');
  g.fillStyle = v;
  g.fillRect(0, 0, WORLD_W, WORLD_H);
  return c;
}

/** 땅 모양 다각형 (해안선 + 지도 서쪽 가장자리) */
function landPolygon(): number[] {
  const pts = COAST.map(([lo, la]) => project(lo, la)).flat();
  pts.push(-50, WORLD_H + 50, -50, -50);
  return pts;
}

/** 수묵화 지도의 땅 모양 그림 */
function inkLand(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = WORLD_W; c.height = WORLD_H;
  const g = c.getContext('2d')!, pts = landPolygon();
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.fill();
  return c;
}

/** 이름표 후보 자리 (도시 중심 기준). ax는 글자 가로 기준점 */
const LABEL_SPOTS = [
  { x: 0, y: 14, ax: 0.5 },   // 아래
  { x: 18, y: -16, ax: 0 },   // 오른쪽
  { x: -18, y: -16, ax: 1 },  // 왼쪽
  { x: 0, y: -62, ax: 0.5 },  // 위
];
let spotCache: { key: string; spots: Map<string, (typeof LABEL_SPOTS)[number]> } | null = null;
/** 큰 도시부터 차례로, 성 그림·먼저 놓인 이름표와 겹치지 않는 첫 자리를 고른다 (도시 위치는 바뀌지 않으니 한 번만) */
function labelSpots(cities: GameState['cities']) {
  const key = cities.map((c) => c.id).join(',');
  if (spotCache?.key === key) return spotCache.spots;
  type Box = [number, number, number, number];
  const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const taken: Box[] = cities.map((c) => [c.x - 15, c.y - 20, c.x + 15, c.y + 12]);
  const boxOf = (c: GameState['cities'][number], sp: (typeof LABEL_SPOTS)[number]): Box => {
    const w = Math.max(c.name.length * 17, 46) + 8, h = 40; // 병력 숫자(“2.0만”)와 글자 테두리까지
    const x0 = c.x + sp.x - w * sp.ax;
    return [x0, c.y + sp.y, x0 + w, c.y + sp.y + h];
  };
  const spots = new Map<string, (typeof LABEL_SPOTS)[number]>();
  for (const c of [...cities].sort((a, b) => b.population - a.population)) {
    const sp = LABEL_SPOTS.find((s) => !taken.some((b) => hit(b, boxOf(c, s)))) ?? LABEL_SPOTS[0];
    spots.set(c.id, sp);
    taken.push(boxOf(c, sp));
  }
  spotCache = { key, spots };
  return spots;
}

/** 최근 전투를 지도에 그린다: 출발 도시에서 휘어 들어가는 화살표 + 목표 성 앞의 교전 표시 */
function drawWars(g: Graphics, state: GameState) {
  g.clear();
  const byId = new Map(state.cities.map((c) => [c.id, c]));
  for (const w of (state.wars ?? []).filter((x) => x.turn >= state.monthsPlayed - 1)) {
    const a = byId.get(w.fromCityId), b = byId.get(w.cityId);
    if (!a || !b) continue;
    const col = parseInt((state.forces.find((f) => f.id === w.attackerForceId)?.color ?? '#7a6a52').slice(1), 16);
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const sx = a.x + ux * 20, sy = a.y + uy * 20;           // 출발 성에서 조금 떨어져서
    const stop = w.captured ? len - 30 : Math.min(len * 0.62, len - 34); // 격퇴되면 성에 닿지 못한다
    const ex = a.x + ux * stop, ey = a.y + uy * stop;
    const cx = (sx + ex) / 2 - uy * len * 0.16, cy = (sy + ey) / 2 + ux * len * 0.16; // 살짝 휜 길
    for (const [wid, color, alpha] of [[9, INK, 0.35], [5.5, col, 0.95]] as const) {
      g.moveTo(sx, sy).quadraticCurveTo(cx, cy, ex, ey).stroke({ width: wid, color, alpha, cap: 'round' });
    }
    // 화살촉: 곡선 끝의 방향으로
    const tx = ex - cx, ty = ey - cy, tl = Math.hypot(tx, ty) || 1;
    const hx = tx / tl, hy = ty / tl;
    const tip: [number, number] = [ex + hx * 10, ey + hy * 10];
    const l: [number, number] = [ex - hx * 6 - hy * 9, ey - hy * 6 + hx * 9];
    const r: [number, number] = [ex - hx * 6 + hy * 9, ey - hy * 6 - hx * 9];
    g.poly([...tip, ...l, ...r]).fill({ color: col }).stroke({ width: 2, color: INK, alpha: 0.6 });
    if (w.captured) {
      // 함락: 성 둘레에 붉은 불길 테
      g.circle(b.x, b.y - 4, 24).stroke({ width: 3, color: 0xc0392b, alpha: 0.85 });
      for (let i = 0; i < 8; i++) {
        const t = (i / 8) * Math.PI * 2;
        g.moveTo(b.x + Math.cos(t) * 24, b.y - 4 + Math.sin(t) * 24).lineTo(b.x + Math.cos(t) * 31, b.y - 4 + Math.sin(t) * 31)
          .stroke({ width: 2.5, color: 0xe67e22, alpha: 0.9, cap: 'round' });
      }
    } else {
      // 격퇴: 화살 끝에 막힌 가로줄(방패)
      g.moveTo(tip[0] - hy * 11, tip[1] + hx * 11).lineTo(tip[0] + hy * 11, tip[1] - hx * 11).stroke({ width: 4, color: INK, alpha: 0.75, cap: 'round' });
    }
    // 교전 표시: 엇갈린 두 칼
    const mx = w.captured ? b.x + 22 : tip[0] + hx * 4, my = w.captured ? b.y - 30 : tip[1] + hy * 4;
    g.circle(mx, my, 10).fill({ color: 0xfff6dc, alpha: 0.92 }).stroke({ width: 1.5, color: INK, alpha: 0.8 });
    g.moveTo(mx - 6, my - 6).lineTo(mx + 6, my + 6).moveTo(mx + 6, my - 6).lineTo(mx - 6, my + 6).stroke({ width: 2.2, color: 0xa8322d, cap: 'round' });
  }
}

/** 내 도시의 공격 지시: 노리는 도시로 뻗은 붉은 점선 화살표 */
function drawOrders(g: Graphics, state: GameState) {
  const me = playerForce(state).id;
  for (const a of state.cities) {
    const b = a.forceId === me && a.attackOrder ? viewOrder(state, a, a.attackOrder).target : null;
    if (!b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
    const end = len - 30;
    for (const [wid, color] of [[6, 0xfff6dc], [3, 0xa8322d]] as const) {
      for (let d = 24; d < end - 6; d += 12) g.moveTo(a.x + ux * d, a.y + uy * d).lineTo(a.x + ux * Math.min(d + 6, end), a.y + uy * Math.min(d + 6, end)).stroke({ width: wid, color, cap: 'round' });
    }
    const ex = a.x + ux * end, ey = a.y + uy * end;
    g.poly([ex + ux * 9, ey + uy * 9, ex - uy * 7, ey + ux * 7, ex + uy * 7, ey - ux * 7]).fill({ color: 0xa8322d }).stroke({ width: 1.5, color: 0xfff6dc });
  }
}

/** 실제 지형 지도: 고도 데이터로 구운 그림 위에 종이결을 엷게 얹고 강·호수만 그린다 */
function buildRealTerrain(relief: Texture, paperTex: Texture, water = true): Container {
  const terrain = new Container();
  const base = new Sprite(relief);
  base.setSize(WORLD_W, WORLD_H);
  const paper = new Sprite(paperTex);
  paper.blendMode = 'multiply';
  paper.alpha = water ? 0.18 : 0.08;
  terrain.addChild(base, paper);
  // 그림 지도는 강·호수가 그림에 이미 있다
  if (water) drawWater(terrain, true);
  return terrain;
}

function buildTerrain(paperTex: Texture): Container {
  const terrain = new Container();
  terrain.addChild(new Sprite(paperTex));

  // 바다: 땅 바깥을 엷은 먹빛 청록으로
  const sea = new Graphics().rect(-50, -50, WORLD_W + 100, WORLD_H + 100).fill({ color: SEA, alpha: 0.35 });
  // 바다 위에 땅 모양으로 자른 종이를 다시 덮는다
  const land = new Sprite(paperTex);
  const landMask = new Graphics().poly(landPolygon()).fill(0xffffff);
  land.mask = landMask;
  terrain.addChild(sea, land, landMask);

  // 섬: 종이색으로 칠하고 먹선을 두른다
  for (const isl of ISLANDS) {
    const pts = isl.map(([lo, la]) => project(lo, la)).flat();
    terrain.addChild(new Graphics().poly(pts).fill({ color: 0xe8dcc0 }).stroke({ width: 2, color: INK, alpha: 0.6 }));
  }

  // 땅빛: 지역마다 크게 번진 엷은 색 (땅 모양으로 자른다)
  const tint = new Container();
  for (const r of REGIONS) {
    const pts = r.points.map(([lo, la]) => project(lo, la)).flat();
    tint.addChild(new Graphics().poly(pts).fill({ color: r.color, alpha: r.alpha }));
  }
  tint.filters = [new BlurFilter({ strength: 28, quality: 3 })];
  const tintMask = new Graphics().poly(landPolygon()).fill(0xffffff);
  tint.mask = tintMask;
  terrain.addChild(tint, tintMask);

  // 해안선: 번진 먹선 + 또렷한 먹선
  const coastPts = COAST.map(([lo, la]) => project(lo, la)).flat();
  const coastBlur = new Graphics().poly(coastPts, false).stroke({ width: 10, color: INK, alpha: 0.18 });
  coastBlur.filters = [new BlurFilter({ strength: 6 })];
  const coast = new Graphics().poly(coastPts, false).stroke({ width: 2, color: INK, alpha: 0.7 });
  terrain.addChild(coastBlur, coast);

  drawWater(terrain, false);

  // 산: 붓으로 찍은 봉우리
  const r = rng(42);
  const peaks = new Graphics();
  for (const m of MOUNTAINS) {
    const pts = m.points.map(([lo, la]) => project(lo, la));
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 18);
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const x = x1 + (x2 - x1) * t + (r() - 0.5) * 14;
        const y = y1 + (y2 - y1) * t + (r() - 0.5) * 14;
        const h = 12 + r() * 14, w = 10 + r() * 10;
        peaks.moveTo(x - w, y).quadraticCurveTo(x - w * 0.3, y - h * 0.6, x, y - h).quadraticCurveTo(x + w * 0.4, y - h * 0.5, x + w, y)
          .fill({ color: INK, alpha: 0.1 + r() * 0.12 });
        peaks.moveTo(x - w * 0.8, y).quadraticCurveTo(x - w * 0.3, y - h * 0.55, x, y - h).stroke({ width: 1.5, color: INK, alpha: 0.45 });
      }
    }
  }
  terrain.addChild(peaks);
  return terrain;
}

/** 지류·호수·강 (real이면 실제 지형 위에 어울리게 물빛을 더 맑게) */
function drawWater(terrain: Container, real: boolean) {
  const water = real ? 0x3f6f86 : 0x3d5a63;
  // 지류: 가는 선 (실제 지형에는 고도로 계산한 물길이 이미 그려져 있다)
  if (!real) for (const st of STREAMS) {
    const pts = st.points.map(([lo, la]) => project(lo, la)).flat();
    terrain.addChild(new Graphics().poly(pts, false).stroke({ width: real ? 1.3 : 1.6, color: water, alpha: real ? 0.6 : 0.5, cap: 'round', join: 'round' }));
  }
  // 호수: 물빛 번짐 + 먹선
  const halo = real ? { stroke: { color: 0xf3ecd8, width: 3, join: 'round' as const } } : {};
  const lakeLabel = new TextStyle({ fontFamily: FONT, fontSize: 12, fill: 0x2f5566, fontStyle: 'italic', ...halo });
  for (const l of LAKES) {
    const [cx, cy] = project(l.lon, l.lat);
    const rx = l.rx * 55, ry = l.ry * 55;
    const wash = new Graphics().ellipse(cx, cy, rx + 4, ry + 4).fill({ color: 0x4f6f78, alpha: 0.25 });
    wash.filters = [new BlurFilter({ strength: 4 })];
    const body = new Graphics().ellipse(cx, cy, rx, ry).fill({ color: real ? 0x7fa3b0 : SEA, alpha: real ? 0.9 : 0.75 }).stroke({ width: 1.5, color: water, alpha: 0.7 });
    const label = new Text({ text: l.name, style: lakeLabel, resolution: 2 });
    label.anchor.set(0.5, 0);
    label.position.set(cx, cy + ry + 2);
    label.alpha = 0.75;
    // 실제 지형에는 호수 윤곽이 이미 그려져 있어 이름만 얹는다
    terrain.addChild(...(real ? [label] : [wash, body, label]));
  }

  // 강
  const riverLabel = new TextStyle({ fontFamily: FONT, fontSize: 15, fill: 0x2f5566, fontStyle: 'italic', ...halo });
  for (const river of RIVERS) {
    const pts = river.points.map(([lo, la]) => project(lo, la)).flat();
    const wash = new Graphics().poly(pts, false).stroke({ width: river.width * 3, color: 0x4f6f78, alpha: 0.2, cap: 'round', join: 'round' });
    wash.filters = [new BlurFilter({ strength: 4 })];
    const line = new Graphics().poly(pts, false).stroke({ width: river.width * (real ? 0.5 : 0.6), color: water, alpha: real ? 0.85 : 0.75, cap: 'round', join: 'round' });
    const mid = river.points[Math.floor(river.points.length / 2)];
    const [lx, ly] = project(mid[0], mid[1]);
    const label = new Text({ text: river.name, style: riverLabel, resolution: 2 });
    label.position.set(lx + 8, ly + 6);
    label.alpha = 0.8;
    terrain.addChild(...(real ? [label] : [wash, line, label]));
  }
}

/** 전략 지도. 종이 바탕의 수묵화풍 지형 위에 세력 영역, 도로, 도시를 그린다. */
export function MapView({ state, selectedCityId, onSelectCity, onEnterCity }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<{ territory: Container; land: HTMLCanvasElement; own: OwnTextures; roads: Graphics; cities: Container; tint: Graphics; wars: Graphics; camera: Container } | null>(null);
  // 직접 다스리는 성: 확대 정도에 맞춰 크기를 바꾸는 것들과, 퍼져 나가는 금빛 물결
  const directRef = useRef<{ nodes: Container[]; ripples: Graphics[] }>({ nodes: [], ripples: [] });
  const territoryKey = useRef('');
  const propsRef = useRef({ state, selectedCityId, onSelectCity, onEnterCity });
  const lastTap = useRef<{ id: string; t: number } | null>(null);
  const draggedRef = useRef(false);
  const revealRef = useRef<((c: { x: number; y: number }) => void) | null>(null);
  // 지도 방식(실제 지형/수묵화)이 바뀌면 지도를 새로 만든다
  const [mapMode, setMapMode] = useState(getSettings().map);
  useEffect(() => onSettings((st) => setMapMode(st.map)), []);

  useEffect(() => {
    const host = hostRef.current!;
    let destroyed = false;
    const app = new Application();
    const own = new OwnTextures();
    let offSettings = () => {}, remember = () => {};
    (async () => {
      await app.init({ resizeTo: host, background: 0x7d8c86, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
      if (destroyed) { app.destroy(true); return; }
      host.appendChild(app.canvas);

      const camera = new Container();
      app.stage.addChild(camera);
      // 실제 지형 그림은 파일로 받아 온다 (못 받으면 수묵화 지도로)
      let relief: Texture | null = null, landTex: Texture | null = null;
      if (mapMode === 'real' || mapMode === 'art') {
        try {
          [relief, landTex] = await Promise.all([Assets.load<Texture>({ src: `${import.meta.env.BASE_URL}map/${mapMode === 'art' ? 'art.webp' : 'terrain.jpg'}`, data: { autoGenerateMipmaps: true } }), Assets.load<Texture>(`${import.meta.env.BASE_URL}map/land.png`)]);
        } catch { relief = null; landTex = null; }
        if (destroyed) return;
      }
      let bake = () => {};
      if (relief) {
        // 실제 지형은 그림 자체가 2배 해상도라 굽지 않고 그대로 쓴다 (굽으면 흐려진다)
        camera.addChild(buildRealTerrain(relief, own.from(paperCanvas()), mapMode === 'real'));
      } else {
        // 지형은 바뀌지 않으니 한 장의 그림으로 구워 둔다 (번짐 필터를 매 프레임 다시 계산하지 않게)
        const baked = own.add(RenderTexture.create({ width: WORLD_W, height: WORLD_H, resolution: 1.5 }));
        bake = () => {
          const paper = own.from(paperCanvas()), terrainLayer = buildTerrain(paper);
          app.renderer.render({ container: terrainLayer, target: baked });
          terrainLayer.destroy({ children: true }); // 구운 그림 밖(종이 바깥)으로 삐져나간 해안선·섬은 저절로 잘린다
          paper.destroy(true);
        };
        bake();
        camera.addChild(new Sprite(baked));
      }

      // 계절 빛: 지형 위에 곱하기로 얹는다
      const tint = new Graphics();
      tint.blendMode = 'multiply';
      const territory = new Container();
      const land = landTex ? landShape(landTex.source.resource as CanvasImageSource) : inkLand();
      const roads = new Graphics();
      const cities = new Container();
      const wars = new Graphics();
      camera.addChild(tint, territory, roads, wars, cities);
      territoryKey.current = '';
      layersRef.current = { territory, land, own, roads, cities, tint, wars, camera };

      // 화면 가장자리에 천천히 흘러가는 안개 (지도와 함께 움직이지 않고 화면에 붙어 있다)
      const fog = new TilingSprite({ texture: own.from(fogCanvas()), width: app.screen.width, height: app.screen.height });
      fog.alpha = 0.85;
      const fogMask = new Sprite(own.from(edgeMaskCanvas(app.screen.width, app.screen.height)));
      fog.mask = fogMask;
      fog.eventMode = 'none';
      app.stage.addChild(fog, fogMask);
      const fitFog = () => {
        fog.width = app.screen.width; fog.height = app.screen.height;
        const old = fogMask.texture;
        fogMask.texture = own.from(edgeMaskCanvas(app.screen.width, app.screen.height));
        old.destroy(true);
      };
      // 계절 날씨 (화면 효과 '낮음'이면 안개와 함께 끈다)
      const weatherLayer = new Container();
      weatherLayer.eventMode = 'none';
      app.stage.addChild(weatherLayer);
      let weather: Weather | null = null;
      let time = 0;
      const applyFx = () => { const on = getSettings().fx === 'high'; fog.visible = on; weatherLayer.visible = on; };
      applyFx();
      offSettings = onSettings(applyFx);
      app.ticker.add((t) => {
        const { nodes, ripples } = directRef.current;
        const k = directScale(camera.scale.x);
        if (nodes.length && nodes[0].scale.x !== k) for (const n of nodes) n.scale.set(k);
        for (const r of ripples) r.visible = fog.visible;
        if (!fog.visible) return;
        time += t.deltaTime;
        const wave = (time % 110) / 110;
        for (const r of ripples) { r.scale.set(1 + wave * 0.75); r.alpha = (1 - wave) * 0.9; }
        fog.tilePosition.x += 0.12 * t.deltaTime; fog.tilePosition.y += 0.04 * t.deltaTime;
        const season = seasonOf(propsRef.current.state.month);
        if (!weather || weather.season !== season) weather = makeWeather(weatherLayer, season, app.screen.width, app.screen.height);
        stepWeather(weather, t.deltaTime, app.screen.width, app.screen.height, time);
      });

      // 가장 작게 줄여도 종이가 화면을 가득 채운다 (가장자리 빈 곳이 보이지 않게)
      const minZoom = () => Math.max(MIN_ZOOM, app.screen.width / WORLD_W, app.screen.height / WORLD_H);
      const fit = app.screen.width < 700 ? Math.max(minZoom(), PHONE_ZOOM) : minZoom();
      camera.scale.set(fit);
      camera.position.set((app.screen.width - WORLD_W * fit) / 2, (app.screen.height - WORLD_H * fit) / 2);

      const clamp = () => {
        if (camera.scale.x < minZoom()) camera.scale.set(minZoom());
        const s = camera.scale.x, w = app.screen.width, h = app.screen.height;
        const minX = Math.min(0, w - WORLD_W * s), maxX = Math.max(0, w - WORLD_W * s);
        const minY = Math.min(0, h - WORLD_H * s), maxY = Math.max(0, h - WORLD_H * s);
        camera.x = Math.min(maxX, Math.max(minX, camera.x));
        camera.y = Math.min(maxY, Math.max(minY, camera.y));
      };

      // 화면이 좁아 지도가 다 보이지 않으면 내 성들이 가운데 오게 시작한다
      const { cities: all } = propsRef.current.state, held = all.filter((c) => c.forceId === playerForce(propsRef.current.state).id);
      if (held.length) {
        const mid = (pick: (c: (typeof held)[number]) => number) => held.reduce((a, c) => a + pick(c), 0) / held.length;
        camera.position.set(app.screen.width / 2 - mid((c) => c.x) * fit, app.screen.height / 2 - mid((c) => c.y) * fit);
        clamp();
      }

      // 보던 자리가 있으면 그리로 (x·y는 화면 가운데의 지도 좌표)
      const showAt = (x: number, y: number) => {
        camera.position.set(app.screen.width / 2 - x * camera.scale.x, app.screen.height / 2 - y * camera.scale.x);
        clamp();
      };
      if (lastView?.game === gameKey(propsRef.current.state)) {
        camera.scale.set(lastView.scale);
        showAt(lastView.x, lastView.y);
      }
      // 조언을 눌러 고른 도시처럼 화면 밖에 있으면 보이는 곳으로 옮긴다
      revealRef.current = (c) => {
        const s = camera.scale.x, x = camera.x + c.x * s, y = camera.y + c.y * s, m = 24;
        if (x < m || y < m || x > app.screen.width - m || y > app.screen.height - m) showAt(c.x, c.y);
      };
      const picked = propsRef.current.state.cities.find((c) => c.id === propsRef.current.selectedCityId);
      if (picked) revealRef.current(picked);
      remember = () => {
        const s = camera.scale.x;
        lastView = { game: gameKey(propsRef.current.state), scale: s, x: (app.screen.width / 2 - camera.x) / s, y: (app.screen.height / 2 - camera.y) / s };
      };

      app.renderer.on('resize', () => { clamp(); fitFog(); }); // 창 크기가 바뀌어도 빈 곳이 보이지 않게
      // 휴대폰이 뒤에 둔 게임의 그래픽 메모리를 비웠다가 되살리면, 구워 둔 지형은 저절로 돌아오지 않는다
      // (resetState: Pixi가 예전 그래픽의 자리를 기억해 이름 하나가 검게 나오는 것을 막는다)
      app.canvas.addEventListener('webglcontextrestored', () => { app.renderer.resetState(); bake(); draw(); });

      // 드래그로 이동
      app.stage.eventMode = 'static';
      app.stage.hitArea = new Rectangle(0, 0, 100000, 100000);
      let drag: { x: number; y: number; cx: number; cy: number } | null = null;
      app.stage.on('pointerdown', (e: FederatedPointerEvent) => {
        drag = { x: e.global.x, y: e.global.y, cx: camera.x, cy: camera.y };
        draggedRef.current = false;
      });
      // 두 손가락으로 벌리고 오므려 확대·축소 (휴대폰·태블릿)
      const touches = new Map<number, { x: number; y: number }>();
      let pinch: { d: number; scale: number } | null = null;
      const local = (ev: PointerEvent) => { const r = app.canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
      app.canvas.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType !== 'touch') return;
        touches.set(ev.pointerId, local(ev));
        if (touches.size === 2) {
          const [a, b] = [...touches.values()];
          pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), scale: camera.scale.x };
          drag = null;
          draggedRef.current = true; // 두 손가락 동작은 도시 고르기로 치지 않는다
        }
      });
      app.canvas.addEventListener('pointermove', (ev) => {
        if (!touches.has(ev.pointerId)) return;
        touches.set(ev.pointerId, local(ev));
        if (!pinch || touches.size < 2) return;
        const [a, b] = [...touches.values()];
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const old = camera.scale.x;
        const next = Math.min(MAX_ZOOM, Math.max(minZoom(), pinch.scale * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d))));
        const wx = (mx - camera.x) / old, wy = (my - camera.y) / old;
        camera.scale.set(next);
        camera.position.set(mx - wx * next, my - wy * next);
        clamp();
      });
      const lift = (ev: PointerEvent) => { touches.delete(ev.pointerId); if (touches.size < 2) pinch = null; };
      app.canvas.addEventListener('pointerup', lift);
      app.canvas.addEventListener('pointercancel', lift);
      app.stage.on('globalpointermove', (e: FederatedPointerEvent) => {
        if (!drag || pinch) return;
        const dx = e.global.x - drag.x, dy = e.global.y - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) draggedRef.current = true;
        if (draggedRef.current) {
          camera.position.set(drag.cx + dx, drag.cy + dy);
          clamp();
        }
      });
      const end = () => { drag = null; };
      app.stage.on('pointerup', end);
      app.stage.on('pointerupoutside', end);
      app.stage.on('pointertap', (e: FederatedPointerEvent) => {
        if (e.target === app.stage && !draggedRef.current) propsRef.current.onSelectCity(null);
      });

      // 휠로 확대·축소 (마우스 위치 기준)
      app.canvas.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const rect = app.canvas.getBoundingClientRect();
        const mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
        const old = camera.scale.x;
        const next = Math.min(MAX_ZOOM, Math.max(minZoom(), old * Math.exp(-ev.deltaY * 0.0015)));
        const wx = (mx - camera.x) / old, wy = (my - camera.y) / old;
        camera.scale.set(next);
        camera.position.set(mx - wx * next, my - wy * next);
        clamp();
      }, { passive: false });

      draw();
    })();
    return () => {
      destroyed = true;
      remember();
      revealRef.current = null;
      offSettings();
      layersRef.current = null;
      directRef.current = { nodes: [], ripples: [] };
      if (app.renderer) app.destroy(true, { children: true });
      own.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMode]);

  // 새 props를 넣고 다시 그린다 (렌더 중에는 ref를 건드리지 않는다)
  useEffect(() => { propsRef.current = { state, selectedCityId, onSelectCity, onEnterCity }; draw(); });
  useEffect(() => {
    const c = propsRef.current.state.cities.find((x) => x.id === selectedCityId);
    if (c) revealRef.current?.(c);
  }, [selectedCityId]);

  function draw() {
    const layers = layersRef.current;
    if (!layers) return;
    const { state, selectedCityId } = propsRef.current;
    const colorOf = (forceId: string | null) => {
      const f = state.forces.find((x) => x.id === forceId);
      return f ? parseInt(f.color.slice(1), 16) : null;
    };

    // 계절 빛
    const season = SEASON_TINT[seasonOf(state.month)] ?? SEASON_TINT['봄'];
    layers.tint.clear().rect(0, 0, WORLD_W, WORLD_H).fill(season);

    // 세력 영역: 도시마다 가까운 땅을 나눠 수채화처럼 번지게 칠하고, 경계는 붓 점선. 소유가 바뀔 때만 다시 그린다
    const key = state.cities.map((c) => c.forceId ?? '-').join(',');
    if (key !== territoryKey.current) {
      territoryKey.current = key;
      const colorHex = (id: string | null) => state.forces.find((f) => f.id === id)?.color ?? null;
      const { fill, line, scale } = territoryCanvases(state.cities, colorHex);
      layers.territory.removeChildren().forEach((c) => c.destroy({ texture: true, textureSource: true }));
      // 번짐은 캔버스에서 미리 흐린다 (Pixi 필터+캐시는 큰 영역을 네모나게 잘라 먹었다)
      const soft = document.createElement('canvas');
      soft.width = fill.width; soft.height = fill.height;
      const sg = soft.getContext('2d')!;
      sg.filter = `blur(${Math.round(16 / scale)}px)`;
      sg.drawImage(fill, 0, 0);
      const wash = new Sprite(layers.own.from(cutToLand(soft, layers.land)));
      wash.alpha = getSettings().map !== 'ink' ? 0.2 : 0.26;
      layers.territory.addChild(wash, new Sprite(layers.own.from(cutToLand(line, layers.land))));
    }

    // 도로: 살짝 휘어진 붓 점선. 같은 세력 도시끼리는 그 세력색
    const byId = new Map(state.cities.map((c) => [c.id, c]));
    layers.roads.clear();
    for (const c of state.cities) {
      for (const n of c.neighbors) {
        if (c.id > n) continue;
        const o = byId.get(n)!;
        const same = c.forceId && c.forceId === o.forceId ? colorOf(c.forceId) : null;
        drawRoad(layers.roads, c, o, same ?? 0x6b5a48, same ? 0.6 : 0.38);
      }
    }

    // 전황: 최근 싸움마다 공격 화살표(공격 세력색), 성 앞에 교전 표시 (함락이면 붉은 불꽃 테, 격퇴면 꺾인 화살)
    drawWars(layers.wars, state);
    drawOrders(layers.wars, state);

    // 도시
    layers.cities.removeChildren().forEach((c) => c.destroy({ children: true }));
    const label = new TextStyle({
      fontFamily: FONT, fontSize: 15, fill: INK, fontWeight: '700',
      stroke: { color: 0xf3e9d2, width: 4, join: 'round' },
    });
    const small = new TextStyle({
      fontFamily: FONT, fontSize: 13, fill: 0x4a3a2c, fontWeight: '600',
      stroke: { color: 0xf3e9d2, width: 4, join: 'round' },
    });
    // 내 성의 명패 글씨. 직접 다스리는 성은 금빛 명패에 먹 글씨, 맡긴 성은 세력색 명패에 흰 글씨와 「AI」 칸
    const directLabel = new TextStyle({ fontFamily: FONT, fontSize: 16, fill: INK, fontWeight: '900' });
    const lentLabel = new TextStyle({
      fontFamily: FONT, fontSize: 16, fill: 0xffffff, fontWeight: '900',
      stroke: { color: INK, width: 3.5, join: 'round' },
    });
    const aiText = new TextStyle({ fontFamily: 'system-ui, sans-serif', fontSize: 13, fill: INK, fontWeight: '900' });
    const levelText = new TextStyle({ fontFamily: 'system-ui, sans-serif', fontSize: 11, fill: 0xffffff, fontWeight: '800' });
    const meId = playerForce(state).id;
    const capitals = new Set(state.officers.filter((o) => isRuler(state, o.id)).map((o) => o.cityId));
    const direct: typeof directRef.current = { nodes: [], ripples: [] };
    // 내 성의 금빛 바닥은 모두 먼저 깐다 (후광이 가까운 내 성의 명패를 덮지 않게)
    for (const c of state.cities) {
      if (c.forceId !== meId) continue;
      const ground = new Container();
      ground.position.set(c.x, c.y);
      ground.eventMode = 'none';
      const glow = new Graphics();
      drawOwnGround(glow, cityLevel(c), !!c.delegated);
      ground.addChild(glow);
      layers.cities.addChild(ground);
      if (c.delegated) continue;
      const ripple = new Graphics();
      drawRipple(ripple, cityLevel(c));
      ground.addChild(ripple);
      direct.ripples.push(ripple);
      direct.nodes.push(ground);
    }
    // 내 성은 맨 나중에 그려 이웃 성의 그림이나 이름표에 가리지 않게 한다
    const order = (c: GameState['cities'][number]) => (c.forceId !== meId ? 0 : c.delegated ? 1 : 2);
    for (const c of [...state.cities].sort((a, b) => order(a) - order(b))) {
      const mine = c.forceId === meId;
      const node = new Container();
      node.position.set(c.x, c.y);
      node.eventMode = 'static';
      node.cursor = 'pointer';
      node.on('pointertap', (e) => {
        e.stopPropagation();
        if (draggedRef.current) return;
        const now = performance.now();
        const twice = lastTap.current?.id === c.id && now - lastTap.current.t < 420;
        lastTap.current = { id: c.id, t: now };
        propsRef.current.onSelectCity(c.id);
        if (twice) propsRef.current.onEnterCity?.(c.id);
      });
      const g = new Graphics();
      const lv = cityLevel(c);
      const s = castleSize(lv);
      if (c.id === selectedCityId) g.circle(0, -2, s + 9).fill({ color: 0xfff6dc, alpha: 0.6 }).stroke({ width: 3, color: 0xa8322d });
      drawCastle(g, lv, capitals.has(c.id), colorOf(c.forceId));
      g.hitArea = new Rectangle(-s - 4, -s - 14, s * 2 + 8, s * 2 + 22);
      node.addChild(g);
      const badge = new Text({ text: String(lv), style: levelText, resolution: 4 });
      badge.anchor.set(0.5);
      badge.position.set(0, 7.5);
      node.addChild(badge);
      // 이름표 자리: 가까운 도시와 겹치지 않게 아래·오른쪽·왼쪽·위 중에서 고른다
      const spot = labelSpots(state.cities).get(c.id) ?? LABEL_SPOTS[0];
      const lx = spot.x + (mine ? Math.sign(spot.x) * 8 : 0); // 명패는 테두리만큼 성에서 더 떨어뜨린다
      const ly = spot.y + (mine && !c.delegated && spot.x ? 6 : 0); // 커진 명패가 위쪽 도시의 병력 숫자를 덮지 않게
      const t = new Text({ text: c.name, style: mine ? (c.delegated ? lentLabel : directLabel) : label, resolution: 3 });
      if (mine) {
        // 이름과 「AI」 칸을 한 명패에 담아 자리에 맞춘다
        const tag = c.delegated ? AI_TAG_W : 0;
        const w = t.width + 12 + tag, left = lx - (t.width + tag) * spot.ax - 6;
        const plate = new Graphics();
        drawOwnPlate(plate, left, ly, w, t.height, colorOf(c.forceId) ?? INK, !!c.delegated);
        t.position.set(left + 6, ly);
        node.addChild(plate);
        if (tag) {
          const ai = new Text({ text: 'AI', style: aiText, resolution: 4 });
          ai.anchor.set(0.5);
          ai.position.set(left + w - tag / 2, ly + t.height / 2);
          node.addChild(ai);
        }
      } else {
        t.anchor.set(spot.ax, 0);
        t.position.set(lx, ly);
      }
      node.addChild(t);
      if (c.forceId) {
        const n = new Text({ text: troopLabel(c.troops), style: small, resolution: 3 });
        n.anchor.set(spot.ax, 0);
        n.position.set(lx, ly + (mine ? t.height + 1 : 19));
        node.addChild(n);
      }
      if (mine && !c.delegated) direct.nodes.push(node);
      layers.cities.addChild(node);
    }
    for (const n of direct.nodes) n.scale.set(directScale(layers.camera.scale.x));
    directRef.current = direct;
  }

  const mine = state.cities.filter((c) => c.forceId === playerForce(state).id);
  const lent = mine.filter((c) => c.delegated).length;
  return (
    <>
      <div ref={hostRef} className="map-host" />
      <div className="map-legend">
        <span><i className="own" />직접 통치 {mine.length - lent}</span>
        {mine.some((c) => c.attackOrder) && <span><i className="aim" />공격 지시</span>}
        {lent > 0 && <span><i className="lent">AI</i>맡긴 도시 {lent}</span>}
        <span><i className="lv">3</i>도시 레벨</span>
      </div>
    </>
  );
}
