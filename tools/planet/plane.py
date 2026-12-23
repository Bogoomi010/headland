# 우편 비행기: origin 쪽(오른쪽 위)에서 와서 왼쪽으로 기울여 돌아 온 쪽으로 돌아가는 24장(src/assets/life/plane.png, 한 줄, 한 장 CELL x CELL, 원점 = 가운데).
# 첫 장 = 오는 방향, 끝 장 = 돌아가는 방향, 사이 = 도는 동안 (components/IslandSea.tsx 의 bank). 모형은 bake.py 의 plane
# 사용: python -I tools/planet/plane.py
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bake as B
from PIL import Image
N, CELL, IN, ROLL = 24, 110, 150, 32                                # IN = 오는 방향 (바닥에서 본 각도, x 오른쪽, y 아래), ROLL = 기울기 (도)
base, C = B.plane().done(), CELL * 2
class Tilted:
    def __init__(s, r): s.r = r
    def done(s):
        t = base[0].copy(); c, k = math.cos(s.r), math.sin(s.r); y, z = t[..., 1].copy(), t[..., 2].copy(); t[..., 1] = y * c - z * k; t[..., 2] = y * k + z * c
        return t, base[1], base[2]
sheet = Image.new('RGBA', (C * N, C))
for i in range(N):
    p = i / (N - 1); B.YAW = math.pi - math.radians(IN - 180 * p); roll = ROLL * min(1, p * 5, (1 - p) * 5)
    B.MESH['plane'] = lambda: Tilted(math.radians(roll)); im, (x, y), _ = B.bake('plane', ''); sheet.paste(im, (round(C * i + C / 2 - x), round(C / 2 - y)))
sheet = sheet.resize((CELL * N, CELL), Image.LANCZOS).quantize(256, method=Image.Quantize.FASTOCTREE)
sheet.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'life', 'plane.png'), optimize=True)
