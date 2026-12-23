# worktree 대륙의 테마 모형 (나머지 열넷)과 테마 그림 굽기. 도구와 앞의 여섯 테마는 themes.py, 분재 정원은 own.py 의 그림을 그대로 씀. 모두 직접 만든 모형.
# 테마마다 13장 (SLOT: 크기 1~6 건물, 집 셋, 나무 둘, 소품, 가게) → src/assets/themes/<테마>_<칸>.webp 와 art.json. 이름과 색은 src/themes.ts
# 사용: python tools/planet/themes2.py [그림 이름의 앞부분...] (예: egypt, joseon_6. 없으면 260장 모두), check 를 붙이면 모형만 만들어 봄
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from themes import *
import themes as Q
eaves, pine, lamp = O.eaves, O.pine, O.lamp
P2 = {'hide': (204, 150, 98), 'hided': (174, 122, 78), 'bone': (248, 238, 214), 'boned': (222, 208, 180), 'fur': (138, 92, 66), 'furd': (112, 74, 54), 'lava': (255, 122, 48), 'basalt': (104, 92, 96), 'basaltd': (84, 74, 80),
 'jade': (150, 168, 138), 'jaded': (122, 142, 114), 'jung': (56, 146, 84), 'jungd': (40, 118, 72), 'mayar': (204, 78, 62),
 'cas': (190, 194, 206), 'casd': (158, 164, 180), 'royal': (72, 98, 190), 'royald': (54, 78, 160), 'tudor': (250, 240, 220), 'rroof': (206, 84, 66), 'rroofd': (176, 66, 54),
 'ivory': (252, 238, 214), 'ivoryd': (230, 208, 176), 'onion': (44, 160, 180), 'oniond': (34, 132, 156), 'plumy': (166, 78, 150), 'plumyd': (138, 60, 126), 'camel': (214, 162, 104), 'cameld': (186, 134, 82),
 'dan': (64, 146, 118), 'dand': (48, 120, 98), 'danr': (196, 72, 58), 'giwa': (76, 84, 100), 'giwad': (58, 66, 82), 'choga': (222, 184, 108), 'chogad': (194, 154, 84), 'gink': (250, 200, 66), 'ginkd': (226, 170, 48), 'onggi': (128, 72, 56), 'onggid': (104, 58, 48),
 'drift': (184, 146, 106), 'driftd': (154, 118, 84), 'sail': (246, 238, 222), 'black': (58, 54, 66), 'blackd': (44, 42, 54), 'skull': (238, 230, 212), 'skulld': (212, 200, 180),
 'plank': (206, 150, 98), 'plankd': (176, 122, 78), 'cact': (86, 158, 96), 'cactd': (66, 132, 80), 'mesa': (214, 112, 72), 'mesad': (186, 90, 60), 'mesal': (236, 156, 104),
 'ice': (188, 230, 250), 'iced': (150, 206, 240), 'icel': (228, 246, 255), 'deepice': (104, 168, 226), 'deepiced': (82, 144, 208),
 'coralp': (255, 128, 140), 'coralpd': (228, 100, 120), 'kelp': (72, 168, 110), 'kelpd': (52, 138, 92), 'pearl': (252, 240, 248), 'pearld': (226, 208, 230), 'atl': (112, 204, 200), 'atld': (84, 174, 178), 'subm': (255, 206, 70), 'submd': (232, 174, 48),
 'ging': (198, 124, 72), 'gingd': (170, 100, 58), 'frost': (255, 252, 250), 'pinkc': (255, 152, 184), 'pinkcd': (240, 122, 162), 'mint': (146, 226, 200), 'mintd': (112, 202, 176), 'choco': (120, 74, 58), 'chocod': (98, 58, 48), 'waf': (232, 178, 106), 'wafd': (206, 148, 82), 'candyr': (240, 70, 90),
 'shr': (226, 72, 66), 'shrd': (198, 54, 56), 'shb': (106, 128, 226), 'shbd': (84, 104, 200), 'shy': (244, 176, 72), 'shyd': (220, 146, 52), 'stem': (252, 240, 216), 'stemd': (228, 210, 182),
 'gloom': (96, 84, 124), 'gloomd': (76, 66, 104), 'pump': (248, 138, 46), 'pumpd': (220, 110, 34), 'dead': (92, 74, 86), 'deadd': (72, 58, 72), 'ghost': (246, 246, 255), 'tomb': (164, 164, 184), 'slime': (150, 230, 90), 'witch': (74, 62, 104), 'witchd': (58, 48, 86),
 'cyb': (56, 58, 92), 'cybd': (42, 44, 74), 'cybl': (84, 88, 130), 'hot': (255, 74, 168), 'hotd': (220, 50, 140), 'acid': (190, 250, 80), 'cyan': (72, 226, 255), 'cyand': (50, 190, 230),
 'circ': (238, 76, 76), 'circd': (208, 58, 62), 'sunny': (255, 206, 72), 'sunnyd': (238, 178, 50), 'skyb': (92, 178, 244), 'skybd': (70, 150, 220), 'track': (240, 98, 80), 'trackd': (206, 76, 64)}
B.PAL.update(P2); B.KEYS[:] = list(B.PAL)
C, S_ = math.cos, math.sin

def lathe(m, x, z, prof, a, b=None, n=12, y=0, s=1.0):
    """(반지름, 높이) 를 이은 회전체"""
    f = lambda i, r, h: (x + r * s * C(2 * pi * i / n), y + h * s, z + r * s * S_(2 * pi * i / n))
    for (r, h), (q, k) in zip(prof, prof[1:]):
        for i in range(n): m.quad(f(i, r, h), f(i + 1, r, h), f(i + 1, q, k), f(i, q, k), (b or a) if i % 2 else a)
def strip(m, x, z, prof, a, w, col, y=0, s=1.0, e=.02):
    c, d = C(a), S_(a); f = lambda r, h, t: (x + ((r + e) * c - d * t) * s, y + (h + e * .6) * s, z + ((r + e) * d + c * t) * s)
    for (r, h), (q, k) in zip(prof, prof[1:]): m.quad(f(r, h, -w), f(r, h, w), f(q, k, w), f(q, k, -w), col)
def cren(m, x0, x1, z0, z1, y, col, k=.1, h=.1):
    nx, nz = max(2, round((x1 - x0) / (2 * k))), max(2, round((z1 - z0) / (2 * k)))
    for i in range(nx + 1):
        x = x0 + (x1 - x0) * i / nx
        for z in (z0, z1): m.box(x - k / 2, x + k / 2, y, y + h, z - .035, z + .035, col)
    for i in range(1, nz):
        z = z0 + (z1 - z0) * i / nz
        for x in (x0, x1): m.box(x - .035, x + .035, y, y + h, z - k / 2, z + k / 2, col)
def rt(m, x, z, r, y0, y1, wall, a, b, hh=.6, n=10, flagc=None, w=True):
    """뿔 지붕 둥근 탑"""
    cyl(m, x, z, r, y0, y1, wall, .94, n); cyl(m, x, z, r * 1.18, y1 - .08, y1 + .04, wall, 1, n); cone(m, x, z, r * 1.3, y1 + .04, y1 + .04 + hh, a, b, n)
    if w: hole(m, x, y0 + (y1 - y0) * .6, z + r * .95, r * .2, r * .6, 'dark', e=.02); hole(m, x + r * .95, y0 + (y1 - y0) * .6, z, r * .2, r * .6, 'dark', 'x', .02)
    if flagc: t = y1 + .02 + hh; m.box(x - .012, x + .012, t, t + .28, z - .012, z + .012, 'rope'); m.quad((x, t + .28, z), (x + .2, t + .25, z + .04), (x + .2, t + .13, z + .04), (x, t + .14, z), flagc)
def plate(m, rx, rz, h, col, cap, n=14, seed=1, j=.05, y=0):
    g = random.Random(seed); m.prism([(rx * C(2 * pi * i / n) * k, rz * S_(2 * pi * i / n) * k) for i in range(n) for k in [1 + g.uniform(-j, j)]], y, y + h, col, top=.96, cap=cap)
def fire_(m, x, z, y=0, s=1.0):
    for i in range(6): stone(m, x + .1 * s * C(i * 1.05), z + .1 * s * S_(i * 1.05), .04 * s, .05 * s, i, y=y)
    cone(m, x, z, .07 * s, y, y + .24 * s, 'ember', 'lemon', 6)
def steps(m, x0, x1, y0, y1, z0, z1, n, col):
    for i in range(n): m.box(x0, x1, y0, y0 + (y1 - y0) * (i + 1) / n, z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1.6) / n, col) if z1 > z0 else m.box(x0, x1, y0, y0 + (y1 - y0) * (i + 1) / n, z0 + (z1 - z0) * (i + 1.6) / n, z0 + (z1 - z0) * i / n, col)
def put(m, f, dx, dz, s=1.0, y=0.0, *a): shift(m, f(*a), dx, dz, s, y)
def arcq(m, x, y, z, r0, r1, a0, a1, col, n=8, t=.06):
    """앞을 보는 고리 조각 (아치, 무지개, 바퀴)"""
    for i in range(n):
        p, q = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n; f = lambda r, w, e: (x + r * C(w), y + r * S_(w), z + e); m.quad(f(r0, p, t), f(r0, q, t), f(r1, q, t), f(r1, p, t), col); m.quad(f(r1, p, 0), f(r1, q, 0), f(r1, q, t), f(r1, p, t), col); m.quad(f(r0, p, 0), f(r0, q, 0), f(r0, q, t), f(r0, p, t), col)

# ---------- 선사 시대 ----------
def tipi(c='hide'):
    m = M(); cone(m, 0, 0, .46, 0, .86, c, c + 'd', 9); [tube(m, [(.09 * C(a), .72, .09 * S_(a)), (-.12 * C(a), 1.06, -.12 * S_(a))], [.02, .018], 'log', 5) for a in (.4, 2.5, 4.6)]; m.quad((-.13, .0, .48), (.13, 0, .48), (.03, .46, .23), (-.03, .46, .23), 'tard'); [strip(m, 0, 0, [(.33, .26), (.29, .33)], a, .1, 'bone') for a in (.1, .75, 2.4)]; return m
def bonehut(c='hide'):
    m = M(); pr = [(.48, 0), (.46, .24), (.34, .46), (.14, .58), (0, .6)]; lathe(m, 0, 0, pr, c, c + 'd', 12); [strip(m, 0, 0, pr, i * pi / 4 + .1, .025, 'bone', e=.035) for i in range(8)]; arch(m, 0, 0, .46, .12, .2, 'tard', e=.04)
    for e in (-1, 1): tube(m, [(e * .2, 0, .54), (e * .26, .3, .56), (e * .14, .52, .54), (0, .6, .5)], [.05, .045, .035, .015], 'bone', 6)
    return m
def mammoth():
    m = M(); [cyl(m, x, z, .085, 0, .3, 'furd', n=7) for x in (-.22, .16) for z in (-.13, .13)]; ball(m, -.04, .48, 0, .34, 'fur', .86, 10, 6); ball(m, .3, .62, 0, .22, 'fur', 1.05, 9, 6); ball(m, .24, .84, 0, .1, 'furd', .9, 7, 4); tube(m, [(.46, .6, 0), (.58, .36, 0), (.56, .14, 0), (.66, .1, 0)], [.09, .06, .045, .03], 'fur', 6)
    for e in (-1, 1): tube(m, [(.42, .5, e * .12), (.6, .34, e * .2), (.78, .38, e * .18), (.82, .54, e * .12)], [.04, .035, .028, .01], 'bone', 6); ball(m, .24, .64, e * .22, .1, 'furd', 1.2, 6, 4)
    return m
def pa1(): m = site('earth', 'bone', 'rope'); fire_(m, -.1, .05, .03, 1.3); stone(m, .24, -.12, .1, .12, 3, y=.03); return m
def pa3(): m = bonehut(); fire_(m, .72, .4, 0, 1.2); put(m, tipi, .82, -.28, .62, 0, 'nredh'); return m
P3 = {'nredh': (206, 104, 76), 'nredhd': (178, 84, 62)}; B.PAL.update(P3); B.KEYS[:] = list(B.PAL)
def pa4():
    m = M(); plate(m, 1.42, 1.12, .06, 'earth', 'gravel'); stone(m, -.1, -.4, .95, 1.2, 5, 'basalt', 10, .06); stone(m, .72, -.42, .5, .72, 8, 'basaltd', 8, .06); stone(m, -.86, -.3, .46, .6, 3, 'basaltd', 8, .06); m.box(-.34, .2, .06, .56, .3, .5, 'basalt'); arch(m, -.07, .06, .5, .18, .3, 'blackd', e=.04)
    put(m, tipi, -.86, .5, .72, .06); put(m, bonehut, .84, .45, .66, .06, 'nredh'); fire_(m, 0, .8, .06, 1.4); [tube(m, [(e * .32 - .07, .06, .56), (e * .42 - .07, .5, .58), (e * .22 - .07, .82, .56), (-.07, .92, .52)], [.06, .055, .04, .02], 'bone', 6) for e in (-1, 1)]; return m
def pa5():
    m = M(); plate(m, 1.45, 1.15, .06, 'grass', 'grass', 16)
    for i in range(12):
        a = 2 * pi * i / 12; x, z = 1.12 * C(a), .88 * S_(a); n = M(); [n.box(e - .1, e + .1, 0, .74, -.08, .08, 'casd') for e in (-.2, .2)]; i % 4 != 3 and n.box(-.34, .34, .74, .9, -.1, .1, 'cas'); turn(n, pi / 2 - a); shift(m, n, x, z, .92, .06)
    for a in (.8, 2.4, 4.7): n = M(); [n.box(e - .13, e + .13, 0, 1.15, -.1, .1, 'cas') for e in (-.24, .24)]; n.box(-.44, .44, 1.15, 1.36, -.13, .13, 'casd'); turn(n, pi / 2 - a); shift(m, n, .5 * C(a), .42 * S_(a), .95, .06)
    m.box(-.24, .24, .06, .2, -.14, .14, 'casd'); fire_(m, 0, 0, .2, 1.1); return m
def pa6():
    m = M(); plate(m, 1.78, 1.4, .1, 'basaltd', 'grass', 16); pr = [(1.28, 0), (1.0, .45), (.68, 1.15), (.42, 1.9), (.36, 2.02)]; lathe(m, 0, -.35, pr, 'basalt', 'basaltd', 11, .1); cyl(m, 0, -.35, .36, 2.05, 2.1, 'lava', n=11)
    for a, w in ((1.2, .13), (2.1, .08), (.35, .09)): strip(m, 0, -.35, pr, a, w, 'lava', .1, e=.05)
    [ball(m, .1 + i * .2, 2.4 + i * .24, -.35, .2 + i * .05, 'smoke', .85, 8, 5) for i in range(3)]; put(m, bonehut, -1.02, .74, .6, .1); put(m, tipi, 1.2, .55, .62, .1); put(m, mammoth, .2, 1.0, .62, .1); fire_(m, -.42, 1.02, .1, 1.1); return m
def cycad(): m = M(); lathe(m, 0, 0, [(.13, 0), (.16, .16), (.11, .34)], 'log', 'logd', 8); n = palm(.8, 2); k = M(); k.t, k.c = [], []; [(k.t.append(t), k.c.append(c)) for t, c in zip(n.t, n.c) if min(p[1] for p in t) > .7]; shift(m, k, -.08, 0, 1, -.62); return m
def rocks(): m = M(); stone(m, -.1, 0, .24, .34, 2, 'basalt'); stone(m, .2, .1, .16, .2, 5, 'casd'); stone(m, 0, .26, .1, .12, 7, 'cas'); return m

# ---------- 마야 ----------
def palapa(c='thatch', big=0):
    m = M(); b = .08 + big * .1; m.box(-.5, .46, 0, b, -.38, .38, 'jade', cap='jaded'); m.box(-.4, .36, b, b + .34, -.28, .28, 'tudor'); m.box(-.42, .38, b, b + .06, -.3, .3, 'mayar'); hole(m, 0, b, .28, .09, .27, 'tard'); hole(m, .36, b + .1, 0, .07, .13, 'tard', 'x'); fr(m, -.54, .5, -.42, .42, b + .3, b + .56, c, .68, c + 'd'); fr(m, -.38, .34, -.29, .29, b + .54, b + .84, c + 'd', .3, c); return m
def myp(m, n, w, d, h, y, z=0, shr=.34, steep=.96):
    H = h / n; k = (1 - shr) / n
    for i in range(n): f = 1 - k * i; m.prism(rect(-w * f, w * f, z - d * f, z + d * f), y + i * H, y + (i + 1) * H, 'jade' if i % 2 else 'jaded', top=steep, cap='jung' if i % 3 == 1 else 'jade')
    steps(m, -w * .2, w * .2, y, y + h, z + d * 1.12, z + d * (shr + .04), max(10, n * 3), 'gravel'); [m.box(e * w * .25 - .04, e * w * .25 + .04, y, y + h * .16, z + d * 1.0, z + d * 1.14, 'mayar') for e in (-1, 1)]
    t = y + h; q = w * shr * .8; r = d * shr * .8; m.box(-q, q, t, t + .36, z - r, z + r, 'tudor'); hole(m, 0, t, z + r, q * .3, .26, 'tard'); m.box(-q * 1.12, q * 1.12, t + .34, t + .46, z - r * 1.12, z + r * 1.12, 'mayar'); m.box(-q * .8, q * .8, t + .46, t + .82, z - .07, z + .05, 'jade'); [hole(m, e * q * .45, t + .54, z + .05, q * .2, .18, 'gold') for e in (-1, 1)]
def my1(): m = site('earth', 'log', 'rope'); [m.box(x - .09, x + .09, .03 + y, .17 + y, z - .09, z + .09, 'jade') for x, y, z in ((-.2, 0, 0), (.02, 0, 0), (-.09, .14, 0))]; stone(m, .28, .14, .07, .1, 2, 'jaded', y=.03); return m
def totem(s=1.0):
    m = M()
    for i, c in enumerate(('jade', 'mayar', 'jaded')): y = i * .3; m.box(-.18, .18, y, y + .28, -.15, .15, c); [hole(m, e * .08, y + .14, .15, .035, .06, 'gold', e=.03) for e in (-1, 1)]; m.box(-.1, .1, y + .04, y + .08, .15, .18, 'tard')
    m.box(-.26, .26, .9, .97, -.18, .18, 'jade'); return m
def my4(): m = M(); m.box(-1.35, 1.35, 0, .06, -1.05, 1.05, 'jaded', cap='gravel'); n = M(); myp(n, 3, .78, .62, .72, 0, 0, .56); shift(m, n, 0, -.36, 1, .06); put(m, palapa, -1.0, .55, .62, .06); put(m, palapa, 1.0, .55, .62, .06, 'reedt'); put(m, totem, -.36, .82, .5, .06); put(m, totem, .36, .82, .5, .06); return m
B.PAL.update({'reedt': (158, 176, 92), 'reedtd': (130, 150, 74)}); B.KEYS[:] = list(B.PAL)
def my5(): m = M(); m.box(-1.45, 1.45, 0, .06, -1.2, 1.2, 'jaded', cap='gravel'); myp(m, 6, 1.18, .98, 1.6, .06, -.14, .36); jtree(m, 1.3, .9, .6, .06); jtree(m, -1.3, .9, .6, .06); return m
def my6():
    m = M(); plate(m, 1.8, 1.42, .12, 'jaded', 'jung', 16); n = M(); myp(n, 9, 1.05, .9, 2.35, 0, 0, .34); shift(m, n, 0, -.4, 1.04, .12)
    for e in (-1, 1): n = M(); myp(n, 4, .48, .42, .85, 0, 0, .46); shift(m, n, e * 1.28, .35, .8, .12); put(m, totem, e * .5, 1.05, .62, .12); jtree(m, e * 1.4, -.55, .75, .12)
    return m
