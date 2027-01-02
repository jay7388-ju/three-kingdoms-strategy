import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { Application, Container, Graphics, Rectangle, RenderTexture, Sprite, Text, TextStyle, Texture, type Ticker } from 'pixi.js';
import { getSettings, play } from '../audio/sound';
import { unitSprite, type SpriteInput } from './unitSprite';
import { loadUnitArt, officerMedal, troopArt } from './unitArt';
import type { PortraitInput } from './portrait';
import type { ArcherTower, BattleState, BattleUnit, Terrain, UnitType } from '../battle/types';
import { fanIconSvg, TYPE_COLOR, unitIconSvg } from './unitIcon';
import { commandRate, isAdvisor, rangeOf, towersUp } from '../battle/battle';
import { COMMAND, TOWER, UNIT_INFO } from '../battle/rules';
import { loadPack, paintField, type FieldLook } from './fieldArt';
import { SKY_TINT, type SkyId } from './fieldTheme';
import { SITE_INFO } from '../battle/pitched';
import { TAP_SLACK, tapTile } from './tapTile';
import { boatSprite, campSprite, layWorks, loadWorksArt, towerArt } from './worksArt';
import { OwnTextures } from './ownTextures';

const T = 52; // 칸 크기
const MAX_ZOOM = 3.2; // 전장 전체가 보이는 크기의 몇 배까지
const INK = 0x2b2520;
const TITLE_FONT = '"Song Myung", "Noto Serif KR", serif';

export interface Highlight {
  move: Set<string>; // "x,y"
  attack: Set<string>; // 공격할 수 있는 적 위치
  special: Set<string>; // 계략·일기토 대상 위치
  threat?: Set<string>; // 적이 이번 차례에 닿을 수 있는 칸 (이동 + 공격 사거리)
  strike?: Set<string>; // 고른 부대가 이동해서 칠 수 있는 칸
  rangeFrom?: (x: number, y: number) => string[]; // 고른 부대가 그 자리에서 칠 수 있는 칸
  tips?: Map<string, string>; // 칸 위에 적을 글 (예상 피해, 성공 확률)
  /** 테두리로 보여 줄 범위. 없으면 책사의 지휘 범위, 계략을 고르는 중이면 그 계략이 닿는 범위, null이면 안 보인다 */
  aura?: { range: number; heal: boolean } | null;
  selected: string | null; // 선택한 부대 id
}

/** 전장 밖의 ＋/－ 단추가 쓰는 손잡이 */
export interface BattleCamera { by: (k: number) => void }

interface Props {
  battle: BattleState;
  colors: { attack: number; defend: number; forces?: Record<string, number> };
  /** 병사 그림에 쓸 장수 얼굴 정보 (부대 officerId → 초상화 입력) */
  faces?: Record<string, PortraitInput & { ruler: boolean }>;
  highlight: Highlight;
  /** 전장의 지역과 계절 (땅 빛깔) */
  look: FieldLook;
  onTile: (x: number, y: number) => void;
  camera?: Ref<BattleCamera>;
  /** 전장을 키웠는지가 바뀌면 알린다 */
  onZoom?: (zoomed: boolean) => void;
}

const INK_COLORS: Record<Terrain, number> = {
  plain: 0xe9dcbc, forest: 0xd3d6ae, hill: 0xe0cb9e, mountain: 0xcfc4ab, river: 0xa9c0c2, castle: 0xcdc5b4, keep: 0xc2b6a0, wall: 0xcdc5b4, gate: 0xcdc5b4, water: 0xa9c0c2, ship: 0xa9c0c2, cliff: 0xb8ab92, tower: 0xe9dcbc,
};
/** 병사 그림과 어울리는 들판 빛 (의용군 전기 느낌) */
const FIELD_COLORS: Record<Terrain, number> = {
  plain: 0x8fae5e, forest: 0x6f9449, hill: 0xb39a62, mountain: 0x9c8f78, river: 0x5f93b0, castle: 0xb8ad98, keep: 0xa89c86, wall: 0xb8ad98, gate: 0xb8ad98, water: 0x4f84a4, ship: 0x4f84a4, cliff: 0x857862, tower: 0x8fae5e,
};
let TERRAIN_COLOR = INK_COLORS;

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
  TERRAIN_COLOR = getSettings().units !== 'token' ? FIELD_COLORS : INK_COLORS;
  const c = new Container();
  const g = new Graphics();
  const r = rng(11);
  const wet = (t: Terrain | null) => t === 'river' || t === 'water' || t === 'ship';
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
      } else if (t === 'mountain' || t === 'cliff') {
        // 두 봉우리, 왼쪽은 먹을 진하게 (빛은 오른쪽 위)
        const peak = (bx: number, w: number, h: number, a: number) => {
          g.moveTo(bx - w, py + T - 6).lineTo(bx, py + T - 6 - h).lineTo(bx + w, py + T - 6).closePath().fill({ color: INK, alpha: a });
          g.moveTo(bx - w, py + T - 6).lineTo(bx, py + T - 6 - h).lineTo(bx - w * 0.2, py + T - 6).closePath().fill({ color: INK, alpha: a * 0.9 });
          g.moveTo(bx - w, py + T - 6).lineTo(bx, py + T - 6 - h).lineTo(bx + w, py + T - 6).stroke({ width: 1.4, color: INK, alpha: 0.6 });
        };
        peak(px + T * 0.62, 16, 30, 0.16);
        peak(px + T * 0.36, 17, 40, 0.24);
      } else if (wet(t)) {
        // 물가: 옆이 땅이면 둑을 그린다
        const bank = { width: 2, color: 0x5b7378, alpha: 0.5 };
        if (at(x, y - 1) && !wet(at(x, y - 1))) g.moveTo(px, py + 2).lineTo(px + T, py + 2).stroke(bank);
        if (at(x, y + 1) && !wet(at(x, y + 1))) g.moveTo(px, py + T - 2).lineTo(px + T, py + T - 2).stroke(bank);
        if (at(x - 1, y) && !wet(at(x - 1, y))) g.moveTo(px + 2, py).lineTo(px + 2, py + T).stroke(bank);
        if (at(x + 1, y) && !wet(at(x + 1, y))) g.moveTo(px + T - 2, py).lineTo(px + T - 2, py + T).stroke(bank);
        for (let k = 0; k < 3; k++) {
          const wy = py + 12 + k * 13, wx = px + 4 + r() * 10;
          g.moveTo(wx, wy).quadraticCurveTo(wx + 8, wy - 5, wx + 16, wy).quadraticCurveTo(wx + 24, wy + 5, wx + 32, wy).stroke({ width: 1.4, color: 0xf4f1e8, alpha: 0.7 });
        }
      } else if (t === 'castle' || t === 'keep' || t === 'wall' || t === 'gate') {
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
  c.addChild(g, drawMarks(b, false));
  return c;
}

/** 땅 위의 표시: 칸 선, 본성·본영 */
function drawMarks(b: BattleState, lines = true, camp: Sprite | null = null): Container {
  const c = new Container();
  const g = new Graphics();
  if (lines) {
    for (let x = 1; x < b.width; x++) g.moveTo(x * T, 0).lineTo(x * T, b.height * T);
    for (let y = 1; y < b.height; y++) g.moveTo(0, y * T).lineTo(b.width * T, y * T);
    g.stroke({ width: 1, color: 0x1f1a12, alpha: 0.2 });
  }
  // 성벽: 두꺼운 먹선 + 성가퀴 (내구도가 있는 성벽·성문은 따로 그때그때 그린다)
  const k = b.keep;
  if (b.pitched) {
    // 야전: 성은 없고 거점의 이름만 적는다
    c.addChild(g);
    for (const s of b.pitched.sites) {
      const t = new Text({ text: SITE_INFO[s.kind].name, style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 13, fill: 0xfff3c4, stroke: { color: 0x2b2520, width: 4 } }), resolution: 3 });
      t.anchor.set(0.5, 1);
      t.position.set(s.x * T + T / 2, s.y * T - 22);
      c.addChild(t);
    }
    return c;
  }
  if (!b.fort && !b.setpiece) {
    const x0 = (k.x - 2) * T, y0 = (k.y - 2) * T, s = 4 * T;
    g.rect(x0, y0, s, s).stroke({ width: 6, color: 0x6f6458 }).stroke({ width: 2, color: INK, alpha: 0.7 });
    for (let i = 0; i < s; i += 13) {
      g.rect(x0 + i, y0 - 6, 7, 5).fill(0x8a7f72).rect(x0 + i, y0 + s + 1, 7, 5).fill(0x8a7f72);
      g.rect(x0 - 6, y0 + i, 5, 7).fill(0x8a7f72).rect(x0 + s + 1, y0 + i, 5, 7).fill(0x8a7f72);
    }
  }
  // 본성: 궁궐 지붕
  const kx = k.x * T + T / 2, ky = k.y * T + T / 2;
  if (camp) {
    camp.position.x += kx;
    camp.position.y += ky;
  } else if (b.setpiece) {
    // 본영: 장막과 깃발
    g.moveTo(kx - 20, ky + 10).lineTo(kx, ky - 16).lineTo(kx + 20, ky + 10).closePath().fill(0xe6d3a3).stroke({ width: 1.4, color: INK });
    g.moveTo(kx - 6, ky + 10).lineTo(kx, ky - 4).lineTo(kx + 6, ky + 10).closePath().fill(0x5b4632);
    g.moveTo(kx, ky - 16).lineTo(kx, ky - 25).stroke({ width: 1.6, color: INK });
    g.moveTo(kx, ky - 25).lineTo(kx + 13, ky - 22).lineTo(kx, ky - 18).closePath().fill(0xa8322d);
  } else {
    g.rect(kx - 12, ky - 4, 24, 14).fill(0xa8322d).stroke({ width: 1.2, color: INK });
    g.moveTo(kx - 20, ky - 3).quadraticCurveTo(kx, ky - 8, kx + 20, ky - 3).lineTo(kx + 13, ky - 13).lineTo(kx - 13, ky - 13).closePath().fill(0x3a332d);
    g.moveTo(kx - 13, ky - 13).lineTo(kx + 13, ky - 13).stroke({ width: 2, color: 0xc9a24a });
    g.rect(kx - 3, ky + 3, 6, 7).fill(INK);
  }
  c.addChild(g);
  if (camp) c.addChild(camp);
  const label = new Text({ text: b.setpiece ? '본영' : '본성', style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 12, fill: 0xa8322d }), resolution: 3 });
  label.anchor.set(0.5, 0);
  label.position.set(kx, ky + 11);
  c.addChild(label);
  // 적벽: 북안의 북군 진영 (총대장 바로 뒤에 그려 부대에 가리지 않게)
  const n = b.river?.camp;
  if (n) {
    const nx = (n.x - 1) * T + T / 2, ny = n.y * T + T / 2, tent = camp ? campSprite(T) : null;
    if (tent) {
      tent.position.x += nx;
      tent.position.y += ny;
      c.addChild(tent);
    } else {
      g.moveTo(nx - 20, ny + 10).lineTo(nx, ny - 16).lineTo(nx + 20, ny + 10).closePath().fill(0xcfd6dc).stroke({ width: 1.4, color: INK });
      g.moveTo(nx - 6, ny + 10).lineTo(nx, ny - 4).lineTo(nx + 6, ny + 10).closePath().fill(0x3b4652);
    }
    const name = new Text({ text: '진영', style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 12, fill: 0x24394a }), resolution: 3 });
    name.anchor.set(0.5, 0);
    name.position.set(nx, ny + 11);
    c.addChild(name);
  }
  return c;
}

