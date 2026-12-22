import type { SceneId } from '../game/events';
import type { GameState } from '../game/state';
import type { SceneArt } from '../game/sceneArt';
import { Portrait } from './Portrait';

/** 한 장으로 그린 장면 그림. 인물이 그려져 있으므로 초상화 대신 제목만 어두운 아래쪽에 얹는다 */
export function ScenePicture({ art, onError, children }: { art: SceneArt; onError: () => void; children: React.ReactNode }) {
  return (
    <div className="event-art">
      <img src={`${import.meta.env.BASE_URL}scenes/${art.id}.webp`} alt={art.alt} onError={onError} />
      <div className="event-art-title">{children}</div>
    </div>
  );
}

/** 이야기 장면: 코드로 그린 수묵풍 배경 위에 등장하는 장수의 초상화를 세운다 */
export function EventScene({ state, bg, who }: { state: GameState; bg: SceneId; who: string[] }) {
  const cast = who.map((id) => state.officers.find((o) => o.id === id)).filter((o) => !!o);
  return (
    <div className="event-scene">
      <svg viewBox="0 0 520 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          {Object.entries(SKY).map(([id, [a, b]]) => (
            <linearGradient key={id} id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
          ))}
        </defs>
        <rect width="520" height="200" fill={`url(#sky-${bg})`} />
        {BACK[bg]}
      </svg>
      <div className="event-cast">
        {cast.map((o) => (
          <figure key={o.id}><Portrait state={state} officer={o} width={88} /><figcaption>{o.name}</figcaption></figure>
        ))}
      </div>
    </div>
  );
}

const SKY: Record<SceneId, [string, string]> = {
  cottage: ['#c9d3c0', '#efe6cc'],
  'cottage-snow': ['#8e9aa6', '#dfe3e4'],
  peach: ['#e9d9cf', '#f6e9d6'],
  camp: ['#b98f62', '#ecd3a0'],
  fire: ['#1d1522', '#8a3018'],
  wedding: ['#6f1d1a', '#b8432f'],
  river: ['#1f2f45', '#7d93a0'],
  pass: ['#6d7478', '#c4bda8'],
};

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** 늘 같은 자리에 흩뿌리기 위한 값 (0~1) */
const at = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

function Cottage({ snow = false }: { snow?: boolean }) {
  const roof = snow ? '#eef1f2' : '#a98a54';
  return (
    <>
      <path d="M0 130 Q60 60 130 105 T270 80 T400 100 T520 70 V200 H0Z" fill={snow ? '#b7c1c8' : '#9fb09a'} opacity=".7" />
      <path d="M0 150 Q90 105 190 140 T380 130 T520 125 V200 H0Z" fill={snow ? '#d5dbde' : '#7f9576'} opacity=".8" />
      <rect y="165" width="520" height="35" fill={snow ? '#f2f4f4' : '#b9b482'} />
      {/* 초가 */}
      <rect x="215" y="112" width="100" height="56" fill="#d9c49a" stroke="#4a3b2a" strokeWidth="2" />
      <path d="M197 116 Q265 52 333 116 Q265 100 197 116Z" fill={roof} stroke="#4a3b2a" strokeWidth="2" />
      <rect x="252" y="128" width="26" height="40" fill="#5b4632" />
      <rect x="224" y="128" width="18" height="16" fill="#8a6f49" stroke="#4a3b2a" /><rect x="288" y="128" width="18" height="16" fill="#8a6f49" stroke="#4a3b2a" />
      {/* 사립문과 울타리 */}
      {range(26).map((i) => (i > 11 && i < 15 ? null : <path key={i} d={`M${i * 20 + 8} 186 V${166 + (i % 3) * 2}`} stroke="#6a5437" strokeWidth="3" />))}
      <path d="M0 175 H240 M300 175 H520" stroke="#6a5437" strokeWidth="2" />
      {/* 대나무 */}
      {range(9).map((i) => {
        const x = i < 5 ? 14 + i * 17 : 420 + (i - 5) * 25;
        return (
          <g key={i} stroke={snow ? '#6b7d74' : '#4f7350'} fill={snow ? '#6b7d74' : '#4f7350'}>
            <path d={`M${x} 186 Q${x + 4} 100 ${x + (i % 2 ? 12 : -4)} ${20 + (i % 4) * 9}`} fill="none" strokeWidth="4" />
            {range(5).map((k) => <path key={k} d={`M${x + 3} ${50 + k * 22} q14 -6 24 4 q-14 3 -24 -4`} strokeWidth="0" opacity=".85" />)}
          </g>
        );
      })}
      {snow && range(60).map((i) => <circle key={i} cx={at(i, 1) * 520} cy={at(i, 2) * 200} r={1 + at(i, 3) * 2} fill="#fff" opacity=".9" />)}
    </>
  );
}