def jtree(m=None, x=0, z=0, s=1.0, y=0):
    m = m or M(); q = lambda a, b, c: (x + a * s, y + b * s, z + c * s); tube(m, [q(0, 0, 0), q(.05, .4, 0), q(-.02, .9, 0)], [.12 * s, .06 * s, .05 * s], 'log', 7); [pad(m, *q(a, b, c), r * s, .2 * s, ('jung', 'jungd'), i + 4) for i, (a, b, c, r) in enumerate(((.24, .68, .04, .27), (-.24, .8, .05, .28), (0, .98, 0, .34)))]; return m
def agave():
    m = M()
    for i in range(11): a = i * 2.4; L = .4 - .012 * i; h = .1 + .035 * i; c, d = C(a), S_(a); w = .06; m.quad((-d * w, 0, c * w), (d * w, 0, -c * w), (c * L * .5 + d * w, h + .08, d * L * .5 - c * w), (c * L * .5 - d * w, h + .08, d * L * .5 + c * w), 'jung' if i % 2 else 'kelp'); m.tri((c * L * .5 - d * w, h + .08, d * L * .5 + c * w), (c * L * .5 + d * w, h + .08, d * L * .5 - c * w), (c * L, h + .03, d * L), 'jung' if i % 2 else 'kelp')
    cone(m, 0, 0, .06, .1, .5, 'pinkc', 'nred', 6); return m

# ---------- 중세 ----------
def frame(m, x0, x1, z0, z1, y0, y1):
    m.box(x0, x1, y0, y1, z0, z1, 'tudor'); k = 4
    for i in range(k + 1): x = x0 + (x1 - x0) * i / k; m.box(x - .02, x + .02, y0, y1, z1 - .01, z1 + .02, 'tar')
    for z in (z0, (z0 + z1) / 2, z1): m.box(x1 - .01, x1 + .02, y0, y1, z - .02, z + .02, 'tar')
    for y in (y0, y1 - .04): m.box(x0, x1 + .02, y, y + .04, z1 - .01, z1 + .022, 'tar'); m.box(x1 - .01, x1 + .022, y, y + .04, z0, z1, 'tar')
    for i in (0, k - 1): u, v = x0 + (x1 - x0) * i / k, x0 + (x1 - x0) * (i + 1) / k; m.quad((u, y0, z1 + .018), (u + .04, y0, z1 + .018), (v, y1, z1 + .018), (v - .04, y1, z1 + .018), 'tar')
def md_h(c='rroof', two=True):
    m = M(); m.box(-.46, .4, 0, .4, -.32, .32, 'cas'); hole(m, -.04, 0, .32, .08, .28, 'logd'); hole(m, .24, .14, .32, .06, .13, 'glass', e=.03); hole(m, .4, .14, 0, .06, .13, 'glass', 'x', .03); y = .4
    if two: frame(m, -.52, .46, -.38, .38, .4, .74); y = .74; hole(m, -.03, .5, .38, .05, .13, 'glass', e=.03)
    e = .06 if two else 0; tiles(m, -.46 - e, .4 + e, -.32 - e, .32 + e, y, .46, c, 'tudor'); m.box(-.32, -.18, y + .1, y + .66, -.16, -.02, 'casd'); return m
def md1(): m = site('earth', 'log', 'rope'); [m.box(x - .08, x + .08, .03 + y, .13 + y, -.06, .06, 'cas') for x, y in ((-.24, 0), (-.06, 0), (-.15, .1))]; m.box(.1, .32, .03, .08, -.08, .1, 'log'); return m
def md2(): m = M(); frame(m, -.36, .32, -.28, .28, 0, .34); hole(m, -.02, 0, .29, .07, .24, 'logd'); fr(m, -.46, .42, -.38, .38, .32, .74, 'thatch', .4, 'thatchd'); m.box(.5, .7, 0, .1, .06, .3, 'log', cap='hay'); return m
def md3(): m = md_h('rroof'); mtree(m, .92, -.1, .85); [m.box(-.7 + i * .16, -.66 + i * .16, 0, .2, .66, .7, 'log') for i in range(11)]; m.box(-.7, .94, .1, .14, .665, .695, 'log'); return m
def md4():
    m = M(); m.box(-1.36, 1.36, 0, .05, -1.05, 1.05, 'casd', cap='gravel'); m.box(-.9, .5, .05, .7, -.85, -.2, 'cas'); [arch(m, x, .26, -.2, .06, .18, 'glass', e=.03) for x in (-.66, -.3, .06, .34)]; tiles(m, -.9, .5, -.85, -.2, .7, .44, 'royal', 'cas'); rt(m, .86, -.5, .34, .05, 1.35, 'cas', 'royal', 'royald', .72, 12, 'nred'); put(m, md_h, -.88, .45, .7, .05); put(m, md_h, .86, .52, .62, .05, 'shyr', False)
    m.box(-.35, .4, .05, .26, .9, 1.0, 'cas'); m.prism(at(ring(.16, 9), 0, .4), .05, .22, 'cas'); m.prism(at(ring(.12, 9), 0, .4), .22, .225, 'water'); return m
B.PAL.update({'shyr': (222, 160, 74), 'shyrd': (194, 132, 56)}); B.KEYS[:] = list(B.PAL)
def md5():
    m = M(); plate(m, 1.45, 1.15, .1, 'casd', 'grass', 16); a, b, c, d = -.98, .98, -.8, .66
    for x0, x1, z0, z1 in ((a, b, c - .08, c + .08), (a, b, d - .08, d + .08), (a - .08, a + .08, c, d), (b - .08, b + .08, c, d)): m.box(x0, x1, .1, .72, z0, z1, 'cas'); cren(m, x0, x1, z0, z1, .72, 'cas', .11, .1)
    for x in (a, b):
        for z in (c, d): cyl(m, x, z, .25, .1, 1.02, 'cas', .95, 10); cyl(m, x, z, .29, 1.0, 1.1, 'casd', n=10); [m.box(x + .24 * C(t) - .04, x + .24 * C(t) + .04, 1.1, 1.2, z + .24 * S_(t) - .04, z + .24 * S_(t) + .04, 'cas') for t in [i * pi / 4 for i in range(8)]]
    m.box(-.46, .46, .1, 1.7, -.6, .16, 'casd'); cren(m, -.46, .46, -.6, .16, 1.7, 'cas', .12, .13); fr(m, -.36, .36, -.5, .06, 1.7, 2.1, 'rroof', .1); [arch(m, x, 1.1, .16, .06, .2, 'glass', e=.03) for x in (-.24, 0, .24)]; [arch(m, .46, y, -.22, .07, .2, 'glass', 'x', .03) for y in (.7, 1.2)]
    m.box(-.26, .26, .1, .92, .56, .78, 'casd'); cren(m, -.26, .26, .56, .78, .92, 'cas'); arch(m, 0, .1, .78, .14, .28, 'logd', e=.03); m.box(-.14, .14, .08, .12, .78, 1.12, 'log'); return m
def md6():
    m = M(); plate(m, 1.8, 1.42, .1, 'casd', 'water', 16); plate(m, 1.55, 1.2, .28, 'casd', 'grass', 14, 3, .04, .02); plate(m, 1.0, .72, .5, 'cas', 'gravel', 12, 5, .04, .26)
    m.box(-.62, .62, .74, 1.6, -.6, .2, 'cas'); cren(m, -.62, .62, -.6, .2, 1.6, 'cas', .12, .12); tiles(m, -.46, .46, -.5, .08, 1.6, .5, 'royal', 'cas'); [arch(m, x, 1.05, .2, .07, .26, 'glass', e=.03) for x in (-.36, 0, .36)]; arch(m, 0, .74, .2, .1, .14, 'logd', e=.03)
    for x, z, r, h, hh in ((-.66, .2, .22, 2.1, .85), (.66, .2, .22, 1.9, .8), (-.66, -.6, .22, 2.5, .9), (.66, -.6, .26, 2.9, 1.0), (0, -.45, .2, 3.1, 1.05)): rt(m, x, z, r, .6, h, 'cas', 'royal', 'royald', hh, 10, 'nred' if h > 2.8 else None)
    for x, z in ((-1.25, .3), (1.25, .3), (-.75, .95), (.75, .95)): rt(m, x, z, .19, .26, .95, 'cas', 'rroof', 'rroofd', .5, 9)
    for (x, z), (u, v) in (((-1.25, .3), (-.75, .95)), ((-.75, .95), (.75, .95)), ((.75, .95), (1.25, .3))):
        L = math.hypot(u - x, v - z); n = M(); n.box(-L / 2, L / 2, .26, .66, -.05, .05, 'cas'); cren(n, -L / 2, L / 2, -.05, .05, .66, 'cas', .1, .08); turn(n, -math.atan2(v - z, u - x), (x + u) / 2, (z + v) / 2); m.t += n.t; m.c += n.c
    m.box(-.2, .2, .26, .82, .86, 1.04, 'casd'); arch(m, 0, .28, 1.04, .12, .2, 'logd', e=.03); m.box(-.15, .15, .2, .26, 1.0, 1.44, 'log'); return m
def mwell():
    m = M(); cyl(m, 0, 0, .33, 0, .3, 'cas', n=11, cap='casd'); cyl(m, 0, 0, .25, .3, .305, 'water', n=11); [m.box(x - .03, x + .03, 0, .84, -.03, .03, 'log') for x in (-.32, .32)]; m.box(-.34, .34, .66, .7, -.02, .02, 'logd'); cyl(m, 0, 0, .07, .38, .5, 'wood', 1.2, 8); m.box(-.008, .008, .48, .68, -.008, .008, 'rope'); tiles(m, -.36, .36, -.22, .22, .82, .26, 'rroof', 'tudor'); return m
def poplar(): m = cypress(None, 0, 0, .85); m.c = [B.KEYS.index({'cyp': 'lawn', 'cypd': 'lawnd'}.get(B.KEYS[c], B.KEYS[c])) for c in m.c]; return m

# ---------- 아라비아 ----------
def onion(m, x, z, r, y, a='onion', b='oniond', n=12): lathe(m, x, z, [(.82, 0), (1.05, .3), (1.0, .62), (.72, .98), (.34, 1.3), (.1, 1.6), (0, 1.9)], a, b, n, y, r); cyl(m, x, z, r * .05, y + r * 1.75, y + r * 2.25, 'gold', n=6); ball(m, x, y + r * 2.05, z, r * .13, 'gold', 1, 6, 4)
def minar(m, x, z, h, y=0, r=.11): cyl(m, x, z, r * 1.4, y, y + .14, 'ivoryd', n=9); cyl(m, x, z, r, y + .14, y + h, 'ivory', .8, 9); [cyl(m, x, z, r * 1.5, y + h * f, y + h * f + .06, 'gold', n=9) for f in (.62, 1.0)]; cyl(m, x, z, r * .7, y + h, y + h + .2, 'ivory', n=8); onion(m, x, z, r * .95, y + h + .2, n=9)
def ar_h(c='onion', two=False):
    m = M(); m.box(-.48, .4, 0, .54, -.34, .34, 'ivory'); m.box(-.52, .44, .52, .6, -.38, .38, 'ivoryd'); arch(m, -.05, 0, .34, .09, .22, c + 'd', e=.03); [arch(m, x, .24, .34, .045, .1, 'dark', e=.02) for x in (-.32, .24)]; arch(m, .4, .2, 0, .06, .13, 'dark', 'x')
    if two: m.box(-.42, .06, .6, .9, -.28, .28, 'ivory'); arch(m, -.18, .66, .28, .05, .1, 'dark'); cyl(m, -.18, 0, .24, .9, .96, 'gold', n=12); onion(m, -.18, 0, .23, .95, c, c + 'd'); n = M(); awn(n, .08, .4, -.28, .28, .86, c, 'cloth'); m.t += n.t; m.c += n.c
    else: cyl(m, -.04, 0, .3, .58, .66, 'gold', n=12); onion(m, -.04, 0, .28, .64, c, c + 'd')
    return m
def ar1(): m = site('sandd', 'log', 'nred'); jar(m, -.2, 0, 'onion', 1.2, .03); jar(m, .02, .1, 'terra', 1, .03); m.box(.12, .34, .03, .06, -.2, .1, 'plumy'); return m
def ar2():
    m = M(); a = [(-.46, .26), (-.16, .56), (.16, .56), (.46, .26)]
    for (x0, y0), (x1, y1) in zip(a, a[1:]): [m.quad((x0, y0, z), (x1, y1, z), (x1, y1, z + .17), (x0, y0, z + .17), 'plumy' if i % 2 else 'cloth') for i, z in enumerate((-.34, -.17, 0, .17))]
    m.box(-.44, .44, 0, .27, -.32, -.29, 'cloth'); m.box(-.44, -.41, 0, .27, -.32, .32, 'cloth'); [m.box(x - .02, x + .02, 0, y, .3, .33, 'log') for x, y in ((-.44, .3), (.44, .3), (-.16, .56), (.16, .56))]; m.box(-.36, .36, 0, .03, -.26, .26, 'nred'); m.box(-.3, .1, .03, .1, -.2, -.04, 'gold'); jar(m, .56, .28); return m
def ar3(): m = flip(ar_h('plumy', True)); palm(.9, 2, m, -.9, -.1); m.box(-.8, .7, 0, .16, .66, .74, 'ivoryd'); m.box(-.22, .12, 0, .17, .65, .75, 'sandd'); return m
def ar4():
    m = M(); m.box(-1.36, 1.36, 0, .06, -1.05, 1.05, 'sandd', cap='ivoryd')
    for x0, x1, z0, z1 in ((-1.2, 1.2, -.92, -.5), (-1.2, -.8, -.5, .8), (.8, 1.2, -.5, .8), (-.8, .8, .5, .8)): m.box(x0, x1, .06, .62, z0, z1, 'ivory'); m.box(x0 - .03, x1 + .03, .6, .67, z0 - .03, z1 + .03, 'nred')
    for x in (-1.0, -.66, -.36, .36, .66, 1.0): arch(m, x, .14, .8, .08, .2, 'dark', e=.03)
    for z in (-.7, -.3, .1, .5): arch(m, 1.2, .14, z, .09, .2, 'dark', 'x', .03)
    [arch(m, x, .14, -.5, .09, .2, 'dark', e=.03) for x in (-.5, -.2, .1, .4)]; m.box(-.26, .26, .06, .95, .46, .88, 'ivory'); arch(m, 0, .06, .88, .15, .36, 'oniond', e=.03); m.box(-.3, .3, .93, 1.0, .42, .92, 'gold'); onion(m, 0, .67, .2, 1.0)
    for x in (-1.0, 1.0):
        for z in (-.7, .6): cyl(m, x, z, .2, .66, .74, 'gold', n=10); onion(m, x, z, .18, .72, 'plumy', 'plumyd', 10)
    m.box(-.36, .36, .06, .12, -.24, .24, 'ivory'); m.box(-.3, .3, .12, .125, -.18, .18, 'water'); palm(.6, 2, m, -.55, .16, .06); return m
def ar5():
    m = M(); m.box(-1.42, 1.42, 0, .1, -1.15, 1.15, 'ivoryd', cap='gravel'); m.box(-.82, .82, .1, 1.0, -.86, .3, 'ivory'); m.box(-.86, .86, .98, 1.08, -.9, .34, 'gold'); m.box(-.3, .3, .1, 1.24, .2, .44, 'ivory'); arch(m, 0, .1, .44, .18, .56, 'oniond', e=.03); m.box(-.34, .34, 1.22, 1.3, .18, .48, 'gold')
    for x in (-.58, .58): [arch(m, x, y, .3, .1, .2, 'dark', e=.03) for y in (.18, .6)]
    for z in (-.62, -.28, .06): [arch(m, .82, y, z, .1, .2, 'dark', 'x', .03) for y in (.18, .6)]
    cyl(m, 0, -.28, .5, 1.08, 1.34, 'ivory', n=16); cyl(m, 0, -.28, .54, 1.3, 1.36, 'gold', n=16); onion(m, 0, -.28, .5, 1.34, n=16); [(cyl(m, x, z, .18, 1.08, 1.2, 'ivory', n=10), onion(m, x, z, .17, 1.2, 'plumy', 'plumyd', 10)) for x in (-.62, .62) for z in (-.68, .1)]; [minar(m, x, z, 1.9, .1) for x in (-1.2, 1.2) for z in (-.9, .5)]
    m.box(-.16, .16, .1, .14, .56, 1.05, 'water'); [palm(.5, 2, m, x, .9, .1) for x in (-.6, .6)]; return m
def ar6():
    m = M(); plate(m, 1.8, 1.42, .14, 'sandd', 'ivoryd', 16); m.box(-1.2, 1.2, .14, .72, -.98, .5, 'ivory'); m.box(-1.24, 1.24, .7, .78, -1.02, .54, 'nred'); m.box(-.78, .78, .78, 1.4, -.84, .2, 'ivory'); m.box(-.82, .82, 1.38, 1.46, -.88, .24, 'gold')
    [arch(m, x, .22, .5, .11, .24, 'dark', e=.03) for x in (-1.0, -.68, .68, 1.0)]; [arch(m, 1.2, .22, z, .11, .24, 'dark', 'x', .03) for z in (-.76, -.4, -.04, .3)]; [arch(m, x, .92, .2, .09, .22, 'oniond', e=.03) for x in (-.55, -.2, .2, .55)]; [arch(m, .78, .92, z, .09, .22, 'oniond', 'x', .03) for z in (-.6, -.2)]
    cyl(m, 0, -.32, .46, 1.46, 1.86, 'ivory', n=16); [arch(m, x, 1.54, .12, .05, .14, 'dark', e=.03) for x in (-.14, .14)]; cyl(m, 0, -.32, .5, 1.84, 1.92, 'gold', n=16); onion(m, 0, -.32, .54, 1.9, 'gold', 'brass', 16)
    for x, z, r, c in ((-.6, -.05, .2, 'onion'), (.6, -.05, .2, 'onion'), (-.6, -.62, .2, 'plumy'), (.6, -.62, .2, 'plumy')): cyl(m, x, z, r, 1.46, 1.62, 'ivory', n=10); onion(m, x, z, r * .95, 1.62, c, c + 'd', 10)
    for x, z in ((-1.02, .32), (1.02, .32), (-1.02, -.8), (1.02, -.8)): cyl(m, x, z, .2, .78, .9, 'ivory', n=10); onion(m, x, z, .19, .9, 'plumy', 'plumyd', 10)
    [minar(m, x, z, h, .14, .12) for x, z, h in ((-1.46, .1, 2.1), (1.46, .1, 2.1), (-1.3, -1.0, 2.5), (1.3, -1.0, 2.5))]; m.box(-.34, .34, .14, 1.02, .42, .72, 'ivory'); arch(m, 0, .14, .72, .2, .42, 'oniond', e=.03); m.box(-.38, .38, 1.0, 1.08, .4, .76, 'gold'); m.box(-.14, .14, .14, .16, .78, 1.38, 'water'); [palm(.55, i, m, x, 1.0, .14) for i, x in enumerate((-.9, -.45, .45, .9))]; return m