/** 매어 둔 배: 적벽에서 묶인 배는 쇠사슬과 널빤지로 이어지고, 불이 붙으면 검게 그을린다 */
function drawShips(g: Graphics, b: BattleState) {
  const ship = (x: number, y: number) => x >= 0 && y >= 0 && x < b.width && y < b.height && b.tiles[y * b.width + x] === 'ship';
  b.tiles.forEach((t, i) => {
    if (t !== 'ship') return;
    const x = i % b.width, y = Math.floor(i / b.width), px = x * T, py = y * T;
    const lit = b.river?.fire[i] !== undefined;
    const hull = lit ? 0x2e1d14 : 0x6b4526, deck = lit ? 0x4a2c1a : 0xa97a48;
    // 선체 (뱃머리는 오른쪽)
    g.moveTo(px + 3, py + 12).lineTo(px + T - 13, py + 10).quadraticCurveTo(px + T - 2, py + T / 2, px + T - 13, py + T - 8).lineTo(px + 3, py + T - 10).closePath().fill(hull).stroke({ width: 1.4, color: INK });
    g.moveTo(px + 6, py + 16).lineTo(px + T - 15, py + 14).quadraticCurveTo(px + T - 7, py + T / 2, px + T - 15, py + T - 13).lineTo(px + 6, py + T - 14).closePath().fill(deck);
    for (let k = 1; k < 4; k++) g.moveTo(px + 6 + k * 8, py + 15).lineTo(px + 6 + k * 8, py + T - 14).stroke({ width: 1, color: INK, alpha: 0.25 });
    // 돛대와 접은 돛
    g.moveTo(px + 13, py + 24).lineTo(px + 13, py - 3).stroke({ width: 2.4, color: 0x3a2616 });
    g.poly([px + 14, py - 1, px + 30, py + 3, px + 28, py + 13, px + 14, py + 15]).fill({ color: lit ? 0x7a4a2a : 0xe9dcbc, alpha: 0.95 }).stroke({ width: 1, color: INK, alpha: 0.7 });
    if (b.river?.linked) {
      if (ship(x + 1, y)) g.moveTo(px + T - 8, py + T / 2).lineTo(px + T + 6, py + T / 2).stroke({ width: 3, color: 0x3a3a3e });
      if (ship(x, y + 1)) for (const cx of [px + 14, px + 32]) g.moveTo(cx, py + T - 10).lineTo(cx, py + T + 13).stroke({ width: 3, color: 0x3a3a3e });
    }
    if (lit) {
      const r = rng(i * 97 + b.day);
      for (let k = 0; k < 7; k++) {
        const fx = px + 7 + r() * (T - 16), h = 14 + r() * 22, fy = py + T - 12 - r() * 10;
        g.moveTo(fx - 5, fy).quadraticCurveTo(fx - 6, fy - h * 0.5, fx - 3, fy - h).quadraticCurveTo(fx + 7, fy - h * 0.4, fx + 5, fy).closePath().fill({ color: [0xe2572a, 0xf2a63b, 0xf7cf6a][k % 3], alpha: 0.85 });
      }
    }
  });
}

/** 강 위에 뜬 부대 밑의 작은 배 */
function drawBoat(col: number): Graphics {
  const g = new Graphics();
  g.moveTo(-25, 10).quadraticCurveTo(0, 16, 25, 10).lineTo(17, 24).quadraticCurveTo(0, 28, -17, 24).closePath().fill(0x6b4526).stroke({ width: 1.4, color: INK });
  g.moveTo(-23, 13).quadraticCurveTo(0, 19, 23, 13).stroke({ width: 2, color: col });
  return g;
}

/** 성벽·성문: 단계마다 재질이 다르고(흙·돌·두꺼운 돌), 금이 가다가 무너지면 돌무더기가 된다 */
const WALL_LOOK = [
  { face: 0xa58a62, top: 0xbfa37a, line: 0x6b5233, gate: 0x7a4a22, band: 0x5a3a1a }, // 토성: 다진 흙 + 나무 문
  { face: 0x9a958a, top: 0xb8b2a4, line: 0x5c574e, gate: 0x6a4020, band: 0x3a3a3e }, // 석성: 돌 + 쇠 띠 문
  { face: 0x7e7a74, top: 0x9c978e, line: 0x3e3a36, gate: 0x4a4a50, band: 0xc9a24a }, // 견고한 성: 두꺼운 돌 + 철문
];
/** 군량 창고: 곡식 가마와 창고. 타면 불길 */
function drawDepot(g: Graphics, b: BattleState) {
  const d = b.depot;
  if (!d || (!d.known && !d.burnt)) return;
  const x = d.x * T, y = d.y * T;
  g.rect(x + 8, y + 20, 24, 20).fill(d.burnt ? 0x2e1d14 : 0xb08a58).stroke({ width: 1.4, color: INK });
  g.poly([x + 4, y + 22, x + 20, y + 8, x + 36, y + 22]).fill(d.burnt ? 0x3a2616 : 0x8a6f49).stroke({ width: 1.4, color: INK });
  for (const [cx, cy] of [[38, 40], [44, 34], [32, 43]]) g.ellipse(x + cx, y + cy, 6, 5).fill(d.burnt ? 0x3a2616 : 0xe2c27a).stroke({ width: 1, color: INK });
  if (!d.burnt) return;
  const r = rng(b.day + 5);
  for (let k = 0; k < 8; k++) {
    const fx = x + 8 + r() * 34, h = 16 + r() * 22, fy = y + 42 - r() * 8;
    g.moveTo(fx - 5, fy).quadraticCurveTo(fx - 6, fy - h * 0.5, fx - 3, fy - h).quadraticCurveTo(fx + 7, fy - h * 0.4, fx + 5, fy).closePath().fill({ color: [0xe2572a, 0xf2a63b, 0xf7cf6a][k % 3], alpha: 0.85 });
  }
}

/** 묶인 배 그림 사이의 쇠사슬 */
function drawChains(g: Graphics, b: BattleState) {
  const ship = (x: number, y: number) => x < b.width && y < b.height && b.tiles[y * b.width + x] === 'ship';
  const link = (x: number, y: number, dx: number, dy: number) => {
    for (let k = 0; k < 4; k++) g.ellipse(x + dx * k, y + dy * k, dx ? 3 : 2, dx ? 2 : 3).stroke({ width: 1.4, color: k % 2 ? 0x8d9096 : 0x4a4c52 });
  };
  b.tiles.forEach((t, i) => {
    if (t !== 'ship') return;
    const x = i % b.width, y = Math.floor(i / b.width);
    if (ship(x + 1, y)) link(x * T + T - 6, y * T + T * 0.74, 4.5, 0);
    if (ship(x, y + 1)) link(x * T + T * 0.55, y * T + T - 4, 0, 4.5);
  });
}

/** art: 성벽·배·창고를 그림으로 이미 놓았으면 금과 내구도 막대만 그린다 */
/** 거점의 깃발: 차지한 쪽의 색. 비어 있으면 흰 깃발 */
function drawSites(g: Graphics, b: BattleState, art: boolean, colors: { attack: number; defend: number }) {
  for (const s of b.pitched?.sites ?? []) {
    const x = s.x * T, y = s.y * T;
    if (!art && s.kind !== 'height') {
      g.rect(x + 12, y + 22, 26, 20).fill(0xb08a58).stroke({ width: 1.4, color: INK });
      g.poly([x + 8, y + 24, x + 25, y + 10, x + 42, y + 24]).fill(0x8a6f49).stroke({ width: 1.4, color: INK });
    }
    const color = s.side ? colors[s.side] : 0xf4f1e8;
    g.rect(x + 1.5, y + 1.5, T - 3, T - 3).stroke({ width: 3, color, alpha: 0.95 });
    g.moveTo(x + 7, y + T - 6).lineTo(x + 7, y - 22).stroke({ width: 4, color: INK });
    g.poly([x + 8, y - 22, x + 42, y - 12, x + 8, y - 1]).fill(color).stroke({ width: 2, color: 0xfff3c4 });
  }
}