function Peach() {
  return (
    <>
      <path d="M0 140 Q120 90 260 125 T520 110 V200 H0Z" fill="#b9c39d" opacity=".7" />
      <rect y="165" width="520" height="35" fill="#a8b07c" />
      {[40, 130, 390, 480].map((x, t) => (
        <g key={x}>
          <path d={`M${x} 180 q${t % 2 ? 8 : -8} -40 0 -75 M${x} 130 q18 -14 28 -30 M${x} 122 q-18 -12 -26 -26`} stroke="#5a4232" strokeWidth="6" fill="none" strokeLinecap="round" />
          {range(34).map((i) => <circle key={i} cx={x + (at(i, t) - 0.5) * 110} cy={78 + (at(i, t + 9) - 0.5) * 80} r={4 + at(i, t + 5) * 7} fill={['#e8a2a8', '#f0bcc0', '#d9848f'][i % 3]} opacity=".85" />)}
        </g>
      ))}
      {/* 제단 */}
      <rect x="222" y="150" width="76" height="8" fill="#7a3b2a" /><rect x="230" y="158" width="8" height="22" fill="#5a2c20" /><rect x="282" y="158" width="8" height="22" fill="#5a2c20" />
      <path d="M260 150 v-14 M252 150 v-10 M268 150 v-10" stroke="#a8322d" strokeWidth="2" />
      {range(24).map((i) => <ellipse key={i} cx={at(i, 21) * 520} cy={60 + at(i, 22) * 135} rx="3" ry="1.8" fill="#e8a2a8" />)}
    </>
  );
}

const Flag = ({ x, y, color, h = 60 }: { x: number; y: number; color: string; h?: number }) => (
  <g><path d={`M${x} ${y} V${y - h}`} stroke="#3a2c20" strokeWidth="2.5" /><path d={`M${x} ${y - h} q14 -5 28 2 v20 q-14 -6 -28 0Z`} fill={color} /></g>
);
const Tent = ({ x, y }: { x: number; y: number }) => (
  <g><path d={`M${x - 26} ${y} L${x} ${y - 32} L${x + 26} ${y}Z`} fill="#d8c08c" stroke="#4a3b2a" strokeWidth="1.5" /><path d={`M${x - 6} ${y} L${x} ${y - 20} L${x + 6} ${y}Z`} fill="#5b4632" /></g>
);

function Camp() {
  return (
    <>
      <circle cx="260" cy="70" r="30" fill="#d9603a" opacity=".75" />
      <path d="M0 125 Q100 85 210 118 T400 105 T520 115 V200 H0Z" fill="#8d6b48" opacity=".6" />
      <rect y="150" width="520" height="50" fill="#b08a58" />
      <path d="M230 200 Q250 170 262 150 Q276 172 300 200Z" fill="#7f97a0" opacity=".8" />
      {[30, 90, 150].map((x, i) => <Tent key={x} x={x} y={172 + (i % 2) * 10} />)}
      {[370, 430, 490].map((x, i) => <Tent key={x} x={x} y={172 + (i % 2) * 10} />)}
      {[12, 58, 118, 178].map((x, i) => <Flag key={x} x={x} y={160 + (i % 2) * 14} color="#2f4f7c" />)}
      {[332, 398, 456, 484].map((x, i) => <Flag key={x} x={x} y={160 + (i % 2) * 14} color="#8f7a24" />)}
    </>
  );
}

function Fire() {
  return (
    <>
      <path d="M0 150 Q130 115 260 140 T520 130 V200 H0Z" fill="#2a1a18" />
      {[70, 175, 285, 395, 470].map((x, t) => (
        <g key={x}>
          <path d={`M${x - 34} 180 V148 L${x} 124 L${x + 34} 148 V180Z`} fill="#1a100e" />
          {range(5).map((i) => {
            const fx = x - 28 + i * 14, h = 40 + at(i, t) * 55;
            return <path key={i} d={`M${fx - 11} 160 Q${fx - 12} ${160 - h * 0.5} ${fx + (at(i, t + 3) - 0.5) * 14} ${160 - h} Q${fx + 13} ${160 - h * 0.45} ${fx + 11} 160Z`} fill={['#f2a63b', '#e0662a', '#f7cf6a'][i % 3]} opacity=".85" />;
          })}
        </g>
      ))}
      {range(50).map((i) => <circle key={i} cx={at(i, 31) * 520} cy={at(i, 32) * 130} r={0.8 + at(i, 33) * 1.6} fill="#f7c25a" opacity=".8" />)}
      <rect y="178" width="520" height="22" fill="#120b0b" />
    </>
  );
}

