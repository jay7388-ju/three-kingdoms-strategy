// 전장에 쓰는 그림 파일 목록. 그림이 없는 항목은 fieldArt.ts가 코드로 그린다.
// 그림은 scripts/battle/cut.py로 잘라 public/battle/에 넣고 여기에 적는다.

export type PropName = 'mountain' | 'snowmountain' | 'rock' | 'pine' | 'forest' | 'bamboo' | 'reeds' | 'village' | 'camp' | 'farm';

export interface FieldPack {
  /** 넓은 땅 바탕 (ground.webp). 무늬만 쓰고 지역·계절 빛은 코드가 입힌다 */
  ground: boolean;
  /** 강물 표면 (water.webp). 강 모양과 강가는 코드가 그린다 */
  water: boolean;
  /** props.webp 안의 자리 [x, y, 너비, 높이] */
  props: Partial<Record<PropName, [number, number, number, number]>>;
  /** 지형이 정해진 결전은 전장 전체를 한 장으로 쓸 수 있다 (public/battle/<id>.webp) */
  scenes: string[];
}

export const FIELD_PACK: FieldPack = {
  ground: true,
  water: true,
  props: {
    mountain: [0, 0, 269, 198],
    snowmountain: [273, 0, 269, 198],
    rock: [546, 0, 264, 179],
    pine: [814, 0, 262, 212],
    forest: [0, 216, 260, 211],
    bamboo: [264, 216, 250, 215],
    reeds: [518, 216, 246, 180],
    village: [768, 216, 268, 181],
    camp: [0, 435, 270, 181],
    farm: [274, 435, 202, 202],
  },
  scenes: [],
};