def camel_():
    m = M(); [cyl(m, x, z, .035, 0, .36, 'cameld', n=6) for x in (-.24, .16) for z in (-.1, .1)]; ball(m, -.04, .46, 0, .24, 'camel', .7, 9, 5); m.t = [[(x * 1.25, y, z) for x, y, z in t] for t in m.t]; [ball(m, x, .66, 0, .12, 'camel', 1, 7, 4) for x in (-.18, .1)]; tube(m, [(.24, .5, 0), (.38, .5, 0), (.44, .72, 0), (.44, .84, 0)], [.09, .07, .05, .05], 'camel', 6); m.box(.4, .6, .8, .92, -.055, .055, 'camel'); m.box(-.12, .04, .56, .66, -.24, .24, 'nred'); m.box(-.1, .02, .3, .58, -.26, -.22, 'plumy'); m.box(-.1, .02, .3, .58, .22, .26, 'plumy'); return m
def oasis(): m = M(); cyl(m, 0, 0, .46, 0, .03, 'jung', n=12); cyl(m, 0, 0, .36, .03, .035, 'water', n=12); palm(.75, 2, m, -.24, -.18); palm(.5, 5, m, .3, -.1); stone(m, .3, .24, .08, .08, 3, 'mesal'); return m

# ---------- 조선 ----------
def dcol(m, x0, x1, z0, z1, y0, y1, k=4, wall='tudor'):
    """붉은 기둥과 초록 단청 띠"""
    m.box(x0 + .03, x1 - .03, y0, y1, z0 + .03, z1 - .03, wall)
    for i in range(k + 1): x = x0 + (x1 - x0) * i / k; m.box(x - .025, x + .025, y0, y1, z1 - .03, z1 + .015, 'danr')
    for i in range(3): z = z0 + (z1 - z0) * i / 2; m.box(x1 - .03, x1 + .015, y0, y1, z - .025, z + .025, 'danr')
    m.box(x0 - .01, x1 + .02, y1 - .09, y1, z0 - .01, z1 + .02, 'dan'); m.box(x0 - .015, x1 + .025, y1 - .055, y1 - .035, z0 - .015, z1 + .025, 'danr')
def choga(big=0):
    m = M(); w = .42 + big; m.box(-w - .04, w, 0, .05, -.3, .32, 'casd'); m.box(-w, w - .04, .05, .38, -.26, .26, 'waff'); hole(m, 0, .05, .26, .1, .26, 'tudor', e=.025); [m.box(x - .015, x + .015, .05, .38, .26, .29, 'log') for x in (-w, -.12, .12, w - .04)]; hole(m, w - .04, .14, 0, .08, .14, 'tudor', 'x')
    for i, (o, h0, h1, t) in enumerate(((.16, .34, .5, .9), (.09, .48, .62, .78), (-.02, .6, .72, .6))): fr(m, -w - o, w - .04 + o, -.26 - o, .26 + o, h0, h1, 'choga' if i % 2 else 'chogad', t, 'choga')
    [m.box(x - .012, x + .012, .4, .52, .3, .43, 'rope') for x in (-.24, .1)]; return m
B.PAL.update({'waff': (226, 196, 152)}); B.KEYS[:] = list(B.PAL)
def giwa(w=.46, d=.3, c='giwa'):
    m = M(); m.box(-w - .1, w + .1, 0, .1, -d - .1, d + .12, 'cas', cap='casd'); m.box(-w, w, .1, .46, -d, d, 'tudor'); k = 5
    for i in range(k + 1): x = -w + 2 * w * i / k; m.box(x - .022, x + .022, .1, .46, d - .01, d + .025, 'log')
    for z in (-d, 0, d): m.box(w - .01, w + .025, .1, .46, z - .022, z + .022, 'log')
    for i in (1, 2, 3): x = -w + 2 * w * (i + .5) / k; hole(m, x, .14, d, w / k * .7, .24, 'crate', e=.02); m.box(x - .006, x + .006, .14, .38, d, d + .028, 'log')
    eaves(m, -w, w, -d, d, .48, .4, c, o=.17, lift=.09, ns=10); return m
def ongg(m, x, z, s=1.0, y=0): lathe(m, x, z, [(.07, 0), (.12, .1), (.11, .2), (.07, .25)], 'onggi', 'onggid', 8, y, s); cyl(m, x, z, .085 * s, y + .25 * s, y + .28 * s, 'onggid', .7, 8)
def damjang(m, x0, x1, z, y=0): m.box(x0, x1, y, y + .18, z - .04, z + .04, 'waff'); m.box(x0 - .03, x1 + .03, y + .18, y + .24, z - .08, z + .08, 'giwa')
def jo1(): m = site('earth', 'log', 'cloth'); ongg(m, -.2, -.05, 1, .03); ongg(m, .04, .05, .8, .03); m.box(.16, .34, .03, .1, -.2, .0, 'cas'); return m
def jo3(): m = giwa(); ginkgo(m, .92, -.1, .85); damjang(m, -.72, -.2, .72); damjang(m, .16, .98, .72); [ongg(m, -.78 + i * .02, -.2 + i * .24, .8) for i in range(3)]; return m
def jo4():
    m = M(); m.box(-1.36, 1.36, 0, .06, -1.05, 1.05, 'casd', cap='waff'); shift(m, giwa(.62, .34), 0, -.56, 1.1, .06)
    for e in (-1, 1): n = giwa(.4, .24); turn(n, pi / 2 * e); shift(m, n, e * .98, .16, .82, .06)
    damjang(m, -1.3, -.36, .92, .06); damjang(m, .36, 1.3, .92, .06); dcol(m, -.3, .3, .8, 1.0, .06, .56, 3, 'logd'); eaves(m, -.3, .3, .8, 1.0, .58, .26, 'giwa', o=.14, lift=.07, ns=8); [ongg(m, -.36 + i * .16, .1, .7, .06) for i in range(3)]; ginkgo(m, .4, .26, .55, .06); return m
def jo5():
    m = M(); m.box(-1.45, 1.45, 0, .1, -1.15, 1.15, 'casd', cap='water'); m.box(-1.5, 1.5, 0, .16, 1.1, 1.2, 'cas'); m.box(1.42, 1.52, 0, .16, -1.2, 1.2, 'cas'); m.box(-1.0, 1.0, .1, .22, -.8, .46, 'cas', cap='casd')
    for i in range(6):
        for j in range(4): m.box(-.86 + i * .344 - .045, -.86 + i * .344 + .045, .22, .78, -.68 + j * .34 - .045, -.68 + j * .34 + .045, 'cas')
    m.box(-.96, .96, .78, .86, -.78, .44, 'logd'); m.box(-.7, .7, .86, 1.3, -.56, .22, 'black')
    for i in range(6): x = -.86 + i * .344; m.box(x - .035, x + .035, .86, 1.34, .3, .37, 'danr')
    for j in range(4): z = -.68 + j * .34; m.box(.83, .9, .86, 1.34, z - .035, z + .035, 'danr')
    m.box(-.92, .94, .94, .98, .36, .39, 'danr'); m.box(.88, .92, .94, .98, -.72, .38, 'danr'); m.box(-.92, .92, 1.32, 1.42, -.74, .4, 'dan'); m.box(-.93, .93, 1.355, 1.38, -.75, .41, 'danr'); eaves(m, -.9, .9, -.72, .38, 1.44, .74, 'giwa', o=.26, lift=.14, ns=16); m.box(-.12, .12, .1, .2, .46, 1.14, 'cas'); [cyl(m, x, .82, .11, .1, .115, 'palm', n=8) for x in (-.7, -.45, .6)]; [cyl(m, x, .82, .04, .115, .19, 'bloom', 1.6, 6) for x in (-.7, .6)]; pine(m, -1.2, .75, .5, y=.1); return m
def jo6():
    m = M(); m.box(-1.75, 1.75, 0, .08, -1.35, 1.35, 'casd', cap='waff')
    for i, (w, d) in enumerate(((1.3, 1.02), (1.08, .82))):
        y = .08 + i * .2; m.box(-w, w, y, y + .2, -.3 - d, -.3 + d, 'cas', cap='casd'); cren(m, -w + .03, w - .03, -.3 - d + .03, -.3 + d - .03, y + .2, 'cas', .13, .1); m.box(-.22, .22, y, y + .205, -.3 + d - .1, -.3 + d + .24, 'cas'); m.box(-.22, .22, y, y + .1, -.3 + d + .2, -.3 + d + .36, 'cas')
    y = .48; dcol(m, -.84, .84, -.86, .24, y, y + .62, 6, 'dand'); [hole(m, -.56 + i * .28, y + .06, .22, .1, .42, 'crate', e=.02) for i in range(5)]; eaves(m, -.84, .84, -.86, .24, y + .64, .36, 'giwa', o=.3, lift=.15, ns=18); dcol(m, -.62, .62, -.68, .06, y + .86, y + 1.24, 6, 'dand'); eaves(m, -.62, .62, -.68, .06, y + 1.26, .72, 'giwa', o=.3, lift=.17, ns=14)
    for e in (-1, 1): m.box(min(e * 1.7, e * 1.46), max(e * 1.7, e * 1.46), .08, .42, -1.2, 1.1, 'tudor'); eaves(m, min(e * 1.7, e * 1.46), max(e * 1.7, e * 1.46), -1.2, 1.1, .44, .2, 'giwa', o=.08, lift=.03, ns=16); [m.box(1.44 if e < 0 else 1.69, 1.46 if e < 0 else 1.72, .08, .42, z - .025, z + .025, 'danr') for z in (-1, -.6, -.2, .2, .6, 1.0) if e > 0]
    [m.box(e * .34 - .05, e * .34 + .05, .08, .3 , z - .04, z + .04, 'cas') for e in (-1, 1) for z in (1.0, 1.2)]; m.box(-.12, .12, .08, .095, .9, 1.35, 'cas'); return m
def ginkgo(m=None, x=0, z=0, s=1.0, y=0):
    m = m or M(); q = lambda a, b, c: (x + a * s, y + b * s, z + c * s); tube(m, [q(0, 0, 0), q(.02, .35, 0), q(0, .7, 0)], [.08 * s, .055 * s, .04 * s], 'log', 7); [pad(m, *q(a, b, c), r * s, .32 * s, ('gink', 'ginkd'), i + 3) for i, (a, b, c, r) in enumerate(((-.1, .4, .04, .28), (.13, .55, 0, .26), (0, .76, 0, .2)))]; return m
def jangdok():
    m = M(); m.box(-.42, .42, 0, .1, -.3, .32, 'cas', cap='casd'); [ongg(m, x, z, s, .1) for x, z, s in ((-.27, -.13, 1.25), (0, -.14, 1.35), (.27, -.13, 1.2), (-.2, .15, .9), (.04, .16, 1), (.27, .16, .8))]; return m

# ---------- 해적 ----------
def skull(m, x, y, z, s=1.0):
    ball(m, x, y + .5 * s, z, .42 * s, 'skull', .95, 11, 7); m.box(x - .24 * s, x + .24 * s, y, y + .3 * s, z - .1 * s, z + .34 * s, 'skull')
    for e in (-1, 1): ball(m, x + e * .17 * s, y + .56 * s, z + .33 * s, .125 * s, 'blackd', 1, 9, 6)
    m.tri((x - .06 * s, y + .33 * s, z + .425 * s), (x + .06 * s, y + .33 * s, z + .425 * s), (x, y + .45 * s, z + .435 * s), 'blackd'); [hole(m, x + i * .1 * s, y + .02 * s, z + .34 * s, .035 * s, .12 * s, 'blackd', e=.01) for i in (-1, 0, 1)]
def jolly(m, x, z, y, h=.7, s=1.0): m.box(x - .015, x + .015, y, y + h, z - .015, z + .015, 'logd'); m.quad((x, y + h, z), (x + .36 * s, y + h - .02, z + .1), (x + .36 * s, y + h - .26 * s, z + .1), (x, y + h - .26 * s, z), 'black'); disc(m, x + .18 * s, y + h - .12 * s, z + .065, .06 * s, 'skull', n=7)
def barrel(m, x, z, s=1.0, y=0): lathe(m, x, z, [(.085, 0), (.11, .12), (.085, .24)], 'log', 'logd', 9, y, s); cyl(m, x, z, .085 * s, y + .235 * s, y + .245 * s, 'crate', n=9)
def pi_h(c='drift', roof='thatch', stilt=True):
    m = M(); y = .24 if stilt else 0
    if stilt: [m.box(x - .03, x + .03, 0, y, z - .03, z + .03, 'logd') for x in (-.44, -.02, .38) for z in (-.3, .3)]; m.box(-.52, .46, y - .05, y, -.38, .5, 'plank'); steps(m, -.12, .12, 0, y, .74, .5, 3, 'plankd')
    for i in range(5): m.box(-.42 - .01 * (i % 2), .36 + .01 * (i % 2), y + i * .08, y + (i + 1) * .08, -.3, .28 + .01 * (i % 2), c if i % 2 else c + 'd')
    hole(m, -.02, y, .3, .08, .27, 'tard'); hole(m, .24, y + .14, .3, .055, .11, 'glass'); hole(m, .37, y + .14, 0, .07, .12, 'glass', 'x'); fr(m, -.54, .48, -.42, .42, y + .38, y + .64, roof, .6, roof + 'd'); fr(m, -.33, .27, -.26, .26, y + .62, y + .84, roof + 'd', .2, roof); return m
def chest(m, x, z, s=1.0, y=0): m.box(x - .16 * s, x + .16 * s, y, y + .14 * s, z - .1 * s, z + .1 * s, 'logd', cap='gold'); m.box(x - .16 * s, x + .16 * s, y + .14 * s, y + .3 * s, z - .14 * s, z - .1 * s, 'log'); m.box(x - .02 * s, x + .02 * s, y + .04 * s, y + .12 * s, z + .1 * s, z + .115 * s, 'gold')
def pi1(): m = site('sandl', 'logd', 'rope'); chest(m, -.16, 0, 1, .03); m.quad((.1, .036, -.1), (.14, .036, -.14), (.34, .036, .1), (.3, .036, .14), 'nred'); m.quad((.3, .036, -.14), (.34, .036, -.1), (.14, .036, .14), (.1, .036, .1), 'nred'); return m
def pi2(): m = M(); shift(m, pi_h('drift', 'thatch', False), 0, 0, .82); barrel(m, .5, .26); return m
def pi3(): m = pi_h(); palm(.95, 2, m, .9, -.2); barrel(m, .62, .4); barrel(m, .78, .28, .9); jolly(m, -.4, .3, .6, .8); return m
def hullq(m, L, w, h, y, a='log', b='logd'):
    n = 10; st = []
    for i in range(n + 1): t = i / n; k = min(1, 2.4 * (1 - t)) ** .6 * (.82 + .18 * min(1, t * 4)); st.append((-L / 2 + L * t, w * k, y + .12 * t ** 4, y + h + .2 * max(0, t - .75) * 2 + (.42 * h if t < .28 else 0)))
    for p, q in zip(st, st[1:]):
        for e in (-1, 1):
            for j in range(4): f = lambda s, u: (s[0], s[2] + (s[3] - s[2]) * u, e * s[1] * (.62 + .38 * u)); m.quad(f(p, j / 4), f(q, j / 4), f(q, (j + 1) / 4), f(p, (j + 1) / 4), 'gold' if j == 3 else a if j % 2 else b)
        m.quad((p[0], p[3] - .06, -p[1]), (q[0], q[3] - .06, -q[1]), (q[0], q[3] - .06, q[1]), (p[0], p[3] - .06, p[1]), 'plank')
    s = st[0]; m.quad((s[0], s[2], -s[1] * .62), (s[0], s[2], s[1] * .62), (s[0], s[3], s[1]), (s[0], s[3], -s[1]), a); return st
def sailq(m, x, y0, y1, w, col='sail', d=.14, z=0):
    n = 4
    for i in range(n):
        f = lambda k: (y0 + (y1 - y0) * k / n, d * S_(pi * k / n)); (a, p), (b, q) = f(i), f(i + 1); m.quad((x + p, a, z - w), (x + p, a, z + w), (x + q, b, z + w * .92), (x + q, b, z - w * .92), col)
    m.box(x - .02, x + .02, y1 - .01, y1 + .03, z - w, z + w, 'logd')
def galleon(sail='sail'):
    m = M(); hullq(m, 2.6, .46, .5, 0); m.box(-1.26, -.62, .62, .86, -.36, .36, 'log', cap='plank'); [hole(m, -1.28, .5, z, .06, .14, 'glass', 'x', -.02) for z in (-.2, 0, .2)]
    for x, h, w in ((-.72, 1.9, .42), (.0, 2.3, .56), (.62, 1.8, .42)): m.box(x - .035, x + .035, .4, h + .1, -.035, .035, 'logd'); sailq(m, x + .04, .85, .85 + (h - .95) * .55, w, sail); sailq(m, x + .04, .92 + (h - .95) * .55, h, w * .74, sail)
    tube(m, [(1.2, .6, 0), (1.75, .95, 0)], [.045, .02], 'log', 6); jolly(m, 0, 0, 2.35, .55, 1.1); [hole(m, x, .2, .37, .05, .08, 'blackd', e=.06) for x in (-.6, -.3, 0, .3, .6)]; return m
def pi4():
    m = M(); m.box(-1.36, 1.36, 0, .1, -1.05, 1.05, 'logd', cap='plank'); [m.box(-1.36, 1.36, .1, .105, -1.05 + i * .21, -1.04 + i * .21, 'plankd') for i in range(1, 10)]; [m.box(-.85 - .01 * (i % 2), .7 + .01 * (i % 2), .1 + i * .1, .2 + i * .1, -.8, -.02 + .01 * (i % 2), 'drift' if i % 2 else 'driftd') for i in range(6)]; [hole(m, x, .3, 0, .08, .18, 'glass', e=.03) for x in (-.6, -.3, .45)]; hole(m, .08, .1, 0, .12, .36, 'tard', e=.03); hole(m, .7, .3, -.4, .1, .18, 'glass', 'x', .03)
    n = M(); hullq(n, 1.9, .5, .46, 0); n.t = [[(x, .5 - y, z) for x, y, z in t] for t in n.t]; shift(m, n, -.06, -.42, 1, .72); jolly(m, -.6, -.4, 1.15, .75); put(m, pi_h, -.92, .52, .58, .1); [barrel(m, x, z, 1, .1) for x, z in ((.7, .3), (.92, .3), (.8, .5))]; barrel(m, .8, .36, 1, .34); chest(m, .2, .55, 1.1, .1); [cyl(m, x, 1.0, .05, .1, .4, 'logd', n=7) for x in (-1.2, -.4, .4, 1.2)]; [m.box(x, x + .8, .32, .345, .99, 1.01, 'rope') for x in (-1.2, -.4, .4)]; return m
