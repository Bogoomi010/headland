# 분재 정원 마을: 섬 위의 건물, 나무, 바위, 밭, 구름을 모두 직접 만든 모형으로 굽는다 (바깥 에셋 팩을 쓰지 않음). 빛, 각도, 외곽선은 bake.py 와 같다.
# 특징: 처마 끝이 들린 기와지붕(eaves), 흰 벽과 나무 기둥, 층층이 다듬은 소나무(pine)
# work_1 ~ work_6: branch 의 구현 크기에 따라 커지는 건물 (말뚝 친 터, 오두막, 살림집, 안뜰 있는 큰 집, 오층탑, 나무 성)
# 사용: python tools/planet/own.py [그림 이름...] (Pillow, numpy)
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake as B
import town as T

B.PAL.update({'blue': (62, 104, 172), 'blued': (48, 84, 146), 'red': (232, 92, 80), 'persim': (218, 100, 62), 'persimd': (186, 78, 48), 'mustard': (232, 178, 70), 'mustardd': (204, 148, 50), 'moss': (92, 156, 104), 'mossd': (70, 130, 84),
              'slate': (84, 98, 122), 'slated': (66, 78, 102), 'wall': (248, 240, 222), 'timber': (112, 74, 56), 'bark': (124, 84, 62), 'barkd': (98, 64, 50), 'pine': (52, 138, 98), 'pined': (40, 114, 84), 'pinel': (92, 172, 112),
              'bloom': (246, 164, 186), 'bloomd': (228, 134, 164), 'grass': (150, 212, 118), 'earth': (150, 104, 74), 'soil': (134, 90, 66), 'rice': (236, 194, 88), 'riced': (216, 168, 64), 'sprout': (120, 184, 90),
              'cloth': (252, 238, 208), 'ember': (255, 150, 60), 'lantern': (238, 84, 66), 'iron': (78, 84, 100), 'cloud': (252, 252, 252), 'gravel': (222, 212, 194)})
B.KEYS[:] = list(B.PAL)
M, ring, at, dome, disc, win = B.Mesh, B.ring, T.at, T.dome, T.disc, T.win
ROOFS = {'blue': 'blue', 'red': 'persim', 'yellow': 'mustard', 'green': 'moss'}


def eaves(m, x0, x1, z0, z1, y, h, col, o=.14, lift=.1, nu=4, ns=8, gold=False):
    """처마 끝이 들린 기와지붕. x0..z1 = 벽, o = 처마, lift = 모서리가 들린 높이. 기와 골은 세로줄 색을 번갈아 나타냄"""
    a, b, c, d = x0 - o, x1 + o, z0 - o, z1 + o; w, l = b - a, d - c; cx, cz = (a + b) / 2, (c + d) / 2
    rx, rz = max(w - l, 0) / 2 + (.04 if w >= l else 0), max(l - w, 0) / 2 + (.04 if l > w else 0)
    def p(side, s, u):
        X, Z = (w / 2) * (1 - u) + rx * u, (l / 2) * (1 - u) + rz * u
        x, z = {0: (s * X, Z), 1: (s * X, -Z), 2: (X, s * Z), 3: (-X, s * Z)}[side]
        return (cx + x, y - .03 + h * (.45 * u + .55 * u * u) + lift * (1 - u) ** 2 * abs(s) ** 4, cz + z)
    for side in range(4):
        for i in range(ns):
            s0, s1 = -1 + 2 * i / ns, -1 + 2 * (i + 1) / ns
            for j in range(nu): m.quad(p(side, s0, j / nu), p(side, s1, j / nu), p(side, s1, (j + 1) / nu), p(side, s0, (j + 1) / nu), col + 'd' if i % 2 else col)
            q, r = p(side, s0, 0), p(side, s1, 0); m.quad(q, r, (r[0], r[1] - .05, r[2]), (q[0], q[1] - .05, q[2]), 'timber')
    top = y - .03 + h; e = .045
    m.box(cx - rx - e, cx + rx + e, top - .03, top + .05, cz - rz - e, cz + rz + e, 'gold' if gold else col + 'd')
    for sx, sz in {(-1, -1), (1, 1)}: m.prism(at(ring(.05, 6), cx + sx * rx, cz + sz * rz), top + .03, top + .15, 'gold' if gold else col + 'd', top=.3)


T.gable = lambda m, x0, x1, y, h, z0, z1, col, wall, o=.07: eaves(m, x0, x1, z0, z1, y + .02, h, 'slate' if col == 'rockd' else 'blue', o=.12)   # town.py 의 건물도 같은 지붕으로


def walls(m, x0, x1, z0, z1, y0, y1, wall='wall', posts=3):
    m.box(x0, x1, y0, y1, z0, z1, wall)
    for i in range(posts):
        x = x0 + (x1 - x0) * i / (posts - 1); m.box(x - .025, x + .025, y0, y1, z1 - .01, z1 + .025, 'timber')
    for z in (z0, z1): m.box(x1 - .01, x1 + .025, y0, y1, z - .025, z + .025, 'timber')
    m.box(x0, x1 + .02, y0, y0 + .05, z1 - .01, z1 + .02, 'timber'); m.box(x1 - .01, x1 + .02, y0, y0 + .05, z0, z1, 'timber')


