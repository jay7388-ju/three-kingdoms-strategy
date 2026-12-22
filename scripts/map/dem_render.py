# 고도 → 현실감 있는 지형 그림 (음영 + 높이별 색) + 육지 가리개
import os
OUT = os.environ.get('DEM_DIR', '/tmp/dem')
import numpy as np
from PIL import Image, ImageFilter
dem = np.load(f'{OUT}/dem.npy')
H, W = dem.shape
sea = dem <= 0.5
# 작은 노이즈 섬·호수 정리: 가리개를 살짝 흐렸다가 다시 자른다
land_img = Image.fromarray(((~sea) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
land = np.asarray(land_img) > 127
# 바다로 찍힌 좁은 강바닥은 땅으로 (열림 연산)
_s = Image.fromarray(((~land) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(11)).filter(ImageFilter.MaxFilter(11))
land = np.asarray(_s) < 128
land_img = Image.fromarray((land * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
# 음영 (여러 방향, 북서쪽 빛 위주)
d = np.where(land, dem, 0).astype(np.float32)
cell = 1000.0  # 픽셀당 약 1km
gy, gx = np.gradient(d, cell)
def shade(az, alt, z):
    az, alt = np.radians(az), np.radians(alt)
    slope = np.arctan(z * np.hypot(gx, gy)); aspect = np.arctan2(-gx, gy)
    return np.clip(np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect), 0, 1)
hs = 0.55 * shade(315, 40, 3) + 0.25 * shade(270, 45, 3) + 0.2 * shade(360, 50, 3)
hs = np.asarray(Image.fromarray((hs * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32) / 255
# 높이별 색 (평야는 연한 초록빛 황토, 고원은 황토·갈색, 높은 산은 회백)
stops = [(-50, (150, 176, 170)), (0, (182, 190, 150)), (150, (196, 200, 152)), (500, (210, 198, 150)), (1200, (196, 170, 122)),
         (2500, (170, 142, 104)), (4000, (158, 146, 132)), (5200, (222, 220, 214)), (7000, (245, 245, 242))]
hgt = np.clip(d, -50, 7000)
col = np.zeros((H, W, 3), np.float32)
for (h0, c0), (h1, c1) in zip(stops, stops[1:]):
    m = (hgt >= h0) & (hgt <= h1)
    t = ((hgt - h0) / (h1 - h0))[m][:, None]
    col[m] = np.array(c0) * (1 - t) + np.array(c1) * t
# 바다: 깊을수록 진한 청회색
depth = np.clip(-dem, 0, 4000) / 4000
seacol = np.stack([150 - 55 * depth, 176 - 50 * depth, 174 - 35 * depth], -1)
# 음영 곱하기 (평야는 거의 그대로, 산은 뚜렷하게)
shade_mul = 0.62 + 0.55 * hs
img = np.where(land[..., None], col * shade_mul[..., None], seacol)
# 종이빛으로 조금 섞어 수묵 지도와 어울리게
paper = np.array([239, 227, 200], np.float32)
img = img * 0.82 + paper * 0.18
# 해안 그림자 (바다 쪽으로 번지는 먹빛)
coast = np.asarray(land_img.filter(ImageFilter.GaussianBlur(5))).astype(np.float32) / 255
img = np.where(land[..., None], img, img * (1 - 0.22 * coast[..., None]))
out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
# 실제 물길: 흐름 누적이 큰 칸을 하류 칸과 잇는다 (큰 강일수록 굵게)
import pickle
from PIL import ImageDraw
fl = pickle.load(open(f'{OUT}/flow.pkl', 'rb'))
rec, acc, FW, FF, fsea = fl['rec'], fl['acc'], fl['W'], fl['F'], fl['sea']
THR = 900
riv = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(riv)
idx = np.nonzero((acc >= THR) & ~fsea & (rec >= 0))[0]
def ctr(i):
    y, x = divmod(int(i), FW); return ((x + 0.5) * FF, (y + 0.5) * FF)
for i in idx:
    a, b = ctr(i), ctr(rec[i])
    w = 1.6 + 2.4 * np.log10(acc[i] / THR)
    dr.line([a, b], fill=255, width=max(2, int(round(w))))
    r = w / 2; dr.ellipse([b[0] - r, b[1] - r, b[0] + r, b[1] + r], fill=255)
riv = riv.filter(ImageFilter.GaussianBlur(1.1))
ra = np.asarray(riv).astype(np.float32)[..., None] / 255
o = np.asarray(out).astype(np.float32)
o = o * (1 - 0.85 * ra) + np.array([78, 118, 140], np.float32) * 0.85 * ra
out = Image.fromarray(np.clip(o, 0, 255).astype(np.uint8))
out.save(f'{OUT}/terrain.jpg', quality=86)
Image.fromarray((land * 255).astype(np.uint8)).resize((W // 2, H // 2), Image.BILINEAR).save(f'{OUT}/land.png')
out.resize((W // 4, H // 4)).save(f'{OUT}/preview.png')
print('ok')