def pi5():
    m = M(); plate(m, 1.45, 1.15, .1, 'cliffd', 'sandl', 14, 2); stone(m, 0, -.55, .92, 1.25, 5, 'casd', 11, .1); stone(m, .85, -.4, .4, .7, 2, 'cas', 8, .1); stone(m, -.85, -.35, .42, .85, 3, 'cas', 8, .1); m.box(-.5, .5, .1, .42, -.2, .58, 'casd'); hole(m, 0, .1, .58, .16, .24, 'blackd', e=.02); skull(m, 0, .42, .12, 1.45); [cyl(m, x, z, .24, .7, 1.35 + i * .3, 'cas', .94, 9) or cone(m, x, z, .32, 1.35 + i * .3, 1.8 + i * .3, 'black', 'blackd', 9) for i, (x, z) in enumerate(((.8, -.45), (-.8, -.45)))]; jolly(m, 0, -.5, 1.3, 1.0, 1.2)
    palm(.7, 2, m, 1.2, .7, .1); palm(.7, 4, m, -1.2, .7, .1); chest(m, -.5, .85, 1.2, .1); barrel(m, .55, .85, 1, .1); return m
def pi6():
    m = M(); plate(m, 1.8, 1.42, .1, 'cliffd', 'sandl', 15, 2); cyl(m, .1, .5, 1.12, .1, .11, 'water', n=16); stone(m, -.85, -.72, .72, 1.5, 5, 'casd', 10, .1); stone(m, .55, -.85, .6, 1.1, 8, 'cas', 9, .1); skull(m, -.82, 1.3, -.6, 1.5); jolly(m, -.82, -.75, 2.5, .8, 1.3); n = galleon(); turn(n, -.12); shift(m, n, .15, .62, .95, .06); put(m, pi_h, 1.35, -.2, .5, .1); palm(.75, 2, m, 1.45, -.45, .1); palm(.6, 4, m, -1.35, .85, .1); return m
def cannon(): m = M(); m.box(-.26, .14, .06, .2, -.12, .12, 'log'); [disc(m, x, .1, .13, .1, 'logd') for x in (-.18, .1)]; tube(m, [(-.24, .22, 0), (.1, .3, 0), (.42, .38, 0)], [.12, .1, .085], 'coal', 9); disc(m, .425, .38, 0, .07, 'blackd', 'x'); [ball(m, x, y, z, .07, 'coal', 1, 7, 5) for x, y, z in ((.36, .07, .28), (.22, .07, .32), (.29, .18, .3))]; return m
def barrels(): m = M(); barrel(m, -.14, 0, 1.3); barrel(m, .16, .04, 1.3); barrel(m, .02, .24, 1.1); m.box(-.4, -.24, 0, .16, .12, .3, 'crate'); return m

# ---------- 서부 ----------
def we_h(c='plank', front='nred', two=False):
    """앞면만 높인 서부 가게"""
    m = M(); m.box(-.5, .44, 0, .06, -.4, .62, 'plankd', cap='plank'); h = .84 if two else .5; k = round(h / .085)
    for i in range(k): m.box(-.42 - .008 * (i % 2), .36 + .008 * (i % 2), .06 + i * .085, .06 + (i + 1) * .085, -.36, .3, c if i % 2 else c + 'd')
    y = .06 + k * .085; m.box(-.46, .4, .06, y + .26, .3, .35, front); m.box(-.3, .24, y + .26, y + .36, .3, .35, front); m.box(-.5, .44, y + .24, y + .28, .29, .38, 'cloth'); m.box(-.26, .2, y + .04, y + .18, .35, .37, 'cloth'); hole(m, -.03, .06, .35, .09, .28, 'tard'); [hole(m, x, .2, .35, .07, .14, 'glass') for x in (-.3, .24)]; two and [hole(m, x, .56, .35, .06, .15, 'glass') for x in (-.28, -.03, .22)]; hole(m, .368, .2, 0, .08, .15, 'glass', 'x')
    m.quad((-.5, .52, .34), (.44, .52, .34), (.44, .43, .66), (-.5, .43, .66), 'log'); [m.box(x - .02, x + .02, .06, .44, .58, .62, 'cloth') for x in (-.46, -.16, .1, .4)]; return m
def cactus(s=1.0, m=None, x=0, z=0, y=0):
    m = m or M(); q = lambda a, b, c=0: (x + a * s, y + b * s, z + c * s); tube(m, [q(0, 0), q(0, .5), q(0, .95), q(0, 1.05)], [.1 * s, .12 * s, .1 * s, .04 * s], 'cact', 8); tube(m, [q(.08, .36), q(.27, .38), q(.3, .5), q(.3, .74), q(.3, .8)], [.06 * s, .07 * s, .07 * s, .065 * s, .02 * s], 'cact', 7); tube(m, [q(-.08, .5), q(-.24, .52), q(-.27, .62), q(-.27, .82), q(-.27, .88)], [.06 * s, .065 * s, .065 * s, .06 * s, .02 * s], 'cact', 7); ball(m, *q(0, 1.07), .05 * s, 'pinkc', 1, 6, 4); return m
def smallc(): m = M(); lathe(m, 0, 0, [(.14, 0), (.22, .14), (.2, .28), (.08, .38), (0, .4)], 'cact', 'cactd', 12); ball(m, 0, .42, 0, .06, 'pinkc', 1, 6, 4); lathe(m, .3, .14, [(.09, 0), (.13, .09), (.1, .18), (0, .23)], 'cact', 'cactd', 10); stone(m, -.26, .2, .1, .1, 3, 'mesal'); return m
def wheel(m, x, y, z, r, c='log'): arcq(m, x, y, z, r * .8, r, 0, 2 * pi, c, 12, .04); [m.quad((x - S_(a) * .012, y + C(a) * .012, z + .03), (x + S_(a) * .012, y - C(a) * .012, z + .03), (x + C(a) * r + S_(a) * .012, y + S_(a) * r - C(a) * .012, z + .03), (x + C(a) * r - S_(a) * .012, y + S_(a) * r + C(a) * .012, z + .03), c) for a in [i * pi / 4 for i in range(8)]]
def wagon():
    m = M(); m.box(-.42, .42, .2, .36, -.2, .2, 'log', cap='logd'); [wheel(m, x, .17, .22, .17) for x in (-.28, .28)]; n = 8
    for i in range(n):
        a, b = pi * i / n, pi * (i + 1) / n; f = lambda t, x, k: (x, .36 + .34 * k * S_(t), .22 * C(t)); [m.quad(f(a, x, p), f(b, x, p), f(b, x + .18, q), f(a, x + .18, q), 'sail' if j % 2 else 'cloth') for j, (x, p, q) in enumerate(((-.45, 1.12, 1), (-.27, 1, .97), (-.09, .97, .97), (.09, .97, 1), (.27, 1, 1.12)))]
    return m
def windp(m=None, x=0, z=0, s=1.0, y=0):
    n = M(); [tube(n, [(a, 0, b), (a * .25, 1.1, b * .25)], [.025, .018], 'log', 5) for a in (-.22, .22) for b in (-.22, .22)]; [n.box(-.2 + h * .13, .2 - h * .13, h, h + .03, .2 - h * .13, .22 - h * .13, 'log') for h in (.35, .7)]
    for i in range(12): a, b = 2 * pi * i / 12, 2 * pi * (i + .62) / 12; n.quad((.07 * C(a), 1.2 + .07 * S_(a), .1), (.07 * C(b), 1.2 + .07 * S_(b), .1), (.34 * C(b), 1.2 + .34 * S_(b), .13), (.34 * C(a), 1.2 + .34 * S_(a), .09), 'cloth' if i % 3 else 'nred')
    disc(n, 0, 1.2, .14, .06, 'coal'); n.box(-.015, .015, 1.18, 1.22, -.36, .1, 'log'); n.quad((0, 1.32, -.5), (0, 1.32, -.3), (0, 1.1, -.3), (0, 1.1, -.5), 'nred'); m = m or M(); shift(m, n, x, z, s, y); return m
def we1(): m = site('mesad', 'log', 'rope'); wheel(m, -.12, .18, -.02, .15); m.box(.1, .3, .03, .16, -.1, .08, 'plank'); ball(m, .2, .18, 0, .06, 'gold', .7, 6, 4); return m
def we2(): m = M(); logwall(m, -.36, .32, -.27, .27, 0, .34, 4); hole(m, -.02, 0, .285, .07, .24, 'tard'); gab(m, -.36, .32, -.27, .27, .34, .26, 'plank', 'log'); m.box(-.28, -.15, .3, .74, -.14, -.02, 'mesad'); barrel(m, .46, .24, .8); return m
def we3(): m = we_h('plank', 'turq', True); cactus(.8, m, .86, -.1); [m.box(-.62 + i * .3, -.58 + i * .3, 0, .24, .84, .88, 'log') for i in range(6)]; m.box(-.62, .92, .15, .19, .845, .875, 'log'); return m
def we4():
    m = M(); m.box(-1.38, 1.38, 0, .04, -1.05, 1.05, 'mesad', cap='mesal'); put(m, we_h, -.86, -.3, .98, .04, 'plank', 'nred', True); put(m, we_h, .05, -.34, .96, .04, 'drift', 'turq'); put(m, we_h, .92, -.3, .96, .04, 'plank', 'lemon', True); put(m, wagon, -.5, .72, .72, .04); cactus(.55, m, 1.2, .7, .04); barrel(m, .3, .56, .9, .04); barrel(m, .5, .6, .9, .04); [m.box(x - .02, x + .02, .04, .24, .86, .9, 'log') for x in (.2, .6, 1.0)]; m.box(.2, 1.0, .18, .22, .865, .895, 'log'); return m
def we5():
    m = M(); m.box(-1.45, 1.45, 0, .05, -1.15, 1.15, 'mesad', cap='mesal'); m.box(-.85, .55, .05, .85, -.8, .25, 'barn'); [m.box(x - .02, x + .02, .05, .85, .24, .27, 'cloth') for x in (-.85, -.5, .2, .55)]; m.box(-.87, .57, .82, .87, -.82, .27, 'cloth')
    n = M(); z0, z1 = -.8, .25; pf = [(z0 - .1, .82), (z0 + .14, 1.22), ((z0 + z1) / 2, 1.5), (z1 - .14, 1.22), (z1 + .1, .82)]
    for (a, p), (b, q) in zip(pf, pf[1:]): m.quad((-.95, p, a), (.65, p, a), (.65, q, b), (-.95, q, b), 'coal')
    for x in (-.85, .55): [m.tri((x, .85, (z0 + z1) / 2), (x, p, a), (x, q, b), 'barn') for (a, p), (b, q) in zip(pf, pf[1:])]
    m.box(-.38, .08, .05, .6, .25, .28, 'cloth'); m.box(-.34, .04, .05, .56, .25, .3, 'tard'); hole(m, .55, 1.0, -.28, .12, .2, 'tard', 'x', .03); hole(m, .55, .05, -.28, .2, .5, 'tard', 'x', .03); cyl(m, 1.0, -.62, .27, .05, 1.35, 'cas', n=12); dome(m, .27, 1.35, .22, 'nred', 12, None, 1.0, -.62); windp(m, -1.18, .1, 1.1, .05)
    for i in range(8): m.box(-1.3 + i * .36, -1.26 + i * .36, .05, .3, .98, 1.02, 'cloth')
    [m.box(-1.3, 1.26, y, y + .035, .985, 1.015, 'cloth') for y in (.12, .22)]; put(m, wagon, .72, .55, .62, .05); [cyl(m, x, .66, .12, .05, .2, 'hay', n=9) for x in (-.62, -.34)]; cyl(m, -.48, .66, .12, .2, .35, 'hay', n=9); return m
def mesa_(m, x, z, rx, rz, h, seed, y=0):
    g = random.Random(seed); n = 11; p = [(C(2 * pi * i / n) * k, S_(2 * pi * i / n) * k) for i in range(n) for k in [1 + g.uniform(-.12, .1)]]; lv = [(1.12, 0, 'mesad'), (.94, .22, 'mesa'), (.9, .45, 'mesal'), (.88, .55, 'mesa'), (.84, .85, 'mesad'), (.82, 1.0, None)]
    for (a, u, c), (b, v, _) in zip(lv, lv[1:]): m.prism([(x + q * rx * a, z + w * rz * a) for q, w in p], y + h * u, y + h * v, c, top=b / a, cap='mesal')
def we6():
    m = M(); plate(m, 1.8, 1.42, .1, 'mesad', 'mesal', 15); mesa_(m, -.85, -.55, .72, .62, 1.9, 4, .1); mesa_(m, .98, -.6, .56, .5, 1.45, 9, .1); mesa_(m, .1, -.95, .42, .3, 2.5, 6, .1)
    for i in range(5): x = -.3 + i * .22; m.box(x - .025, x + .025, .1, 1.2, -.42, -.37, 'log'); m.box(x - .025, x + .025, .1, 1.2, -.62, -.57, 'log')
    [m.box(-.35, .62, y, y + .035, -.42, -.38, 'logd') for y in (.45, .82)]; m.box(-.5, .75, 1.2, 1.26, -.66, -.34, 'logd', cap='plank'); shift(m, (lambda n: (train(n, 0, 0, .5), n)[1])(M()), .28, -.5, 1, 1.26)
    put(m, we_h, -.98, .5, .72, .1, 'plank', 'nred', True); put(m, we_h, -.22, .56, .72, .1, 'drift', 'lemon', True); put(m, we_h, .54, .52, .72, .1, 'plank', 'turq'); tower_tank(m, 1.28, .4, .85, .1); m.box(-.95, -.55, .1, .1, .1, .1, 'log'); cactus(.55, m, 1.45, .9, .1); cactus(.45, m, -1.5, .75, .1); put(m, wagon, .45, 1.12, .5, .1); return m
train, tower_tank = Q.train, Q.tower_tank

# ---------- 얼음 왕국 ----------
def igloo(r=.44, tunnel=True, m=None, x=0, z=0, y=0):
    m = m or M(); n = 14
    for j in range(5):
        a, b = pi / 2 * j / 5, pi / 2 * (j + 1) / 5
        for i in range(n): f = lambda t, k: (x + r * C(t) * C(2 * pi * (k + j * .5) / n), y + r * .86 * S_(t), z + r * C(t) * S_(2 * pi * (k + j * .5) / n)); m.quad(f(a, i), f(a, i + 1), f(b, i + 1), f(b, i), ('icel', 'ice', 'icel', 'iced')[(i + j) % 4])
    if tunnel:
        for i in range(6): a, b = pi * i / 6, pi * (i + 1) / 6; q = r * .42; m.quad((x + q * C(a), y + q * 1.1 * S_(a), z + r * .7), (x + q * C(b), y + q * 1.1 * S_(b), z + r * .7), (x + q * C(b), y + q * 1.1 * S_(b), z + r * 1.4), (x + q * C(a), y + q * 1.1 * S_(a), z + r * 1.4), 'ice' if i % 2 else 'icel')
        arch(m, x, y, z + r * 1.4, r * .3, r * .1, 'deepiced', e=.01)
    return m
def spike(m, x, z, r, h, y=0, tx=0, tz=0, a='ice', b='iced', c='icel'):
    n = 6; f = lambda i, k, t: (x + r * k * C(2 * pi * i / n) + tx * t, y + h * t, z + r * k * S_(2 * pi * i / n) + tz * t)
    for i in range(n): m.quad(f(i, .85, 0), f(i + 1, .85, 0), f(i + 1, 1, .72), f(i, 1, .72), (a, b, c)[i % 3]); m.tri(f(i, 1, .72), f(i + 1, 1, .72), f(0, 0, 1), c if i % 2 else a)
def ic_h(c='deepice'): m = igloo(.42); m.quad((-.02, .42, .02), (.02, .42, .02), (.02, .8, 0), (-.02, .8, 0), 'log'); m.quad((0, .8, 0), (.26, .76, .06), (.26, .62, .06), (0, .62, 0), c); return m
def ic1(): m = site('icel', 'deepice', 'cloth'); [m.box(x - .09, x + .09, .03 + y, .15 + y, -.07, .07, 'ice') for x, y in ((-.2, 0), (0, 0), (-.1, .12))]; spike(m, .27, .1, .06, .26, .03); return m
def ic3(): m = igloo(.44); igloo(.32, False, m, .68, -.1); [m.quad((.3, .26, z), (.5, .26, z), (.5, 0, z * 1.5), (.3, 0, z * 1.5), 'ice') for z in (-.12, .12)]; m.box(.3, .5, .24, .27, -.13, .13, 'icel'); firt(.75, m, -.7, -.1); fire_(m, .55, .5, 0, 1.1); return m
def ic4():
    m = M(); plate(m, 1.42, 1.12, .08, 'iced', 'icel', 14); m.box(-.8, .7, .08, .72, -.75, .05, 'ice'); [m.box(-.81, .71, .08 + i * .16, .095 + i * .16, -.76, .06, 'icel') for i in range(5)]; fr(m, -.88, .78, -.83, .13, .72, 1.1, 'snow', .5, 'snowd'); [arch(m, x, .26, .05, .08, .2, 'deepice', e=.03) for x in (-.56, .46)]; arch(m, -.05, .08, .05, .14, .3, 'deepiced', e=.04); arch(m, .7, .26, -.35, .1, .2, 'deepice', 'x', .03)
    [spike(m, x, z, .13, h, .08, t) for x, z, h, t in ((-.98, -.6, 1.5, -.1), (-.86, -.2, 1.0, -.12), (.9, -.7, 1.7, .1), (.98, -.3, 1.1, .14))]; igloo(.27, True, m, -.85, .52, .08); igloo(.27, True, m, .85, .52, .08); put(m, snowman, 0, .75, .6, .08); return m
def ic5():
    m = M(); plate(m, 1.45, 1.15, .1, 'iced', 'icel', 14); cyl(m, 0, -.2, .8, .1, .3, 'ice', .95, 8, 'icel'); [spike(m, .55 * C(a), -.2 + .5 * S_(a), .2, h, .28, .12 * C(a), .1 * S_(a), *(('deepice', 'deepiced', 'ice') if i % 2 else ('ice', 'iced', 'icel'))) for i, (a, h) in enumerate(((0, 1.5), (.9, 1.1), (1.9, 1.2), (2.9, 1.6), (3.9, 1.9), (5.2, 2.0)))]; spike(m, 0, -.2, .34, 2.9, .28); arch(m, 0, .3, .36, .15, .34, 'deepiced', e=.03); steps(m, -.2, .2, .1, .3, .74, .5, 3, 'icel'); [firt(.6, m, x, z, .1) for x, z in ((-1.15, .55), (1.15, .55))]; [spike(m, x, .9, .07, .34, .1) for x in (-.55, .55)]; return m
def ic6():
    m = M(); plate(m, 1.8, 1.42, .16, 'deepice', 'icel', 16); cyl(m, 0, -.3, 1.12, .16, .5, 'ice', .94, 10, 'icel'); m.box(-.66, .66, .5, 1.3, -.8, .1, 'ice'); [m.box(-.67, .67, .5 + i * .2, .515 + i * .2, -.81, .11, 'icel') for i in range(5)]; m.box(-.72, .72, 1.28, 1.38, -.86, .16, 'snow')
    for x, z, h, hh in ((-.7, .1, 1.5, 1.0), (.7, .1, 1.5, 1.0), (-.7, -.8, 1.9, 1.2), (.7, -.8, 1.9, 1.2), (0, -.4, 2.3, 1.7)): r = .3 if x == 0 else .2; cyl(m, x, z, r, .5, h, 'ice', .95, 8); cyl(m, x, z, r * 1.2, h - .06, h + .04, 'snow', n=8); spike(m, x, z, r * 1.05, hh, h, 0, 0, 'deepice', 'deepiced', 'ice')
    [arch(m, x, .8, .1, .07, .22, 'deepice', e=.03) for x in (-.38, .38)]; arch(m, 0, .5, .1, .17, .4, 'deepiced', e=.04); [arch(m, .66, .8, z, .08, .22, 'deepice', 'x', .03) for z in (-.5, -.2)]; steps(m, -.24, .24, .16, .5, 1.15, .72, 6, 'snow'); [spike(m, 1.3 * C(a), -.1 + 1.05 * S_(a), .13, h, .16, .2 * C(a), .14 * S_(a)) for a, h in ((.05, .9), (.4, .6), (2.75, .6), (3.1, .9), (3.5, 1.2), (5.9, 1.2))]; put(m, igloo, -1.05, .85, .55, .16, .44); put(m, snowman, .85, .95, .6, .16); firt(.55, m, 1.35, .7, .16); return m
