import { useCastleImage } from './castleImage';
import type { BuildingId, SceneData } from './CastleScene';

/**
 * 성 안 화면 그림판 (jay가 준 AI 그림, public/castle/city.webp 1248×832).
 * 그림 위에 건물마다 누르는 자리(다각형)와 이름표를 얹는다.
 * 그림은 한 장이라 성 단계·개발도는 이름표 숫자로 보이고, 계절은 색감과 눈·꽃잎으로 얹는다.
 * 가을은 단풍 든 그림, 겨울은 눈 덮인 그림(city-autumn·city-winter.webp, scripts/castle/seasons.py로 만듦)을 따로 쓴다.
 */

const IW = 1248, IH = 832;

const AREAS: Record<BuildingId, { poly: [number, number][]; plate: [number, number] }> = {
  office: { poly: [[545, 175], [690, 80], [900, 60], [995, 165], [990, 300], [860, 345], [640, 300], [540, 255]], plate: [800, 50] },
  barracks: { poly: [[70, 300], [200, 270], [330, 250], [560, 300], [560, 430], [430, 505], [180, 480], [60, 410]], plate: [310, 262] },
  market: { poly: [[1000, 170], [1248, 160], [1248, 455], [1140, 470], [900, 420], [880, 360], [995, 300]], plate: [1120, 168] },
  workshop: { poly: [[800, 460], [1000, 450], [1180, 465], [1235, 560], [1180, 725], [1000, 730], [810, 650], [790, 560]], plate: [1000, 452] },
  inn: { poly: [[0, 520], [110, 495], [240, 495], [340, 620], [300, 785], [120, 800], [0, 770]], plate: [150, 482] },
  wall: { poly: [[455, 560], [540, 500], [760, 515], [810, 620], [785, 765], [620, 790], [455, 730]], plate: [640, 485] },
  fields: { poly: [[0, 0], [520, 0], [400, 80], [230, 160], [120, 250], [0, 265]], plate: [440, 44] },
};

// 곱하기로만 섞는다. 밝은 막을 덮으면 그림이 뿌옇게 보인다 (jay "화면이 뿌옇게 변했어")
const TINT = { spring: null, summer: null, autumn: null, winter: { c: '#a9c8f0', o: 0.25 } } as const;

export function CastlePicture({ s, bld, onPick, plates }: { s: SceneData; bld: BuildingId | null; onPick: (b: BuildingId) => void; plates: Record<BuildingId, { name: string; sub: string }> }) {
  const { url } = useCastleImage(s.season);
  const tint = TINT[s.season];
  const flakes = s.season === 'winter' ? 110 : s.season === 'spring' ? 26 : 0;
  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return (
    <svg viewBox={`0 0 ${IW} ${IH}`} className="castle-svg castle-pic" preserveAspectRatio="xMidYMid meet">
      {url && <image href={url} width={IW} height={IH} />}
      {tint && <rect width={IW} height={IH} fill={tint.c} opacity={tint.o} style={{ mixBlendMode: 'multiply' }} pointerEvents="none" />}
      {flakes > 0 && (
        <g pointerEvents="none" className={`fall ${s.season}`}>
          {Array.from({ length: flakes }, (_, i) => {
            const x = r() * IW, y = r() * IH;
            return s.season === 'winter'
              ? <circle key={i} cx={x} cy={y} r={1.4 + r() ** 2 * 3.4} fill="#fff" opacity={0.92} />
              : <ellipse key={i} cx={x} cy={y} rx={3} ry={1.8} transform={`rotate(${r() * 180} ${x} ${y})`} fill="#f3c6d2" opacity={0.9} />;
          })}
        </g>
      )}
      {(Object.keys(AREAS) as BuildingId[]).map((id) => (
        <polygon key={id} className={`hot ${bld === id ? 'on' : ''}`} points={AREAS[id].poly.map((p) => p.join(',')).join(' ')} onClick={() => onPick(id)} role="button" aria-label={plates[id].name}>
          <title>{plates[id].name} · {plates[id].sub}</title>
        </polygon>
      ))}
      <g className="plates">
        {(Object.keys(AREAS) as BuildingId[]).map((id) => {
          const [x, y] = AREAS[id].plate;
          const on = bld === id;
          const w = on ? 190 : 74;
          return (
            <g key={id} className={`plate ${on ? 'on' : ''}`} transform={`translate(${x} ${y})`} onClick={() => onPick(id)} role="button">
              <g className="tag">
              <rect x={-w / 2} y={-18} width={w} height={on ? 46 : 30} rx={5} />
              <text y={4} textAnchor="middle" className="pn">{plates[id].name}</text>
              {on && <text y={21} textAnchor="middle" className="ps">{plates[id].sub}</text>}
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
