import { useBack } from '../app/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FanBadge, UnitBadge } from './UnitBadge';
import { CutIn } from './CutIn';
import { getSettings, setSettings } from '../audio/sound';
import { play } from '../audio/sound';
import { alive, attackStructure, attackUnit, bondMates, commandFor, commandRate, endBattleTurn, estimateStructure, forecast, gateCell, gateFront, inTowerRange, isAdvisor, isNaval, moveUnit, rangeCells, rangeOf, reachable, sideTotal, strikeCells, structureHp, structuresFrom, STRUCT_NAME, targetsFrom, tileAt, towersUp, unitAt, waitUnit } from '../battle/battle';
import { WALL_LEVELS, tierName, tierPerks } from '../game/siege';
import { duelHelpers } from '../battle/field';
import { burntShips, commanderOf, fireChance, fireRange, fireSpots, fireTargets, fireTiming, routedFleet, setFire } from '../battle/river';
import { BATTLE, CASTLE, COMMAND, HEAL, RIVER, TACTICS, TERRAIN_NAME, TIER, TOWER, UNIT_INFO, type TacticId } from '../battle/rules';
import { availableTactics, estimateFire, healAmount, healsLeft, duel, duelTargets, acceptsDuel, tacticChance, tacticRangeOf, tacticTargets, castTactic } from '../battle/tactics';
import { BOND_RULES } from '../game/bonds';
import { PLAN_INFO } from '../battle/stance';
import { DuelDialog } from './DuelDialog';
import { ReliefDialog } from './ReliefDialog';
import { FieldDialog } from './FieldDialog';
import { lootOf, PITCHED_NAME, SITE_INFO, siteAt, withdraw } from '../battle/pitched';
import { canCallRelief, reliefSources } from '../game/relief';
import { canUltimate, ultSelfUseful, ultTargets, castUltimate } from '../battle/ultimate';
import { ULT_KIND } from '../game/officers';
import type { BattleState, BattleUnit, ReliefUnit, Side } from '../battle/types';
import { cityById, forceOf, isRuler, playerForce, seasonOf, type GameState } from '../game/state';
import type { PortraitInput } from '../render/portrait';
import { resolveBattle } from '../game/war';
import { autoBattleKeepPlayer } from '../game/autoplay';
import type { Season } from '../render/fieldArt';
import { BattleView, type BattleCamera, type Highlight } from '../render/BattleView';
import { startNextPending } from '../game/ai';
import { checkOutcome } from '../game/turn';

const afterBattle = (s: GameState) => {
  const t = checkOutcome(s);
  return t.outcome ? t : startNextPending(t);
};
import { j } from '../game/josa';
import { SKILLS, type SkillId } from '../game/growth';
import { LAYOUT_NAME } from '../battle/maps';
import { SKY_NAME, skyOf, themeOf, THEMES } from '../render/fieldTheme';
import { describeProfile, terrainProfile } from '../data/terrain';

/** 적의 차례에 보여 줄 한 장면: 부대 하나가 움직인 뒤의 전장 */
interface EnemyStep { battle: BattleState; actor: string | null }

interface Props {
  state: GameState;
  setState: (s: GameState) => void;
  onResume: (s: GameState) => void; // 턴을 넘기다 벌어진 전투를 마쳤다 (결과까지 반영한 상태)
}

/** 호표기는 공격한 뒤 한 번 더 움직이므로 고른 채로 둔다 */
const movesAgain = (u: BattleUnit) => u.type === 'cavalry' && (u.tier ?? 1) >= 3;

const pctOf = (v: number) => `${Math.round(v * 100)}%`;
/** 계략 대상 위에 적을 글: 성공 확률과 효과 */
const tacticTip = (b: BattleState, u: BattleUnit, id: TacticId, t: BattleUnit) =>
  id === 'heal' ? `+${healAmount(u, t).toLocaleString()}` : `${pctOf(tacticChance(b, u, id, t))}${id === 'fire' ? ` 약 ${fireLoss(b, u, t).toLocaleString()}` : ''}`;
const fireLoss = (b: BattleState, u: BattleUnit, t: BattleUnit, rate = 1) => Math.min(t.troops, Math.floor(estimateFire(b, u, t) * rate));

const hex = (c: string | undefined, fallback = 0x8a8178) => (c ? parseInt(c.slice(1), 16) : fallback);

