// 성벽·성문·배·군량 창고·본영 그림 (jay가 제미나이로 만든 그림, scripts/battle/works.py로 다듬음).
// 그림을 못 읽으면 null을 돌려주고, BattleView가 코드 그림으로 대신한다.
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import type { BattleState } from '../battle/types';

type Box = [number, number, number, number]; // works.webp 안의 자리 [x, y, 너비, 높이]
/** 성 단계별 조각. 세로벽은 A, B를 번갈아 이으면 무늬가 이어진다 */
const FORT: Record<'front' | 'gate' | 'sideA' | 'sideB' | 'rubble', [Box, Box, Box]> = {
  front: [[0, 0, 228, 216], [0, 220, 228, 217], [0, 441, 227, 218]],
  gate: [[232, 0, 228, 215], [232, 220, 228, 217], [231, 441, 227, 218]],
  sideA: [[464, 0, 120, 113], [464, 220, 114, 113], [462, 441, 122, 112]],
  sideB: [[588, 0, 120, 113], [582, 220, 114, 113], [588, 441, 122, 112]],
  rubble: [[712, 0, 254, 196], [700, 220, 252, 195], [714, 441, 253, 197]],
};
const PART = {
  ship: [0, 663, 289, 291], shipfire: [293, 663, 291, 291], boat: [588, 663, 207, 103],
  depot: [799, 663, 290, 258], depotfire: [0, 958, 290, 270], camp: [294, 958, 306, 283],
} satisfies Record<string, Box>;

let sheet: Texture | null = null;
const cut = new Map<string, Texture>();

/** 전투를 열 때 한 번 읽는다 */
export async function loadWorksArt(): Promise<boolean> {
  if (sheet) return true;
  const im = new Image();
  im.src = `${import.meta.env.BASE_URL}battle/works.webp`;
  try { await im.decode(); } catch { return false; }
  const t = Texture.from(im);
  t.source.autoGenerateMipmaps = true;
  t.source.updateMipmaps();
  sheet = t;
  return true;
}

function sprite(box: Box): Sprite {
  const key = box.join();
  let t = cut.get(key);
  if (!t) { t = new Texture({ source: sheet!.source, frame: new Rectangle(...box) }); cut.set(key, t); }
  return new Sprite(t);
}

/** 너비를 맞춰 (cx, bottom)에 세운다 */
function stand(box: Box, cx: number, bottom: number, w: number): Sprite {
  const s = sprite(box);
  s.anchor.set(0.5, 1);
  s.setSize(w, (w * box[3]) / box[2]);
  s.position.set(cx, bottom);
  return s;
}

/** 물 위 부대가 탄 나룻배 (칸 가운데 기준) */
export const boatSprite = (): Sprite | null => (sheet ? stand(PART.boat, 0, 27, 58) : null);
/** 결전의 본영 */
export const campSprite = (T: number): Sprite | null => (sheet ? stand(PART.camp, 0, T * 0.3, T * 1.12) : null);

/** 궁병탑의 몸통과, 병사 앞을 가리는 앞쪽 성가퀴. 앞벽 그림의 가운데 토막(성가퀴 셋)을 쓴다 */
export function towerArt(level: number, w: number, h: number): { back: Sprite; front: Sprite } | null {
  if (!sheet) return null;
  const [x, y, , bh] = FORT.front[Math.min(2, Math.max(0, level - 1))], cutY = 50; // 이 아래가 앞쪽 성가퀴와 벽
  const part = (from: number) => {
    const s = sprite([x + 30, y + from, 130, bh - from]);
    s.setSize(w, (h * (bh - from)) / bh);
    s.position.set(-w / 2, -h + (h * from) / bh);
    return s;
  };
  return { back: part(0), front: part(cutY) };
}

/** 아래 칸이 성벽이나 성문이면 위에서 본 세로벽으로 그린다 */
export const isSideWall = (b: BattleState, i: number) =>
  b.tiles[i] !== 'gate' && b.fort?.hp[i + b.width] !== undefined && ['wall', 'gate'].includes(b.tiles[i + b.width]);

/** 지금 모습의 성벽·배·군량 창고를 box에 다시 늘어놓는다. 그림이 없으면 false */
export function layWorks(box: Container, b: BattleState, T: number): boolean {
  if (!sheet) return false;
  box.removeChildren().forEach((c) => c.destroy());
  const put = (s: Sprite) => box.addChild(s);
  const d = b.depot;
  if (d && (d.known || d.burnt)) put(stand(d.burnt ? PART.depotfire : PART.depot, (d.x + 0.5) * T, (d.y + 1) * T, T * 1.15));
  // 야전의 거점: 공방 터는 장막, 군량 창고는 곳간 (고지는 언덕 위의 깃발뿐)
  for (const s of b.pitched?.sites ?? []) if (s.kind !== 'height') put(stand(s.kind === 'granary' ? PART.depot : PART.camp, (s.x + 0.5) * T, (s.y + 1) * T, T * 1.15));
  // 위 칸부터 놓아야 아래 배가 앞에 온다
  b.tiles.forEach((t, i) => {
    if (t !== 'ship') return;
    const x = i % b.width, y = Math.floor(i / b.width);
    put(stand(b.river?.fire[i] !== undefined ? PART.shipfire : PART.ship, (x + 0.5) * T, (y + 1) * T, T * 1.08));
  });
  if (b.fort) for (const k of Object.keys(b.fort.max)) {
    const i = Number(k), x = i % b.width, y = Math.floor(i / b.width), lv = Math.min(2, Math.max(0, b.fort.level - 1));
    if (b.fort.hp[i] === undefined) { put(stand(FORT.rubble[lv], (x + 0.5) * T, (y + 1) * T, T * 1.05)); continue; }
    const side = isSideWall(b, i);
    const s = sprite(FORT[b.tiles[i] === 'gate' ? 'gate' : side ? (y % 2 ? 'sideB' : 'sideA') : 'front'][lv]);
    // 틈이 보이지 않게 살짝 겹친다. 앞벽은 성가퀴만큼 위로 솟는다
    const up = side ? 0 : 5;
    s.position.set(x * T - 0.3, y * T - up);
    s.setSize(T + 0.6, T + up + 0.4);
    put(s);
  }
  return true;
}
