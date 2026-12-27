// 전장의 겉모습: 도시마다 다른 땅(테마)과 싸움마다 다른 하늘(날씨·시간). 보이는 것만 바꾸고 규칙에는 쓰지 않는다.
import type { RegionId } from '../data/terrain';

export type ThemeId = 'meadow' | 'wheat' | 'steppe' | 'loess' | 'desert' | 'marsh' | 'redearth' | 'crag' | 'sand' | 'blossom' | 'bamboo' | 'scorched';
type Tree = 'forest' | 'pine' | 'bamboo' | 'deadtree';
export interface Theme {
  name: string;
  low: number; mid: number; high: number; dirt: number; rock: number; rockDark: number; leaf: number[]; water: number; deep: number; trees: Tree[];
  rocks?: number; // 평지에 돌이 놓일 확률 (보통 0.14)
  reeds?: number; // 물가 갈대 확률 (보통 0.3)
  tufts?: number; // 물가가 아니어도 풀숲이 놓일 확률
  farms?: number; // 논밭 수 (보통 2)
  gray?: boolean; // 풀빛이 아닌 땅
  tint?: boolean; // 나뭇잎 그림을 leaf 빛으로 물들인다
}

export const THEMES: Record<ThemeId, Theme> = {
  meadow: { name: '푸른 들', low: 0x5f9447, mid: 0x82ae55, high: 0xa9c068, dirt: 0xb59663, rock: 0x9c9180, rockDark: 0x5a534b, leaf: [0x4a7537, 0x5e8b3f, 0x3d6733], water: 0x76a1a6, deep: 0x457482, trees: ['forest', 'forest', 'pine'] },
  wheat: { name: '밀밭', low: 0x9a9c44, mid: 0xc0ac50, high: 0xdcc066, dirt: 0xb08a50, rock: 0xa39680, rockDark: 0x5f574d, leaf: [0x5f7a34, 0x77883c, 0x4f6a30], water: 0x7ba3a4, deep: 0x47757f, trees: ['forest', 'forest', 'pine'], farms: 8, rocks: 0.05 },
  steppe: { name: '마른 초원', low: 0x8e8c50, mid: 0xaea567, high: 0xc9bd84, dirt: 0xa88a5e, rock: 0x9a948a, rockDark: 0x57524c, leaf: [0x6a7440, 0x7f8448, 0x55643a], water: 0x7f9fa8, deep: 0x4b6c7a, trees: ['pine', 'forest', 'pine'], farms: 0, tufts: 0.14, tint: true },
  loess: { name: '황토 땅', low: 0xb08c4c, mid: 0xc8a562, high: 0xdcbf80, dirt: 0xb98645, rock: 0xc49a66, rockDark: 0x7c5836, leaf: [0x7d8a45, 0x8f944c, 0x6b7a3e], water: 0x9aa088, deep: 0x5f7a72, trees: ['deadtree', 'forest', 'pine'], farms: 1, tint: true, gray: true },
  desert: { name: '사막', low: 0xd0a860, mid: 0xe2c07c, high: 0xf0d8a0, dirt: 0xd09a58, rock: 0xcf9560, rockDark: 0x86502f, leaf: [0x8a8a48, 0x9a944e, 0x767a40], water: 0x6fa8a4, deep: 0x397a80, trees: ['deadtree', 'deadtree', 'deadtree'], farms: 0, rocks: 0.22, reeds: 0.6, gray: true },
  marsh: { name: '늪지', low: 0x3b5c44, mid: 0x50724a, high: 0x748a54, dirt: 0x5e5238, rock: 0x6f7568, rockDark: 0x373e38, leaf: [0x35573a, 0x456a40, 0x2b4a34], water: 0x5b7a62, deep: 0x2e4c42, trees: ['forest', 'forest', 'deadtree'], farms: 0, rocks: 0.04, reeds: 0.9, tufts: 0.24, tint: true },
  redearth: { name: '붉은 흙', low: 0x9c5a3a, mid: 0xb87248, high: 0xcc9160, dirt: 0x9a4a28, rock: 0xa8694a, rockDark: 0x5c3020, leaf: [0x2f6a34, 0x3f7e3c, 0x4f8f44], water: 0x9a8a70, deep: 0x6a5a48, trees: ['forest', 'bamboo', 'forest'], gray: true },
  crag: { name: '돌밭', low: 0x6c7068, mid: 0x898a7f, high: 0xa6a597, dirt: 0x8a8272, rock: 0x8c8f92, rockDark: 0x3f4448, leaf: [0x3c5a44, 0x4a694c, 0x304c3a], water: 0x6f9aa6, deep: 0x33606f, trees: ['pine', 'pine', 'pine'], farms: 0, rocks: 0.42, gray: true },
  sand: { name: '모래톱', low: 0xc2b07e, mid: 0xd8c898, high: 0xeadfb8, dirt: 0xcbb27c, rock: 0xa8a294, rockDark: 0x5e5a54, leaf: [0x3f7550, 0x4f8858, 0x346448], water: 0x74c0c0, deep: 0x2c8296, trees: ['pine', 'pine', 'forest'], farms: 0, rocks: 0.08, reeds: 0.5, tufts: 0.05, gray: true },
  blossom: { name: '꽃나무 들', low: 0x649c50, mid: 0x86b65c, high: 0xb2cc7a, dirt: 0xba9a72, rock: 0xa09a90, rockDark: 0x5a5550, leaf: [0xe58fa8, 0xf2b4c4, 0xd67894], water: 0x84b4bc, deep: 0x4a8296, trees: ['forest', 'forest', 'forest'], rocks: 0.05, tint: true },
  bamboo: { name: '대나무 고을', low: 0x397244, mid: 0x528e4c, high: 0x80ac5c, dirt: 0x9a7e52, rock: 0x7f8878, rockDark: 0x3c463e, leaf: [0x36692f, 0x478038, 0x2d5a2e], water: 0x64a08e, deep: 0x2f6a62, trees: ['bamboo', 'bamboo', 'bamboo'], reeds: 0.4 },
  scorched: { name: '불탄 땅', low: 0x5c5044, mid: 0x796957, high: 0x96826c, dirt: 0x3c322a, rock: 0x6c645c, rockDark: 0x2c2824, leaf: [0x5a5a3a, 0x6a6442, 0x484a32], water: 0x6c8488, deep: 0x3a5058, trees: ['deadtree', 'deadtree', 'deadtree'], farms: 0, rocks: 0.2, gray: true },
};

