# 이미지 생성 AI로 만든 정사각형 초상화를 게임 크기(480×600, 4:5)로 자른다.
# 얼굴 가운데(원본 픽셀 좌표)를 주면 얼굴이 그림의 가로 가운데, 세로 46% 자리에 오게 자른다.
# 쓰는 법: python3 crop.py 원본.png 얼굴x 얼굴y ../../public/portraits/<장수id>.webp
import sys
from PIL import Image
src, fx, fy, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
im = Image.open(src).convert('RGB')
H = min(im.height, int(fy / 0.46), int((im.height - fy) / 0.54), int(min(fx, im.width - fx) * 2 / 0.8))
W = int(H * 0.8)
box = (fx - W // 2, fy - int(H * 0.46), fx - W // 2 + W, fy - int(H * 0.46) + H)
im.crop(box).resize((480, 600), Image.LANCZOS).save(out, quality=86, method=6)
print(out, box)
