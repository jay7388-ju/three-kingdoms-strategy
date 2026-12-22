# 고도 + 공개 지도 자료(Natural Earth 강·호수) → 현실감 있는 지형 그림과 육지 가리개
#   땅 덮개 색은 강수량 띠(북서 건조 ↔ 남동 습윤), 높이, 경사로 정한다 (숲·농지·황토·사막·고원·설산)
import os, json, pickle
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
OUT = os.environ.get('DEM_DIR', '/tmp/dem')
dem = np.load(f'{OUT}/dem.npy')
H, W = dem.shape
S = W / 1380  # 세계 1px당 그림 px
def lon_of(x): return (x / S - 40) / 55 + 100
def lat_of(y): return 42.5 - (y / S - 40) / 55
def to_px(lon, lat): return ((((lon - 100) * 55) + 40) * S, (((42.5 - lat) * 55) + 40) * S)
LON = lon_of(np.arange(W) + 0.5)[None, :].repeat(H, 0)
LAT = lat_of(np.arange(H) + 0.5)[:, None].repeat(W, 1)
rs = np.random.default_rng(7)

def blur(a, r):  # float 배열 가우스 흐림 (Pillow, 0~1 범위로 바꿔서)
    lo, hi = float(a.min()), float(a.max())
    im = Image.fromarray(((a - lo) / (hi - lo + 1e-9) * 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255 * (hi - lo) + lo
def noise(scale, seed):
    r = np.random.default_rng(seed).random((max(2, int(H / scale)), max(2, int(W / scale)))).astype(np.float32)
    return np.asarray(Image.fromarray(r, 'F').resize((W, H), Image.BICUBIC))
def fbm(seed):
    return (noise(160, seed) * 0.45 + noise(50, seed + 1) * 0.3 + noise(16, seed + 2) * 0.17 + noise(5, seed + 3) * 0.08)

# --- 바다·육지
sea = dem <= 0.5
land_img = Image.fromarray((~sea * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
land = np.asarray(land_img) > 127
_s = Image.fromarray(((~land) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(11)).filter(ImageFilter.MaxFilter(11))
land = np.asarray(_s) < 128  # 바다로 찍힌 좁은 강바닥은 땅으로

# --- 음영
d = np.where(land, dem, 0).astype(np.float32)
gy, gx = np.gradient(d, 1000.0 / S * 2)
slope_deg = np.degrees(np.arctan(np.hypot(gx, gy)))
def shade(az, alt, z):
    az, alt = np.radians(az), np.radians(alt)
    sl = np.arctan(z * np.hypot(gx, gy)); asp = np.arctan2(-gx, gy)
    return np.clip(np.sin(alt) * np.cos(sl) + np.cos(alt) * np.sin(sl) * np.cos(az - asp), 0, 1)
hs = 0.5 * shade(315, 38, 3.2) + 0.3 * shade(280, 48, 3.2) + 0.2 * shade(350, 55, 2.5)
flat = np.sin(np.radians(42))  # 평지의 밝기
hs = hs / flat  # 평지 = 1

# --- 강수량 띠: 400mm 선(대흥안령–장자커우–란저우–티베트 동쪽)을 기준으로
iso = 33.5 + (LON - 100) * 0.62 + (fbm(11) - 0.5) * 2.2
wet = np.clip((iso - LAT) / 9 + 0.35, 0, 1.2)             # 0 건조 → 1 습윤
wet -= np.clip((d - 3000) / 3000, 0, 0.6)                 # 고원은 더 메마르게
south = np.clip((33.5 - LAT) / 6, 0, 1)                   # 진령·회수 남쪽: 논·상록수
n1 = fbm(21); n2 = fbm(31)

# --- 바탕 색 (평지 기준)
def C(*c): return np.array(c, np.float32)
desert, steppe, loess = C(222, 204, 160), C(206, 196, 148), C(214, 190, 140)
farm_n, farm_s = C(206, 204, 158), C(176, 194, 140)
forest_n, forest_s = C(128, 148, 102), C(96, 130, 88)
alpine, rock, snow = C(176, 164, 132), C(150, 140, 128), C(246, 246, 244)
def mix(a, b, t): t = np.clip(t, 0, 1)[..., None]; return a * (1 - t) + b * t
col = mix(desert, steppe, (wet - 0.05) / 0.3)
col = mix(col, loess, np.clip((wet - 0.3) / 0.25, 0, 1) * np.clip((d - 700) / 500, 0, 1) * (1 - south))  # 황토 고원
farm = mix(farm_n, farm_s, south)
col = mix(col, farm, (wet - 0.45) / 0.3 * (1 - np.clip((d - 1400) / 800, 0, 1)))
# 숲: 습윤한 땅의 산비탈 (경사 + 높이 + 무늬)
forest = mix(forest_n, forest_s, south)
ftend = np.clip((slope_deg - 4) / 10, 0, 1) * 0.7 + np.clip((d - 500) / 1200, 0, 1) * 0.5 + (n1 - 0.5) * 0.6
col = mix(col, forest, np.clip(ftend, 0, 1) * np.clip((wet - 0.4) / 0.3, 0, 1) * (1 - np.clip((d - 3600) / 500, 0, 1)))
# 고원 초지·바위, 눈
col = mix(col, alpine, (d - 3300) / 700)
col = mix(col, rock, np.clip((d - 4300) / 600, 0, 1) * np.clip(slope_deg / 15, 0, 1))
snowline = 5000 - (LAT - 28) * 60 + (n2 - 0.5) * 500
col = mix(col, snow, (d - snowline) / 400 + np.clip(slope_deg - 25, 0, 20) / 60 * (d > snowline - 600))
# 농지·풀의 얼룩
col *= (0.94 + (n2 - 0.5) * 0.14 + (noise(3, 41) - 0.5) * 0.05)[..., None]

# --- 음영 곱하기 (산은 뚜렷, 평지는 그대로) + 해발 낮은 곳 살짝 밝게
img = col * np.clip(0.45 + 0.55 * hs, 0.25, 1.25)[..., None]
img += (np.clip(1 - d / 200, 0, 1) * 6)[..., None]

# --- 바다: 얕은 대륙붕은 옥빛, 깊으면 남색 + 해안 띠
depth = np.clip(-dem, 0, 5000)
shelf = np.clip(depth / 120, 0, 1)
seacol = mix(C(150, 186, 184), C(112, 152, 168), shelf)
seacol = mix(seacol, C(70, 104, 136), np.clip((depth - 200) / 3000, 0, 1))
coast = np.asarray(land_img.filter(ImageFilter.GaussianBlur(6 * S))).astype(np.float32) / 255
seacol = seacol * (1 - 0.18 * coast[..., None]) + C(236, 232, 214) * (0.18 * np.clip(coast * 3, 0, 1) * (1 - coast))[..., None]
img = np.where(land[..., None], img, seacol)

# --- 물: 크게 그려 줄여서 매끄럽게 (2배 그리기)
SS = 2
wat = Image.new('L', (W * SS, H * SS), 0); dw = ImageDraw.Draw(wat)
near = Image.new('L', (W, H), 0); dn = ImageDraw.Draw(near)
def chaikin(p, n=2):
    for _ in range(n):
        if len(p) < 3: return p
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            q += [(0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]), (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1])]
        q.append(p[-1]); p = q
    return p
def stroke(pts, w):
    pts = [(x * SS, y * SS) for x, y in pts]
    dw.line(pts, fill=255, width=max(1, int(round(w * SS))), joint='curve')
    r = w * SS / 2
    for x, y in (pts[0], pts[-1]): dw.ellipse([x - r, y - r, x + r, y + r], fill=255)
def lines(geom):
    cs = geom['coordinates']
    return cs if geom['type'] == 'MultiLineString' else [cs]
# 1) 큰 강: Natural Earth (지금의 물길과 거의 같은 큰 줄기)
WID = {1: 4.6, 2: 4.0, 3: 4.2, 4: 3.0, 5: 2.6, 6: 2.4, 7: 2.0, 8: 1.7, 9: 1.4, 10: 1.2}
rv = json.load(open(f'{OUT}/ne_10m_rivers_lake_centerlines.json'))
for f in rv['features']:
    g = f['geometry']; sr = int(f['properties'].get('scalerank') or 10)
    if not g or sr > 9: continue
    for ln in lines(g):
        pts = [to_px(lo, la) for lo, la in ln]
        if not any(0 <= x < W and 0 <= y < H for x, y in pts): continue
        w = WID.get(sr, 1.2) * S * 0.62
        stroke(chaikin(pts, 2), w)
        dn.line(pts, fill=255, width=int(14 * S))
# 2) 작은 물길: 고도에서 계산한 흐름 (큰 강 가까이는 빼고, 이어진 사슬로 묶어 매끄럽게)
fl = pickle.load(open(f'{OUT}/flow.pkl', 'rb'))
rec, acc, FW, FF, fsea = fl['rec'], fl['acc'], fl['W'], fl['F'], fl['sea']
near_a = (np.asarray(near) > 0) | (d < 120)  # 큰 강 곁과 낮은 들판(계산이 부정확)은 작은 물길을 그리지 않는다
THR = 260
isriv = (acc >= THR) & ~fsea & (rec >= 0)
ups = np.bincount(rec[isriv & (rec >= 0)], minlength=len(rec))  # 상류 갈래 수
def ctr(i):
    y, x = divmod(int(i), FW); return ((x + 0.5) * FF, (y + 0.5) * FF)
# 갈래 머리와 합류점에서 시작해, 다음 합류점(또는 바다)까지를 한 줄로
starts = np.nonzero(isriv & ((ups == 0) | (ups > 1)))[0]
for h0 in starts:
    i = h0; seg = [ctr(i)]; a_last = acc[i]
    while True:
        r = rec[i]
        if r < 0 or fsea[r]: break
        seg.append(ctr(r)); a_last = acc[r]
        if ups[r] > 1: break
        i = r
    if len(seg) < 4 and ups[h0] == 0: continue  # 짧은 토막은 버린다
    pts = chaikin(seg, 3)
    w = (0.8 + 0.7 * np.log10(a_last / THR)) * S * 0.62
    run = []
    for p in pts:
        if near_a[min(H - 1, int(p[1])), min(W - 1, int(p[0]))]:
            if len(run) > 1 and np.hypot(run[-1][0] - run[0][0], run[-1][1] - run[0][1]) > 14 * S: stroke(run, w)
            run = []
        else: run.append(p)
    if len(run) > 1 and np.hypot(run[-1][0] - run[0][0], run[-1][1] - run[0][1]) > 14 * S: stroke(run, w)
# 3) 호수 (지금의 댐 호수·명나라 때 생긴 홍택호는 뺀다)
lk = json.load(open(f'{OUT}/ne_10m_lakes.json'))
SKIP = ('Shuiku', 'Reservoir', 'Dam', 'Hongze')
lakes = Image.new('L', (W * SS, H * SS), 0); dl = ImageDraw.Draw(lakes)
for f in lk['features']:
    g = f['geometry']; nm = f['properties'].get('name') or ''
    if not g or any(k in nm for k in SKIP): continue
    polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for poly in polys:
        pts = [(x * SS, y * SS) for x, y in (to_px(lo, la) for lo, la in poly[0])]
        if not any(0 <= x < W * SS and 0 <= y < H * SS for x, y in pts): continue
        dl.polygon(pts, fill=255)
wat = np.asarray(wat.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
lak = np.asarray(lakes.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
wat = np.clip(wat, 0, 1) * land
lak = np.clip(lak, 0, 1) * land
riverc, lakec = C(62, 106, 134), C(120, 160, 172)
img = img * (1 - 0.9 * wat[..., None]) + riverc * (0.9 * wat[..., None])
lake_edge = np.clip(blur(lak, 2.5) - lak, 0, 1)
img = img * (1 - lak[..., None]) + mix(lakec, C(96, 136, 156), blur(lak, 6))[..., :] * lak[..., None]
img *= (1 - 0.35 * lake_edge)[..., None]

# 종이빛으로 아주 조금
img = img * 0.9 + C(239, 228, 204) * 0.1
out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
out.save(f'{OUT}/terrain.jpg', quality=88)
Image.fromarray((land * 255).astype(np.uint8)).resize((W // 2, H // 2), Image.BILINEAR).save(f'{OUT}/land.png')
out.resize((W // 4, H // 4), Image.LANCZOS).save(f'{OUT}/preview.png')
out.crop((int(W * 0.42), int(H * 0.25), int(W * 0.42) + 900, int(H * 0.25) + 600)).save(f'{OUT}/crop.png')
print('ok')
