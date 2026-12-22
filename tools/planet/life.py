# 가끔 지나가는 바다 생물과 갈매기, 병의 그림(src/assets/life/*.png, art.json)을 직접 만든 모형에서 굽는다. 굽는 방법은 bake.py 그대로 (팩 모델은 쓰지 않음).
# 사용: python -I tools/planet/life.py. 물에 잠기는 것은 물 밖 부분만 만들고, 솟고 가라앉는 것은 화면에서 자른다 (src/components/SeaLife.tsx)
# art.json: { 이름: [너비, 높이, 원점 x, 원점 y] } (1 단위당 픽셀은 bake.py 의 PPU)
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bake as B
B.PAL.update({'kra': (196, 92, 128), 'kra2': (242, 170, 178), 'eye': (255, 252, 240), 'ink': (30, 34, 60), 'whale': (74, 112, 160), 'belly': (226, 236, 244), 'dol': (112, 150, 186), 'gull': (255, 253, 246), 'tip': (92, 100, 122), 'beak': (255, 176, 60), 'pink': (255, 140, 150),
              'bottle': (120, 205, 175), 'paper': (255, 250, 235), 'shell': (96, 158, 98), 'shell2': (70, 122, 80), 'turtle': (150, 200, 120)})
B.KEYS[:] = list(B.PAL)


UNDER = (10, 11, 0, 1)                                                # 관의 아래쪽 면 (n = 12)


def tube(m, pts, rad, col, n=12, under=None):
    """pts 를 잇는 굵기 rad 의 관. under = 아래쪽(안쪽) 면 색"""
    P = np.array(pts, float); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); R = []
    u = np.array([0, 0, 1.0])
    for p, t, r in zip(P, T, rad):
        a = np.cross(t, u); a /= np.linalg.norm(a) + 1e-9; b = np.cross(t, a)
        R.append([tuple(p + r * (math.cos(2 * math.pi * i / n) * a + math.sin(2 * math.pi * i / n) * b)) for i in range(n)])
    for j in range(len(R) - 1):
        for i in range(n): m.quad(R[j][i], R[j][(i + 1) % n], R[j + 1][(i + 1) % n], R[j + 1][i], under if under and i in UNDER else col)


def ball(m, c, s, col, n=16, k=9, below=None):
    f = lambda j, i: (c[0] + s[0] * math.sin(math.pi * j / k) * math.cos(2 * math.pi * i / n), c[1] + s[1] * math.cos(math.pi * j / k), c[2] + s[2] * math.sin(math.pi * j / k) * math.sin(2 * math.pi * i / n))
    for j in range(k):
        for i in range(n): m.quad(f(j, i), f(j, i + 1), f(j + 1, i + 1), f(j + 1, i), below if below and j >= k * .58 else col)


def dry(m):
    """물 아래(y < 0)는 수면으로 눌러 없앰"""
    k = [i for i, t in enumerate(m.t) if max(p[1] for p in t) > 0]; m.c = [m.c[i] for i in k]; m.t = [[(x, max(y, 0), z) for x, y, z in m.t[i]] for i in k]
    return m


def turn(m, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); m.t = [[(c * x + s * z, y, -s * x + c * z) for x, y, z in t] for t in m.t]
    return m


def arm(flip, h):
    """촉수: 곧게 솟아 끝이 말림. 빨판은 안쪽"""
    m = B.Mesh(); p = [(0, -.3, 0), (0, 0, 0), (.02, h * .3, 0), (.07, h * .55, 0), (.18, h * .78, 0), (.34, h * .93, 0), (.52, h * .95, 0), (.64, h * .84, 0), (.63, h * .7, 0), (.53, h * .65, 0), (.47, h * .71, 0)]
    q = []
    for i in range(len(p) - 1): q += [tuple(np.array(p[i]) + (np.array(p[i + 1]) - p[i]) * f) for f in (0, .5)]
    q.append(p[-1]); r = [.2 - .165 * (i / (len(q) - 1)) ** .8 for i in range(len(q))]
    q = [(x * flip, y, z) for x, y, z in q]; tube(m, q, r, 'kra')
    for i in range(4, len(q) - 3, 2):
        t = np.array(q[i + 1]) - q[i - 1]; t /= np.linalg.norm(t); nrm = np.array([t[1], -t[0], 0]) * flip
        ball(m, tuple(np.array(q[i]) + nrm * r[i] * .95 + [0, 0, .02]), (r[i] * .42,) * 3, 'kra2', 8, 5)
    return dry(turn(m, -32 if flip > 0 else -20))