def base(m, x0, x1, z0, z1, h=.08): m.box(x0 - .08, x1 + .08, 0, h, z0 - .08, z1 + .08, 'rock', cap='stone')
def door(m, x, y, z, w=.08, h=.26): m.box(x - w, x + w, y, y + h, z - .01, z + .035, 'dark'); m.box(x - .008, x + .008, y, y + h, z, z + .045, 'timber')
def moon(m, x, y, z, r=.09): disc(m, x, y, z + .03, r + .025, 'timber'); disc(m, x, y, z + .045, r, 'glass'); m.box(x - .01, x + .01, y - r, y + r, z + .046, z + .055, 'timber'); m.box(x - r, x + r, y - .01, y + .01, z + .046, z + .055, 'timber')
def lamp(m, x, y, z, r=.055): m.prism(at(ring(r * .7, 8), x, z), y, y + r, 'lantern', top=1.4); m.prism(at(ring(r, 8), x, z), y + r, y + r * 2.2, 'lantern', top=.7); m.box(x - .008, x + .008, y + r * 2.2, y + r * 3.4, z - .008, z + .008, 'timber')


def tube(m, pts, rad, col, n=8):
    """pts 를 잇는 굵기 rad 의 관 (줄기, 가지)"""
    rows = []
    for (x, y, z), r in zip(pts, rad): rows.append([(x + r * math.cos(2 * math.pi * i / n), y, z + r * math.sin(2 * math.pi * i / n)) for i in range(n)])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): m.quad(a[i], a[(i + 1) % n], b[(i + 1) % n], b[i], col if i % 2 else col + 'd')


def pad(m, x, y, z, r, h, cols, seed=0, n=9):
    """다듬은 잎 한 층: 울퉁불퉁한 납작한 돔. cols = (윗면, 옆면)"""
    g = random.Random(seed); k = [1 + g.uniform(-.13, .1) for _ in range(n)]
    lev = [(0.0, .82), (.3, 1.0), (.68, .8), (.93, .42)]
    rows = [[(x + r * f * k[i] * math.cos(2 * math.pi * i / n + j * .3), y + h * t, z + r * f * k[i] * math.sin(2 * math.pi * i / n + j * .3)) for i in range(n)] for j, (t, f) in enumerate(lev)]
    for j in range(3):
        for i in range(n): m.quad(rows[j][i], rows[j][(i + 1) % n], rows[j + 1][(i + 1) % n], rows[j + 1][i], cols[0] if j else cols[1])
    for i in range(n): m.tri(rows[3][i], rows[3][(i + 1) % n], (x, y + h, z), cols[0])


def stone(m, x, z, r, h, seed, col='stone', n=7, y=0.0):
    g = random.Random(seed); k = [1 + g.uniform(-.2, .15) for _ in range(n)]; lev = [(0, 1.0), (.55, .92), (1.0, .5)]
    rows = [[(x + r * f * k[i] * math.cos(2 * math.pi * i / n), y + h * t * (1 + (.18 * math.sin(i * 2.1 + seed) if t == 1 else 0)), z + r * f * k[i] * math.sin(2 * math.pi * i / n)) for i in range(n)] for t, f in lev]
    for a, b in zip(rows, rows[1:]):
        for i in range(n): m.quad(a[i], a[(i + 1) % n], b[(i + 1) % n], b[i], col)
    for i in range(1, n - 1): m.tri(rows[2][0], rows[2][i], rows[2][i + 1], col)


def ball(m, x, y, z, r, col, sy=.8, n=9, k=5):
    p = lambda i, j: (x + r * math.sin(math.pi * j / k) * math.cos(2 * math.pi * i / n), y + r * sy * math.cos(math.pi * j / k), z + r * math.sin(math.pi * j / k) * math.sin(2 * math.pi * i / n))
    for j in range(k):
        for i in range(n): m.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), col)


GREEN, PINK = ('pine', 'pined'), ('bloom', 'bloomd')
def pine(m, x=0.0, z=0.0, s=1.0, cols=GREEN, seed=1, y=0.0):
    """분재 소나무: 굽은 줄기에 어긋나게 얹힌 잎 네 층"""
    q = lambda a, b, c: (x + a * s, y + b * s, z + c * s)
    tube(m, [q(0, 0, 0), q(.1, .22, 0), q(.02, .46, .02), q(-.08, .7, 0), q(0, 1.0, 0)], [.13 * s, .085 * s, .075 * s, .06 * s, .04 * s], 'bark')
    for i, (a, b, c, r, h) in enumerate(((.24, .4, .06, .27, .17), (-.24, .56, .06, .27, .17), (.12, .76, -.04, .25, .17), (-.03, .96, .02, .22, .2))): pad(m, *q(a, b, c), r * s, h * s, cols, seed + i)


