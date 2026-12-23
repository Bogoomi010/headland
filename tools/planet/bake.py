# git planet 의 섬 위 그림(src/assets/planet/*.png, art.json)을 KayKit Medieval Hexagon Pack 의 3D 모델에서 굽는다.
# 모델: https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 (Kay Lousberg, CC0). 모델은 레포에 넣지 않고 구운 그림만 넣는다.
# 팩에 없는 바다 물건(등대, 배, 비행기, 깃발, 상자)은 이 파일에서 직접 만든 모형(MESH)을 같은 방법으로 굽는다.
# 준비: Python 에 Pillow, numpy. 사용: python -I tools/planet/bake.py <팩의 Assets/gltf 폴더> [그림 이름...] (이름을 주면 그것만 굽고 art.json 에 더함)
# 그림은 지도와 같은 각도(PITCH, src/planet.ts 의 TILT = sin PITCH)로 내려다본 모습이고, 바닥에 떨어지는 그림자가 같이 들어 있다.
# art.json: { ppu: 모델 1 단위(칸 너비의 반)당 픽셀, art: { 이름: [너비, 높이, 원점 x, 원점 y] }, tint: [이름] }. 원점 = 칸 가운데 바닥이 놓이는 그림 안 자리
# tint 의 이름은 <이름>_tint.png 가 같이 있음: branch 색을 입힐 면의 밝기만 담은 그림 (본 그림에서 그 면은 어둡게 비워 둠. 밝기를 mask 로 삼아 색을 덮으면 색에 음영이 생김)
import json, math, os, sys
import numpy as np
from PIL import Image, ImageFilter

PPU, SS = 64, 4                                                    # 모델 1 단위당 픽셀, 슈퍼샘플 배율
PITCH = math.radians(42)
R = np.array([[1, 0, 0], [0, math.cos(PITCH), -math.sin(PITCH)], [0, math.sin(PITCH), math.cos(PITCH)]])   # 보는 좌표: x 오른쪽, y 위, z 보는 사람 쪽
L = np.array([-0.55, 0.72, 0.42]); L /= np.linalg.norm(L)        # 빛이 오는 쪽 (왼쪽 위 앞)
LX = np.cross([0, 1, 0], L); LX /= np.linalg.norm(LX); RL = np.array([LX, np.cross(L, LX), L])
INK = (38, 44, 84)
GRASS = np.array([150, 212, 118])
YAW = math.radians(32)                                             # 건물과 소품은 조금 돌려 앞과 옆이 같이 보이게
FLAT = ('building_grain', 'building_dirt', 'mountain', 'hill', 'trees_')   # 육각 칸에 맞춰진 모델: 돌리지도 키우지도 않음
B, N, P = 'buildings/', 'decoration/nature/', 'decoration/props/'
# 그림 이름(src/planet.ts 가 쓰는 이름) → 모델
ART = {
    'tent': P + 'tent', 'well': B + 'blue/building_well_blue', 'lumbermill': B + 'blue/building_lumbermill_blue', 'windmill': B + 'blue/building_windmill_blue',
    'market': B + 'blue/building_market_blue', 'church': B + 'blue/building_church_blue',
    'blacksmith': B + 'blue/building_blacksmith_blue', 'tavern': B + 'blue/building_tavern_blue', 'tower': B + 'blue/building_tower_A_blue', 'castle': B + 'blue/building_castle_blue', 'grain': B + 'neutral/building_grain', 'dirt': B + 'neutral/building_dirt',
    'tree_a': N + 'tree_single_A', 'tree_b': N + 'tree_single_B', 'trees': N + 'trees_A_small', 'stump': N + 'tree_single_A_cut', 'hill': N + 'hill_single_A', 'mountain': N + 'mountain_A_grass',
    'rock_a': N + 'rock_single_A', 'rock_b': N + 'rock_single_B', 'rock_c': N + 'rock_single_C', 'wheelbarrow': P + 'wheelbarrow', 'lumber': P + 'resource_lumber',
    **{f'home_{s}_{c}': f'{B}{c}/building_home_{s.upper()}_{c}' for s in 'ab' for c in ('blue', 'red', 'yellow', 'green')},
    'cloud_big': N + 'cloud_big', 'cloud_small': N + 'cloud_small',
}
SKY = ('cloud_big', 'cloud_small', 'plane', 'canopy', 'crate', 'box')   # 떠 있는 것: 바닥 그림자 없음
TINT = (255, 0, 255)                                                # 모형에서 branch 색을 입힐 면의 표시 색
PAL = {'white': (250, 246, 236), 'red': (232, 92, 80), 'wood': (176, 112, 66), 'dark': (120, 76, 50), 'stone': (170, 172, 186), 'glass': (255, 226, 120), 'navy': (66, 92, 138),
       'sky': (124, 199, 255), 'yellow': (255, 205, 70), 'coral': (255, 123, 107), 'rope': (90, 70, 60), 'crate': (224, 165, 94), 'tint': TINT}