def head():
    m = B.Mesh(); ball(m, (0, .12, 0), (.52, .62, .5), 'kra')
    for s in (-1, 1): ball(m, (s * .2, .3, .42), (.13, .15, .08), 'eye', 12, 7); ball(m, (s * .19, .29, .49), (.065, .085, .04), 'ink', 10, 6); ball(m, (s * .36, .13, .37), (.07, .04, .04), 'pink', 8, 5)
    for x, y, z, r in ((-.18, .64, .16, .07), (.12, .7, .1, .05), (.26, .56, .2, .045)): ball(m, (x, y, z), (r, r * .5, r), 'kra2', 8, 5)
    return dry(turn(m, -32))


def whale():
    m = B.Mesh(); ball(m, (0, -.12, 0), (1.15, .62, .56), 'whale', 22, 12)
    m.tri((-.5, .42, 0), (-.82, .62, 0), (-.8, .24, 0), 'whale'); m.tri((-.5, .4, .05), (-.82, .62, 0), (-.8, .22, .05), 'whale'); ball(m, (.42, .47, 0), (.08, .03, .06), 'ink', 8, 5)
    for s in (-1, 1): ball(m, (.78, .14, s * .39), (.055, .07, .04), 'ink', 8, 5)
    return dry(turn(m, -8))


def fluke():
    m = B.Mesh(); tube(m, [(0, -.2, 0), (0, 0, 0), (.02, .3, 0), (.05, .6, 0), (.07, .74, 0)], [.24, .2, .14, .08, .06], 'whale')
    ball(m, (.07, .74, 0), (.075, .05, .07), 'whale', 10, 6)
    o = [(0, .66), (.2, .8), (.46, .92), (.68, .9), (.5, .74), (.24, .62), (0, .6)]
    for s in (-1, 1):
        for z0, z1 in ((.05, .05), (-.02, -.02)):
            for i in range(1, len(o) - 1): m.tri((.05 + s * o[0][0], o[0][1], z0), (.05 + s * o[i][0], o[i][1], z0), (.05 + s * o[i + 1][0], o[i + 1][1], z1), 'whale')
        for (a, b), (c, d) in zip(o, o[1:]): m.quad((.05 + s * a, b, .05), (.05 + s * c, d, .05), (.05 + s * c, d, -.02), (.05 + s * a, b, -.02), 'whale')
    return dry(turn(m, -24))


def dolphin(pitch):
    m = B.Mesh(); xs = np.linspace(-.5, .5, 11); r = [.02, .055, .085, .115, .135, .14, .135, .115, .085, .035, .015]
    tube(m, [(x, .06 - .28 * x * x, 0) for x in xs], r, 'dol', 12, 'belly')
    m.tri((-.02, .17, .012), (-.2, .33, 0), (-.18, .14, .012), 'dol'); m.tri((-.02, .17, -.012), (-.2, .33, 0), (-.18, .14, -.012), 'dol')
    for s in (-1, 1): m.tri((-.46, 0, 0), (-.68, -.03, s * .2), (-.56, -.03, 0), 'dol'); m.tri((.14, .02, s * .11), (-.06, -.1, s * .27), (.02, .0, s * .11), 'dol'); ball(m, (.33, .07, s * .075), (.022, .026, .018), 'ink', 8, 5)
    c, s = math.cos(math.radians(pitch)), math.sin(math.radians(pitch)); m.t = [[(c * x - s * y, s * x + c * y, z) for x, y, z in t] for t in m.t]
    return turn(m, -14)


