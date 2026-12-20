import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { GameState } from '../game/state';

const W = 1000;
const H = 700;
const PAPER = 0xf1e6cf; // 종이 바탕
const INK = 0x2b2520; // 먹색

interface Props {
  state: GameState;
  selectedCityId: string | null;
  onSelectCity: (id: string) => void;
}

/** 전략 지도. PixiJS로 종이 바탕 위에 도로와 도시를 그린다. */
export function MapView({ state, selectedCityId, onSelectCity }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const layerRef = useRef<Container | null>(null);
  const clickRef = useRef(onSelectCity);
  clickRef.current = onSelectCity;

  // Pixi 앱은 한 번만 만든다.
  useEffect(() => {
    let destroyed = false;
    const app = new Application();
    (async () => {
      await app.init({ width: W, height: H, background: PAPER, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
      if (destroyed) { app.destroy(true); return; }
      hostRef.current?.appendChild(app.canvas);
      const layer = new Container();
      app.stage.addChild(layer);
      appRef.current = app;
      layerRef.current = layer;
      draw();
    })();
    return () => {
      destroyed = true;
      if (appRef.current) { appRef.current.destroy(true); appRef.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 상태가 바뀌면 다시 그린다.
  useEffect(() => { draw(); });

  function draw() {
    const layer = layerRef.current;
    if (!layer) return;
    layer.removeChildren().forEach((c) => c.destroy());

    // 도로
    const roads = new Graphics();
    const byId = new Map(state.cities.map((c) => [c.id, c]));
    for (const c of state.cities) {
      for (const n of c.neighbors) {
        if (c.id > n) continue;
        const o = byId.get(n)!;
        roads.moveTo(c.x, c.y).lineTo(o.x, o.y);
      }
    }
    roads.stroke({ width: 3, color: INK, alpha: 0.25 });
    layer.addChild(roads);

    const label = new TextStyle({ fontFamily: '"Noto Serif KR", "Nanum Myeongjo", serif', fontSize: 16, fill: INK, fontWeight: '600' });

    for (const c of state.cities) {
      const force = state.forces.find((f) => f.id === c.forceId);
      const color = force ? parseInt(force.color.slice(1), 16) : 0x9a9088;
      const node = new Container();
      node.position.set(c.x, c.y);
      node.eventMode = 'static';
      node.cursor = 'pointer';
      node.on('pointertap', () => clickRef.current(c.id));

      const g = new Graphics();
      if (c.id === selectedCityId) g.circle(0, 0, 22).stroke({ width: 3, color: INK });
      g.rect(-13, -13, 26, 26).fill(color).stroke({ width: 2, color: INK });
      node.addChild(g);

      const t = new Text({ text: c.name, style: label });
      t.anchor.set(0.5, 0);
      t.position.set(0, 18);
      node.addChild(t);
      layer.addChild(node);
    }
  }

  return <div ref={hostRef} className="map-host" />;
}