def house(col, floors=1, chimney=True):
    m = M(); base(m, -.5, .42, -.34, .34); walls(m, -.5, .42, -.34, .34, .08, .5, posts=4); door(m, -.04, .08, .34); moon(m, -.34, .3, .34); moon(m, .26, .3, .34); win(m, .42, .22, 0, .1, .15, 'x')
    if floors == 1: eaves(m, -.5, .42, -.34, .34, .52, .4, col); c = (-.3, .62, 1.06, -.14)
    else:
        eaves(m, -.5, .42, -.34, .34, .52, .2, col, o=.17); walls(m, -.36, .28, -.23, .23, .62, .96, posts=4)
        for x in (-.25, .17): win(m, x, .7, .23, .05, .14)
        win(m, .28, .7, 0, .07, .14, 'x'); eaves(m, -.36, .28, -.23, .23, .98, .36, col); c = (-.24, 1.04, 1.44, -.1)
        lamp(m, -.5, .3, .5); lamp(m, .42, .3, .5)
    if chimney: x, y0, y1, z = c; m.box(x - .065, x + .065, y0, y1, z - .065, z + .065, 'brick'); m.box(x - .085, x + .085, y1 - .05, y1, z - .085, z + .085, 'rock')
    return m


def pagoda(n, w=.42, col='blue', foot=.1, step=.42, gold=True):
    m = M(); m.box(-w - .16, w + .16, 0, foot, -w - .16, w + .16, 'rock', cap='stone'); y = foot
    for i in range(n):
        k = w * (1 - .13 * i); h = step * (1 - .05 * i); walls(m, -k, k, -k, k, y, y + h * .62, posts=4)
        if i == 0: door(m, 0, y, k, .09, .22)
        else: win(m, 0, y + .06, k, .06, .12); win(m, k, y + .06, 0, .06, .12, 'x')
        y += h * .62; last = i == n - 1; eaves(m, -k, k, -k, k, y + .02, .34 if last else h * .42, col, o=.2, lift=.12, ns=6, gold=gold and last); y += h * .3
    y += .22; m.prism(ring(.025, 6), y - .1, y + .42, 'gold')
    for j in range(3): m.prism(ring(.075 - j * .015, 8), y + .06 + j * .1, y + .1 + j * .1, 'gold')
    return m


def tent():
    m = M(); a, b, z0, z1, h = -.42, .42, -.42, .42, .62
    for i in range(6):
        p, q = z0 + (z1 - z0) * i / 6, z0 + (z1 - z0) * (i + 1) / 6
        for s in (a, b): m.quad((s, 0, p), (s, 0, q), (0, h, q), (0, h, p), 'persim' if i % 2 else 'cloth')
    m.tri((a, 0, z0), (b, 0, z0), (0, h, z0), 'cloth'); m.tri((a, 0, z1 - .06), (b, 0, z1 - .06), (0, h, z1 - .06), 'timber'); m.box(-.02, .02, 0, h + .12, z1 - .02, z1 + .02, 'timber'); stone(m, .36, .62, .08, .09, 3); stone(m, .5, .58, .07, .08, 4); m.prism(at(ring(.05, 6), .43, .66), 0, .16, 'ember', top=0)
    return m

def well():
    m = M(); m.prism(ring(.34, 10), 0, .3, 'stone'); m.prism(ring(.36, 10), .26, .32, 'rock'); m.prism(ring(.26, 10), .32, .325, 'water')
    for x in (-.34, .34): m.box(x - .035, x + .035, 0, .86, -.035, .035, 'timber')
    m.box(-.36, .36, .7, .75, -.025, .025, 'bark'); m.box(-.01, .01, .44, .72, -.01, .01, 'rope'); m.prism(ring(.08, 8), .36, .48, 'wood', top=1.2); eaves(m, -.34, .34, -.16, .16, .86, .24, 'slate', o=.12, ns=6); return m

def lumbermill():
    m = M(); base(m, -.62, .22, -.4, .22, .06)
    for x in (-.58, -.18, .2):
        for z in (-.36, .18): m.box(x - .04, x + .04, .06, .6, z - .04, z + .04, 'timber')
    m.box(-.6, .2, .06, .6, -.38, -.34, 'wood'); eaves(m, -.6, .22, -.38, .2, .62, .32, 'moss'); m.box(-.5, .5, .2, .27, -.08, .04, 'wood', cap='crate')
    disc(m, .02, .34, .07, .17, 'iron'); disc(m, .02, .34, .08, .13, 'stone'); m.box(.14, .62, .27, .39, -.1, .06, 'bark', cap='crate')
    for i, (x, y) in enumerate(((.4, .09), (.6, .09), (.8, .09), (.5, .25), (.7, .25))): log(m, x, y, .1, .66, .09)
    return m

