import { legacyLevel } from './cityLevel';
import type { GameState } from './state';

/** 저장 칸: 턴이 끝날 때마다 덮어쓰는 자동 저장과, 직접 저장 1~10칸 ('manual'은 예전 이름으로 1칸과 같다) */
export const MANUAL_SLOTS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] as const;
export type SaveSlot = 'auto' | 'manual' | (typeof MANUAL_SLOTS)[number];

const keyOf = (slot: SaveSlot) => (slot === 'auto' ? 'tk-save-auto' : `tk-save-${slot === 'manual' ? '1' : slot}`);
const VERSION = 4;

export interface SaveInfo {
  savedAt: string;
  year: number;
  month: number;
  force?: string; // 플레이어 세력 이름
}

interface SaveData { version: number; savedAt: string; state: GameState }

const pack = (s: GameState): SaveData => ({ version: VERSION, savedAt: new Date().toISOString(), state: s });

export function saveGame(s: GameState, slot: SaveSlot = '1'): boolean {
  try {
    localStorage.setItem(keyOf(slot), JSON.stringify(pack(s)));
    return true;
  } catch {
    // 저장 공간이 가득 찼거나 막혀 있으면 조용히 넘긴다 (자동 저장이 게임을 멈추면 안 된다)
    return false;
  }
}

function read(slot: SaveSlot): SaveData | null {
  try {
    const raw = localStorage.getItem(keyOf(slot));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** 도시 레벨이 없던 예전 저장에는 개발한 만큼의 레벨을 붙인다 */
const withLevels = (s: GameState): GameState => {
  const year = s.scenarioId.startsWith('189') ? 189 : 207;
  return { ...s, cities: s.cities.map((c) => (c.level ? c : { ...c, level: legacyLevel(c, year) })) };
};

/** 저장 형식을 지금 판에 맞게 읽는다. 맞지 않으면 null */
function unpack(data: SaveData | null): GameState | null {
  if (!data || typeof data !== 'object' || !data.state) return null;
  // 예전(3판) 저장은 난이도 보통, 유예 기간이 끝난 것으로 읽는다
  if (data.version === 3) return withLevels({ ...data.state, scenarioId: '189-anti-dongzhuo', difficulty: 'normal', monthsPlayed: 99 });
  // 5단계 이전 저장에는 시나리오 id가 없다
  if (data.version !== VERSION) return null;
  const s = data.state;
  if (!Array.isArray(s.cities) || !Array.isArray(s.officers) || !Array.isArray(s.forces)) return null;
  return withLevels({ ...s, scenarioId: s.scenarioId ?? '189-anti-dongzhuo' });
}

export function loadGame(slot: SaveSlot = '1'): GameState | null {
  return unpack(read(slot));
}

export function saveInfo(slot: SaveSlot = '1'): SaveInfo | null {
  const data = read(slot);
  if (!data || (data.version !== VERSION && data.version !== 3)) return null;
  const me = data.state.forces?.find((f) => f.isPlayer);
  return { savedAt: data.savedAt, year: data.state.year, month: data.state.month, force: me?.name };
}

export const savedAt = (slot: SaveSlot = '1') => saveInfo(slot)?.savedAt ?? null;
/** 가장 최근에 저장한 칸 (제목 화면의 이어하기) */
export function latestSave(): { slot: SaveSlot; info: SaveInfo } | null {
  return (['auto', ...MANUAL_SLOTS] as SaveSlot[])
    .flatMap((slot) => { const info = saveInfo(slot); return info ? [{ slot, info }] : []; })
    .sort((a, b) => Date.parse(b.info.savedAt) - Date.parse(a.info.savedAt))[0] ?? null;
}
/** 불러올 저장이 하나라도 있는가 */
export const anySave = () => (['auto', ...MANUAL_SLOTS] as SaveSlot[]).some((s) => saveInfo(s));

/** 파일로 내보낼 내용과 이름 */
export function exportSave(s: GameState): { name: string; text: string } {
  const me = s.forces.find((f) => f.isPlayer);
  return { name: `삼국지전략-${me?.name ?? ''}-${s.year}년${s.month}월.json`, text: JSON.stringify(pack(s)) };
}

/** 내보낸 파일 내용을 읽는다. 형식이 맞지 않으면 null */
export function importSave(text: string): GameState | null {
  try {
    return unpack(JSON.parse(text));
  } catch {
    return null;
  }
}
