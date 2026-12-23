"""여러 장수를 한 장에 그린 초상화 모음을 칸마다 잘라 게임 초상화(480×600 webp)로 만든다.

    python3 scripts/portraits/sheet.py 모음이름 원본.png

새 모음이 오면 SHEETS에 [장수id, 얼굴 가운데 x, y, 자를 높이]를 칸 차례대로 적는다 (칸 왼쪽 위 기준 픽셀).
얼굴이 가로 가운데, 세로 46%에 오게 자르므로 작은 동그라미 얼굴(Portrait head)에도 맞는다.
자른 뒤 src/render/portrait.ts의 PHOTOS에 id를 더한다.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

OUT = Path(__file__).resolve().parents[2] / 'public/portraits'
FACE_Y = 0.46
SHEETS = {
    'heroes-1': [
        [('liubei', 207, 168, 350), ('guanyu', 212, 158, 343), ('zhangfei', 206, 164, 356)],
        [('zhugeliang', 216, 168, 350), ('caocao', 208, 168, 350), ('lubu', 205, 172, 356)],
    ],
    'heroes-2': [
        [('zhaoyun', 209, 162, 350), ('sunquan', 209, 163, 350), ('zhouyu', 208, 163, 350)],
        [('simayi', 208, 165, 350), ('yuanshao', 208, 175, 356), ('dongzhuo', 207, 165, 356)],
    ],
    'heroes-3': [
        [('daqiao', 206, 168, 350), ('xiaoqiao', 218, 166, 350), ('zhurong', 208, 164, 350)],
        [('yuhaneul', 215, 168, 350), ('chaewonbyeol', 205, 172, 350), ('jieunseo', 201, 166, 350)],
    ],
    'heroes-4': [
        [('sunjian', 230, 170, 350), ('liuzhang', 211, 172, 356), ('diaochan', 188, 172, 350)],
        [('sunshangxiang', 230, 168, 350), ('xiahoudun', 206, 166, 356), ('zhangliao', 190, 166, 350)],
    ],
    'heroes-5': [
        [('machao', 222, 175, 356), ('xuchu', 209, 170, 356), ('huangzhong', 192, 174, 350)],
        [('sunce', 230, 170, 350), ('gaoshun', 199, 167, 356), ('huaxiong', 190, 170, 350)],
    ],
}


def unstar(im):
    """제미나이 별 표시(반투명 흰 별, 오른쪽 아래에서 120px)를 걷어 내 밑그림을 되살린다"""
    a = np.asarray(im).astype(np.float32)
    s, half = 4, 32
    x0, y0 = im.width - 120 - half, im.height - 120 - half
    g = (np.arange(half * 2 * s) + 0.5) / s - half
    d = (np.abs(g[None, :] - 0.1) / 25.8) ** 0.665 + (np.abs(g[:, None]) / 25.8) ** 0.665
    k = (d < 1).astype(np.float32).reshape(half * 2, s, half * 2, s).mean((1, 3))
    part = a[y0:y0 + half * 2, x0:x0 + half * 2]
    alpha = (k * 0.285)[..., None]
    fixed = Image.fromarray(np.clip((part - 255 * alpha) / (1 - alpha), 0, 255).astype(np.uint8))
    # 별 테두리에 남는 가는 선만 둘레 색으로 메운다
    edge = Image.fromarray(((k > 0.02) & (k < 0.98)).astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(3))
    fixed.paste(fixed.filter(ImageFilter.MedianFilter(5)), (0, 0), edge.filter(ImageFilter.GaussianBlur(0.6)))
    im.paste(fixed, (x0, y0))
    return im


def main(name, src):
    rows = SHEETS[name]
    im = unstar(Image.open(src).convert('RGB'))
    ch = im.height / len(rows)
    for j, row in enumerate(rows):
        cw = im.width / len(row)
        for i, (pid, fx, fy, h) in enumerate(row):
            w = h * 0.8
            x, y = i * cw + fx - w / 2, j * ch + fy - h * FACE_Y
            if not (i * cw <= x and x + w <= (i + 1) * cw and j * ch <= y and y + h <= (j + 1) * ch):
                sys.exit(f'{pid}: 자를 자리가 칸을 벗어난다')
            im.resize((480, 600), Image.Resampling.LANCZOS, box=(x, y, x + w, y + h)).save(OUT / f'{pid}.webp', quality=86, method=6)
            print(OUT / f'{pid}.webp')


if __name__ == '__main__':
    main(*sys.argv[1:])
