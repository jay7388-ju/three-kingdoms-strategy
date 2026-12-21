// 도시가 놓인 실제 지형을 지도 데이터에서 읽어 낸다. 전투 맵과 개발 상한에 쓴다.
import { COAST, LAKES, MOUNTAINS, REGIONS, RIVERS, STREAMS, project } from './geography';

/** 전투 맵을 만들 때 쓰는 도시 주변 지형 */
export interface FieldProfile {
  river: 0 | 1 | 2; // 없음 / 지류 / 큰 강 (황하·장강)
  mountains: 0 | 1 | 2 | 3; // 산줄기 수
  forest: number; // 숲 덩어리 수준 0~3
  hills: number; // 언덕 덩어리 수준 0~3
  coast: boolean; // 바다에 닿았다
  lake: boolean; // 큰 호수 곁
  region: RegionId;
}

export type RegionId = 'arid' | 'plateau' | 'plains' | 'basin' | 'south' | 'none';

const REGION_ID: Record<string, RegionId> = {
  '황토·사막': 'arid', '서쪽 고원': 'plateau', '화북 평야': 'plains', '촉 분지': 'basin', '강남 구릉': 'south',
};

export const REGION_INFO: Record<RegionId, { name: string; forest: number; hills: number; agriMax: number; commMax: number }> = {
  arid: { name: '황토 고원', forest: 0, hills: 2, agriMax: 600, commMax: 750 },
  plateau: { name: '서쪽 고원', forest: 1, hills: 2, agriMax: 550, commMax: 650 },
  plains: { name: '평야', forest: 1, hills: 0, agriMax: 999, commMax: 999 },
  basin: { name: '분지', forest: 2, hills: 1, agriMax: 999, commMax: 850 },
  south: { name: '구릉', forest: 3, hills: 2, agriMax: 850, commMax: 900 },
  none: { name: '들판', forest: 1, hills: 1, agriMax: 850, commMax: 850 },
};

type Pt = [number, number];
const proj = (pts: [number, number][]): Pt[] => pts.map(([lo, la]) => project(lo, la));

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const lineDist = (p: Pt, line: Pt[]) => {
  let d = Infinity;
  for (let i = 0; i < line.length - 1; i++) d = Math.min(d, segDist(p, line[i], line[i + 1]));
  return d;
};
function inside(p: Pt, poly: Pt[]): boolean {
  let hit = false;
  for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
    const [xi, yi] = poly[i], [xk, yk] = poly[k];
    if ((yi > p[1]) !== (yk > p[1]) && p[0] < ((xk - xi) * (p[1] - yi)) / (yk - yi) + xi) hit = !hit;
  }
  return hit;
}

const BIG_RIVERS = RIVERS.filter((r) => r.width >= 5).map((r) => proj(r.points));
const SMALL_RIVERS = [...RIVERS.filter((r) => r.width < 5).map((r) => proj(r.points)), ...STREAMS.map((s) => proj(s.points))];
const RANGES = MOUNTAINS.map((m) => proj(m.points));
const COASTLINE = proj(COAST);
const REGION_POLYS = REGIONS.map((r) => ({ id: REGION_ID[r.name] ?? 'none', poly: proj(r.points) }));

export function regionAt(x: number, y: number): RegionId {
  return REGION_POLYS.find((r) => inside([x, y], r.poly))?.id ?? 'none';
}

/** 도시 좌표(지도 좌표)에서 주변 지형을 읽는다 */
export function terrainProfile(x: number, y: number): FieldProfile {
  const p: Pt = [x, y];
  const region = regionAt(x, y);
  const info = REGION_INFO[region];
  const bigRiver = Math.min(...BIG_RIVERS.map((l) => lineDist(p, l)));
  const smallRiver = Math.min(...SMALL_RIVERS.map((l) => lineDist(p, l)));
  let mountains = 0;
  for (const r of RANGES) {
    const d = lineDist(p, r);
    if (d < 35) mountains += 2;
    else if (d < 70) mountains += 1;
  }
  if (region === 'plateau') mountains += 1;
  const lake = LAKES.some((l) => Math.hypot(project(l.lon, l.lat)[0] - x, project(l.lon, l.lat)[1] - y) < 50);
  return {
    river: bigRiver < 40 ? 2 : smallRiver < 30 ? 1 : 0,
    mountains: Math.min(3, mountains) as FieldProfile['mountains'],
    forest: info.forest,
    hills: Math.min(3, info.hills + (mountains >= 2 ? 1 : 0)),
    coast: lineDist(p, COASTLINE) < 35,
    lake,
    region,
  };
}

/** 지형을 한 줄로 설명한다 (전투 화면 표시용) */
export function describeProfile(p: FieldProfile): string {
  const parts = [REGION_INFO[p.region].name];
  if (p.river === 2) parts.push('큰 강');
  else if (p.river === 1) parts.push('강');
  if (p.lake) parts.push('호수');
  if (p.coast) parts.push('바닷가');
  if (p.mountains >= 2) parts.push('험한 산');
  else if (p.mountains === 1) parts.push('산');
  if (p.forest >= 3) parts.push('울창한 숲');
  return parts.join(' · ');
}

/** 도시 개발 상한: 땅에 따라 농업·상업이 오를 수 있는 끝이 다르다 */
export function devCaps(city: { x: number; y: number }): { agriculture: number; commerce: number; defense: number } {
  const r = REGION_INFO[regionAt(city.x, city.y)];
  return { agriculture: r.agriMax, commerce: r.commMax, defense: 999 };
}
