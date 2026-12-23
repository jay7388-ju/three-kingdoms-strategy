import { MEDAL_NAME, type Medal as Metal } from '../game/soloRecords';
import type { SoloId } from '../game/soloScore';

/** 훈장 그림. 맹장전은 붉은 테두리를 두르고, 아직 없으면 빈자리를 점선으로 보여 준다 */
export function Medal({ battle, metal, elite = false }: { battle: SoloId; metal: Metal | null; elite?: boolean }) {
  const cls = `medal ${metal ? '' : 'none'} ${elite ? 'elite' : ''}`;
  if (!metal) return <span className={cls} role="img" aria-label="훈장 없음" />;
  return <img className={cls} src={`${import.meta.env.BASE_URL}medals/${battle}-${metal}.webp`} alt={`${elite ? '맹장전 ' : ''}${MEDAL_NAME[metal]}`} draggable={false} />;
}
