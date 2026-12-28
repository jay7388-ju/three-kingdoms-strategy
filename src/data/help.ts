// 도움말 내용. 수치는 되도록 규칙 파일의 값을 그대로 가져와, 밸런스를 고쳐도 설명이 어긋나지 않게 한다
import { BATTLE, CASTLE, COMMAND, HEAL, RIVER, SETPIECE, TACTICS, TERRAIN_DEFENSE, TERRAIN_NAME, TIER, UNIT_INFO, TOWER, PITCHED } from '../battle/rules';
import { SITE_INFO } from '../battle/pitched';
import { PLAN_INFO } from '../battle/stance';
import type { DefensePlan, Terrain, UnitType } from '../battle/types';
import { BOND_RULES } from '../game/bonds';
import { COMMANDS } from '../game/commands';
import { COALITION } from '../game/coalition';
import { DIPLO } from '../game/diplomacy';
import { RENOWN } from '../game/renown';
import { GOVERNOR } from '../game/governor';
import { GROWTH, SKILLS } from '../game/growth';
import { ITEM_RULES } from '../game/items';
import { LIFE } from '../game/life';
import { APT_MUL } from '../game/officers';
import { CLIFFS } from '../game/redCliffs';
import { DRAW } from '../game/draw';
import { RELIEF } from '../game/relief';
import { DIFFICULTY, RULES } from '../game/rules';
import { REWARDS } from '../game/soloRecords';
import { GRADE_AT } from '../game/soloScore';
import { GUANDU } from '../game/guandu';
import { HULAO } from '../game/hulao';
import { CITY_LEVELS, LEVEL_RULES } from '../game/cityLevel';
import { TIER_FOOD, TIER_NAMES, TIER_PERK, WALL_LEVELS } from '../game/siege';
import { MIN_UNIT_TROOPS } from '../game/war';
import { BUILDINGS } from '../ui/buildings';

export type HelpTopicId = 'start' | 'stuck' | 'domestic' | 'officers' | 'war' | 'battle' | 'cliffs' | 'solo' | 'diplomacy' | 'story' | 'tools';

/** 설명 한 줄. t는 앞에 굵게 보일 이름 */
export interface HelpItem { t?: string; d: string }
export interface HelpSection { h: string; steps?: boolean; items?: HelpItem[]; table?: { head: string[]; rows: string[][] } }
export interface HelpTopic { id: HelpTopicId; name: string; sections: HelpSection[] }

const pct = (v: number) => `${Math.round(v * 100)}%`;
const reduce = (mul: number) => (mul < 1 ? `받는 피해 −${pct(1 - mul)}` : mul > 1 ? `받는 피해 +${pct(mul - 1)}` : '그대로');
const d = (...lines: string[]): HelpItem[] => lines.map((x) => ({ d: x }));
const skillRows = (kind: 'battle' | 'domestic') => Object.values(SKILLS).filter((s) => s.kind === kind).map((s) => ({ t: s.name, d: s.desc }));
const reach = (u: UnitType) => (UNIT_INFO[u].minRange === UNIT_INFO[u].range ? `${UNIT_INFO[u].range}` : `${UNIT_INFO[u].minRange}~${UNIT_INFO[u].range}`);
const UNIT_NOTE: Record<UnitType, string> = {
  spear: '튼튼하다. 긴 창으로 2칸 앞도 찌르지만 피해가 줄고, 성문은 붙어야 부순다', cavalry: '빠르고 세다. 산에는 못 들어간다', archer: '멀리서 쏜다. 상대 사거리 밖이면 반격받지 않는다',
  ram: '성문을 크게 부순다', catapult: '멀리서 성벽과 적을 친다. 붙으면 못 쏜다',
};
const GROUND: Terrain[] = ['plain', 'forest', 'hill', 'mountain', 'castle', 'gate', 'wall', 'keep'];
const GROUND_NOTE: Partial<Record<Terrain, string>> = {
  forest: '들어갈 때 느려진다. 화계 피해가 크다', hill: '들어갈 때 느려진다', mountain: '기병과 병기는 못 들어간다',
  castle: '화계 피해가 절반', gate: '공격군은 부숴야 지나간다', wall: '공격군은 부숴야 지나간다', keep: '공격군이 들어가면 전투가 끝난다',
};