KEYS = list(PAL)
CT = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def load(path):
    """glTF 한 개를 (세계 좌표 삼각형 Nx3x3, 삼각형 uv Nx3x2, 텍스처) 로."""
    g = json.load(open(path, encoding='utf-8')); base = os.path.dirname(path)
    bufs = [open(os.path.join(base, b['uri']), 'rb').read() for b in g['buffers']]

    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; n = NC[a['type']]; dt = np.dtype(CT[a['componentType']])
        off = v.get('byteOffset', 0) + a.get('byteOffset', 0); stride = v.get('byteStride') or dt.itemsize * n
        raw = np.frombuffer(bufs[v['buffer']], np.uint8, stride * (a['count'] - 1) + dt.itemsize * n, off)
        return raw[np.arange(a['count'])[:, None] * stride + np.arange(dt.itemsize * n)].copy().view(dt).reshape(a['count'], n)

    def mat(nd):
        if 'matrix' in nd: return np.array(nd['matrix'], float).reshape(4, 4).T
        m = np.eye(4); x, y, z, w = nd.get('rotation', [0, 0, 0, 1])
        m[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
        m[:3, :3] *= np.array(nd.get('scale', [1, 1, 1])); m[:3, 3] = nd.get('translation', [0, 0, 0])
        return m

    tris, uvs = [], []
    def walk(i, parent):
        nd = g['nodes'][i]; m = parent @ mat(nd)
        if 'mesh' in nd:
            for pr in g['meshes'][nd['mesh']]['primitives']:
                pos = acc(pr['attributes']['POSITION']).astype(float); uv = acc(pr['attributes']['TEXCOORD_0']).astype(float)
                ix = acc(pr['indices']).reshape(-1, 3) if 'indices' in pr else np.arange(len(pos)).reshape(-1, 3)
                tris.append((pos @ m[:3, :3].T + m[:3, 3])[ix]); uvs.append(uv[ix])
        for c in nd.get('children', []): walk(c, m)
    for r in g['scenes'][g.get('scene', 0)]['nodes']: walk(r, np.eye(4))
    return np.concatenate(tris), np.concatenate(uvs), np.asarray(Image.open(os.path.join(base, g['images'][0]['uri'])).convert('RGB'), float)


def remake(put):
    """모델을 이어진 조각으로 나눠 다시 맞춤: put(조각 번호) = (배율 xyz, 옮김 xyz) 또는 None(뺌). 끝나면 가운데로"""
    def f(tri, uv):
        _, ix = np.unique(np.round(tri.reshape(-1, 3), 3), axis=0, return_inverse=True); ix = ix.reshape(-1, 3); p = list(range(ix.max() + 1))
        def top(a):
            while p[a] != a: p[a] = p[p[a]]; a = p[a]
            return a
        for a, b, c in ix: p[top(a)] = top(b); p[top(b)] = top(c)
        root = np.array([top(a) for a in ix[:, 0]]); T, U = [], []
        for i, r in enumerate(np.unique(root)):
            m = put(i)
            if m: T.append(tri[root == r] * m[0] + m[1]); U.append(uv[root == r])
        T = np.concatenate(T); q = T.reshape(-1, 3); T[:, :, [0, 2]] -= ((q.min(0) + q.max(0)) / 2)[[0, 2]]
        return T, np.concatenate(U)
    return f


def smith(i):
    """대장간을 한 채로: 작업장을 키우고 화덕은 그 뒤에 붙은 굴뚝으로, 모루와 연장은 문 앞에"""
    if i == 2: return None
    if i in (0, 1, 3, 4, 5, 6, 7, 8, 11, 14, 20, 21, 22): return (1.6, 1.45, 1.35), (0, 0, 0)
    if i >= 26 and i not in (27, 29, 34): return (.72, 1.12, .72), (-.62, 0, -.62)
    return (1.1, 1.1, 1.1), (-.12, 0, -.02)


REMAKE = {'blacksmith': remake(smith)}                               # 팩의 모델이 한 칸에 두 채로 보이는 것


class Mesh:
    """직접 만드는 모형: 삼각형과 면 색(PAL 의 이름). done() 은 load() 와 같은 꼴 (색 팔레트가 텍스처)"""
    def __init__(s): s.t, s.c = [], []
    def tri(s, a, b, c, col): s.t.append([a, b, c]); s.c.append(KEYS.index(col))
    def quad(s, a, b, c, d, col): s.tri(a, b, c, col); s.tri(a, c, d, col)
    def prism(s, poly, y0, y1, col, top=1.0, cap=None):
        """xz 다각형을 y0 에서 y1 까지 세움. top = 윗면 배율 (0 이면 뿔), cap = 윗면 색"""
        cx, cz = np.mean(poly, 0); lo = [(x, y0, z) for x, z in poly]; hi = [(cx + (x - cx) * top, y1, cz + (z - cz) * top) for x, z in poly]; n = len(poly)
        for i in range(n): s.quad(lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i], col)
        if top > 0:
            for i in range(1, n - 1): s.tri(hi[0], hi[i], hi[i + 1], cap or col)
    def box(s, x0, x1, y0, y1, z0, z1, col, cap=None): s.prism([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], y0, y1, col, cap=cap)
    def puff(s, a, c, h, z, col):
        """바람 받은 돛: 삼각형의 가운데를 z 만큼 부풀림"""
        p = tuple(np.mean([a, c, h], 0) + [0, 0, z]); s.tri(a, c, p, col); s.tri(c, h, p, col); s.tri(h, a, p, col)
    def done(s): return np.array(s.t, float), np.array([[[(i + .5) / len(KEYS), .5]] * 3 for i in s.c]), np.array([[PAL[k] for k in KEYS]], float)


