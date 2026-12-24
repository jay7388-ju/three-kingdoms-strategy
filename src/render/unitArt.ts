// 병종 그림 (jay가 제미나이로 만든 그림, scripts/battle/units.py로 다듬음).
// 파란 옷·술 장식을 세력색으로 물들이고, 장수는 둥근 초상화 메달로 만든다.
import type { UnitType } from '../battle/types';
import { headCrop, portraitUrl, type PortraitInput } from './portrait';

const CELL = { w: 216, h: 180 }; // scripts/battle/units.py와 같아야 한다
/** 병종이 놓인 [줄, 칸]. 병사 줄은 단계만큼 오른쪽 칸을 쓴다 */
const SPOT: Record<UnitType, [number, number]> = { spear: [0, 0], cavalry: [1, 0], archer: [2, 0], ram: [3, 0], catapult: [3, 1] };

let atlas: HTMLImageElement | null = null;
const cells = new Map<string, HTMLCanvasElement>();
const medals = new Map<string, HTMLCanvasElement>();

const loadImage = (src: string) => new Promise<HTMLImageElement | null>((ok) => {
  const im = new Image();
  im.onload = () => ok(im);
  im.onerror = () => ok(null);
  im.src = src;
});

/** 전투를 열 때 한 번: 병종 그림과 나선 장수들의 얼굴을 미리 읽는다 */
export async function loadUnitArt(faces: PortraitInput[]) {
  await Promise.all([
    atlas ? null : loadImage(`${import.meta.env.BASE_URL}battle/units.webp`).then((im) => { atlas = im; }),
    ...faces.filter((f) => !medals.has(f.id)).map(async (f) => {
      const im = await loadImage(portraitUrl(f));
      if (im) medals.set(f.id, medal(im, f.id));
    }),
  ]);
}

/** 초상화의 얼굴 부분만 둥글게 자른다 (Portrait의 head와 같은 자리) */
function medal(im: HTMLImageElement, id: string): HTMLCanvasElement {
  const size = 96, crop = headCrop(id), w = size / crop.size;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  g.clip();
  g.drawImage(im, -crop.x * w, -crop.y * w * 1.25, w, w * 1.25);
  return c;
}

export const officerMedal = (id: string) => medals.get(id) ?? null;

/** 세력색으로 물들인 병졸 그림. 그림이 없으면 null (도트로 대신한다) */
export function troopArt(type: UnitType, tier: number, color: string): HTMLCanvasElement | null {
  if (!atlas) return null;
  const [row, first] = SPOT[type];
  const col = row === 3 ? first : Math.max(0, Math.min(2, tier - 1));
  const key = `${row}|${col}|${color}`;
  const hit = cells.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = CELL.w; c.height = CELL.h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(atlas, col * CELL.w, row * CELL.h, CELL.w, CELL.h, 0, 0, CELL.w, CELL.h);
  const id = g.getImageData(0, 0, CELL.w, CELL.h), d = id.data;
  const n = parseInt(color.slice(1), 16), to = [n >> 16, (n >> 8) & 255, n & 255];
  for (let i = 0; i < d.length; i += 4) {
    const max = d[i + 2];
    // 파랑이 뚜렷한 곳만. 쇠붙이의 옅은 푸른빛은 채도가 낮아 남는다
    if (!d[i + 3] || max < 30 || max <= d[i] || max <= d[i + 1]) continue;
    const sat = (max - Math.min(d[i], d[i + 1])) / max;
    const k = Math.max(0, Math.min(1, (sat - 0.3) / 0.2));
    if (!k) continue;
    const lit = max / 165; // 그림의 천 파랑을 1로 본 밝기
    for (let e = 0; e < 3; e++) {
      const v = lit <= 1 ? to[e] * lit : to[e] + (255 - to[e]) * Math.min(1, (lit - 1) * 0.7);
      d[i + e] += (v - d[i + e]) * k;
    }
  }
  g.putImageData(id, 0, 0);
  cells.set(key, c);
  return c;
}
