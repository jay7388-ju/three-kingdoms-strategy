# 실제 지형 지도 만들기

전략 지도의 `public/map/terrain.jpg`(지형 그림)와 `public/map/land.png`(육지 가리개)를 만드는 스크립트예요.
고도는 AWS 공개 데이터 Terrain Tiles(terrarium 형식, 줌 7)에서 받아요.

```
export DEM_DIR=/tmp/dem
python3 dem_fetch.py    # 타일 100장 받기 → 게임 좌표(등장방형, 1380×1160의 2배)로 옮긴 dem.npy
python3 dem_rivers.py   # 우선순위 범람 + 흐름 누적으로 물길 계산 → flow.pkl
# Natural Earth 강·호수 GeoJSON 두 개를 $DEM_DIR에 받아 둔다
curl -o $DEM_DIR/ne_10m_rivers_lake_centerlines.json https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_rivers_lake_centerlines.geojson
curl -o $DEM_DIR/ne_10m_lakes.json https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_lakes.geojson
python3 dem_render.py   # 음영·높이색·강 → terrain.jpg, land.png
cp $DEM_DIR/terrain.jpg $DEM_DIR/land.png ../../public/map/
```

필요: Python 3, numpy, Pillow. 출처는 `docs/credits.md`.
