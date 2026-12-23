"""훈장 모음 그림(3×3, 자홍색 배경)을 잘라 public/medals/<전투>-<훈장>.webp (160×160, 투명 배경)로 만든다.

    python3 scripts/medals/cut.py 원본.png

열은 금·은·동, 행은 적벽·관도·호로관. 호로관 동훈장에 겹친 별 표시는 무늬가 같은 은훈장에서 그 자리를 가져와 동 빛깔로 바꿔 덮는다.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[2] / 'public/medals'
ROWS, COLS = ['cliffs', 'guandu', 'hulao'], ['gold', 'silver', 'bronze']
SIZE, INSET = 160, 2  # INSET: 가장자리에 묻은 자홍색을 잘라 낼 만큼
STAR = (903, 903, 30)  # 별 표시의 가운데 x, y와 반지름


def spans(line):
    """20픽셀보다 긴 이어진 구간"""
    edge = np.flatnonzero(np.diff(np.r_[0, line.astype(int), 0]))
    return [(a, b) for a, b in zip(edge[::2], edge[1::2]) if b - a > 20]


def unstar(a, dx):
    """dx만큼 왼쪽에 있는 은훈장의 같은 자리로 별을 덮는다"""
    x, y, r = STAR
    yy, xx = np.mgrid[y - 110:y + 60, x - 110:x + 60]
    away = np.hypot(xx - x, yy - y) > r + 4  # 별이 없는 둘레로 자리와 빛깔을 맞춘다
    here = a[yy, xx]
    fit = []
    for sy in range(-4, 5):
        for sx in range(-4, 5):
            gray = a[yy + sy, xx - dx + sx].mean(2)
            fit.append((np.corrcoef(gray[away], here.mean(2)[away])[0, 1], sy, sx))
    score, sy, sx = max(fit)
    print(f'은훈장과 맞춤: 상관 {score:.3f}, 어긋남 {sx},{sy}')
    gray = a[yy + sy, xx - dx + sx].mean(2)
    patch = np.stack([np.polyval(np.polyfit(gray[away], here[..., c][away], 2), gray) for c in range(3)], 2)
    soft = Image.fromarray(((np.hypot(xx - x, yy - y) < r) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))
    k = np.asarray(soft)[..., None] / 255
    a[yy, xx] = here * (1 - k) + np.clip(patch, 0, 255) * k


a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float)
coin = ~((a[..., 0] - a[..., 1] > 90) & (a[..., 2] - a[..., 1] > 90))
ys, xs = spans(coin.sum(1) > 4), spans(coin.sum(0) > 4)
assert len(ys) == len(xs) == 3, (ys, xs)
unstar(a, xs[2][0] - xs[1][0])
im = Image.fromarray(a.round().astype(np.uint8))
OUT.mkdir(parents=True, exist_ok=True)
for (y0, y1), battle in zip(ys, ROWS):
    for (x0, x1), metal in zip(xs, COLS):
        r = min(x1 - x0, y1 - y0) / 2 - INSET
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        one = im.resize((SIZE, SIZE), Image.LANCZOS, box=(cx - r, cy - r, cx + r, cy + r))
        mask = Image.new('L', (SIZE * 4, SIZE * 4))
        ImageDraw.Draw(mask).ellipse((2, 2, SIZE * 4 - 3, SIZE * 4 - 3), fill=255)
        one.putalpha(mask.resize((SIZE, SIZE), Image.LANCZOS))
        one.save(OUT / f'{battle}-{metal}.webp', quality=88)
