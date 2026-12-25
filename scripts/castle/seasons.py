"""성 안 그림(public/castle/city.webp)에서 가을(city-autumn.webp)과 겨울(city-winter.webp) 그림을 만든다.
가을: 논은 익은 벼 색, 풀은 마른 풀, 나무는 단풍 (소나무만 푸르게 둔다).
겨울: 풀과 논은 눈밭으로, 나무는 눈 얹힌 어두운 가지로, 기와·흙길에는 눈을 얹는다.
실행: pip install pillow numpy scipy 뒤 저장소 맨 위에서 python3 scripts/castle/seasons.py
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter as blur

SRC, OUT = 'public/castle/city.webp', 'public/castle/city-{}.webp'
im = Image.open(SRC).convert('RGB')
W, H = im.size
a = np.asarray(im).astype(np.float32) / 255
mx, mn = a.max(2), a.min(2)
sat = (mx - mn) / np.maximum(mx, 1e-3)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
d = np.maximum(mx - mn, 1e-3)
hue = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
L = a @ np.array([.3, .59, .11], np.float32)


def ramp(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def area(*polys, soft=2.0):
    m = Image.new('L', (W, H))
    for p in polys:
        ImageDraw.Draw(m).polygon(p, fill=255)
    return blur(np.asarray(m).astype(np.float32) / 255, soft)


def noise(*sizes, seed=7):
    rng = np.random.default_rng(seed)
    n = sum(blur(rng.standard_normal((H, W)), s) * s for s in sizes)
    return ((n - n.mean()) / n.std()).astype(np.float32)


def save(img, season):
    Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT.format(season), quality=88, method=6)


# 시장 천막은 초록이어도 천이다
tents = area([(1008, 200), (1100, 200), (1200, 230), (1200, 345), (1100, 345), (1090, 425), (895, 395), (890, 340), (935, 296), (962, 262)])
# 어둡지만 지붕이 아닌 곳: 성문 안, 성 밖 그늘, 가마 연기
dark = area([(565, 670), (640, 670), (640, 745), (565, 745)], [(310, 210), (356, 210), (356, 250), (310, 250)],
            [(1165, 770), (1248, 590), (1248, 832), (1150, 832)], [(925, 395), (1010, 395), (1000, 470), (925, 480)], [(894, 120), (936, 120), (936, 152), (894, 152)],
            [(728, 675), (760, 672), (815, 730), (815, 815), (725, 815)], [(505, 615), (548, 640), (548, 740), (505, 740)],
            [(0, 372), (255, 238), (300, 235), (300, 262), (75, 385), (75, 425), (0, 425)], [(345, 178), (560, 78), (570, 105), (500, 150), (440, 170), (400, 205), (350, 215)],
            [(110, 190), (190, 190), (190, 225), (110, 225)],
            [(400, 610), (470, 610), (450, 690), (400, 690)])
paddies = area([(236, 30), (285, 16), (330, 24), (285, 46)], [(165, 72), (195, 56), (240, 66), (205, 90)], soft=1)
# 논밭과 강둑: 노란 논까지 모두 눈밭
fields = area([(0, 0), (500, 0), (440, 40), (360, 70), (270, 130), (185, 165), (100, 185), (0, 230)])
ginkgo = area([(552, 78), (592, 78), (592, 116), (552, 116)], [(622, 144), (655, 144), (655, 168), (622, 168)],
              [(928, 240), (974, 240), (974, 290), (928, 290)], [(804, 360), (876, 360), (876, 425), (804, 425)],
              [(1164, 228), (1210, 228), (1210, 268), (1164, 268)], [(1164, 480), (1222, 480), (1222, 560), (1164, 560)])

green = ramp(hue, 46, 58) * (1 - ramp(hue, 165, 185)) * ramp(sat, .14, .27)
yellow = ramp(hue, 30, 38) * (1 - ramp(hue, 75, 90)) * ramp(sat, .42, .58)
veg = np.maximum(green * (1 - tents), yellow * np.maximum(ginkgo, fields))
veg = np.maximum(veg, fields * ramp(sat, .10, .2) * ramp(L, .38, .5) * (1 - ramp(hue, 172, 186)) * ramp(hue, 38, 46))
veg = np.maximum(veg, paddies)
veg = np.clip(blur(veg, .8) * 1.25, 0, 1)

detail = L - blur(L, 6)
flat = ramp(blur(L, 5), .36, .47)[..., None]          # 밝은 풀밭인가, 어두운 나무인가

# ---- 가을 ----
pines = area([(500, 98), (556, 98), (556, 158), (500, 158)], [(630, 332), (694, 332), (694, 396), (630, 396)],
             [(510, 412), (586, 412), (586, 500), (510, 500)], [(972, 130), (1034, 130), (1034, 192), (972, 192)], soft=4)
willows = area([(322, 580), (412, 580), (412, 690), (322, 690)], [(72, 244), (136, 244), (136, 306), (72, 306)], [(8, 174), (56, 174), (56, 228), (8, 228)], soft=3)
# 그늘진 풀밭: 어두워서 나무로 잡히지만 단풍이 아니라 마른 풀이다
shade = area([(476, 405), (560, 350), (592, 338), (592, 368), (500, 428), (476, 428)], [(340, 500), (440, 468), (440, 490), (345, 522)],
             [(940, 262), (985, 190), (1012, 190), (1005, 225), (962, 268)], [(355, 232), (440, 238), (440, 256), (355, 256)],
             [(1150, 800), (1190, 700), (1248, 560), (1248, 832), (1150, 832)], [(735, 790), (850, 790), (850, 812), (735, 812)],
             [(190, 780), (290, 735), (290, 765), (200, 805)], [(60, 420), (180, 465), (340, 510), (340, 524), (60, 440)], [(845, 330), (872, 330), (872, 352), (845, 352)])[..., None]


def dye(color, gain):
    """밝기 결은 그대로 두고 색만 바꾼다"""
    c = np.array(color, np.float32)
    return np.clip(L * gain, 0, 1)[..., None] * c / (c @ np.array([.3, .59, .11], np.float32))


rice = dye((.90, .72, .34), 1.06)
dry = dye((.80, .67, .40), 1.02)
leaf_n = noise(16, 30, seed=5)[..., None]
red, orange, gold = dye((.80, .27, .13), .98), dye((.90, .48, .14), 1.12), dye((.93, .72, .20), 1.25)
w = ramp(leaf_n, -.9, -.4)
leaves = red * (1 - w) + orange * w
w = ramp(leaf_n, .3, .8)
w = np.maximum(w, willows[..., None])
leaves = leaves * (1 - w) + gold * w
leaves = leaves * (1 - shade) + dry * .92 * shade
f3 = np.maximum(fields, paddies)[..., None]
mown = (rice * f3 + dry * (1 - f3)) * .88 + a * .12
fall_veg = (veg * (1 - pines) * (1 - ginkgo))[..., None]
save(a * (1 - fall_veg) + (mown * flat + leaves * (1 - flat)) * fall_veg, 'autumn')

# ---- 겨울 ----
snow_lo, snow_hi = np.array([.42, .48, .58], np.float32), np.array([.955, .97, .99], np.float32)
t = np.clip(.80 + detail * 2.0 + noise(5, 14) * .035, 0, 1)[..., None]
lawn = snow_lo + (snow_hi - snow_lo) * t
tt = ramp(L + detail * .8, .27, .52)[..., None]       # 잎의 밝은 윗면에 눈
bark = np.stack([L * 1.0 + .02, L * .95 + .02, L * .90 + .03], -1)
tree = bark * (1 - tt) + (snow_lo * .25 + snow_hi * .75) * tt
out = a * (1 - veg[..., None]) + (lawn * flat + tree * (1 - flat)) * veg[..., None]

# 기와: 푸르스름한 어두운 회색. 골은 남기고 눈을 얹는다
roof = (1 - ramp(sat, .26, .36)) * (1 - ramp(L, .40, .50)) * ramp(L, .12, .2) * ramp(b - r, -.10, -.05)
roof = np.clip(blur(roof, 2.2) * 1.6 - .5, 0, 1) * (1 - veg) * (1 - dark)
k = np.clip(roof * (.68 + noise(4, 10, seed=3) * .16 + detail * 2.2), 0, .85)[..., None]
out = out * (1 - k) + np.array([.90, .93, .97], np.float32) * k

# 흙과 돌바닥: 밝은 바닥에만 얼룩진 살짝 쌓인 눈
ground = ramp(L, .48, .62) * (1 - ramp(sat, .42, .55)) * (1 - veg) * (1 - tents)
gk = np.clip(ground * (.34 + noise(6, 18, seed=11) * .2), 0, .65)[..., None]
out = out * (1 - gk) + np.array([.93, .95, .98], np.float32) * gk

save(out, 'winter')
