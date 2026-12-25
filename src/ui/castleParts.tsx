import { useEffect, useState, type ReactNode } from 'react';
import type { UnitType } from '../battle/types';
import type { City, Officer } from '../data/types';
import { capsAt, cityCaps, cityLevel, levelInfo, maxCityLevel, promotion, LEVEL_RULES } from '../game/cityLevel';
import { officerGrade } from '../game/officers';
import { governorOf } from '../game/governor';
import { cityById, isRuler, type GameState } from '../game/state';
import { travelText } from '../game/travel';
import { loadUnitArt, troopArt } from '../render/unitArt';
import type { BuildingId } from './CastleScene';
import { useCastleImage } from './castleImage';
import { Portrait } from './Portrait';
import { UnitBadge } from './UnitBadge';

/** 성 안 화면 오른쪽 창의 부품들 (수치 칸, 건물 그림 띠, 병종·병기 카드, 장수 줄) */

const ICONS = {
  gold: <><circle cx="10" cy="10" r="7.5" fill="#d9ab45" /><rect x="7.2" y="7.2" width="5.6" height="5.6" fill="#f5ecd7" /></>,
  food: <><path d="M10 18V7" /><path d="M10 7c-2-1-2-4 0-5.5 2 1.5 2 4.5 0 5.5ZM10 11c-3 0-4.5-2-4.5-4C8 7 10 8.5 10 11Zm0 0c3 0 4.5-2 4.5-4C12 7 10 8.5 10 11Zm0 4.5c-3 0-4.5-2-4.5-4 2.5 0 4.5 1.5 4.5 4Zm0 0c3 0 4.5-2 4.5-4-2.5 0-4.5 1.5-4.5 4Z" fill="#c99a3a" /></>,
  troops: <><path d="M3.5 13C3.5 6 6 3.5 10 3.5S16.5 6 16.5 13l-3 1v-3.5h-7V14Z" fill="#7d8590" /><path d="M10 3.5V1M8.5 10.5h3" /></>,
  people: <><circle cx="7" cy="6.5" r="3" fill="#b98a62" /><path d="M1.5 17c0-4 2.5-6 5.5-6s5.5 2 5.5 6Z" fill="#7c9a6a" /><circle cx="14" cy="7.5" r="2.5" fill="#c99b73" /><path d="M13.5 17h5c0-3.5-1.5-5.5-4.5-5.5" fill="#93ad80" /></>,
} satisfies Record<string, ReactNode>;

/** 금·병량·병력·인구 칸 */
export function StatTile({ icon, label, value, sub }: { icon: keyof typeof ICONS; label: string; value: number; sub: ReactNode }) {
  return (
    <div className="res-tile">
      <svg viewBox="0 0 20 20" aria-hidden stroke="#2b2520" strokeWidth="1.1" strokeLinejoin="round">{ICONS[icon]}</svg>
      <span className="res-label">{label}</span>
      <b>{value.toLocaleString()}</b>
      <small>{sub}</small>
    </div>
  );
}

/** 성 안 그림(1248×832)에서 건물마다 보여 줄 가운데 자리 */
const CROP_AT: Record<BuildingId, [number, number]> = {
  office: [770, 170], fields: [255, 120], market: [1030, 290], barracks: [310, 370], workshop: [1000, 590], wall: [630, 625], inn: [235, 640],
};
/** 성 안 그림에서 그 건물 부분만 잘라 보여 주는 칸. ratio는 칸의 가로÷세로, span은 그림에서 자를 가로 너비 */
export function BuildingCrop({ id, ratio, span, season, children }: { id: BuildingId; ratio: number; span: number; season: string; children?: ReactNode }) {
  const { url } = useCastleImage(season);
  const [cx, cy] = CROP_AT[id];
  const h = span / ratio;
  const at = (c: number, part: number, full: number) => `${(Math.min(full - part, Math.max(0, c - part / 2)) / (full - part)) * 100}%`;
  return (
    <span className={`bld-crop ${season}`} style={{ aspectRatio: ratio, backgroundImage: url ? `url(${url})` : undefined, backgroundSize: `${(1248 / span) * 100}% auto`, backgroundPosition: `${at(cx, span, 1248)} ${at(cy, h, 832)}` }}>
      {children}
    </span>
  );
}

/** 전투 화면과 같은 병종·병기 그림. 그림을 못 읽으면 병종 표지로 대신한다 */
function UnitPicture({ type, tier, color }: { type: UnitType; tier: number; color: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadUnitArt([]).then(() => { if (live) setUrl(troopArt(type, tier, color)?.toDataURL() ?? null); });
    return () => { live = false; };
  }, [type, tier, color]);
  return <span className="unit-pic">{url ? <img src={url} alt="" draggable={false} /> : <UnitBadge type={type} />}</span>;
}

