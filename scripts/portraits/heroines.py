"""여자 장수 얼굴 표(작은 얼굴이 이름과 함께 칸칸이 늘어선 그림)에서 얼굴을 떼어 게임 초상화로 만든다.

    python3 scripts/portraits/heroines.py 표.png 모델폴더 [id ...]

얼굴이 100px 남짓으로 작고 목에서 잘려 있어, 네 배로 선명하게 키우고(Real-ESRGAN) 얼굴을 다듬은 뒤(GFPGAN)
이미 있는 그림 초상화의 갑옷·옷과 어두운 바탕에 얹는다. 결과는 public/portraits/<id>.webp (480×600).
표의 번호는 군데군데 어긋나 있으므로 이름과 칸 자리로만 맞춘다 (칸은 왼쪽 위부터 0).

필요한 것: pip install torch spandrel onnxruntime opencv-python-headless pillow numpy
모델폴더: RealESRGAN_x4plus.pth, GFPGANv1.4.pth, u2net_human_seg.onnx
        (각각 xinntao/Real-ESRGAN, TencentARC/GFPGAN, danielgatis/rembg 릴리스)
"""
import sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/portraits'
COL_X = [15, 141, 263, 385, 504, 624, 744, 862, 984, 1105]  # 칸 왼쪽
ROW_Y = [(132, 239), (275, 374), (409, 508)]  # 얼굴 그림의 위·아래
CELL_W = 112

# 몸: 옷 바깥 테두리(왼쪽 → 옷깃) / 옷깃 안쪽 V / 오른쪽 바깥 테두리, 목 가운데 x, 턱 y
BODIES = {
    'yuhaneul': ([(0, 402), (40, 393), (75, 398), (115, 388), (127, 384), (140, 365), (158, 337)],
                 [(166, 338), (205, 385), (250, 438), (262, 420), (275, 380)],
                 [(281, 365), (295, 392), (345, 398), (355, 402), (400, 418), (425, 440), (435, 462), (452, 468), (455, 495), (470, 560), (480, 580)], 232, 374),
    'chaewonbyeol': ([(0, 560), (20, 520), (38, 480), (40, 452), (100, 420), (140, 410), (165, 402), (185, 385), (202, 370)],
                     [(208, 380), (214, 420), (221, 454), (275, 400), (310, 360)],
                     [(318, 355), (330, 370), (345, 395), (355, 403), (395, 402), (440, 420), (480, 450)], 255, 376),
    'sunshangxiang': ([(0, 440), (30, 428), (95, 414), (107, 400), (125, 372), (130, 362)],
                      [(138, 366), (165, 400), (200, 435), (232, 460), (250, 420), (257, 402)],
                      [(262, 395), (275, 418), (310, 430), (345, 432), (375, 450), (400, 475), (420, 505), (435, 540), (470, 600)], 215, 398),
    'jieunseo': ([(0, 600), (20, 540), (45, 495), (80, 460), (130, 432), (165, 410), (185, 385), (205, 367)],
                 [(212, 385), (218, 420), (229, 446), (290, 395), (316, 362)],
                 [(323, 340), (330, 345), (365, 390), (420, 410), (460, 435), (480, 455)], 258, 376),
    'daqiao': ([(0, 530), (20, 490), (45, 462), (90, 440), (150, 418), (170, 395), (185, 375)],
               [(195, 390), (210, 430), (237, 476), (270, 440), (290, 410), (301, 375)],
               [(306, 366), (325, 385), (345, 410), (400, 432), (445, 455), (470, 485), (480, 500)], 248, 384),
    'xiaoqiao': ([(0, 480), (40, 455), (100, 430), (118, 410), (135, 385), (150, 370)],
                 [(163, 385), (200, 430), (243, 480), (255, 460), (265, 430), (268, 388)],
                 [(275, 382), (290, 400), (320, 425), (370, 445), (405, 470), (425, 510), (445, 555), (465, 600)], 218, 386),
    'diaochan': ([(45, 600), (60, 550), (80, 520), (110, 500), (165, 470), (195, 445), (220, 422)],
                 [(226, 435), (228, 470), (232, 513), (270, 470), (310, 430), (343, 390)],
                 [(352, 385), (375, 415), (395, 440), (440, 465), (480, 485)], 275, 402),
}