def log(m, x, y, z0, z1, r, n=8):
    p = [(math.cos(2 * math.pi * i / n) * r, math.sin(2 * math.pi * i / n) * r) for i in range(n)]
    for i in range(n): (a, b), (c, d) = p[i], p[(i + 1) % n]; m.quad((x + a, y + b, z0), (x + c, y + d, z0), (x + c, y + d, z1), (x + a, y + b, z1), 'bark' if i % 2 else 'barkd')
    disc(m, x, y, z1, r, 'crate', n=n); disc(m, x, y, z1 + .004, r * .5, 'wood', n=n)

HUB = (0.0, 1.06, .5)
def mill_body():
    m = M(); m.prism(ring(.5, 8), 0, .12, 'rock'); m.prism(ring(.43, 8), .12, .3, 'stone', top=.96); m.prism(ring(.41, 8), .3, 1.0, 'wall', top=.76); m.prism(ring(.35, 8), .62, .67, 'timber'); m.prism(ring(.36, 8), .98, 1.06, 'timber')
    door(m, 0, .12, .4, .08, .28); win(m, 0, .7, .32, .05, .13); m.prism(ring(.5, 12), 1.05, 1.24, 'persim', top=.62); m.prism(ring(.31, 12), 1.24, 1.56, 'persimd', top=0); m.prism(ring(.04, 6), 1.5, 1.68, 'gold', top=.2); m.box(-.04, .04, 1.02, 1.1, .2, .48, 'timber'); return m
def mill_sails(deg):
    """돛 날개 넷을 deg 도 돌린 것 (hub 를 중심으로, 앞을 봄)"""
    m = M(); m.box(-.03, .03, -.62, .62, 0, .03, 'timber'); m.box(-.62, .62, -.03, .03, 0, .03, 'timber')
    for q in range(4):
        c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][q]; f = lambda x, y, z: (x * c - y * s, x * s + y * c, z)
        m.quad(f(.03, .16, .02), f(.2, .2, .05), f(.23, .6, .05), f(.03, .6, .02), 'cloth'); m.quad(f(.03, .36, .045), f(.215, .38, .06), f(.217, .42, .06), f(.03, .4, .045), 'persim')
    disc(m, 0, 0, .06, .08, 'gold', n=8); a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    m.t = [[(HUB[0] + x * c - y * s, HUB[1] + x * s + y * c, HUB[2] + z) for x, y, z in t] for t in m.t]; return m
def windmill(deg=20):
    m, n = mill_body(), mill_sails(deg); m.t += n.t; m.c += n.c; return m

def market():
    m = M(); base(m, -.6, .5, -.3, .3, .05)
    for x in (-.58, .48):
        for z in (-.28, .28): m.box(x - .03, x + .03, .05, 1.0 if z < 0 else .84, min(z, .08) - .03, min(z, .08) + .03, 'timber')
    m.box(-.56, .46, .05, .3, .2, .5, 'wood', cap='crate'); m.box(-.58, .48, .05, .96, -.31, -.27, 'wall')
    for i in range(8):
        x0, x1 = -.68 + i * 1.26 / 8, -.68 + (i + 1) * 1.26 / 8; c = 'lantern' if i % 2 else 'cloth'; m.quad((x0, 1.02, -.36), (x1, 1.02, -.36), (x1, .8, .14), (x0, .8, .14), c); m.quad((x0, .8, .14), (x1, .8, .14), (x1, .71, .15), (x0, .71, .15), c)
    for i, (x, c) in enumerate(((-.42, 'lantern'), (-.18, 'mustard'), (.06, 'sprout'), (.3, 'persim'))):
        for a, b, y in ((-.05, 0, .3), (.05, .02, .3), (0, .08, .3), (0, .03, .37)): ball(m, x + a, y + .04, .32 + b, .07, c, 1, 6, 4)
    for x, z in ((.68, .2), (.72, -.08)): m.box(x - .1, x + .1, 0, .18, z - .1, z + .1, 'wood', cap='sprout')
    lamp(m, -.62, .5, .2); return m

def smithy():
    m = M(); base(m, -.42, .5, -.38, .3); walls(m, -.42, .5, -.38, .3, .08, .54, 'wall', 4); eaves(m, -.42, .5, -.38, .3, .56, .38, 'slate')
    m.box(-.74, -.42, 0, .62, -.34, .06, 'brick'); m.prism([(-.72, -.32), (-.44, -.32), (-.44, .04), (-.72, .04)], .62, .84, 'brick', top=.55); m.box(-.67, -.49, .8, 1.36, -.23, -.05, 'brick'); m.box(-.7, -.46, 1.3, 1.38, -.26, -.02, 'rock')
    m.box(-.68, -.48, .1, .34, .05, .08, 'ember'); door(m, .04, .08, .3, .12, .3); moon(m, .34, .32, .3, .07)
    m.box(-.3, -.12, 0, .14, .5, .64, 'bark'); m.box(-.36, -.04, .14, .24, .49, .65, 'iron'); m.prism(at(ring(.1, 9), .3, .56), 0, .22, 'wood', top=1.1); m.prism(at(ring(.09, 9), .3, .56), .22, .225, 'water'); return m