export function BattleScreen({ state, setState, onResume }: Props) {
  const live = state.battle!;
  // 적의 차례: 결과는 이미 정해져 저장돼 있고, 화면만 한 부대씩 따라간다
  const [replay, setReplay] = useState<null | { steps: EnemyStep[]; i: number }>(null);
  const b = replay ? replay.steps[replay.i].battle : live;
  const busy = !!replay;
  const [ask, setAsk] = useState<null | 'retreat' | 'auto' | 'withdraw'>(null); // 되돌릴 수 없는 버튼은 한 번 더 묻는다
  const me = playerForce(state);
  const mySide: Side = b.attackerForceId === me.id ? 'attack' : 'defend';
  const [selId, setSelId] = useState<string | null>(null);
  const [mode, setMode] = useState<null | { kind: 'tactic'; id: TacticId } | { kind: 'duel' } | { kind: 'ult' } | { kind: 'fire' }>(null);
  const sel = b.units.find((u) => u.id === selId && !u.routed) ?? null;
  // 이동 되돌리기: 방금 이동한 부대가 아직 행동하지 않았으면 이동 전으로 돌린다 (이동은 난수를 쓰지 않는다)
  const [undo, setUndo] = useState<null | { battle: BattleState; unitId: string }>(null);
  const undoUnit = undo ? b.units.find((u) => u.id === undo.unitId) : undefined;
  const canUndo = !busy && !!undo && !!undoUnit && undoUnit.moved && !undoUnit.done && !b.result && b.day === undo.battle.day;
  // 적 범위 보기: 적 부대를 고르면 그 부대, 버튼을 켜면 모든 적이 이번 차례에 닿을 수 있는 칸
  const [showThreat, setShowThreat] = useState(false);
  const camera = useRef<BattleCamera>(null);
  const [zoomed, setZoomed] = useState(false);
  const [fast, setFast] = useState(getSettings().speed === 2);
  const city = cityById(state, b.cityId);
  const atk = forceOf(state, b.attackerForceId);
  const def = forceOf(state, b.defenderForceId);

  // 새 전투 기록에 계략이 있으면 컷인을 띄운다 (적의 계략도 보여 준다)
  const [cut, setCut] = useState<null | { officerId: string | null; title: string; sub: string; side: 'left' | 'right' }>(null);
  const seenLines = useRef(b.log.length);
  useEffect(() => {
    const fresh = b.log.slice(0, Math.max(0, b.log.length - seenLines.current));
    seenLines.current = b.log.length;
    if (fresh.some((l) => l.startsWith('바람이 바뀌었다!'))) {
      const u = mySide === 'defend' ? fireTiming(b).ready[0] ?? alive(b, 'defend').find((x) => x.officerId) : undefined;
      setCut({ officerId: u?.officerId ?? null, title: '동남풍', sub: mySide === 'defend' ? '바람이 바뀌었다! 지금부터 화공을 쓸 수 있다' : '바람이 바뀌었다! 배 위의 부대는 화공을 조심하라', side: mySide === 'defend' ? 'left' : 'right' });
      return;
    }
    const turn = fresh.find((l) => l.startsWith('선단이 무너졌다!') || l.endsWith('총공격이다!') || l.endsWith('총공격에 나섰다!'));
    if (turn) {
      const boss = commanderOf(b), fell = turn.startsWith('선단');
      const sub = fell ? (mySide === 'defend' ? `강을 건너 ${j(boss?.name ?? '총대장', '을를')} 쫓아라!` : '배를 잃었다. 총대장을 지켜라!') : mySide === 'defend' ? '북군이 모두 강을 건너온다. 본영을 지켜라!' : '모두 강을 건넌다!';
      setCut({ officerId: (fell && mySide === 'defend' ? alive(b, 'defend').find((x) => x.officerId) : boss)?.officerId ?? null, title: fell ? '선단 붕괴' : '총공격', sub, side: fell === (mySide === 'defend') ? 'left' : 'right' });
      return;
    }
    for (const line of [...fresh].reverse()) {
      const rm = line.match(/^(.+)에서 (.+)의 지원군이 도착했다! \((.+)\)$/);
      if (rm) {
        const u = b.units.find((x) => x.name === rm[2] && x.homeCityId);
        setCut({ officerId: u?.officerId ?? null, title: '지원군', sub: `${rm[1]}에서 ${rm[2]} 도착 · ${rm[3]}`, side: u?.side === mySide ? 'left' : 'right' });
        break;
      }
      const fm = line.match(/^【(야전|공성|거점)】 (.+)$/);
      if (fm) {
        const u = b.units.find((x) => (fm[1] === '거점' ? fm[2].startsWith(`${x.name} 부대가`) : x.side === 'defend' && fm[2].startsWith(`${x.name}의`)));
        const side = fm[1] === '공성' ? 'attack' : u?.side ?? 'defend';
        setCut({ officerId: u?.officerId ?? null, title: fm[1] === '공성' ? '공성전' : fm[1], sub: fm[2], side: side === mySide ? 'left' : 'right' });
        break;
      }
      const pm = line.match(/^【수비】 (.+)의 (.+?)! (.+)$/);
      if (pm) {
        const u = b.units.find((x) => x.side === 'defend' && x.name === pm[1]);
        setCut({ officerId: u?.officerId ?? null, title: pm[2], sub: pm[3], side: mySide === 'defend' ? 'left' : 'right' });
        break;
      }
      const um = line.match(/^【필살기】 (.+)의 (.+?)! (.+)$/);
      if (um) {
        const u = b.units.find((x) => x.name === um[1]);
        setCut({ officerId: u?.officerId ?? null, title: um[2], sub: `${um[1]} · ${um[3]}`, side: u?.side === mySide ? 'left' : 'right' });
        play('rout');
        break;
      }
      const m = line.match(/^(.+)의 (\S+) → (.+?): (.+)$/);
      const tac = m && Object.values(TACTICS).find((t) => t.name === m[2]);
      if (!m || !tac) continue;
      const u = b.units.find((x) => x.name === m[1]);
      setCut({ officerId: u?.officerId ?? null, title: tac.name, sub: `${m[1]} → ${m[3]} · ${m[4]}`, side: u?.side === mySide ? 'left' : 'right' });
      break;
    }
  }, [b, mySide]);
  const closeCut = useCallback(() => setCut(null), [setCut]);

  // 한 장면씩 넘긴다. 컷인이나 일기토가 떠 있으면 끝날 때까지 기다린다
  const pausedByDuel = busy && !!b.lastDuel;
  useEffect(() => {
    if (!replay || cut || pausedByDuel) return;
    const t = setTimeout(() => setReplay(replay.i + 1 < replay.steps.length ? { ...replay, i: replay.i + 1 } : null), fast ? 380 : 800);
    return () => clearTimeout(t);
  }, [replay, cut, pausedByDuel, fast]);
  const closeDuel = () => {
    if (replay) setReplay({ ...replay, steps: replay.steps.map((x, i) => (i === replay.i ? { ...x, battle: { ...x.battle, lastDuel: null } } : x)) });
    else setState({ ...state, battle: { ...live, lastDuel: null } });
  };

  // 지원군: 방어 전투 첫날에 저절로 한 번 묻고, 닫아도 그날 안에는 버튼으로 다시 연다
  const battleKey = `${state.monthsPlayed} ${b.fromCityId} ${b.cityId}`;
  const [asked, setAsked] = useState<string | null>(null);
  const callable = mySide === 'defend' && !b.askField && canCallRelief(state);
  const helpers = callable ? reliefSources(state, city) : [];

  /** 난수를 쓰는 전투 함수를 부르고, 바뀐 씨앗을 게임 상태에 돌려 놓는다 */
  const apply = (fn: (b: BattleState, r: { seed: number }) => BattleState) => {
    const r = { seed: state.seed };
    const nb = fn(b, r);
    setState({ ...state, battle: nb, seed: r.seed });
  };

  const threat = useMemo(() => {
    const enemies = b.units.filter((u) => !u.routed && u.side !== mySide);
    const list = sel && sel.side !== mySide ? [sel] : showThreat ? enemies : [];
    if (!list.length || b.result) return undefined;
    const set = new Set<string>();
    if (showThreat && mySide === 'attack') for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) if (inTowerRange(b, x, y)) set.add(`${x},${y}`);
    for (const u of list) {
      // 다음 차례를 미리 보는 것이라 움직이기 전으로 본다. 혼란에 빠진 부대는 제자리에서만 친다
      const fresh = { ...u, moved: u.confused > 0, done: false, spent: false };
      set.add(`${u.x},${u.y}`);
      for (const key of reachable(b, fresh).keys()) set.add(key);
      for (const key of strikeCells(b, fresh)) set.add(key);
    }
    return set;
  }, [b, sel, mySide, showThreat]);

  const highlight: Highlight = useMemo(() => {
    const h: Highlight = { move: new Set(), attack: new Set(), special: new Set(), selected: replay ? replay.steps[replay.i].actor : sel?.id ?? null, threat, tips: new Map() };
    if (!replay && sel && sel.side === mySide && !sel.done && !b.result) {
      if (mode?.kind === 'fire') {
        for (const t of fireTargets(b, sel)) h.special.add(`${t.x},${t.y}`);
        return h; // 확률은 어느 배나 같아서 버튼에만 적는다
      }
      if (mode) {
        h.aura = mode.kind === 'tactic' ? { range: tacticRangeOf(mode.id), heal: mode.id === 'heal' } : null;
        const list = mode.kind === 'duel' ? duelTargets(b, sel) : mode.kind === 'ult' ? ultTargets(b, sel) : tacticTargets(b, sel, mode.id);
        for (const t of list) {
          h.special.add(`${t.x},${t.y}`);
          if (mode.kind === 'tactic') h.tips!.set(`${t.x},${t.y}`, tacticTip(b, sel, mode.id, t));
          if (mode.kind === 'duel') h.tips!.set(`${t.x},${t.y}`, acceptsDuel(sel, t) ? `무력 ${t.war}` : '피할 듯');
        }
        return h;
      }
      if (!sel.moved) for (const k of reachable(b, sel).keys()) h.move.add(k);
      // 화공 때: 걸어가서 불을 놓을 수 있는 가까운 자리를 알려 준다
      if (!sel.moved && b.river && !fireTargets(b, sel).length) for (const c of fireSpots(b, sel).slice(0, 3)) h.tips!.set(`${c.x},${c.y}`, '화공 자리');
      // 공격 범위: 지금 자리의 사거리는 테두리로, 이동해서 칠 수 있는 칸은 옅은 붉은색으로
      if (!sel.spent) h.rangeFrom = (x, y) => [...rangeCells(b, sel, x, y), ...structuresFrom(b, sel, x, y).map((t) => `${t.x},${t.y}`)];
      if (!sel.moved && !sel.spent && !showThreat) h.strike = strikeCells(b, sel);
      // 걸어가서 성문을 칠 수 있는 칸을 알려 준다 (이미 문 앞이면 예상 피해와 겹치니 뺀다)
      if (mySide === 'attack' && !sel.moved && !sel.spent && sel.type !== 'catapult' && !gateFront(b).some((c) => c.x === sel.x && c.y === sel.y)) for (const c of gateFront(b)) if (h.move.has(`${c.x},${c.y}`)) h.tips!.set(`${c.x},${c.y}`, '성문 앞');
      // 책사를 고르면 지금 지휘를 받는 아군을 알려 준다
      if (commandRate(b, sel) > 0) for (const u of alive(b, mySide)) if (commandFor(b, u)?.by.id === sel.id) h.tips!.set(`${u.x},${u.y}`, `+${pctOf(commandRate(b, sel))}`);
      // 칠 수 있는 곳 위에 예상 피해를 적는다
      for (const t of targetsFrom(b, sel)) {
        h.attack.add(`${t.x},${t.y}`);
        h.tips!.set(`${t.x},${t.y}`, `약 ${forecast(b, sel, t).dealt.toLocaleString()}`);
      }
      for (const t of structuresFrom(b, sel)) {
        h.attack.add(`${t.x},${t.y}`);
        h.tips!.set(`${t.x},${t.y}`, `약 ${Math.min(structureHp(b, t), estimateStructure(sel, t.kind)).toLocaleString()}`);
      }
    }
    return h;
  }, [b, sel, mySide, mode, threat, showThreat, replay]);

  const onTile = (x: number, y: number) => {
    if (b.result || busy || b.askField) return;
    setAsk(null);
    const u = unitAt(b, x, y);
    if (sel && mode?.kind === 'fire' && highlight.special.has(`${x},${y}`)) {
      setUndo(null);
      apply((bb, r) => setFire(bb, r, sel.id, x, y));
      setMode(null);
      setSelId(null);
      return;
    }
    if (sel && mode && mode.kind !== 'fire' && u && highlight.special.has(`${x},${y}`)) {
      const m = mode;
      setUndo(null);
      apply((bb, r) => (m.kind === 'duel' ? duel(bb, r, sel.id, u.id) : m.kind === 'ult' ? castUltimate(bb, r, sel.id, u.id) : castTactic(bb, r, sel.id, m.id, u.id)));
      setMode(null);
      setSelId(null);
      return;
    }
    setMode(null);
    if (sel && sel.side === mySide && !sel.done) {
      if (u && u.side !== mySide && highlight.attack.has(`${x},${y}`) && targetsFrom(b, sel).some((t) => t.id === u.id)) {
        apply((bb, r) => attackUnit(bb, r, sel.id, u.id));
        setUndo(null);
        if (!movesAgain(sel)) setSelId(null);
        return;
      }
      // 성문·성벽 치기
      if (highlight.attack.has(`${x},${y}`) && structuresFrom(b, sel).some((t) => t.x === x && t.y === y)) {
        apply((bb, r) => attackStructure(bb, r, sel.id, x, y));
        setUndo(null);
        play('hit');
        if (!movesAgain(sel)) setSelId(null);
        return;
      }
      if (!u && highlight.move.has(`${x},${y}`)) {
        setUndo(sel.spent ? null : { battle: b, unitId: sel.id });
        apply((bb) => moveUnit(bb, sel.id, x, y));
        if (sel.spent) setSelId(null); // 공격 뒤의 이동으로 하루를 마친다
        return;
      }
    }
    setSelId(u ? u.id : null);
  };

  const finishDay = () => {
    if (busy) return;
    // 아직 행동하지 않은 아군은 그 자리에서 대기
    const r = { seed: state.seed };
    let nb: BattleState = { ...b, lastDuel: null };
    for (const u of alive(nb, mySide)) if (!u.done) nb = waitUnit(nb, u.id);
    const steps: EnemyStep[] = [];
    let before = nb;
    nb = endBattleTurn(nb, r, mySide, (x) => {
      // 제자리에서 기다린 부대는 보여 줄 것이 없다
      const actor = x.units.find((u) => { const p = before.units.find((v) => v.id === u.id); return u.side !== mySide && p && (p.x !== u.x || p.y !== u.y || p.done !== u.done || p.ultUsed !== u.ultUsed); });
      const moved = x.units.some((u) => { const p = before.units.find((v) => v.id === u.id); return p && (p.x !== u.x || p.y !== u.y); });
      if (moved || x.log.length !== before.log.length) steps.push({ battle: x, actor: actor?.id ?? null });
      before = x;
    });
    setState({ ...state, battle: nb, seed: r.seed });
    setReplay(steps.length ? { steps, i: 0 } : null);
    setUndo(null);
    setSelId(null);
    setMode(null);
    setAsk(null);
  };

  /** 아직 행동하지 않은 아군을 차례로 고른다 */
  const nextIdle = () => {
    const list = alive(b, mySide).filter((u) => !u.done);
    if (!list.length) return;
    setSelId(list[(list.findIndex((u) => u.id === selId) + 1) % list.length].id);
    setMode(null);
    setAsk(null);
  };

  const retreat = () => {
    const nb = structuredClone(b);
    nb.result = mySide === 'attack' ? 'defenderWin' : 'attackerWin';
    nb.log.unshift('퇴각했다');
    setAsk(null);
    setUndo(null);
    setState({ ...state, battle: nb });
  };

  // 병사 그림이 초상화와 같은 차림을 하도록 장수 얼굴 정보를 넘긴다
  const faces = useMemo(() => {
    const m: Record<string, PortraitInput & { ruler: boolean }> = {};
    for (const u of b.units) {
      const o = u.officerId ? state.officers.find((x) => x.id === u.officerId) : null;
      if (!o) continue;
      const bonus = o.itemBonus ?? {};
      const base = (k: keyof typeof o.stats) => o.stats[k] - (bonus[k] ?? 0);
      m[o.id] = { id: o.id, age: state.year - o.birthYear, leadership: base('leadership'), war: base('war'), intelligence: base('intelligence'), politics: base('politics'), color: '#888888', ruler: isRuler(state, o.id), female: o.female };
    }
    return m;
  }, [b.units, state]);

  const colors = useMemo(() => ({ attack: hex(atk?.color), defend: hex(def?.color), forces: Object.fromEntries(state.forces.map((f) => [f.id, hex(f.color)])) }), [atk?.color, def?.color, state.forces]);

  const look = useMemo(() => {
    const { region } = terrainProfile(city.x, city.y), season = seasonOf(state.month) as Season;
    const snowy = season === '겨울' && region !== 'south' && region !== 'basin';
    // 결전은 이야기에 맞춘 땅과 하늘이 따로 있다
    return b.setpiece ? { region, season } : { region, season, theme: themeOf(city.id, region), sky: skyOf(city.id, state.year, state.month, snowy) };
  }, [city.id, city.x, city.y, state.year, state.month, b.setpiece]);

  const attackName = b.setpiece?.attackerName ?? atk?.name ?? '공격군';
  const defendName = b.setpiece?.defenderName ?? def?.name ?? '수비군';

  const result = b.result;
  useEffect(() => { if (result) play(((result === 'attackerWin') === (mySide === 'attack')) ? 'victory' : 'defeat'); }, [result, mySide]);

  const idle = alive(b, mySide).filter((u) => !u.done).length;
  const won = b.result && ((b.result === 'attackerWin') === (mySide === 'attack'));

  const fallBack = () => {
    setAsk(null);
    setUndo(null);
    setSelId(null);
    setMode(null);
    setState({ ...state, battle: withdraw(b) });
  };

  useBack(!busy && !!(ask || mode || selId), () => { if (ask) setAsk(null); else if (mode) setMode(null); else setSelId(null); });

  const pick = (id: string) => { if (busy) return; setSelId(id); setMode(null); setAsk(null); };
  const retreatText = b.setpiece ? '퇴각하면 이 싸움에서 져요.'
    : mySide === 'attack' ? `퇴각하면 이번 공격은 실패해요. 남은 병사 ${sideTotal(b, mySide).troops.toLocaleString()}명은 돌아가요.` : `퇴각하면 ${j(city.name, '을를')} 빼앗겨요.`;
  /** 지금 무엇을 누르면 되는지 한 줄로 */
  const barHint = !sel ? null
    : sel.side !== mySide ? '주황색 칸은 이 적이 이번 차례에 움직여 칠 수 있는 곳이에요'
    : sel.done ? `${j(sel.name, '은는')} 오늘 행동을 마쳤어요`
    : mode?.kind === 'fire' ? '보라색 칸의 배를 누르면 불을 놓아요'
    : mode?.kind === 'duel' ? '보라색 칸의 적 장수에게 일기토를 신청해요'
    : mode?.kind === 'ult' ? `보라색 칸의 적에게 필살기 ${sel.ult?.name}`
    : mode?.id === 'fire' ? `보라색 칸의 적에게 화계를 써요. 실패해도 피해의 ${pctOf(BATTLE.fireMiss)}는 들어가요`
    : mode?.id === 'heal' ? `초록 테두리(${HEAL.range}칸) 안의 다친 아군을 치료해요. 숫자는 되찾을 병사예요`
    : mode ? `보라색 칸의 부대에게 ${j(TACTICS[mode.id].name, '을를')} 써요`
    : sel.spent ? `공격을 마쳤어요. 파란 칸으로 ${TIER.againMove}칸까지 더 움직일 수 있어요. 그대로 있으려면 「대기」를 눌러요`
    : highlight.attack.size > 0 ? '빨간 칸을 누르면 공격해요. 숫자는 예상 피해예요'
    : sel.moved ? '지금 자리에서 칠 수 있는 적이 없어요' : '파란 칸을 눌러 이동해요. 붉은 테두리는 공격 범위, 옅은 붉은 칸은 이동하면 칠 수 있는 곳이에요';

  const acting = sel && sel.side === mySide && !sel.done;
  // 전장 위에 띄우면 구석의 부대를 가리므로 단추 줄에 둔다. 부대를 고르면 작은 휴대폰에서는 맨 아랫줄이 밀려나므로 윗줄에 둔다
  const zoomButtons = (
    <span className="battle-zoom">
      <button aria-label="전장 작게 보기" title="전장 작게 보기" disabled={!zoomed} onClick={() => camera.current?.by(1 / 1.5)}>－</button>
      <button aria-label="전장 크게 보기" title="전장 크게 보기 (휠이나 두 손가락으로도 돼요)" onClick={() => camera.current?.by(1.5)}>＋</button>
    </span>
  );

  return (
    <main className="body in-battle">
      <div className="map-wrap battle">
        <TroopTotals b={b} attack={{ name: attackName, color: atk?.color }} defend={{ name: defendName, color: def?.color }} />
        {b.river && !b.result && <FireNotice b={b} mine={mySide} sel={selId} onPick={busy ? undefined : pick} />}
        <BattleView key={b.cityId + b.fromCityId + (b.pitched ? ' field' : '')} battle={b} highlight={highlight} look={look} onTile={onTile}
          colors={colors} faces={faces} camera={camera} onZoom={setZoomed} />
        {cut && <CutIn state={state} officer={state.officers.find((o) => o.id === cut.officerId) ?? null} title={cut.title} sub={cut.sub} side={cut.side} onDone={closeCut} />}
        {b.lastDuel && <DuelDialog state={state} duel={b.lastDuel} onClose={closeDuel} />}
        {b.askField && !busy && <FieldDialog state={state} onPick={setState} />}
        {!busy && helpers.length > 0 && asked !== battleKey && <ReliefDialog key={battleKey} state={state} onSend={(s) => { setAsked(battleKey); setState(s); }} onClose={() => setAsked(battleKey)} />}
        {b.result && !b.lastDuel && (
          <div className="result">
            <h2>{won ? '승리' : '패배'}</h2>
            <p>{b.log[0]}</p>
            {mySide === 'defend' && lootOf(b) > 0 && <p>적이 버리고 간 병량 {lootOf(b).toLocaleString()}을 거두었어요</p>}
            <ResultSummary state={state} b={b} mine={mySide} names={{ attack: attackName, defend: defendName }} />
            <button className="end-turn" onClick={() => { const s = resolveBattle(state); if (s.turnHold) onResume(s); else setState(afterBattle(s)); }}>{state.solo ? '결과 보기' : state.turnHold ? '이어서 턴 넘기기' : '전략 지도로 돌아가기'}</button>
          </div>
        )}
      </div>
      <aside className={`panel battle-panel ${acting && !ask ? 'acting' : ''}`}>
        <div className="battle-scroll">
          <h2>{b.setpiece?.title ?? (b.pitched ? `${city.name} 야전` : `${city.name} 공방전`)}</h2>
          <p className="owner">{Math.min(b.day, b.maxDays)}일째 / {b.pitched?.until ?? b.maxDays}일 · 행동 남은 부대 {idle}</p>
          {sel && !busy && <UnitCard b={b} u={sel} mine={sel.side === mySide} />}
          {b.depot && <DepotLine b={b} mine={mySide} />}
          {b.river ? <RiverLine b={b} mine={mySide} /> : !b.setpiece && <p className="small">지형: {b.pitched ? `${PITCHED_NAME[b.pitched.layout]} · ` : ''}{b.layout ? `${LAYOUT_NAME[b.layout]} · ` : ''}{describeProfile(terrainProfile(city.x, city.y))}{look.theme && look.sky ? <><br />땅: {THEMES[look.theme].name} · 하늘: {SKY_NAME[look.sky]}</> : null}</p>}
          {isNaval(b) && <p className="small">{NAVAL_HINT}</p>}
          {b.pitched && <FieldLine b={b} mine={mySide} colors={{ attack: atk?.color, defend: def?.color }} />}
          {b.fort && <FortLine b={b} />}
          {b.defense && mySide === 'attack' && !b.result && <p className="small">적의 방침: {b.defense.plan === 'ambush' && !b.defense.sprung ? '움직임이 보이지 않아요' : <><b>{PLAN_INFO[b.defense.plan].name}</b> · {PLAN_INFO[b.defense.plan].desc}</>}</p>}
          {!b.result && (['attack', 'defend'] as const).map((side) => <ReliefLine key={side} list={(side === 'attack' ? b.aid : b.relief) ?? []} side={side} mine={mySide} />)}
          {!busy && helpers.length > 0 && <button className="expedition-btn relief-btn" onClick={() => setAsked(null)}>지원군 부르기 (오늘까지)</button>}
          {!busy && callable && !helpers.length && <p className="small">지원군: 도와줄 수 있는 이웃 우리 도시가 없어요</p>}
          <div className="sides">
            <SideList title={attackName} color={atk?.color} units={b.units.filter((u) => u.side === 'attack')} onPick={pick} sel={selId} />
            <SideList title={defendName} color={def?.color} units={b.units.filter((u) => u.side === 'defend')} onPick={pick} sel={selId} />
          </div>
          <h3>전투 기록</h3>
          <ul className="log">{b.log.slice(0, 12).map((l, i) => <li key={i} className={l.startsWith('──') ? 'month' : ''}>{l}</li>)}</ul>
          {b.setpiece ? <p className="hint">{b.setpiece.help}</p>
            : b.pitched ? <p className="hint">아군 부대를 누르면 파란 칸으로 이동하고, 빨간 칸의 적을 칠 수 있어요. 깃발이 있는 거점에 들어서면 우리 것이 돼요. 창병은 기병에, 기병은 궁병에, 궁병은 창병에 강해요.</p>
            : <p className="hint">아군 부대를 누르면 파란 칸으로 이동하고, 빨간 칸의 적이나 성문·성벽·궁병탑을 칠 수 있어요. 공격군은 본성을 차지하거나 수비군을 모두 무너뜨리면 이겨요. 성문·성벽은 부수기 전에는 들어갈 수 없어요 (충차는 성문, 발석차는 멀리서 성벽에 강해요). 창병은 기병에, 기병은 궁병에, 궁병은 창병에 강해요.</p>}
        </div>
        {!b.result && !b.askField && (
          <div className="battle-bar">
            {busy ? (
              <div className="battle-actions">
                <p className="bar-text"><b>적의 차례</b> {replay.i + 1} / {replay.steps.length}</p>
                <button onClick={() => { setReplay(null); setCut(null); }}>건너뛰기</button>
                {zoomButtons}
              </div>
            ) : ask ? (
              <>
                <p className="bar-text">{ask === 'retreat' ? retreatText : ask === 'withdraw' ? '남은 부대가 모두 성으로 들어가고 공성전이 이어져요. 다시 들판으로 나올 수는 없어요.' : '남은 전투를 AI가 끝까지 싸워요. 중간에 멈출 수 없어요.'}</p>
                <div className="battle-actions">
                  <button className="end-turn" onClick={ask === 'retreat' ? retreat : ask === 'withdraw' ? fallBack : () => { setAsk(null); setUndo(null); setSelId(null); setMode(null); setState(autoBattleKeepPlayer(state)); }}>{ask === 'retreat' ? '퇴각하기' : ask === 'withdraw' ? '성으로 물러나기' : 'AI에게 맡기기'}</button>
                  <button onClick={() => setAsk(null)}>계속 싸우기</button>
                </div>
              </>
            ) : (
              <>
                {acting && (
                  <div className="battle-actions unit-actions">
                    <button onClick={() => { apply((bb) => waitUnit(bb, sel.id)); setUndo(null); setSelId(null); setMode(null); }}>대기</button>
                    {canUndo && undo!.unitId === sel.id && (
                      <button title="방금 한 이동을 되돌려요" onClick={() => { setState({ ...state, battle: undo!.battle }); setUndo(null); setMode(null); }}>↶ 이동 취소</button>
                    )}
                    {availableTactics(b, sel).map((id) => (
                      <button key={id} className={mode?.kind === 'tactic' && mode.id === id ? 'on' : ''} title={TACTICS[id].desc}
                        disabled={tacticTargets(b, sel, id).length === 0}
                        onClick={() => setMode(mode?.kind === 'tactic' && mode.id === id ? null : { kind: 'tactic', id })}>{TACTICS[id].name}{id === 'heal' ? ` (${healsLeft(sel)}번)` : ''}</button>
                    ))}
                    {b.river && mySide === 'defend' && sel.officerId && (
                      <button className={mode?.kind === 'fire' ? 'on' : 'fire-ready'} disabled={fireTargets(b, sel).length === 0}
                        title={b.river.wind === 'nw' ? '북서풍이 불어 불길이 우리에게 돌아온다. 바람이 바뀌어야 쓸 수 있다' : `${fireRange(b, sel)}칸 안의 배에 불을 놓는다 (성공 ${Math.round(fireChance(b, sel) * 100)}%)`}
                        onClick={() => setMode(mode?.kind === 'fire' ? null : { kind: 'fire' })}>화공{b.river.wind === 'se' ? ` ${Math.round(fireChance(b, sel) * 100)}%` : ''}</button>
                    )}
                    {sel.ult && !sel.ultUsed && (
                      <button className={`ult ${mode?.kind === 'ult' ? 'on' : ''}`} title={`필살기 (전투마다 한 번): ${ULT_KIND[sel.ult.kind].desc}`}
                        disabled={!canUltimate(b, sel) || (ULT_KIND[sel.ult.kind].target === 'enemy' ? ultTargets(b, sel).length === 0 : !ultSelfUseful(b, sel))}
                        onClick={() => {
                          if (ULT_KIND[sel.ult!.kind].target === 'self') { apply((bb, r) => castUltimate(bb, r, sel.id)); setUndo(null); setMode(null); return; }
                          setMode(mode?.kind === 'ult' ? null : { kind: 'ult' });
                        }}>★ {sel.ult.name}</button>
                    )}
                    {duelTargets(b, sel).length > 0 && (
                      <button className={mode?.kind === 'duel' ? 'on' : ''} onClick={() => setMode(mode?.kind === 'duel' ? null : { kind: 'duel' })}>일기토</button>
                    )}
                    {zoomButtons}
                  </div>
                )}
                {barHint && <p className="bar-text">{barHint}</p>}
                <div className="battle-actions">
                  <button className="end-turn" onClick={finishDay}>하루 끝내기</button>
                  {idle > 0 && <button onClick={nextIdle} title="아직 행동하지 않은 아군 부대를 차례로 골라요">다음 부대 ({idle})</button>}
                  <button className={showThreat ? 'on' : ''} onClick={() => setShowThreat(!showThreat)} title="적 부대가 이번 차례에 이동해 칠 수 있는 칸을 주황색으로 보여 줘요 (적 부대를 누르면 그 부대만)">적 범위</button>
                  <button className={`later ${fast ? 'on' : ''}`} onClick={() => { setSettings({ speed: fast ? 1 : 2 }); setFast(!fast); }} title="부대 이동·공격 연출 속도">{fast ? '▶▶ 빠르게' : '▶ 보통'}</button>
                  <button className="later" onClick={() => setAsk('auto')} title="남은 전투를 AI에게 맡겨 끝까지 진행해요">자동 전투</button>
                  {b.pitched && mySide === 'defend' && <button className="later" onClick={() => setAsk('withdraw')} title="들판을 버리고 성에서 지켜요">성으로</button>}
                  <button className="later ghost-dark" onClick={() => setAsk('retreat')}>퇴각</button>
                  {!acting && zoomButtons}
                </div>
              </>
            )}
          </div>
        )}
      </aside>
    </main>
  );
}