CLOTH_HUE = {'yuhaneul': 215, 'chaewonbyeol': 215, 'daqiao': 215, 'diaochan': 300}  # 옷감 색의 각도 (나머지는 붉은 5도)

# [id, 표의 칸, 턱 x·y, 목 x (네 배로 키운 칸 기준 픽셀), 몸, 옷 색 돌리기(도), 옷 채도]
FACES = [
    ('yuhaneul', 4, 183, 376, 225, 'yuhaneul', 0, 1),
    ('chaewonbyeol', 7, 190, 376, 232, 'chaewonbyeol', 0, 1),
    ('jieunseo', 2, 172, 374, 215, 'jieunseo', 0, 1),
    ('minseoyun', 3, 192, 375, 238, 'sunshangxiang', 0, 1),
    ('daeuna', 5, 237, 372, 212, 'yuhaneul', 145, 1),
    ('yerinji', 6, 189, 372, 238, 'yuhaneul', 40, 0.9),
    ('nayeonu', 8, 181, 379, 221, 'diaochan', 0, 1),
    ('jisubin', 9, 180, 375, 222, 'chaewonbyeol', -75, 1.1),
    ('soyeona', 10, 205, 356, 238, 'daqiao', -60, 1),
    ('hyerinji', 11, 194, 352, 221, 'chaewonbyeol', 180, 1.1),
    ('minchaerin', 12, 224, 355, 237, 'xiaoqiao', 0, 1),
    ('yujua', 13, 208, 358, 245, 'sunshangxiang', -65, 0.42),
    ('subina', 14, 201, 355, 234, 'chaewonbyeol', 130, 1.3),
    ('dahyeonseo', 15, 200, 355, 236, 'yuhaneul', -60, 0.9),
    ('haeunbi', 16, 194, 355, 238, 'daqiao', 0, 1),
    ('jiyuna', 17, 185, 346, 221, 'sunshangxiang', 130, 0.35),
    ('seeuna', 18, 210, 355, 244, 'xiaoqiao', 32, 0.7),
    ('gaeunseo', 19, 189, 358, 232, 'chaewonbyeol', 55, 1.1),
    ('chaeyujin', 20, 188, 355, 221, 'diaochan', -115, 0.8),
    ('nahyeonji', 21, 202, 352, 222, 'sunshangxiang', -150, 0.42),
]

# 네 배로 키운 칸에서 왼눈·오른눈·코끝·왼쪽 입꼬리·오른쪽 입꼬리 (얼굴 찾는 도구 MTCNN으로 잰 값)
POINTS = {
    'yuhaneul': [(148, 230), (228, 236), (166, 284), (145, 321), (211, 326)],
    'chaewonbyeol': [(149, 230), (232, 234), (175, 283), (157, 320), (217, 323)],
    'jieunseo': [(153, 212), (237, 232), (169, 278), (140, 311), (207, 327)],
    'minseoyun': [(151, 236), (231, 236), (173, 287), (153, 325), (220, 326)],
    'daeuna': [(195, 233), (273, 231), (246, 288), (205, 322), (266, 321)],
    'yerinji': [(137, 227), (219, 230), (161, 285), (142, 320), (214, 321)],
    'nayeonu': [(128, 239), (212, 233), (153, 291), (138, 327), (209, 322)],
    'jisubin': [(131, 231), (216, 240), (156, 291), (131, 320), (203, 327)],
    'soyeona': [(170, 207), (251, 226), (188, 265), (156, 294), (220, 311)],
    'hyerinji': [(161, 210), (240, 222), (180, 266), (151, 299), (219, 306)],
    'minchaerin': [(175, 215), (256, 212), (212, 267), (187, 303), (249, 300)],
    'yujua': [(163, 216), (246, 221), (188, 271), (167, 304), (236, 307)],
    'subina': [(165, 210), (246, 222), (190, 264), (159, 298), (225, 308)],
    'dahyeonseo': [(161, 212), (241, 225), (184, 270), (158, 304), (223, 311)],
    'haeunbi': [(157, 215), (238, 229), (178, 270), (148, 299), (213, 314)],
    'jiyuna': [(149, 200), (230, 218), (168, 260), (140, 289), (204, 302)],
    'seeuna': [(165, 218), (249, 225), (188, 272), (163, 306), (234, 311)],
    'gaeunseo': [(141, 220), (223, 228), (160, 274), (135, 307), (207, 314)],
    'chaeyujin': [(158, 216), (242, 236), (172, 281), (144, 317), (206, 333)],
    'nahyeonji': [(161, 225), (244, 231), (187, 279), (162, 313), (232, 317)],
}
# GFPGAN이 배운 얼굴 자리 (512×512)
FFHQ = [(192.98, 239.95), (318.90, 240.19), (256.63, 314.02), (201.26, 371.41), (313.09, 371.15)]


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


