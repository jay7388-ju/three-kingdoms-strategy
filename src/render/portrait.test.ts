import { describe, expect, it } from 'vitest';
import { PHOTOS, portraitSvg, portraitTraits, portraitUrl, type PortraitInput } from './portrait';
import { FICTIONAL } from '../game/officers';
import { SCENARIOS } from '../data/scenarios';

const base: PortraitInput = { id: 'caocao', age: 34, leadership: 93, war: 70, intelligence: 90, politics: 93, color: '#2f4f8a', ruler: false };

describe('초상화 조합기', () => {
  it('같은 장수는 늘 같은 그림이 나온다', () => {
    expect(portraitSvg(base)).toBe(portraitSvg({ ...base }));
  });

  it('나이가 들어도 얼굴형은 그대로고 머리색과 수염만 바뀐다', () => {
    const young = portraitTraits({ ...base, age: 20 });
    const old = portraitTraits({ ...base, age: 70 });
    expect(old.faceW).toBe(young.faceW);
    expect(old.jawW).toBe(young.jawW);
    expect(young.beard).toBe('none');
    expect(old.hair).not.toBe(young.hair);
  });

  it('군주는 관을, 무장은 갑옷을, 문관은 관모를 쓴다', () => {
    expect(portraitTraits({ ...base, ruler: true }).headwear).toBe('crown');
    expect(portraitTraits({ ...base, id: 'x1', war: 95, intelligence: 40 }).armored).toBe(true);
    expect(portraitTraits({ ...base, id: 'x2', war: 30, leadership: 40, intelligence: 92 }).headwear).toBe('scholar');
  });

  it('모든 시나리오 장수의 초상화가 SVG로 만들어진다', () => {
    for (const sc of SCENARIOS) {
      for (const o of [...sc.officers, ...(sc.reserve ?? [])]) {
        const svg = portraitSvg({ id: o.id, age: sc.startYear - o.birthYear, ...o.stats, color: '#888888', ruler: false });
        expect(svg.startsWith('<svg')).toBe(true);
        expect(svg).not.toMatch(/NaN|undefined/);
      }
    }
  });

  it('그림 초상화는 파일이 있고, 게임에 나오는 장수 것이다', () => {
    const ids = new Set(SCENARIOS.flatMap((sc) => [...sc.officers, ...(sc.reserve ?? [])].map((o) => o.id)).concat(FICTIONAL.map((o) => o.id)));
    ids.add('zhurong'); // 축융은 그림만 먼저 준비했고 아직 게임에 나오지 않는다
    const files = Object.keys(import.meta.glob('/public/portraits/*.webp'));
    for (const id of PHOTOS) {
      expect(files).toContain(`/public/portraits/${id}.webp`);
      expect(ids.has(id), id).toBe(true);
      expect(portraitUrl({ ...base, id })).toContain(`portraits/${id}.webp`);
    }
  });
});
