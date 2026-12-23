# 큰 섬에만 생기는 건축물(src/planet.ts 의 GRAND, MORE)의 그림을 src/assets/planet 에 구워 art.json 에 더한다. bake.py 를 이름 없이 돌리면 art.json 이 새로 쓰이므로 그 뒤에 다시 돌린다.
# 직접 만든 모형 여덟(마을회관, 분수, 대성당, 도서관, 헛간, 종탑, 천문대, 천막)과 KayKit 팩의 건물 넷. 빛, 각도, 외곽선은 bake.py 와 같다.
# 사용: python -I tools/planet/town.py <팩의 Assets/gltf 폴더>
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake as B

B.PAL.update({'roof': (46, 134, 214), 'roofd': (36, 104, 176), 'plaster': (238, 222, 196), 'beam': (142, 86, 54), 'brick': (186, 98, 74), 'rock': (128, 132, 148), 'rockd': (100, 104, 122), 'gold': (246, 196, 72),
              'water': (104, 206, 240), 'teal': (74, 176, 164), 'pave': (206, 196, 180), 'barn': (200, 74, 62), 'hay': (240, 200, 104), 'clock': (255, 250, 232), 'plum': (146, 98, 190), 'leaf': (70, 156, 92)})
B.KEYS[:] = list(B.PAL)
M, ring = B.Mesh, B.ring

def gable(m, x0, x1, y, h, z0, z1, col, wall, o=.07):
    """용마루가 x 방향인 맞배지붕 (o = 처마)"""
    c = (z0 + z1) / 2; a, b, d = z0 - o, z1 + o, o * h / ((z1 - z0) / 2)
    for z in (a, b):
        m.quad((x0 - o, y - d, z), (x1 + o, y - d, z), (x1 + o, y + h, c), (x0 - o, y + h, c), col)
        m.quad((x0 - o, y - d - .05, z), (x1 + o, y - d - .05, z), (x1 + o, y - d, z), (x0 - o, y - d, z), 'beam')
    for x in (x0, x1): m.tri((x, y, z0), (x, y, z1), (x, y + h, c), wall)
    for x in (x0 - o, x1 + o):
        for z in (a, b): m.quad((x, y - d, z), (x, y + h, c), (x, y + h - .07, c), (x, y - d - .07, z), 'beam')

def gablez(m, z0, z1, y, h, x0, x1, col, wall, o=.07):
    n = M(); gable(n, z0, z1, y, h, x0, x1, col, wall, o); m.t += [[(z, y_, x) for x, y_, z in t] for t in n.t]; m.c += n.c

def disc(m, x, y, z, r, col, axis='z', n=12):
    p = [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z) if axis == 'z' else (x, y + r * math.sin(2 * math.pi * i / n), z + r * math.cos(2 * math.pi * i / n)) for i in range(n)]
    for i in range(1, n - 1): m.tri(p[0], p[i], p[i + 1], col)

def dome(m, r, y, h, col, n=14, rib=None, cx=0, cz=0):
    for j in range(5):
        a, b = math.pi / 2 * j / 5, math.pi / 2 * (j + 1) / 5
        for i in range(n):
            p = lambda t, k: (cx + r * math.cos(t) * math.cos(2 * math.pi * k / n), y + h * math.sin(t), cz + r * math.cos(t) * math.sin(2 * math.pi * k / n))
            m.quad(p(a, i), p(a, i + 1), p(b, i + 1), p(b, i), rib if rib and i % 2 else col)

at = lambda poly, x, z: [(a + x, b + z) for a, b in poly]

def win(m, x, y, z, w=.07, h=.13, axis='z'):
    if axis == 'z': m.box(x - w - .02, x + w + .02, y - .02, y + h + .02, z - .01, z + .015, 'beam'); m.box(x - w, x + w, y, y + h, z - .01, z + .03, 'glass')
    else: m.box(x - .01, x + .015, y - .02, y + h + .02, z - w - .02, z + w + .02, 'beam'); m.box(x - .01, x + .03, y, y + h, z - w, z + w, 'glass')