/** 병기를 만들거나 병종을 강화하는 카드 */
export function UnitCard({ type, tier, color, name, count, desc, action, off, on, onClick }: {
  type: UnitType; tier: number; color: string; name: string; count: ReactNode; desc: string; action: string; off: string | null; on: boolean; onClick: () => void;
}) {
  return (
    <button type="button" className={`unit-choice ${on ? 'on' : ''}`} disabled={!!off} aria-pressed={on} onClick={onClick}>
      <UnitPicture type={type} tier={tier} color={color} />
      <span className="uc-head"><b>{name}</b><span>{count}</span></span>
      <span className="uc-desc">{desc}</span>
      <span className="uc-act">{off ?? action}</span>
    </button>
  );
}

/** 개발 수치 막대 */
export function Meter({ label, value, cap, note }: { label: string; value: number; cap: number; note: string }) {
  return (
    <div className="meter">
      <span>{label} <b>{value}</b> / {cap}</span><small>{note}</small>
      <i><u style={{ width: `${Math.min(100, (value / Math.max(1, cap)) * 100)}%` }} /></i>
    </div>
  );
}

/** 도시 레벨 표지 */
export function LevelBadge({ city }: { city: City }) {
  return <span className="lv-badge"><b>{cityLevel(city)}</b>{levelInfo(city).name}</span>;
}

/** 다음 레벨: 조건을 얼마나 채웠는지와 승격하면 좋아지는 점. children은 승격 단추 */
export function PromotionBox({ city, children }: { city: City; children?: ReactNode }) {
  const p = promotion(city);
  if (!p) return <div className="promo"><p className="promo-head"><LevelBadge city={city} /><small>이 도시의 최고 레벨이에요</small></p></div>;
  const now = cityCaps(city), next = capsAt(city, p.level);
  const more = (['agriculture', 'commerce'] as const).filter((k) => next[k] > now[k]).map((k) => `${k === 'agriculture' ? '농업' : '상업'} 상한 ${now[k]} → ${next[k]}`);
  return (
    <div className="promo">
      <p className="promo-head"><LevelBadge city={city} /><span aria-hidden>→</span><b>{p.level} {p.info.name}</b><small>최고 {maxCityLevel(city)}</small></p>
      <ul className="promo-needs">
        {p.needs.map((n) => (
          <li key={n.label} className={n.ok ? 'ok' : ''}>
            <span>{n.ok ? '✓ ' : ''}{n.label}</span>
            <i><u style={{ width: `${Math.min(100, (n.now / n.need) * 100)}%` }} /></i>
            <small>{n.now.toLocaleString()} / {n.need.toLocaleString()}</small>
          </li>
        ))}
      </ul>
      <p className="promo-gain">승격하면 {[...more, `수입·수확 +${Math.round(LEVEL_RULES.income * 100)}%p`, p.info.perk].join(' · ')}</p>
      {children}
    </div>
  );
}

const STATS = [['통솔', 'leadership'], ['무력', 'war'], ['지력', 'intelligence'], ['정치', 'politics'], ['매력', 'charisma']] as const;
const level = (v: number) => (v >= 90 ? 'top' : v >= 80 ? 'high' : v < 50 ? 'low' : '');

/** 장수 한 줄: 얼굴, 이름, 충성, 능력치 다섯 칸. 누르면 장수 정보 */
export function OfficerRow({ state, officer: o, onClick }: { state: GameState; officer: Officer; onClick: () => void }) {
  const done = state.acted.includes(o.id);
  const ruler = isRuler(state, o.id);
  const governor = governorOf(state, cityById(state, o.cityId))?.id === o.id;
  const grade = officerGrade(o);
  return (
    <li>
      <button type="button" className={`officer-row ${done ? 'done' : ''}`} onClick={onClick}>
        <Portrait state={state} officer={o} head={50} />
        <span className="or-head">
          <b>{o.name}</b><span className={`grade gmini grade-${grade}`}>{grade}</span>
          {ruler && <span className="or-tag">군주</span>}
          {governor && <span className="or-tag gov">태수</span>}
          {o.travel ? <span className="or-tag gray">오는 중 · {travelText(o.travel)}</span> : done && <span className="or-tag gray">명령 완료</span>}
          {!ruler && <small>충성 {o.loyalty}</small>}
        </span>
        <span className="or-stats">
          {STATS.map(([label, key]) => <span key={key} className={level(o.stats[key])}><small>{label}</small><b>{o.stats[key]}</b></span>)}
        </span>
      </button>
    </li>
  );
}
