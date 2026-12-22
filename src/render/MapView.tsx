import { useEffect, useRef, useState } from 'react';
import {
  Application, Assets, BlurFilter, Container, FederatedPointerEvent, Graphics, Rectangle, RenderTexture, Sprite, Text, TextStyle, Texture, TilingSprite,
} from 'pixi.js';
import { isRuler, seasonOf, type GameState } from '../game/state';
import { getSettings, onSettings } from '../audio/sound';
import { SEASON_TINT, castleKind, castleSize, drawCastle, drawRoad, edgeMaskCanvas, fogTexture, territoryCanvases, makeWeather, stepWeather, type Weather } from './mapArt';
import { COAST, ISLANDS, LAKES, MOUNTAINS, REGIONS, RIVERS, STREAMS, WORLD_H, WORLD_W, project } from '../data/geography';

const PAPER = '#efe3c8';
const INK = 0x2b2520;
const SEA = 0x9fb3ad;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.4;
const FONT = '"Noto Serif KR", "Nanum Myeongjo", serif';

interface Props {
  state: GameState;
  selectedCityId: string | null;
  onSelectCity: (id: string | null) => void;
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
function paperTexture(): Texture {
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
  return Texture.from(c);
}

/** 땅 모양 다각형 (해안선 + 지도 서쪽 가장자리) */
function landPolygon(): number[] {
  const pts = COAST.map(([lo, la]) => project(lo, la)).flat();
  pts.push(-50, WORLD_H + 50, -50, -50);
  return pts;
}

/** 실제 지형 지도: 고도 데이터로 구운 그림 위에 종이결을 엷게 얹고 강·호수만 그린다 */
function buildRealTerrain(relief: Texture): Container {
  const terrain = new Container();
  const base = new Sprite(relief);
  base.setSize(WORLD_W, WORLD_H);
  const paper = new Sprite(paperTexture());
  paper.blendMode = 'multiply';
  paper.alpha = 0.35;
  terrain.addChild(base, paper);
  drawWater(terrain, true);
  return terrain;
}

function buildTerrain(): Container {
  const terrain = new Container();
  terrain.addChild(new Sprite(paperTexture()));

  // 바다: 땅 바깥을 엷은 먹빛 청록으로
  const sea = new Graphics().rect(-50, -50, WORLD_W + 100, WORLD_H + 100).fill({ color: SEA, alpha: 0.35 });
  // 바다 위에 땅 모양으로 자른 종이를 다시 덮는다
  const land = new Sprite(paperTexture());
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
  const lakeLabel = new TextStyle({ fontFamily: FONT, fontSize: 12, fill: 0x3d5a63, fontStyle: 'italic' });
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
    terrain.addChild(wash, body, label);
  }