def snowman():
    m = M(); [ball(m, 0, y, 0, r, 'snow', .95, 10, 6) for y, r in ((.2, .24), (.52, .175), (.78, .125))]; cyl(m, 0, 0, .15, .87, .9, 'coal', n=9); cyl(m, 0, 0, .1, .9, 1.06, 'coal', n=9); tube(m, [(0, .78, .1), (0, .77, .28)], [.03, .006], 'pump', 5); [ball(m, x, .83, .11, .02, 'coal', 1, 5, 3) for x in (-.05, .05)]; m.box(-.15, .15, .63, .7, -.15, .15, 'nred'); m.box(.04, .11, .42, .66, .13, .19, 'nred'); [tube(m, [(e * .15, .55, 0), (e * .42, .72, .04)], [.018, .012], 'logd', 5) for e in (-1, 1)]; return m
def icespk(): m = M(); [spike(m, x, z, r, h, 0, t) for x, z, r, h, t in ((0, 0, .13, .9, .04), (.2, .06, .09, .55, .14), (-.18, .05, .1, .62, -.14), (.03, .2, .08, .36, 0))]; return m

# ---------- 해저 ----------
def shell(c='coralp', s=1.0):
    """부채 조개 집"""
    m = M(); n = 9
    for i in range(n):
        a, b = pi * i / n, pi * (i + 1) / n; f = lambda t, r, z: (r * C(t), .02 + r * 1.05 * S_(t), z); col = c if i % 2 else c + 'd'; m.quad(f(a, .5, .1), f(b, .5, .1), f(b, .4, .34), f(a, .4, .34), col); m.quad(f(a, .5, .1), f(b, .5, .1), f(b, .28, -.34), f(a, .28, -.34), col); m.tri((0, .02, .34), f(a, .4, .34), f(b, .4, .34), 'pearl' if i % 2 else 'pearld'); m.tri((0, .02, -.34), f(a, .28, -.34), f(b, .28, -.34), col)
    arch(m, 0, 0, .34, .11, .16, 'deep', e=.03); [disc(m, e * .22, .2, .36, .05, 'glass', n=8) for e in (-1, 1)]; ball(m, 0, .56, .2, .06, 'pearl', 1, 7, 5); return m
def spiral(c='shy', s=1.0): m = M(); lathe(m, 0, 0, [(.42, 0), (.46, .16), (.36, .32), (.38, .4), (.27, .58), (.29, .65), (.18, .82), (.19, .88), (.08, 1.06), (0, 1.2)], c, c + 'd', 11); arch(m, 0, 0, .4, .1, .16, 'deep', e=.04); disc(m, .42, .26, .0, .06, 'glass', 'x', 8); disc(m, -.18, .48, .32, .05, 'glass', n=8); return m
def coral(m=None, x=0, z=0, s=1.0, y=0, c='coralp'):
    m = m or M(); q = lambda a, b, d: (x + a * s, y + b * s, z + d * s); tube(m, [q(0, 0, 0), q(0, .3, 0), q(.04, .62, 0), q(0, .92, 0)], [.09 * s, .07 * s, .055 * s, .04 * s], c, 7)
    for a, b, h, t in ((.3, .25, .3, .1), (-.28, .4, .3, .06), (.2, .55, .26, -.08), (-.16, .2, .22, .18)): tube(m, [q(0, b, 0), q(a * .7, b + .08, t), q(a, b + h, t), q(a * 1.05, b + h + .12, t)], [.05 * s, .045 * s, .04 * s, .03 * s], c, 6); ball(m, *q(a * 1.05, b + h + .13, t), .045 * s, c, 1, 6, 4)
    ball(m, *q(0, .94, 0), .05 * s, c, 1, 6, 4); return m
def kelp(m=None, x0=0, z0=0, s=1.0, y=0):
    m = m or M()
    for j, (x, z, h) in enumerate(((0, 0, 1.0), (.14, .08, .72), (-.14, .05, .8), (.02, .17, .5))):
        pr = None
        for i in range(7): t = i / 6; w = .07 * (1 - .75 * t) * s; c = (x0 + (x + .07 * S_(i * 1.3 + j)) * s, y + h * t * s, z0 + z * s); p = ((c[0] - w, c[1], c[2]), (c[0] + w, c[1], c[2] + .02)); pr and m.quad(pr[0], pr[1], p[1], p[0], 'kelp' if (i + j) % 2 else 'kelpd'); pr = p
    return m
def bubble(m, x, z, r, y=0): cyl(m, x, z, r * 1.06, y, y + .1, 'atl', n=16); lathe(m, x, z, [(r, .1), (r * .96, .1 + r * .35), (r * .72, .1 + r * .72), (r * .38, .1 + r * .94), (0, .1 + r)], 'icel', 'sky', 14, y)
def oc1(): m = site('sandl', 'coralp', 'rope'); lathe(m, -.16, 0, [(.12, 0), (.13, .06), (.09, .1), (.1, .14), (.04, .22), (0, .28)], 'shy', 'shyd', 9, .03); ball(m, .16, .08, .06, .06, 'pearl', 1, 7, 5); m.quad((.08, .035, -.2), (.3, .035, -.2), (.3, .035, -.02), (.08, .035, -.02), 'atl'); return m
def oc3(): m = spiral('coralp'); put(m, shell, .82, -.05, .72, 0, 'shy'); coral(m, -.62, .28, .6); kelp(m, .42, .52, .55); return m
def oc4():
    m = M(); plate(m, 1.42, 1.12, .08, 'sandd', 'sandl', 14); bubble(m, 0, -.3, .72, .08); [strip(m, 0, -.3, [(.72, .1), (.69, .35), (.52, .62), (.27, .78), (0, .82)], i * pi / 4, .02, 'atld', .08, e=.03) for i in range(8)]; arch(m, 0, .08, .46, .15, .26, 'atld', e=.04); m.box(-.2, .2, .08, .4, .3, .46, 'atl'); put(m, spiral, -.95, .42, .66, .08); put(m, shell, .95, .45, .7, .08, 'coralp'); coral(m, -1.1, -.5, .8, .08); coral(m, 1.1, -.5, .8, .08, 'plumy'); kelp(m, .1, .82, .5, .08); return m
def trident(m, x, y, z, s=1.0): m.box(x - .03 * s, x + .03 * s, y, y + 1.1 * s, z - .03 * s, z + .03 * s, 'gold'); m.box(x - .24 * s, x + .24 * s, y + .66 * s, y + .72 * s, z - .03 * s, z + .03 * s, 'gold'); [m.box(x + e * .24 * s - .03 * s, x + e * .24 * s + .03 * s, y + .66 * s, y + .98 * s, z - .03 * s, z + .03 * s, 'gold') or fr(m, x + e * .24 * s - .05 * s, x + e * .24 * s + .05 * s, z - .03 * s, z + .03 * s, y + .98 * s, y + 1.12 * s, 'gold', 0) for e in (-1, 1)]; fr(m, x - .05 * s, x + .05 * s, z - .03 * s, z + .03 * s, y + 1.1 * s, y + 1.26 * s, 'gold', 0)
def oc5():
    m = M(); plate(m, 1.45, 1.15, .1, 'sandd', 'sandl', 14); [m.box(-1.0 + i * .08, 1.0 - i * .08, .1 + i * .09, .19 + i * .09, -.92 + i * .08, .5 - i * .08, 'atl' if i % 2 else 'pearl') for i in range(3)]; m.box(-.62, .62, .37, 1.2, -.62, .16, 'deepice')
    for i in range(6): column(m, -.74 + i * .296, .26, .37, 1.2, .06, 'pearl')
    for i in range(4): column(m, .74, -.68 + i * .3, .37, 1.2, .06, 'pearl')
    m.box(-.84, .84, 1.2, 1.34, -.78, .36, 'atl'); cyl(m, 0, -.22, .52, 1.34, 1.46, 'gold', n=16); lathe(m, 0, -.22, [(.5, 0), (.46, .24), (.3, .44), (0, .54)], 'coralp', 'coralpd', 16, 1.46); trident(m, 0, 1.96, -.22, .7); coral(m, -1.18, .45, .8, .1); coral(m, 1.18, .45, .8, .1, 'plumy'); kelp(m, -.75, .85, .6, .1); kelp(m, .75, .85, .6, .1); steps(m, -.22, .22, .1, .37, .82, .5, 4, 'pearl'); return m
def oc6():
    m = M(); plate(m, 1.8, 1.42, .14, 'sandd', 'sandl', 16); lathe(m, 0, -.35, [(.95, 0), (.7, .3), (.5, .8), (.42, 1.4), (.5, 1.7), (.46, 1.8), (.3, 2.3), (.34, 2.45), (.16, 2.9), (0, 3.2)], 'atl', 'atld', 14, .14); [cyl(m, 0, -.35, r, y, y + .08, 'gold', n=14) for r, y in ((.6, .72), (.56, 1.84), (.38, 2.56))]; trident(m, 0, 3.2, -.35, .75); [arch(m, x, 1.1, .08 + .02, .05, .16, 'glass', e=.03) for x in (-.14, .14)]; arch(m, 0, .14, .5, .2, .42, 'deep', e=.06); [strip(m, 0, -.35, [(.95, 0), (.7, .3), (.5, .8), (.42, 1.4)], a, .05, 'pearl', .14, e=.05) for a in (.6, 2.5, 3.4, 5.9)]
    for a, h in ((.35, 1.2), (2.8, 1.35), (4.0, 1.6), (5.4, 1.5)): x, z = 1.12 * C(a), -.35 + .85 * S_(a); tube(m, [(x, .14, z), (x * 1.05, h * .5, z), (x * .98, h, z)], [.12, .08, .07], 'coralp', 7); lathe(m, x * .98, z, [(.05, -.06), (.28, 0), (.26, .16), (.15, .28), (0, .33)], 'icel', 'sky', 12, h)
    put(m, spiral, -1.08, .72, .58, .14); put(m, shell, 1.05, .78, .62, .14, 'shy'); coral(m, -.5, 1.02, .5, .14, 'plumy'); kelp(m, .45, 1.08, .55, .14); coral(m, 1.5, .1, .6, .14); put(m, submar, .3, .75, .42, 1.25); return m
def clam(): m = M(); lathe(m, 0, 0, [(.2, 0), (.4, .1), (.42, .16)], 'plumy', 'plumyd', 14); cyl(m, 0, 0, .38, .12, .15, 'pearl', n=14); n = M(); lathe(n, 0, 0, [(.42, 0), (.38, .12), (.2, .22), (0, .25)], 'plumy', 'plumyd', 14); c, s = C(-.95), S_(-.95); m.t += [[(x, .16 + y * c - (z + .4) * s, -.4 + y * s + (z + .4) * c) for x, y, z in t] for t in n.t]; m.c += n.c; ball(m, 0, .28, .02, .14, 'pearl', 1, 9, 6); return m
def submar():
    m = M(); n = M(); lathe(n, 0, 0, [(0, -.56), (.16, -.46), (.24, -.2), (.24, .2), (.18, .42), (0, .54)], 'subm', 'submd', 10); m.t += [[(y, .32 + x, z) for x, y, z in t] for t in n.t]; m.c += n.c; cyl(m, 0, 0, .12, .52, .74, 'subm', n=9); cyl(m, 0, 0, .14, .72, .76, 'nred', n=9); tube(m, [(.02, .74, 0), (.02, .94, 0), (.14, .96, 0)], [.02, .02, .025], 'coal', 5); [(disc(m, x, .34, .235, .08, 'nred', n=9), disc(m, x, .34, .245, .055, 'sky', n=9)) for x in (-.2, .04, .28)]; [m.quad((-.5, .32, 0), (-.62, .32 + e * .2, 0), (-.7, .32 + e * .2, 0), (-.62, .32, 0), 'nred') for e in (-1, 1)]; m.box(-.62, -.5, .28, .36, -.16, .16, 'nred'); return m

# ---------- 과자 나라 ----------
def cane(m, x, z, h=.7, s=1.0, y=0, c='candyr'):
    pts = [(0, 0), (0, h * .25), (0, h * .5), (0, h * .75), (.03, h * .92), (.1, h), (.18, h * .94), (.2, h * .8)]
    for i, (p, q) in enumerate(zip(pts, pts[1:])): n = M(); tube(n, [(x + p[0] * s, y + p[1] * s, z), (x + q[0] * s, y + q[1] * s, z)], [.045 * s] * 2, 'log', 7); m.t += n.t; m.c += [B.KEYS.index(c if i % 2 else 'frost')] * len(n.c)
def ca_h(c='pinkc', body='ging'):
    m = M(); m.box(-.44, .38, 0, .46, -.32, .32, body); m.box(-.46, .4, .42, .48, -.34, .34, 'frost'); arch(m, -.04, 0, .32, .09, .2, 'choco', e=.03); [(hole(m, x, .16, .32, .075, .15, 'frost', e=.02), hole(m, x, .18, .32, .05, .11, 'glass', e=.03)) for x in (-.28, .22)]; hole(m, .38, .14, 0, .09, .17, 'frost', 'x', .02); hole(m, .38, .16, 0, .06, .13, 'glass', 'x', .03); gab(m, -.44, .38, -.32, .32, .48, .42, c, body, .1); m.box(-.55, .49, .86, .93, -.06, .06, 'frost')
    for i in range(6): x = -.46 + i * .172; ball(m, x, .42, .42, .055, 'frost', .9, 6, 4)
    for i, (x, t) in enumerate(((-.3, .35), (-.05, .6), (.2, .3), (.3, .7), (-.42, .72))): ball(m, x, .5 + .4 * t, .42 * (1 - t) + .02, .045, ('lemon', 'mint', 'skyb', 'candyr', 'mint')[i], .8, 6, 4)
    return m
def lolli(m=None, x=0, z=0, s=1.0, y=0, a='candyr', b='frost'):
    m = m or M(); m.box(x - .025 * s, x + .025 * s, y, y + .6 * s, z - .025 * s, z + .025 * s, 'frost'); n = 12; cy = y + .84 * s; r = .3 * s
    for i in range(n): p, q = 2 * pi * i / n, 2 * pi * (i + 1) / n; f = lambda t, k, e: (x + r * k * C(t), cy + r * k * S_(t), z + e * s); col = a if i % 2 else b; m.tri((x, cy, z + .06 * s), f(p + .5, .55, .055), f(q + .5, .55, .055), col); m.quad(f(p + .5, .55, .055), f(q + .5, .55, .055), f(q, 1, .04), f(p, 1, .04), col); m.quad(f(p, 1, .04), f(q, 1, .04), f(q, 1, -.04), f(p, 1, -.04), a)
    return m
def cottonc(m=None, x=0, z=0, s=1.0, y=0, c=('pinkc', 'pinkcd')): m = m or M(); lathe(m, x, z, [(.03, 0), (.1, .45)], 'waf', 'wafd', 8, y, s); [pad(m, x + a * s, y + b * s, z + d * s, r * s, .32 * s, c, i + 5) for i, (a, b, d, r) in enumerate(((-.08, .36, .03, .26), (.1, .5, 0, .27), (0, .7, 0, .19)))]; return m
def cupcake(m, x, z, s=1.0, y=0, c='pinkc', w='skyb'): lathe(m, x, z, [(.28, 0), (.38, .34)], w, 'frost', 16, y, s); lathe(m, x, z, [(.38, .32), (.45, .4), (.36, .54), (.38, .58), (.24, .74), (.25, .78), (.08, .94), (0, 1.0)], c, c + 'd', 12, y, s); ball(m, x, y + 1.02 * s, z, .08 * s, 'candyr', 1, 7, 5); arch(m, x, y, z + .33 * s, .09 * s, .13 * s, 'choco', e=.05)
def donut(m, x, y, z, r, c='pinkc'):
    n, k = 14, 7; f = lambda i, j: (x + (r + r * .42 * C(2 * pi * j / k)) * C(2 * pi * i / n), y + (r + r * .42 * C(2 * pi * j / k)) * S_(2 * pi * i / n), z + r * .42 * S_(2 * pi * j / k))
    for i in range(n):
        for j in range(k): m.quad(f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1), c if j in (0, 1, 2) else 'waf')
    [ball(m, x + r * C(a), y + r * S_(a), z + r * .42, r * .07, ('lemon', 'mint', 'skyb')[i % 3], 1, 5, 3) for i, a in enumerate([j * .7 for j in range(9)])]
def cd1(): m = site('choco', 'candyr', 'frost'); m.box(-.26, .0, .03, .12, -.12, .12, 'ging', cap='frost'); [ball(m, x, .09, z, .055, c, 1, 6, 4) for x, z, c in ((.16, -.08, 'mint'), (.28, .04, 'lemon'), (.16, .12, 'pinkc'))]; return m
def cd2(): m = M(); m.box(-.34, .3, 0, .34, -.26, .26, 'ging'); arch(m, -.02, 0, .26, .07, .15, 'choco', e=.03); gab(m, -.34, .3, -.26, .26, .34, .32, 'choco', 'ging', .08); m.box(-.42, .38, .63, .69, -.05, .05, 'frost'); [ball(m, -.34 + i * .165, .28, .34, .045, 'frost', .9, 6, 4) for i in range(5)]; cane(m, .46, .24, .42); return m
def cd3(): m = ca_h('pinkc'); lolli(m, .84, -.1, .95); [cane(m, -.66 + i * .34, .68, .32) for i in range(5)]; return m
def cd4():
    m = M(); plate(m, 1.42, 1.12, .1, 'choco', 'frost', 16, 1, .02); cupcake(m, -.6, -.35, 1.2, .1); cupcake(m, .55, -.42, 1.35, .1, 'mint', 'lemon'); put(m, ca_h, -.9, .55, .62, .1, 'mint'); donut(m, .98, .5, .5, .27); lolli(m, .02, -.75, 1.2, .1); lolli(m, 1.2, -.3, .7, .1, 'skyb'); [cane(m, x, .82, .4, 1, .1) for x in (-.3, .3)]; [cyl(m, x, z, .09, .1, .14, c, n=8) for x, z, c in ((-.1, .3, 'lemon'), (.05, .5, 'mint'), (-.08, .7, 'pinkc'), (.06, .9, 'skyb'))]; return m