/** 적벽: 전장 위에 늘 보이는 화공 때 알림. 북군에게는 바람이 바뀐 뒤에만 알린다 */
function FireNotice({ b, mine, sel, onPick }: { b: BattleState; mine: Side; sel: string | null; onPick?: (id: string) => void }) {
  const t = useMemo(() => fireTiming(b), [b]);
  const v = b.river!, se = v.wind === 'se', boss = commanderOf(b);
  if (mine === 'defend' && boss && (routedFleet(b) || v.phase === 'assault')) {
    const left = (v.assaultDay ?? 0) - b.day, fell = routedFleet(b);
    return (
      <div className="fire-notice now" role="status">
        <p>{v.phase === 'chase' && v.posts
          ? <><b>추격!</b> 강을 건너 {j(boss.name, '을를')} 무너뜨리면 이겨요. {left}일 뒤에는 북군이 모두 건너와요</>
          : <><b>북군 총공격!</b> {fell ? `본영을 지키거나 ${j(boss.name, '을를')} 무너뜨리세요` : '본영을 지키며 배를 태우세요'}</>}</p>
      </div>
    );
  }
  if (mine === 'attack' && routedFleet(b)) return boss ? <div className="fire-notice now"><p><b>선단 붕괴</b> 총대장 {j(boss.name, '이가')} 무너지면 져요. 남군의 본영을 빼앗으면 아직 이길 수 있어요</p></div> : null;
  if (mine === 'attack') return se ? <div className="fire-notice now"><p><b>동남풍</b> 배 위의 부대가 화공에 타기 쉬워요</p></div> : null;
  const names = (l: BattleUnit[]) => l.slice(0, 3).map((u) => u.name).join('·') + (l.length > 3 ? ` 외 ${l.length - 3}부대` : '');
  const list = se ? t.ready : t.go;
  return (
    <div className={`fire-notice ${se ? 'now' : t.left <= 2 ? 'soon' : ''}`} role="status">
      <p>{se
        ? <><b>지금 화공!</b> {t.ready.length ? `오늘 불을 놓을 수 있는 부대: ${names(t.ready)}` : `오늘 더 불을 놓을 부대가 없어요. 장수 부대를 배 ${RIVER.fireRange}칸 안으로 보내세요`}</>
        : <><b>화공까지 {t.left}일</b> {t.go.length ? `지금 배 쪽으로 떠날 부대: ${names(t.go)}` : '북군은 배에서 버티며 선봉만 보내요. 나루와 본영을 지키세요'}</>}</p>
      {onPick && list.length > 0 && <button onClick={() => onPick(list[(list.findIndex((u) => u.id === sel) + 1) % list.length].id)}>부대 고르기</button>}
    </div>
  );
}

