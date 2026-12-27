// 장수 초상화를 SVG 부품 조합으로 그린다.
// 같은 장수는 늘 같은 얼굴이 나오도록 id로 씨앗을 정하고, 능력치·나이·세력으로 차림을 고른다.
// 실존 인물이나 다른 게임의 그림을 닮게 하지 않고, 어두운 갈색 바탕 + 채색 인물로 그림 초상화와 어울리게 한다.

export interface PortraitInput {
  id: string;
  age: number;
  leadership: number;
  war: number;
  intelligence: number;
  politics: number;
  color: string; // 세력색 (재야는 회색)
  ruler: boolean;
  female?: boolean; // 여성 장수: 수염 없이 긴 머리, 갸름한 얼굴
}

/** 따로 그린 초상화가 있는 장수 (public/portraits/<id>.svg) */
export const PAINTED = new Set(['diaochan', 'sunshangxiang', 'daqiao', 'xiaoqiao', 'zhurong']);
/**
 * jay가 이미지 생성 AI로 만든 가상 인물 초상화 (public/portraits/<id>.webp, 480×600, 얼굴이 가운데 위쪽).
 * 장수 id를 여기에 더하고 그림 파일만 넣으면 그 장수의 초상화가 바뀐다.
 */
export const PHOTOS = new Set([
  'diaochan', 'sunshangxiang',
  'liubei', 'guanyu', 'zhangfei', 'zhugeliang', 'caocao', 'lubu',
  'zhaoyun', 'sunquan', 'zhouyu', 'simayi', 'yuanshao', 'dongzhuo',
  'daqiao', 'xiaoqiao', 'zhurong', 'yuhaneul', 'chaewonbyeol', 'jieunseo',
  'sunjian', 'liuzhang', 'xiahoudun', 'zhangliao',
  'ju', 'jae',
  'machao', 'xuchu', 'huangzhong', 'sunce', 'gaoshun', 'huaxiong',
  'minseoyun', 'nayeonu', 'daeuna', 'yerinji',
  'jisubin', 'soyeona', 'hyerinji', 'minchaerin', 'yujua', 'subina', 'dahyeonseo',
  'haeunbi', 'jiyuna', 'seeuna', 'gaeunseo', 'chaeyujin', 'nahyeonji',
]);

/**
 * 얼굴만 동그랗게 잘라 보일 때의 자리 (초상화 가로·세로에 대한 비율, size는 가로에 대한 비율).
 * 코드로 그린 얼굴은 크게 그려져 있어 넓게 잘라야 투구·수염까지 보여 서로 구별된다.
 */