  // 강
  const riverLabel = new TextStyle({ fontFamily: FONT, fontSize: 15, fill: 0x3d5a63, fontStyle: 'italic' });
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
export function MapView({ state, selectedCityId, onSelectCity }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<{ territory: Container; borders: Container; roads: Graphics; cities: Container; tint: Graphics } | null>(null);
  const territoryKey = useRef('');
  const propsRef = useRef({ state, selectedCityId, onSelectCity });
  const draggedRef = useRef(false);
  // 지도 방식(실제 지형/수묵화)이 바뀌면 지도를 새로 만든다
  const [mapMode, setMapMode] = useState(getSettings().map);
  useEffect(() => onSettings((st) => setMapMode(st.map)), []);

  useEffect(() => {
    const host = hostRef.current!;
    let destroyed = false;
    const app = new Application();
    let offSettings = () => {};
    (async () => {
      await app.init({ resizeTo: host, background: 0x7d8c86, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
      if (destroyed) { app.destroy(true); return; }
      host.appendChild(app.canvas);

      const camera = new Container();
      app.stage.addChild(camera);
      // 실제 지형 그림은 파일로 받아 온다 (못 받으면 수묵화 지도로)
      let relief: Texture | null = null, landTex: Texture | null = null;
      if (mapMode === 'real') {
        try {
          [relief, landTex] = await Promise.all([Assets.load<Texture>(`${import.meta.env.BASE_URL}map/terrain.jpg`), Assets.load<Texture>(`${import.meta.env.BASE_URL}map/land.png`)]);
        } catch { relief = null; landTex = null; }
        if (destroyed) return;
      }
      const terrainLayer = relief ? buildRealTerrain(relief) : buildTerrain();
      // 지형은 바뀌지 않으니 한 장의 그림으로 구워 둔다 (번짐 필터를 매 프레임 다시 계산하지 않게)
      const baked = RenderTexture.create({ width: WORLD_W, height: WORLD_H, resolution: 1.5 });
      app.renderer.render({ container: terrainLayer, target: baked });
      terrainLayer.destroy({ children: true }); // 구운 그림 밖(종이 바깥)으로 삐져나간 해안선·섬은 저절로 잘린다
      camera.addChild(new Sprite(baked));

      // 계절 빛: 지형 위에 곱하기로 얹는다
      const tint = new Graphics();
      tint.blendMode = 'multiply';
      const territory = new Container();
      const landMask = () => {
        if (!landTex) return new Graphics().poly(landPolygon()).fill(0xffffff);
        const m = new Sprite(landTex);
        m.setSize(WORLD_W, WORLD_H);
        return m;
      };
      const territoryMask = landMask();
      territory.mask = territoryMask;
      const borders = new Container();
      const bordersMask = landMask();
      borders.mask = bordersMask;
      const roads = new Graphics();
      const cities = new Container();
      camera.addChild(tint, territory, territoryMask, borders, bordersMask, roads, cities);
      territoryKey.current = '';
      layersRef.current = { territory, borders, roads, cities, tint };

      // 화면 가장자리에 천천히 흘러가는 안개 (지도와 함께 움직이지 않고 화면에 붙어 있다)
      const fog = new TilingSprite({ texture: fogTexture(), width: app.screen.width, height: app.screen.height });
      fog.alpha = 0.85;
      const fogMask = new Sprite(Texture.from(edgeMaskCanvas(app.screen.width, app.screen.height)));
      fog.mask = fogMask;
      fog.eventMode = 'none';
      app.stage.addChild(fog, fogMask);
      const fitFog = () => {
        fog.width = app.screen.width; fog.height = app.screen.height;
        const old = fogMask.texture;
        fogMask.texture = Texture.from(edgeMaskCanvas(app.screen.width, app.screen.height));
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
        if (!fog.visible) return;
        time += t.deltaTime;
        fog.tilePosition.x += 0.12 * t.deltaTime; fog.tilePosition.y += 0.04 * t.deltaTime;
        const season = seasonOf(propsRef.current.state.month);
        if (!weather || weather.season !== season) weather = makeWeather(weatherLayer, season, app.screen.width, app.screen.height);
        stepWeather(weather, t.deltaTime, app.screen.width, app.screen.height, time);
      });

      // 가장 작게 줄여도 종이가 화면을 가득 채운다 (가장자리 빈 곳이 보이지 않게)
      const minZoom = () => Math.max(MIN_ZOOM, app.screen.width / WORLD_W, app.screen.height / WORLD_H);
      const fit = minZoom();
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

      app.renderer.on('resize', () => { clamp(); fitFog(); }); // 창 크기가 바뀌어도 빈 곳이 보이지 않게

      // 드래그로 이동
      app.stage.eventMode = 'static';
      app.stage.hitArea = new Rectangle(0, 0, 100000, 100000);
      let drag: { x: number; y: number; cx: number; cy: number } | null = null;
      app.stage.on('pointerdown', (e: FederatedPointerEvent) => {
        drag = { x: e.global.x, y: e.global.y, cx: camera.x, cy: camera.y };
        draggedRef.current = false;
      });
      app.stage.on('globalpointermove', (e: FederatedPointerEvent) => {
        if (!drag) return;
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
      offSettings();
      layersRef.current = null;
      if (app.renderer) app.destroy(true, { children: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMode]);

  // 새 props를 넣고 다시 그린다 (렌더 중에는 ref를 건드리지 않는다)
  useEffect(() => { propsRef.current = { state, selectedCityId, onSelectCity }; draw(); });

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
      for (const layer of [layers.territory, layers.borders]) layer.removeChildren().forEach((c) => c.destroy({ texture: true, textureSource: true }));
      // 번짐은 캔버스에서 미리 흐린다 (Pixi 필터+캐시는 큰 영역을 네모나게 잘라 먹었다)
      const soft = document.createElement('canvas');
      soft.width = fill.width; soft.height = fill.height;
      const sg = soft.getContext('2d')!;
      sg.filter = `blur(${Math.round(16 / scale)}px)`;
      sg.drawImage(fill, 0, 0);
      const wash = new Sprite(Texture.from(soft));
      wash.scale.set(scale);
      wash.alpha = 0.26;
      layers.territory.addChild(wash);
      layers.borders.addChild(new Sprite(Texture.from(line)));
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
    const capitals = new Set(state.officers.filter((o) => isRuler(state, o.id)).map((o) => o.cityId));
    for (const c of state.cities) {
      const node = new Container();
      node.position.set(c.x, c.y);
      node.eventMode = 'static';
      node.cursor = 'pointer';
      node.on('pointertap', (e) => {
        e.stopPropagation();
        if (!draggedRef.current) propsRef.current.onSelectCity(c.id);
      });
      const g = new Graphics();
      const kind = castleKind(c, capitals.has(c.id));
      const s = castleSize(kind);
      if (c.id === selectedCityId) g.circle(0, -2, s + 9).fill({ color: 0xfff6dc, alpha: 0.6 }).stroke({ width: 3, color: 0xa8322d });
      drawCastle(g, kind, colorOf(c.forceId));
      g.hitArea = new Rectangle(-s - 4, -s - 14, s * 2 + 8, s * 2 + 22);
      node.addChild(g);
      const t = new Text({ text: c.name, style: label, resolution: 3 });
      t.anchor.set(0.5, 0);
      t.position.set(0, 14);
      node.addChild(t);
      if (c.forceId) {
        const n = new Text({ text: troopLabel(c.troops), style: small, resolution: 3 });
        n.anchor.set(0.5, 0);
        n.position.set(0, 33);
        node.addChild(n);
      }
      layers.cities.addChild(node);
    }
  }

  return <div ref={hostRef} className="map-host" />;
}
