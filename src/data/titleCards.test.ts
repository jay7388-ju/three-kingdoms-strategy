import { describe, expect, it } from 'vitest';
import { SOLO } from '../game/solo';
import { SCENARIOS } from './scenarios';
import { HOME_BACKDROP, STORY_CARDS } from './titleCards';

describe('제목 화면 이야기 카드', () => {
  it('모든 시나리오를 고를 수 있고, 고를 수 있는 세력이 빠짐없이 소개된다', () => {
    const full = STORY_CARDS.filter((c) => !c.solo);
    expect(full.map((c) => c.scenarioId)).toEqual(SCENARIOS.map((s) => s.id));
    for (const c of full) {
      const s = SCENARIOS.find((x) => x.id === c.scenarioId)!;
      expect(Object.keys(c.forces).sort()).toEqual([...s.playable!].sort());
    }
  });

  it('단판 결전이 모두 카드로 나오고, 고를 수 있는 세력이 같다', () => {
    const solo = STORY_CARDS.filter((c) => c.solo);
    expect(solo.map((c) => c.solo)).toEqual(Object.keys(SOLO));
    for (const c of solo) {
      expect(c.scenarioId).toBe(SOLO[c.solo!].scenarioId);
      expect(Object.keys(c.forces)).toEqual(SOLO[c.solo!].forces);
    }
  });

  it('배경 그림 파일이 모두 있다', () => {
    const files = Object.keys(import.meta.glob('/public/**/*.webp'));
    for (const b of [HOME_BACKDROP, ...STORY_CARDS.map((c) => c.backdrop)]) expect(files).toContain(`/public/${b.src}`);
  });
});