def hall():
    m = M(); m.box(-.72, .72, 0, .14, -.42, .42, 'rock'); m.box(-.66, .66, .14, .62, -.36, .36, 'plaster')
    for x in (-.66, -.3, .3, .66): m.box(x - .03, x + .03, .14, .62, .34, .38, 'beam')
    m.box(-.68, .68, .58, .64, -.38, .38, 'beam'); gable(m, -.66, .66, .64, .36, -.36, .36, 'roof', 'plaster')
    for x in (-.48, .48): win(m, x, .28, .36, .08, .18)
    m.box(-.2, .2, 0, 1.22, .1, .5, 'rock'); m.box(-.24, .24, 1.2, 1.28, .06, .54, 'beam'); m.box(-.18, .18, 1.28, 1.66, .12, .48, 'plaster')
    disc(m, 0, 1.47, .5, .145, 'beam'); disc(m, 0, 1.47, .515, .115, 'clock'); m.box(-.012, .012, 1.47, 1.56, .515, .53, 'navy'); m.box(0, .07, 1.46, 1.485, .515, .53, 'navy')
    disc(m, .2, 1.47, .3, .13, 'clock', 'x'); m.box(-.23, .23, 1.66, 1.72, .07, .53, 'beam')
    m.prism([(-.24, .06), (.24, .06), (.24, .54), (-.24, .54)], 1.72, 2.2, 'roof', top=0); m.prism(at(ring(.03, 6), 0, .3), 2.14, 2.34, 'gold', top=0)
    m.box(-.09, .09, .1, .42, .48, .53, 'dark'); m.box(-.16, .16, 0, .1, .5, .64, 'stone')
    return m

def fountain():
    m = M(); m.prism(ring(.74, 16), 0, .05, 'pave'); m.prism(ring(.52, 16), .05, .24, 'stone'); m.prism(ring(.45, 16), .24, .25, 'water')
    m.prism(ring(.1, 8), .2, .55, 'stone'); m.prism(ring(.13, 12), .5, .6, 'stone', top=1.9); m.prism(ring(.21, 12), .6, .61, 'water'); m.prism(ring(.06, 8), .6, .82, 'stone'); m.prism(ring(.08, 8), .8, .98, 'gold', top=.3)
    for i in range(6):
        a = 2 * math.pi * i / 6; c, s = math.cos(a), math.sin(a)
        for r0, y0, r1, y1 in ((.2, .6, .31, .56), (.31, .56, .37, .25)): m.quad((c * r0 - s * .03, y0, s * r0 + c * .03), (c * r0 + s * .03, y0, s * r0 - c * .03), (c * r1 + s * .03, y1, s * r1 - c * .03), (c * r1 - s * .03, y1, s * r1 + c * .03), 'white')
    for i in range(4):
        x, z = .64 * math.cos(math.pi / 4 + i * math.pi / 2), .64 * math.sin(math.pi / 4 + i * math.pi / 2); m.prism(at(ring(.06, 6), x, z), .05, .16, 'brick'); m.prism(at(ring(.1, 7), x, z), .16, .34, 'leaf', top=.5)
    return m

def cathedral():
    m = M(); m.box(-.95, .8, 0, .1, -.46, .46, 'rockd'); m.box(-.9, .55, .1, .72, -.36, .36, 'stone'); gable(m, -.9, .55, .72, .46, -.36, .36, 'roof', 'stone')
    for x in (-.7, -.35, 0):
        win(m, x, .28, .36, .07, .26); m.box(x + .13, x + .21, .1, .56, .34, .48, 'rock'); m.prism([(x + .13, .34), (x + .21, .34), (x + .21, .48), (x + .13, .48)], .56, .66, 'rockd', top=.3)
    for z in (-.3, .3):
        m.box(.42, .78, .1, 1.2, z - .18, z + .18, 'stone'); m.box(.39, .81, 1.16, 1.23, z - .21, z + .21, 'rockd'); m.prism([(.4, z - .2), (.8, z - .2), (.8, z + .2), (.4, z + .2)], 1.23, 1.98, 'roof', top=0); m.prism(at(ring(.03, 6), .6, z), 1.9, 2.12, 'gold', top=0)
        win(m, .78, .82, z, .06, .22, 'x'); win(m, .6, .82, z + .18, .06, .22)
    disc(m, .8, .8, 0, .12, 'plum', 'x'); m.box(.55, .8, .1, 1.0, -.13, .13, 'stone'); disc(m, .815, .76, 0, .115, 'beam', 'x'); disc(m, .83, .76, 0, .09, 'plum', 'x'); m.box(.8, .83, .1, .46, -.09, .09, 'dark')
    m.box(.8, .95, 0, .06, -.2, .2, 'stone')
    return m

