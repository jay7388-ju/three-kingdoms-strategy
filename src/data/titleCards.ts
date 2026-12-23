import type { SceneArtId } from '../game/sceneArt';

/** 제목 화면 배경 위에 날리는 것: 불티, 눈, 흙먼지, 비 */
export type Air = 'ember' | 'snow' | 'dust' | 'rain';

export interface Backdrop {
  src: string; // public/ 아래 경로
  air: Air;
  focus: string; // 세로로 긴 화면(휴대폰)에서 그림의 어느 쪽을 보여 줄지 (object-position)
}

const scene = (id: SceneArtId, air: Air, focus: string): Backdrop => ({ src: `scenes/${id}.webp`, air, focus });

/** 첫 화면 배경: 언덕 위에서 산하를 내려다보는 장수 (jay가 제미나이로 만든 그림) */
export const HOME_BACKDROP: Backdrop = { src: 'title/home.webp', air: 'dust', focus: '14% 50%' };

export interface StoryCard {
  id: string;
  scenarioId: string;
  solo?: boolean; // 적벽대전만 하기
  year: string;
  title: string;
  line: string;
  backdrop: Backdrop;
  forces: Record<string, string>; // 세력 id → 한 줄 소개. 순서대로 보여 준다
}

/** 새 게임에서 고르는 이야기 카드 */
export const STORY_CARDS: StoryCard[] = [
  {
    id: '189', scenarioId: '189-anti-dongzhuo', year: '189년', title: '반동탁연합',
    line: '제후들이 동탁에 맞서 일어선다',
    backdrop: scene('hulao', 'dust', '68% 50%'),
    forces: {
      caocao: '진류 한 곳, 바로 옆은 동탁',
      liubei: '관우와 장비뿐인 작은 세력',
      sunjian: '장사 한 곳, 둘레에 빈 땅이 많다',
      yuanshao: '하북의 두 도시와 넉넉한 군사',
      dongzhuo: '낙양과 장안, 그리고 여포',
    },
  },
  {
    id: '207', scenarioId: '207-three-visits', year: '207년', title: '삼고초려',
    line: '유비가 눈길 끝 초가를 찾는다',
    backdrop: scene('sango-visit', 'snow', '44% 50%'),
    forces: {
      liubei: '신야 한 곳, 제갈량을 찾아 나선다',
      caocao: '북쪽을 거의 통일한 가장 큰 세력',
      sunquan: '장강이 지켜 주는 다섯 도시',
      liuzhang: '험한 산 너머 풍요로운 익주',
    },
  },
  {
    id: '208', scenarioId: '208-red-cliffs', year: '208년', title: '적벽대전',
    line: '조조의 대군이 장강에 닿았다',
    backdrop: scene('huarong', 'rain', '66% 50%'),
    forces: {
      caocao: '형주까지 삼킨 압도적인 대군',
      liubei: '강하 한 곳, 곁에는 제갈량',
      sunquan: '주유와 수군을 거느린 강동의 주인',
      liuzhang: '큰 싸움에서 한 발 떨어진 익주',
    },
  },
  {
    id: 'solo', scenarioId: '208-red-cliffs', solo: true, year: '짧게 한 판', title: '적벽 결전',
    line: '결전만 치르고 점수를 받는다',
    backdrop: scene('cliffs-fire', 'ember', '24% 50%'),
    forces: {
      sunquan: '불을 놓아 조조의 배를 태운다',
      liubei: '손권과 손잡고 불을 놓는다',
      caocao: '대군을 이끌고 강을 건넌다',
    },
  },
];
