import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { STORY_EVENTS, wuchao } from './story';
import { HULAO_EVENT } from './hulao';
import { fireArt } from './redCliffs';
import { SCENE_ART_IDS, sceneArt } from './sceneArt';
import { createGame } from './state';

describe('장면 그림', () => {
  const game = () => createGame(SCENARIOS.find((x) => x.id === '207-three-visits')!, 5, 'normal', 'liubei');

  it('세 번째 방문에 그림이 나오고 파일도 있다', () => {
    const s = game();
    const n = STORY_EVENTS.find((e) => e.id === 'sango-3')!.run(s)!;
    const art = sceneArt(s, n.scene);
    expect(art?.id).toBe('sango-visit');
    expect(Object.keys(import.meta.glob('../../public/scenes/*.webp')).some((f) => f.endsWith(`/${art!.id}.webp`))).toBe(true);
  });

  it('그림 속 장수가 떠났거나 그림이 없는 장면은 코드 그림을 쓴다', () => {
    const s = game();
    s.officers.find((o) => o.id === 'guanyu')!.forceId = 'caocao';
    expect(sceneArt(s, { bg: 'cottage-snow', who: [], art: 'sango-visit' })).toBeNull();
    expect(sceneArt(game(), { bg: 'cottage', who: ['liubei'] })).toBeNull();
  });
});

describe('다른 장면 그림', () => {
  const s = () => createGame(SCENARIOS[0], 5, 'normal', 'liubei');
  it('도원의 맹세와 불타는 오소에 그림이 나온다', () => {
    const g = s();
    expect(sceneArt(g, STORY_EVENTS.find((e) => e.id === 'taoyuan')!.run(g)!.scene)?.id).toBe('taoyuan');
    expect(sceneArt(g, wuchao(g, true).scene)?.id).toBe('wuchao');
    expect(sceneArt(g, wuchao(g, false).scene)).toBeNull();
  });
  it('화용도 그림은 조조와 관우가 마주칠 때만 쓴다', () => {
    expect(sceneArt(s(), { bg: 'pass', who: ['caocao', 'guanyu'], art: 'huarong' })?.id).toBe('huarong');
    expect(sceneArt(s(), { bg: 'pass', who: ['caocao', 'zhouyu'], art: 'huarong' })).toBeNull();
  });
  it('적벽 그림은 주유와 제갈량이 모두 남군에 있을 때만 쓴다', () => {
    const g = createGame(SCENARIOS.find((x) => x.id.startsWith('208'))!, 5, 'normal', 'sunquan');
    expect(fireArt(g, ['sunquan', 'liubei'])).toBe('cliffs-fire');
    expect(fireArt(g, ['sunquan'])).toBeUndefined();
  });
  it('호로관 그림은 유비 삼형제가 연합에 있을 때만 쓴다', () => {
    const g = s();
    g.year = 190; g.month = 2;
    expect(sceneArt(g, HULAO_EVENT.run(g)!.scene)?.id).toBe('hulao');
    g.pacts = [...(g.pacts ?? []), { a: 'liubei', b: 'dongzhuo', kind: 'truce', until: 99 }];
    expect(sceneArt(g, HULAO_EVENT.run(g)!.scene)).toBeNull();
  });
  it('적어 둔 그림은 모두 파일이 있다', () => {
    const files = Object.keys(import.meta.glob('../../public/scenes/*.webp')).map((f) => f.replace(/.*\/|\.webp$/g, ''));
    expect(files.sort()).toEqual([...SCENE_ART_IDS].sort());
  });
});