def poly(points, soft=0.8):
    im = Image.new('L', (1920, 2400))
    ImageDraw.Draw(im).polygon([(x * 4, y * 4) for x, y in points], fill=255)
    return blur(np.asarray(im.resize((480, 600), Image.Resampling.BOX)).astype(np.float32) / 255, soft)


def cutout(rgb, seg, chin_x, chin_y, neck_x):
    """흰 바탕에서 머리를 떼어 낸다. 머리카락 가장자리는 흰빛을 빼 어두운 바탕에서도 테가 남지 않게 한다"""
    h, w = rgb.shape[:2]
    x = cv2.resize(rgb, (320, 320), interpolation=cv2.INTER_AREA)
    x = (x / x.max() - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    m = seg.run(None, {seg.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0, 0]
    m = cv2.resize((m - m.min()) / (m.max() - m.min()), (w, h))
    near = cv2.dilate((m > 0.5).astype(np.uint8), np.ones((3, 3)), iterations=9)
    core = cv2.erode((m > 0.8).astype(np.uint8), np.ones((3, 3)), iterations=7)
    low = rgb.min(2)
    hair = np.median(low[(core > 0) & (np.arange(h)[:, None] < chin_y - 210)]) if core.any() else 60
    hi = 226.0 if hair > 110 else 196.0
    lo = min(185.0, max(95.0, hair + 25))
    a = np.clip((hi - low) / (hi - lo), 0, 1)
    # 얼굴과 목의 밝은 살은 바탕이 아니다: 그 밖에서 바깥과 이어진 밝은 곳만 바탕으로 본다
    yy, xx = np.mgrid[0:h, 0:w]
    a[np.hypot((xx - chin_x) / 72, (yy - chin_y + 86) / 86) < 1] = 1
    a[(np.abs(xx - neck_x) < 60) & (yy > chin_y - 30)] = 1
    n, lab = cv2.connectedComponents((a < 0.5).astype(np.uint8))
    edge = set(np.unique(np.r_[lab[0], lab[:, 0], lab[:, -1]])) - {0}
    out = cv2.dilate(np.isin(lab, list(edge)).astype(np.uint8), np.ones((3, 3)), iterations=4)
    a = np.where((out == 0) & (near > 0), 1, a) * near
    # 흰 셔츠: 턱 아래의 무채색 밝은 곳
    shirt = (np.abs(xx - neck_x) < 100) & (yy > chin_y + 8) & (low > 150) & (rgb.max(2) - low < 26)
    a = a * (1 - blur(cv2.dilate(shirt.astype(np.uint8), np.ones((5, 5))).astype(np.float32), 1.2))
    # 표의 번호·화살표 조각은 버리고 가장 큰 덩어리만 남긴다
    n, lab, stat, _ = cv2.connectedComponentsWithStats((a > 0.08).astype(np.uint8))
    a = a * (lab == 1 + stat[1:, cv2.CC_STAT_AREA].argmax())
    a = np.clip(a, 0, 1).astype(np.float32)
    f = (rgb - (1 - a[..., None]) * 245) / np.maximum(a[..., None], 0.15)
    return np.where(a[..., None] < 0.995, np.clip(f, 0, 255), rgb).astype(np.float32), a


def refine(small, big, points, restore):
    """눈·입이 뭉개지지 않게 원본 칸의 얼굴을 다듬어 키운 그림 위에 얹는다. 살빛과 밝기는 원본을 따른다"""
    M, _ = cv2.estimateAffinePartial2D(np.float32(points), np.float32(FFHQ), method=cv2.LMEDS)
    soft = cv2.resize(small, (big.shape[1], big.shape[0]), interpolation=cv2.INTER_CUBIC).astype(np.float32)
    face = cv2.warpAffine(soft, M, (512, 512), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0, 255)
    new = restore(face)
    new += blur(face, 14) - blur(new, 14)
    edge = np.zeros((512, 512), np.float32)
    edge[36:-36, 36:-36] = 1
    size = (big.shape[1], big.shape[0])
    back = cv2.warpAffine(new, M, size, flags=cv2.INTER_AREA | cv2.WARP_INVERSE_MAP)
    m = cv2.warpAffine(blur(edge, 14), M, size, flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)[..., None]
    return (big * (1 - m) + back * m).clip(0, 255)


def backdrop(im, person):
    """그림 초상화에서 사람을 지우고 어두운 갈색 바탕만 남긴다"""
    keep = 1 - cv2.dilate(person, np.ones((3, 3)), iterations=14)
    num, den = np.zeros_like(im), np.zeros(im.shape[:2], np.float32)
    for s, k in ((30, 1.0), (90, 0.02), (260, 0.0005)):
        num += blur(im * keep[..., None], s) * k
        den += blur(keep, s) * k
    bg = num / den[..., None]
    n = np.random.default_rng(7).normal(0, 1, im.shape[:2]).astype(np.float32)
    tex = sum(blur(n, s) * s * k for s, k in ((1.2, 1.5), (9, 3), (28, 5)))
    return bg + tex[..., None] * [1, 0.88, 0.7]


def shift(im, deg, sat, hue):
    """옷감 색만 바꾼다. 흰 속깃·가죽·쇠는 그대로 둔다 (hue는 옷감 색의 가운데 각도)"""
    if deg == 0 and sat == 1:
        return im
    hls = cv2.cvtColor(im.clip(0, 255) / 255, cv2.COLOR_RGB2HLS)
    off = np.abs((hls[..., 0] - hue + 180) % 360 - 180)
    w = blur((1 - smooth(off, 26, 60)).astype(np.float32), 1.2)[..., None]
    hls[..., 0] = (hls[..., 0] + deg) % 360
    hls[..., 2] *= sat
    return im * (1 - w) + cv2.cvtColor(hls, cv2.COLOR_HLS2RGB) * 255 * w


def original(pid):
    """몸을 빌려 올 그림. 이 도구가 얼굴을 바꾸는 장수는 바꾸기 전 그림을 bodies에 따로 둔다"""
    kept = Path(__file__).parent / f'bodies/{pid}.webp'
    return np.asarray(Image.open(kept if kept.exists() else OUT / f'{pid}.webp').convert('RGB')).astype(np.float32)


def main(sheet, models, *only):
    import onnxruntime
    import torch
    from spandrel import ModelLoader
    def load(name):
        net = ModelLoader().load_from_file(f'{models}/{name}').eval()

        def run(a):
            with torch.no_grad():
                t = torch.from_numpy(a.astype(np.float32)).permute(2, 0, 1)[None] / 255
                return (net(t)[0].clamp(0, 1).permute(1, 2, 0).numpy() * 255).astype(np.float32)
        return run
    up, restore = load('RealESRGAN_x4plus.pth'), load('GFPGANv1.4.pth')
    seg = onnxruntime.InferenceSession(f'{models}/u2net_human_seg.onnx')
    src = Image.open(sheet).convert('RGB')
    yy, xx = np.mgrid[0:600, 0:480].astype(np.float32)
    for pid, cell, cx, cy, nx, body, deg, sat in FACES:
        if only and pid not in only:
            continue
        x, (y0, y1) = COL_X[cell % 10], ROW_Y[cell // 10]
        small = np.asarray(src.crop((x, y0, x + CELL_W, y1)))
        big = refine(small, up(small), POINTS[pid], restore)
        fg, a = cutout(big, seg, cx, cy, nx)
        h, w = a.shape

        left, vee, right, neck_x, chin_y = BODIES[body]
        im = original(body)
        cloth = poly(left + vee + right + [(480, 600), (0, 600)])
        s = 0.94
        # 목을 옷깃 가운데에 맞춘다. 뒤집었을 때 얼굴이 그림 가운데에 더 가까우면 뒤집는다
        if abs(neck_x + (nx - cx) * s - 240) < abs(neck_x + (cx - nx) * s - 240):
            fg, a, cx, nx = fg[:, ::-1].copy(), a[:, ::-1].copy(), w - 1 - cx, w - 1 - nx
        chin_y -= 10
        # 표에서 잘린 머리카락 끝은 아래로 늘여 어깨 뒤로 흘러내리게 한다
        v = (yy - chin_y) / s + cy
        end = h - 34
        v = np.where(v > end, end + (v - end) * 0.3, v).astype(np.float32)
        u = ((xx - neck_x) / s + nx).astype(np.float32)
        fg = cv2.remap(fg, u, np.minimum(v, h - 3), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        a = cv2.remap(a, u, v, cv2.INTER_LINEAR)
        strand = blur(np.random.default_rng(cell).normal(0, 1, (1, 480)).astype(np.float32), 3)[0] * 4
        a *= 1 - smooth(v + strand * 2, end + 4, h - 6)

        # 따뜻한 등불빛: 살짝 어둡고 누렇게, 오른쪽 아래로 갈수록 그늘
        fg = 255 * (fg / 255) ** 1.18 * [0.97, 0.89, 0.79]
        fg *= (1 - 0.2 * smooth(xx, 230, 420) - 0.22 * smooth(yy, chin_y - 5, chin_y + 60))[..., None]

        person = np.maximum(cloth, poly([(60, 0), (420, 0), (420, 480), (60, 480)], 1))
        out = backdrop(im, person)
        # 옷깃 사이로 보이는 목: 원래 그림의 목을 새 얼굴의 살빛으로
        neck = poly([left[-1]] + vee + [right[0]], 1)
        probe = (a > 0.98) & (np.abs(xx - neck_x) < 22) & (yy > chin_y + 12) & (yy < chin_y + 34)
        ref = (neck > 0.98) & (yy > chin_y + 20)
        if probe.any() and ref.any():
            tone = np.median(fg[probe], 0) / np.median(im[ref], 0)
        else:
            tone = np.ones(3)
        n = neck[..., None]
        out = out * (1 - n) + im * tone * n
        out = out * (1 - a[..., None]) + fg * a[..., None]
        # 옷이 머리카락 앞에 온다. 옷깃 둘레에 옅은 그늘
        shade = blur(cloth, 7) * (1 - cloth) * 0.45
        out *= 1 - shade[..., None]
        c = cloth[..., None]
        out = out * (1 - c) + shift(im, deg, sat, CLOTH_HUE.get(body, 5)) * c
        # 턱은 옷깃보다 앞에 온다
        fx = neck_x + (cx - nx) * s
        jaw = np.hypot((xx - fx) / 74, (yy - chin_y + 80) / 83)
        c = ((1 - smooth(jaw, 0.95, 1.0)) * a)[..., None]
        out = out * (1 - c) + fg * c
        Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(OUT / f'{pid}.webp', quality=86, method=6)
        print(OUT / f'{pid}.webp', flush=True)


if __name__ == '__main__':
    main(*sys.argv[1:])
