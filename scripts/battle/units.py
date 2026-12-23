"""제미나이로 만든 병종 그림 두 장(병사 3×3, 충차·발석차)을 게임용 한 장으로 다듬는다.

    python3 scripts/battle/units.py units.png engines.png

- 줄 = 창병·기병·궁병, 칸 = 1~3단계, 넷째 줄 = 충차·발석차. 배경을 지우고, 반투명한 생성기 표시(별)는 섞인 흰빛을 되돌려 없앤다
- 모두 같은 비율로 줄이고 발을 칸 아래 가운데에 맞춰 public/battle/units.webp에 둔다
- 파란 옷은 그대로 둔다. 게임(src/render/unitArt.ts)이 세력색으로 바꾼다
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / 'public/battle/units.webp'
CELL_W, CELL_H, SCALE, ENGINE_SCALE = 216, 180, 0.55, 0.325  # unitArt.ts의 CELL과 같아야 한다
STAR_R, STAR_MIX = 24.5, 0.3  # 별의 반지름, 흰빛이 섞인 정도


def unstar(a, cx, cy):
    r, mix = STAR_R, STAR_MIX
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    d = (np.abs(x - cx) / r) ** 0.75 + (np.abs(y - cy) / r) ** 0.75
    k = np.clip((1.06 - d) / 0.06, 0, 1)[..., None] * mix
    return np.clip((a - 255 * k) / (1 - k), 0, 255)


def key(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    spill = np.clip(np.minimum(r, b) - g, 0, 255)
    alpha = 1 - np.clip((spill - 30) / 170, 0, 1)
    rgb = (a - np.array([253, 3, 251]) * (1 - alpha[..., None])) / np.maximum(alpha, 0.08)[..., None]
    # 가장자리에 남은 자홍빛: 빨강은 초록 가까이로 낮춘다 (파란 천은 빨강이 낮아 그대로 남는다)
    over = np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]
    fix = (spill > 10) & (over > 0)
    for c in (0, 2):
        rgb[..., c] = np.where(fix, rgb[..., c] - over, rgb[..., c])
    alpha = np.where(alpha < 0.15, 0, alpha)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8), 'RGBA')


def place(out, c, col, row, scale):
    c = c.crop(c.getchannel('A').point(lambda v: 255 if v > 90 else 0).getbbox())
    c = c.resize((round(c.width * scale), round(c.height * scale)), Image.Resampling.LANCZOS)
    assert c.width <= CELL_W - 2 and c.height <= CELL_H - 4, c.size
    feet = np.asarray(c)[int(c.height * 0.8):, :, 3].sum(0)
    fx = int((feet * np.arange(c.width)).sum() / feet.sum())
    x = min(max(CELL_W // 2 - fx, 1), CELL_W - 1 - c.width)
    out.paste(c, (col * CELL_W + x, (row + 1) * CELL_H - 2 - c.height))


def main(units, engines):
    out = Image.new('RGBA', (CELL_W * 3, CELL_H * 4))
    sheet = key(unstar(np.asarray(Image.open(units).convert('RGB')).astype(np.float32), 904, 904))
    n = sheet.width / 3
    for j in range(3):
        for i in range(3):
            place(out, sheet.crop((round(i * n), round(j * n), round((i + 1) * n), round((j + 1) * n))), i, j, SCALE)
    sheet = key(unstar(np.asarray(Image.open(engines).convert('RGB')).astype(np.float32), 1224, 636))
    half = sheet.width // 2
    place(out, sheet.crop((0, 0, half, sheet.height)), 0, 3, ENGINE_SCALE)
    place(out, sheet.crop((half, 0, sheet.width, sheet.height)), 1, 3, ENGINE_SCALE)
    out.save(OUT, quality=88, method=6)
    print(OUT, OUT.stat().st_size)


main(*sys.argv[1:3])
