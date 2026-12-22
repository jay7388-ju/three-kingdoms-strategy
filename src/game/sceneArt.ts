import type { EventNotice } from './events';
import type { GameState } from './state';

export interface SceneArt {
  id: string; // 파일 이름 (public/scenes/<id>.webp, 16:9, 아래쪽은 제목을 얹게 어둡게)
  alt: string;
  together?: string[]; // 그림 속에서 한편으로 나오는 장수들. 모두 살아서 같은 세력에 있을 때만 쓴다
  who?: string[]; // 이 장수들이 장면에 나올 때만 쓴다 (사람이 바뀔 수 있는 사건용)
}

/** 한 장으로 그린 장면 그림 목록. 그림을 넣고 여기에 한 줄 더한 뒤 사건의 scene.art에 id를 적는다. */
const ART = {
  'sango-visit': { alt: '눈 내리는 초가 앞에서 두 손을 모은 유비와, 뒤에서 기다리는 관우와 장비. 방 안에서는 제갈량이 낮잠을 잔다', together: ['liubei', 'guanyu', 'zhangfei'] },
  taoyuan: { alt: '복숭아꽃 아래 제단 앞에서 술잔을 높이 든 유비, 관우, 장비', together: ['liubei', 'guanyu', 'zhangfei'] },
  huarong: { alt: '비 내리는 좁은 산길, 말에서 내려 두 손을 모은 조조와 붉은 말 위에서 길을 막은 관우', who: ['caocao', 'guanyu'] },
  wuchao: { alt: '한밤에 불타는 군량 더미와, 말을 타고 기병을 이끄는 조조', who: ['caocao'] },
  'cliffs-fire': { alt: '한밤의 장강, 쇠사슬로 묶인 배들이 불타고 뱃머리에서 주유와 제갈량이 바라본다' }, // 두 사람이 남군에 있는지는 redCliffs.ts가 본다
  hulao: { alt: '호로관 앞에서 방천화극을 든 여포에게 유비, 관우, 장비가 말을 달려 덤빈다', together: ['liubei', 'guanyu', 'zhangfei'] },
} satisfies Record<string, Omit<SceneArt, 'id'>>;

export type SceneArtId = keyof typeof ART;
export const SCENE_ART_IDS = Object.keys(ART) as SceneArtId[];

/** 이 장면에 쓸 그림. 그림 속 인물이 지금 판과 맞지 않으면 null (코드로 그린 장면을 쓴다) */
export function sceneArt(s: GameState, scene: EventNotice['scene']): SceneArt | null {
  const id = scene?.art;
  if (!id || !(id in ART)) return null;
  const a: Omit<SceneArt, 'id'> = ART[id];
  if (a.who?.some((w) => !scene.who.includes(w))) return null;
  if (a.together) {
    const forces = a.together.map((o) => { const x = s.officers.find((y) => y.id === o); return x && !x.captiveOf ? x.forceId : null; });
    if (!forces[0] || forces.some((f) => f !== forces[0])) return null;
  }
  return { id, ...a };
}
