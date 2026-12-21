import type { GameState } from './state';

/** 저장 칸: 직접 저장과, 턴이 끝날 때마다 덮어쓰는 자동 저장 */
export type SaveSlot = 'manual' | 'auto';

const KEYS: Record<SaveSlot, string> = { manual: 'tk-save-1', auto: 'tk-save-auto' };
const VERSION = 4;

export interface SaveInfo {
  savedAt: string;
  year: number;
  month: number;
}

export function saveGame(s: GameState, slot: SaveSlot = 'manual') {
  try {
    localStorage.setItem(KEYS[slot], JSON.stringify({ version: VERSION, savedAt: new Date().toISOString(), state: s }));
  } catch {
    // 저장 공간이 가득 찼거나 막혀 있으면 조용히 넘긴다 (자동 저장이 게임을 멈추면 안 된다)
  }
}

function read(slot: SaveSlot): { version: number; savedAt: string; state: GameState } | null {
  try {
    const raw = localStorage.getItem(KEYS[slot]);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function loadGame(slot: SaveSlot = 'manual'): GameState | null {
  const data = read(slot);
  if (!data) return null;
  // 예전(3판) 저장은 난이도 보통, 유예 기간이 끝난 것으로 읽는다
  if (data.version === 3) return { ...data.state, scenarioId: '189-anti-dongzhuo', difficulty: 'normal', monthsPlayed: 99 };
  // 5단계 이전 저장에는 시나리오 id가 없다
  return data.version === VERSION ? { ...data.state, scenarioId: data.state.scenarioId ?? '189-anti-dongzhuo' } : null;
}

export function saveInfo(slot: SaveSlot = 'manual'): SaveInfo | null {
  const data = read(slot);
  if (!data || (data.version !== VERSION && data.version !== 3)) return null;
  return { savedAt: data.savedAt, year: data.state.year, month: data.state.month };
}

export const savedAt = (slot: SaveSlot = 'manual') => saveInfo(slot)?.savedAt ?? null;