def teahouse():
    m = house('persim', 2, False); m.box(-.62, -.5, .06, .1, -.3, .5, 'wood'); m.box(-.6, .5, .05, .09, .36, .62, 'crate')
    for x in (-.56, .46): m.box(x - .025, x + .025, 0, .46, .57, .62, 'timber')
    m.prism(at(ring(.1, 9), .66, .3), 0, .22, 'wood', top=.95); m.prism(at(ring(.09, 9), .7, .06), 0, .22, 'wood', top=.95); lamp(m, -.18, .28, .56, .06); lamp(m, .12, .28, .56, .06); return m

def lookout(stone_base):
    m = M()
    if stone_base:
        m.prism([(-.4, -.4), (.4, -.4), (.4, .4), (-.4, .4)], 0, .62, 'stone', top=.78); m.box(-.3, .3, .62, .68, -.3, .3, 'rock'); walls(m, -.26, .26, -.26, .26, .68, 1.12, posts=3); door(m, 0, .02, .39, .08, .24); win(m, -.12, .8, .26, .05, .16); win(m, .12, .8, .26, .05, .16); y = 1.14
    else:
        for x in (-1, 1):
            for z in (-1, 1): m.quad((x * .36 - .035, 0, z * .36), (x * .36 + .035, 0, z * .36), (x * .24 + .035, 1.0, z * .24), (x * .24 - .035, 1.0, z * .24), 'timber'); m.quad((x * .36, 0, z * .36 - .035), (x * .36, 0, z * .36 + .035), (x * .24, 1.0, z * .24 + .035), (x * .24, 1.0, z * .24 - .035), 'timber')
        for y0 in (.3, .66): r = .36 - .12 * y0; m.box(-r, r, y0, y0 + .05, r - .02, r + .02, 'bark'); m.box(r - .02, r + .02, y0, y0 + .05, -r, r, 'bark'); m.box(-r, r, y0, y0 + .05, -r - .02, -r + .02, 'bark')
        m.box(-.34, .34, 1.0, 1.06, -.34, .34, 'wood', cap='crate'); m.box(-.33, .33, 1.06, 1.2, .3, .33, 'wood'); m.box(.3, .33, 1.06, 1.2, -.33, .33, 'wood')
        for x in (-.28, .28):
            for z in (-.28, .28): m.box(x - .025, x + .025, 1.06, 1.5, z - .025, z + .025, 'timber')
        m.prism(ring(.09, 8), 1.26, 1.42, 'gold', top=.5); y = 1.5
    eaves(m, -.28, .28, -.28, .28, y, .36, 'moss' if stone_base else 'blue', o=.16, ns=6); return m

def keep(s=1.0):
    """돌 축대 위의 삼층 성"""
    m = M(); m.prism([(-.8, -.62), (.8, -.62), (.8, .62), (-.8, .62)], 0, .5, 'stone', top=.84); y = .5
    for i, (w, d, h) in enumerate(((.6, .44, .34), (.45, .33, .32), (.3, .24, .3))):
        walls(m, -w, w, -d, d, y, y + h, posts=5 - i)
        for x in ((-.36, -.12, .12, .36), (-.24, 0, .24), (-.12, .12))[i]: win(m, x, y + .1, d, .045, .12)
        win(m, w, y + .1, 0, .07, .12, 'x'); y += h; eaves(m, -w, w, -d, d, y + .02, .4 if i == 2 else .2, 'slate', o=.18, lift=.13, gold=i == 2); y += .13
    m.box(-.14, .14, .02, .34, .5, .62, 'dark'); m.box(-.2, .2, 0, .06, .58, .8, 'rock'); return m

def barracks():
    m = M(); base(m, -.8, .8, -.52, -.08); walls(m, -.8, .8, -.52, -.08, .08, .5, posts=6); eaves(m, -.8, .8, -.52, -.08, .52, .34, 'blue', ns=12)
    for x in (-.5, 0, .5): door(m, x, .08, -.08, .08, .28)
    for i in range(9):
        for x, z in ((-.84 + i * .21, .62),): m.box(x - .025, x + .025, 0, .28, z - .025, z + .025, 'timber')
    m.box(-.84, .84, .18, .22, .6, .64, 'bark'); m.box(.82, .86, .18, .22, -.1, .62, 'bark')
    for x, c in ((-.62, 'lantern'), (.62, 'mustard')): m.box(x - .015, x + .015, 0, .9, .3, .33, 'timber'); m.quad((x, .88, .32), (x + .2, .88, .32), (x + .2, .4, .32), (x, .4, .32), c)
    m.box(-.2, .2, 0, .05, .16, .44, 'gravel'); return m