function drawFort(g: Graphics, b: BattleState, art: boolean, colors: { attack: number; defend: number }) {
  g.clear();
  if (!art) {
    drawDepot(g, b);
    drawShips(g, b);
  } else if (b.river?.linked) drawChains(g, b);
  drawSites(g, b, art, colors);
  if (!b.fort) return;
  const look = WALL_LOOK[b.fort.level - 1] ?? WALL_LOOK[0];
  const r = rng(7);
  const damage = (x: number, y: number, frac: number) => {
    // 금: 내구도가 줄수록 많아진다
    const cracks = frac < 0.25 ? 4 : frac < 0.5 ? 3 : frac < 0.8 ? 1 : 0;
    for (let n = 0; n < cracks; n++) {
      let cx = x + 8 + r() * (T - 16), cy = y + 12 + r() * 10;
      g.moveTo(cx, cy);
      for (let m = 0; m < 4; m++) { cx += (r() - 0.5) * 12; cy += 5 + r() * 5; g.lineTo(cx, Math.min(y + T - 3, cy)); }
      g.stroke({ width: 1.6, color: INK, alpha: 0.75 });
    }
    // 내구도 막대 (줄었을 때만)
    if (frac < 1) {
      g.rect(x + 4, y + T - 7, T - 8, 4).fill({ color: INK, alpha: 0.7 });
      g.rect(x + 4, y + T - 7, (T - 8) * frac, 4).fill(frac > 0.5 ? 0xd9c27a : frac > 0.25 ? 0xe08a3a : 0xc0392b);
    }
  };
  for (const k of Object.keys(b.fort.max)) {
    const i = Number(k);
    const x = (i % b.width) * T, y = Math.floor(i / b.width) * T;
    const hp = b.fort.hp[i];
    if (art) {
      if (hp !== undefined) damage(x, y, hp / b.fort.max[i]);
      continue;
    }
    if (hp === undefined) {
      // 무너진 터: 돌무더기
      for (let n = 0; n < 9; n++) g.circle(x + 6 + r() * (T - 12), y + 10 + r() * (T - 16), 3 + r() * 5).fill({ color: r() < 0.5 ? look.face : look.line, alpha: 0.85 });
      continue;
    }
    const gate = b.tiles[i] === 'gate';
    const frac = hp / b.fort.max[i];
    const under = b.tiles[i + b.width];
    if (!gate && y < (b.height - 1) * T && b.fort.hp[i + b.width] !== undefined && (under === 'wall' || under === 'gate')) {
      // 세로로 이어진 성벽: 위에서 본 성 위 길과 양옆 성가퀴
      g.rect(x + 1, y - 2, T - 2, T + 2).fill(look.line);
      g.rect(x + 9, y - 2, T - 18, T + 2).fill(look.top);
      for (let row = 0; row < 5; row++) g.moveTo(x + 9, y + 4 + row * 10.4).lineTo(x + T - 9, y + 4 + row * 10.4).stroke({ width: 1, color: look.line, alpha: 0.3 });
      for (let m = 0; m < 4; m++) for (const sx of [x + 1, x + T - 9]) g.rect(sx, y + 1 + m * 13, 8, 9).fill(look.face).stroke({ width: 1, color: look.line });
      damage(x, y, frac);
      continue;
    }
    // 벽 몸통 + 윗면 + 성가퀴
    g.rect(x + 1, y + 8, T - 2, T - 10).fill(look.face).stroke({ width: 1.5, color: look.line });
    g.rect(x + 1, y + 4, T - 2, 6).fill(look.top).stroke({ width: 1, color: look.line });
    for (let m = 0; m < 4; m++) g.rect(x + 3 + m * 12.5, y - 1, 7, 6).fill(look.top).stroke({ width: 1, color: look.line });
    // 돌 줄눈 (토성은 흙결)
    for (let row = 0; row < 3; row++) {
      const ry = y + 16 + row * 11;
      g.moveTo(x + 2, ry).lineTo(x + T - 2, ry).stroke({ width: 1, color: look.line, alpha: b.fort.level === 1 ? 0.25 : 0.45 });
      if (b.fort.level > 1) for (let m = 0; m < 3; m++) { const rx = x + 8 + m * 16 + (row % 2) * 8; g.moveTo(rx, ry - 11).lineTo(rx, ry).stroke({ width: 1, color: look.line, alpha: 0.35 }); }
    }
    if (gate) {
      // 아치 문 + 띠
      const cx = x + T / 2;
      g.moveTo(cx - 13, y + T - 2).lineTo(cx - 13, y + 22).quadraticCurveTo(cx, y + 10, cx + 13, y + 22).lineTo(cx + 13, y + T - 2).closePath().fill(look.gate).stroke({ width: 1.5, color: INK });
      for (const by of [y + 26, y + 38]) g.moveTo(cx - 13, by).lineTo(cx + 13, by).stroke({ width: 2, color: look.band });
      g.moveTo(cx, y + 17).lineTo(cx, y + T - 2).stroke({ width: 1, color: INK, alpha: 0.6 });
      if (b.fort.level >= 2) for (const [dx, dy] of [[-7, 30], [7, 30], [-7, 42], [7, 42]]) g.circle(cx + dx, y + dy, 1.6).fill(look.band);
    }
    damage(x, y, frac);
  }
}

/** 부대 하나를 그리는 패. 움직임 상태를 함께 들고 있다 */
interface Token {
  node: Container;
  body: Container; // 흔들림·돌진은 이 안쪽만 움직인다
  tag: Container; // 이름표: 다른 부대에 가리지 않게 모든 부대 위에 둔다
  flag: Graphics;
  tx: number; ty: number; // 가야 할 곳 (픽셀)
  shake: number; // 남은 흔들림 시간
  lunge: { dx: number; dy: number; t: number } | null;
  fade: number; // 무너질 때 사라지는 정도
  phase: number;
  baseY: number;
  soldier: Sprite | null; // 병사 그림 모드
  frames: Texture[];
  troop: { sp: Sprite; frames: Texture[]; x: number; y: number }[]; // 앞에 선 병졸들
  type: UnitType;
}

interface Snap { troops: number; x: number; y: number; acted: boolean; routed: boolean; side: string }

const WOOD = 0xd9b98a;
const texOf = new WeakMap<HTMLCanvasElement, Texture>();
const tex = (cv: HTMLCanvasElement) => { let t = texOf.get(cv); if (!t) { t = Texture.from(cv); t.source.scaleMode = 'nearest'; texOf.set(cv, t); } return t; };

const smooth = (cv: HTMLCanvasElement) => { let t = texOf.get(cv); if (!t) { t = Texture.from(cv); t.source.scaleMode = 'linear'; t.source.autoGenerateMipmaps = true; t.source.updateMipmaps(); texOf.set(cv, t); } return t; };

/** 책사의 흰 깃털 부채: 장수 메달 뒤로 활짝 펼쳐진다. 멀리서도 모양으로 책사를 알아본다 */
function featherFan(body: Container, x: number, y: number, done: boolean) {
  const g = new Graphics(), n = 7, len = 25;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.4, c = Math.cos(a), s = Math.sin(a);
    const at = (d: number, w: number): [number, number] => [x + c * d - s * w, y + s * d + c * w];
    g.poly([...at(4, 0), ...at(15, -4.6), ...at(len - 3, -4), ...at(len, 0), ...at(len - 3, 4), ...at(15, 4.6)]).fill(done ? 0x9a9a9a : i % 2 ? 0xe9e4f2 : 0xffffff).stroke({ width: 1.2, color: 0x4a2a63 });
    g.moveTo(...at(8, 0)).lineTo(...at(len - 2, 0)).stroke({ width: 0.9, color: 0x6b3a8c, alpha: 0.7 });
  }
  g.moveTo(x, y).lineTo(x, y + 15).stroke({ width: 3.6, color: INK }).moveTo(x, y).lineTo(x, y + 14).stroke({ width: 2, color: 0xf2c94c });
  g.circle(x, y, 5).fill(0x6b3a8c).stroke({ width: 1.2, color: 0xf2c94c });
  body.addChild(g);
}

/** 막대 오른쪽의 책사 표지 */
function fanBadge(body: Container, x: number, y: number) {
  const g = new Graphics().svg(fanIconSvg);
  g.position.set(x, y);
  body.addChild(g);
}

