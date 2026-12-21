import { describe, expect, it } from 'vitest';
import { portraitSvg, portraitTraits, type PortraitInput } from './portrait';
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
});