def archery():
    m = M(); base(m, -.62, .1, -.5, 0, .06); walls(m, -.62, .1, -.5, 0, .06, .44, posts=4); door(m, -.26, .06, 0, .1, .26); eaves(m, -.62, .1, -.5, 0, .46, .3, 'mustard')
    for x, z, y in ((.5, -.1, .5), (.1, .5, .42)):
        m.box(x - .16, x - .12, 0, y + .1, z - .06, z - .02, 'timber'); m.box(x + .12, x + .16, 0, y + .1, z - .06, z - .02, 'timber')
        for r, c, e in ((.24, 'cloth', 0), (.17, 'lantern', .01), (.1, 'cloth', .02), (.045, 'lantern', .03)): disc(m, x, y, z + e, r, c)
    m.box(-.6, -.36, 0, .2, .3, .42, 'wood'); return m

def mine():
    m = M(); stone(m, -.1, -.24, .74, .86, 5, 'rock', 9); stone(m, .5, -.14, .42, .5, 8, 'stone'); stone(m, -.62, -.02, .36, .42, 2, 'stone'); pad(m, -.16, .78, -.26, .34, .14, ('grass', 'sprout'), 3)
    m.box(-.26, .2, 0, .46, .3, .46, 'timber'); m.box(-.2, .14, 0, .4, .44, .47, 'iron'); m.box(-.32, .26, .44, .53, .28, .5, 'bark')
    for x in (-.14, .08): m.box(x - .015, x + .015, 0, .03, .46, .92, 'iron')
    m.box(-.18, .12, .06, .24, .6, .84, 'wood', cap='iron'); ball(m, -.08, .27, .72, .08, 'gold', .8, 6, 4); ball(m, .04, .27, .7, .07, 'sky', .8, 6, 4); lamp(m, .32, .28, .5); return m

def hexed(r): return [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in (30, 90, 150, 210, 270, 330)]
def field(ripe):
    m = M(); m.prism(hexed(1.04), 0, .05, 'soil', top=.98)
    for i in range(7):
        z = -.72 + i * .24; w = .86 * min(1, (1.0 - abs(z)) / .5)
        if ripe: m.box(-w, w, .05, .2, z - .075, z + .075, 'riced', cap='rice')
        else:
            m.box(-w, w, .05, .08, z - .07, z + .07, 'earth')
            for j in range(int(w * 2 / .22)): m.prism(at(ring(.045, 5), -w + .11 + j * .22, z), .08, .18, 'sprout', top=.2)
    return m

def grove():
    m = M()
    for i, (x, z, s) in enumerate(((-.5, -.42, .72), (.1, -.52, .82), (.58, -.2, .7), (-.24, .02, .84), (-.68, .2, .62), (.32, .28, .74), (-.18, .56, .6))): pine(m, x, z, s, GREEN if i % 3 else ('pinel', 'pine'), i * 7)
    return m
def stump():
    m = M(); tube(m, [(0, 0, 0), (0, .06, 0), (0, .2, 0)], [.17, .12, .11], 'bark'); disc2(m, 0, .2, 0, .11, 'crate'); disc2(m, 0, .204, 0, .055, 'wood'); return m