/** 지도 위에 늘 보이는 양쪽 총 병력 (공격군이 왼쪽, 전장과 같은 방향) */
function TroopTotals({ b, attack, defend }: { b: BattleState; attack: { name: string; color?: string }; defend: { name: string; color?: string } }) {
  const a = sideTotal(b, 'attack'), d = sideTotal(b, 'defend');
  const sides = [{ key: 'attack', ...attack, ...a }, { key: 'defend', ...defend, ...d }];
  return (
    <div className="troop-totals">
      {sides.map((s) => (
        <p key={s.key} className={s.key}>
          <span><i style={{ background: s.color ?? '#8a8178' }} />{s.name}</span>
          <b>{s.troops.toLocaleString()}<small>명</small></b>
          <small className="cnt">{s.units}부대</small>
        </p>
      ))}
      <div className="troop-bar" aria-hidden="true">
        {sides.map((s) => <i key={s.key} style={{ flexGrow: s.troops, background: s.color ?? '#8a8178' }} />)}
      </div>
    </div>
  );
}

/** 끝난 전투의 셈: 처음 병력, 잃은 병력, 무너진 부대, 붙잡은 장수 */
function ResultSummary({ state, b, mine, names }: { state: GameState; b: BattleState; mine: Side; names: Record<Side, string> }) {
  const won = (b.result === 'attackerWin') === (mine === 'attack');
  const winSide: Side = b.result === 'attackerWin' ? 'attack' : 'defend';
  // 이긴 쪽이 잡은 장수만 남는다. 군주는 늘 빠져나간다
  const captured = b.captured.filter((c) => c.bySide === winSide && !isRuler(state, c.officerId)).map((c) => state.officers.find((o) => o.id === c.officerId)?.name).filter(Boolean);
  const foe: Side = mine === 'attack' ? 'defend' : 'attack';
  return (
    <div className="result-sum">
      <table>
        <thead><tr><th /><th>처음 병력</th><th>잃은 병력</th><th>무너진 부대</th></tr></thead>
        <tbody>
          {[mine, foe].map((side) => {
            const us = b.units.filter((u) => u.side === side);
            const start = us.reduce((n, u) => n + u.maxTroops, 0);
            return (
              <tr key={side}>
                <th>{names[side]}</th><td>{start.toLocaleString()}</td><td>{(start - sideTotal(b, side).troops).toLocaleString()}</td><td>{us.filter((u) => u.routed).length} / {us.length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {captured.length > 0 && <p>{won ? '사로잡은 장수' : '사로잡힌 우리 장수'}: {captured.join(', ')}</p>}
    </div>
  );
}

/** 결전: 적의 군량 창고 */
function DepotLine({ b, mine }: { b: BattleState; mine: Side }) {
  const d = b.depot!;
  return (
    <div className="river-line">
      <p><b className={d.burnt ? 'warn-text' : ''}>{d.burnt ? '오소가 불탔다' : d.known ? '오소의 위치가 드러났다' : '팽팽한 대치'}</b></p>
      <p className="small">{d.burnt ? '군량을 잃은 원소군의 사기가 날마다 떨어진다' : d.known ? (mine === 'defend' ? '왼쪽 아래 군량 창고에 부대를 들여보내면 불태운다' : '왼쪽 아래 군량 창고를 지켜라') : mine === 'defend' ? '적의 군량이 어디 있는지 아직 모른다. 버티면 길이 열린다' : '군량이 뒤에 쌓여 있다. 수비를 비우지 말 것'}</p>
    </div>
  );
}

/** 결전: 바람, 불탄 배, 이기는 법 */
function RiverLine({ b, mine }: { b: BattleState; mine: Side }) {
  const r = b.river!;
  const burnt = burntShips(b);
  const left = r.windDay - b.day;
  return (
    <div className="river-line">
      <p><b className={r.wind === 'se' ? 'warn-text' : ''}>{r.wind === 'se' ? '↖ 동남풍' : '↘ 북서풍'}</b> · {r.wind === 'se' ? (routedFleet(b) ? '배가 불타 무너졌다' : mine === 'defend' ? '배를 태울 때다!' : '화공을 조심하라!') : mine === 'defend' ? `바람이 바뀌기까지 ${left}일` : '바람은 언제든 바뀔 수 있다'}</p>
      <p>불탄 배 {burnt} / {r.goal} <span className="burn-bar"><i style={{ width: `${Math.min(100, (burnt / r.goal) * 100)}%` }} /></span></p>
      {r.phase && <p>{routedFleet(b) ? '선단 붕괴' : r.phase === 'assault' ? '북군 총공격' : '대치'}{commanderOf(b) ? ` · 북군 총대장 ${commanderOf(b)!.name} ${commanderOf(b)!.troops.toLocaleString()}명` : ''}</p>}
      {mine === 'defend' && !routedFleet(b) && <p className="small">{r.wind === 'se' ? `장수 부대를 배에서 ${RIVER.fireRange}칸 안으로 옮기고 「화공」을 누른 뒤 보라색 배를 누르세요` : '「화공」 버튼은 동남풍이 불어야 켜져요. 그때까지 나루와 본영을 지키세요'}</p>}
      <p className="small">{r.linked ? '배가 쇠사슬로 묶여 불이 잘 번진다' : '배가 흩어져 불이 잘 번지지 않는다'}{r.defector ? ' · 거짓 항복 성공' : ''}</p>
    </div>
  );
}

const NAVAL_HINT = '배를 타고 물 위를 오갈 수 있어요. 어느 병종이든 배의 빠르기로 움직이고, 화계가 배에 잘 붙어요.';

/** 오고 있는 지원군 */
function ReliefLine({ list, side, mine }: { list: ReliefUnit[]; side: Side; mine: Side }) {
  if (!list.length) return null;
  const ours = side === mine;
  return (
    <div className="river-line">
      <p><b className={ours ? '' : 'warn-text'}>{ours ? '지원군이 오고 있어요' : '적의 지원군이 오고 있어요'}</b></p>
      {list.map((r) => <p key={r.unit.id}>{r.from} {r.unit.name} · {tierName(r.unit.type, r.unit.tier)} {r.unit.troops.toLocaleString()}명 · {r.day}일째 도착</p>)}
      <p className="small">{side === 'attack' ? '왼쪽 끝에 나타나요. 싸움이 끝나면 원래 도시로 돌아가요' : ours ? '오른쪽 끝에 나타나요. 그때까지 성을 지키세요' : '오른쪽 끝에 나타나요. 그 전에 성을 차지하면 돌아가요'}</p>
    </div>
  );
}

/** 야전: 언제까지 싸우는지와 거점의 주인 */
function FieldLine({ b, mine, colors }: { b: BattleState; mine: Side; colors: Record<Side, string | undefined> }) {
  const p = b.pitched!;
  return (
    <div className="river-line">
      <p><b>성 밖의 야전</b> · {mine === 'attack' ? '수비군을 크게 무너뜨리면 성이 문을 열어요' : '적을 모두 무너뜨리면 이겨요'}</p>
      <ul className="site-list">
        {p.sites.map((s) => <li key={s.kind}><i style={{ background: s.side ? colors[s.side] ?? '#8a8178' : '#fff' }} /><b>{SITE_INFO[s.kind].name}</b> {s.side ? (s.side === mine ? '우리 것' : '적의 것') : '비어 있음'} · {SITE_INFO[s.kind].effect}</li>)}
      </ul>
      <p className="small">{p.until}일째까지 승부가 안 나거나 수비군이 물러나면, 남은 부대로 공성전이 이어져요{p.rear.length > 0 && mine === 'attack' ? `. 병기 ${p.rear.length}부대는 뒤에서 공성전을 기다려요` : ''}</p>
    </div>
  );
}

function FortLine({ b }: { b: BattleState }) {
  const ids = Object.keys(b.fort!.max).map(Number);
  // 부서진 문은 칸이 바뀌므로, 결전에서는 전장이 정한 자리를 쓴다
  const gateId = gateCell(b.fort!);
  const gate = b.fort!.hp[gateId];
  const walls = ids.filter((i) => i !== gateId);
  const broken = walls.filter((i) => b.fort!.hp[i] === undefined).length;
  return (
    <p className="small fort-line">
      {WALL_LEVELS[b.fort!.level - 1].name} · 성문 {gate === undefined ? <b className="warn-text">무너짐</b> : `${gate} / ${b.fort!.max[gateId]}`}
      {' '}· 성벽 {walls.length - broken}/{walls.length}칸{broken ? <b className="warn-text"> ({broken}칸 무너짐)</b> : ''}
      {!b.setpiece && gate !== undefined && <><br />성문 앞 {gateFront(b).length}칸에서 함께 칠 수 있어요 (지금 {gateFront(b).filter((c) => unitAt(b, c.x, c.y)?.side === 'attack').length}부대)</>}
      {b.fort!.open && !b.setpiece && <><br />성이 뚫려 성 안의 이점이 절반으로 줄었어요</>}
      {b.fort!.militia && <><br />고을 의병이 거들어 수비군이 피해를 {Math.round((1 - CASTLE.militia) * 100)}% 덜 받아요</>}
      {!!b.fort!.towers?.length && <><br />궁병탑 {towersUp(b).length}/{b.fort!.towers.length}{towersUp(b).length ? ` (내구도 ${towersUp(b).map((t) => t.hp).join('·')}) · ${TOWER.range}칸 안의 공격군을 날마다 쏴요. 탑을 치면 무너뜨릴 수 있어요` : <b className="warn-text"> 모두 무너짐</b>}</>}
    </p>
  );
}

function SideList({ title, color, units, onPick, sel }: { title: string; color?: string; units: BattleUnit[]; onPick: (id: string) => void; sel: string | null }) {
  return (
    <div className="side">
      <h3 style={{ color }}>{title}</h3>
      <ul className="officers">
        {units.map((u) => (
          <li key={u.id} className={`pick ${u.id === sel ? 'on' : ''} ${u.routed ? 'done' : ''}`} onClick={() => !u.routed && onPick(u.id)}>
            <b>{u.name}{isAdvisor(u) && <> <FanBadge /></>}{u.id.startsWith('relief') && <small className="relief-tag">지원군</small>}</b>
            <span className="st"><UnitBadge type={u.type} /> {tierName(u.type, u.tier)} {u.routed ? '궤멸' : `${u.troops.toLocaleString()} · 사기 ${u.morale}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UnitCard({ b, u, mine }: { b: BattleState; u: BattleUnit; mine: boolean }) {
  const enemies = targetsFrom(b, u);
  const mates = bondMates(b, u);
  const led = commandFor(b, u), leads = commandRate(b, u);
  return (
    <div className="unit-card">
      <h3>{u.name} <small><UnitBadge type={u.type} /> {tierName(u.type, u.tier)}{(u.tier ?? 1) > 1 ? ` (${u.tier}단계)` : ''} · {siteAt(b, u.x, u.y) ? SITE_INFO[siteAt(b, u.x, u.y)!.kind].name : TERRAIN_NAME[tileAt(b, u.x, u.y)]}</small></h3>
      <p>병력 {u.troops.toLocaleString()} / {u.maxTroops.toLocaleString()} · 사기 {u.morale} · 훈련 {u.training}</p>
      {!b.setpiece && u.troops > BATTLE.massCap && <p>한 부대에 너무 많이 뭉쳤어요. {BATTLE.massCap.toLocaleString()}명을 넘는 병사는 공격 힘을 {Math.round(BATTLE.massOver * 100)}%만 내요</p>}
      <p>통솔 {u.leadership} · 무력 {u.war} · 이동 {UNIT_INFO[u.type].move + (u.moveBonus ?? 0)}{isNaval(b) ? ` (물 ${u.naval ? RIVER.boat.naval : RIVER.boat.other})` : ''} · 사거리 {UNIT_INFO[u.type].minRange > 1 ? `${UNIT_INFO[u.type].minRange}~` : ''}{rangeOf(u)}</p>
      {tierPerks(u.type, u.tier).map((p) => <p key={p} className="skills-line">★ {p}</p>)}
      <p>{isAdvisor(u) && <FanBadge />} 지력 {u.intelligence}{u.confused > 0 ? ' · 혼란 중' : ''}</p>
      {leads > 0 && <p className="command-line">책사의 지휘: {COMMAND.range}칸 안의 다른 아군 공격 +{pctOf(leads)}, 적의 계략에 걸릴 확률 −{pctOf(leads)}</p>}
      {led && <p className="command-line">{led.by.name}의 지휘를 받아 공격 +{pctOf(led.rate)}, 적의 계략에 걸릴 확률 −{pctOf(led.rate)}</p>}
      {availableTactics(b, u).includes('heal') && <p className="command-line">치료 {healsLeft(u)}/{HEAL.uses}번 남음{mine && healsLeft(u) > 0 && !tacticTargets(b, u, 'heal').length ? ` · ${HEAL.range}칸 안에 다친 아군이 있어야 써요` : ''}</p>}
      {isNaval(b) && <p>{u.naval ? '물에 익숙한 부대예요' : `물에 서툴러요 (물 위에서 공격 −${Math.round((1 - RIVER.waterAtk) * 100)}%)`}{u.type === 'cavalry' ? `, 기병은 물 위에서 공격 −${Math.round((1 - RIVER.cavalryAfloat) * 100)}%` : ''}</p>}
      {(u.apt || u.ult) && <p className="skills-line">{u.apt && <>적성 <b className={`apt apt-${u.apt}`}>{u.apt}</b></>}{u.ult && <> · 필살기 <b>{u.ult.name}</b> <small>{u.ultUsed ? '(사용함)' : `— ${ULT_KIND[u.ult.kind].desc}`}</small></>}</p>}
      {mates.length > 0 && <p className="bond-line">인연: {mates.map((m) => m.name).join(', ')} — 함께 싸워 공격 +{Math.round((BOND_RULES.attack - 1) * 100)}%</p>}
      {(u.skills ?? []).length > 0 && <p className="skills-line">특기 {(u.skills ?? []).map((id) => SKILLS[id as SkillId]?.name).filter(Boolean).join(' · ')}</p>}
      {mine && enemies.map((t) => {
        const f = forecast(b, u, t);
        return <p key={t.id} className="est">→ {t.name} 공격 시 예상 피해 약 {f.dealt.toLocaleString()}{f.sweep > 0 ? ` · 곁의 적 ${f.sweep.toLocaleString()}` : ''}{f.taken > 0 ? ` · 되받는 피해 ${f.taken.toLocaleString()}` : ''}</p>;
      })}
      {mine && structuresFrom(b, u).map((t) => (
        <p key={'s' + t.i} className="est">→ {STRUCT_NAME[t.kind]} ({structureHp(b, t)}) 칠 때 약 {estimateStructure(u, t.kind)}</p>
      ))}
      {mine && availableTactics(b, u).flatMap((id) => tacticTargets(b, u, id).filter((t) => t.id !== u.id || !TACTICS[id].enemy).slice(0, 3).map((t) => (
        <p key={id + t.id} className="est tac">{TACTICS[id].name} → {t.name}: {id === 'heal' ? `병사 ${healAmount(u, t).toLocaleString()} 회복` : `성공 ${pctOf(tacticChance(b, u, id, t))}`}{id === 'fire' ? ` · 약 ${fireLoss(b, u, t).toLocaleString()} (실패하면 약 ${fireLoss(b, u, t, BATTLE.fireMiss).toLocaleString()})` : ''}</p>
      )))}
      {mine && duelTargets(b, u).map((t) => (
        <p key={'d' + t.id} className="est tac">일기토 → {t.name} (무력 {t.war}){duelHelpers(b, u, t).length ? ` · ${duelHelpers(b, u, t).map((h) => h.name).join(', ')}도 함께` : ''}{acceptsDuel(u, t) ? '' : ' · 피할 것 같아요'}</p>
      ))}
    </div>
  );
}
