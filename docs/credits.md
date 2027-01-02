# 출처

- **그림 초상화** (`public/portraits/*.webp`): jay가 이미지 생성 AI로 만든 가상 얼굴을 잘라 썼다. 만드는 방법은 `scripts/portraits/`.
- **지형 고도**: Terrain Tiles (Mapzen / AWS Open Data, `s3://elevation-tiles-prod`, terrarium 형식).
  원 자료: SRTM, GMTED, ETOPO1 등 (USGS, NOAA, NASA 공공 자료).
  전략 지도의 실제 지형 그림(`public/map/terrain.jpg`)과 강줄기를 이 고도로 계산했다. 만드는 방법은 `scripts/map/README.md`.
- **강·호수**: Natural Earth (퍼블릭 도메인) 1:10m 강 중심선, 호수. https://www.naturalearthdata.com
- **전투맵 그림** (`public/battle/`): jay가 제미나이로 만든 땅·지형물·강물 그림을 다듬어 썼다. 만드는 방법은 `scripts/battle/cut.py`.
- **훈장** (`public/medals/`): jay가 제미나이로 만든 그림을 잘라 썼다. 만드는 방법은 `scripts/medals/cut.py`.
- 그 밖의 그림·소리는 모두 코드로 직접 만들었다 (초상화 조합기, 도트 병사, 수묵 지도, Web Audio 합성).
- **개발용 스킬** (`.claude/skills/`의 `grill-with-docs`, `grilling`, `domain-modeling`, `diagnosing-bugs`): Matt Pocock Skills (MIT, https://github.com/mattpocock/skills, 커밋 `558baad`)를 고치지 않고 가져왔다. 게임에는 들어가지 않는다.
- **개발용 스킬** (`.claude/skills/pixijs`): PixiJS 공식 스킬 (MIT, https://github.com/pixijs/pixijs-skills, 커밋 `85b33ab`)의 2D용 `pixijs`를 고치지 않고 가져왔다. 게임에는 들어가지 않는다.
