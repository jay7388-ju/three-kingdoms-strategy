# 고도에서 물길을 계산(우선순위 범람 + 흐름 누적)해 실제 강줄기를 얻는다
import os
OUT = os.environ.get('DEM_DIR', '/tmp/dem')
import heapq, numpy as np, pickle
from PIL import Image, ImageFilter
dem = np.load(f'{OUT}/dem.npy')
F = 4  # 1/4 해상도에서 계산 (한 칸 ≈ 세계 2px)
h = dem.reshape(dem.shape[0] // F, F, dem.shape[1] // F, F).min((1, 3))  # 최솟값: 좁은 협곡(삼협 등)이 막히지 않게
H, W = h.shape
blk = dem.reshape(dem.shape[0] // F, F, dem.shape[1] // F, F)
sea = blk.mean((1, 3)) <= 0.5  # 바다 판정은 평균으로 (낮은 호수·평야를 바다로 착각하지 않게)
# 강 바닥이 0m 아래로 찍힌 곳(장강 하류)이 바다로 이어지지 않게, 좁은 물길은 열림 연산으로 지운다
_s = Image.fromarray((sea * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
sea = np.asarray(_s) > 127
h = np.maximum(h, 1.0) * ~sea + h * sea
rec = np.full(H * W, -1, np.int64)
seen = np.zeros(H * W, bool)
order = []
pq = []
flat = h.ravel()
for y in range(H):
    for x in range(W):
        if sea[y, x] or x in (0, W - 1) or y in (0, H - 1):
            i = y * W + x; seen[i] = True
            heapq.heappush(pq, (flat[i] if not sea[y, x] else -1e9, 0, i))
nb = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
cnt = 0
while pq:
    e, _, i = heapq.heappop(pq)
    order.append(i)
    y, x = divmod(i, W)
    for dy, dx in nb:
        yy, xx = y + dy, x + dx
        if 0 <= yy < H and 0 <= xx < W:
            j = yy * W + xx
            if not seen[j]:
                seen[j] = True; rec[j] = i
                cnt += 1  # 평지에서는 먼저 닿은 순서(너비 우선)로 퍼져 물길이 출구로 모인다
                heapq.heappush(pq, (max(flat[j], e), cnt, j))
acc = np.ones(H * W)
for i in reversed(order):
    r = rec[i]
    if r >= 0: acc[r] += acc[i]
pickle.dump({'rec': rec, 'acc': acc, 'W': W, 'H': H, 'F': F, 'sea': sea.ravel()}, open(f'{OUT}/flow.pkl', 'wb'))
print('max acc', acc.max())