def library():
    m = M(); m.prism(ring(.74, 16), 0, .08, 'pave'); m.prism(ring(.66, 16), .08, .16, 'stone'); m.prism(ring(.44, 14), .16, .74, 'plaster')
    for i in range(12): a = 2 * math.pi * i / 12; m.prism(at(ring(.05, 7), .57 * math.cos(a), .57 * math.sin(a)), .16, .72, 'white')
    m.prism(ring(.65, 16), .72, .84, 'stone'); m.prism(ring(.46, 14), .84, 1.0, 'plaster'); dome(m, .47, 1.0, .44, 'teal', rib='roofd'); m.prism(ring(.09, 8), 1.42, 1.56, 'white'); m.prism(ring(.11, 8), 1.56, 1.74, 'gold', top=0)
    m.box(-.1, .1, .16, .5, .4, .47, 'dark'); m.box(-.2, .2, 0, .08, .62, .84, 'stone')
    return m

def barn():
    m = M(); m.box(-.5, .42, 0, .06, -.42, .42, 'rock'); m.box(-.46, .38, .06, .52, -.36, .36, 'barn')
    for z in (.36,):
        for x in (-.46, -.04, .38): m.box(x - .025, x + .025, .06, .52, z - .01, z + .025, 'white')
    gable(m, -.46, .38, .52, .42, -.36, .36, 'rockd', 'barn')
    m.box(-.2, .12, .06, .42, .35, .39, 'white'); m.box(-.17, .09, .06, .39, .36, .4, 'dark'); m.quad((-.17, .06, .405), (-.13, .06, .405), (.09, .39, .405), (.05, .39, .405), 'white')
    m.prism(at(ring(.2, 12), .66, -.12), 0, 1.0, 'stone'); m.prism(at(ring(.21, 12), .66, -.12), .4, .46, 'rock'); dome(m, .21, 1.0, .2, 'barn', 12, None, .66, -.12)
    for x, z in ((.55, .42), (.74, .3)): m.prism(at(ring(.1, 9), x, z), 0, .16, 'hay')
    m.prism(at(ring(.09, 9), .64, .36), .16, .3, 'hay')
    return m

def bell():
    m = M(); m.box(-.36, .36, 0, .1, -.36, .36, 'rockd'); m.prism([(-.29, -.29), (.29, -.29), (.29, .29), (-.29, .29)], .1, 1.2, 'brick', top=.88); m.box(-.3, .3, 1.18, 1.26, -.3, .3, 'stone')
    for x in (-.22, .22):
        for z in (-.22, .22): m.box(x - .05, x + .05, 1.26, 1.66, z - .05, z + .05, 'stone')
    m.box(-.24, .24, 1.6, 1.66, -.02, .02, 'beam'); m.prism(ring(.14, 10), 1.34, 1.58, 'gold', top=.4); m.box(-.31, .31, 1.66, 1.74, -.31, .31, 'stone'); m.prism([(-.33, -.33), (.33, -.33), (.33, .33), (-.33, .33)], 1.74, 2.22, 'roof', top=0); m.prism(ring(.03, 6), 2.16, 2.36, 'gold', top=0)
    win(m, 0, .62, .285, .05, .2); m.box(-.08, .08, .1, .38, .26, .32, 'dark')
    return m

