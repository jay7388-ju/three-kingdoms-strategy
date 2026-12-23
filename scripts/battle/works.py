"""제미나이로 만든 성벽 모음(4칸×3줄)과 결전용 모음(3칸×2줄), 배 모음(3척)을 게임용 한 장으로 다듬는다.

    python3 scripts/battle/works.py fort.png setpiece.png ships.png

- 성벽: 줄 = 토성·석성·견고한 성, 칸 = 앞벽·성문·세로벽·돌무더기
- 결전: 둘째 줄의 군량 창고·불타는 창고·본영만 쓴다 (첫 줄의 배는 서양 범선 같아 새로 받았다)
- 배: 누선·불타는 누선·나룻배
- 자홍 배경을 지우고 생성기 표시(별)를 걷어 내 public/battle/works.webp에 모은다. 자리 표를 출력하니 src/render/worksArt.ts에 옮긴다
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts/portraits'))
from sheet import unstar  # noqa: E402

FORT = ['front', 'gate', 'side', 'rubble']
SET = [[None] * 3, ['depot', 'depotfire', 'camp']]
SHIPS = [('ship', 0, 492), ('shipfire', 492, 970), ('boat', 970, 1344)]  # 이름, 가로 자리


def key(im):
    """자홍을 투명하게. 배경이 비친 자리의 표(spill)도 함께 돌려준다"""
    a = np.asarray(im).astype(np.float32)
    bg = np.median(a[:12].reshape(-1, 3), axis=0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    spill = np.clip(np.minimum(r, b) - g, 0, 255)
    alpha = 1 - np.clip((spill - 24) / 165, 0, 1)
    rgb = (a - bg * (1 - alpha[..., None])) / np.maximum(alpha, 0.08)[..., None]
    # 남은 자홍빛은 빼서 연기는 잿빛, 돌은 돌빛으로 돌린다
    over = np.clip(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1], 0, None)
    rgb[..., 0] -= over
    rgb[..., 2] -= over
    rgb[..., 1] = np.where(spill > 14, np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2])), rgb[..., 1])
    alpha = np.where(alpha < 0.12, 0, alpha)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8), 'RGBA'), Image.fromarray(spill.astype(np.uint8))


def clean(c, spill, fire):
    """배경이 비친 자리를 제 빛으로: 불길은 주황, 연기는 옅은 잿빛, 잔해 둘레는 돌빛"""
    a = np.asarray(c).astype(np.float32).copy()
    m = np.asarray(spill) > (14 if fire else 3)
    r, g, b, al = (a[..., i] for i in range(4))
    if fire:
        warm = m & (r > 110) & (r > b * 1.25)
        smoke = m & ~warm
        g[warm] = np.maximum(g[warm], r[warm] * 0.5)
        b[warm] = np.minimum(b[warm], g[warm] * 0.35)
        for ch in (r, g, b):
            ch[smoke] = 62
        al[smoke] *= 0.55
    else:
        body = (al > 250) & ~m
        tone = np.median(a[body][:, :3], axis=0)
        lum = a[..., :3].mean(-1)
        for i in range(3):
            a[..., i][m] = (lum * tone[i] / tone.mean())[m]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')


def solid(line, part):
    """불투명한 칸이 part 비율을 넘는 처음과 끝"""
    ok = np.flatnonzero(line > part)
    return int(ok[0]), int(ok[-1]) + 1


def cells(keyed, cols, rows):
    sheet, spill = keyed
    w, h = sheet.width / cols, sheet.height / rows
    for j in range(rows):
        for i in range(cols):
            box = (round(i * w), round(j * h), round((i + 1) * w), round((j + 1) * h))
            yield j, i, sheet.crop(box), spill.crop(box)


def trim(c):
    return c.crop(c.getchannel('A').point(lambda v: 255 if v > 90 else 0).getbbox())


def straight(c):
    """이어 붙일 벽: 가장자리가 꽉 찬 곳까지만 남긴다"""
    a = np.asarray(c)[..., 3] > 200
    x0, x1 = solid(a[int(a.shape[0] * 0.6)::1].mean(0), 0.55)
    y0, y1 = solid(a[:, x0:x1].mean(1), 0.45)
    return c.crop((x0 + 1, y0, x1 - 1, y1 - 1))


def side(c):
    """세로벽: 튀어나온 들보와 위쪽 뿔을 빼고, 위아래 두 토막으로 나눈다"""
    a = np.asarray(c)[..., 3] > 200
    x0, x1 = solid(a.sum(0), a.sum(0).max() * 0.8)
    y0, y1 = solid(a[:, x0:x1].mean(1), 0.9)
    c = c.crop((x0, y0 + 1, x1, y1 - 1))
    m = c.height // 2
    return c.crop((0, 0, c.width, m)), c.crop((0, m, c.width, m * 2))


def main(fort, setpiece, ships):
    parts = []
    for j, i, c, m in cells(key(unstar(Image.open(fort).convert('RGB'))), 4, 3):
        name = FORT[i]
        if name == 'side':
            up, down = side(c)
            parts += [(f'sideA{j + 1}', up), (f'sideB{j + 1}', down)]
        else:
            parts.append((f'{name}{j + 1}', trim(clean(c, m, False)) if name == 'rubble' else straight(trim(c))))
    sheet, spill = key(unstar(Image.open(ships).convert('RGB')))
    for name, x0, x1 in SHIPS:
        box = (x0, 0, x1, sheet.height)
        c = sheet.crop(box)
        c = trim(clean(c, spill.crop(box), True) if name == 'shipfire' else c)
        parts.append((name, c.resize((round(c.width * 0.65), round(c.height * 0.65)), Image.Resampling.LANCZOS)))
    for j, i, c, m in cells(key(unstar(Image.open(setpiece).convert('RGB'))), 3, 2):
        if not SET[j][i]:
            continue
        c = trim(clean(c, m, True) if SET[j][i].endswith('fire') else c)
        parts.append((SET[j][i], c.resize((round(c.width * 0.8), round(c.height * 0.8)), Image.Resampling.LANCZOS)))
    W, x, y, rowh, spots = 1100, 0, 0, 0, {}
    for name, p in parts:
        if x + p.width > W:
            x, y, rowh = 0, y + rowh + 4, 0
        spots[name] = (x, y, p.width, p.height)
        x, rowh = x + p.width + 4, max(rowh, p.height)
    atlas = Image.new('RGBA', (W, y + rowh))
    for name, p in parts:
        atlas.paste(p, spots[name][:2])
    out = ROOT / 'public/battle/works.webp'
    atlas.save(out, quality=88, method=6)
    for n, s in spots.items():
        print(f'  {n}: {list(s)},')
    print(out, atlas.size, out.stat().st_size)


if __name__ == '__main__':
    main(*sys.argv[1:4])
