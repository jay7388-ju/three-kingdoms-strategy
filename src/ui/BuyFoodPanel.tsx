import { useState } from 'react';
import type { City, Officer } from '../data/types';
import { foodFor, foodShort, goldToHarvest } from '../game/market';
import { RULES } from '../game/rules';
import { foodUpkeep, type GameState } from '../game/state';
import { NumberInput } from './NumberInput';
import { WhoSelect, leastNeeded } from './WhoSelect';

/** 병량 사기: 쓸 금과 맡을 장수를 정한다. gold와 officerId는 책사의 조언이 미리 채워 준 값 */
export function BuyFoodPanel({ state, city, free, gold: planned, officerId, onBuy }: { state: GameState; city: City; free: Officer[]; gold?: number; officerId?: string; onBuy: (officerId: string, gold: number) => void }) {
  const [gold, setGold] = useState(planned ?? 0);
  const list = leastNeeded(free);
  const [who, setWho] = useState<string | null>(officerId ?? list[0]?.id ?? null);
  const set = (n: number) => setGold(Math.max(0, Math.min(city.gold, Math.floor(n) || 0)));
  const need = goldToHarvest(state, city);
  const upkeep = foodUpkeep(city);
  const after = city.food + foodFor(gold);
  const enough = foodShort(state, { ...city, food: after }) === 0;
  const missing = !gold ? '쓸 금을 정해 주세요' : !list.some((o) => o.id === who) ? '맡을 장수를 골라 주세요' : null;

  return (
    <div className="targets move-panel">
      <p>금을 얼마나 쓸까요? <small>금 1에 병량 {RULES.foodPerGold}</small></p>
      <div className={`cargo ${gold ? 'on' : ''}`}>
        <b>금</b>
        <NumberInput label="병량을 살 금" value={gold} onChange={set} />
        <span className="cargo-quick">
          <button className="mini-btn" onClick={() => set(city.gold / 2)}>절반</button>
          <button className="mini-btn" onClick={() => set(city.gold)}>전부</button>
          <button className="mini-btn" disabled={!gold} onClick={() => set(0)}>0</button>
        </span>
        <input type="range" aria-label="병량을 살 금 막대" min={0} max={city.gold} step={city.gold < 1000 ? 1 : 10} value={gold} onChange={(e) => set(Number(e.target.value))} />
        <small>{city.name}에 금 {(city.gold - gold).toLocaleString()} 남아요</small>
      </div>
      {need > 0 && foodFor(need) >= foodShort(state, city) && <button className="mini-btn" onClick={() => set(need)}>{RULES.harvestMonth}월 수확까지 먹을 만큼 (금 {need.toLocaleString()})</button>}
      <p className="small">
        병량 {city.food.toLocaleString()} → <b>{after.toLocaleString()}</b>
        {upkeep > 0 && (enough ? `. ${RULES.harvestMonth}월 수확까지 넉넉해요.` : `. ${after < upkeep ? '한 달치가 안 돼요' : `${Math.floor(after / upkeep)}달치예요`}. ${RULES.harvestMonth}월 수확까지는 모자라요.`)}
      </p>
      <WhoSelect list={list} value={who} onChange={setWho} />
      <button className="move-go" disabled={!!missing} onClick={() => onBuy(who!, gold)}>
        {missing ?? `금 ${gold.toLocaleString()}으로 병량 ${foodFor(gold).toLocaleString()} 사기`}
      </button>
    </div>
  );
}