ring = lambda r, n=14, cx=0.0: [(cx + r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]
hull = lambda l, w, bow=.45: [(-l / 2, -w / 2), (l / 2 - l * bow, -w / 2), (l / 2, 0), (l / 2 - l * bow, w / 2), (-l / 2, w / 2)]   # 뱃머리가 +x


def lighthouse():
    m = Mesh(); m.prism(ring(.5, 10), 0, .14, 'stone')
    m.prism(ring(.36), .14, .62, 'white', top=.9); m.prism(ring(.324), .62, 1.0, 'red', top=.89); m.prism(ring(.288), 1.0, 1.42, 'white', top=.88)
    m.prism(ring(.4), 1.42, 1.5, 'navy'); m.prism(ring(.24, 8), 1.5, 1.8, 'glass'); m.prism(ring(.36), 1.8, 2.12, 'red', top=0)   # 등불 가운데 높이 1.65
    m.box(-.07, .07, .14, .4, .3, .37, 'dark')
    return m


def sailboat():
    m = Mesh(); m.prism(hull(1.4, .64), 0, .28, 'wood', top=1.16, cap='dark'); m.prism([(x * 1.16, z * 1.16) for x, z in hull(1.4, .64)], .28, .34, 'crate', cap='dark')
    m.box(-.03, .03, .28, 1.7, -.03, .03, 'rope')
    m.puff((-.07, .46, 0), (-.78, .46, 0), (-.07, 1.62, 0), .2, 'tint'); m.puff((.07, .5, 0), (.68, .5, 0), (.07, 1.4, 0), .14, 'white')
    m.tri((0, 1.72, 0), (-.26, 1.63, 0), (0, 1.54, 0), 'red')
    return m


def cargo():
    m = Mesh(); m.prism(hull(3.3, .9, .22), 0, .14, 'red', top=1.02); m.prism(hull(3.37, .92, .22), .14, .42, 'navy', top=1.06, cap='stone')
    m.box(-1.5, -.9, .42, .95, -.32, .32, 'white'); m.box(-1.45, -.95, .95, 1.02, -.36, .36, 'navy'); m.box(-.9, -.88, .62, .82, -.24, .24, 'sky')
    m.prism(ring(.11, 8, -1.3), 1.02, 1.4, 'coral'); m.prism(ring(.12, 8, -1.3), 1.4, 1.46, 'rope')
    for x, z, y, col in ((-.5, -.2, 0, 'tint'), (-.5, .2, 0, 'yellow'), (.05, -.2, 0, 'sky'), (.05, .2, 0, 'tint'), (.6, -.2, 0, 'yellow'), (.6, .2, 0, 'coral'), (-.22, 0, 1, 'coral'), (.33, 0, 1, 'tint')):
        m.box(x - .24, x + .24, .43 + y * .3, .71 + y * .3, z - .18, z + .18, col)
    return m


def plane():
    """우편 비행기. 머리가 -x, 원점은 몸통 가운데. 방향과 기울기마다 plane.py 가 구움"""
    m = Mesh(); m.prism(ring(.2, 8), -.9, .7, 'white', top=.7); m.prism(ring(.14, 8), .7, 1.0, 'coral', top=.2)
    m.t = [[(-y, x, z) for x, y, z in t] for t in m.t]                 # 세운 몸통을 눕힘
    m.box(-.3, .25, -.04, .03, -1.1, 1.1, 'coral'); m.box(.55, .85, 0, .05, -.45, .45, 'coral'); m.box(.6, .9, 0, .45, -.03, .03, 'coral'); m.box(-.5, -.25, .08, .2, -.15, .15, 'sky')
    return m


def canopy():
    """낙하산: 원점은 그 아래 상자(crate)의 바닥"""
    m = Mesh()
    for i in range(8):
        for r0, y0, r1, y1 in ((.55, 1.0, .42, 1.25), (.42, 1.25, 0, 1.38)):
            a, b, c, d = ring(r0, 8)[i], ring(r0, 8)[(i + 1) % 8], ring(r1, 8)[(i + 1) % 8], ring(r1, 8)[i]
            m.quad((a[0], y0, a[1]), (b[0], y0, b[1]), (c[0], y1, c[1]), (d[0], y1, d[1]), 'coral' if i % 2 else 'white')
    for x, z in ring(.55, 4): m.quad((x, 1.0, z), (x + .02, 1.0, z), (x * .3 + .02, .36, z * .3), (x * .3, .36, z * .3), 'rope')
    return m


def flag(col):
    m = Mesh(); m.box(-.025, .025, 0, .95, -.025, .025, 'rope'); m.prism(ring(.09, 6), 0, .06, 'stone'); m.tri((.02, .95, 0), (.38, .76, .44), (.02, .57, 0), col)
    return m


def crate(col, cap=None):
    m = Mesh(); m.box(-.2, .2, 0, .36, -.2, .2, col, cap=cap)
    return m


MESH = {'light': lighthouse, 'boat': sailboat, 'cargo': cargo, 'canopy': canopy, 'crate': lambda: crate('crate', 'wood'), 'box': lambda: crate('tint'),
        'flag_head': lambda: flag('yellow'), 'flag_tag': lambda: flag('sky')}


def raster(v, lo, hi, k):
    """삼각형(Nx3x3, 보는 좌표)을 깊이 버퍼로. (깊이, 삼각형 번호)"""
    W, H = round((hi[0] - lo[0]) * k) + SS, round((hi[1] - lo[1]) * k) + SS
    zb = np.full((H, W), -1e9); ib = np.full((H, W), -1)
    sx = (v[:, :, 0] - lo[0]) * k; sy = (hi[1] - v[:, :, 1]) * k
    for i in range(len(v)):
        x, y, z = sx[i], sy[i], v[i, :, 2]
        x0, x1, y0, y1 = int(max(x.min(), 0)), int(min(x.max() + 1, W)), int(max(y.min(), 0)), int(min(y.max() + 1, H))
        d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0: continue
        gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / d
        b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / d
        zz = a * z[0] + b * z[1] + (1 - a - b) * z[2]
        m = (a >= -1e-4) & (b >= -1e-4) & (a + b <= 1 + 1e-4) & (zz > zb[y0:y1, x0:x1])
        zb[y0:y1, x0:x1][m] = zz[m]; ib[y0:y1, x0:x1][m] = i
    return zb, ib


def blur(a, r):
    return np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), float)