export function headCrop(id: string): { x: number; y: number; size: number } {
  return PHOTOS.has(id) || PAINTED.has(id) ? { x: 0.28, y: 0.3, size: 0.44 } : { x: 0.15, y: 0.2, size: 0.7 };
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 두 색을 섞는다 (t=0이면 a, 1이면 b) */
function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

const SKINS = [
  { base: '#f6dcc4', mid: '#ecc4a6', shade: '#d49e80', line: '#9a6650' },
  { base: '#f0d0b2', mid: '#e2b692', shade: '#c48d6c', line: '#8c5a42' },
  { base: '#e8c3a0', mid: '#d6a882', shade: '#b47e5c', line: '#7c4c36' },
  { base: '#dcb08c', mid: '#c99570', shade: '#a66e4e', line: '#6c412c' },
];

type Headwear = 'helmet' | 'scholar' | 'crown' | 'topknot' | 'band';
type Beard = 'none' | 'stubble' | 'mustache' | 'goatee' | 'full' | 'long';

/** 얼굴과 차림을 정한다 (그림 없이 확인할 수 있게 따로 뺀다) */
export function portraitTraits(p: PortraitInput) {
  // 나이가 들어도 얼굴이 바뀌지 않도록 난수는 늘 같은 순서로 먼저 뽑는다
  const r = rng(hash(p.id));
  const v = Array.from({ length: 16 }, r);
  const fierce = Math.max(0, Math.min(1, (p.war - 55) / 40)); // 무력이 높을수록 사나운 얼굴
  const wise = Math.max(0, Math.min(1, (p.intelligence - 55) / 40));
  const skin = SKINS[Math.min(3, Math.floor(v[0] * 3 + fierce * 1.4))];
  const armored = p.war >= 72 || (p.leadership >= 80 && p.war >= p.intelligence);
  const headwear: Headwear = p.ruler ? 'crown'
    : armored ? (v[1] < 0.75 ? 'helmet' : 'band')
      : p.intelligence >= 75 || p.politics >= 80 ? 'scholar'
        : v[1] < 0.5 ? 'topknot' : 'band';
  const b = v[2];
  let beard: Beard = 'none';
  if (p.age >= 22) beard = b < 0.25 ? 'stubble' : b < 0.5 ? 'mustache' : 'goatee';
  if (p.age >= 30) beard = b < 0.15 ? 'mustache' : b < 0.45 ? 'goatee' : b < 0.8 ? 'full' : 'long';
  if (p.age >= 30 && fierce > 0.7 && b > 0.55) beard = 'full';
  if (p.age < 26 && v[3] < 0.6) beard = 'none';
  if (p.female) beard = 'none';
  const hair = p.female ? (['#1c1a1a', '#2e1e16', '#3a2418', '#241a1e'][Math.floor(v[4] * 4)]) : p.age >= 68 ? '#d8d4cc' : p.age >= 56 ? '#8d8a86' : p.age >= 48 && v[4] < 0.5 ? '#3e3a38' : '#1c1a1a';
  return {
    r, fierce, wise, skin, armored, headwear, beard, hair,
    faceW: p.female ? 56 + v[5] * 4 : 60 + v[5] * 8 + fierce * 6, // 광대 너비(반)
    jawW: p.female ? 30 + v[6] * 5 : 36 + v[6] * 10 + fierce * 12, // 턱 너비(반)
    chinW: p.female ? 9 + v[7] * 4 : 12 + v[7] * 10 + fierce * 6,
    eyeNarrow: 0.75 + (1 - wise) * 0.2 + v[8] * 0.12,
    eyeTilt: (v[9] - 0.35) * 6 + fierce * 5, // 눈꼬리 올라감
    browThick: p.female ? 2.6 + v[10] : 4 + fierce * 5 + v[10] * 2,
    browAngle: p.female ? fierce * 3 - 1 + v[11] : fierce * 7 - wise * 2 + v[11] * 2,
    seed: Math.floor(v[0] * 90) + 1,
    helmetStyle: Math.floor(v[12] * 3), // 0 깃털 투구, 1 날개 투구, 2 뿔 투구
    noseStyle: Math.floor(v[13] * 3),
    eyeSize: 0.95 + v[14] * 0.2,
    mouthW: p.female ? 9 + v[15] * 3 : 12 + v[15] * 6,
    femaleStyle: Math.floor(v[12] * 3), // 0 올림머리+비녀, 1 높이 묶은 머리, 2 반묶음
  };
}

export function portraitSvg(p: PortraitInput): string {
  const t = portraitTraits(p);
  const { r, skin } = t;
  const cx = 200;
  const L = cx - t.faceW, R = cx + t.faceW;
  const robe = t.armored ? mix(p.color, '#2a2420', 0.45) : mix(p.color, '#f4ead6', p.ruler ? 0.05 : 0.25);
  const robeHi = mix(robe, '#ffffff', 0.25);
  const trim = p.ruler ? '#c9a24a' : mix(p.color, '#1d1a18', 0.55);
  const lineInk = '#2a2220';
  const hairHi = mix(t.hair, '#ffffff', 0.18);

  const defs = `<defs>
<linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3a2b"/><stop offset="1" stop-color="#1f1812"/></linearGradient>
<linearGradient id="light" x1="0" y1="0.2" x2="1" y2="0.5"><stop offset="0" stop-color="#ffe2b0" stop-opacity="0.16"/><stop offset="0.42" stop-color="#c07a40" stop-opacity="0.16"/><stop offset="1" stop-color="#4a200c" stop-opacity="0.5"/></linearGradient>
<radialGradient id="vignette" cx="0.47" cy="0.48" r="0.62"><stop offset="0.45" stop-color="#140d08" stop-opacity="0"/><stop offset="1" stop-color="#140d08" stop-opacity="0.72"/></radialGradient>
<filter id="ink" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="4" seed="${t.seed}"/><feDisplacementMap in="SourceGraphic" scale="26"/><feGaussianBlur stdDeviation="2.2"/></filter>
<filter id="soft"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="soft2"><feGaussianBlur stdDeviation="1.6"/></filter>
<radialGradient id="face" cx="0.45" cy="0.38" r="0.7"><stop offset="0" stop-color="${skin.base}"/><stop offset="0.7" stop-color="${skin.mid}"/><stop offset="1" stop-color="${skin.shade}"/></radialGradient>
<linearGradient id="neck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skin.shade}"/><stop offset="0.6" stop-color="${skin.mid}"/></linearGradient>
<linearGradient id="hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hairHi}"/><stop offset="0.5" stop-color="${t.hair}"/><stop offset="1" stop-color="${mix(t.hair, '#000000', 0.3)}"/></linearGradient>
<linearGradient id="robe" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${robeHi}"/><stop offset="1" stop-color="${robe}"/></linearGradient>
<linearGradient id="metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9aa0a8"/><stop offset="0.45" stop-color="#5c616a"/><stop offset="1" stop-color="#33363c"/></linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1d48a"/><stop offset="1" stop-color="#a87a2c"/></linearGradient>
</defs>`;

  // 배경: 그림 초상화와 어울리는 어두운 갈색 바탕, 세력색 빛, 흐린 산
  const sunX = 80 + r() * 240, sunY = 70 + r() * 60;
  const ridge = (y: number, amp: number) => {
    let d = `M-20 ${y}`;
    for (let x = 0; x <= 440; x += 40) d += ` Q${x - 20} ${y - amp * (0.3 + r())} ${x} ${y - amp * r() * 0.6}`;
    return d + ' L440 520 L-20 520 Z';
  };
  const bg = `<rect width="400" height="500" fill="url(#paper)"/>
<circle cx="${sunX}" cy="${sunY}" r="54" fill="${p.color}" opacity="0.35" filter="url(#soft)"/>
<path d="${ridge(330, 120)}" fill="#8a7458" opacity="0.2" filter="url(#ink)"/>
<path d="${ridge(400, 80)}" fill="#120d09" opacity="0.4" filter="url(#ink)"/>`;

  // 몸: 어깨와 옷
  const shoulders = `M20 520 C30 430 100 392 162 380 L238 380 C300 392 370 430 380 520 Z`;
  let body = `<path d="${shoulders}" fill="url(#robe)" stroke="${lineInk}" stroke-width="2"/>`;
  // 목
  body += `<path d="M174 300 L174 382 Q200 396 226 382 L226 300 Z" fill="url(#neck)"/>`;
  if (t.armored) {
    // 미늘 갑옷 가슴판
    let scales = '';
    for (let y = 400; y < 510; y += 14) {
      for (let x = 120 + ((y / 14) % 2) * 9; x < 285; x += 18) scales += `<path d="M${x} ${y} q9 12 18 0" fill="none" stroke="#2a2d33" stroke-width="1.4" opacity="0.7"/>`;
    }
    body += `<path d="M118 395 Q200 370 282 395 L292 520 L108 520 Z" fill="url(#metal)" stroke="${lineInk}" stroke-width="2"/>${scales}`;
    // 어깨 갑주
    const pauldron = `<path d="M60 455 C62 410 110 385 150 388 C140 420 120 450 98 470 Z" fill="url(#metal)" stroke="${lineInk}" stroke-width="2"/><path d="M66 450 C80 428 110 408 140 402" fill="none" stroke="url(#gold)" stroke-width="4"/>`;
    body += pauldron + `<g transform="translate(400,0) scale(-1,1)">${pauldron}</g>`;
    // 목 가리개
    body += `<path d="M160 372 Q200 396 240 372 L246 392 Q200 418 154 392 Z" fill="${trim}" stroke="${lineInk}" stroke-width="1.5"/>`;
    body += `<circle cx="200" cy="448" r="16" fill="url(#gold)" stroke="${lineInk}" stroke-width="1.5"/><circle cx="200" cy="448" r="7" fill="${p.color}"/>`;
  } else {
    // 깃이 엇갈린 도포
    body += `<path d="M168 378 L200 470 L232 378 Z" fill="#f4efe4"/>`;
    body += `<path d="M162 380 L200 476 L210 462 L176 378 Z" fill="${trim}"/><path d="M238 380 L200 476 L190 462 L224 378 Z" fill="${trim}"/>`;
    body += `<path d="M120 420 Q140 470 132 520 M280 420 Q260 470 268 520" fill="none" stroke="${mix(robe, '#000000', 0.3)}" stroke-width="2" opacity="0.5"/>`;
    if (p.ruler) body += `<path d="M30 520 C40 440 104 400 162 388 M370 520 C360 440 296 400 238 388" fill="none" stroke="url(#gold)" stroke-width="7"/>`;
  }

  // 머리 뒤쪽 (얼굴보다 먼저)
  const back = `<path d="M${L - 8} 250 C${L - 14} 150 ${R + 14} 150 ${R + 8} 250 L${R - 4} 272 L${L + 4} 272 Z" fill="url(#hair)"/>`;

  // 귀
  const ear = `<ellipse cx="${L + 1}" cy="252" rx="10" ry="17" fill="${skin.mid}" stroke="${skin.line}" stroke-width="1.2"/>`;
  const ears = ear + `<g transform="translate(400,0) scale(-1,1)">${ear}</g>`;

  // 얼굴
  const face = `<path d="M${L} 220 C${L} 168 ${R} 168 ${R} 220 L${R} 252 C${R} 288 ${cx + t.jawW} 318 ${cx + t.chinW} 334 Q${cx} 346 ${cx - t.chinW} 334 C${cx - t.jawW} 318 ${L} 288 ${L} 252 Z" fill="url(#face)" stroke="${skin.line}" stroke-width="1.6"/>`;

  // 주름 (나이)
  let wrinkles = '';
  if (p.age >= 45) wrinkles += `<path d="M178 200 Q200 195 222 200" fill="none" stroke="${skin.line}" stroke-width="1.2" opacity="0.5"/>`;
  if (p.age >= 55) wrinkles += `<path d="M178 270 Q172 288 176 302 M222 270 Q228 288 224 302" fill="none" stroke="${skin.line}" stroke-width="1.3" opacity="0.55"/><path d="M180 207 Q200 203 220 207" fill="none" stroke="${skin.line}" stroke-width="1" opacity="0.4"/>`;

  // 눈 (왼쪽을 그리고 뒤집는다)
  const ey = 246, ex = 172;
  const n = t.eyeNarrow;
  const es = t.eyeSize * 1.15;
  const eye = `<g transform="rotate(${-t.eyeTilt} ${ex} ${ey}) translate(${ex} ${ey}) scale(${es}) translate(${-ex} ${-ey})">
<path d="M${ex - 18} ${ey} C${ex - 10} ${ey - 10 * n} ${ex + 10} ${ey - 10 * n} ${ex + 17} ${ey - 1} C${ex + 8} ${ey + 6 * n} ${ex - 8} ${ey + 6 * n} ${ex - 18} ${ey} Z" fill="#f7f1e6"/>
<circle cx="${ex + 1}" cy="${ey - 1}" r="${6.5 * Math.min(1, n + 0.1)}" fill="#3a2418"/><circle cx="${ex + 1}" cy="${ey - 1}" r="3" fill="#100a08"/><circle cx="${ex + 3}" cy="${ey - 3}" r="1.5" fill="#fff"/>
<path d="M${ex - 19} ${ey + 1} C${ex - 10} ${ey - 11 * n} ${ex + 10} ${ey - 11 * n} ${ex + 18} ${ey - 1}" fill="none" stroke="${lineInk}" stroke-width="${p.female ? 3.6 : 3}" stroke-linecap="round"/>
${p.female ? `<path d="M${ex - 19} ${ey + 1} l-4 -3" stroke="${lineInk}" stroke-width="1.4" stroke-linecap="round"/>` : ''}
${p.age >= 50 ? `<path d="M${ex - 12} ${ey + 9} Q${ex} ${ey + 13} ${ex + 12} ${ey + 8}" fill="none" stroke="${skin.line}" stroke-width="1" opacity="0.5"/>` : ''}
</g>`;
  const a = t.browAngle, bt = t.browThick;
  const brow = `<path d="M150 ${226 - a * 0.4} Q168 ${214 - a * 0.2} 190 ${222 + a} L190 ${222 + a + bt * 0.7} Q168 ${218 + bt - a * 0.2} 151 ${229 - a * 0.4} Z" fill="${t.hair === '#d8d4cc' ? '#bdb8ae' : t.hair}" stroke="${lineInk}" stroke-width="0.8"/>`;
  const eyes = eye + brow + `<g transform="translate(400,0) scale(-1,1)">${eye}${brow}</g>`;

  // 코와 입
  const noses = [
    `M201 254 L196 282 Q201 288 208 283`,
    `M199 256 Q194 274 192 282 Q200 290 208 282`,
    `M202 252 L198 278 Q196 284 202 286 Q206 286 210 282`,
  ];
  const nose = `<path d="${noses[t.noseStyle]}" fill="none" stroke="${skin.line}" stroke-width="2" stroke-linecap="round"/>
<ellipse cx="${cx - t.faceW * 0.62}" cy="290" rx="16" ry="22" fill="${skin.shade}" opacity="0.28" filter="url(#soft2)"/><ellipse cx="${cx + t.faceW * 0.62}" cy="290" rx="16" ry="22" fill="${skin.shade}" opacity="0.28" filter="url(#soft2)"/>`;
  const mouthCurve = t.fierce > 0.6 ? 4 : 1;
  const mouth = p.female
    ? `<path d="M${cx - t.mouthW} 306 Q${cx - 3} 301 ${cx} 304 Q${cx + 3} 301 ${cx + t.mouthW} 306 Q${cx} 314 ${cx - t.mouthW} 306 Z" fill="#c0505a" stroke="#8a3038" stroke-width="1"/>`
    : `<path d="M${cx - t.mouthW} 306 Q200 ${306 + mouthCurve * (t.fierce > 0.6 ? -1 : 1)} ${cx + t.mouthW} 306" fill="none" stroke="#7a3c34" stroke-width="2.6" stroke-linecap="round"/>`;

  // 수염
  const bc = t.hair;
  let beard = '';
  const mus = `<path d="M200 293 C190 290 176 296 170 309 C181 302 192 300 200 299 Z" fill="${bc}"/>`;
  const mustache = mus + `<g transform="translate(400,0) scale(-1,1)">${mus}</g>`;
  switch (t.beard) {
    case 'stubble':
      beard = `<path d="M${L + 8} 270 C${L + 10} 300 ${cx - t.jawW} 322 ${cx} 342 C${cx + t.jawW} 322 ${R - 10} 300 ${R - 8} 270 C${R - 20} 312 ${cx + 20} 330 ${cx} 332 C${cx - 20} 330 ${L + 20} 312 ${L + 8} 270 Z" fill="${bc}" opacity="0.22"/>`;
      break;
    case 'mustache':
      beard = mustache;
      break;
    case 'goatee':
      beard = mustache + `<path d="M188 318 C190 350 200 372 200 372 C200 372 210 350 212 318 Q200 326 188 318 Z" fill="${bc}"/>`;
      break;
    case 'full':
      beard = `<path d="M${L + 4} 262 C${L + 4} 320 ${cx - 40} 372 ${cx} 384 C${cx + 40} 372 ${R - 4} 320 ${R - 4} 262 C${R - 14} 300 ${cx + 30} 316 ${cx + 16} 314 Q${cx} 322 ${cx - 16} 314 C${cx - 30} 316 ${L + 14} 300 ${L + 4} 262 Z" fill="${bc}"/>` + mustache;
      break;
    case 'long':
      beard = `<path d="M${L + 10} 280 C${L + 6} 340 ${cx - 30} 420 ${cx} 452 C${cx + 30} 420 ${R - 6} 340 ${R - 10} 280 C${R - 18} 306 ${cx + 26} 318 ${cx + 14} 316 Q${cx} 322 ${cx - 14} 316 C${cx - 26} 318 ${L + 18} 306 ${L + 10} 280 Z" fill="${bc}"/>
<path d="M186 340 Q190 400 198 440 M214 340 Q210 400 202 440 M200 330 L200 446" fill="none" stroke="${hairHi}" stroke-width="1.4" opacity="0.6"/>` + mustache;
      break;
  }

  // 앞머리와 관·투구
  const hairFront = `<path d="M${L - 7} 242 C${L - 10} 146 ${R + 10} 146 ${R + 7} 242 L${R - 6} 230 Q${cx + 20} 186 ${cx} 192 Q${cx - 20} 186 ${L + 6} 230 Z" fill="url(#hair)"/>`;
  let head = '';
  switch (t.headwear) {
    case 'helmet': {
      const crest = mix(p.color, '#b0262a', 0.4);
      head = `<path d="M${L - 16} 262 C${L - 20} 128 ${R + 20} 128 ${R + 16} 262 L${R + 2} 258 L${R + 2} 220 Q${cx} 186 ${L - 2} 220 L${L - 2} 258 Z" fill="url(#metal)" stroke="${lineInk}" stroke-width="2"/>
<path d="M${L - 4} 214 Q${cx} 176 ${R + 4} 214" fill="none" stroke="url(#gold)" stroke-width="7"/>
<path d="M${cx} 196 L${cx - 10} 214 L${cx} 222 L${cx + 10} 214 Z" fill="url(#gold)" stroke="${lineInk}" stroke-width="1"/>`;
      if (t.helmetStyle === 0) {
        head += `<path d="M${cx} 136 C${cx - 26} 110 ${cx - 30} 80 ${cx - 6} 66 C${cx - 2} 90 ${cx + 4} 96 ${cx + 22} 80 C${cx + 20} 104 ${cx + 12} 120 ${cx} 136 Z" fill="${crest}" opacity="0.92"/><rect x="${cx - 5}" y="128" width="10" height="14" fill="url(#gold)"/>`;
      } else if (t.helmetStyle === 1) {
        const wing = `<path d="M${L - 10} 196 C${L - 40} 170 ${L - 46} 130 ${L - 30} 104 C${L - 24} 136 ${L - 8} 160 ${L + 10} 176 Z" fill="url(#gold)" stroke="${lineInk}" stroke-width="1.5"/>`;
        head += wing + `<g transform="translate(400,0) scale(-1,1)">${wing}</g><path d="M${cx - 4} 140 L${cx} 112 L${cx + 4} 140 Z" fill="url(#gold)"/><path d="M${cx} 116 C${cx - 14} 120 ${cx - 16} 140 ${cx - 4} 150 M${cx} 116 C${cx + 14} 120 ${cx + 16} 140 ${cx + 4} 150" stroke="${crest}" stroke-width="5" fill="none"/>`;
      } else {
        const horn = `<path d="M${L + 14} 166 C${L - 4} 140 ${L - 6} 108 ${L + 10} 84 C${L + 12} 112 ${L + 22} 136 ${L + 34} 152 Z" fill="#efe6d2" stroke="${lineInk}" stroke-width="1.5"/>`;
        head += horn + `<g transform="translate(400,0) scale(-1,1)">${horn}</g><circle cx="${cx}" cy="140" r="8" fill="${crest}" stroke="${lineInk}" stroke-width="1"/>`;
      }
      break;
    }
    case 'scholar':
      head = hairFront + `<path d="M${cx - 36} 192 L${cx - 28} 132 Q${cx} 122 ${cx + 28} 132 L${cx + 36} 192 Q${cx} 184 ${cx - 36} 192 Z" fill="#26221f" stroke="${lineInk}" stroke-width="1.5"/>
<path d="M${cx - 32} 164 L${cx + 32} 164" stroke="#4a4440" stroke-width="3"/><path d="M${cx - 52} 174 L${cx + 52} 168" stroke="#c9a24a" stroke-width="3" stroke-linecap="round"/>`;
      break;
    case 'crown':
      head = hairFront + `<circle cx="${cx}" cy="162" r="24" fill="url(#hair)"/>
<path d="M${cx - 32} 186 L${cx - 30} 142 L${cx - 14} 160 L${cx} 126 L${cx + 14} 160 L${cx + 30} 142 L${cx + 32} 186 Q${cx} 178 ${cx - 32} 186 Z" fill="url(#gold)" stroke="${lineInk}" stroke-width="1.5"/>
<circle cx="${cx}" cy="164" r="6" fill="${p.color}" stroke="${lineInk}" stroke-width="1"/><path d="M${cx - 60} 174 L${cx + 60} 170" stroke="url(#gold)" stroke-width="4" stroke-linecap="round"/>`;
      break;
    case 'topknot':
      head = hairFront + `<circle cx="${cx}" cy="146" r="22" fill="url(#hair)"/><rect x="${cx - 16}" y="156" width="32" height="8" rx="3" fill="${trim}"/><path d="M${cx - 36} 140 L${cx + 36} 150" stroke="#c9a24a" stroke-width="3" stroke-linecap="round"/>`;
      break;
    case 'band':
      head = hairFront + `<circle cx="${cx}" cy="150" r="20" fill="url(#hair)"/><path d="M${L - 6} 214 Q${cx} 192 ${R + 6} 214 L${R + 6} 224 Q${cx} 202 ${L - 6} 224 Z" fill="${mix(p.color, '#b0262a', 0.5)}"/><path d="M${R + 4} 218 Q${R + 24} 230 ${R + 18} 262" fill="none" stroke="${mix(p.color, '#b0262a', 0.5)}" stroke-width="6" stroke-linecap="round"/>`;
      break;
  }
  let helmetBack = t.headwear === 'helmet' ? '' : back;
  let femBack = '';
  if (p.female) {
    // 긴 머리: 어깨 아래까지 내려오는 뒷머리 + 이마를 덮는 앞머리, 차림에 따라 비녀·머리띠·끈
    const accent = mix(p.color, '#c0303a', 0.5);
    // 뒷머리는 몸보다 먼저 그려 어깨 뒤로 흘러내리게 한다
    femBack = `<path d="M${L - 12} 240 C${L - 22} 150 ${R + 22} 150 ${R + 12} 240 C${R + 22} 320 ${R + 34} 380 ${R + 26} 430 L${L - 26} 430 C${L - 34} 380 ${L - 22} 320 ${L - 12} 240 Z" fill="url(#hair)"/>`;
    helmetBack = back;
    const fringe = `<path d="M${L - 8} 252 C${L - 12} 150 ${R + 12} 150 ${R + 8} 252 C${R - 2} 214 ${cx + 34} 190 ${cx + 6} 186 C${cx - 6} 200 ${cx - 30} 212 ${L + 10} 236 Z" fill="url(#hair)"/>
<path d="M${L - 4} 236 C${L - 8} 280 ${L - 2} 320 ${L + 6} 352 M${R + 4} 236 C${R + 8} 280 ${R + 2} 320 ${R - 6} 352" fill="none" stroke="${t.hair}" stroke-width="9" stroke-linecap="round"/>`;
    if (t.armored) {
      head = fringe + `<path d="M${L - 6} 206 Q${cx} 180 ${R + 6} 206 L${R + 6} 216 Q${cx} 190 ${L - 6} 216 Z" fill="${accent}"/><path d="M${R + 4} 210 Q${R + 30} 214 ${R + 34} 250 M${R + 4} 212 Q${R + 22} 236 ${R + 14} 268" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
<circle cx="${cx}" cy="160" r="18" fill="url(#hair)"/>`;
      femBack += `<path d="M${cx + 6} 160 C${R + 30} 150 ${R + 52} 230 ${R + 44} 340" fill="none" stroke="${t.hair}" stroke-width="20" stroke-linecap="round"/>`;
    } else if (t.femaleStyle === 0) {
      head = `<ellipse cx="${cx}" cy="160" rx="38" ry="24" fill="url(#hair)"/>` + fringe + `<path d="M${cx - 56} 158 L${cx + 56} 146" stroke="url(#gold)" stroke-width="4" stroke-linecap="round"/>
<circle cx="${cx + 56}" cy="146" r="6" fill="${accent}" stroke="${lineInk}" stroke-width="1"/><path d="M${cx + 56} 152 l4 22 M${cx + 52} 152 l-2 18" stroke="url(#gold)" stroke-width="1.6"/>`;
    } else if (t.femaleStyle === 1) {
      head = `<circle cx="${cx}" cy="158" r="20" fill="url(#hair)"/>` + fringe + `<rect x="${cx - 13}" y="150" width="26" height="8" rx="3" fill="${accent}"/>`;
      femBack += `<path d="M${cx + 8} 156 C${R + 36} 150 ${R + 56} 240 ${R + 46} 350" fill="none" stroke="${t.hair}" stroke-width="22" stroke-linecap="round"/>`;
    } else {
      head = fringe + `<path d="M${cx - 30} 160 Q${cx} 140 ${cx + 30} 160" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round"/><circle cx="${cx - 30}" cy="160" r="5" fill="url(#gold)"/><circle cx="${cx + 30}" cy="160" r="5" fill="url(#gold)"/>`;
    }
  }

  // 인물을 조금 키워 얼굴이 화면 가운데에 오게 하고, 왼쪽 위에서 비추는 빛의 명암을 얹는다
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" width="400" height="500">${defs}${bg}<g transform="translate(200 270) scale(1.24) translate(-200 -262)">${femBack}${body}${helmetBack}${ears}${face}${wrinkles}${eyes}${nose}${mouth}${beard}${head}</g><rect width="400" height="500" fill="url(#light)" style="mix-blend-mode:multiply"/><rect width="400" height="500" fill="url(#vignette)"/></svg>`;
}

const cache = new Map<string, string>();

/** <img src>에 바로 넣을 수 있는 주소. 같은 입력이면 다시 만들지 않는다 */
export function portraitUrl(p: PortraitInput): string {
  if (PHOTOS.has(p.id)) return `${import.meta.env.BASE_URL}portraits/${p.id}.webp`;
  if (PAINTED.has(p.id)) return `${import.meta.env.BASE_URL}portraits/${p.id}.svg`;
  const ageStep = [22, 26, 30, 45, 48, 50, 55, 56, 68].filter((a) => p.age >= a).length; // 그림이 바뀌는 나이 구간
  const key = `${p.id}|${ageStep}|${p.color}|${p.ruler}|${p.female ? 'f' : ''}`;
  let url = cache.get(key);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(portraitSvg(p))}`;
    cache.set(key, url);
  }
  return url;
}
