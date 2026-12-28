import type { CommandId } from '../game/commands';
import type { BuildingId } from './CastleScene';

/** 성 안 건물과 그곳에서 내리는 명령 (성 안 화면과 도움말이 같이 쓴다) */
export interface Building { name: string; desc: string; cmds: CommandId[] }
export const BUILDINGS: Record<BuildingId, Building> = {
  office: { name: '관청', desc: '도시 승격, 외교·계략, 태수 임명, 장수 이동과 수송, 포상을 맡아요', cmds: ['promote', 'appoint', 'move', 'transport', 'alliance', 'truce', 'marriage', 'sow', 'rumor'] },
  fields: { name: '논밭', desc: '농업을 올리면 7월에 병량을 더 거둬요', cmds: ['farm'] },
  market: { name: '시장', desc: '상업을 올리면 매달 금이 더 들어와요. 금으로 병량도 살 수 있어요', cmds: ['trade', 'buyfood'] },
  barracks: { name: '병영', desc: '병사를 모으고 훈련하고, 병종을 강화하고, 출진해요', cmds: ['draft', 'train', 'upgrade'] },
  workshop: { name: '공방', desc: '충차·발석차 같은 공성 병기를 만들어요', cmds: ['forge'] },
  wall: { name: '성벽', desc: '성을 보수하고, 한 단계 높게 다시 쌓아요', cmds: ['wall', 'fortify'] },
  inn: { name: '주막', desc: '사람이 모이는 곳. 인재와 보물을 찾고 재야 장수를 등용해요', cmds: ['search', 'recruit'] },
};
