// 병사 그림(도트): jay의 "[게임] RPG"(의용군 전기)에서 쓰던 코드 생성 픽셀 아트를 이 게임에 맞게 옮겼다.
// 그림 파일 없이 캔버스에 칸을 찍어 그리고, 바깥선·윗빛을 입힌다. 머리는 2.5배로 크게 (SD 비율).
// 얼굴 차림(투구·관·수염·머리색)은 초상화 조합기와 같은 값을 써서 초상화와 어울리게 한다.
import type { UnitType } from '../battle/types';
import { PAINTED, portraitTraits, type PortraitInput } from './portrait';

const SPN = 30, SPH = 36;

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}

type Head = 'straw' | 'helm' | 'crown' | 'band' | 'cap' | 'hat' | 'scholar';
type Weapon = 'pike' | 'halberd' | 'lance' | 'spear' | 'glaive' | 'sword' | 'bow' | 'fan';
interface Look {
  A: string; // 옷 색
  head: Head;
  wpn: Weapon;
  beard: null | 'short' | 'long' | 'wild';
  hair: string;
  skin: string;
  plume: string | null;
  trim: string | null;
  cape: string | null;
  band: string;
  hatc: string;
  shield: string | null;
  quiver: boolean;
  female?: boolean;
}

export interface SpriteInput {
  type: UnitType;
  color: string; // 세력색
  officer: PortraitInput | null; // 장수가 없으면 수비대
  ruler: boolean;
  trooper?: boolean; // 장수를 따르는 병졸: 머리가 작고 무기·방패가 커서 병종이 한눈에 보인다
  tier?: number; // 병종 단계 1~3: 2단계는 은빛 장식, 3단계는 금빛 장식·붉은 술·마갑
}

const SKIN = ['#f2c49c', '#e8b48a', '#dba57c', '#c99068'];

function lookOf(u: SpriteInput): Look {
  const A = u.ruler ? shade(u.color, -0.15) : u.color;
  const L: Look = {
    A, head: u.type === 'archer' ? 'cap' : 'helm', wpn: u.type === 'archer' ? 'bow' : 'spear', beard: null,
    hair: '#22160e', skin: SKIN[0], plume: null, trim: null, cape: null, band: shade(u.color, -0.3), hatc: '#26222a',
    shield: u.type === 'spear' ? shade(u.color, -0.45) : null, quiver: u.type === 'archer',
  };
  if ((u.tier ?? 1) >= 2) L.trim = '#c9ccd4';
  if ((u.tier ?? 1) >= 3) { L.trim = '#e2b23a'; L.plume = L.head === 'helm' ? '#d83a2a' : null; }
  if (u.trooper) {
    const tier = u.tier ?? 1;
    if (u.type === 'spear') L.wpn = tier >= 3 ? 'halberd' : 'pike';
    if (u.type === 'cavalry') L.wpn = 'lance';
    if (u.type === 'archer') { L.head = 'straw'; L.trim = null; }
    L.plume = u.type === 'cavalry' ? (tier >= 3 ? '#d83a2a' : '#f0e8d0') : null;
    return L;
  }
  if (!u.officer) return L;
  const t = portraitTraits(u.officer);
  L.hair = t.hair === '#1c1a1a' ? '#22160e' : t.hair;
  L.skin = SKIN[Math.max(0, SKIN.findIndex((_, i) => i === ['#f6dcc4', '#f0d0b2', '#e8c3a0', '#dcb08c'].indexOf(t.skin.base)))];
  L.beard = t.beard === 'mustache' || t.beard === 'goatee' ? 'short' : t.beard === 'full' ? 'wild' : t.beard === 'long' ? 'long' : null;
  L.head = t.headwear === 'helmet' ? 'helm' : t.headwear === 'crown' ? 'crown' : t.headwear === 'scholar' ? 'scholar' : t.headwear === 'band' ? 'band' : 'hat';
  if (u.type === 'archer' && L.head === 'helm') L.head = 'cap';
  L.plume = L.head === 'helm' ? (u.officer.war >= 85 ? '#d83a2a' : shade(u.color, 0.2)) : null;
  L.trim = u.ruler || u.officer.leadership >= 85 ? '#e2b23a' : null;
  if (u.ruler) L.cape = shade(A, -0.45);
  if (u.type !== 'archer') {
    if (u.officer.war < 60 && u.officer.intelligence >= 80) L.wpn = 'fan';
    else if (u.officer.war >= 85) L.wpn = 'glaive';
    else if (u.officer.war < 70) L.wpn = 'sword';
  }
  if (u.officer.war >= 80) L.shield = null; // 맹장은 방패 없이
  if ((u.tier ?? 1) >= 2) L.trim = L.trim ?? '#c9ccd4';
  if ((u.tier ?? 1) >= 3) { L.trim = '#e2b23a'; if (L.head === 'helm') L.plume = '#d83a2a'; if (u.type === 'spear' && L.wpn === 'spear') L.wpn = 'glaive'; }
  if (PAINTED.has(u.officer.id) || u.officer.female) { // 여성 장수: 수염 없이 머리띠
    L.beard = null; L.head = 'band'; L.band = '#a83040'; L.hair = '#2a1a14'; L.plume = null; L.skin = SKIN[0];
    L.female = true;
  }
  return L;
}