function Wedding() {
  return (
    <>
      <rect y="160" width="520" height="40" fill="#4a1512" />
      <rect x="0" y="0" width="520" height="16" fill="#3a100e" />
      {[20, 500].map((x) => <rect key={x} x={x - 9} y="0" width="18" height="170" fill="#3a100e" />)}
      <path d="M0 16 Q130 66 260 16 Q390 66 520 16 V0 H0Z" fill="#c9952e" opacity=".85" />
      {[75, 165, 355, 445].map((x, i) => (
        <g key={x}>
          <path d={`M${x} 16 V${58 + (i % 2) * 14}`} stroke="#c9952e" strokeWidth="2" />
          <ellipse cx={x} cy={76 + (i % 2) * 14} rx="20" ry="18" fill="#e2502f" stroke="#c9952e" strokeWidth="2" />
          <ellipse cx={x} cy={76 + (i % 2) * 14} rx="8" ry="18" fill="#f08a4a" opacity=".6" />
          <path d={`M${x} ${94 + (i % 2) * 14} v16`} stroke="#c9952e" strokeWidth="3" />
        </g>
      ))}
      <circle cx="260" cy="92" r="34" fill="#c9952e" /><circle cx="260" cy="92" r="29" fill="#a8322d" />
      <text x="260" y="106" textAnchor="middle" fontSize="38" fill="#f1d58a" fontFamily="serif">囍</text>
    </>
  );
}

/** 겨울밤의 장강: 강 건너 늘어선 배와 불빛 */
function River() {
  return (
    <>
      <circle cx="420" cy="42" r="20" fill="#efe6cc" opacity=".9" />
      <path d="M0 112 Q70 78 150 104 T310 96 T520 108 V130 H0Z" fill="#2a3a4c" opacity=".85" />
      <rect y="122" width="520" height="78" fill="#35536b" />
      {range(14).map((i) => {
        const x = 20 + i * 37, y = 128 + (i % 2) * 7;
        return (
          <g key={i}>
            <path d={`M${x - 15} ${y} h30 l-6 9 h-18Z`} fill="#1c1712" />
            <path d={`M${x} ${y} V${y - 27}`} stroke="#1c1712" strokeWidth="2" />
            <path d={`M${x + 1} ${y - 26} q13 9 0 21Z`} fill="#c9b78e" opacity=".85" />
            <circle cx={x - 9} cy={y - 4} r="1.8" fill="#f7c25a" />
          </g>
        );
      })}
      {range(26).map((i) => <path key={i} d={`M${at(i, 41) * 500} ${150 + at(i, 42) * 46} q8 -4 16 0 q8 4 16 0`} stroke="#a9c0c2" strokeWidth="1.2" fill="none" opacity=".45" />)}
      <path d="M0 200 V186 Q120 172 250 188 T520 182 V200Z" fill="#1a2028" />
      {[60, 300, 455].map((x) => <Flag key={x} x={x} y={192} color="#a8322d" h={44} />)}
    </>
  );
}

/** 화용도: 비 내린 좁은 산길 */
function Pass() {
  return (
    <>
      <path d="M0 0 H150 Q205 90 176 200 H0Z" fill="#4a5148" /><path d="M0 0 H95 Q150 100 120 200 H0Z" fill="#373d37" />
      <path d="M520 0 H372 Q318 96 346 200 H520Z" fill="#4a5148" /><path d="M520 0 H428 Q376 104 402 200 H520Z" fill="#373d37" />
      <path d="M232 92 Q262 86 288 92 L346 200 H176Z" fill="#7a6247" />
      {range(9).map((i) => <ellipse key={i} cx={215 + at(i, 51) * 95} cy={120 + i * 9} rx={7 + i} ry="3" fill="#574432" opacity=".7" />)}
      {[30, 80, 140, 385, 440, 495].map((x, i) => <path key={x} d={`M${x} ${150 + (i % 3) * 12} l-13 0 l13 -40 l13 40Z`} fill="#26302a" />)}
      {range(60).map((i) => <path key={i} d={`M${at(i, 61) * 520} ${at(i, 62) * 190} l-3 11`} stroke="#dfe3e4" strokeWidth="1" opacity=".4" />)}
    </>
  );
}

const BACK: Record<SceneId, React.ReactNode> = {
  cottage: <Cottage />, 'cottage-snow': <Cottage snow />, peach: <Peach />, camp: <Camp />, fire: <Fire />, wedding: <Wedding />, river: <River />, pass: <Pass />,
};