const CITY_THEME: Record<string, ThemeId> = {
  beiping: 'crag', xiangping: 'steppe', nanpi: 'marsh', ye: 'meadow', pingyuan: 'wheat', beihai: 'sand', jinyang: 'loess',
  luoyang: 'scorched', changan: 'wheat', tianshui: 'loess', wuwei: 'desert', chenliu: 'meadow', puyang: 'scorched', xuchang: 'wheat',
  runan: 'blossom', xiaopei: 'steppe', xiapi: 'meadow', shouchun: 'blossom', lujiang: 'bamboo', wan: 'crag', xiangyang: 'meadow',
  jiangling: 'marsh', jiangxia: 'redearth', changsha: 'redearth', lingling: 'bamboo', guiyang: 'redearth', jianye: 'blossom', wu: 'sand',
  kuaiji: 'bamboo', yuzhang: 'marsh', hanzhong: 'crag', chengdu: 'bamboo', jiangzhou: 'redearth', yongan: 'crag', jianning: 'redearth', nanhai: 'sand',
};
const REGION_THEME: Record<RegionId, ThemeId> = { arid: 'desert', plateau: 'crag', plains: 'wheat', basin: 'bamboo', south: 'redearth', none: 'meadow' };
export const themeOf = (cityId: string, region: RegionId): ThemeId => CITY_THEME[cityId] ?? REGION_THEME[region];

// ── 하늘 ──
export type SkyId = 'clear' | 'fog' | 'sunset' | 'rain' | 'snow' | 'night';
export const SKY_NAME: Record<SkyId, string> = { clear: '맑음', fog: '새벽안개', sunset: '노을', rain: '비', snow: '눈', night: '달밤' };
/** 땅과 성에 곱하는 빛 (부대와 칸 표시는 그대로라 잘 보인다) */
export const SKY_TINT: Record<SkyId, number> = { clear: 0xffffff, fog: 0xdfe6ea, sunset: 0xffc493, rain: 0xa9b7c6, snow: 0xe2ebf6, night: 0x9fb0dc };

/** 이 싸움의 하늘. 도시와 달로 정해져, 저장했다 다시 열어도 같다 */
export function skyOf(cityId: string, year: number, month: number, snowy: boolean): SkyId {
  let h = 2166136261;
  for (const ch of `${cityId}:${year}:${month}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  const n = ((h ^ (h >>> 13)) >>> 0) % 100;
  if (n < 34) return 'clear';
  if (n < 50) return 'sunset';
  if (n < 66) return 'fog';
  if (n < 80) return 'night';
  return snowy ? 'snow' : 'rain';
}