/** 그림 병사: 병졸 셋(뒤 둘, 앞 하나)이나 공성 병기 + 장수 얼굴 메달. 별을 놓을 x를 돌려준다 */
function drawTroopArt(t: Token, u: BattleUnit, art: HTMLCanvasElement, col: number, dir: number): number {
  const { body } = t;
  const left = u.troops / u.maxTroops;
  // 뒤에서 앞으로. 병력이 줄면 뒤 병졸부터 사라진다
  const engine = u.type === 'ram' || u.type === 'catapult';
  const spots = engine ? [[0, 21, 0.33]] : [[14, 9, 0.245], [-13, 10, 0.245], [1, 20, 0.29]].slice(left > 0.66 ? 0 : left > 0.33 ? 1 : 2);
  const frame = smooth(art);
  for (const [x, y, k] of spots) {
    const s = new Sprite(frame);
    s.anchor.set(0.5, 0.985);
    s.scale.set(dir * k, k);
    s.position.set(x * dir, y);
    if (u.done) s.tint = 0x8a8a8a;
    body.addChild(s);
    t.troop.push({ sp: s, frames: [frame, frame, frame], x: x * dir, y });
  }
  const face = u.officerId ? officerMedal(u.officerId) : null;
  if (isAdvisor(u)) featherFan(body, -dir * 21, face ? -14 : -8, u.done);
  if (face) {
    // 무기가 뻗는 반대쪽 위에 둔다
    const mx = -dir * 21, my = -14, r = 10;
    body.addChild(new Graphics().circle(mx, my, r + 2.5).fill(INK).circle(mx, my, r + 1.7).fill(col));
    const m = new Sprite(smooth(face));
    m.anchor.set(0.5);
    m.setSize(r * 2);
    m.position.set(mx, my);
    if (u.done) m.tint = 0x9a9a9a;
    body.addChild(m);
  }
  return dir > 0 ? 24 : -15;
}

/** 도트 병사: 장수 + 앞에 선 병졸, 또는 공성 병기. 별을 놓을 x를 돌려준다 */
function drawDots(t: Token, u: BattleUnit, input: SpriteInput, dir: number): number {
  const { body } = t;
  if (isAdvisor(u)) featherFan(body, -dir * 19, -10, u.done);
  const sp = new Sprite(t.frames[0]);
  const engine = u.type === 'ram' || u.type === 'catapult';
  const size = engine ? 0.95 : 0.8;
  t.baseY = engine ? 18 : 11;
  sp.anchor.set(0.5, 0.86);
  sp.scale.set(dir * size, size);
  sp.position.set(0, t.baseY);
  if (u.done) sp.tint = 0x8a8a8a;
  body.addChild(sp);
  t.soldier = sp;
  // 병졸: 장수 앞에 두셋이 선다. 병력이 줄면 하나씩 사라진다
  if (!engine) {
    const left = u.troops / u.maxTroops;
    const spots = [[17, 20], [-17, 20], [0, 22]].slice(0, left > 0.66 ? 3 : left > 0.33 ? 2 : 1);
    const frames = [0, 1, 2].map((f) => tex(unitSprite({ type: u.type, color: input.color, officer: null, ruler: false, tier: u.tier ?? 1, trooper: true }, f as 0 | 1 | 2)));
    for (const [x, y] of spots) {
      const s = new Sprite(frames[0]);
      s.anchor.set(0.5, 0.86);
      s.scale.set(dir * 0.55, 0.55);
      s.position.set(x * dir, y);
      if (u.done) s.tint = 0x8a8a8a;
      body.addChild(s);
      t.troop.push({ sp: s, frames, x: x * dir, y });
    }
  }
  return 22;
}

/** 병사 그림 모드: 그림 병사(없으면 도트) + 이름 + 막대 */
function drawSoldier(t: Token, u: BattleUnit, col: number, selected: boolean, face: (PortraitInput & { ruler: boolean }) | undefined) {
  const { body } = t;
  body.removeChildren().forEach((c) => c.destroy({ children: true }));
  t.tag.removeChildren().forEach((c) => c.destroy());
  t.flag.clear();
  const hex = '#' + col.toString(16).padStart(6, '0');
  const dir = u.side === 'defend' ? -1 : 1; // 수비군은 왼쪽을 본다
  const art = getSettings().units === 'art' ? troopArt(u.type, u.tier ?? 1, hex) : null;
  const input = { type: u.type, color: hex, officer: face ?? null, ruler: face?.ruler ?? false, tier: u.tier ?? 1 };
  t.frames = art ? [] : [0, 1, 2].map((f) => tex(unitSprite(input, f as 0 | 1 | 2)));
  const g = new Graphics();
  if (selected) g.ellipse(0, 16, 24, 9).fill({ color: 0xfff3c4, alpha: 0.45 }).stroke({ width: 2.5, color: 0xfff3c4 });
  const rx = art ? 23 : 17, ry = art ? 8 : 6;
  g.ellipse(0, 17, rx, ry).fill({ color: 0x000000, alpha: 0.3 });
  tierGlow(g, u, rx, ry);
  g.ellipse(0, 17, rx, ry).stroke({ width: 2, color: col, alpha: 0.9 });
  body.addChild(g);
  if ((u.tier ?? 1) >= 3) eliteFlag(t.flag, col, dir);
  t.troop = [];
  t.soldier = null;
  const starX = art ? drawTroopArt(t, u, art, col, dir) : drawDots(t, u, input, dir);
  const bars = new Graphics();
  const w = 36;
  bars.rect(-w / 2, 22, w, 4).fill({ color: INK, alpha: 0.6 });
  bars.rect(-w / 2, 22, (w * u.troops) / u.maxTroops, 4).fill(0x7cc15a);
  bars.rect(-w / 2, 26, w, 3).fill({ color: INK, alpha: 0.6 });
  bars.rect(-w / 2, 26, (w * u.morale) / 100, 3).fill(0xe6b33a);
  if (u.confused > 0) for (let k = 0; k < 3; k++) bars.circle(-12 + k * 12, -34, 3.5).fill(0xf4d03f).stroke({ width: 1, color: INK });
  body.addChild(bars);
  const name = new Text({ text: u.name.slice(0, 6), style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 11, fill: 0xffffff, stroke: { color: 0x1a120c, width: 3 } }), resolution: 3 });
  name.anchor.set(0.5, 0);
  t.tag.addChild(name);
  // 병종 표지는 막대 왼쪽에: 바로 아래 칸에 부대가 있어도 가려지지 않는다
  const badge = new Graphics().svg(unitIconSvg(u.type));
  badge.position.set(-34, 13);
  body.addChild(badge);
  if (isAdvisor(u)) fanBadge(body, 18, 13);
  tierStars(body, u, starX, -26);
}

/** 발밑 빛: 2단계는 은빛 테, 3단계는 금빛으로 환하다 */
function tierGlow(g: Graphics, u: BattleUnit, rx: number, ry: number) {
  const tier = u.tier ?? 1;
  if (tier < 2) return;
  if (tier === 2) { g.ellipse(0, 17, rx + 3, ry + 2).stroke({ width: 1.8, color: 0xe8edf5, alpha: 0.85 }); return; }
  for (const [grow, alpha] of [[9, 0.16], [6, 0.22], [3, 0.3]]) g.ellipse(0, 17, rx + grow, ry + grow * 0.6).fill({ color: 0xffd34d, alpha });
  g.ellipse(0, 17, rx + 3, ry + 2).stroke({ width: 2, color: 0xffd34d, alpha: 0.95 });
}

/** 3단계 부대의 금빛 깃발: 세력색 천에 금테와 금 창끝. 뒤쪽에 서서 바람에 흔들린다 */
function eliteFlag(g: Graphics, col: number, dir: number) {
  const x = -dir * 6, w = -dir; // 앞을 보는 쪽의 반대로 나부낀다
  g.moveTo(x, 8).lineTo(x, -41).stroke({ width: 2.4, color: INK }).moveTo(x, 8).lineTo(x, -41).stroke({ width: 1.2, color: 0xf2c94c });
  g.poly([x, -48, x + 3, -42, x, -39, x - 3, -42]).fill(0xf2c94c).stroke({ width: 1, color: INK });
  const cloth = [x, -41, x + w * 22, -38, x + w * 16, -31, x + w * 22, -25, x, -24];
  g.poly(cloth).stroke({ width: 4, color: INK });
  g.poly(cloth).fill(col).stroke({ width: 2.2, color: 0xf2c94c });
}