def observatory():
    m = M(); m.prism(ring(.56, 14), 0, .12, 'rockd'); m.prism(ring(.46, 14), .12, .92, 'rock', top=.9); m.prism(ring(.5, 14), .92, 1.02, 'beam'); m.prism(ring(.42, 14), 1.02, 1.12, 'plaster'); dome(m, .43, 1.12, .42, 'navy')
    n = M(); n.prism(ring(.085, 10), 0, .5, 'gold', top=1.15); n.prism(ring(.1, 10), .5, .56, 'beam'); n.prism(ring(.085, 10), .56, .565, 'sky')
    c, s = math.cos(.85), math.sin(.85); m.t += [[(x * .8 + z * .6 * 0 + (y * s) * .35, 1.28 + y * c - z * s * .9, .18 + y * s * .9 + z * c) for x, y, z in t] for t in n.t]; m.c += n.c
    for x in (-.2, .2): win(m, x, .5, .41, .06, .18)
    m.box(-.09, .09, .12, .42, .42, .48, 'dark')
    return m

def fair():
    m = M(); n = 12; R0, R1 = ring(.62, n), ring(.68, n)
    for i in range(n):
        a, b, c, d = R0[i], R0[(i + 1) % n], R1[i], R1[(i + 1) % n]; col = 'coral' if i % 2 else 'white'
        m.quad((a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], .46, b[1]), (a[0], .46, a[1]), 'white' if i % 2 else 'coral')
        m.quad((c[0], .42, c[1]), (d[0], .42, d[1]), (d[0] * .3, .92, d[1] * .3), (c[0] * .3, .92, c[1] * .3), col); m.quad((c[0], .34, c[1]), (d[0], .34, d[1]), (d[0], .42, d[1]), (c[0], .42, c[1]), 'gold')
        m.tri((c[0] * .3, .92, c[1] * .3), (d[0] * .3, .92, d[1] * .3), (0, 1.24, 0), col)
    m.box(-.015, .015, 1.2, 1.52, -.015, .015, 'rope'); m.tri((0, 1.52, 0), (.26, 1.44, .06), (0, 1.36, 0), 'roof'); m.box(-.12, .12, 0, .32, .58, .63, 'dark')
    return m

MINE = {f.__name__: f for f in (hall, fountain, cathedral, library, barn, bell, observatory, fair)}
def range_(i):
    """활터를 한 채로: 탑을 빼고, 탑에 걸린 과녁을 키워 집 벽 앞에 세움 (아래쪽은 앞 칸에 가려지므로 왼쪽에)"""
    if i in (0, 1, 2, 3, 4, 5, 7, 12, 13, 14, 17, 18, 36, 40): return (1.12, 1.12, 1.12), (0, 0, -.1)       # 집
    if i in (58, 60, 67, 72, 75, 77): return (1.5, 1.5, 1.5), (-1.32, -1.13, -.1)                             # 과녁
    if i in (15, 16, *range(19, 30), 31, 34, 35, 38, 39, 41, 42, 48, 50, 51): return (1.1, 1.1, 1.1), (.12, 0, -.3)   # 화살 통, 창 걸이

B.REMAKE['archery'] = B.remake(range_)
PACK = {'barracks': 'barracks', 'archery': 'archeryrange', 'mine': 'mine', 'tower_b': 'tower_B'}
B.MESH.update(MINE); B.ART.update({k: f'buildings/blue/building_{v}_blue' for k, v in PACK.items()})
if __name__ == '__main__':
    dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'planet'); p = os.path.join(dst, 'art.json'); meta = json.load(open(p))
    for k in [*MINE, *PACK]:
        im, (x, y), _ = B.bake(k, sys.argv[1]); im.save(os.path.join(dst, k + '.png'), optimize=True); meta['art'][k] = [im.width, im.height, round(float(x), 1), round(float(y), 1)]
    json.dump(meta, open(p, 'w'), separators=(',', ':')); print(len(meta['art']), 'sprites')