def gull(a):
    m = B.Mesh(); ball(m, (0, 0, 0), (.2, .075, .075), 'gull', 12, 8); ball(m, (.18, .05, 0), (.07, .06, .06), 'gull', 10, 7); tube(m, [(.23, .045, 0), (.27, .04, 0), (.31, .03, 0)], [.022, .015, .004], 'beak', 6)
    m.tri((-.15, .02, .05), (-.32, .02, .07), (-.32, .02, -.07), 'gull'); m.tri((-.15, .02, .05), (-.32, .02, -.07), (-.15, .02, -.05), 'gull')
    for s in (-1, 1):
        ball(m, (.215, .07, s * .045), (.012, .014, .012), 'ink', 6, 4)
        e = [(.0, .03, .05)] ; r1, r2 = math.radians(a), math.radians(a * .35 - 8)
        y1, z1 = .03 + .22 * math.sin(r1), .05 + .22 * math.cos(r1); y2, z2 = y1 + .26 * math.sin(r2), z1 + .26 * math.cos(r2); q = .72; ym, zm = y1 + (y2 - y1) * q, z1 + (z2 - z1) * q
        m.quad((.1, .03, s * .05), (.09, y1, s * z1), (-.08, y1, s * z1), (-.09, .03, s * .05), 'gull')
        m.quad((.09, y1, s * z1), (.02, ym, s * zm), (-.09, ym, s * zm), (-.08, y1, s * z1), 'gull'); m.tri((.02, ym, s * zm), (-.1, y2, s * z2), (-.09, ym, s * zm), 'tip')
    return turn(m, -10)


def lathe(m, prof, col, n=14, c=(0, 0, 0), sc=(1, 1, 1)):
    P = lambda r, y, i: (c[0] + sc[0] * r * math.cos(2 * math.pi * i / n), c[1] + sc[1] * y, c[2] + sc[2] * r * math.sin(2 * math.pi * i / n))
    for j, ((r0, y0), (r1, y1)) in enumerate(zip(prof, prof[1:])):
        for i in range(n): m.quad(P(r0, y0, i), P(r0, y0, i + 1), P(r1, y1, i + 1), P(r1, y1, i), col(j) if callable(col) else col)
arc = lambda r, t0=0, t1=180, k=7: [(r * math.sin(math.radians(t0 + (t1 - t0) * i / k)), r * math.cos(math.radians(t0 + (t1 - t0) * i / k))) for i in range(k + 1)]


def bottle():
    m = B.Mesh()
    lathe(m, [(0, 0), (.085, .02), (.09, .26), (.035, .34), (.035, .42), (.04, .43)], 'bottle', 12)
    lathe(m, [(.03, .43), (.03, .48), (0, .48)], 'wood', 8); lathe(m, [(.04, .08), (.04, .24), (0, .24)], 'paper', 8)
    a = math.radians(-62); c, s = math.cos(a), math.sin(a)             # 물에 비스듬히 누워 뜸
    m.t = [[(c * x - s * y, s * x + c * y + .1, z) for x, y, z in t] for t in m.t]
    return m


def turtle():
    m = B.Mesh()
    lathe(m, arc(.3, 0, 90, 5), lambda j: 'shell' if j % 2 else 'shell2', 12, (0, .03, 0), (1.15, .5, 1)); lathe(m, [(.36, .03), (.3, .06)], 'shell2', 12, (0, 0, 0), (1.15, 1, 1))
    lathe(m, arc(.1), 'turtle', 10, (.46, .06, 0), (1.2, .7, 1))
    for sx, sz, r in ((.22, .34, .13), (.22, -.34, .13), (-.26, .28, .09), (-.26, -.28, .09)): lathe(m, arc(r), 'turtle', 8, (sx, .03, sz), (1.3, .25, .7))
    return m


ALL = {'arm_a': lambda: arm(1, 1.5), 'arm_b': lambda: arm(-1, 1.15), 'head': head, 'whale': whale, 'fluke': fluke, 'bottle': bottle, 'turtle': turtle, **{f'dol{i}': (lambda p=p: dolphin(p)) for i, p in enumerate((50, 25, 0, -25, -50))}, **{f'gull{i}': (lambda a=a: gull(a)) for i, a in enumerate((42, 25, 8, -9, -26))}}
B.MESH.update(ALL); B.SKY = tuple(ALL)


if __name__ == '__main__':
    dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'life'); os.makedirs(dst, exist_ok=True); art = {}
    for n in ALL:
        im, (ax, ay), _ = B.bake(n, ''); im.save(os.path.join(dst, n + '.png'), optimize=True); art[n] = [im.width, im.height, round(float(ax), 1), round(float(ay), 1)]
    json.dump(art, open(os.path.join(dst, 'art.json'), 'w'), separators=(',', ':')); print(len(art), 'sprites')