export const HELP: HelpTopic[] = [
  {
    id: 'start', name: '처음이라면', sections: [
      { h: '이기고 지는 법', items: d('다른 세력의 도시를 모두 빼앗으면 천하통일이에요. 주인 없는 도시는 남아 있어도 돼요.', '우리 도시가 하나도 남지 않으면 멸망이에요.') },
      {
        h: '한 달은 이렇게', steps: true, items: d(
          '지도 화면의 「책사의 조언」에서 급한 일을 확인해요. 누르면 그 도시로 바로 가요.',
          '도시를 두 번 누르거나 「성 안으로」를 눌러 성에 들어가요. 거기서도 책사가 이 도시에서 할 일과 맡길 장수를 추천해요.',
          '건물을 누르고, 명령을 고르고, 맡길 장수를 골라요. 장수 한 명은 한 달에 명령 하나를 해요.',
          '병력이 모였으면 도시 정보나 성 안의 「출진」으로 이웃 도시를 쳐요. 출진도 명령 하나로 쳐요.',
          '붉은 「턴 종료」를 누르면 다른 세력이 움직이고 다음 달이 돼요.',
        ),
      },
      {
        h: '첫 1년은 이렇게 해 보세요', steps: true, items: d(
          '첫 몇 달은 정치가 높은 장수에게 농업과 상업을, 매력이 높은 장수에게 징병을 맡겨요.',
          `${RULES.harvestMonth}월 수확 전까지 병량이 버티는지 살펴요. 병사가 많을수록 빨리 줄어요.`,
          '주막에서 탐색해 인재를 찾고 등용해요. 장수가 많을수록 한 달에 할 수 있는 일이 늘어요.',
          '강한 이웃과는 휴전을 맺고, 주인이 없거나 약한 이웃부터 쳐요.',
        ),
      },
      { h: '난이도', items: Object.values(DIFFICULTY).map((x) => ({ t: x.name, d: x.desc })) },
    ],
  },
  {
    id: 'stuck', name: '막힐 때', sections: [
      { h: '금이 모자라요', items: d('시장에서 상업을 올려요. 정치가 높고 「상재」 특기가 있는 장수가 좋아요.', '도시마다 금을 따로 써요. 관청의 「수송」으로 금이 많은 도시에서 보내 주세요.', '탐색으로 금을 조금 얻을 수도 있어요.') },
      { h: '병량이 바닥나요', items: d(`병량은 ${RULES.harvestMonth}월에 한 번 거두고, 병사 ${RULES.troopsPerFood}명이 달마다 1씩 먹어요.`, `바닥나면 달마다 병사 ${pct(RULES.starvationLoss)}가 달아나요. 징병을 멈추고 농업을 올리세요.`, `급하면 시장의 「병량 사기」로 사세요. 금 1에 병량 ${RULES.foodPerGold}이고 바로 들어와요.`, '병량이 넉넉한 도시가 있으면 관청의 「수송」으로 보내세요. 먼 도시는 몇 달 걸리니 미리 보내야 해요.') },
      { h: '장수가 자꾸 떠나요', items: d(`충성이 ${RULES.leaveLoyalty}보다 낮으면 떠날 수 있어요. 관청이나 도시 정보에서 포상하세요 (금 ${RULES.rewardCost}).`, '포상은 명령 횟수를 쓰지 않아요. 보물을 하사해도 충성이 크게 올라요.', '적의 이간질로 충성이 떨어지기도 해요. 접경 도시의 장수부터 챙기세요.') },
      { h: '성문이 안 뚫려요', items: d('공방에서 충차를 만들어 데려가요. 성문을 몇 번이면 부숴요.', '충차가 없으면 창병이 성문을 치는 게 가장 나아요. 문 바로 앞과 그 위아래, 세 칸에 나눠 붙으면 세 부대가 함께 칠 수 있어요.', '한 번에 못 빼앗아도 부서진 성은 한동안 남아요. 이어서 다시 치면 쉬워요.') },
      { h: '전투에서 자꾸 져요', items: d('훈련도와 병력이 가장 중요해요. 훈련은 금이 들지 않아요.', '상성을 맞춰요. 창병은 기병에, 기병은 궁병에, 궁병은 창병에 강해요.', '공격하다 밀리면 「퇴각」하세요. 살아 있는 부대의 병사는 돌아와요. 수비하다 퇴각하면 도시를 잃어요.') },
      { h: '적이 너무 강해요', items: d('관청에서 휴전을 청하세요. 정치와 매력이 높은 장수를 보내고, 고를 때 나오는 성공 확률을 보세요.', '두 세력 모두를 위협하는 더 강한 이웃이 있으면 약속을 맺기 쉬워요.', '이간과 유언비어로 접경의 적 도시를 약하게 만들 수 있어요.') },
      { h: '인재가 안 나와요', items: d('숨은 인재는 정해진 도시에 있어요. 한 곳에서 안 나오면 다른 도시에서도 탐색하세요.', '지력과 매력이 높은 장수가 잘 찾아요. 기록에 나오는 소문이 단서예요.') },
      { h: '명령 버튼이 눌리지 않아요', items: d('컴퓨터에서는 버튼에 마우스를 올리면 까닭이 나와요. 금이 모자라거나, 장수가 이번 달 명령을 마쳤거나, 이미 상한에 이르렀거나, 도시 레벨이 낮은 경우가 많아요.') },
    ],
  },
  {
    id: 'domestic', name: '내정', sections: [
      {
        h: '건물과 명령', table: {
          head: ['명령', '건물', '쓰는 능력', '하는 일'],
          rows: Object.values(BUILDINGS).flatMap((b) => b.cmds.map((c) => {
            const x = COMMANDS.find((k) => k.id === c)!;
            return [x.label, b.name, x.stat === '-' ? '' : x.stat, `${x.desc}${x.cost ? ` (금 ${x.cost})` : ''}`];
          })),
        },
      },
      {
        h: '금과 병량', items: [
          { t: '금', d: '상업과 인구에 따라 달마다 들어와요.' },
          { t: '병량', d: `농업과 인구에 따라 ${RULES.harvestMonth}월에 한 번 들어와요. 병사 ${RULES.troopsPerFood}명이 달마다 1씩 먹어요.` },
          { t: '병량 사기', d: `시장에서 금 1에 병량 ${RULES.foodPerGold}을 사요. 값은 늘 같고, 산 병량은 바로 들어와요. 장수 한 명의 명령을 쓰고, 누가 맡아도 결과는 같아요. 되팔 수는 없어요.` },
          { t: '상한', d: '농업·상업의 상한은 도시 레벨과 땅이 정하고, 둘 중 낮은 쪽이에요. 막대의 붉은 눈금이 상한이고, 높아질수록 천천히 올라요.' },
          { t: '인구', d: '농업이 높으면 빨리 늘어요. 징병한 만큼 줄어요.' },
        ],
      },
      {
        h: '도시 레벨', table: {
          head: ['레벨', '농업·상업 상한', '필요한 인구', '승격하는 금', '새로 열리는 것'],
          rows: CITY_LEVELS.map((x, i) => [`${i + 1} ${x.name}`, `${x.cap}`, i ? x.population.toLocaleString() : '', i ? x.cost.toLocaleString() : '', x.perk]),
        },
      },
      {
        h: '레벨 올리고 지키기', items: [
          { t: '승격', d: `농업과 상업이 지금 상한의 ${pct(LEVEL_RULES.devShare)}를 넘고 인구가 차면, 관청에서 금을 내고 승격해요. 레벨마다 금 수입과 수확이 ${pct(LEVEL_RULES.income)}p 늘고 인구도 빨리 늘어요.` },
          { t: '최고 레벨', d: '도시마다 달라요. 낙양·장안·업·허창·성도·건업은 5까지, 큰 도시는 4까지, 작은 도시는 3까지예요.' },
          { t: '함락', d: `싸워서 빼앗긴 도시는 레벨이 하나 떨어지고, 농업·상업도 새 상한까지 줄어요. 그 뒤 ${LEVEL_RULES.dropRest}달 동안은 다시 떨어지지 않아요. 이미 올린 병종과 성은 그대로예요.` },
          { t: '지도', d: '성문 앞 검은 팻말의 숫자가 레벨이고, 레벨이 오르면 성이 커져요. 전각이 붉은 성에는 군주가 있어요.' },
        ],
      },
      {
        h: '병사와 성', items: [
          { t: '징병', d: '새 병사가 섞이면 훈련도가 내려가요. 징병한 뒤에는 훈련을 함께 하세요.' },
          { t: '병종 강화', d: `도시마다 따로 올려요. ${Object.values(TIER_NAMES).map((x) => x.join(' → ')).join(', ')}. 단계마다 방어가 ${pct(TIER.def[1] - 1)}·${pct(TIER.def[2] - 1)} 오르고, 3단계의 공격은 창병 ${pct(TIER.atk.spear[2] - 1)}, 기병 ${pct(TIER.atk.cavalry[2] - 1)}, 궁병 ${pct(TIER.atk.archer[2] - 1)} 올라요. 단계마다 새 능력이 생겨요 (전투의 「병종 단계」). 출진 병량은 최대 ${TIER_FOOD[2]}배 들어요.` },
          { t: '성 단계', d: `${WALL_LEVELS.map((x) => x.name).join(' → ')}. 개축할 때마다 성문과 성벽이 크게 단단해져요.` },
          { t: '수리', d: '부서진 성은 달마다 조금씩 고쳐지고, 성벽 보수를 하면 훨씬 빨라요.' },
        ],
      },
      { h: '태수', items: [
        { t: '임명', d: '관청의 「태수 임명」이나 도시 정보의 「태수」에서 골라요. 그 도시에 있는 장수면 누구나 되고, 명령 횟수를 쓰지 않아요. 태수도 다른 명령을 그대로 할 수 있어요.' },
        { t: '정치', d: `${GOVERNOR.devPer}마다 농업과 상업이 달마다 1씩 올라요. 정치 100이면 +${Math.round(100 / GOVERNOR.devPer)}이에요.` },
        { t: '통솔', d: `${GOVERNOR.trainPer}마다 훈련도가 달마다 1씩, ${GOVERNOR.trainUntil}까지 올라요.` },
        { t: '매력', d: `인구가 빨리 늘어요. 매력 100이면 +${pct(100 / GOVERNOR.popPer)}예요.` },
        { t: '빈자리', d: '태수가 다른 도시로 가면 자리가 비어요. 새로 세워 주세요. 다른 세력의 도시도 태수의 도움을 받아요.' },
      ] },
      { h: '수송', items: [
        { t: '보내기', d: '관청의 「수송」에서 금·병량·병력을 얼마나 보낼지 정하고, 받을 도시와 맡을 장수를 골라요. 한 번에 섞어 보낼 수 있고 금은 들지 않아요.' },
        { t: '맡는 장수', d: '이번 달 명령을 하나 쓰고 도시에 그대로 남아요. 누가 맡아도 결과는 같아요.' },
        { t: '걸리는 시간', d: '장수 이동과 같아요. 이웃 도시는 바로, 두세 칸 떨어진 도시는 2달, 네다섯 칸은 3달 뒤에 도착해요. 우리 땅으로 이어져 있어야 해요.' },
        { t: '훈련도', d: '보낸 병사와 있던 병사의 훈련도가 머릿수대로 섞여요.' },
        { t: '길 위의 짐', d: '받을 도시의 정보에 「오는 짐」으로 보여요. 그사이 그 도시를 빼앗기면 가장 가까운 우리 도시로 들어가요.' },
      ] },
      { h: '도시 맡기기', items: d('도시 정보에서 중점과 기간(3개월·6개월·12개월·계속)을 고르고 「맡기기」를 누르면, 턴 종료 때 남은 장수에게 내정·징병·방어 명령을 알아서 내려요. 태수가 없으면 어울리는 장수를 세워요. 출진·이동·수송·외교는 하지 않아요.', '중점을 농업·상업·군사·성벽·인재로 정하면 장수 넷 중 셋쯤이 그 일을 먼저 해요. 병량이 급하면 시장에서 사고 농업부터 챙겨요.', '남은 달 수는 도시 정보에 보여요. 기간이 끝나면 직접 통치로 돌아오고 알려 드려요. 맡긴 뒤에도 「이대로 바꾸기」와 「직접 다스리기」로 바꾸거나 되찾을 수 있어요.', '뒤쪽의 안전한 도시를 맡기고 접경 도시만 직접 다스리면 편해요.', '지도에서 직접 다스리는 도시는 더 크게, 금빛 이름 명패와 퍼지는 금빛 물결로 보여요. 맡긴 도시는 세력색 명패에 점선 금테이고 이름 옆에 「AI」가 붙어요.') },
    ],
  },
  {
    id: 'officers', name: '장수', sections: [
      {
        h: '능력치', items: [
          { t: '통솔', d: '부대의 공격력과 훈련, 병종 강화' }, { t: '무력', d: '부대의 공격력과 일기토' }, { t: '지력', d: '전투 계략, 이간·유언비어, 탐색, 병기 제작' },
          { t: '정치', d: '농업·상업·성벽, 외교' }, { t: '매력', d: '징병, 등용, 탐색, 외교' },
        ],
      },
      {
        h: '등급과 적성', items: [
          { t: '등급 S~C', d: '능력치 합계나 가장 뛰어난 능력치(매력 제외)로 정해요. 그 위의 SS급은 천하에 책사 주와 무장 재, 두 명뿐이에요.' },
          { t: '병종 적성', d: `S는 공격 +${pct(APT_MUL.S - 1)}, A는 +${pct(APT_MUL.A - 1)}, C는 −${pct(1 - APT_MUL.C)}예요. 출진할 때 병종 옆에 보여요.` },
          { t: '필살기', d: '이름난 장수만 갖고 있어요. 전투마다 한 번, 부대를 고르고 ★ 버튼으로 써요.' },
        ],
      },
      {
        h: '얻고 지키기', items: [
          { t: '장수 뽑기', d: `새 게임을 고르는 화면에서 산가지로 인원수(1~${Object.keys(DRAW.count).length}명)를, 카드로 장수를 뽑아요. 뽑힌 가상 장수는 처음부터 군주 곁에 있어요. 마음에 들지 않으면 ${DRAW.redraws}번까지 처음부터 다시 뽑을 수 있어요.` },
          { t: '탐색', d: '숨은 인재와 보물, 금, 병량을 찾아요. 새 게임마다 다른 도시에 숨는 가상 장수도 있어요.' },
          { t: '등용', d: `매력이 높은 장수가 잘해요. 이웃 도시에 있는 재야 장수도 부를 수 있지만 성공률이 ${pct(RULES.recruitFarPenalty)}p 낮아요. 우리 편에 인연 있는 장수가 있으면 더 잘 따라와요.` },
          { t: '포로', d: '우리 군주의 매력이 높고 옛 주군에 대한 충성이 낮을수록 잘 넘어와요. 한 번 거절하면 다시 권할 수 없어요.' },
          { t: '충성', d: `${RULES.leaveLoyalty} 아래로 내려가면 떠날 수 있어요. 포상이나 보물 하사로 올려요.` },
          { t: '이동', d: '관청에서 여러 명을 골라 함께 보내요. 우리 땅으로 이어진 도시면 어디든 갈 수 있어요. 이웃 도시는 바로 닿아 다음 달부터 명령할 수 있고, 두세 칸 떨어진 도시는 2달, 네다섯 칸은 3달 뒤에 도착해요. 가는 동안에는 명령도 수비도 못 해요.' },
          { t: '보물', d: `한 장수가 ${ITEM_RULES.maxPerOfficer}개까지 가져요. 장수 이름을 누르면 나오는 창에서 하사해요. 명마는 부대 이동을 ${ITEM_RULES.horseMove}칸 늘려요.` },
        ],
      },
      { h: '성장과 나이', items: d(`명령과 전투로 경험치를 얻어요. 레벨이 오르면 많이 쓴 능력치가 자라고, ${GROWTH.skillLevels.join('·')}레벨에 특기를 배울 수 있어요.`, `${LIFE.deathFromAge}세부터는 병으로 세상을 떠날 수 있어요. 젊은 인재는 ${LIFE.debutAge}세가 되면 나타나요.`) },
      { h: '전투 특기', items: skillRows('battle') },
      { h: '내정 특기', items: skillRows('domestic') },
    ],
  },
  {
    id: 'war', name: '출진과 공성', sections: [
      {
        h: '출진하기', steps: true, items: d(
          '적과 맞닿은 우리 도시를 누르고 「출진」을 눌러요. 성 안 첫 화면과 병영에도 「출진」이 있어요.',
          `목표 도시와 장수를 골라요. 한 번에 ${BATTLE.maxUnits}명까지, 부대마다 병사 ${MIN_UNIT_TROOPS.toLocaleString()}명 이상이에요.`,
          '장수마다 병종을 정해요. 적성이 높은 병종이 좋아요.',
          '장수를 둘 이상 고르면 「모두 같게」에서 병력을 숫자 하나로 한꺼번에 맞출 수 있어요. 지원군도 같아요.',
          '병사 10명에 병량 1이 들어요. 강화한 병종은 더 먹어요.',
        ),
      },
      { h: '떠나기 전에', items: d('이기면 출진한 장수와 병사는 빼앗은 도시에 머물러요. 떠나온 도시에 지킬 장수와 병사를 남기세요.', '동맹이나 휴전 중인 세력은 칠 수 없어요.', '적이 쳐들어오면 다음 달 초에 방어 전투가 벌어져요. 그 도시에 있는 장수가 나서요.') },
      {
        h: '지원군', items: d(
          `우리 도시가 공격받으면 전투 첫날에 이웃한 우리 도시에서 지원군을 보낼 수 있어요. ${RELIEF.maxUnits}부대까지, 한 번만이에요.`,
          `가까운 도시에서는 ${RELIEF.nearDays}일째, 먼 도시에서는 ${RELIEF.farDays}일째에 전장 오른쪽 끝으로 들어와요. 그때까지는 성에 있는 병사로 버텨야 해요.`,
          '보낸 장수는 그달 명령을 쓰고, 병사 10명에 병량 1이 들어요. 이미 명령을 쓴 장수는 못 가요.',
          '싸움이 끝나면 이기든 지든 남은 병사와 함께 원래 도시로 돌아가요. 부대가 무너지면 사로잡힐 수 있어요.',
          `우리가 칠 때도 지원군을 부를 수 있어요. 목표 도시와 이웃한 다른 우리 도시마다 ${RELIEF.aidPerCity}부대(${RELIEF.aidMaxTroops.toLocaleString()}명까지)씩, 모두 ${RELIEF.aidMaxUnits}부대까지 출진 화면에서 골라요. ${RELIEF.nearDays}~${RELIEF.farDays}일째에 전장 왼쪽 끝으로 들어와요.`,
          '맡긴 도시가 공격받았을 때 전투를 첫날부터 AI에게 맡기면, 장수가 둘 이상인 이웃한 맡긴 도시들이 알아서 지원군을 보내요.',
          '다른 세력도 수비가 모자라면 지원군을 불러요. 출진 화면에서 지원군이 올 만한 도시를 볼 수 있어요.',
        ),
      },
      {
        h: '성 뚫기', items: [
          { t: '충차', d: '성문에 붙어서 크게 부숴요.' }, { t: '성문 앞 세 칸', d: '성문은 바로 앞뿐 아니라 그 위아래 칸에서 비스듬히도 쳐요. 부대를 고르면 「성문 앞」이라고 표시돼요. 결전의 관문은 바로 앞에서만 칠 수 있어요.' }, { t: '발석차', d: `${reach('catapult')}칸 밖에서 성벽과 성문, 적 부대를 쳐요. 옆에 붙은 적은 못 쳐요.` },
          { t: '궁병탑', d: `도시가 2레벨이면 한 개, 3레벨이면 두 개, 그 뒤로 레벨마다 하나씩 늘어 ${TOWER.max}개까지 성벽 모서리 바깥에 서요. 1레벨 도시에는 없고 고을 의병이 거들어요. ${TOWER.range}칸 안의 적을 날마다 한 번씩 저절로 쏴요. 길을 막고 서 있지만 치면 무너뜨릴 수 있어요. 발석차가 가장 잘 부수고, 다음 전투에는 다시 서요. 우리 도시를 지킬 때는 우리 편이에요.` },
          { t: '고을 의병', d: `주인이 있는 1레벨 도시는 고을 사람들이 거들어 수비군이 피해를 ${Math.round((1 - CASTLE.militia) * 100)}% 덜 받아요. 주인 없는 도시는 그렇지 않아요.` },
          { t: '성이 뚫리면', d: '성 안의 수비군은 피해를 덜 받지만, 성문이나 성벽이 뚫리면 그 이점이 절반으로 줄어요. 문을 먼저 부수고 들이치세요.' },
          { t: '병기 없이', d: '토성은 보병으로도 며칠이면 뚫려요. 석성부터는 병기를 데려가세요.' },
          { t: '병기는 한 번', d: '출진에 데려간 병기는 전투가 끝나면 없어져요.' },
        ],
      },
    ],
  },
  {
    id: 'battle', name: '전투', sections: [
      {
        h: '하루 진행', steps: true, items: d(
          '아군 부대를 누르고 파란 칸으로 옮겨요. 마음이 바뀌면 행동하기 전에 「이동 취소」를 눌러요.',
          '빨간 칸의 적이나 성문·성벽을 누르면 공격해요. 계략·일기토·필살기는 버튼을 누르고 보라색 칸을 골라요.',
          '모두 움직였으면 「하루 끝내기」를 눌러요. 그다음 적이 한 부대씩 움직여요. 급하면 「건너뛰기」를 누르세요.',
        ),
      },
      { h: '승패', items: d(`공격군은 ${BATTLE.maxDays}일 안에 본성에 들어가거나 수비군을 모두 무너뜨리면 이겨요. 그때까지 버티면 수비군이 이겨요.`, '병사나 사기가 0이 되면 부대가 무너지고, 장수가 사로잡힐 수 있어요.') },
      {
        h: '병종', table: {
          head: ['병종', '강한 상대', '이동', '사거리', '특징'],
          rows: (Object.keys(UNIT_INFO) as UnitType[]).map((u) => [UNIT_INFO[u].name, UNIT_INFO[u].beats ? UNIT_INFO[UNIT_INFO[u].beats!].name : '없음', `${UNIT_INFO[u].move}`, reach(u), UNIT_NOTE[u]]),
        },
      },
      { h: '병종 단계', items: [
        ...(['spear', 'cavalry', 'archer'] as const).flatMap((a) => [1, 2].map((i) => ({ t: TIER_NAMES[a][i], d: `${TIER_PERK[a][i]}.` }))),
        { d: `3단계는 2단계의 능력도 함께 지녀요. 기병은 달려온 한 칸마다 피해가 ${pct(TIER.chargePerTile)}씩, 최대 ${pct(TIER.chargeMax)} 늘어요. 극병이 곁의 적에게 주는 피해는 ${pct(TIER.sweepRate)}, 연노병의 두 번째 화살은 ${pct(TIER.secondShot)}예요.` },
        { d: '전장에서 은빛 테와 별 하나는 2단계, 금빛 깃발과 별 둘은 3단계예요.' },
      ] },
      { h: '상성', items: d(`강한 상대를 치면 피해가 ${pct(BATTLE.counterBonus - 1)} 늘고, 약한 상대를 치면 ${pct(1 - BATTLE.counterPenalty)} 줄어요.`, '상대의 사거리 안에서 치면 반격을 받아요. 사거리가 더 긴 부대로 밖에서 치면 받지 않아요. 발석차는 반격하지 못해요.', `창병이 2칸 앞을 찌르면 피해가 ${pct(1 - BATTLE.spearReachRate)}, 궁병이 떨어져서 쏘면 ${pct(1 - BATTLE.rangedRate)} 줄어요. 연노병은 줄지 않아요. 성벽 너머로 쏘는 화살은 ${pct(1 - BATTLE.overWallRate)} 줄고, 창은 성벽 너머를 찌르지 못해요.`, '적 옆 칸에 닿으면 그 자리에서 멈춰요. 튼튼한 창병으로 길을 막을 수 있어요.') },
      {
        h: '지형', table: {
          head: ['지형', '서 있는 부대', '알아 둘 점'],
          rows: GROUND.map((t) => [TERRAIN_NAME[t], reduce(TERRAIN_DEFENSE[t]), GROUND_NOTE[t] ?? '']),
        },
      },
      {
        h: '책사', items: [
          { t: '누구', d: `지력 ${COMMAND.minInt} 이상인 장수예요. 전장에서 흰 깃털 부채를 펼치고 있어요.` },
          { t: '책사의 지휘', d: `${COMMAND.range}칸 안의 다른 아군은 공격이 세지고, 적의 계략에 걸릴 확률도 그만큼 낮아져요. 지력 ${COMMAND.minInt}이면 ${pct((COMMAND.minInt - COMMAND.from) / COMMAND.per)}, 100이면 ${pct(COMMAND.max)}예요. 책사가 여럿이어도 가장 높은 하나만 들어요.` },
          { t: '범위', d: '책사를 누르면 지휘가 닿는 곳이 보라색 테두리로, 지금 도움을 받는 아군 위에 오르는 공격이 보여요. 적의 책사를 눌러도 보여요.' },
          { t: '약점', d: '책사가 무너지거나 혼란에 빠지면 지휘가 끊겨요. 적의 책사를 먼저 노리세요.' },
          { t: '결전', d: '적벽·관도·호로관 같은 결전에는 지휘와 치료가 없어요.' },
        ],
      },
      {
        h: '계략과 일기토', items: [
          ...Object.values(TACTICS).filter((t) => t !== TACTICS.heal).map((t) => ({ t: t.name, d: `${t.desc}. 지력 ${t.minInt} 이상, ${BATTLE.tacticRange}칸 안` })),
          { t: '화계가 실패하면', d: `크게 번지지는 않지만 피해의 ${pct(BATTLE.fireMiss)}는 들어가요.` },
          { t: '치료', d: `지력 ${TACTICS.heal.minInt} 이상, ${HEAL.range}칸 안. 늘 성공하고, 장수마다 한 전투에 ${HEAL.uses}번까지예요. 이번 전투에서 잃은 병사의 ${pct(HEAL.low)}(지력 ${TACTICS.heal.minInt})에서 ${pct(HEAL.high)}(지력 100)를 되찾아요. 많이 다친 부대에 쓰세요.` },
          { t: '성공 확률', d: '우리 지력이 상대보다 높을수록 잘 통해요. 부대를 누르면 확률이 나와요.' },
          { t: '일기토', d: '옆 칸의 적 장수와 겨뤄요. 지면 부대가 무너지니 무력이 앞설 때만 거세요. 상대가 피하면 상대의 사기가 떨어져요.' },
        ],
      },
      {
        h: '수상전', items: d(
          '강하·예장·건업·오·회계·영안을 치거나 지킬 때는 배를 타고 물 위에서 싸워요. 출진 창에도 나와요.',
          `물에서는 병종과 상관없이 하루 ${RIVER.boat.other}칸, 물에 익숙한 부대는 ${RIVER.boat.naval}칸을 가요. 손씨 세력, 수군 장수, 물가 도시에서 온 부대가 물에 익숙해요.`,
          `물에 서툰 부대는 물 위에서 공격이 ${pct(1 - RIVER.waterAtk)}, 기병은 거기에 더해 ${pct(1 - RIVER.cavalryAfloat)} 줄어요.`,
          '배에 탄 부대는 화계 피해가 커요. 작은 배 위에서는 더 많이 다치고, 매어 둔 큰 배나 섬에 오르면 덜 다쳐요.',
          '수비 부대가 셋 이상이면 하나나 둘이 성 앞에 배를 띄우고 맞서요.',
        ),
      },
      {
        h: '야전과 공성전', items: [
          { t: '언제', d: `수비 병력이 공격 병력의 ${pct(PITCHED.meet.usual)}쯤 되면 수비군이 성을 나와 들판에서 맞서요. 용맹한 장수는 ${pct(PITCHED.meet.bold)}에도 나오고, 지략가는 ${pct(PITCHED.meet.sly)}는 되어야 나와요. 출진 화면에서 미리 볼 수 있어요.` },
          { t: '우리가 지킬 때', d: `병력이 적의 ${pct(PITCHED.playerMin)} 이상이고 에워싸이지 않을 만큼 장수가 있으면 (다섯 부대에는 둘, 두 부대에는 하나) 야전과 농성 가운데 직접 골라요. 맡긴 도시는 알아서 정해요.` },
          { t: '끝나면', d: `수비군이 물러나거나 ${PITCHED.days}일이 지나면 남은 부대로 공성전이 이어져요. 남은 수비군이 공격군의 ${pct(PITCHED.yield)}도 안 되면 성이 바로 문을 열고, 이때는 도시 레벨이 떨어지지 않아요.` },
          { t: '물리치면', d: '들판에서 공격군을 모두 무너뜨린 수비군은 적이 가져온 병량의 절반을 얻고, 성도 상하지 않아요.' },
          ...Object.values(SITE_INFO).map((x) => ({ t: `거점: ${x.name}`, d: `${x.effect}. 부대가 들어서면 차지하고, 다시 빼앗을 수도 있어요.` })),
          { t: '병기', d: '충차와 발석차는 들판 뒤에서 기다렸다가 공성전에 나와요.' },
        ],
      },
      {
        h: '수비군의 방침', items: [
          { t: '고르는 법', d: '성을 지키는 AI는 싸움마다 다르게 막아요. 병력이 넉넉하면 성 밖으로 나오고, 모자라면 성에 기대요. 용맹한 장수는 출성과 기습을, 지략가는 길목과 매복을 좋아해요.' },
          ...(Object.keys(PLAN_INFO) as DefensePlan[]).map((p) => ({ t: PLAN_INFO[p].name, d: `${PLAN_INFO[p].desc}.` })),
          { t: '물러나기', d: '밀리거나 지친 부대는 성으로 돌아가요. 돌아가기 전에 무너뜨리면 성을 치기 쉬워요.' },
        ],
      },
      { h: '병력 나누기', items: d(`한 부대에서 ${BATTLE.massCap.toLocaleString()}명을 넘는 병사는 공격 힘을 ${pct(BATTLE.massOver)}만 내요. 장수 한 명에게 몰지 말고 여러 부대로 나누세요. 도시를 지킬 때도 장수가 여럿 있어야 해요.`, `같은 날 거듭 반격하는 부대는 갈수록 약하게 받아쳐요 (한 번마다 ${pct(1 - BATTLE.counterTire)}씩). 큰 부대는 여럿이 함께 치세요.`, '결전에는 두 규칙이 모두 없어요.') },
      { h: '편하게 하기', items: [{ t: '총 병력', d: '전장 위에 양쪽의 남은 병사 수와 부대 수가 보여요. 무너진 부대와 아직 오지 않은 지원군은 빼고 세요.' }, { t: '공격 범위', d: '아군 부대를 누르면 지금 자리에서 칠 수 있는 곳이 붉은 테두리로, 이동하면 칠 수 있는 곳이 옅은 붉은 칸으로 보여요. 파란 칸에 마우스를 올리면 거기서 칠 수 있는 범위를 미리 볼 수 있어요.' }, { t: '적 범위', d: '적이 이번 차례에 칠 수 있는 칸을 보여 줘요. 적 부대를 누르면 그 부대만 보여요.' }, { t: '예상 피해', d: '칠 수 있는 적과 성벽 위에 예상 피해가, 계략을 고르면 성공 확률이 보여요.' }, { t: '날씨', d: '안개·노을·비·눈·달밤은 분위기만 바꿔요. 싸움의 유불리에는 영향이 없어요.' }, { t: '전장 크게 보기', d: '전장 오른쪽 아래 ＋를 누르거나, 두 손가락을 벌리거나, 마우스 휠을 굴려요. 커진 전장은 끌어서 옮겨요.' }, { t: '다음 부대', d: '아직 행동하지 않은 아군 부대를 차례로 골라요.' }, { t: '자동 전투', d: '남은 전투를 AI에게 맡겨 끝까지 싸워요.' }] },
    ],
  },
  {
    id: 'cliffs', name: '적벽 화공', sections: [
      {
        h: '화공으로 배 태우기 (남군)', steps: true, items: d(
          `처음에는 북서풍이라 「화공」 버튼이 꺼져 있어요. 보통 ${CLIFFS.windDay}일째에 동남풍으로 바뀌니, 그때까지 북군은 배에서 대치하고 선봉만 건너와요. 나루와 본영을 지켜요. 전장 위 알림에 남은 날과 배 쪽으로 떠날 때가 된 부대가 나와요.`,
          `동남풍이 불면 장수가 이끄는 부대를 북군의 배에서 ${RIVER.fireRange}칸 안으로 옮겨요.`,
          '「지금 화공!」 알림의 「부대 고르기」를 누르면 오늘 불을 놓을 수 있는 부대를 차례로 골라 줘요. 「화공 자리」라고 적힌 칸으로 가면 돼요.',
          '「화공」을 누르고, 보라색으로 보이는 배를 눌러요. 버튼 옆 숫자가 성공 확률이에요.',
          `실패해도 다음 날 다시 할 수 있어요. 배를 ${pct(RIVER.goal)}(묶이지 않은 배는 ${pct(RIVER.looseGoal)}) 태우면 선단이 무너져요.`,
        ),
      },
      {
        h: '선단이 무너진 다음 (남군)', items: d(
          '화공만으로는 이기지 못해요. 남은 북군이 북쪽 진영으로 달아나니, 강을 건너 총대장을 무너뜨리세요. 무너뜨리면 바로 이겨요.',
          '선단이 멀쩡할 때 총대장을 노리면 배에 있던 부대가 모두 막으러 오고, 총대장은 피해를 절반만 받아요.',
          `달아나는 북군은 피해를 ${pct(RIVER.disarray - 1)} 더 받아요. ${RIVER.regroup}일이 지나면 흩어진 군사를 모아 모두 건너오니 서두르세요.`,
          `바람이 바뀌고 ${RIVER.assaultAfter}일이 지나도록 선단이 남아 있으면 북군이 한꺼번에 총공격해요.`,
          '추격이나 총공격이 시작되면 모든 부대가 물 위를 빠르게 달려요.',
          `${RIVER.maxDays}일까지 본영을 지켜도 이겨요. 다만 병사가 훨씬 많은 북군을 막아야 해요.`,
        ),
      },
      {
        h: '화공과 화계는 달라요', items: [
          { t: '화공', d: '적벽에만 있어요. 배에 불을 놓고, 동남풍이 불 때만 쓸 수 있어요.' },
          { t: '화계', d: '어느 전투에서나 쓰는 계략이에요. 적 부대를 태워요. 동남풍일 때 배 위의 적에게 쓰면 배에도 불이 붙어요.' },
        ],
      },
      {
        h: '더 잘 태우려면', items: d(
          '불은 왼쪽과 위쪽 배로 잘 번져요. 오른쪽 아래 배에 놓으면 많이 타요.',
          '지력이 높은 장수, 「화공」 특기가 있는 장수, 물에 익숙한 장수가 잘해요.',
          '결전 전의 준비에서 「배 묶기」가 성공하면 불이 훨씬 잘 번져요.',
          `「동남풍 빌기」가 성공하면 바람이 ${CLIFFS.prayedWind}일째에 일찍 바뀌어요.`,
          `「거짓 항복」이 성공하면 모두의 화공 확률이 15%p 오르고, 항복한 척한 장수는 ${RIVER.defectorRange}칸 밖에서도 불을 놓아요.`,
          '불타는 배에는 올라가지 마세요. 위에 있는 부대는 날마다 병사와 사기를 크게 잃어요.',
        ),
      },
      { h: '북군이라면', items: d(`${RIVER.maxDays}일 안에 남군의 본영을 빼앗거나 남군을 모두 무너뜨려야 해요. 바람이 바뀌기 전에 서두르세요. 배가 다 타도 싸움은 이어져요.`, '총대장이 무너지면 져요. 자동 전투에서는 총대장이 북쪽 진영을 지켜요.', '배를 묶지 않으면 불이 덜 번지지만, 멀미로 사기가 낮아요.') },
    ],
  },
  {
    id: 'solo', name: '단판 결전', sections: [
      { h: '단판 결전이란', items: d('처음 화면의 「단판 결전」에서 적벽대전, 관도대전, 호로관 전투를 하나만 골라 싸우고 점수를 받아요.', '본편의 저장에는 영향이 없어요. 최고 점수는 이 기기에 남아요.') },
      {
        h: '전투마다 이기는 법', items: [
          { t: '적벽', d: '「적벽 화공」 주제에 따로 있어요.' },
          { t: '관도 (조조)', d: `본영을 지키며 버텨요. ${GUANDU.tipDay}일째에 군량 창고의 자리가 드러나면 왼쪽 아래 오소에 부대를 들여보내 불태우세요.` },
          { t: '관도 (원소)', d: `${GUANDU.maxDays}일 안에 조조의 본영을 빼앗아요. 오소를 지키는 부대를 비우지 마세요.` },
          { t: '호로관 (연합군)', d: `${HULAO.maxDays}일 안에 성문을 부수고 본영을 빼앗아요. 여포가 무너지면 동탁군의 사기가 꺾여요.` },
          { t: '호로관 (동탁)', d: `관문에서 ${HULAO.maxDays}일을 버텨요. 관문과 여포를 많이 남길수록 점수가 높아요.` },
        ],
      },
      { h: '점수와 훈장', items: [{ t: '점수', d: '이기면 40점이고, 남은 우리 군사와 무너뜨린 적, 전투마다 다른 목표, 걸린 날짜로 더 받아요.' }, { t: '등급', d: GRADE_AT.filter(([, at]) => at).map(([g, at]) => `${g} ${at}점`).join(', ') + '부터예요.' }, { t: '훈장', d: 'S는 금, A는 은, B는 동훈장이에요. 처음 화면의 「훈장과 칭호」에 모여요.' }] },
      { h: '보상', items: [{ t: '새 게임 보상', d: `A 이상이면 새 게임을 시작할 때 하나를 골라 가져가요. ${REWARDS.map((w) => `${w.name}(${w.desc})`).join(', ')} 가운데 연 것만 나와요.` }, { t: '맹장전', d: 'S를 받은 결전에서 열려요. 어려움보다 적의 군사가 더 많아요.' }] },
    ],
  },
  {
    id: 'diplomacy', name: '외교와 계략', sections: [
      {
        h: '약속 맺기', items: [
          { t: '휴전', d: `${DIPLO.truce.months}개월, 금 ${DIPLO.truce.cost}. 맺기 쉬워요.` },
          { t: '동맹', d: `${DIPLO.alliance.months}개월, 금 ${DIPLO.alliance.cost}. 맺기 어려워요.` },
          { t: '혼인', d: `${DIPLO.marriage.months / 12}년, 금 ${DIPLO.marriage.cost}. 이미 동맹이나 휴전 중인 세력과 맺어요.` },
          { t: '성공하려면', d: '정치와 매력이 높은 장수를 보내세요. 우리 병력이 강하거나 함께 맞설 강한 이웃이 있으면 잘 통해요. 거절당해도 금은 돌아오지 않아요.' },
          { t: '파기', d: `약속을 깨면 아군 장수 모두의 충성이 ${DIPLO.breakLoyaltyLoss} 떨어져요. 혼인 동맹은 ${DIPLO.marriageBreakLoss} 떨어져요.` },
        ],
      },
      { h: '적을 흔들기', items: [{ t: '이간', d: `이웃한 적 도시 장수의 충성을 떨어뜨려요 (금 ${DIPLO.sowCost}). 충성이 낮은 장수에게 잘 통해요.` }, { t: '유언비어', d: `이웃한 적 도시의 훈련도와 금을 깎아요 (금 ${DIPLO.rumorCost}). 치기 전에 쓰면 좋아요.` }] },
      {
        h: '천하의 경계', items: [
          { d: '우리 도시가 늘수록 적이 단계별로 거세져요. 맞닿은 적 도시에 병사가 더 모이고, 더 자주 더 과감하게 쳐들어와요. 처음에 고른 난이도 위에 얹혀요.' },
          ...RENOWN.slice(1).map((r) => ({ t: r.name, d: `온 도시의 ${Math.round(r.share * 100)}%부터. 맞닿은 적 도시마다 달마다 병사 +${r.troops.toLocaleString()}` })),
          { t: '큰 세력으로 시작하면', d: '처음 도시 수보다 더 늘려야 단계가 올라요. 정확한 수는 천하 정세의 「천하의 경계」에 나와요.' },
          { t: '약해지면', d: '도시를 잃으면 단계가 바로 내려가요. 병력이 가장 센 적보다 적을 때도 한 단계 낮아져요.' },
        ],
      },
      {
        h: '반대 연합', items: [
          { t: '결성', d: '경계가 「공포」에 이르고 도시가 가장 많으면, 다른 세력들이 몰래 손을 잡을 수 있어요. 알려 주지 않으니 첫 총공격을 받고서야 드러나요.' },
          { t: '총공격', d: '몇 달에 한 번, 약해 보이는 도시 하나로 예고 없이 함께 쳐들어와요. 접경 도시마다 장수와 병력을 넉넉히 두고, 지원군을 보낼 이웃 도시도 챙겨 두세요.' },
          { t: '들어가지 않는 세력', d: '우리와 동맹·혼인·휴전을 맺고 있는 세력이에요. 약속이 끝나면 몰래 들어갈 수 있어요.' },
          { t: '무너뜨리기', d: `드러난 뒤에는 「천하의 경계」 아래에 맹주와 결속이 보여요. 쳐들어온 적을 물리치거나 연합의 도시를 빼앗으면 결속이 떨어져요. 맹주의 도시는 더 크게 떨어져요. 휴전이나 동맹을 맺은 세력은 연합에서 빠져요. 결속이 0이 되거나 ${COALITION.months / 12}년이 지나면 흩어지고 장수들의 충성이 ${COALITION.loyaltyReward} 올라요.` },
        ],
      },
    ],
  },
  {
    id: 'story', name: '이야기와 인연', sections: [
      { h: '이야기', items: d('조건이 맞으면 삼국지 이야기가 장면으로 나와요. 고른 답과 판세에 따라 역사와 다르게 흘러가고, 조건이 안 맞으면 일어나지 않아요.', '호로관·관도·적벽 같은 결전은 직접 싸워요. 이기는 법은 전투 화면 오른쪽 창에 나와요.') },
      {
        h: '결전에서 알아 둘 점', items: [
          { t: '여포 (호로관)', d: `병사 피해를 절반도 받지 않아요. 유비·관우·장비가 여포 2칸 안에 모이면 함께 일기토를 걸 수 있어요. 여포가 무너지면 그편 모두의 사기가 ${SETPIECE.championFall} 떨어져요.` },
          { t: '오소 (관도)', d: '조조군은 버티다가 군량 창고의 자리가 알려지면 부대를 들여보내 불태워요. 그 뒤로 원소군의 사기가 날마다 떨어져요.' },
          { t: '적벽', d: '「적벽 화공」 주제에 따로 있어요.' },
        ],
      },
      { h: '인연', items: d(`의형제·부부·일가가 한 전장에 서면 공격이 ${pct(BOND_RULES.attack - 1)} 올라요. 같은 세력에 있으면 쉽게 떠나지 않아요.`, `함께 ${BOND_RULES.comradeWins}번 이긴 아군 장수 둘은 의형제를 맺겠다고 청하기도 해요.`, '장수 정보의 「인연」에서 볼 수 있어요.') },
    ],
  },
  {
    id: 'tools', name: '저장과 조작', sections: [
      { h: '저장', items: d('턴을 끝낼 때마다 자동으로 저장돼요. 직접 저장하는 칸은 10개예요.', '저장 창에서 파일로 내보내면 다른 기기에서 이어 할 수 있어요.') },
      {
        h: '조작', items: [
          { t: '지도', d: '끌어서 옮기고 휠로 확대해요. 휴대폰에서는 두 손가락으로 확대해요.' },
          { t: '도시', d: '한 번 누르면 정보, 우리 도시를 두 번 누르면 성 안이에요. 바다나 빈 땅을 누르면 전체 정세로 돌아가요.' },
          { t: '도움말', d: '컴퓨터에서는 F1이나 ? 키로 열고 Esc로 닫아요.' },
        ],
      },
      { h: '느리거나 어지러우면', items: d('설정에서 화면 효과를 「낮음」으로 바꾸세요. 전투 연출도 빠르게 할 수 있어요.') },
    ],
  },
];

export interface HelpHit { topic: HelpTopic; section: HelpSection; items: HelpItem[] }

const squash = (x: string) => x.toLowerCase().replace(/\s+/g, '');

/** 도움말 찾기: 낱말이 모두 들어 있는 줄을 주제별로 모은다. 제목이 맞으면 그 묶음을 통째로 */
export function searchHelp(query: string): HelpHit[] {
  const words = query.split(/\s+/).map(squash).filter(Boolean);
  if (!words.length) return [];
  const has = (text: string) => { const t = squash(text); return words.every((w) => t.includes(w)); };
  const hits: (HelpHit & { rank: number })[] = [];
  for (const topic of HELP) {
    for (const section of topic.sections) {
      const all: HelpItem[] = section.items ?? section.table!.rows.map((r) => ({ t: r[0], d: r.slice(1).filter(Boolean).join(' · ') }));
      const items = has(section.h) ? all : all.filter((x) => has(`${section.h} ${x.t ?? ''} ${x.d}`));
      if (items.length) hits.push({ topic, section, items, rank: has(section.h) ? 0 : items.some((x) => x.t && has(x.t)) ? 1 : 2 });
    }
  }
  return hits.sort((a, b) => a.rank - b.rank);
}
