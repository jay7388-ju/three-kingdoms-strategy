# 실제 고도 데이터(Terrain Tiles, AWS 공개 데이터, terrarium 형식)를 받아 게임 지도 좌표(등장방형)로 옮긴다
import math, os, io, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image
Z = 7
OUT = os.environ.get('DEM_DIR', '/tmp/dem')
W, H, S = 1380, 1160, 2  # 세계 크기, 배율
def lon_of(x): return (x - 40) / 55 + 100
def lat_of(y): return 42.5 - (y - 40) / 55
def tx(lon): return (lon + 180) / 360 * 2**Z
def ty(lat):
    r = math.radians(lat); return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * 2**Z
x0, x1 = int(tx(lon_of(0))), int(tx(lon_of(W)))
y0, y1 = int(ty(lat_of(0))), int(ty(lat_of(H)))
print('tiles', x0, x1, y0, y1, (x1 - x0 + 1) * (y1 - y0 + 1))
os.makedirs(f'{OUT}/tiles', exist_ok=True)
def get(xy):
    x, y = xy
    p = f'{OUT}/tiles/{Z}_{x}_{y}.png'
    if not os.path.exists(p):
        for k in range(4):
            try:
                urllib.request.urlretrieve(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png', p); break
            except Exception as e:
                if k == 3: raise
    return p
jobs = [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
with cf.ThreadPoolExecutor(8) as ex: list(ex.map(get, jobs))
mos = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
for x, y in jobs:
    a = np.asarray(Image.open(f'{OUT}/tiles/{Z}_{x}_{y}.png').convert('RGB')).astype(np.float32)
    mos[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
# 출력 격자 → 메르카토르 픽셀 좌표 → 쌍선형 보간
ox = (np.arange(W * S) + 0.5) / S; oy = (np.arange(H * S) + 0.5) / S
lon = lon_of(ox); lat = lat_of(oy)
px = (tx(0) * 0 + (lon + 180) / 360 * 2**Z - x0) * 256 - 0.5
py = np.array([(ty(l) - y0) * 256 - 0.5 for l in lat])
PX, PY = np.meshgrid(px, py)
i0 = np.clip(np.floor(PX).astype(int), 0, mos.shape[1] - 2); j0 = np.clip(np.floor(PY).astype(int), 0, mos.shape[0] - 2)
fx = np.clip(PX - i0, 0, 1); fy = np.clip(PY - j0, 0, 1)
dem = (mos[j0, i0] * (1 - fx) * (1 - fy) + mos[j0, i0 + 1] * fx * (1 - fy) + mos[j0 + 1, i0] * (1 - fx) * fy + mos[j0 + 1, i0 + 1] * fx * fy)
np.save(f'{OUT}/dem.npy', dem.astype(np.float32))
print('dem', dem.shape, dem.min(), dem.max())