/** 병종 단계 표시: 2단계 은별 하나, 3단계 금별 둘 */
function tierStars(body: Container, u: BattleUnit, x: number, y: number) {
  const tier = u.tier ?? 1;
  if (tier < 2) return;
  const g = new Graphics();
  for (let k = 0; k < tier - 1; k++) {
    const cx = x - k * 9, pts: number[] = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? 2.2 : 5; pts.push(cx + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.poly(pts).fill(tier >= 3 ? 0xf2c94c : 0xdfe3ea).stroke({ width: 1, color: INK });
  }
  body.addChild(g);
}
const WOOD_DARK = 0xb08a58;

function drawToken(t: Token, u: BattleUnit, col: number, selected: boolean) {
  const { body } = t;
  body.removeChildren().forEach((c) => c.destroy({ children: true }));
  t.tag.removeChildren().forEach((c) => c.destroy());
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
  g.roundRect(10, -25, 16, 16, 2).fill(TYPE_COLOR[u.type]).stroke({ width: 1, color: INK });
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
  if (isAdvisor(u)) fanBadge(body, 11, 6);
  tierStars(body, u, -14, -22);
  // 깃발 (뒤쪽 왼편, 바람에 흔들린다)
  t.flag.clear();
  t.flag.moveTo(-16, -8).lineTo(-16, -38).stroke({ width: 1.6, color: INK });
  const gold = (u.tier ?? 1) >= 3;
  t.flag.moveTo(-16, -38).lineTo(-2, -35).lineTo(-4, -28).lineTo(-16, -27).closePath().fill(col).stroke({ width: gold ? 2 : 1, color: gold ? 0xf2c94c : INK });
}

/** 성벽 모서리의 궁병탑: 앞벽 토막으로 쌓은 탑 위에 수비군 궁병이 선다. 그림이 없으면 간단한 망루로 대신한다 */
function drawTowers(box: Container, b: BattleState, color: string) {
  box.removeChildren().forEach((c) => c.destroy({ children: true }));
  const w = T * 0.96, h = T * 1.35, art = getSettings().units === 'art' ? troopArt('archer', 1, color) : null;
  for (const t of towersUp(b)) {
    const one = new Container(), g = new Graphics(), stone = getSettings().units !== 'token' ? towerArt(b.fort!.level, w, h) : null;
    one.position.set((t.at % b.width + 0.5) * T, (Math.floor(t.at / b.width) + 1) * T - 3);
    g.ellipse(0, -1, w * 0.62, 7).fill({ color: INK, alpha: 0.35 });
    // 세력색 깃발
    g.moveTo(w * 0.4, -h + 8).lineTo(w * 0.4, -h - 26).stroke({ width: 2, color: INK });
    g.poly([w * 0.4, -h - 26, w * 0.4 + 15, -h - 21, w * 0.4, -h - 15]).fill(color).stroke({ width: 1, color: INK });
    one.addChild(g);
    if (stone) one.addChild(stone.back);
    else g.rect(-w / 2, -h, w, h).fill(WALL_LOOK[b.fort!.level - 1]?.face ?? WALL_LOOK[0].face).stroke({ width: 1.5, color: INK });
    if (art) {
      const s = new Sprite(smooth(art));
      s.anchor.set(0.5, 0.985);
      s.scale.set(-0.27, 0.27); // 공격군 쪽(왼쪽)을 본다
      s.position.set(0, -h * 0.7);
      one.addChild(s);
    } else {
      const m = new Graphics();
      for (const x of [-9, 0, 9]) m.circle(x, -h - 4, 4).fill(0xe8c9a0).stroke({ width: 1, color: INK }).rect(x - 4, -h, 8, 9).fill(color).stroke({ width: 1, color: INK });
      one.addChild(m);
    }
    const over = new Graphics();
    if (stone) {
      one.addChild(stone.front);
      over.rect(-w / 2, -h * 0.77, w, h * 0.77).stroke({ width: 1, color: INK, alpha: 0.45 });
    } else for (const x of [-0.5, -0.17, 0.16]) over.rect(x * w, -h - 2, w * 0.34, 9).fill(WALL_LOOK[b.fort!.level - 1]?.top ?? WALL_LOOK[0].top).stroke({ width: 1, color: INK });
    // 맞은 뒤에는 남은 내구도를 막대로 보인다
    if (t.hp < TOWER.hp) over.rect(-17, -8, 34, 5).fill({ color: INK, alpha: 0.8 }).rect(-16, -7, 32 * (t.hp / TOWER.hp), 3).fill(0xe0a33a);
    one.addChild(over);
    box.addChild(one);
  }
}

/** 비·눈·안개. 움직임을 줄이도록 설정한 기기에서는 멈춰 있다 */
function makeWeather(sky: SkyId, w: number, h: number, own: OwnTextures): { node: Container; step: (dt: number) => void } {
  const node = new Container();
  node.eventMode = 'none';
  const bits: { g: Graphics | Sprite; vx: number; vy: number }[] = [];
  const add = (g: Graphics | Sprite, vx: number, vy: number) => { g.position.set(Math.random() * w, Math.random() * h); node.addChild(g); bits.push({ g, vx, vy }); };
  if (sky === 'rain') for (let i = 0; i < 110; i++) add(new Graphics().moveTo(0, 0).lineTo(-3, 15).stroke({ width: 1.3, color: 0xe4eef8, alpha: 0.4 }), -3, 15);
  if (sky === 'snow') for (let i = 0; i < 90; i++) add(new Graphics().circle(0, 0, 1.4 + Math.random() * 2).fill({ color: 0xffffff, alpha: 0.8 }), -0.3 - Math.random() * 0.6, 0.7 + Math.random() * 0.8);
  if (sky === 'fog') {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d')!, grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(240,244,246,.42)'); grad.addColorStop(1, 'rgba(240,244,246,0)');
    g.scale(2, 1); g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    const t = own.from(c);
    for (let i = 0; i < 12; i++) { const s = new Sprite(t); s.anchor.set(0.5); s.scale.set(1.5 + Math.random() * 1.2); add(s, 0.12 + Math.random() * 0.2, 0); }
  }
  const mask = new Graphics().rect(0, 0, w, h).fill(0xffffff);
  if (bits.length) { node.addChild(mask); node.mask = mask; }
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const pad = sky === 'fog' ? 440 : 16;
  return {
    node,
    step: (dt) => {
      if (still) return;
      for (const { g, vx, vy } of bits) {
        g.x += vx * dt; g.y += vy * dt;
        if (g.x > w + pad) g.x = -pad; else if (g.x < -pad) g.x = w + pad;
        if (g.y > h + 16) g.y = -16;
      }
    },
  };
}

