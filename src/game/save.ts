import type { GameState } from './state';

const KEY = 'tk-save-1';
const VERSION = 1;

export function saveGame(s: GameState) {
  localStorage.setItem(KEY, JSON.stringify({ version: VERSION, savedAt: new Date().toISOString(), state: s }));
}

export function loadGame(): GameState | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    return data.version === VERSION ? (data.state as GameState) : null;
  } catch {
    return null;
  }
}

export function savedAt(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw).savedAt : null;
  } catch {
    return null;
  }
}