const cache = new Map<string, HTMLCanvasElement>();

/** frame: 0 서 있기, 1 걷기, 2 공격 */
export function unitSprite(u: SpriteInput, frame: 0 | 1 | 2): HTMLCanvasElement {
  const key = `${u.type}|${u.trooper ? 't' : ''}|${u.tier ?? 1}|${u.color}|${u.ruler}|${u.officer ? `${u.officer.id}|${u.officer.female ? 'f' : ''}|${u.officer.age >= 56 ? 2 : u.officer.age >= 30 ? 1 : 0}` : '-'}|${frame}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const lk = lookOf(u);
  const N = SPN * 2, NH = SPH * 2;
  const c0 = document.createElement('canvas');
  c0.width = N; c0.height = NH;
  const c = c0.getContext('2d')!;
  const OX = 3, OY = SPH - 27;
  let HK = 0, HA = 0, HB = 0, HX = 0, HY = 0;
  const R = (x: number, y: number, w: number, h: number, col: string | null) => {
    if (!col) return;
    c.fillStyle = col;
    if (HK) {
      const x0 = Math.round(HA + (x - HX) * HK), y0 = Math.round(HB + (y - HY) * HK);
      c.fillRect(x0, y0, Math.round(HA + (x + w - HX) * HK) - x0, Math.round(HB + (y + h - HY) * HK) - y0);
    } else c.fillRect((x + OX) * 2, (y + OY) * 2, w * 2, h * 2);
  };
  const F = (x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x + OX * 2, y + OY * 2, w, h); };
  const A = lk.A, L = shade(A, 0.35), LL = shade(A, 0.6), D = shade(A, -0.32), DD = shade(A, -0.55);
  const skin = lk.skin, skinD = shade(skin, -0.18), hair = lk.hair, boot = '#2c2018', cloth = '#3a3438';
  const wood = '#7a4a22', woodL = '#a06a36', steel = '#e2e6ee', steelD = '#9aa2b0', gold = lk.trim ?? '#d8a838';
  const atk = frame === 2, f = frame === 1;
  const shaded = (x: number, y: number, w: number, h: number, b: string) => { R(x, y, w, h, b); R(x, y, 1, h, shade(b, 0.3)); R(x + w - 1, y, 1, h, shade(b, -0.3)); R(x, y + h - 1, w, 1, shade(b, -0.3)); };

  const head0 = (hx: number, hy: number) => {
    if (lk.female) { R(hx - 1, hy + 1, 4, 11, hair); R(hx - 2, hy + 4, 2, 7, hair); }
    R(hx, hy + 1, 9, 8, skin); R(hx, hy + 7, 9, 1, skinD); R(hx + 1, hy + 8, 7, 1, skinD);
    R(hx, hy + 1, 3, 6, hair); R(hx + 3, hy + 1, 6, 2, hair); R(hx + 2, hy + 4, 1, 2, skinD); R(hx + 3, hy + 4, 1, 1, skinD);
    R(hx + 6, hy + 4, 1, 2, '#16100c'); R(hx + 7, hy + 4, 1, 1, '#ffffff'); R(hx + 5, hy + 3, 3, 1, shade(hair, 0.1)); R(hx + 8, hy + 6, 1, 1, skinD); R(hx + 6, hy + 7, 2, 1, '#b0584a');
    const bd = lk.beard, bc = hair !== '#22160e' ? hair : '#1a1410';
    if (bd === 'short') { R(hx + 4, hy + 7, 5, 2, bc); R(hx + 6, hy + 7, 2, 1, '#b0584a'); }
    if (bd === 'long') { R(hx + 3, hy + 6, 6, 3, bc); R(hx + 4, hy + 9, 5, 3, bc); R(hx + 5, hy + 12, 3, 2, bc); R(hx + 6, hy + 7, 2, 1, '#7a3030'); R(hx + 4, hy + 9, 1, 4, shade(bc, 0.25)); }
    if (bd === 'wild') { R(hx + 2, hy + 6, 7, 3, bc); R(hx + 1, hy + 5, 2, 4, bc); R(hx + 3, hy + 9, 6, 2, bc); R(hx + 6, hy + 7, 2, 1, '#8a3030'); R(hx + 5, hy + 2, 4, 1, bc); }
    const hd = lk.head;
    if (hd === 'helm') {
      R(hx - 1, hy - 1, 11, 4, D); R(hx - 1, hy - 1, 11, 1, L); R(hx, hy - 2, 9, 1, D); R(hx + 2, hy - 3, 5, 1, D); R(hx + 3, hy - 3, 2, 1, L); R(hx - 1, hy + 3, 3, 4, D);
      R(hx + 9, hy + 1, 1, 2, lk.trim ? gold : DD); R(hx + 2, hy + 2, 8, 1, lk.trim ? gold : LL);
      if (lk.plume) { R(hx + 3, hy - 6, 2, 3, lk.plume); R(hx + 1, hy - 7, 3, 2, lk.plume); R(hx, hy - 6, 1, 2, shade(lk.plume, -0.3)); }
    }
    if (hd === 'crown') { R(hx, hy - 1, 9, 2, '#2a2228'); R(hx + 1, hy - 3, 7, 2, '#2a2228'); R(hx - 1, hy - 1, 11, 1, gold); R(hx + 2, hy - 4, 5, 1, gold); R(hx + 4, hy - 5, 1, 1, '#d83a2a'); }
    if (hd === 'band') { R(hx - 1, hy, 3, 3, hair); R(hx, hy - 1, 9, 2, hair); R(hx - 1, hy + 1, 10, 2, lk.band); R(hx - 3, hy + 2, 2, 3, lk.band); R(hx + 2, hy - 2, 5, 1, hair); }
    if (hd === 'straw') { const s = '#d9b566'; R(hx + 3, hy - 4, 3, 1, s); R(hx + 1, hy - 3, 7, 1, s); R(hx - 1, hy - 2, 11, 2, s); R(hx - 4, hy, 17, 2, s); R(hx - 4, hy + 1, 17, 1, shade(s, -0.35)); R(hx + 3, hy - 4, 1, 4, shade(s, 0.4)); R(hx + 7, hy - 3, 1, 3, shade(s, -0.2)); }
    if (hd === 'cap') { R(hx - 1, hy, 10, 3, D); R(hx, hy - 1, 8, 1, L); R(hx + 7, hy + 2, 4, 1, D); }
    if (hd === 'hat') { const hc = lk.hatc; R(hx, hy - 1, 9, 3, hc); R(hx + 2, hy - 4, 5, 3, hc); R(hx + 3, hy - 5, 3, 1, hc); R(hx + 2, hy - 4, 1, 3, shade(hc, 0.3)); R(hx - 1, hy + 1, 11, 1, shade(hc, 0.2)); }
    if (hd === 'scholar') { const hc = '#2a2a3a'; R(hx, hy - 1, 9, 3, hc); R(hx + 1, hy - 4, 7, 3, hc); R(hx + 1, hy - 4, 7, 1, shade(hc, 0.35)); R(hx - 2, hy + 1, 3, 1, hc); R(hx - 3, hy + 2, 2, 3, hc); }
  };
  const head = (hx: number, hy: number) => {
    HK = u.trooper ? 1.8 : 2.5; HX = hx; HY = hy; HA = (hx + 4.5 + OX) * 2 - 4.5 * HK; HB = (hy + 9 + OY) * 2 - 9 * HK;
    head0(hx, hy);
    const Fx = (v: number) => Math.round(HA + (v - hx) * HK), Fy = (v: number) => Math.round(HB + (v - hy) * HK);
    c.fillStyle = '#16100c'; c.fillRect(Fx(6), Fy(4), 2, 4);
    c.fillStyle = '#ffffff'; c.fillRect(Fx(6) + 2, Fy(4), 2, 2); c.fillRect(Fx(6), Fy(4), 1, 1);
    c.fillStyle = shade(hair, 0.05); c.fillRect(Fx(5.4), Fy(3.1), 5, 1);
    c.fillStyle = 'rgba(230,110,100,.45)'; c.fillRect(Fx(6.6), Fy(6), 3, 2);
    HK = 0;
  };
  const flagC = u.color;
  const weapon = (wx: number, wy: number, ext: boolean) => {
    const w = lk.wpn, e = ext ? 3 : 0;
    if (w === 'spear') { R(wx + e, wy - 12, 1, 22, wood); R(wx + 1 + e, wy - 12, 1, 22, woodL); R(wx + e, wy - 16, 2, 4, steel); R(wx + e, wy - 17, 1, 1, steel); R(wx - 1 + e, wy - 12, 4, 1, '#c83a2a'); }
    if (w === 'pike' || w === 'halberd') {
      // 병졸의 긴 창: 단계가 오르면 더 길고, 극은 옆날이 달린다
      const top = w === 'halberd' || (u.tier ?? 1) >= 2 ? wy - 20 : wy - 16;
      R(wx + e, top, 1, 26, wood); R(wx + 1 + e, top, 1, 26, woodL);
      R(wx + e - 1, top - 3, 4, 3, steel); R(wx + e, top - 5, 2, 2, steel); R(wx + e - 1, top, 4, 1, '#c83a2a');
      if (w === 'halberd') { R(wx + e + 2, top + 2, 3, 1, steelD); R(wx + e + 4, top - 1, 2, 7, steel); }
    }
    if (w === 'lance') {
      if (ext) { R(8, wy + 1, 16, 1, wood); R(8, wy, 16, 1, woodL); R(23, wy - 1, 2, 3, steel); R(25, wy, 2, 1, steel); }
      else { R(wx, wy - 14, 1, 20, wood); R(wx + 1, wy - 14, 1, 20, woodL); R(wx - 1, wy - 17, 4, 3, steel); R(wx, wy - 18, 2, 1, steel); R(wx + 2, wy - 13, 4, 3, flagC); }
    }
    if (w === 'glaive') { R(wx + e, wy - 12, 2, 22, wood); R(wx + e, wy - 12, 1, 22, shade(wood, 0.25)); R(wx + e - 1, wy - 17, 4, 6, steel); R(wx + e + 2, wy - 19, 2, 8, steel); R(wx + e + 3, wy - 20, 1, 4, steelD); R(wx + e - 1, wy - 12, 5, 1, gold); }
    if (w === 'sword') { R(wx + 1 + e, wy - 9, 1, 11, steel); R(wx + 2 + e, wy - 9, 1, 10, steelD); R(wx + e, wy + 1, 4, 1, gold); R(wx + 1 + e, wy + 2, 2, 2, wood); }
    if (w === 'bow') {
      // 몸보다 큰 활. 시위를 당기면 화살이 뒤로 물러난다
      R(wx, wy - 13, 2, 2, woodL); R(wx + 2, wy - 11, 2, 3, wood); R(wx + 4, wy - 8, 2, 13, wood); R(wx + 5, wy - 7, 1, 11, woodL); R(wx + 2, wy + 5, 2, 3, wood); R(wx, wy + 8, 2, 2, woodL);
      const pull = ext ? 3 : 0;
      R(wx, wy - 11, 1, 9, '#f4f0e6'); R(wx, wy + 1, 1, 7, '#f4f0e6'); R(wx - pull, wy - 2, 1, 3, '#f4f0e6');
      R(wx - pull, wy - 1, 8, 1, '#f4f0e6'); R(wx + 8 - pull, wy - 2, 2, 3, steel);
    }
    if (w === 'fan') { R(wx + 1, wy - 1, 1, 4, wood); R(wx - 1, wy - 6, 5, 5, '#f4ecd8'); R(wx - 2, wy - 5, 1, 3, '#f4ecd8'); R(wx + 4, wy - 5, 1, 3, '#f4ecd8'); R(wx, wy - 6, 3, 1, '#d8ccb0'); }
  };
  const banner = (bx: number, by: number) => { if (u.trooper) return; R(bx, by, 1, 15, '#3a2a1a'); R(bx + 1, by, 5, 5, flagC); R(bx + 1, by, 5, 1, shade(flagC, 0.35)); R(bx + 1, by + 5, 4, 1, shade(flagC, -0.3)); R(bx + 2, by + 2, 2, 1, '#f0e8d0'); };
  const humanoid = (robe: boolean) => {
    if (!robe) {
      const l1 = f ? -1 : 0, l2 = f ? 1 : 0;
      R(9 + l1, 19, 3, 4, cloth); R(13 + l2, 19, 3, 4, shade(cloth, -0.2)); R(9 + l1, 22, 4, 2, boot); R(13 + l2, 22, 4, 2, boot);
      if (lk.cape) { R(5, 12, 3, 10, lk.cape); R(5, 12, 1, 10, shade(lk.cape, 0.25)); R(5, 21, 3, 1, shade(lk.cape, -0.3)); }
      shaded(8, 12, 9, 7, A); R(9, 13, 5, 1, L); R(11, 14, 1, 3, D); R(8, 18, 9, 1, gold); R(8, 19, 9, 2, D); R(8, 19, 9, 1, DD);
      R(7, 12, 3, 3, L); R(7, 12, 3, 1, LL); R(15, 12, 3, 3, L);
      R(6, 13, 2, 5, D); R(6, 17, 2, 2, skinD);
      if (lk.quiver) { R(4, 7, 3, 10, '#6a4020'); R(4, 7, 1, 10, '#8a5a30'); R(4, 6, 1, 2, '#eeeae0'); R(6, 5, 1, 3, '#eeeae0'); R(5, 6, 1, 1, '#c83a2a'); }
    } else {
      R(8, 12, 10, 11, A); R(8, 12, 1, 11, L); R(17, 12, 1, 11, D); R(8, 22, 10, 1, DD); R(12, 12, 2, 11, shade(A, 0.15)); R(8, 17, 10, 1, lk.trim ? gold : shade(A, -0.25));
      R(6, 13, 3, 6, A); R(6, 13, 1, 6, L); R(9, 22, 3, 2, boot); R(14, 22, 3, 2, boot);
    }
    head(8, 3);
    if (lk.shield && u.trooper) {
      // 창병 병졸: 몸을 가리는 네모난 큰 방패
      const sc = lk.shield; shaded(2, 10, 9, 13, sc); R(3, 11, 7, 1, shade(sc, 0.4)); R(6, 11, 1, 11, shade(sc, 0.25)); R(4, 14, 5, 4, gold); R(5, 15, 3, 2, D);
    } else if (lk.shield && !robe) {
      const sc = lk.shield, rows = [[2, 5], [1, 7], [0, 9], [0, 9], [0, 9], [0, 9], [1, 7], [2, 5]];
      rows.forEach(([o, w], i) => R(3 + o, 12 + i, w, 1, sc));
      R(4, 13, 2, 5, shade(sc, 0.35)); R(8, 14, 2, 5, shade(sc, -0.3)); R(6, 15, 3, 3, gold); R(7, 16, 1, 1, '#fff4c0'); R(5, 12, 5, 1, shade(sc, 0.2));
    }
    const ax = atk ? 18 : 16, ay = atk ? 14 : 15;
    if (lk.wpn !== 'bow') { R(ax - 1, 13, 3, 3, robe ? A : L); R(ax, ay, 3, 3, skin); } else { R(15, 13, 3, 3, robe ? A : L); R(17, 14, 3, 2, skin); }
    weapon(ax + 1, ay + 1, atk);
  };

  const robe = lk.wpn === 'fan';
  if (u.type === 'ram') {
    // 충차: 지붕 덮은 수레에 매단 통나무. 공격 그림에서는 통나무가 앞으로 나간다
    const wd = '#6a4020', wl = '#9a6634', roof = '#5a4a3a';
    const push = atk ? 3 : f ? 1 : 0;
    for (const wx of [3, 17]) { R(wx, 19, 5, 5, '#2c2018'); R(wx + 1, 20, 3, 3, wl); R(wx + 2, 21, 1, 1, '#2c2018'); }
    R(1, 12, 23, 8, wd); R(1, 12, 23, 1, wl); R(1, 19, 23, 1, shade(wd, -0.3));
    for (let x = 3; x < 23; x += 4) R(x, 13, 1, 6, shade(wd, -0.2));
    R(-1, 8, 27, 4, roof); R(0, 6, 25, 2, roof); R(3, 4, 19, 2, shade(roof, 0.2)); R(-1, 11, 27, 1, shade(roof, -0.3));
    R(5 + push, 15, 22, 3, '#8a5a2a'); R(5 + push, 15, 22, 1, '#b07a44'); R(26 + push, 14, 3, 5, steelD); R(27 + push, 15, 2, 3, steel);
    R(8, 9, 3, 3, skin); R(14, 9, 3, 3, skin);
    banner(0, -8);
  } else if (u.type === 'catapult') {
    // 발석차: 나무 틀에 긴 팔, 끝에 돌. 공격 그림에서는 팔이 일어서 돌을 던진다
    const wd = '#6a4020', wl = '#9a6634';
    for (const wx of [2, 16]) { R(wx, 19, 5, 5, '#2c2018'); R(wx + 1, 20, 3, 3, wl); }
    R(0, 17, 24, 3, wd); R(0, 17, 24, 1, wl);
    R(7, 8, 2, 10, wd); R(15, 8, 2, 10, wd); R(7, 8, 10, 2, wl); R(8, 12, 8, 1, '#c8b890');
    if (atk) { R(11, -4, 2, 16, '#8a5a2a'); R(10, -7, 4, 3, '#4a3a2a'); R(16, -10, 3, 3, '#9a9a92'); }
    else { for (let k = 0; k < 9; k++) R(4 + k * 2, 16 - k, 2, 2, '#8a5a2a'); R(1, 14, 4, 3, '#4a3a2a'); R(2, 12, 3, 2, '#9a9a92'); R(19, 5, 3, 4, '#3a3028'); }
    R(18, 13, 3, 3, skin); R(18, 16, 3, 3, A);
    banner(-2, -4);
  } else if (u.type === 'cavalry') {
    const hc = '#8c5c34', hL = shade(hc, 0.3), hD = shade(hc, -0.35), mane = '#1e140c';
    const legs = f ? [[5, 20], [8, 19], [15, 20], [18, 19]] : [[5, 19], [8, 20], [15, 19], [18, 20]];
    for (const [x, y] of legs) { R(x, y, 2, 5 - (y - 19), hD); R(x, 23, 2, 1, '#140c06'); }
    R(4, 13, 16, 7, hc); R(4, 13, 16, 1, hL); R(4, 19, 16, 1, hD); R(5, 20, 14, 1, hD); R(3, 14, 1, 5, hc);
    R(17, 9, 4, 7, hc); R(18, 6, 4, 5, hc); R(19, 4, 5, 4, hc); R(22, 5, 3, 3, hc); R(24, 6, 1, 2, hD); R(21, 5, 1, 1, '#120a06'); R(19, 2, 2, 3, hD); R(17, 6, 2, 8, mane); R(18, 4, 2, 3, mane);
    R(0, 13, 3, 2, mane); R(-1, 14, 2, 6, mane); R(1, 15, 1, 4, shade(mane, 0.2));
    R(20, 7, 4, 1, '#3a2a1a'); R(22, 8, 1, 4, '#3a2a1a');
    R(7, 12, 8, 6, flagC); R(7, 12, 8, 1, shade(flagC, 0.35)); R(7, 17, 8, 1, shade(flagC, -0.35)); R(8, 14, 6, 1, gold);
    banner(2, -6);
    R(10, 13, 4, 5, cloth); R(10, 17, 4, 2, boot);
    shaded(9, 5, 8, 8, A); R(10, 6, 4, 1, L); R(8, 5, 3, 3, L); R(15, 5, 3, 3, L); R(9, 11, 8, 1, gold);
    head(8, -4);
    const ax = atk ? 18 : 16;
    R(ax - 1, 6, 3, 3, L); R(ax, 8, 3, 2, skin); weapon(ax + 1, 9, atk);
  } else if (robe) { banner(2, 2); humanoid(true); } else { banner(2, 1); humanoid(false); }

  // 고운 무늬 (갑옷 미늘)
  if (u.type !== 'cavalry' && u.type !== 'ram' && u.type !== 'catapult' && !robe) { for (let yy = 26; yy < 37; yy += 3) for (let xx = 18 + (yy % 2); xx < 33; xx += 3) F(xx, yy, 2, 1, shade(A, -0.25)); F(17, 25, 1, 12, shade(A, 0.45)); }
  if (u.type === 'cavalry' && (u.tier ?? 1) >= 3) for (let yy = 27; yy < 39; yy += 2) for (let xx = 9 + (yy % 4); xx < 40; xx += 4) F(xx, yy, 2, 1, '#c9ccd4'); // 호표기: 말 갑옷
  if (u.type === 'cavalry') { for (let yy = 12; yy < 23; yy += 3) for (let xx = 19 + (yy % 2); xx < 33; xx += 3) F(xx, yy, 2, 1, shade(A, -0.25)); F(10, 28, 18, 1, 'rgba(255,255,255,.18)'); }
  if (robe) { F(24, 26, 1, 20, shade(A, 0.4)); F(18, 36, 16, 1, shade(A, -0.3)); }

  // 윗빛 + 바깥선
  const id = c.getImageData(0, 0, N, NH), d = id.data;
  const src = new Uint8ClampedArray(d);
  const o2 = (i: number) => src[i * 4 + 3] > 0;
  for (let y = 0; y < NH; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (!o2(i)) continue;
    let k = 0;
    if (y > 0 && !o2(i - N)) k += 0.25;
    if (x > 0 && !o2(i - 1)) k += 0.12;
    if (y < NH - 1 && !o2(i + N)) k -= 0.28;
    if (x < N - 1 && !o2(i + 1)) k -= 0.14;
    if (!k) continue;
    for (let ch = 0; ch < 3; ch++) { const v = src[i * 4 + ch]; d[i * 4 + ch] = k > 0 ? v + (255 - v) * k : v * (1 + k); }
  }
  const op = (i: number) => d[i * 4 + 3] > 0;
  const out: number[] = [];
  for (let y = 0; y < NH; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (op(i)) continue;
    if ((x > 0 && op(i - 1)) || (x < N - 1 && op(i + 1)) || (y > 0 && op(i - N)) || (y < NH - 1 && op(i + N))) out.push(i);
  }
  for (const i of out) { d[i * 4] = 24; d[i * 4 + 1] = 16; d[i * 4 + 2] = 12; d[i * 4 + 3] = 255; }
  c.putImageData(id, 0, 0);
  cache.set(key, c0);
  return c0;
}
