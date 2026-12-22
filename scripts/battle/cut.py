"""전장 그림 세 장(땅, 지형물 모음, 강물)을 게임용으로 다듬는다.

    python3 scripts/battle/cut.py ground.png props.png water.png

- 땅: 생성기 표시(별)를 옆 풀밭으로 덮고 public/battle/ground.webp로 저장
- 강물: 한쪽만 밝거나 모래가 비치는 얼룩을 고르게 펴서 water.webp로 저장
- 지형물: 자홍색 배경을 지우고, 마름모꼴 바닥 가장자리를 녹이고, 논은 네모로 펴서
  public/battle/props.webp 한 장에 모은다. 자리 표를 출력하니 src/render/fieldPack.ts에 옮긴다
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[2] / 'public/battle'
# 4열 3행의 이름. None은 쓰지 않는 칸 (언덕·다리는 마름모가 드러나 코드로 그린다)
NAMES = [['mountain', 'snowmountain', None, 'rock'], ['pine', 'forest', 'bamboo', 'reeds'], ['village', 'camp', None, 'farm']]
STAR = (970, 700, 1090, 790)  # 땅·강물 그림에서 덮을 자리
PLANTS = ('pine', 'forest', 'bamboo', 'reeds')


def unstar(im):
    x0, y0, x1, y1 = STAR
    patch = im.crop((x0 - 330, y0 - 90, x1 - 330, y1 - 90))
    mask = Image.new('L', patch.size, 0)
    ImageDraw.Draw(mask).ellipse((10, 10, patch.width - 10, patch.height - 10), fill=255)
    im.paste(patch, (x0, y0), mask.filter(ImageFilter.GaussianBlur(7)))
    return im


def ground(path):
    unstar(Image.open(path).convert('RGB')).save(OUT / 'ground.webp', quality=82, method=6)


def water(path):
    im = unstar(Image.open(path).convert('RGB'))
    a = np.asarray(im).astype(np.float32)
    wide = np.asarray(im.resize((288, 216)).filter(ImageFilter.GaussianBlur(14)).resize(im.size, Image.Resampling.BICUBIC)).astype(np.float32)
    mean = a[200:620, 280:900].mean((0, 1))  # 색이 고른 가운데 청록빛
    flat = np.clip(a / np.maximum(wide, 1) * mean, 0, 255)
    Image.fromarray(flat.astype(np.uint8)).save(OUT / 'water.webp', quality=80, method=6)


def key(im):
    """자홍색을 투명하게 하고 가장자리에 물든 자홍빛을 뺀다"""
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    spill = np.clip(np.minimum(r, b) - g, 0, 255)  # 자홍이 섞인 만큼
    alpha = 1 - np.clip((spill - 26) / 170, 0, 1)
    keep = np.maximum(alpha, 0.05)[..., None]
    rgb = (a - np.array([255, 0, 255]) * (1 - alpha[..., None])) / keep
    lim = rgb[..., 1] + 14  # 남은 보랏빛 억제
    over = (rgb[..., 0] > lim) & (rgb[..., 2] > lim)
    for c in (0, 2):
        rgb[..., c] = np.where(over, lim, rgb[..., c])
    rgb[..., 2] = np.where(spill > 12, np.minimum(rgb[..., 2], rgb[..., 1] + 6), rgb[..., 2])
    alpha = np.where(alpha < 0.12, 0, alpha)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8), 'RGBA')


def melt(im, px=15):
    """바닥 마름모의 아래쪽 가장자리를 땅에 녹인다"""
    a = np.asarray(im).copy()
    pad = Image.new('L', (im.width + 2 * px, im.height + 2 * px), 0)
    pad.paste(Image.fromarray(((a[..., 3] > 128) * 255).astype(np.uint8)), (px, px))
    soft = pad.filter(ImageFilter.MinFilter(px // 2 * 2 + 1)).filter(ImageFilter.GaussianBlur(px * 0.5)).crop((px, px, px + im.width, px + im.height))
    s = np.clip(np.asarray(soft).astype(np.float32) / 255 * 1.15, 0, 1)
    y = np.linspace(0, 1, im.height)[:, None]
    low = np.clip((y - 0.55) / 0.12, 0, 1)
    a[..., 3] = (a[..., 3] * (1 - low + low * s)).astype(np.uint8)
    return Image.fromarray(a, 'RGBA')


def leafy(im):
    """잎 사이에 남은 보랏빛을 풀빛·갈대빛으로 돌린다"""
    a = np.asarray(im).astype(np.float32)
    r, g, b = a[..., 0].copy(), a[..., 1].copy(), a[..., 2].copy()
    bad = b > g * 0.88
    lum = (r + 2 * g + b) / 4
    a[..., 0] = np.where(bad, lum * np.clip(r / np.maximum(g, 1), 0.8, 1.12), r)
    a[..., 1] = np.where(bad, lum, g)
    a[..., 2] = np.where(bad, lum * 0.62, b)
    a[..., :3] *= 1.18  # 어두운 숲이 땅에 묻히지 않게 조금 밝힌다
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')


def flatten(im, size=208):
    """마름모로 그려진 평평한 논을 위에서 본 네모로 편다"""
    w, h = im.size
    L, T, B = (0, h / 2), (w / 2, 0), (w / 2, h)
    # 네모의 (0,0)→왼쪽, (size,0)→위, (0,size)→아래
    c = ((T[0] - L[0]) / size, (B[0] - L[0]) / size, L[0], (T[1] - L[1]) / size, (B[1] - L[1]) / size, L[1])
    return im.transform((size, size), Image.Transform.AFFINE, c, Image.Resampling.BICUBIC).crop((3, 3, size - 3, size - 3))


def farm(cell):
    """아래쪽 논에는 생성기 표시가 겹쳐 있어, 위쪽 절반을 뒤집어 채운다"""
    f = flatten(cell)
    half = f.crop((0, 0, f.width, f.height // 2))
    f.paste(half.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (0, f.height - half.height))
    f.paste(half, (0, 0))
    return f


def props(path):
    sheet = key(Image.open(path))
    cw, ch = sheet.width / 4, sheet.height / 3
    parts = []
    for j, row in enumerate(NAMES):
        for i, name in enumerate(row):
            if not name:
                continue
            cell = sheet.crop((round(i * cw), round(j * ch), round((i + 1) * cw), round((j + 1) * ch)))
            cell = cell.crop(cell.getchannel('A').point(lambda v: 255 if v > 90 else 0).getbbox())
            parts.append((name, farm(cell) if name == 'farm' else leafy(melt(cell)) if name in PLANTS else melt(cell)))
    W, x, y, rowh, spots = 1100, 0, 0, 0, {}
    for name, p in parts:
        if x + p.width > W:
            x, y, rowh = 0, y + rowh + 4, 0
        spots[name] = (x, y, p.width, p.height)
        x, rowh = x + p.width + 4, max(rowh, p.height)
    atlas = Image.new('RGBA', (W, y + rowh))
    for name, p in parts:
        atlas.paste(p, spots[name][:2])
    atlas.save(OUT / 'props.webp', quality=88, method=6)
    for n, s in spots.items():
        print(f'    {n}: {list(s)},')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    ground(sys.argv[1])
    props(sys.argv[2])
    water(sys.argv[3])
