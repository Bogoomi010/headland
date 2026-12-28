# 배(돛단배 boat, 화물선 cargo)를 뱃머리 방향마다 구운 그림: src/assets/ships/<이름>_<번호>.webp. 번호 = 바닥에서 본 방향(x 오른쪽, y 아래)을 장 수로 나눈 것.
# 한 장 = 위는 그림, 아래는 branch 색을 입힐 면의 밝기(tint). 원점 = 칸(CELL)의 가운데. 크기와 장 수(CELL 의 셋째)는 src/life.ts 의 HULL 과 같게. 모형은 bake.py
# 사용: python -I tools/planet/ship.py
import math, os, sys
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bake as B
from PIL import Image
CELL = {'boat': (252, 232, 48), 'cargo': (426, 344, 96)}
DST = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'ships')

def one(job):
    name, i = job; w, h, n = CELL[name]; B.YAW = -2 * math.pi * i / n; B.MESH.update(boat=B.sailboat, cargo=B.cargo)
    im, (x, y), tint = B.bake(name); at = round(w / 2 - x), round(h / 2 - y); out = Image.new('RGBA', (w, h * 2))
    assert at[0] >= 0 and at[1] >= 0 and at[0] + im.width <= w and at[1] + im.height <= h, (name, i, at, im.size)
    out.paste(im, at); out.paste(tint, (at[0], at[1] + h)); out.save(os.path.join(DST, f'{name}_{i}.webp'), quality=80, method=6)
    return name, x, y, im.width - x, im.height - y

if __name__ == '__main__':
    os.makedirs(DST, exist_ok=True)
    with Pool(6) as p: r = p.map(one, [(n, i) for n in CELL for i in range(CELL[n][2])], chunksize=2)
    for n in CELL: print(n, [round(max(q[k] for q in r if q[0] == n)) for k in range(1, 5)])   # 원점에서 왼쪽, 위, 오른쪽, 아래로 가장 먼 px