def cakes(m, x, z, tiers, y):
    for i, (r, h, a, f) in enumerate(tiers):
        cyl(m, x, z, r, y, y + h, a, n=18, cap='frost'); cyl(m, x, z, r * 1.03, y + h - .07, y + h + .03, f, n=18); n = 14
        for k in range(n): t = 2 * pi * k / n; m.quad((x + r * 1.04 * C(t - .1), y + h - .05, z + r * 1.04 * S_(t - .1)), (x + r * 1.04 * C(t + .1), y + h - .05, z + r * 1.04 * S_(t + .1)), (x + r * 1.04 * C(t + .06), y + h - .13 - .06 * (k % 2), z + r * 1.04 * S_(t + .06)), (x + r * 1.04 * C(t - .06), y + h - .13 - .06 * (k % 2), z + r * 1.04 * S_(t - .06)), f)
        y += h
    return y
def cd5():
    m = M(); plate(m, 1.45, 1.15, .08, 'pinkcd', 'frost', 18, 1, .01); t = cakes(m, 0, -.15, ((.98, .5, 'waf', 'pinkc'), (.74, .46, 'choco', 'frost'), (.52, .44, 'pinkc', 'mint'), (.32, .4, 'waf', 'choco')), .08); [ball(m, .85 * C(a), .64, -.15 + .85 * S_(a), .08, 'candyr', 1, 7, 5) for a in [i * pi / 5 for i in range(10)]]; [ball(m, .42 * C(a), 1.54, -.15 + .42 * S_(a), .06, 'lemon', 1, 6, 4) for a in [i * pi / 4 for i in range(8)]]
    for x in (-.14, 0, .14): cyl(m, x, -.15, .03, t, t + .3, 'skyb', n=6); cone(m, x, -.15, .035, t + .32, t + .46, 'ember', 'lemon', 6)
    arch(m, 0, .08, .83, .15, .22, 'choco', e=.03); [disc(m, x, 1.0 - .2, .6, .08, 'glass') for x in ()]; [arch(m, x, .7, .58, .06, .1, 'glass', e=.04) for x in (-.2, .2)]; cane(m, -.9, .85, .55, 1, .08); lolli(m, 1.15, .6, .8, .08); cottonc(m, -1.2, .4, .7, .08); return m
def conet(m, x, z, r, y0, y1, c, wall='waf'): cyl(m, x, z, r, y0, y1, wall, 1, 12); [cyl(m, x, z, r * 1.02, y0 + (y1 - y0) * f, y0 + (y1 - y0) * f + .05, 'frost', n=12) for f in (.3, .65)]; lathe(m, x, z, [(1.0, 0), (1.3, .15), (1.25, .5), (.95, .9), (.98, 1.0), (.6, 1.4), (.2, 1.75), (0, 1.9)], c, c + 'd', 12, y1, r); ball(m, x, y1 + r * 1.95, z, r * .25, 'candyr', 1, 7, 5); hole(m, x, y0 + (y1 - y0) * .42, z + r * .95, r * .25, r * .5, 'choco', e=.03); hole(m, x + r * .95, y0 + (y1 - y0) * .42, z, r * .25, r * .5, 'choco', 'x', .03)
def cd6():
    m = M(); plate(m, 1.8, 1.42, .14, 'choco', 'pinkc', 18, 1, .02); m.box(-.95, .95, .14, .8, -.9, .3, 'ging'); m.box(-.99, .99, .76, .86, -.94, .34, 'frost'); [ball(m, -.95 + i * .19, .74, .34, .07, 'frost', .9, 6, 4) for i in range(11)]; [ball(m, .99, .74, -.88 + i * .2, .07, 'frost', .9, 6, 4) for i in range(7)]; m.box(-.55, .55, .86, 1.5, -.74, .02, 'pinkc'); m.box(-.59, .59, 1.46, 1.56, -.78, .06, 'frost')
    arch(m, 0, .14, .3, .2, .34, 'choco', e=.05); [arch(m, x, 1.0, .02, .08, .2, 'glass', e=.04) for x in (-.3, 0, .3)]; [arch(m, x, .3, .3, .09, .18, 'glass', e=.04) for x in (-.6, .6)]; [arch(m, .95, .3, z, .09, .18, 'glass', 'x', .04) for z in (-.6, -.2)]
    for x, z, r, h, c in ((-.98, .3, .24, 1.15, 'mint'), (.98, .3, .24, 1.15, 'mint'), (-.98, -.9, .24, 1.45, 'pinkc'), (.98, -.9, .24, 1.45, 'pinkc'), (-.55, -.4, .2, 1.95, 'skyb'), (.55, -.4, .2, 1.95, 'skyb'), (0, -.4, .3, 2.35, 'pinkc')): conet(m, x, z, r, .14 if abs(x) > .9 else .86, h, c)
    donut(m, 0, 1.78, .02, .17, 'choco'); [cane(m, e * .4, .75, .6, 1.1, .14) for e in (-1, 1)]; lolli(m, -1.4, .55, .8, .14, 'skyb'); lolli(m, 1.42, .55, .8, .14); cupcake(m, -.85, 1.0, .4, .14, 'mint', 'lemon'); cupcake(m, .85, 1.0, .4, .14, 'pinkc', 'skyb'); m.box(-.14, .14, .14, .16, .4, 1.36, 'choco'); return m

# ---------- 버섯 숲 ----------
CAP = [(.12, .4), (.5, .36), (.56, .46), (.46, .68), (.26, .84), (0, .9)]
def mush(m, x, z, s=1.0, y=0, c='shr', h=1.0, door_=True, win_=True):
    k = .4 * h; lathe(m, x, z, [(.26, 0), (.2, k * .5), (.17, k + .04)], 'stem', 'stemd', 10, y, s); yy = y + (k - .4) * s; lathe(m, x, z, CAP, c, c, 12, yy, s); lathe(m, x, z, [(.17, .38), (.5, .355)], 'stemd', 'stem', 14, yy, s)
    for a, r, t in ((.5, .5, .62), (1.5, .44, .71), (2.4, .52, .57), (.95, .24, .85), (3.4, .4, .74), (5.4, .4, .74), (2.0, .2, .87), (0, .52, .57)): p = (x + r * s * C(a), yy + t * s, z + r * s * S_(a)); ball(m, *p, .06 * s, 'frost', .7, 7, 4)
    if door_: arch(m, x, y, z + .235 * s, .085 * s, .17 * s, 'logd', e=.03 * s); ball(m, x + .04 * s, y + .13 * s, z + .27 * s, .014 * s, 'gold', 1, 5, 3)
    if win_ and h > 1.2: disc(m, x + .06 * s, y + k * .72 * s, z + .215 * s, .055 * s, 'glass', n=8)
    if win_: disc(m, x + .22 * s, y + .24 * s, z, .055 * s, 'glass', 'x', 8)
def mu_h(c='shr', h=1.2): m = M(); mush(m, 0, 0, .95, 0, c, h); m.box(-.05, .05, 0, .02, .28, .5, 'cas'); return m
def shrooms(): m = M(); mush(m, -.05, 0, .62, 0, 'shb', 1.3, False, False); mush(m, .24, .12, .38, 0, 'shb', 1, False, False); mush(m, -.26, .2, .3, 0, 'shy', 1, False, False); return m
def tulip():
    m = M(); tube(m, [(0, 0, 0), (.03, .35, 0), (0, .7, 0)], [.03, .025, .025], 'kelp', 6); lathe(m, 0, 0, [(.04, .66), (.17, .78), (.18, .94), (.12, 1.06)], 'pinkc', 'pinkcd', 8); [m.quad((0, .02, 0), (e * .1, .2, .08), (e * .26, .5, .04), (e * .1, .26, -.04), 'kelp') for e in (-1, 1)]; return m
def mu1(): m = site('earth', 'log', 'rope'); mush(m, -.14, 0, .34, .03, 'shr', 1, False, False); mush(m, .14, .1, .24, .03, 'shy', 1, False, False); return m
def mu2(): m = M(); mush(m, 0, 0, .78, 0, 'shy', .95); m.box(.4, .56, 0, .1, .1, .28, 'log', cap='sprout'); return m
def mu3(): m = M(); mush(m, -.2, -.05, 1.15, 0, 'shr', 1.45); mush(m, .62, .12, .72, 0, 'shb', 1.1); [m.box(-.62 + i * .17, -.57 + i * .17, 0, .18, .62, .66, 'log') for i in range(9)]; m.box(-.62, .8, .09, .12, .625, .655, 'log'); lamp(m, .2, .34, .62, .05); return m
def mu4():
    m = M(); plate(m, 1.42, 1.12, .06, 'earth', 'grass', 15); lathe(m, 0, -.4, [(.62, 0), (.46, .3), (.42, .9), (.46, 1.0)], 'log', 'logd', 12, .06); O.disc2(m, 0, 1.065, -.4, .46, 'crate', 12); O.disc2(m, 0, 1.07, -.4, .3, 'wood', 12); arch(m, 0, .06, .06, .14, .26, 'tard', e=.06); [disc(m, x, .7, .03, .075, 'glass', n=9) for x in (-.2, .2)]; mush(m, 0, -.42, .62, 1.06, 'shr', 1, False, False)
    mush(m, -.92, .3, .72, .06, 'shb', 1.2); mush(m, .92, .3, .72, .06, 'shy', 1.2); mush(m, -.95, -.55, .6, .06, 'shy', 1.4); mush(m, .95, -.6, .62, .06, 'shr', 1.4); cyl(m, 0, .66, .2, .06, .12, 'cas', n=10); cyl(m, 0, .66, .16, .12, .125, 'water', n=10); return m
def mu5():
    m = M(); plate(m, 1.45, 1.15, .08, 'earth', 'grass', 15); lathe(m, 0, -.2, [(.6, 0), (.42, .4), (.36, 1.2), (.32, 1.75)], 'stem', 'stemd', 12, .08); cp = [(.32, 1.6), (1.1, 1.5), (1.22, 1.68), (1.02, 2.1), (.6, 2.42), (0, 2.55)]; lathe(m, 0, -.2, cp, 'shr', 'shr', 16, .08)
    [ball(m, r * C(a), .08 + t, -.2 + r * S_(a), .12, 'frost', .7, 8, 4) for a, r, t in ((.4, 1.1, 1.96), (1.3, 1.14, 1.88), (2.2, 1.08, 2.0), (.9, .7, 2.36), (2.0, .55, 2.46), (3.2, 1.1, 1.96), (5.5, .8, 2.3), (1.5, .1, 2.62))]; arch(m, 0, .08, .32, .14, .3, 'logd', e=.05)
    halo(m, 0, -.2, .62, .24, .78, .07, ('crate', 'log'), 16); halo(m, 0, -.2, .56, .22, 1.24, .06, ('crate', 'log'), 16); m.c = [B.KEYS.index('gold') if B.KEYS[c] == 'neon' else c for c in m.c]; [disc(m, x, y, z, .07, 'glass', n=9) for x, y, z in ((-.1, 1.02, .2), (.12, 1.44, .18))]; disc(m, .4, 1.02, -.2, .07, 'glass', 'x', 9); [lamp(m, 1.0 * C(a), 1.32, -.2 + 1.0 * S_(a), .07) for a in (.3, 1.2, 2.0, 2.9)]; mush(m, -1.02, .5, .62, .08, 'shy', 1.1); mush(m, 1.02, .52, .58, .08, 'shb', 1.1); return m
halo = Q.halo
def mu6():
    m = M(); plate(m, 1.8, 1.42, .14, 'earth', 'grass', 16)
    def big_(x, z, h, r, c, sr):
        lathe(m, x, z, [(sr * 1.5, 0), (sr * 1.1, h * .3), (sr * .9, h * .7), (sr * .85, h)], 'stem', 'stemd', 11, .14); lathe(m, x, z, [(sr * .85, h - .08), (r * .92, h - .16), (r, h), (r * .84, h + r * .38), (r * .48, h + r * .64), (0, h + r * .74)], c, c, 14, .14)
        [ball(m, x + r * q * C(a), .14 + h + r * t, z + r * q * S_(a), r * .1, 'frost', .7, 7, 4) for a, q, t in ((.4, .9, .25), (1.3, .93, .19), (2.2, .88, .28), (.9, .56, .59), (2.0, .44, .65), (3.2, .9, .25), (5.5, .66, .52))]; [disc(m, x, .14 + h * f, z + sr * (1.0 - .1 * i), sr * .2, 'glass', n=8) for i, f in enumerate((.5, .74))]; arch(m, x, .14, z + sr * 1.36, sr * .32, sr * .6, 'logd', e=.05)
    big_(0, -.4, 2.35, .98, 'shr', .36); big_(-1.05, -.15, 1.45, .66, 'shb', .25); big_(1.05, -.2, 1.65, .68, 'shy', .25); big_(.55, .72, .85, .44, 'shb', .17); big_(-.58, .74, .72, .42, 'shy', .17)
    for x0, y0, x1, y1, z in ((-.85, 1.2, -.3, 1.3, -.2), (.32, 1.5, .85, 1.35, -.22)):
        n = 6
        for i in range(n): f = lambda t: (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - .1 * S_(pi * t)); (a, p), (b, q) = f(i / n), f((i + 1) / n); m.quad((a, p, z - .09), (b, q, z - .09), (b, q, z + .09), (a, p, z + .09), 'crate' if i % 2 else 'log'); m.box(a - .01, a + .01, p, p + .14, z + .08, z + .1, 'logd')
    [lamp(m, x, y, z, .07) for x, y, z in ((-.6, 2.0, .3), (.6, 2.0, .3), (-1.4, 1.2, .2), (1.45, 1.4, .2), (0, 2.0, .5))]; mush(m, 1.42, .55, .4, .14, 'shr', 1); mush(m, -1.42, .55, .4, .14, 'shr', 1); cyl(m, 0, .98, .24, .14, .18, 'cas', n=11); cyl(m, 0, .98, .19, .18, .185, 'water', n=11); return m
def fairyr(): m = M(); cyl(m, 0, 0, .3, 0, .03, 'cas', n=12); cyl(m, 0, 0, .25, .03, .035, 'water', n=12); [mush(m, .4 * C(a), .4 * S_(a), .24, 0, ('shr', 'shy', 'shb')[i % 3], 1, False, False) for i, a in enumerate([j * pi / 3 + .3 for j in range(6)])]; return m

# ---------- 유령 마을 ----------
def deadt(m=None, x=0, z=0, s=1.0, y=0):
    m = m or M(); q = lambda a, b, c: (x + a * s, y + b * s, z + c * s); tube(m, [q(0, 0, 0), q(.06, .35, 0), q(-.03, .7, 0), q(.05, 1.05, 0), q(.0, 1.25, 0)], [.12 * s, .08 * s, .06 * s, .035 * s, .01 * s], 'dead', 7); [tube(m, [q(0, b, 0), q(a * .6, b + .12, t), q(a, b + .1 + h, t * 1.4), q(a * 1.3, b + .12 + h, t)], [.045 * s, .035 * s, .022 * s, .008 * s], 'dead', 5) for a, b, h, t in ((.34, .45, .2, .08), (-.34, .6, .22, .05), (.24, .78, .2, -.06), (-.2, .92, .16, .06))]; return m
def pumpk(m, x, z, r, y=0, face=True):
    n = 12
    for i in range(n):
        for (a, h), (b, k) in zip(((.5, 0), (.95, .25), (1, .6), (.72, 1.05), (.15, 1.15)), ((.95, .25), (1, .6), (.72, 1.05), (.15, 1.15), (0, 1.1))): f = lambda t, q, g: (x + r * q * (1 - .08 * (t % 2)) * C(2 * pi * t / n), y + r * g * 1.1, z + r * q * (1 - .08 * (t % 2)) * S_(2 * pi * t / n)); m.quad(f(i, a, h), f(i + 1, a, h), f(i + 1, b, k), f(i, b, k), 'pump' if i % 2 else 'pumpd')
    tube(m, [(x, y + r * 1.2, z), (x + r * .1, y + r * 1.5, z)], [r * .13, r * .09], 'kelp', 5)
    if face: [m.tri((x + e * .5 * r, y + .7 * r, z + .88 * r), (x + e * .16 * r, y + .7 * r, z + 1.0 * r), (x + e * .32 * r, y + .96 * r, z + .92 * r), 'lemon') for e in (-1, 1)]; m.quad((x - .5 * r, y + .5 * r, z + .92 * r), (x + .5 * r, y + .5 * r, z + .92 * r), (x + .3 * r, y + .3 * r, z + .94 * r), (x - .3 * r, y + .3 * r, z + .94 * r), 'lemon')
def tomb(m, x, z, s=1.0, y=0): m.box(x - .11 * s, x + .11 * s, y, y + .26 * s, z - .035 * s, z + .035 * s, 'tomb'); arcq(m, x, y + .26 * s, z - .035 * s, 0, .11 * s, 0, pi, 'tomb', 6, .07 * s); m.box(x - .01 * s, x + .01 * s, y + .12 * s, y + .3 * s, z + .035 * s, z + .045 * s, 'coal'); m.box(x - .045 * s, x + .045 * s, y + .22 * s, y + .24 * s, z + .035 * s, z + .045 * s, 'coal')
def ha_h(c='witch', two=True):
    m = M(); h = .5; m.box(-.46, .38, 0, h, -.32, .32, 'gloom'); [m.box(-.47, .39, i * .125, i * .125 + .012, -.33, .33, 'gloomd') for i in range(1, 4)]; arch(m, -.04, 0, .32, .09, .22, 'blackd', e=.03); [hole(m, x, .2, .32, .07, .16, 'lemon', e=.03) for x in (-.3, .22)]; hole(m, .38, .2, 0, .08, .16, 'lemon', 'x', .03); gab(m, -.46, .38, -.32, .32, h, .5, c, 'gloom', .1)
    if two: fr(m, .02, .36, -.17, .17, .5, 1.16, 'gloom', .92); cone(m, .19, 0, .3, 1.12, 1.86, c, c + 'd', 8); hole(m, .19, .82, .16, .06, .16, 'lemon', e=.04)
    m.box(-.34, -.2, .7, 1.12, -.1, .04, 'gloomd'); return m
def ghost(m, x, y, z, s=1.0): lathe(m, x, z, [(.17, 0), (.15, .14), (.16, .28), (.12, .4), (0, .46)], 'ghost', 'ghost', 9, y, s); [ball(m, x + e * .05 * s, y + .3 * s, z + .14 * s, .024 * s, 'blackd', 1.3, 5, 4) for e in (-1, 1)]
def bat(m, x, y, z, s=1.0): ball(m, x, y, z, .05 * s, 'blackd', 1, 6, 4); [(m.tri((x, y + .02 * s, z), (x + e * .16 * s, y + .1 * s, z), (x + e * .12 * s, y - .04 * s, z), 'black'), m.tri((x + e * .12 * s, y - .04 * s, z), (x + e * .16 * s, y + .1 * s, z), (x + e * .3 * s, y + .04 * s, z), 'black')) for e in (-1, 1)]
def hw1(): m = site('gloomd', 'dead', 'pump'); tomb(m, -.16, -.05, .8, .03); pumpk(m, .16, .08, .1, .03); return m
def hw2(): m = M(); m.box(-.34, .3, 0, .4, -.26, .26, 'dead'); [m.box(-.35, .31, i * .1, i * .1 + .012, -.27, .27, 'deadd') for i in range(1, 4)]; hole(m, -.04, 0, .27, .08, .26, 'blackd'); hole(m, .3, .15, 0, .06, .13, 'lemon', 'x', .03); gab(m, -.34, .3, -.26, .26, .4, .4, 'witch', 'dead', .1); pumpk(m, .48, .28, .12); return m
def hw3():
    m = M(); pumpk(m, -.12, 0, .58); lathe(m, -.12, 0, [(.42, .66), (.1, 1.0), (.0, 1.0)], 'witch', 'witchd', 10); lathe(m, -.12, 0, [(.46, .68), (.46, .74), (.28, .78), (.16, 1.12), (0, 1.42)], 'witch', 'witchd', 12); cyl(m, -.12, 0, .285, .78, .86, 'pump', .92, 12); deadt(m, .78, -.2, .85); tomb(m, .62, .42, .9); tomb(m, .9, .34, .8); return m
