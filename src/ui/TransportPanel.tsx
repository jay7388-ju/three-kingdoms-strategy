import { useState } from 'react';
import type { City, Officer } from '../data/types';
import { j } from '../game/josa';
import { foodUpkeep, type GameState } from '../game/state';
import { CARGO, cargoText, incoming, type Cargo, type CargoKey } from '../game/transport';
import { reachable, travelMonths, travelText } from '../game/travel';
import { statLine } from './commandTargets';

export interface TransportPlan { officerId: string; to: string; cargo: Cargo }

const total = (o: Officer) => Object.values(o.stats).reduce((a, b) => a + b, 0);

/** 수송: 보낼 금·병량·병력을 정하고, 받을 도시와 맡을 장수를 골라 보낸다. plan은 책사의 조언이 미리 채워 준 값 */
export function TransportPanel({ state, city, free, plan, onSend }: { state: GameState; city: City; free: Officer[]; plan?: TransportPlan; onSend: (p: TransportPlan) => void }) {
  const [cargo, setCargo] = useState<Cargo>(plan?.cargo ?? { gold: 0, food: 0, troops: 0 });
  const [to, setTo] = useState<string | null>(plan?.to ?? null);
  // 누가 맡아도 결과가 같으니, 다른 일에 덜 아까운 장수를 먼저 골라 둔다
  const list = [...free].sort((a, b) => total(a) - total(b));
  const [who, setWho] = useState<string | null>(plan?.officerId ?? list[0]?.id ?? null);
  const ways = reachable(state, city);
  const way = ways.find((x) => x.city.id === to);
  const officer = list.find((o) => o.id === who);
  const text = cargoText(cargo);
  const missing = !text ? '보낼 양을 정해 주세요' : !way ? '받을 도시를 골라 주세요' : !officer ? '맡을 장수를 골라 주세요' : null;
  const set = (k: CargoKey, v: number) => setCargo({ ...cargo, [k]: Math.max(0, Math.min(city[k], Math.floor(v) || 0)) });

  const upkeep = foodUpkeep({ ...city, troops: city.troops - cargo.troops });
  const months = upkeep > 0 ? Math.floor((city.food - cargo.food) / upkeep) : Infinity;

  return (
    <div className="targets move-panel">
      <p>무엇을 얼마나 보낼까요?</p>
      {CARGO.map(({ key, name, unit }) => (
        <div key={key} className={`cargo ${cargo[key] ? 'on' : ''}`}>
          <b>{name}</b>
          <input type="number" inputMode="numeric" aria-label={`보낼 ${name}`} min={0} max={city[key]} step={100} value={cargo[key] || ''} placeholder="0" onChange={(e) => set(key, Number(e.target.value))} />
          <span className="cargo-quick">
            <button className="mini-btn" onClick={() => set(key, city[key] / 2)}>절반</button>
            <button className="mini-btn" onClick={() => set(key, city[key])}>전부</button>
            <button className="mini-btn" disabled={!cargo[key]} onClick={() => set(key, 0)}>0</button>
          </span>
          <input type="range" aria-label={`보낼 ${name} 막대`} min={0} max={city[key]} step={city[key] < 1000 ? 1 : 100} value={cargo[key]} onChange={(e) => set(key, Number(e.target.value))} />
          <small>{city.name}에 {(city[key] - cargo[key]).toLocaleString()}{unit} 남아요</small>
        </div>
      ))}
      {cargo.troops > 0 && cargo.troops === city.troops && <p className="small warn-text">병력을 모두 보내면 {j(city.name, '을를')} 지킬 병사가 없어요.</p>}
      {(cargo.food > 0 || cargo.troops > 0) && months < 6 && <p className="small warn-text">{city.name}에 남는 병량은 {months < 1 ? '한 달치가 안 돼요' : `${months}달치예요`}.</p>}
      <p>어디로 보낼까요?</p>
      <div className="move-to cargo-to">
        {ways.map(({ city: c, steps }) => {
          const coming = incoming(state, c).length;
          return (
            <button key={c.id} aria-pressed={to === c.id} className={to === c.id ? 'on' : ''} onClick={() => setTo(c.id)}>
              <b>{c.name}</b><small>{travelText(travelMonths(steps))}</small>
              <small>금 {c.gold.toLocaleString()}</small><small>병량 {c.food.toLocaleString()}</small><small>병력 {c.troops.toLocaleString()}</small>
              {coming > 0 && <small>오는 수송대 {coming}</small>}
            </button>
          );
        })}
      </div>
      <label className="cargo-who"><span>맡을 장수</span>
        <select value={who ?? ''} onChange={(e) => setWho(e.target.value)}>
          {list.map((o) => <option key={o.id} value={o.id}>{o.name} ({statLine(o)})</option>)}
        </select>
        <small>이번 달 명령을 하나 쓰고 도시에 남아요. 누가 맡아도 결과는 같아요.</small>
      </label>
      {!missing && <p className="cargo-sum">{text}<small> {travelText(travelMonths(way!.steps))}</small></p>}
      <button className="move-go" disabled={!!missing} onClick={() => onSend({ officerId: who!, to: to!, cargo })}>
        {missing ?? `${j(way!.city.name, '으로')} 보내기`}
      </button>
    </div>
  );
}