def disc2(m, x, y, z, r, col, n=9):
    p = [(x + r * math.cos(2 * math.pi * i / n), y, z + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    for i in range(1, n - 1): m.tri(p[0], p[i], p[i + 1], col)
def hill():
    m = M(); g = random.Random(4); p = [(.86 * k * math.cos(2 * math.pi * i / 11), .74 * k * math.sin(2 * math.pi * i / 11)) for i in range(11) for k in [1 + g.uniform(-.1, .08)]]
    m.prism(p, 0, .24, 'earth', top=.95); m.prism([(x * .97, z * .97) for x, z in p], .22, .36, 'grass', top=.84); pad(m, -.2, .34, -.1, .42, .16, ('grass', 'sprout'), 2); stone(m, .42, .2, .14, .12, 6, y=.33); return m
def mountain():
    m = M()
    for x, z, r, h, s in ((-.1, -.2, .62, 1.24, 1), (.44, .06, .44, .78, 4), (-.54, .12, .4, .62, 9)):
        k = [1 + random.Random(s * 31 + i).uniform(-.16, .12) for i in range(8)]; f = lambda i, t, w: (x + r * w * k[i % 8] * math.cos(2 * math.pi * i / 8), h * t, z + r * w * k[i % 8] * math.sin(2 * math.pi * i / 8))
        for i in range(8):
            m.quad(f(i, 0, 1), f(i + 1, 0, 1), f(i + 1, .45, .66), f(i, .45, .66), 'mossd' if i % 2 else 'moss'); m.quad(f(i, .45, .66), f(i + 1, .45, .66), f(i + 1, .76, .32), f(i, .76, .32), 'rock'); m.tri(f(i, .76, .32), f(i + 1, .76, .32), (x, h, z), 'cloud')
    return m
def barrow():
    m = M(); m.prism([(-.18, -.14), (.2, -.14), (.2, .14), (-.18, .14)], .12, .32, 'wood', top=1.25, cap='soil')
    for z in (-.12, .12): m.box(-.56, -.12, .2, .24, z - .02, z + .02, 'timber'); m.box(-.2, -.16, 0, .16, z - .02, z + .02, 'timber')
    disc(m, .32, .11, .03, .11, 'iron', n=10); disc(m, .32, .11, .035, .06, 'crate', n=8); m.box(.1, .34, .1, .14, -.02, .02, 'timber'); ball(m, .02, .34, 0, .12, 'sprout', .6, 7, 4); return m
def lumber():
    m = M()
    for x, y in ((-.26, .12), (0, .12), (.26, .12), (-.13, .33), (.13, .33), (0, .54)): log(m, x, y, -.42, .42, .125)
    for x in (-.42, .42): m.box(x - .025, x + .025, 0, .36, .1, .15, 'timber')
    return m
def cloud(parts):
    m = M()
    for x, y, z, r in parts: ball(m, x, y, z, r, 'cloud', .72, 10, 6)
    return m


# ---------- 구현 크기에 따라 커지는 건물 ----------
def work_1():
    """말뚝과 줄을 친 터, 묘목 하나"""
    m = M(); m.box(-.42, .42, 0, .03, -.36, .36, 'earth')
    for x in (-.42, .42):
        for z in (-.36, .36): m.box(x - .025, x + .025, 0, .24, z - .025, z + .025, 'wood')
    for z in (-.36, .36): m.box(-.42, .42, .17, .19, z - .008, z + .008, 'cloth')
    for x in (-.42, .42): m.box(x - .008, x + .008, .17, .19, -.36, .36, 'cloth')
    tube(m, [(0, .03, 0), (.02, .14, 0), (0, .26, 0)], [.025, .02, .015], 'bark'); pad(m, .05, .2, 0, .1, .08, ('pinel', 'pine'), 1); pad(m, -.03, .28, 0, .09, .09, ('pinel', 'pine'), 2); return m
def work_2():
    """초가 오두막"""
    m = M(); walls(m, -.32, .3, -.26, .26, 0, .34, posts=3); door(m, -.02, 0, .26, .08, .24); win(m, .3, .12, 0, .07, .12, 'x'); eaves(m, -.32, .3, -.26, .26, .35, .36, 'mustard', o=.13, lift=0); m.box(.42, .6, 0, .12, .1, .36, 'wood', cap='sprout'); return m
def work_3():
    """담장과 소나무가 있는 살림집"""
    m = house('moss', 1, False); pine(m, .82, .12, .8, seed=5)
    for x0, x1 in ((-.78, -.2), (.14, .98)): m.box(x0, x1, 0, .16, .62, .7, 'wall'); m.box(x0 - .03, x1 + .03, .16, .21, .59, .73, 'slate')
    for i in range(3): m.box(-.12, .06, 0, .02, .42 + i * .16, .52 + i * .16, 'stone')
    return m
def shift(m, n, dx, dz, s=1.0, dy=0.0): m.t += [[(x * s + dx, y * s + dy, z * s + dz) for x, y, z in t] for t in n.t]; m.c += n.c
def work_4():
    """안뜰을 둘러싼 큰 집: 두 층 본채, 양쪽 채, 대문, 연못"""
    m = M(); m.box(-1.36, 1.36, 0, .06, -1.05, 1.05, 'rock', cap='gravel'); shift(m, house('blue', 2, False), .04, -.62, 1.25, .06)
    for sx in (-1, 1): a, b = sorted((sx * 1.24, sx * .84)); walls(m, a, b, -.3, .72, .06, .48, posts=3); eaves(m, a, b, -.3, .72, .5, .3, 'blue', o=.12); win(m, b, .2, .2, .12, .14, 'x')
    for x0, x1 in ((-1.3, -.34), (.34, 1.3)): m.box(x0, x1, .06, .26, .94, 1.02, 'wall'); m.box(x0 - .02, x1 + .02, .26, .32, .9, 1.06, 'slate')
    for x in (-.3, .3): m.box(x - .05, x + .05, .06, .6, .93, 1.03, 'lantern')
    eaves(m, -.34, .34, .9, 1.06, .62, .2, 'slate', o=.12, ns=6); m.prism([(x * 1.3 - .34, z + .34) for x, z in ring(.26, 11)], .06, .1, 'stone'); m.prism([(x * 1.3 - .34, z + .34) for x, z in ring(.2, 11)], .1, .105, 'water'); pine(m, .42, .36, .72, seed=8, y=.06); return m
def work_5():
    """오층탑과 곁채, 벚나무"""
    m = M(); m.box(-1.3, 1.3, 0, .08, -1.1, 1.1, 'rock', cap='gravel'); shift(m, pagoda(5, .56, 'persim', .14, .5), 0, -.2, 1.15, .08); shift(m, house('slate', 1, False), -.92, .62, .62, .08); shift(m, house('slate', 1, False), .94, .62, .62, .08)
    pine(m, 1.02, -.5, .95, PINK, 3, .08); pine(m, -1.02, -.46, .95, PINK, 11, .08)
    for i in range(4): m.box(-.18, .18, .08, .1, .7 + i * .11, .78 + i * .11, 'stone')
    for x in (-.28, .28): m.box(x - .04, x + .04, .08, .34, .98, 1.06, 'stone'); m.box(x - .08, x + .08, .34, .4, .94, 1.1, 'rock')
    return m
def work_6():
    """나무 성: 커다란 분재 고목의 가지마다 얹힌 누각"""
    m = M(); g = random.Random(2); m.prism([(1.7 * math.cos(2 * math.pi * i / 16) * k, 1.4 * math.sin(2 * math.pi * i / 16) * k) for i in range(16) for k in [1 + g.uniform(-.06, .04)]], 0, .22, 'stone', top=.95, cap='grass')
    tube(m, [(0, .15, 0), (.12, .5, 0), (.3, 1.1, 0), (.1, 1.8, 0), (-.2, 2.4, 0), (-.05, 3.1, 0)], [.62, .44, .37, .32, .25, .14], 'bark', 11)
    for i in range(7): a = 2 * math.pi * i / 7; tube(m, [(.95 * math.cos(a), .15, .85 * math.sin(a)), (.5 * math.cos(a), .3, .45 * math.sin(a)), (.2 * math.cos(a), .75, .18 * math.sin(a))], [.05, .13, .16], 'bark', 6)
    for x, y, z, r, h in ((1.15, 1.3, .1, .72, .4), (-1.1, 1.75, .1, .8, .42), (.85, 2.3, -.1, .68, .38), (-.95, 2.75, -.1, .6, .36), (-.02, 3.1, 0, .72, .46)):
        tube(m, [(x * .15, y - .35, z), (x * .6, y - .12, z), (x * .95, y + .1, z)], [.17, .12, .07], 'bark', 7); pad(m, x, y, z, r, h, GREEN, int(x * 10), 13); pad(m, x + .2, y + h * .5, z + .12, r * .6, h * .75, ('pinel', 'pine'), int(y * 10), 11)
    for x, y, z, s, c in ((1.15, 1.66, .28, .52, 'persim'), (-1.12, 2.13, .3, .58, 'mustard'), (0, 3.48, .15, .62, 'blue')): shift(m, house(c, 2, False), x, z, s, y)
    door(m, .06, .22, .5, .13, .36); shift(m, house('moss', 1, False), -1.12, .72, .58, .2); shift(m, house('persim', 1, False), 1.12, .7, .58, .2)
    for x, y in ((.72, 1.12), (1.5, 1.16), (-.7, 1.6), (-1.55, 1.62)): lamp(m, x, y, .5, .08)
    return m


OWN = {'tent': tent, 'well': well, 'lumbermill': lumbermill, 'windmill': windmill, 'market': market, 'church': lambda: pagoda(3, .4, 'persim', .1, .42), 'blacksmith': smithy, 'tavern': teahouse, 'tower': lambda: lookout(False), 'tower_b': lambda: lookout(True), 'castle': keep,
       'barracks': barracks, 'archery': archery, 'mine': mine, 'grain': lambda: field(True), 'dirt': lambda: field(False), 'trees': grove, 'stump': stump, 'hill': hill, 'mountain': mountain, 'wheelbarrow': barrow, 'lumber': lumber,
       **{f'home_{s}_{k}': (lambda c=c, f=f: house(c, f)) for s, f in (('a', 1), ('b', 2)) for k, c in ROOFS.items()},
       'cloud_big': lambda: cloud(((0, 0, 0, .95), (-1.0, -.12, .1, .7), (1.05, -.1, .05, .74), (.45, .32, -.25, .7), (-.5, .22, -.2, .66), (1.65, -.24, .1, .42), (-1.6, -.26, .1, .4))), 'cloud_small': lambda: cloud(((0, 0, 0, .72), (-.72, -.1, .05, .5), (.74, -.1, .05, .52), (.28, .22, -.2, .5))),
       **{f'work_{i + 1}': f for i, f in enumerate((work_1, work_2, work_3, work_4, work_5, work_6))}}
def solo(f, *a):
    m = M(); f(m, *a); return m
OWN.update({'tree_a': lambda: solo(pine), 'tree_b': lambda: solo(pine, 0, 0, .95, PINK, 21), 'rock_a': lambda: solo(stone, 0, 0, .17, .15, 1), 'rock_b': lambda: solo(stone, 0, 0, .15, .2, 5, 'rock'), 'rock_c': lambda: solo(stone, 0, 0, .19, .24, 9)})
OWN.update(T.MINE); B.MESH.update(OWN)

if __name__ == '__main__': B.save(sys.argv[1:] or [*OWN])