def snap(v):
    """그림 범위를 픽셀 격자에 맞춤: 자세만 다른 그림들(돌고래, 갈매기)이 1px 미만으로 밀려 떨리지 않게"""
    p = v.reshape(-1, 3); return np.floor((p.min(0) - .05) * PPU) / PPU, np.ceil((p.max(0) + .05) * PPU) / PPU


def bake(name, src):
    """그림 하나를 (그림 RGBA, 원점의 픽셀 자리, 색 입힐 면의 밝기 그림 또는 None) 으로: 면마다 텍스처 색 하나, 빛과 그림자(shadow map), 구석의 어두움, 깊이가 끊기는 곳의 선, 가는 외곽선."""
    tri, uv, tex = MESH[name]().done() if name in MESH else load(os.path.join(src, ART[name] + '.gltf')); nm = os.path.basename(ART.get(name, name)); tri = tri.copy()
    if name in REMAKE: tri, uv = REMAKE[name](tri, uv)
    if name.startswith('cloud'): p = tri.reshape(-1, 3); tri -= (p.min(0) + p.max(0)) / 2
    y = tri[:, :, 1]; h = y.max()
    if nm.startswith('building_') and h > .5:                          # 건물은 지붕이 조금 큰 장난감 비율
        f = 1 + .16 * np.clip(y / h, 0, 1); tri[:, :, 0] *= f; tri[:, :, 2] *= f; tri[:, :, 1] *= .94
    elif nm.startswith('tree'): tri[:, :, [0, 2]] *= 1.15
    if not any(f in nm for f in FLAT):
        tri *= 1.3; c, s = math.cos(YAW), math.sin(YAW); tri = tri @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]).T
    nmodel = len(tri)
    hh = tri[:, :, 1].max(); a, b = tri.reshape(-1, 3).min(0) - [.3, 0, .3 + hh * .62], tri.reshape(-1, 3).max(0) + [.3 + hh * .8, 0, .3]      # 그림자를 받는 바닥 (키만큼 넓게)
    q = np.array([[a[0], 0, a[2]], [b[0], 0, a[2]], [b[0], 0, b[2]], [a[0], 0, b[2]]])
    tri = np.concatenate([tri, np.zeros((2, 3, 3)) + tri[0, 0] if name in SKY else [q[[0, 1, 2]], q[[0, 2, 3]]]])
    k = PPU * SS; v = tri @ R.T; lo, hi = snap(v)
    zb, ib = raster(v, lo, hi, k); H, W = zb.shape; hit = ib >= 0; model = hit & (ib < nmodel)
    lv = tri @ RL.T; llo, lhi = snap(lv)
    zl, _ = raster(lv[:nmodel], llo, lhi, k)
    gx, gy = np.meshgrid(np.arange(W) + .5, np.arange(H) + .5)        # 화면의 각 점이 빛에서 보이는지
    lp = (np.stack([gx / k + lo[0], hi[1] - gy / k, zb], -1) @ R) @ RL.T
    px = np.clip(((lp[..., 0] - llo[0]) * k).astype(int), 0, zl.shape[1] - 1); py = np.clip(((lhi[1] - lp[..., 1]) * k).astype(int), 0, zl.shape[0] - 1)
    lit = np.clip(blur((lp[..., 2] >= zl[py, px] - .035) * 255, SS * .8) / 255, 0, 1)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    n[n @ R[2] < 0] *= -1
    c = uv[:nmodel].mean(1); th, tw = tex.shape[:2]
    alb = tex[np.clip((c[:, 1] % 1 * th).astype(int), 0, th - 1), np.clip((c[:, 0] % 1 * tw).astype(int), 0, tw - 1)]
    tint = np.concatenate([(alb == TINT).all(1), [False, False]]); alb = np.where(tint[:nmodel, None], 0, alb)
    grass = (alb[:, 0] > 140) & (alb[:, 1] > 140) & (alb[:, 2] < 120) & (abs(alb[:, 0] - alb[:, 1]) < 40)   # 팩의 연두색 풀을 지도의 풀색으로
    alb = np.where(grass[:, None], GRASS * (alb[:, 1:2] / 215), alb)
    alb = alb * .9 + 22; g = alb.mean(1, keepdims=True); alb = np.concatenate([np.clip(g + (alb - g) * 1.18, 0, 255), np.zeros((2, 3))])
    shade = .6 + .52 * np.clip(n @ L, 0, 1)[ib] * lit + .06 * np.clip(n[:, 1], 0, 1)[ib]
    col = alb[ib] * shade[..., None] * np.where(lit[..., None] < .5, [.93, .95, 1.06], [1.03, 1.0, .96])
    zn = np.where(model, (zb - lo[2]) / (hi[2] - lo[2]) * 255, 0); mk = blur(model * 255, SS * 5) + 1e-3
    ao = np.clip((blur(zn, SS * 5) / mk * 255 - zn) / 255 * (hi[2] - lo[2]) * 1.5, 0, .3) * model
    zc = np.where(model, zb, 1e9); dz = np.zeros_like(zb)
    for sh in ((0, 1), (0, -1), (1, 0), (-1, 0)): dz = np.maximum(dz, np.roll(zc, sh, (0, 1)) - zc)
    edge = np.clip(blur(((dz > .07) & (dz < 1e8) & model) * 255, SS * .45) / 255 * 1.6, 0, 1) * .38
    dim = ((1 - ao) * (1 - edge))[..., None]; glow = np.clip(col / np.maximum(alb[ib], 1) * 247 * dim, 0, 255)   # 흰 면이었다면 나왔을 밝기
    col = np.clip(col * dim, 0, 255)
    mask = Image.fromarray((model * 255).astype(np.uint8))
    body = np.zeros((H, W, 4)); body[model, :3] = col[model]; body[model, 3] = 255
    floor = np.zeros((H, W, 4)); floor[..., :3] = (30, 50, 60); floor[..., 3] = (hit & ~model) * (1 - lit) * 85
    line = Image.new('RGBA', (W, H), INK + (0,)); line.putalpha(mask.filter(ImageFilter.GaussianBlur(SS * .9)).point(lambda p: 235 if p > 40 else 0))
    out = Image.fromarray(floor.astype(np.uint8), 'RGBA'); out.alpha_composite(line); out.alpha_composite(Image.fromarray(body.astype(np.uint8), 'RGBA'))
    out = out.resize((W // SS, H // SS), Image.LANCZOS); box = out.getchannel('A').point(lambda p: 255 if p > 6 else 0).getbbox()
    tm = tint[ib] & model; tl = None
    if tm.any():
        t = np.zeros((H, W, 4)); t[tm, :3] = glow[tm]; t[tm, 3] = 255; tl = Image.fromarray(t.astype(np.uint8), 'RGBA').resize((W // SS, H // SS), Image.LANCZOS).crop(box)
    return out.crop(box), (-lo[0] * PPU - box[0], hi[1] * PPU - box[1]), tl


if __name__ == '__main__':
    src = sys.argv[1]; dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'planet')
    os.makedirs(dst, exist_ok=True); only = sys.argv[2:]
    old = json.load(open(os.path.join(dst, 'art.json'))) if only else {'art': {}, 'tint': []}; art, tints = old['art'], [t for t in old['tint'] if t not in only]
    for name in only or [*ART, *MESH]:
        im, (ax, ay), tl = bake(name, src)
        im.save(os.path.join(dst, name + '.png'), optimize=True); art[name] = [im.width, im.height, round(float(ax), 1), round(float(ay), 1)]
        if tl: tl.save(os.path.join(dst, name + '_tint.png'), optimize=True); tints.append(name)
    json.dump({**old, 'ppu': PPU, 'art': art, 'tint': tints}, open(os.path.join(dst, 'art.json'), 'w'), separators=(',', ':'))
    print(len(art), 'sprites')