def hw4():
    m = M(); plate(m, 1.42, 1.12, .06, 'gloomd', 'mossy', 14); m.box(-.78, .5, .06, .76, -.75, -.1, 'gloom'); gab(m, -.78, .5, -.75, -.1, .76, .56, 'witch', 'gloom', .08); [arch(m, x, .26, -.1, .07, .24, 'lemon', e=.04) for x in (-.58, -.24, .1)]; fr(m, .36, .84, -.66, -.18, .06, 1.35, 'gloom', .92); cone(m, .6, -.42, .4, 1.32, 2.3, 'witch', 'witchd', 8); arch(m, .6, .06, -.17, .1, .26, 'blackd', e=.03); arch(m, .6, .85, -.2, .08, .2, 'lemon', e=.03); arch(m, .82, .85, -.42, .08, .2, 'lemon', 'x', .04)
    for i in range(12): x, z = -1.2 + (i % 5) * .3, .25 + (i // 5) * .3; i < 10 and tomb(m, x, z, .85, .06)
    ghost(m, .42, .25, .5, 1.1); deadt(m, 1.05, .25, .85, .06); deadt(m, -1.12, -.45, .8, .06); pumpk(m, .85, .72, .16, .06); pumpk(m, 1.08, .66, .1, .06, False); return m
B.PAL.update({'mossy': (120, 128, 112)}); B.KEYS[:] = list(B.PAL)
def hw5():
    m = M(); plate(m, 1.45, 1.15, .08, 'gloomd', 'mossy', 14); m.box(-.85, .6, .08, .84, -.75, .12, 'gloom'); m.box(-.62, .3, .84, 1.44, -.68, .02, 'gloom')
    [m.box(-.86, .61, .08 + i * .15, .092 + i * .15, -.76, .13, 'gloomd') for i in range(1, 5)]; fr(m, -.95, .7, -.85, .22, .82, .98, 'witch', .84); fr(m, -.74, .42, -.8, .14, 1.42, 1.98, 'witch', .4, 'witchd'); [arch(m, x, .3, .12, .08, .22, 'lemon', e=.04) for x in (-.66, -.34, .36)]; [arch(m, x, 1.02, .02, .07, .2, 'lemon', e=.04) for x in (-.42, -.14, .14)]; [arch(m, .6, .3, z, .08, .22, 'lemon', 'x', .04) for z in (-.5, -.12)]; arch(m, 0, .08, .12, .12, .32, 'blackd', e=.05)
    cyl(m, .66, .05, .27, .08, 1.66, 'gloom', .95, 9); cone(m, .66, .05, .38, 1.64, 2.6, 'witch', 'witchd', 9); [arch(m, .66, y, .3, .06, .18, 'lemon', e=.03) for y in (.6, 1.2)]; cyl(m, -.82, -.55, .2, .08, 1.5, 'gloom', .95, 9); cone(m, -.82, -.55, .3, 1.48, 2.2, 'witch', 'witchd', 9); bat(m, -.3, 2.3, .1, 1.3); bat(m, .05, 2.6, 0, 1.1)
    [m.box(-1.25 + i * .15, -1.225 + i * .15, .08, .4, .92, .94, 'blackd') for i in range(17) if not 7 <= i <= 9]; [m.box(a, b, .3, .325, .92, .94, 'blackd') for a, b in ((-1.25, -.32), (.24, 1.18))]; pumpk(m, -.36, .72, .15, .08); pumpk(m, .3, .72, .15, .08); deadt(m, -1.15, .3, .9, .08); tomb(m, 1.12, .4, 1, .08); ghost(m, 1.0, .5, .65, .9); return m
def hw6():
    m = M(); plate(m, 1.8, 1.42, .16, 'gloomd', 'mossy', 15, 4, .06); g = plate(m, 1.12, .82, .55, 'gloomd', 'gloom', 12, 7, .08, .1); m.box(-.7, .7, .65, 1.7, -.7, .1, 'gloom'); cren(m, -.7, .7, -.7, .1, 1.7, 'gloom', .13, .13); fr(m, -.55, .55, -.6, 0, 1.7, 2.3, 'witch', .25)
    for x, z, r, h, hh in ((-.74, .1, .23, 2.1, 1.0), (.74, .1, .23, 1.9, .95), (-.74, -.7, .24, 2.6, 1.1), (.74, -.7, .26, 3.0, 1.2), (.0, -.6, .2, 3.1, 1.1)): cyl(m, x, z, r, .6, h, 'gloom', .92, 9); cyl(m, x, z, r * 1.15, h - .08, h + .02, 'gloomd', n=9); cone(m, x, z, r * 1.4, h, h + hh, 'witch', 'witchd', 9); [arch(m, x, h - .5 - i * .55, z + r * .9, .05, .16, 'lemon', e=.05) for i in range(2)]
    [arch(m, x, 1.05, .1, .09, .28, 'lemon', e=.04) for x in (-.36, 0, .36)]; [arch(m, .7, 1.05, z, .09, .28, 'lemon', 'x', .04) for z in (-.45, -.15)]; arch(m, 0, .65, .1, .13, .16, 'blackd', e=.05); steps(m, -.17, .17, .16, .65, 1.12, .55, 8, 'tomb'); [bat(m, x, y, z, s) for x, y, z, s in ((-1.05, 2.7, -.8, 1.3), (-.35, 3.3, 0, 1.2), (.4, 2.75, .3, 1.1), (1.25, 2.3, 0, 1.2))]
    deadt(m, -1.35, .35, .85, .16); deadt(m, 1.42, .2, .8, .16); [pumpk(m, x, z, r_, .16) for x, z, r_ in ((-.42, 1.12, .16), (.42, 1.12, .16), (1.1, .85, .24))]; [tomb(m, x, z, .8, .16) for x, z in ((-1.25, .85), (-1.0, .95), (-.78, .85), (-1.1, .62))]; ghost(m, .75, .5, 1.0, .85); return m
def pumps(): m = M(); pumpk(m, -.1, 0, .24); pumpk(m, .24, .12, .15); pumpk(m, -.02, .3, .11, 0, False); return m
def graves(): m = M(); plate(m, .44, .34, .05, 'gloomd', 'mossy', 10); tomb(m, -.2, -.02, 1.3, .05); tomb(m, .14, .06, 1.1, .05); ghost(m, .28, .25, -.16, .8); return m
def cauld(): m = M(); fire_(m, 0, 0, 0, 1.4); lathe(m, 0, 0, [(.12, .16), (.3, .26), (.34, .44), (.26, .58), (.3, .62)], 'coal', 'coald', 12); cyl(m, 0, 0, .25, .56, .59, 'slime', n=12); [ball(m, x, y, z, r, 'slime', 1, 6, 4) for x, y, z, r in ((.08, .64, .04, .06), (-.1, .62, .08, .045), (0, .78, -.05, .04))]; [tube(m, [(e * .46, 0, .05), (e * .1, .96, 0)], [.025, .02], 'dead', 5) for e in (-1, 1)]; [m.box(x - .008, x + .008, .6, .92, -.01, .01, 'coal') for x in (-.02, .02)]; return m

# ---------- 네온 ----------
def nt(m, x0, x1, z0, z1, y0, n, f=.16, w='cyb', l=('cyan', 'hot', 'glass'), seed=1, k=4):
    g = random.Random(seed); t = y0 + n * f; m.box(x0, x1, y0, t, z0, z1, w)
    for i in range(n):
        for j in range(k):
            c = l[g.randrange(len(l))] if g.random() < .62 else w + 'd'; a, b = x0 + (x1 - x0) * (j + .22) / k, x0 + (x1 - x0) * (j + .78) / k; m.box(a, b, y0 + i * f + .05, y0 + i * f + .12, z1 - .01, z1 + .012, c); c = l[g.randrange(len(l))] if g.random() < .62 else w + 'd'; a, b = z0 + (z1 - z0) * (j + .22) / k, z0 + (z1 - z0) * (j + .78) / k; m.box(x1 - .01, x1 + .012, y0 + i * f + .05, y0 + i * f + .12, a, b, c)
    m.box(x0 - .02, x1 + .02, t, t + .04, z0 - .02, z1 + .02, w + 'd'); return t + .04
def sign_(m, x, y, z, w, h, c, axis='z'):
    if axis == 'z': m.box(x - w, x + w, y, y + h, z, z + .05, 'blackd'); m.box(x - w + .025, x + w - .025, y + .025, y + h - .025, z + .05, z + .06, c); [m.box(x - w * .6, x + w * .6 - i * w * .3, y + h * (.24 + i * .24), y + h * (.32 + i * .24), z + .06, z + .068, 'frost') for i in range(3)]
    else: m.box(x, x + .05, y, y + h, z - w, z + w, 'blackd'); m.box(x + .05, x + .06, y + .025, y + h - .025, z - w + .025, z + w - .025, c); [m.box(x + .06, x + .068, y + h * (.24 + i * .24), y + h * (.32 + i * .24), z - w * .6, z + w * .6 - i * w * .3, 'frost') for i in range(3)]
def cy_h(c='hot', two=True):
    m = M(); m.box(-.5, .42, 0, .05, -.38, .38, 'blackd'); t = nt(m, -.44, .36, -.32, .32, .05, 3, .16, 'cyb', seed=3); hole(m, -.04, .05, .32, .09, .26, c, e=.03); u = t
    if two: u = nt(m, -.3, .4, -.26, .26, t, 2, .16, 'cybl', seed=5); [m.box(a, b, u, u + .02, c0, d0, c) for a, b, c0, d0 in ((-.32, .42, .25, .28), (.39, .42, -.28, .28))]
    sign_(m, -.36, .3, .33, .07, .44, c); m.box(-.1, .1, u, u + .12, -.16, .04, 'cybd'); m.box(.2, .215, u, u + .3, -.1, -.085, 'cybl'); ball(m, .207, u + .32, -.09, .03, c, 1, 6, 4); return m
B.PAL.update({'cybld': (66, 70, 108)}); B.KEYS[:] = list(B.PAL)
def cy1(): m = site('blackd', 'cybl', 'cyan'); m.c = [c for c in m.c]; m.box(-.24, .1, .03, .06, -.16, .14, 'cybd'); m.box(-.22, .08, .06, .065, -.14, .12, 'cyan'); [m.box(-.2 + i * .1, -.16 + i * .1, .065, .15 + .08 * i, -.04, .0, 'hot') for i in range(3)]; m.box(.2, .34, .03, .2, -.06, .08, 'lemon'); return m
def cy2(): m = M(); m.box(-.36, .32, 0, .44, -.24, .24, 'cyb'); hole(m, -.1, .14, .24, .18, .2, 'glass', e=.03); hole(m, .2, 0, .24, .07, .3, 'hot', e=.03); m.box(-.4, .36, .42, .47, -.28, .34, 'cybd'); m.box(-.41, .37, .43, .455, .34, .355, 'cyan'); m.box(.36, .372, .43, .455, -.28, .35, 'cyan'); sign_(m, -.02, .5, .0, .26, .2, 'hot'); hole(m, .32, .14, 0, .12, .18, 'cyan', 'x', .02); return m
def cy3():
    m = M(); m.box(-.62, .56, 0, .05, -.42, .42, 'blackd'); cs = ('cybl', 'cyb', 'teal2', 'cybl', 'plumy', 'cyb')
    for i, (x, y, z) in enumerate(((-.3, .05, 0), (.24, .05, -.02), (-.24, .39, .04), (.3, .39, -.04), (-.3, .73, -.02), (.2, .73, .05))): m.box(x - .25, x + .25, y, y + .32, z - .3, z + .3, cs[i]); disc(m, x, y + .17, z + .31, .11, 'blackd'); disc(m, x, y + .17, z + .32, .085, ('glass', 'cyan', 'hot')[i % 3]); i % 2 and hole(m, x + .25, y + .1, z, .14, .12, ('cyan', 'glass')[i // 2 % 2], 'x', .02)
    sign_(m, -.58, .3, .3, .06, .7, 'hot'); [m.box(-.02, .02, .05, 1.2, .33, .36, 'cyan')]; m.box(.1, .115, 1.05, 1.4, 0, .015, 'cybl'); holo(m, .86, .1, .8); return m
def holo(m=None, x=0, z=0, s=1.0, y=0, a='hot', b='hotd'):
    m = m or M(); cyl(m, x, z, .12 * s, y, y + .05 * s, 'cybd', n=8); m.box(x - .02 * s, x + .02 * s, y + .05 * s, y + .42 * s, z - .02 * s, z + .02 * s, 'cyan'); [lathe(m, x, z, [(r, h), (r * .55, h + .22), (0, h + .24)], a, b, 8, y, s) for r, h in ((.3, .32), (.23, .52), (.15, .72))]; return m
def neonl(): m = M(); cyl(m, 0, 0, .07, 0, .06, 'cybd', n=8); m.box(-.02, .02, 0, .85, -.02, .02, 'cybl'); arcq(m, 0, .98, -.02, .12, .17, 0, 2 * pi, 'cyan', 14, .04); m.box(-.03, .03, .9, 1.06, -.01, .01, 'hot'); return m
def cy4():
    m = M(); m.box(-1.38, 1.38, 0, .06, -1.05, 1.05, 'blackd', cap='cybd'); a = nt(m, -1.15, -.45, -.85, -.25, .06, 6, .17, 'cyb', seed=2); b = nt(m, -.35, .4, -.9, -.3, .06, 8, .17, 'cybl', seed=8); c = nt(m, .5, 1.15, -.85, -.2, .06, 5, .17, 'cyb', seed=6); sign_(m, -.8, .55, -.25, .2, .36, 'hot'); sign_(m, .1, .8, -.3, .13, .55, 'cyan'); sign_(m, 1.15, .4, -.5, .16, .4, 'acid', 'x'); sign_(m, .82, .5, -.2, .2, .26, 'violet')
    for i, (x, q) in enumerate(((-.95, 'hot'), (-.45, 'cyan'), (.05, 'acid'), (.55, 'violet'), (1.02, 'hot'))): m.box(x - .19, x + .19, .06, .32, .15, .42, 'cybl', cap='cybd'); m.quad((x - .22, .52, .12), (x + .22, .52, .12), (x + .22, .42, .52), (x - .22, .42, .52), q); lamp(m, x, .3, .5, .035)
    [m.box(-1.3 + i * .37, -1.12 + i * .37, .06, .065, .78, .81, 'cyan') for i in range(8)]; put(m, hoverc, .3, .82, .5, .1); holo(m, -1.15, .85, .5, .06); return m
def cy5():
    m = M(); m.box(-1.42, 1.42, 0, .06, -1.12, 1.12, 'blackd', cap='cybd'); t = nt(m, -.85, .85, -.75, .35, .06, 2, .2, 'cybl', ('glass', 'cyan'), 4, 8); u = nt(m, -.5, .5, -.62, .22, t, 9, .17, 'cyb', seed=11, k=5); v = nt(m, -.34, .34, -.5, .1, u, 4, .17, 'cybl', seed=13); fr(m, -.26, .26, -.42, .02, v, v + .45, 'cyb', .2); m.box(-.015, .015, v + .4, v + .95, -.215, -.185, 'hot'); [m.box(x - .015, x + .015, t, u, .22, .24, c) for x, c in ((-.5, 'hot'), (.5, 'cyan'))]; m.box(.49, .515, t, u, -.62, -.6, 'hot'); sign_(m, 0, t + .7, .22, .3, .56, 'hot'); sign_(m, .5, t + .4, -.2, .2, .8, 'cyan', 'x'); halo(m, 0, -.2, .78, .09, u + .1, .06, ('cyan', 'cyan'), 24)
    [m.box(a, b, t, t + .02, .34, .37, 'cyan') for a, b in ((-.85, .87),)]; m.box(.84, .87, t, t + .02, -.75, .37, 'cyan'); [m.box(-1.3 + i * .37, -1.12 + i * .37, .06, .065, .78, .81, 'hot') for i in range(8)]; put(m, hoverc, -.5, .75, .5, .12); put(m, hoverc, .6, .92, .5, .12, 'acid'); holo(m, -1.15, .3, .6, .06); holo(m, 1.18, .3, .6, .06, 'cyan', 'cyand'); return m
def cy6():
    m = M(); plate(m, 1.8, 1.42, .1, 'blackd', 'cybd', 18, 1, .01); c = (0, -.35); n = 9
    for i in range(n): w = 1.0 - i * .088; y = .1 + i * .3; m.prism(rect(-w, w, c[1] - w * .8, c[1] + w * .8), y, y + .27, 'cyb' if i % 2 else 'cybl', top=.95, cap='cybd'); [m.box(-w * .97, w * .97 + .015, y + .235, y + .262, c[1] + w * .8 * .93, c[1] + w * .8 * .97 + .012, ('cyan', 'hot')[i % 2])]; m.box(w * .93, w * .97 + .012, y + .235, y + .262, c[1] - w * .77, c[1] + w * .8 * .96, ('cyan', 'hot')[i % 2])
    g = random.Random(5)
    for i in range(n):
        w = 1.0 - i * .088; y = .1 + i * .3
        for j in range(max(3, 9 - i)): k = max(3, 9 - i); x = -w * .82 + 1.64 * w * j / (k - 1); g.random() < .7 and hole(m, x, y + .08, c[1] + w * .785, .035, .09, ('glass', 'cyan', 'hot')[g.randrange(3)], e=.03); z = c[1] + (-.64 + 1.28 * j / (k - 1)) * w; g.random() < .7 and hole(m, w * .985, y + .08, z, .035, .09, ('glass', 'cyan', 'hot')[g.randrange(3)], 'x', .03)
    t = .1 + n * .3; m.box(-.025, .025, t, t + 1.0, c[1] - .025, c[1] + .025, 'cyan'); ball(m, 0, t + 1.02, c[1], .07, 'hot', 1, 8, 5); halo(m, *c, .62, .1, 2.45, .07, ('hot', 'hotd'), 26); halo(m, *c, 1.02, .1, 1.55, .07, ('cyan', 'cyand'), 30)
    sign_(m, 0, .85, .42, .34, .55, 'hot'); a = nt(m, -1.55, -1.12, -.1, .35, .1, 7, .17, 'cybl', seed=21); b = nt(m, 1.12, 1.55, -.1, .35, .1, 9, .17, 'cybl', seed=22); sign_(m, 1.32, .7, .35, .1, .7, 'acid'); sign_(m, -1.33, .5, .35, .12, .5, 'violet'); [put(m, hoverc, x, z, .42, y, q) for x, y, z, q in ((-.6, .5, .95, 'hot'), (.7, .85, .9, 'acid'), (.1, .2, 1.1, 'cyan'))]; holo(m, -1.0, .85, .6, .1); holo(m, 1.05, .8, .6, .1, 'cyan', 'cyand'); holo(m, -.35, 1.12, .45, .1, 'violet', 'violetd'); return m
def hoverc(c='hot'): m = M(); m.prism([(-.5, -.18), (.3, -.18), (.5, -.1), (.5, .1), (.3, .18), (-.5, .18)], .12, .28, c); m.prism(rect(-.32, .2, -.14, .14), .28, .44, 'deep', top=.7); m.box(-.46, .4, .06, .11, -.14, .14, 'cyan'); m.box(.5, .51, .17, .22, -.09, .09, 'frost'); return m
def vend(): m = M(); [(m.box(x - .19, x + .19, 0, .84, -.17, .17, c), hole(m, x - .03, .34, .17, .12, .4, 'glass', e=.02), [m.box(x - .13 + j * .08, x - .08 + j * .08, .38 + i * .13, .46 + i * .13, .19, .2, ('hot', 'cyan', 'acid')[(i + j) % 3]) for i in range(3) for j in range(3)], hole(m, x - .03, .1, .17, .12, .12, 'blackd'), m.box(x - .2, x + .2, .82, .87, -.18, .19, 'cyan')) for x, c in ((-.22, 'hot'), (.22, 'cybl'))]; return m

# ---------- 놀이공원 ----------
def bigtop(m, x, z, r, h, y=0, a='circ', b='frost', n=16):
    lathe(m, x, z, [(r, 0), (r, h * .4)], a, b, n, y); lathe(m, x, z, [(r * 1.1, h * .36), (r * .62, h * .66), (r * .14, h * .98), (0, h * 1.02)], a, b, n, y); [ball(m, x + r * 1.1 * C(2 * pi * i / n), y + h * .35, z + r * 1.1 * S_(2 * pi * i / n), r * .05, 'sunny', 1, 5, 3) for i in range(n)]; m.box(x - .012, x + .012, y + h, y + h + r * .5, z - .012, z + .012, 'rope'); m.tri((x, y + h + r * .5, z), (x + r * .4, y + h + r * .4, z + .05), (x, y + h + r * .28, z), 'sunny'); arch(m, x, y, z + r * .97, r * .18, h * .2, 'deep', e=.04)
def fu_h(c='skyb', d='sunny'):
    m = M(); m.box(-.42, .38, 0, .06, -.36, .36, 'frost'); m.box(-.38, .34, .06, .5, -.3, .3, 'frost'); [m.box(-.38 + i * .18, -.29 + i * .18, .06, .5, .3, .31, c) for i in range(4)]; [m.box(.34, .35, .06, .5, -.3 + i * .16, -.22 + i * .16, c) for i in range(4)]; arch(m, -.02, .06, .3, .1, .22, d, e=.03); fr(m, -.48, .44, -.4, .4, .5, .74, c, .5); fr(m, -.25, .21, -.21, .21, .72, 1.1, d, 0); ball(m, -.02, 1.12, 0, .05, 'circ', 1, 6, 4); [ball(m, -.46 + i * .18, .49, .41, .035, 'sunny', 1, 5, 3) for i in range(6)]; return m
def balloons(m=None, x=0, z=0, s=1.0, y=0):
    m = m or M(); m.box(x - .05 * s, x + .05 * s, y, y + .08 * s, z - .05 * s, z + .05 * s, 'coal')
    for i, (a, b, c) in enumerate(((0, 1.0, 0), (.2, .86, .04), (-.2, .84, .05), (.1, .74, .16), (-.1, .7, .18), (.02, .88, -.16))): p = (x + a * s, y + b * s, z + c * s); ball(m, *p, .13 * s, ('circ', 'sunny', 'skyb', 'mint', 'pinkc', 'violet')[i], 1.2, 9, 6); tube(m, [(x, y + .06 * s, z), (p[0], p[1] - .14 * s, p[2])], [.007 * s] * 2, 'rope', 4)
    return m
B.PAL.update({'roped': (90, 70, 60)}); B.KEYS[:] = list(B.PAL)
def ferris(m, x, z, r, y=0, k=10):
    cy = y + r + .3; arcq(m, x, cy, z, r * .93, r, 0, 2 * pi, 'skyb', 28, .05); arcq(m, x, cy, z - .2, r * .93, r, 0, 2 * pi, 'skybd', 28, .05); arcq(m, x, cy, z, r * .5, r * .54, 0, 2 * pi, 'frost', 20, .04)
    for i in range(k):
        a = 2 * pi * i / k; c, s = C(a), S_(a); [m.quad((x - s * .014, cy + c * .014, z + e), (x + s * .014, cy - c * .014, z + e), (x + r * c + s * .014, cy + r * s - c * .014, z + e), (x + r * c - s * .014, cy + r * s + c * .014, z + e), 'frost') for e in (.03, -.18)]
        gx, gy = x + r * c, cy + r * s; g = r * .13; m.box(gx - g, gx + g, gy - g * 2.1, gy - g * .9, z - .16, z + .08, ('circ', 'sunny', 'mint', 'pinkc', 'violet')[i % 5]); m.box(gx - g * 1.1, gx + g * 1.1, gy - g * .2, gy, z - .17, z + .09, 'frost'); [m.box(gx + e * g - .008, gx + e * g + .008, gy - g, gy, z + .05, z + .07, 'frost') for e in (-1, 1)]
    disc(m, x, cy, z + .07, r * .13, 'sunny'); [tube(m, [(x + e * r * .6, y, z + w), (x, cy, z + w * .6)], [.045, .035], 'track', 6) for e in (-1, 1) for w in (.16, -.32)]
def carousel(m, x, z, s=1.0, y=0):
    cyl(m, x, z, .56 * s, y, y + .09 * s, 'circ', 1, 16, 'waf'); cyl(m, x, z, .1 * s, y, y + .72 * s, 'sunny', n=10)
    for i in range(7):
        a = 2 * pi * i / 7 + .2; px, pz = x + .43 * s * C(a), z + .43 * s * S_(a); m.box(px - .01, px + .01, y, y + .66 * s, pz - .01, pz + .01, 'gold'); h = y + (.22 + .07 * (i % 2)) * s; c = ('frost', 'pinkc', 'skyb')[i % 3]; n = M(); n.box(-.09, .09, 0, .09, -.035, .035, c); n.box(.05, .1, .06, .18, -.03, .03, c); n.box(.07, .15, .13, .18, -.028, .028, c); [n.box(e - .014, e + .014, -.09, 0, -.025, .025, c) for e in (-.06, .06)]; n.box(-.03, .04, .09, .105, -.04, .04, 'circ'); turn(n, -(a + pi / 2)); shift(m, n, px, pz, s, h)
    lathe(m, x, z, [(.6, .66), (.6, .76), (.3, .98), (.06, 1.2), (0, 1.22)], 'circ', 'frost', 16, y, s); ball(m, x, y + 1.26 * s, z, .06 * s, 'gold', 1, 7, 5)
def fu1(): m = site('waf', 'circ', 'frost'); m.box(-.26, -.02, .03, .1, -.1, .12, 'skyb'); n = balloons(None, 0, 0, .42); shift(m, n, .18, 0, 1, .03); return m
def fu2(): m = M(); m.box(-.26, .22, 0, .5, -.22, .22, 'circ'); hole(m, -.02, .22, .22, .13, .18, 'glass', e=.03); m.box(-.2, .16, .16, .2, .22, .32, 'frost'); hole(m, .22, .2, 0, .1, .18, 'glass', 'x', .03); lathe(m, -.02, 0, [(.42, .48), (.42, .54), (.16, .72), (0, .9)], 'circ', 'frost', 12); ball(m, -.02, .92, 0, .045, 'sunny', 1, 6, 4); [cyl(m, x, .46, .03, 0, .2, 'gold', n=6) for x in (-.36, 0, .36)]; m.box(-.36, .36, .15, .175, .45, .47, 'circd'); return m
def fu3(): m = M(); carousel(m, -.1, 0, 1.15); balloons(m, .82, .12, .8); return m
def fu4(): m = M(); m.box(-1.38, 1.38, 0, .05, -1.05, 1.05, 'casd', cap='waf'); bigtop(m, 0, -.28, .86, 1.75, .05); bigtop(m, -.98, .48, .32, .78, .05, 'skyb'); bigtop(m, .98, .48, .32, .78, .05, 'sunny'); balloons(m, -.42, .8, .55, .05); balloons(m, .45, .82, .55, .05); m.box(-.12, .12, .05, .06, .55, 1.05, 'circ'); return m
def fu5(): m = M(); m.box(-1.42, 1.42, 0, .06, -1.1, 1.1, 'casd', cap='waf'); ferris(m, -.05, -.35, 1.18, .06, 12); carousel(m, .85, .55, .56, .06); put(m, fu2, -.9, .55, .7, .06); balloons(m, 0, .85, .6, .06); m.box(-.5, .4, .06, .16, -.6, .05, 'frost'); return m
def coaster(m, pts, c='track', y=0):
    N = len(pts); Pn = lambda i: pts[i % N]
    for i in range(N):
        a, b = Pn(i), Pn(i + 1); d = (b[0] - a[0], b[2] - a[2]); p = Pn(i - 1); q = Pn(i + 2); n0 = (a[2] - b[2] + p[2] - a[2], b[0] - a[0] + a[0] - p[0]); n1 = (b[2] - q[2] + a[2] - b[2], q[0] - b[0] + b[0] - a[0]); u = lambda v: (v[0] / (math.hypot(*v) or 1), v[1] / (math.hypot(*v) or 1)); n0, n1 = u(n0), u(n1)
        for e in (-.07, .07): m.quad((a[0] + n0[0] * (e - .02), a[1], a[2] + n0[1] * (e - .02)), (a[0] + n0[0] * (e + .02), a[1], a[2] + n0[1] * (e + .02)), (b[0] + n1[0] * (e + .02), b[1], b[2] + n1[1] * (e + .02)), (b[0] + n1[0] * (e - .02), b[1], b[2] + n1[1] * (e - .02)), c); m.quad((a[0] + n0[0] * e, a[1], a[2] + n0[1] * e), (b[0] + n1[0] * e, b[1], b[2] + n1[1] * e), (b[0] + n1[0] * e, b[1] - .05, b[2] + n1[1] * e), (a[0] + n0[0] * e, a[1] - .05, a[2] + n0[1] * e), c + 'd')
        m.quad((a[0] - n0[0] * .07, a[1] - .015, a[2] - n0[1] * .07), (a[0] + n0[0] * .07, a[1] - .015, a[2] + n0[1] * .07), (a[0] * .7 + b[0] * .3 + n0[0] * .07, a[1] * .7 + b[1] * .3 - .015, a[2] * .7 + b[2] * .3 + n0[1] * .07), (a[0] * .7 + b[0] * .3 - n0[0] * .07, a[1] * .7 + b[1] * .3 - .015, a[2] * .7 + b[2] * .3 - n0[1] * .07), 'frost')
        if i % 2 == 0 and a[1] - y > .12: m.box(a[0] - .022, a[0] + .022, y, a[1] - .04, a[2] - .022, a[2] + .022, 'frost')
def fu6():
    m = M(); plate(m, 1.8, 1.42, .1, 'casd', 'lawn', 18, 1, .01); cyl(m, 0, .1, .9, .1, .11, 'waf', n=16)
    m.box(-.42, .42, .1, .95, -.6, .02, 'frost'); cren(m, -.42, .42, -.6, .02, .95, 'frost', .1, .1); arch(m, 0, .1, .02, .13, .3, 'pinkcd', e=.04); [arch(m, x, .58, .02, .06, .16, 'skyb', e=.04) for x in (-.24, 0, .24)]
    for x, z, r, h, hh, c in ((-.44, .02, .16, 1.25, .7, 'skyb'), (.44, .02, .16, 1.25, .7, 'skyb'), (-.42, -.58, .17, 1.6, .8, 'violet'), (.42, -.58, .17, 1.6, .8, 'violet'), (0, -.34, .22, 2.15, 1.05, 'pinkc')): rt(m, x, z, r, .1, h, 'frost', c, c + 'd', hh, 9, 'sunny')
    N = 44; hs = lambda t: .42 + 1.05 * max(0, S_(t * 1.0 + 3.6)) ** 2 + .75 * max(0, S_(t * 2 + 1.0)) ** 2 * (.4 + .6 * max(0, -S_(t))); coaster(m, [(1.5 * C(t), .1 + hs(t), -.12 + 1.12 * S_(t)) for t in [2 * pi * i / N for i in range(N)]], y=.1)
    for i, k in enumerate((8, 9, 10)): t = 2 * pi * k / N; n = M(); n.box(-.08, .08, 0, .13, -.06, .06, ('sunny', 'skyb', 'circ')[i]); turn(n, -(t + pi / 2)); shift(m, n, 1.5 * C(t), -.12 + 1.12 * S_(t), 1.05, .13 + hs(t))
    n = M(); ferris(n, 0, 0, .46, 0, 8); shift(m, n, 1.02, .35, .95, .1); carousel(m, -.95, .4, .52, .1); bigtop(m, .1, .68, .24, .55, .1); balloons(m, -.45, .72, .45, .1); return m
def teacup(): m = M(); cyl(m, 0, 0, .46, 0, .05, 'sunny', n=16); [(lathe(m, x, z, [(.1, .05), (.19, .13), (.21, .28)], c, 'frost', 10), cyl(m, x, z, .19, .2, .21, 'deep', n=10), arcq(m, x + .23, .19, z, .04, .07, -pi / 2, pi / 2, c, 6, .03)) for x, z, c in ((-.2, -.12, 'pinkc'), (.2, -.12, 'skyb'), (0, .22, 'mint'))]; return m
def topi(): m = M(); cyl(m, 0, 0, .14, 0, .16, 'circ', 1.15, 9); m.box(-.02, .02, .14, .3, -.02, .02, 'log'); [ball(m, 0, y, 0, r, 'lawn', .95, 9, 6) for y, r in ((.4, .22), (.7, .16), (.94, .1))]; return m

TH2 = {
 'stoneage': (pa1, tipi, pa3, pa4, pa5, pa6, tipi, bonehut, one(tipi, 'nredh'), cycad, rocks, mammoth, one(stall, 'hide', 'bone', 'log', ('nred', 'nred', 'orng', 'nred'), 'log')),
 'maya': (my1, one(palapa, 'reedt'), lambda: (lambda m: (jtree(m, .95, -.05, .9), put(m, totem, .8, .52, .5), m)[2])(palapa('thatch', 2)), my4, my5, my6, palapa, one(palapa, 'reedt'), one(palapa, 'thatch', 1), jtree, agave, totem, one(stall, 'mayar', 'lemon', 'log', ('lemon', 'orng', 'jung', 'nred'), 'log')),
 'medieval': (md1, md2, md3, md4, md5, md6, md_h, one(md_h, 'royal'), one(md_h, 'shyr', False), mtree, poplar, mwell, one(stall, 'royal', 'cloth', 'log', ('nred', 'lemon', 'lawn', 'orng'), 'log')),
 'arabia': (ar1, ar2, ar3, ar4, ar5, ar6, ar_h, lambda: flip(ar_h('plumy', True)), one(ar_h, 'onion'), palm, oasis, camel_, one(stall, 'plumy', 'gold', 'log', ('orng', 'lemon', 'nred', 'plumy'), 'log')),
 'joseon': (jo1, choga, jo3, jo4, jo5, jo6, giwa, choga, giwa, ginkgo, lambda: O.solo(pine), jangdok, one(stall, 'danr', 'cloth', 'log', ('nred', 'gink', 'lawn', 'orng'), 'log')),
 'pirate': (pi1, pi2, pi3, pi4, pi5, pi6, pi_h, one(pi_h, 'drift', 'nredh'), one(pi_h, 'plank', 'teal2x'), palm, barrels, cannon, one(stall, 'black', 'sail', 'logd', ('orng', 'gold', 'lemon', 'gold'), 'log')),
 'west': (we1, we2, we3, we4, we5, we6, we_h, one(we_h, 'plank', 'turq', True), one(we_h, 'drift', 'lemon'), cactus, smallc, windp, wagon),
 'icy': (ic1, igloo, ic3, ic4, ic5, ic6, ic_h, one(ic_h, 'nred'), one(ic_h, 'plumy'), icespk, lambda: firt(.85), snowman, one(stall, 'deepice', 'snow', 'ice', ('sky', 'pearl', 'sky', 'nred'), 'ice')),
 'ocean': (oc1, one(shell, 'coralp'), oc3, oc4, oc5, oc6, shell, spiral, one(shell, 'plumy'), coral, kelp, clam, submar),
 'candy': (cd1, cd2, cd3, cd4, cd5, cd6, ca_h, one(ca_h, 'mint'), one(ca_h, 'choco', 'waf'), lolli, cottonc, lambda: (lambda m: (cupcake(m, 0, 0, .95), m)[1])(M()), one(stall, 'pinkc', 'frost', 'candyr', ('mint', 'lemon', 'candyr', 'skyb'), 'choco')),
 'mushroom': (mu1, mu2, mu3, mu4, mu5, mu6, mu_h, one(mu_h, 'shb'), one(mu_h, 'shy', 1), shrooms, tulip, fairyr, one(stall, 'shr', 'frost', 'log', ('shr', 'shy', 'shb', 'sprout'), 'log')),
 'spooky': (hw1, hw2, hw3, hw4, hw5, hw6, ha_h, one(ha_h, 'pump'), one(ha_h, 'witch', False), deadt, pumps, graves, cauld),
 'neon': (cy1, cy2, cy3, cy4, cy5, cy6, cy_h, one(cy_h, 'cyan'), one(cy_h, 'acid', False), holo, neonl, vend, hoverc),
 'funfair': (fu1, fu2, fu3, fu4, fu5, fu6, fu_h, one(fu_h, 'pinkc', 'mint'), one(fu_h, 'circ', 'skyb'), balloons, topi, teacup, one(stall, 'circ', 'frost', 'sunny', ('sunny', 'pinkc', 'sunny', 'skyb'), 'skyb'))}
B.PAL.update({'teal2x': (72, 160, 156), 'teal2xd': (54, 134, 132), 'pearldd': (200, 180, 206), 'bonedd': (200, 186, 160), 'logdd': (110, 68, 46)}); B.KEYS[:] = list(B.PAL)
B.MESH.update({f'{t}_{s}': (lambda f=f: flip(f())) for t, fs in TH2.items() for s, f in zip(SLOT, fs)})
if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    chk = 'check' in sys.argv; args = [a for a in sys.argv[1:] if a != 'check']; bad = []
    want = [n for n in (f'{t}_{s}' for t in (*TH, *TH2) for s in SLOT) if not args or any(n.startswith(a) for a in args)]
    for n in want:                                                    # 모형 오류를 먼저 모두 찾음
        try: B.MESH[n]().done()
        except Exception as e: bad.append(f'{n}: {e!r}')
    if bad: print('\n'.join(bad))
    if chk or bad: sys.exit(bool(bad))
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/assets/themes/'); path = out + 'art.json'
    art = json.load(open(path)) if os.path.exists(path) else {}
    with ProcessPoolExecutor(6) as pool:
        for n, (im, (ax, ay), _) in zip(want, pool.map(B.bake, want, chunksize=2)): im.save(f'{out}{n}.webp', quality=90, method=6); art[n] = [im.width, im.height, round(float(ax), 1), round(float(ay), 1)]
    json.dump(art, open(path, 'w'), separators=(',', ':')); print(len(want), 'baked')