export function BattleView({ battle, colors, faces, highlight, look, onTile, camera, onZoom }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<{ world: Container; over: Graphics; ring: Graphics; works: Container; fort: Graphics; towers: Container; units: Container; tags: Container; tips: Container; fx: Container; app: Application } | null>(null);
  const tokensRef = useRef(new Map<string, Token>());
  const prevRef = useRef<{ snap: Map<string, Snap>; logLen: number; fort?: Record<number, number>; towers?: ArcherTower[] } | null>(null);
  const textScale = useRef(1);
  const camRef = useRef<{ zoom: number; by: (k: number) => void; show: (x: number, y: number) => void }>({ zoom: 1, by: () => {}, show: () => {} });
  useImperativeHandle(camera, () => ({ by: (k) => camRef.current.by(k) }), []);
  const hoverRef = useRef<string | null>(null); // 마우스가 있는 칸
  const offRef = useRef(() => {});
  const propsRef = useRef({ battle, colors, faces, highlight, look, onTile, onZoom });

  useEffect(() => {
    const host = hostRef.current!;
    let destroyed = false;
    const app = new Application();
    const own = new OwnTextures();
    const tokens = tokensRef.current;
    (async () => {
      await app.init({ resizeTo: host, background: 0x2b2520, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
      if (destroyed) { app.destroy(true); return; }
      host.appendChild(app.canvas);
      const world = new Container();
      app.stage.addChild(world);
      // 지형은 한 장으로 구워 둔다
      const b0 = propsRef.current.battle;
      let bake = () => {};
      if (getSettings().units !== 'token') {
        const [pack] = await Promise.all([loadPack(b0), getSettings().units === 'art' ? loadUnitArt(Object.values(propsRef.current.faces ?? {})) : null]);
        if (destroyed) return; // 앱은 화면을 닫을 때 이미 지웠다
        await loadWorksArt();
        if (destroyed) return; // 앱은 화면을 닫을 때 이미 지웠다
        const ground = new Sprite(own.from(paintField(b0, propsRef.current.look, T, pack)));
        ground.setSize(b0.width * T, b0.height * T);
        world.addChild(ground, drawMarks(b0, true, b0.setpiece ? campSprite(T) : null));
      } else {
        const baked = own.add(RenderTexture.create({ width: b0.width * T, height: b0.height * T, resolution: 2 }));
        bake = () => {
          const terrain = drawTerrain(b0);
          app.renderer.render({ container: terrain, target: baked });
          terrain.destroy({ children: true });
        };
        bake();
        world.addChild(new Sprite(baked));
      }
      const works = new Container();
      const fort = new Graphics();
      const towers = new Container(); // 성벽 모서리의 궁병탑
      world.addChild(works, fort, towers);
      // 하늘: 땅과 성에만 빛을 입히고, 비·눈은 부대 위로, 안개는 부대 아래로 옅게 지나간다
      const sky = propsRef.current.look.sky ?? 'clear';
      if (sky !== 'clear') {
        const tint = new Graphics().rect(0, 0, b0.width * T, b0.height * T).fill(SKY_TINT[sky]);
        tint.blendMode = 'multiply';
        world.addChild(tint);
      }
      const weather = makeWeather(sky, b0.width * T, b0.height * T, own);
      const over = new Graphics();
      const ring = new Graphics();
      const units = new Container();
      units.sortableChildren = true;
      const tags = new Container();
      const tips = new Container();
      const fx = new Container();
      world.addChild(...(sky === 'fog' ? [weather.node, over, ring, units] : [over, ring, units, weather.node]), tags, tips, fx);
      world.eventMode = 'static';
      world.hitArea = new Rectangle(-T * 2, -T * 2, (b0.width + 4) * T, (b0.height + 4) * T); // 가장자리 부대는 전장 밖을 살짝 눌러도 받는다
      world.on('pointertap', (e) => {
        if (dragged) return; // 전장을 끌던 손을 뗀 것은 칸을 고른 것이 아니다
        const p = world.toLocal(e.global);
        const { battle: b, highlight: h } = propsRef.current;
        const c = tapTile(b, h, p.x / T, p.y / T, e.pointerType === 'mouse' ? 0 : TAP_SLACK / (T * world.scale.x));
        if (c) propsRef.current.onTile(c.x, c.y);
      });
      // 카메라: 처음에는 전장 전체를 보이고, 두 손가락·휠·단추로 키우고 끌어서 옮긴다
      const cam = camRef.current;
      let dragged = false;
      const place = (x: number, y: number) => {
        const s = world.scale.x, w = b0.width * T * s, h = b0.height * T * s;
        // 화면보다 작은 쪽은 가운데에, 큰 쪽은 가장자리까지만
        const keep = (v: number, size: number, screen: number) => (size + 24 * s <= screen + 1 ? (screen - size) / 2 : Math.min(12 * s, Math.max(screen - size - 12 * s, v)));
        world.position.set(keep(x, w, app.screen.width), keep(y, h, app.screen.height));
      };
      /** 화면의 (px, py)를 붙잡은 채 크기를 바꾼다 */
      const zoomTo = (z: number, px: number, py: number) => {
        const x = (px - world.x) / world.scale.x, y = (py - world.y) / world.scale.y;
        cam.zoom = Math.min(MAX_ZOOM, Math.max(1, z));
        if (cam.zoom < 1.02) cam.zoom = 1;
        fit();
        place(px - x * world.scale.x, py - y * world.scale.y);
        propsRef.current.onZoom?.(cam.zoom > 1);
      };
      cam.by = (k) => {
        zoomTo(cam.zoom * k, app.screen.width / 2, app.screen.height / 2);
        // 단추로 키우면 고른 부대가 보이는 쪽으로
        const { battle: b, highlight: h } = propsRef.current;
        const u = k > 1 ? b.units.find((v) => v.id === h.selected) : undefined;
        if (u) cam.show((u.x + 0.5) * T, (u.y + 0.5) * T);
      };
      cam.show = (x, y) => {
        if (cam.zoom <= 1) return;
        const s = world.scale.x, sx = world.x + x * s, sy = world.y + y * s, m = T * 1.5 * s;
        if (sx > m && sy > m && sx < app.screen.width - m && sy < app.screen.height - m) return; // 이미 잘 보인다
        place(app.screen.width / 2 - x * s, app.screen.height / 2 - y * s);
      };
      const fit = () => {
        const b = propsRef.current.battle;
        const s = Math.min(app.screen.width / (b.width * T + 24), app.screen.height / (b.height * T + 24)) * cam.zoom;
        world.scale.set(s);
        // 좁은 화면에서는 전장이 작아지므로 글자를 키워 읽히게 한다
        textScale.current = Math.min(1.75, Math.max(1, 0.82 / s));
        for (const t of tokens.values()) t.tag.scale.set(textScale.current);
        for (const c of tips.children) c.scale.set(textScale.current);
        place(world.x, world.y);
      };
      fit();
      propsRef.current.onZoom?.(false);
      // 휴대폰에서 넓은 결전 전장은 칸이 너무 작아 누르기 어렵다. 두 군대가 보이는 데서 조금 키워 시작한다
      const cell = T * world.scale.x, up = b0.units.filter((u) => !u.routed);
      if (cell < 16 && up.length) {
        zoomTo(20 / cell, 0, 0);
        const mid = (k: 'x' | 'y') => (up.reduce((n, u) => n + u[k], 0) / up.length + 0.5) * T * world.scale.x;
        place(app.screen.width / 2 - mid('x'), app.screen.height / 2 - mid('y'));
      }
      app.renderer.on('resize', fit);
      // 휴대폰이 뒤에 둔 게임의 그래픽 메모리를 비웠다가 되살리면, 구워 둔 지형은 저절로 돌아오지 않는다
      // (resetState: Pixi가 예전 그래픽의 자리를 기억해 이름 하나가 검게 나오는 것을 막는다)
      app.canvas.addEventListener('webglcontextrestored', () => { app.renderer.resetState(); bake(); draw(); });
      const fingers = new Map<number, { x: number; y: number }>();
      const at = (ev: MouseEvent) => { const r = app.canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
      let grab: { x: number; y: number; wx: number; wy: number } | null = null, pinch: { d: number; zoom: number } | null = null;
      const hold = () => {
        const [p, q] = [...fingers.values()];
        pinch = p && q ? { d: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)), zoom: cam.zoom } : null;
        grab = p && !q ? { ...p, wx: world.x, wy: world.y } : null;
      };
      app.canvas.addEventListener('pointerdown', (ev) => {
        if (!fingers.size) dragged = false;
        fingers.set(ev.pointerId, at(ev));
        if (fingers.size > 1) dragged = true;
        hold();
      });
      const drag = (ev: PointerEvent) => {
        if (!fingers.has(ev.pointerId)) return;
        const p = at(ev);
        fingers.set(ev.pointerId, p);
        const [a, c] = [...fingers.values()];
        if (pinch && c) zoomTo(pinch.zoom * (Math.hypot(a.x - c.x, a.y - c.y) / pinch.d), (a.x + c.x) / 2, (a.y + c.y) / 2);
        else if (grab && cam.zoom > 1) {
          if (Math.hypot(p.x - grab.x, p.y - grab.y) > 8) dragged = true;
          if (dragged) place(grab.wx + p.x - grab.x, grab.wy + p.y - grab.y);
        }
      };
      const lift = (ev: PointerEvent) => { if (fingers.delete(ev.pointerId)) hold(); };
      window.addEventListener('pointermove', drag);
      window.addEventListener('pointerup', lift);
      window.addEventListener('pointercancel', lift);
      offRef.current = () => {
        window.removeEventListener('pointermove', drag);
        window.removeEventListener('pointerup', lift);
        window.removeEventListener('pointercancel', lift);
      };
      app.canvas.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const p = at(ev);
        zoomTo(cam.zoom * Math.exp(-ev.deltaY * 0.0015), p.x, p.y);
      }, { passive: false });
      // 파란 칸에 마우스를 올리면 거기서 칠 수 있는 범위를 미리 보여 준다 (손가락은 올릴 수 없으니 뺀다)
      const hover = (key: string | null) => {
        if (hoverRef.current === key) return;
        hoverRef.current = key;
        drawRange();
      };
      world.on('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        const p = world.toLocal(e.global);
        hover(`${Math.floor(p.x / T)},${Math.floor(p.y / T)}`);
      });
      world.on('pointerleave', () => hover(null));
      layersRef.current = { world, over, ring, works, fort, towers, units, tags, tips, fx, app };

      // 움직임: 미끄러지는 이동, 돌진, 흔들림, 깃발 펄럭임
      app.ticker.add((tk: Ticker) => {
        const dt = tk.deltaTime * (getSettings().speed === 2 ? 2.2 : 1); // 빠르게: 연출을 두 배 남짓 빨리
        weather.step(tk.deltaTime);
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
          if (t.troop.length || t.soldier) {
            // 걷는 중이면 걸음 그림, 돌진 중이면 공격 그림, 아니면 가끔 숨쉬듯 들썩
            const walking = Math.abs(t.tx - t.node.x) + Math.abs(t.ty - t.node.y) > 1.5;
            const f = t.lunge ? 2 : walking ? (Math.floor(t.phase * 3) % 2 ? 1 : 0) : 0;
            if (t.soldier) t.soldier.texture = t.frames[f];
            if (t.soldier) t.soldier.y = t.baseY + (walking ? 0 : Math.sin(t.phase * 1.5) * 0.6);
            t.troop.forEach((m, i) => {
              const step = Math.floor(t.phase * 3 + i * 0.7) % 2 ? 1 : 0;
              m.sp.texture = m.frames[t.lunge ? 2 : walking ? step : 0];
              m.sp.y = m.y + (walking ? -step * (t.type === 'cavalry' ? 2.5 : 1) : Math.sin(t.phase * 1.5 + i * 1.3) * 0.5);
            });
            if (walking && t.type === 'cavalry' && Math.random() < dt * 0.35) dust(t.node.x, t.node.y + 18);
          }
          t.phase += dt * 0.08;
          t.flag.skew.y = Math.sin(t.phase) * 0.06;
          t.tag.position.set(t.node.x, t.node.y + 28);
          t.node.zIndex = t.node.y;
          if (t.fade > 0) {
            t.fade -= dt / 40;
            t.node.alpha = t.tag.alpha = Math.max(0, t.fade);
            if (t.fade <= 0) { t.node.destroy({ children: true }); t.tag.destroy({ children: true }); tokens.delete(id); }
          }
        }
        // 결전: 불타는 배에서 바람을 타고 날리는 불티와 강바람 결
        const rv = propsRef.current.battle.river;
        if (rv && fx.children.length < 160) {
          const wx = rv.wind === 'se' ? -1 : 1;
          for (const k of Object.keys(rv.fire)) {
            if (Math.random() > dt * 0.05) continue;
            const i = Number(k), g = new Graphics();
            const smoke = Math.random() < 0.35;
            g.circle(0, 0, smoke ? 6 + Math.random() * 7 : 2 + Math.random() * 3).fill({ color: smoke ? 0x4a4440 : Math.random() < 0.5 ? 0xf2a63b : 0xe2572a, alpha: smoke ? 0.4 : 0.9 });
            g.position.set((i % b0.width + 0.2 + Math.random() * 0.6) * T, (Math.floor(i / b0.width) + 0.5) * T);
            Object.assign(g, { life: 45 + Math.random() * 30, vx: wx * (0.5 + Math.random() * 0.7), vy: -0.6 - Math.random() * 0.6 });
            fx.addChild(g);
          }
          if (Math.random() < dt * 0.04) {
            const g = new Graphics();
            g.moveTo(-26, 0).quadraticCurveTo(-8, -5, 8, 0).quadraticCurveTo(18, 3, 28, -1).stroke({ width: 1.6, color: 0xffffff, alpha: 0.5 });
            g.rotation = Math.PI / 5;
            g.position.set(Math.random() * b0.width * T, Math.random() * b0.height * T);
            Object.assign(g, { life: 55, vx: wx * 2.6, vy: wx * 1.9 });
            fx.addChild(g);
          }
        }
        // 효과(피해 숫자·불꽃·화살)
        for (const f of [...fx.children]) {
          const d = f as Container & { life?: number; vy?: number; vx?: number; vg?: number; aim?: boolean };
          d.life = (d.life ?? 60) - dt;
          d.vy = (d.vy ?? -0.6) + (d.vg ?? 0) * dt;
          d.y += d.vy * dt;
          d.x += (d.vx ?? 0) * dt;
          if (d.aim) d.rotation = Math.atan2(d.vy, d.vx ?? 0); // 화살은 날아가는 쪽을 본다
          d.alpha = d.vg ? 1 : Math.min(1, d.life / 20); // 화살·돌은 닿을 때까지 또렷하게
          if (d.life <= 0) d.destroy({ children: true });
        }
      });
      draw();
    })();
    return () => {
      destroyed = true;
      offRef.current();
      layersRef.current = null;
      tokens.clear();
      prevRef.current = null;
      if (app.renderer) app.destroy(true, { children: true });
      own.clear();
    };
  }, []);

  // 새 props를 넣고 다시 그린다 (렌더 중에는 ref를 건드리지 않는다)
  useEffect(() => { propsRef.current = { battle, colors, faces, highlight, look, onTile, onZoom }; draw(); });

  // 키워서 볼 때는 고른 부대나 지금 움직이는 적이 화면 밖에 있지 않게 한다
  const focus = battle.units.find((u) => u.id === highlight.selected && !u.routed);
  const focusAt = focus ? `${focus.x},${focus.y}` : null;
  useEffect(() => {
    if (!focusAt) return;
    const [x, y] = focusAt.split(',').map(Number);
    camRef.current.show((x + 0.5) * T, (y + 0.5) * T);
  }, [focusAt, highlight.selected]);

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

  /** 말발굽 흙먼지 */
  function dust(x: number, y: number) {
    const g = new Graphics();
    g.circle(0, 0, 3 + Math.random() * 5).fill({ color: 0xcdb68a, alpha: 0.6 });
    g.position.set(x + (Math.random() - 0.5) * 34, y + (Math.random() - 0.5) * 6);
    Object.assign(g, { life: 20 + Math.random() * 12, vx: (Math.random() - 0.5) * 0.5, vy: -0.3 });
    layersRef.current?.fx.addChild(g);
  }

  /** 포물선으로 날아가 life 뒤에 (x, y)에 닿는다 */
  function lob(g: Graphics, x0: number, y0: number, x: number, y: number, life: number, vg: number, aim: boolean) {
    g.position.set(x0, y0);
    Object.assign(g, { life, vx: (x - x0) / life, vy: (y - y0) / life - (vg * life) / 2, vg, aim });
    layersRef.current!.fx.addChild(g);
  }

  function lobStone(x0: number, y0: number, x: number, y: number) {
    const g = new Graphics();
    g.circle(0, 0, 8).fill(0x8f8b82).stroke({ width: 1.5, color: INK }).circle(-2, -3, 3).fill(0xbdb8ac);
    lob(g, x0, y0, x, y, 34, 0.32, false);
  }

  /** 화살비. 병종 단계가 높을수록 굵고, 3단계는 금빛이다 */
  function volley(x0: number, y0: number, x: number, y: number, n: number, tier: number) {
    for (let i = 0; i < n; i++) {
      const g = new Graphics();
      g.moveTo(-9, 0).lineTo(7, 0).stroke({ width: tier >= 2 ? 2.2 : 1.6, color: INK });
      g.poly([10, 0, 5, -2.5, 5, 2.5]).fill(tier >= 3 ? 0xffd34d : 0xe2e6ee).poly([-10, -2, -6, 0, -10, 2]).fill(0xf4ecd8);
      lob(g, x0 + (Math.random() - 0.5) * 30, y0 + (Math.random() - 0.5) * 12, x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 22, 22 + Math.random() * 10, 0.22, true);
    }
  }

  /** 병종마다 다른 공격 연출. 쏘는 공격이면 true */
  function strike(from: Token, u: BattleUnit, x: number, y: number): boolean {
    const L = layersRef.current!;
    const dx = x - from.tx, dy = y - from.ty, len = Math.hypot(dx, dy) || 1;
    const tier = u.tier ?? 1; // 단계가 높을수록 크고 화려하게
    if (u.type === 'catapult') {
      // 큰 돌이 높이 솟았다 떨어진다
      from.lunge = { dx: 0, dy: 0, t: 0 };
      lobStone(from.tx, from.ty - 24, x, y);
      return true;
    }
    if (u.type === 'archer') {
      // 화살비: 단계마다 굵어지고, 연노병은 금빛 화살을 두 차례 쏜다
      from.lunge = { dx: 0, dy: 0, t: 0 };
      const shoot = (n: number) => volley(from.tx, from.ty - 14, x, y, n, tier);
      shoot([7, 10, 12][tier - 1]);
      if (tier >= 3) setTimeout(() => { if (layersRef.current === L) shoot(8); }, getSettings().speed === 2 ? 110 : 230);
      return true;
    }
    // 기병·충차는 깊이 들이받고, 창병은 제자리에서 창을 내지른다
    const reach = u.type === 'cavalry' ? 0.6 : u.type === 'ram' ? 0.45 : 0.2;
    from.lunge = { dx: dx * reach, dy: dy * reach, t: 0 };
    if (u.type === 'cavalry') {
      const n = [12, 20, 28][tier - 1];
      for (let i = 0; i < n; i++) dust(from.tx + (dx * 0.6 * i) / n, from.ty + (dy * 0.6 * i) / n + 18);
      // 철기병부터는 돌격의 바람 줄기가 뒤에 남는다
      if (tier >= 2) for (const off of tier >= 3 ? [-15, -7, 1, 9] : [-11, 3]) {
        const g = new Graphics();
        g.poly([24, 0, -30, -1.8, -30, 1.8]).fill({ color: tier >= 3 ? 0xffd34d : 0xffffff, alpha: 0.85 });
        g.rotation = Math.atan2(dy, dx);
        g.position.set(from.tx + dx * 0.2 - (dy / len) * off, from.ty + dy * 0.2 + (dx / len) * off);
        Object.assign(g, { life: 22, vx: (dx / len) * 2.2, vy: (dy / len) * 2.2 });
        L.fx.addChild(g);
      }
    }
    if (u.type === 'spear' && tier >= 3) {
      // 극병: 둘레를 크게 베는 금빛 궤적
      const g = new Graphics(), a = Math.atan2(dy, dx);
      g.arc(0, 0, 36, a - 1.5, a + 1.5).stroke({ width: 9, color: 0xffd34d, alpha: 0.55, cap: 'round' }).arc(0, 0, 36, a - 1.3, a + 1.3).stroke({ width: 3, color: 0xffffff, alpha: 0.95, cap: 'round' });
      g.position.set(from.tx, from.ty);
      Object.assign(g, { life: 26, vy: 0 });
      L.fx.addChild(g);
    }
    if (u.type === 'spear') for (const off of tier >= 2 ? [-14, -7, 0, 7, 14] : [-9, 0, 9]) {
      const g = new Graphics();
      g.poly([22, 0, 10, -3.5, -20, -1, -20, 1, 10, 3.5]).fill({ color: 0xffffff, alpha: 0.9 }).stroke({ width: 1, color: 0x5a6a80 });
      g.rotation = Math.atan2(dy, dx);
      g.position.set(from.tx + dx * 0.35 - (dy / len) * off, from.ty + dy * 0.35 + (dx / len) * off);
      Object.assign(g, { life: 18, vx: (dx / len) * 1.6, vy: (dy / len) * 1.6 });
      L.fx.addChild(g);
    }
    return false;
  }

  /** 고른 부대의 사거리 테두리. 움직일 수 있는 칸에 마우스가 있으면 그 자리 기준으로 그린다 */
  function drawRange() {
    const L = layersRef.current;
    if (!L) return;
    L.ring.clear();
    const { battle: b, highlight: h } = propsRef.current;
    const u = b.units.find((v) => v.id === h.selected);
    if (!u) return;
    const at = hoverRef.current && h.move.has(hoverRef.current) ? hoverRef.current : `${u.x},${u.y}`;
    const [cx, cy] = at.split(',').map(Number);
    const outline = (inside: Set<string>, strokes: [number, number][]) => {
      for (const [width, color] of strokes) {
        for (const key of inside) {
          const [x, y] = key.split(',').map(Number);
          const l = x * T, t = y * T;
          if (!inside.has(`${x},${y - 1}`)) L.ring.moveTo(l, t).lineTo(l + T, t);
          if (!inside.has(`${x},${y + 1}`)) L.ring.moveTo(l, t + T).lineTo(l + T, t + T);
          if (!inside.has(`${x - 1},${y}`)) L.ring.moveTo(l, t).lineTo(l, t + T);
          if (!inside.has(`${x + 1},${y}`)) L.ring.moveTo(l + T, t).lineTo(l + T, t + T);
        }
        L.ring.stroke({ width, color, alpha: 0.9, cap: 'round' });
      }
    };
    // 책사의 지휘가 닿는 범위는 보라색 테두리 (적 책사를 골라도 보인다). 계략을 고르는 중이면 그 계략의 범위만 보이고, 치료는 초록이다
    const aura = h.aura === undefined ? (commandRate(b, u) > 0 ? { range: COMMAND.range, heal: false } : null) : h.aura;
    if (aura) {
      const far = aura.range;
      const near = new Set<string>();
      for (let y = Math.max(0, cy - far); y <= Math.min(b.height - 1, cy + far); y++)
        for (let x = Math.max(0, cx - far); x <= Math.min(b.width - 1, cx + far); x++) if (Math.abs(x - cx) + Math.abs(y - cy) <= far) near.add(`${x},${y}`);
      outline(near, [[10, 0x7a35a8], [3, 0xe6ccff]].map(([w, c], i) => [w, aura.heal ? [0x1e7a3e, 0xd6ffd9][i] : c])); // 궁병이면 사거리 테두리와 겹치므로 그 밖으로 삐져나오게 굵게
    }
    if (!h.rangeFrom) return;
    const cells = new Set(h.rangeFrom(cx, cy));
    // 바로 옆부터 칠 수 있으면 가운데 칸에는 선을 긋지 않는다 (발석차는 못 치는 안쪽을 비워 보여 준다)
    const inside = new Set(cells);
    if (UNIT_INFO[u.type].minRange <= 1) inside.add(at);
    for (const key of cells) {
      const [x, y] = key.split(',').map(Number);
      L.ring.rect(x * T, y * T, T, T).fill({ color: 0xd8372c, alpha: 0.16 });
    }
    outline(inside, [[5, 0xfff1dc], [2.5, 0xc4261d]]);
  }

  function draw() {
    const L = layersRef.current;
    if (!L) return;
    const { battle: b, colors, highlight, faces } = propsRef.current;
    let movedAny = false;
    const art = getSettings().units !== 'token' && layWorks(L.works, b, T);
    drawFort(L.fort, b, art, colors);
    drawTowers(L.towers, b, '#' + colors.defend.toString(16).padStart(6, '0'));
    L.over.clear();
    const box = (key: string, color: number, a: number, w: number) => {
      const [x, y] = key.split(',').map(Number);
      L.over.rect(x * T + 2, y * T + 2, T - 4, T - 4).fill({ color, alpha: a }).stroke({ width: w, color, alpha: 0.75 });
    };
    if (highlight.threat) for (const key of highlight.threat) {
      const [x, y] = key.split(',').map(Number);
      L.over.rect(x * T + 1, y * T + 1, T - 2, T - 2).fill({ color: 0xe0612a, alpha: 0.3 }).stroke({ width: 1, color: 0xb8401a, alpha: 0.5 });
    }
    if (highlight.strike) for (const key of highlight.strike) if (!highlight.move.has(key)) {
      const [x, y] = key.split(',').map(Number);
      L.over.rect(x * T + 2, y * T + 2, T - 4, T - 4).fill({ color: 0xe0483c, alpha: 0.24 }).stroke({ width: 1, color: 0xc4261d, alpha: 0.4 });
    }
    drawRange();
    for (const key of highlight.move) box(key, getSettings().units !== 'token' ? 0x6fd0ff : 0x2e86c1, getSettings().units !== 'token' ? 0.27 : 0.2, 1.5);
    for (const key of highlight.attack) box(key, 0xa8322d, 0.25, 2.5);
    for (const key of highlight.special) box(key, 0x7d3c98, 0.25, 2.5);

    // 칸 위의 글: 예상 피해, 성공 확률
    L.tips.removeChildren().forEach((c) => c.destroy());
    for (const [key, text] of highlight.tips ?? []) {
      const [x, y] = key.split(',').map(Number);
      const t = new Text({ text, style: new TextStyle({ fontFamily: TITLE_FONT, fontSize: 13, fill: 0xfff3c4, stroke: { color: 0x7a1712, width: 4 } }), resolution: 3 });
      t.anchor.set(0.5, 0);
      t.position.set(x * T + T / 2, y * T + 1);
      t.scale.set(textScale.current);
      L.tips.addChild(t);
    }

    const tokens = tokensRef.current;
    const prev = prevRef.current;
    const newLines = prev ? b.log.slice(0, Math.max(0, b.log.length - prev.logLen)) : [];
    const fireHit = newLines.some((l) => (l.includes('화계') && l.includes('피해')) || l.includes('화공!') || l.startsWith('불타는 배') || l.includes('오소의 군량'));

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
        const tag = new Container();
        tag.scale.set(textScale.current);
        L.tags.addChild(tag);
        t = { node, body, tag, flag, tx: px, ty: py, shake: 0, lunge: null, fade: 0, phase: Math.random() * 6, soldier: null, frames: [], troop: [], type: u.type, baseY: 18 };
        tokens.set(u.id, t);
      }
      if (t.tx !== px || t.ty !== py) movedAny = true;
      t.tx = px; t.ty = py;
      const col = (u.forceId ? colors.forces?.[u.forceId] : undefined) ?? (u.side === 'attack' ? colors.attack : colors.defend);
      if (getSettings().units !== 'token') drawSoldier(t, u, col, u.id === highlight.selected, u.officerId ? faces?.[u.officerId] : undefined);
      else { t.soldier = null; drawToken(t, u, col, u.id === highlight.selected); }
      if (b.tiles[u.y * b.width + u.x] === 'water') t.body.addChildAt((art && boatSprite()) || drawBoat(col), 0);
    }

    // 지난 그림과 비교해 맞은 부대·친 부대를 찾아 연출한다
    let hits = 0, arrows = 0;
    if (prev) {
      for (const u of b.units) {
        const p = prev.snap.get(u.id);
        if (!p) continue;
        const loss = p.troops - u.troops;
        const t = tokens.get(u.id);
        if (!t || !loss) continue;
        if (loss < 0) { floatText(`+${(-loss).toLocaleString()}`, t.tx, t.ty - 26, 0x1e6b3a); continue; } // 치료로 되찾은 병사
        t.shake = 22;
        floatText(`-${loss.toLocaleString()}`, t.tx, t.ty - 26, 0xa8322d);
        burst(t.tx, t.ty, fireHit);
        // 사거리 안의 적 중 이번에 행동을 마친 부대를 먼저, 없으면 가장 가까운 부대를 친 쪽으로 본다
        let best: { t: Token; score: number; unit: BattleUnit } | null = null;
        for (const a of b.units) {
          if (a.side === u.side || a.routed) continue;
          const d = Math.abs(a.x - u.x) + Math.abs(a.y - u.y);
          const ta = tokens.get(a.id);
          if (!ta || d > rangeOf(a)) continue;
          const pa = prev.snap.get(a.id);
          const score = d - (pa && !pa.acted && (a.done || a.spent) ? 10 : 0);
          if (!best || score < best.score) best = { t: ta, score, unit: a };
        }
        hits++;
        const shot = b.fort?.towers?.filter((w) => w.target === u.id && w.day > (prev.towers?.find((o) => o.at === w.at)?.day ?? 0)) ?? [];
        if (shot.length) {
          for (const w of shot) volley((w.at % b.width + 0.5) * T, (Math.floor(w.at / b.width) - 0.3) * T, t.tx, t.ty, 5, 1);
          arrows++;
        } else if (best) {
          if (strike(best.t, best.unit, t.tx, t.ty)) arrows++;
        }
      }
    }
    // 성문·성벽이 깎이거나 무너지면
    let crash = false;
    if (prev?.fort && b.fort) {
      const all: [number, number, number | undefined][] = Object.keys(prev.fort).map((k) => [Number(k), prev.fort![Number(k)], b.fort!.hp[Number(k)]]);
      for (const w of prev.towers ?? []) if (w.hp > 0) all.push([w.at, w.hp, b.fort.towers?.find((o) => o.at === w.at)?.hp || undefined]); // 궁병탑도 같은 연출
      for (const [i, before, now] of all) {
        if (now === before) continue;
        const cx = (i % b.width) * T + T / 2, cy = Math.floor(i / b.width) * T + T / 2;
        if (now === undefined) { floatText('무너짐!', cx, cy - 20, 0xa8322d); burst(cx, cy, false); burst(cx, cy + 8, false); crash = true; }
        else { floatText(`-${before - now}`, cx, cy - 22, 0x6b5233); burst(cx, cy, false); }
        hits++;
        // 방금 행동을 마친 공격군 가운데 닿는 부대가 친 것으로 본다
        const by = b.units.find((a) => {
          const d = Math.abs(a.x - (i % b.width)) + Math.abs(a.y - Math.floor(i / b.width));
          return a.side === 'attack' && !a.routed && (a.done || a.spent) && !prev.snap.get(a.id)?.acted && d <= rangeOf(a) && d >= UNIT_INFO[a.type].minRange;
        });
        const tb = by && tokens.get(by.id);
        if (tb && strike(tb, by, cx, cy)) arrows++;
      }
    }
    if (prev) {
      if (crash) play('rout');
      if (arrows) play('arrow');
      if (fireHit) play('fire');
      if (hits) setTimeout(() => play('hit'), arrows ? 250 : 80);
      else if (movedAny) play('move');
      if (b.units.some((u) => u.routed && !prev.snap.get(u.id)?.routed)) setTimeout(() => play('rout'), 300);
    }
    prevRef.current = {
      snap: new Map(b.units.map((u) => [u.id, { troops: u.troops, x: u.x, y: u.y, acted: u.done || !!u.spent, routed: u.routed, side: u.side }])),
      logLen: b.log.length,
      fort: b.fort ? { ...b.fort.hp } : undefined,
      towers: b.fort?.towers?.map((w) => ({ ...w })),
    };
  }

  return (
    <div className="map-host battle-host">
      <div ref={hostRef} className="battle-canvas" />
    </div>
  );
}

