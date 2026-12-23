# worktree 대륙의 테마 모형 (앞의 여섯: 이집트, 그리스 로마, 바이킹, 증기, 현대, 우주)과 두 파일이 함께 쓰는 도구. 굽기는 themes2.py
import math, random
import town as T
GAB = T.gable
import own as O, bake as B
B.PAL.update({
 'sand': (232, 200, 142), 'sandd': (208, 170, 112), 'sandl': (248, 226, 178), 'mud': (204, 156, 108), 'lapis': (44, 100, 178), 'turq': (60, 176, 166), 'nred': (206, 90, 62), 'palm': (92, 164, 78), 'palmd': (66, 134, 68), 'reed': (134, 176, 84),
 'marble': (248, 244, 236), 'marbled': (218, 212, 204), 'terra': (222, 116, 74), 'terrad': (192, 92, 58), 'aegean': (56, 124, 192), 'olive': (150, 172, 108), 'olived': (120, 146, 88), 'cyp': (58, 122, 82), 'cypd': (44, 98, 70), 'cliff': (190, 172, 150), 'cliffd': (164, 146, 128),
 'log': (164, 108, 68), 'logd': (134, 84, 54), 'tar': (92, 62, 52), 'tard': (72, 48, 44), 'turf': (126, 170, 92), 'turfd': (100, 144, 78), 'snow': (244, 250, 255), 'snowd': (212, 226, 240), 'fir': (48, 112, 94), 'fird': (36, 92, 80), 'birch': (232, 228, 220), 'thatch': (214, 176, 98), 'thatchd': (186, 146, 76),
 'bri': (188, 88, 68), 'brid': (160, 72, 58), 'copper': (206, 122, 72), 'copperd': (172, 96, 58), 'brass': (232, 182, 84), 'patina': (92, 172, 150), 'patinad': (70, 144, 128), 'coal': (62, 66, 80), 'coald': (48, 52, 66), 'smoke': (236, 234, 236), 'aut': (232, 146, 60), 'autd': (204, 114, 48),
 'conc': (216, 220, 228), 'concd': (184, 190, 202), 'pane': (112, 182, 222), 'paned': (78, 142, 196), 'panen': (62, 98, 158), 'panend': (48, 78, 132), 'asph': (92, 98, 112), 'coral2': (255, 122, 100), 'teal2': (62, 186, 176), 'lemon': (255, 208, 82), 'lawn': (124, 200, 104), 'lawnd': (94, 170, 86), 'wht': (252, 252, 252),
 'hullc': (242, 244, 250), 'hulld': (200, 206, 224), 'neon': (84, 240, 226), 'neond': (52, 196, 200), 'violet': (178, 112, 244), 'violetd': (140, 82, 208), 'deep': (62, 64, 100), 'deepd': (48, 50, 82), 'solar': (48, 82, 176), 'solard': (36, 62, 144), 'orng': (255, 142, 66)})
B.KEYS[:] = list(B.PAL)
M, ring, at, dome, disc = B.Mesh, B.ring, T.at, T.dome, T.disc
tube, pad, stone, ball, shift, log = O.tube, O.pad, O.stone, O.ball, O.shift, O.log
pi = math.pi
def rect(x0, x1, z0, z1): return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
def fr(m, x0, x1, z0, z1, y0, y1, col, top=.9, cap=None): m.prism(rect(x0, x1, z0, z1), y0, y1, col, top=top, cap=cap)
def cyl(m, x, z, r, y0, y1, col, top=1.0, n=10, cap=None): m.prism(at(ring(r, n), x, z), y0, y1, col, top=top, cap=cap)
def turn(m, a, dx=0, dz=0):
    c, s = math.cos(a), math.sin(a); m.t = [[(x * c + z * s + dx, y, -x * s + z * c + dz) for x, y, z in t] for t in m.t]; return m
def gab(m, x0, x1, z0, z1, y, h, col, wall, o=.08): GAB(m, x0, x1, y, h, z0, z1, col, wall, o)
def gabz(m, x0, x1, z0, z1, y, h, col, wall, o=.08):
    n = M(); GAB(n, z0, z1, y, h, x0, x1, col, wall, o); m.t += [[(z, y_, x) for x, y_, z in t] for t in n.t]; m.c += n.c
def hole(m, x, y, z, w, h, col='dark', axis='z', e=.02):
    """앞면에 붙인 네모 창이나 문"""
    if axis == 'z': m.box(x - w, x + w, y, y + h, z - .01, z + e, col)
    else: m.box(x - .01, x + e, y, y + h, z - w, z + w, col)
def arch(m, x, y, z, w, h, col='dark', axis='z', e=.02):
    hole(m, x, y, z, w, h, col, axis, e)
    if axis == 'z': disc(m, x, y + h, z + e, w, col)
    else: disc(m, x + e, y + h, z, w, col, 'x')
def cone(m, x, z, r, y0, y1, a, b, n=10):
    p = at(ring(r, n), x, z)
    for i in range(n): q, w = p[i], p[(i + 1) % n]; m.tri((q[0], y0, q[1]), (w[0], y0, w[1]), (x, y1, z), b if i % 2 else a)
def site(col='earth', post='wood', line='cloth'):
    m = M(); m.box(-.44, .44, 0, .03, -.38, .38, col)
    for x in (-.44, .44):
        for z in (-.38, .38): m.box(x - .028, x + .028, 0, .26, z - .028, z + .028, post)
    for z in (-.38, .38): m.box(-.44, .44, .18, .205, z - .008, z + .008, line)
    for x in (-.44, .44): m.box(x - .008, x + .008, .18, .205, -.38, .38, line)
    return m
def stall(a, b, post, goods, back='wood'):
    m = M()
    for x in (-.52, .52):
        for z, h in ((-.28, .9), (.26, .74)): m.box(x - .03, x + .03, 0, h, z - .03, z + .03, post)
    m.box(-.5, .5, 0, .28, .12, .4, back, cap='crate')
    for i in range(6): x0, x1 = -.62 + i * 1.24 / 6, -.62 + (i + 1) * 1.24 / 6; c = a if i % 2 else b; m.quad((x0, .94, -.36), (x1, .94, -.36), (x1, .74, .36), (x0, .74, .36), c); m.quad((x0, .74, .36), (x1, .74, .36), (x1, .64, .37), (x0, .64, .37), c)
    for i, c in enumerate(goods):
        for u, v in ((-.05, 0), (.05, .03), (0, .1)): ball(m, -.34 + i * .23 + u, .32, .2 + v, .065, c, 1, 6, 4)
    return m

# ================= 고대 이집트 =================
def palm(s=1.0, seed=1, m=None, x=0, z=0, y=0):
    m = m or M(); tube(m, [(x, y, z), (x + .07 * s, y + .4 * s, z), (x + .03 * s, y + .85 * s, z), (x + .1 * s, y + 1.2 * s, z)], [.1 * s, .07 * s, .06 * s, .05 * s], 'log', 7); cx, cy = x + .1 * s, y + 1.2 * s
    for i in range(8):
        a = 2 * pi * i / 8 + seed; c, d = math.cos(a), math.sin(a); L = .58 * s; w = .11 * s; prev = None
        for t, h, k in ((0, .02, .4), (.35, .13, 1), (.7, .04, .85), (1, -.2, .05)):
            p = ((cx + c * L * t - d * w * k, cy + h * s, z + d * L * t + c * w * k), (cx + c * L * t, cy + (h + .05 * k) * s, z + d * L * t), (cx + c * L * t + d * w * k, cy + h * s, z + d * L * t - c * w * k))
            if prev: m.quad(prev[0], prev[1], p[1], p[0], 'palm'); m.quad(prev[1], prev[2], p[2], p[1], 'palmd')
            prev = p
    for i in range(3): ball(m, cx + .07 * s * math.cos(i * 2.1), cy - .05 * s, z + .07 * s * math.sin(i * 2.1), .045 * s, 'orng', 1, 6, 4)
    return m
def papyrus():
    m = M(); cyl(m, 0, 0, .42, 0, .03, 'sandl', n=12); cyl(m, 0, 0, .34, .03, .035, 'water', n=12); g = random.Random(3)
    for i in range(9): a = i * 2.4; r = .1 + .2 * g.random(); x, z = r * math.cos(a), r * math.sin(a); h = .4 + .3 * g.random(); m.box(x - .014, x + .014, 0, h, z - .014, z + .014, 'palmd'); cyl(m, x, z, .03, h, h + .15, 'reed', top=3.2, n=7)
    return m
def adobe(m, x0, x1, z0, z1, y0, y1, col='sandl', band='lapis'):
    fr(m, x0, x1, z0, z1, y0, y1, col, .92, 'sandd'); cx, cz, a, b = (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 * .94, (z1 - z0) / 2 * .94
    for s in (-1, 1): m.box(cx - a, cx + a, y1 - .07, y1 + .07, cz + s * b - .04, cz + s * b + .04, col); m.box(cx + s * a - .04, cx + s * a + .04, y1 - .07, y1 + .07, cz - b, cz + b, col)
    if band: m.box(cx - a - .045, cx + a + .045, y1 - .1, y1 - .05, cz + b, cz + b + .05, band); m.box(cx + a, cx + a + .05, y1 - .1, y1 - .05, cz - b, cz + b + .04, band)
def awn(m, x0, x1, z0, z1, y, a='nred', b='cloth', post='log'):
    for x in (x0 + .03, x1 - .03): m.box(x - .02, x + .02, 0, y, z1 - .05, z1 - .01, post)
    n = 5
    for i in range(n): u, v = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n; m.quad((u, y + .1, z0), (v, y + .1, z0), (v, y, z1), (u, y, z1), a if i % 2 == 0 else b)
def jar(m, x, z, c='terra', s=1.0, y=0): cyl(m, x, z, .05 * s, y, y + .1 * s, c, 1.7, 8); cyl(m, x, z, .085 * s, y + .1 * s, y + .2 * s, c, .5, 8); cyl(m, x, z, .055 * s, y + .2 * s, y + .23 * s, c, 1, 8)
def obel(m, x, z, h, w=.1, y=0): fr(m, x - w * 1.7, x + w * 1.7, z - w * 1.7, z + w * 1.7, y, y + .1, 'sandd', 1); fr(m, x - w, x + w, z - w, z + w, y + .1, y + h, 'sandl', .62); fr(m, x - w * .62, x + w * .62, z - w * .62, z + w * .62, y + h, y + h + w * 1.6, 'gold', 0); [hole(m, x, y + .2 + i * h * .16, z + w * (.96 - .08 * i), w * .35, h * .07, 'lapis') for i in range(4)]
def e_h(band, two=False):
    m = M(); adobe(m, -.5, .4, -.36, .34, 0, .52, 'sandl', band); hole(m, -.05, 0, .33, .08, .28); hole(m, -.32, .28, .32, .05, .1, 'dark'); hole(m, .39, .26, 0, .06, .1, 'dark', 'x')
    if two: adobe(m, -.46, .06, -.32, .16, .5, .9, 'sand', band); hole(m, -.2, .55, .155, .06, .2); awn(m, .1, .42, -.3, .28, .92, band)
    else: awn(m, .1, .5, .34, .72, .38, band); jar(m, .22, .5); jar(m, .36, .46, 'mud', .8)
    if two: jar(m, .3, .5); jar(m, .46, .42, 'mud', .85); [m.box(-.66, -.5, 0, .09 + i * .09, .3 - i * .14, .3 - i * .14 + .14, 'sandd') for i in range(5)]; m = flip(m)
    return m
def e1():
    m = site('sandd', 'log')
    for x, y, z in ((-.2, .03, -.1), (.0, .03, -.1), (-.2, .03, .06), (.0, .03, .06), (-.1, .13, -.02)): m.box(x - .09, x + .09, y, y + .1, z - .07, z + .07, 'mud')
    jar(m, .26, .12); return m
def e2():
    m = M(); fr(m, -.36, .34, -.3, .3, 0, .42, 'mud', .9, 'sandd'); hole(m, -.02, 0, .285, .08, .26); hole(m, .325, .17, 0, .05, .1, 'dark', 'x')
    for i in range(7): m.box(-.42 + i * .125, -.32 + i * .125, .42, .48, -.36, .4, 'reed' if i % 2 else 'thatch')
    jar(m, .44, .3); return m
def e3():
    m = e_h('turq', True); palm(.95, 2, m, -.86, -.1); m.box(-.74, .98, 0, .16, .72, .8, 'sandl', cap='sandd'); m.box(-.2, .1, 0, .165, .71, .81, 'sandd'); return m
def pylon(m, x0, x1, z0, z1, h, y=0):
    fr(m, x0, x1, z0, z1, y, y + h, 'sandl', .8); cx, w, cz, d = (x0 + x1) / 2, (x1 - x0) / 2 * .8, (z0 + z1) / 2, (z1 - z0) / 2 * .8; m.box(cx - w - .05, cx + w + .05, y + h, y + h + .07, cz - d - .05, cz + d + .05, 'gold'); hole(m, cx, y + h * .42, cz + d * 1.12, w * .55, h * .3, 'lapis', e=.03); hole(m, cx, y + h * .5, cz + d * 1.12, w * .2, h * .14, 'gold', e=.045)
def e4():
    m = M(); m.box(-1.36, 1.36, 0, .06, -1.05, 1.05, 'sandd', cap='sandl'); m.box(-.8, .8, .06, .74, -.95, -.05, 'sand', cap='sandl'); m.box(-.86, .86, .74, .84, -1.0, 0, 'sandl'); m.box(-.5, .5, .84, 1.06, -.9, -.2, 'sandl', cap='sandd'); hole(m, .8, .2, -.6, .1, .3, 'dark', 'x'); hole(m, .8, .2, -.25, .1, .3, 'dark', 'x')
    pylon(m, -1.2, -.18, .12, .52, 1.25, .06); pylon(m, .18, 1.2, .12, .52, 1.25, .06); m.box(-.24, .24, .06, .78, .2, .44, 'sandl'); hole(m, 0, .06, .44, .13, .5); m.box(-.3, .3, .78, .88, .16, .5, 'turq')
    for x in (-.62, .62): m.box(x - .02, x + .02, .06, 1.6, .56, .6, 'log'); m.quad((x, 1.6, .6), (x + .3, 1.55, .6), (x + .3, 1.38, .6), (x, 1.4, .6), 'nred')
    obel(m, -.36, .84, 1.0, .08, .06); obel(m, .36, .84, 1.0, .08, .06); palm(.8, 1, m, 1.16, .8); palm(.8, 3, m, -1.16, .8); return m
def colossus(m, x, z, y, s=1.0):
    q = lambda a, b, c, d, e, f, col, cap=None: m.box(x + a * s, x + b * s, y + c * s, y + d * s, z + e * s, z + f * s, col, cap)
    q(-.2, .2, 0, .42, -.2, .02, 'sandd'); q(-.18, -.04, 0, .42, 0, .26, 'sandl'); q(.04, .18, 0, .42, 0, .26, 'sandl'); q(-.2, .2, 0, .06, .2, .36, 'sandl'); q(-.17, .17, .42, .92, -.2, .06, 'sandl'); q(-.24, -.17, .5, .88, -.14, .08, 'sandl'); q(.17, .24, .5, .88, -.14, .08, 'sandl')
    q(-.2, .2, .82, 1.24, -.18, .0, 'lapis'); q(-.12, .12, .92, 1.2, -.1, .12, 'sandl'); q(-.03, .03, .84, .95, .08, .15, 'gold'); q(-.13, .13, 1.2, 1.26, -.16, .13, 'gold'); cyl(m, x, z - .02 * s, .11 * s, y + 1.26 * s, y + 1.5 * s, 'marble', .7, 9)
def e5():
    m = M(); m.box(-1.5, 1.5, 0, .06, -1.2, 1.2, 'sandd', cap='sandl'); fr(m, -1.36, 1.36, -1.1, .3, .06, 1.95, 'sand', .86, 'sandl'); fr(m, -.95, .85, -.95, -.05, 1.95, 2.3, 'sandd', .8, 'sandl'); m.box(-1.2, 1.2, 1.72, 1.86, -.2, .24, 'sandl'); m.box(-1.2, 1.2, 1.66, 1.72, -.2, .27, 'lapis')
    for x in (-.96, -.45, .45, .96): colossus(m, x, .42, .06, .98)
    m.box(-.18, .18, .06, .92, .1, .4, 'sandl'); hole(m, 0, .06, .4, .11, .66); m.box(-.22, .22, .92, 1.0, .1, .44, 'gold'); disc(m, 0, 1.24, .27, .13, 'nred'); disc(m, 0, 1.24, .275, .08, 'gold')
    m.box(-.2, .2, .06, .075, .5, 1.2, 'marble'); palm(.85, 1, m, 1.3, .98, .06); palm(.8, 4, m, -1.3, .98, .06); return m
def pyr(m, x, z, w, h, y=0, tip='gold'):
    n = 8
    for i in range(n): a, b = w * (1 - i / n), w * (1 - (i + .82) / n); m.prism(rect(x - a, x + a, z - a, z + a), y + h * i / n, y + h * (i + 1) / n, tip if i == n - 1 else 'sandl' if i % 2 else 'sand', top=0 if i == n - 1 else b / a)
def e6():
    m = M(); m.prism(rect(-1.75, 1.75, -1.35, 1.35), 0, .1, 'sandd', cap='sandl'); pyr(m, .1, -.45, 1.12, 2.35, .1); pyr(m, -1.3, .1, .42, .85, .1); pyr(m, 1.38, .2, .36, .72, .1)
    for i in range(5): m.box(-.2 + .1, .3, .1, .16 + i * .07, .95 - i * .06, 1.02 - i * .06, 'marble')
    n = M(); n.box(-.18, .18, 0, .34, -.75, .1, 'sand'); [n.box(e - .07, e + .07, 0, .13, .1, .42, 'sandl') for e in (-.13, .13)]; n.box(-.16, .16, .3, .56, -.12, .1, 'sand'); fr(n, -.28, .28, -.12, .08, .34, .86, 'lapis', .62); n.box(-.14, .14, .46, .78, .02, .15, 'sandl'); n.box(-.17, .17, .76, .82, -.08, .16, 'gold'); [n.box(e - .03, e + .03, .62, .67, .15, .165, 'coal') for e in (-.07, .07)]; n.box(-.03, .03, .34, .48, .12, .18, 'gold'); shift(m, n, -.72, .92, 1.0, .1)
    obel(m, .82, 1.0, 1.35, .11, .1); obel(m, 1.4, 1.0, 1.1, .1, .1); palm(.9, 1, m, 1.62, -.5, .1); palm(.8, 5, m, -1.6, -.75, .1); return m
def e_prop():
    m = M(); m.prism(rect(-.5, .5, -.34, .34), 0, .1, 'sandl'); m.prism(rect(-.4, .4, -.25, .25), .1, .105, 'water')
    for x, z in ((-.2, .06), (.14, -.08), (.24, .12)): cyl(m, x, z, .07, .105, .115, 'palm', n=7); cyl(m, x, z, .03, .115, .17, 'bloom', 1.6, 6)
    for x in (-.44, .44): cyl(m, x, -.28, .05, .1, .46, 'nred', n=8); cyl(m, x, -.28, .05, .46, .56, 'turq', 1.8, 8)
    return m

# ================= 그리스 로마 =================
def column(m, x, z, y0, y1, r=.055, col='marble'):
    cyl(m, x, z, r * 1.5, y0, y0 + .04, col, 1, 8); cyl(m, x, z, r, y0 + .04, y1 - .06, col, .84, 8); m.box(x - r * 1.5, x + r * 1.5, y1 - .06, y1, z - r * 1.5, z + r * 1.5, col)
def tiles(m, x0, x1, z0, z1, y, h, col='terra', wall='marble', o=.08, axis='x', rib=True):
    (gab if axis == 'x' else gabz)(m, x0, x1, z0, z1, y, h, col, wall, o)
    if not rib: return
    n = M(); a0, a1, b0, b1 = (x0, x1, z0, z1) if axis == 'x' else (z0, z1, x0, x1); c = (b0 + b1) / 2; d = o * h / ((b1 - b0) / 2); k = max(4, round((a1 - a0 + 2 * o) / .13))
    for i in range(k):
        if i % 2: continue
        u, v = a0 - o + (a1 - a0 + 2 * o) * i / k, a0 - o + (a1 - a0 + 2 * o) * (i + 1) / k
        for e in (b0 - o, b1 + o): n.quad((u, y - d + .012, e), (v, y - d + .012, e), (v, y + h + .012, c), (u, y + h + .012, c), col + 'd')
    n.box(a0 - o, a1 + o, y + h - .02, y + h + .045, c - .04, c + .04, col + 'd'); m.t += n.t if axis == 'x' else [[(z, y_, x) for x, y_, z in t] for t in n.t]; m.c += n.c
def cypress(m=None, x=0, z=0, s=1.0, y=0):
    m = m or M(); cyl(m, x, z, .05 * s, y, y + .16 * s, 'log', n=7); lev = [(.12, .1), (.3, .2), (.6, .22), (.95, .15), (1.32, 0)]; n = 9
    for (a, r), (b, q) in zip(lev, lev[1:]):
        for i in range(n):
            f = lambda k, rr, h: (x + rr * s * math.cos(2 * pi * k / n), y + h * s, z + rr * s * math.sin(2 * pi * k / n)); m.quad(f(i, r, a), f(i + 1, r, a), f(i + 1, q, b), f(i, q, b), 'cypd' if i % 2 else 'cyp')
    return m
def olivet(m=None, x=0, z=0, s=1.0, y=0):
    m = m or M(); tube(m, [(x, y, z), (x + .06 * s, y + .25 * s, z), (x - .02 * s, y + .48 * s, z)], [.1 * s, .07 * s, .06 * s], 'log', 7)
    for a, b, c, r in ((-.16, .46, .05, .24), (.18, .5, 0, .24), (0, .66, -.04, .24)): pad(m, x + a * s, y + b * s, z + c * s, r * s, .24 * s, ('olive', 'olived'), int(a * 9) + 3)
    return m
def g_h(roof='terra', two=False, tall=.5):
    m = M(); m.box(-.56, .46, 0, .06, -.4, .4, 'marbled'); m.box(-.5, .4, .06, tall, -.34, .34, 'marble'); hole(m, -.05, .06, .34, .075, .27, 'aegean'); arch(m, -.32, .24, .34, .05, .1); arch(m, .24, .24, .34, .05, .1); arch(m, .4, .22, 0, .06, .1, 'dark', 'x')
    if two: m.box(-.5, .05, tall, .86, -.34, .34, 'marble'); arch(m, -.34, .58, .34, .05, .1); arch(m, -.1, .58, .34, .05, .1); tiles(m, -.5, .05, -.34, .34, .86, .24, roof); tiles(m, .09, .4, -.34, .34, tall, .2, roof)
    else: tiles(m, -.5, .4, -.34, .34, tall, .28, roof)
    return m
def g1():
    m = site('cliff', 'log')
    for x, z in ((-.2, -.08), (.12, -.14)): cyl(m, x, z, .1, .03, .2, 'marble'); 
    cyl(m, -.2, -.08, .1, .2, .34, 'marbled'); log(m, .1, .11, .02, .3, .08); return m
def g2():
    m = M(); m.box(-.34, .32, 0, .36, -.26, .26, 'cliff'); hole(m, -.02, 0, .26, .08, .25, 'aegean'); hole(m, .32, .16, 0, .05, .1, 'dark', 'x'); tiles(m, -.34, .32, -.26, .26, .36, .24); jar(m, .46, .28); return m
def g3():
    m = g_h('terra', True); m.box(-.5, .4, .4, .46, .34, .66, 'marbled')
    for x in (-.44, -.16, .12, .36): column(m, x, .6, 0, .42, .035)
    cypress(m, .78, -.06, .85); jar(m, .6, .5); m.box(-.74, .92, 0, .14, .84, .92, 'marble', cap='marbled'); return m
def g4():
    m = M(); m.box(-1.36, 1.36, 0, .08, -1.05, 1.05, 'marbled', cap='gravel')
    m.box(-.95, .95, .08, .85, -.95, -.42, 'marble'); tiles(m, -.95, .95, -.95, -.42, .85, .28)
    for x in (-.7, -.35, 0, .35, .7): arch(m, x, .52, -.42, .055, .12)
    for s in (-1, 1): a, b = sorted((s * 1.24, s * .8)); m.box(a, b, .08, .52, -.42, .8, 'marble'); tiles(m, a, b, -.42, .8, .52, .2, axis='z'); [arch(m, b, .2, z, .06, .12, 'dark', 'x') for z in (-.1, .2, .5)]
    for i in range(5): column(m, -.62 + i * .31, -.2, .08, .5, .035)
    m.box(-.76, .76, .5, .56, -.42, -.14, 'marbled', cap='terra')
    for i in range(6): column(m, -.7 + i * .28, .82, .08, .46, .035)
    m.box(-.8, .8, .46, .53, .76, .88, 'marbled'); m.prism(rect(-.42, .42, .1, .52), .08, .14, 'marble'); m.prism(rect(-.35, .35, .15, .47), .14, .145, 'water'); cypress(m, -.6, .3, .55, .08); cypress(m, .6, .3, .55, .08); return m
def temple(w=1.1, d=.72, h=.85, y=0, nx=7, nz=4, roof='aegean'):
    m = M()
    for i in range(3): e = .24 - i * .08; m.box(-w - e, w + e, y + i * .07, y + (i + 1) * .07, -d - e, d + e, 'marbled' if i % 2 else 'marble')
    y += .21; m.box(-w + .22, w - .22, y, y + h, -d + .2, d - .2, 'cliff')
    for i in range(nx):
        for z in (-d + .05, d - .05): column(m, -w + .06 + (2 * w - .12) * i / (nx - 1), z, y, y + h, .06)
    for i in range(nz):
        for x in (-w + .06, w - .06): column(m, x, -d + .05 + (2 * d - .1) * i / (nz - 1), y, y + h, .06)
    m.box(-w - .03, w + .03, y + h, y + h + .1, -d - .03, d + .03, 'marble'); m.box(-w - .04, w + .04, y + h + .1, y + h + .16, -d - .04, d + .04, roof); tiles(m, -w, w, -d, d, y + h + .2, .4, 'terra', roof, .09)
    disc(m, w + .02, y + h + .33, 0, .11, 'gold', 'x'); return m
def g5():
    m = M(); m.box(-1.5, 1.5, 0, .06, -1.2, 1.2, 'marbled', cap='gravel'); shift(m, temple(1.08, .68, .85), 0, -.14, 1.05, .06)
    for i in range(3): m.box(-.24, .24, .06, .1 + (2 - i) * .04, .88 + i * .1, .98 + i * .1, 'marble')
    for x in (-1.25, 1.25): cypress(m, x, .92, .8, .06)
    for x in (-.55, .55): m.box(x - .09, x + .09, .06, .26, .95, 1.13, 'marble'); cyl(m, x, 1.04, .05, .26, .42, 'gold', .8, 8); ball(m, x, .47, 1.04, .05, 'gold', 1, 6, 4)
    return m
def g6():
    m = M(); g = random.Random(5); p = [(1.75 * math.cos(2 * pi * i / 15) * k, 1.4 * math.sin(2 * pi * i / 15) * k) for i in range(15) for k in [1 + g.uniform(-.07, .05)]]
    m.prism(p, 0, .5, 'cliffd', top=.9, cap='olive'); m.prism([(x * .8, z * .72 - .2) for x, z in p], .5, 1.15, 'cliff', top=.9, cap='gravel'); shift(m, temple(1.05, .62, .82), 0, -.28, .98, 1.15)
    for i in range(12): m.box(-.2, .2, .12, .2 + i * .085, 1.42 - i * .07, 1.5 - i * .07, 'marble')
    # 원형 신전과 황금 상, 수도교
    cyl(m, -1.08, .72, .36, .5, .56, 'marbled', n=12)
    for i in range(8): column(m, -1.08 + .28 * math.cos(i * pi / 4), .72 + .28 * math.sin(i * pi / 4), .56, .98, .035)
    cyl(m, -1.08, .72, .35, .98, 1.05, 'marble', n=12); cone(m, -1.08, .72, .37, 1.05, 1.32, 'terra', 'terrad', 12); ball(m, -1.08, 1.34, .72, .05, 'gold')
    m.box(.82, 1.12, .5, .76, .62, .92, 'marble'); m.prism(rect(.88, 1.06, .7, .84), .76, 1.26, 'gold', top=.7); ball(m, .97, 1.34, .77, .085, 'gold', 1); m.box(1.06, 1.1, .76, 1.62, .8, .84, 'gold'); m.box(.84, .88, .96, 1.2, .74, .9, 'gold')
    shift(m, g_h('terra'), 1.42, .36, .5, .42); cypress(m, -1.45, .1, .75, .45); cypress(m, -.62, .98, .6, .45); cypress(m, .56, .98, .6, .45); olivet(m, 1.4, .82, .5, .45); return m
def g_prop():
    m = M(); cyl(m, 0, 0, .44, 0, .08, 'marbled', n=12); cyl(m, 0, 0, .38, .08, .24, 'marble', n=12); cyl(m, 0, 0, .32, .24, .245, 'water', n=12); cyl(m, 0, 0, .07, .24, .6, 'marble', .8, 8); cyl(m, 0, 0, .1, .56, .66, 'marble', 2, 10); cyl(m, 0, 0, .18, .66, .665, 'water', n=10); ball(m, 0, .74, 0, .07, 'gold'); return m

# ================= 바이킹 =================
def firt(s=1.0, m=None, x=0, z=0, y=0):
    m = m or M(); cyl(m, x, z, .06 * s, y, y + .2 * s, 'logd', n=7)
    for i, (r, a, b) in enumerate(((.38, .14, .62), (.31, .4, .86), (.23, .66, 1.12), (.14, .92, 1.34))): cone(m, x, z, r * s, y + a * s, y + b * s, 'fir', 'fird', 9); cone(m, x, z, r * .56 * s, y + (a + (b - a) * .46) * s, y + (b + .03) * s, 'snow', 'snowd', 9)
    return m
def birch():
    m = M(); tube(m, [(0, 0, 0), (.05, .4, 0), (0, .85, 0), (.05, 1.15, 0)], [.07, .055, .04, .02], 'birch', 7); m.c = [B.KEYS.index('birch') if B.KEYS[c] == 'birchd' else c for c in m.c]
    for y, a, l in ((.45, .3, .3), (.6, 2.6, .32), (.75, 1.2, .28), (.88, 4.4, .24)): tube(m, [(.02, y, 0), (.02 + l * math.cos(a), y + .22, l * math.sin(a))], [.03, .012], 'birch', 5); pad(m, .02 + l * math.cos(a), y + .2, l * math.sin(a), .16, .12, ('snow', 'thatch'), int(y * 10))
    pad(m, .05, 1.08, 0, .16, .14, ('snow', 'thatch'), 2); return m
B.PAL['birchd'] = (206, 200, 194); B.KEYS[:] = list(B.PAL)
def aframe(m, x0, x1, z0, z1, y, h, col, wall='log', o=.12, snow=True, horn=True, ny=.08):
    """용마루 양끝이 솟은 가파른 지붕"""
    cz = (z0 + z1) / 2; n = 6; a, b = x0 - o, x1 + o; f = lambda i: a + (b - a) * i / n; r = lambda i: y + h + ny * abs(2 * i / n - 1) ** 2 * 2; d = o * h / ((z1 - z0) / 2)
    for i in range(n):
        for z in (z0 - o, z1 + o):
            q = lambda i, t: (f(i), (y - d) * (1 - t) + r(i) * t, z * (1 - t) + cz * t); m.quad(q(i, 0), q(i + 1, 0), q(i + 1, 1), q(i, 1), col if i % 2 else col + 'd')
            if snow: e = lambda i, t: (q(i, t)[0], q(i, t)[1] + .025, q(i, t)[2] + (.015 if z > cz else -.015)); k0, k1 = .55 + .1 * (i % 2), .55 + .1 * ((i + 1) % 2); m.quad(e(i, k0), e(i + 1, k1), e(i + 1, 1), e(i, 1), 'snow')
    for x in (x0, x1): m.tri((x, y, z0), (x, y, z1), (x, y + h, cz), wall)
    for i, x in ((0, a), (n, b)):
        for z in (z0 - o, z1 + o): m.quad((x, y - d, z), (x, r(i), cz), (x, r(i) - .1, cz), (x, y - d - .1, z), 'tar')
        if horn: s = 1 if i else -1; tube(m, [(x, r(i) - .04, cz), (x + s * .1, r(i) + .12, cz), (x + s * .04, r(i) + .24, cz), (x + s * .14, r(i) + .28, cz)], [.04, .035, .03, .012], 'log', 6)
def shield(m, x, y, z, c, r=.085, axis='z'): disc(m, x, y, z, r, c, axis); (disc(m, x, y, z + .008, r * .55, 'cloth') if axis == 'z' else disc(m, x + .008, y, z, r * .55, 'cloth', 'x')); (disc(m, x, y, z + .016, r * .28, 'iron') if axis == 'z' else disc(m, x + .016, y, z, r * .28, 'iron', 'x'))
def logwall(m, x0, x1, z0, z1, y0, y1, k=4):
    for i in range(k): a, b = y0 + (y1 - y0) * i / k, y0 + (y1 - y0) * (i + 1) / k; e = .015 * (i % 2); m.box(x0 - e, x1 + e, a, b, z0 - e, z1 + e, 'log' if i % 2 else 'logd')
def v_h(roof='turf', sh='lapis', long=0):
    m = M(); w = .46 + long; m.box(-w - .06, w + .06, 0, .07, -.36, .36, 'rock'); logwall(m, -w, w, -.3, .3, .07, .4); hole(m, 0, .07, .32, .08, .25, 'tard'); aframe(m, -w, w, -.3, .3, .4, .52, roof)
    for x in ([-.28, .28] if not long else [-.66, -.4, .4, .66]): shield(m, x, .24, .335, sh)
    hole(m, w + .015, .07, 0, .1, .3, 'tard', 'x', .03); disc(m, w + .02, .62, 0, .07, 'glass', 'x'); return m
def v1():
    m = site('earth', 'log', 'rope')
    for x, y in ((-.22, .1), (-.06, .1), (-.14, .24)): log(m, x, y, -.24, .24, .075)
    for i in range(6): stone(m, .24 + .1 * math.cos(i * 1.05), .06 + .1 * math.sin(i * 1.05), .04, .05, i, y=.03)
    cone(m, .24, .06, .06, .03, .24, 'ember', 'lemon', 6); return m
def v2():
    m = M(); aframe(m, -.36, .34, -.32, .32, .04, .66, 'turf', 'log', .06, horn=False, ny=.03); hole(m, .35, .02, 0, .08, .28, 'tard', 'x'); log(m, .5, .06, .2, .5, .06); log(m, .62, .06, .2, .5, .06); return m
def v3():
    m = v_h('thatch', 'nred', .32); cyl(m, .2, 0, .07, .86, 1.02, 'rock', n=8); firt(.8, m, 1.1, -.3); m.box(-.95, -.89, 0, .5, .5, .54, 'log'); m.box(-.5, -.44, 0, .5, .5, .54, 'log'); m.box(-.95, -.44, .46, .5, .5, .54, 'logd')
    for i in range(4): m.box(-.88 + i * .11, -.82 + i * .11, .28, .46, .51, .53, 'orng')
    return m
def palis(m, pts, h=.42):
    for i, (x, z) in enumerate(pts): cyl(m, x, z, .055, 0, h + .04 * (i % 2), 'log' if i % 2 else 'logd', n=6); cyl(m, x, z, .055, h + .04 * (i % 2), h + .13 + .04 * (i % 2), 'crate', 0.01, 6)
def drakkar(m, x, z, s=1.0, y=0, a=0, sail='nred'):
    n = M(); st = []
    for i in range(9): t = -1 + i / 4; w = .24 * (1 - abs(t) ** 2.4); st.append((t * .95, w, .02 + .34 * abs(t) ** 3, .2 + .4 * abs(t) ** 3))
    for p, q in zip(st, st[1:]):
        for e in (-1, 1): n.quad((p[0], p[2], 0), (q[0], q[2], 0), (q[0], q[3], e * q[1]), (p[0], p[3], e * p[1]), 'log')
        n.quad((p[0], p[3] - .06, -p[1]), (q[0], q[3] - .06, -q[1]), (q[0], q[3] - .06, q[1]), (p[0], p[3] - .06, p[1]), 'logd')
    for e in (-1, 1): tube(n, [(e * .92, .5, 0), (e * 1.06, .72, 0), (e * 1.0, .9, 0), (e * 1.14, .94, 0)], [.05, .045, .04, .02], 'tar', 6)
    n.box(-.025, .025, .1, 1.3, -.025, .025, 'logd')
    for i in range(6): u, v = -.48 + i * .16, -.32 + i * .16; n.quad((u, 1.22, .03), (v, 1.22, .03), (v, .82, .16), (u, .82, .16), sail if i % 2 else 'cloth'); n.quad((u, .82, .16), (v, .82, .16), (v, .5, .06), (u, .5, .06), sail if i % 2 else 'cloth')
    for i in range(5): t = -.5 + i * .25; shield(n, t, .24 + .3 * abs(t) ** 3, .25 * (1 - abs(t) ** 2.4) + .015, ('lapis', 'lemon', 'nred')[i % 3], .08)
    turn(n, a); shift(m, n, x, z, s, y)
def v4():
    m = M(); m.prism([(1.42 * math.cos(2 * pi * i / 14), 1.12 * math.sin(2 * pi * i / 14)) for i in range(14)], 0, .05, 'earth', cap='gravel'); h = v_h('thatch', 'lapis', .42); shift(m, h, 0, -.42, 1.25, .05)
    shift(m, v_h('turf', 'nred'), -.86, .42, .68, .05); shift(m, v_h('turf', 'lemon'), .88, .42, .68, .05)
    palis(m, [(1.42 * math.cos(2 * pi * i / 44), 1.12 * math.sin(2 * pi * i / 44)) for i in range(44) if not 9 <= i <= 13], .3)
    for x in (-.3, .3): cyl(m, x, 1.08, .06, 0, .86, 'tar', n=7); shield(m, x, .55, 1.16, 'nred', .1)
    m.box(-.42, .42, .78, .88, 1.04, 1.12, 'log'); cone(m, 0, .5, .1, .05, .34, 'ember', 'lemon', 7); return m
def stave(m, x, z, s=1.0, y=0, roof='tar'):
    n = M(); n.box(-.98, .98, 0, .1, -.7, .7, 'rock'); logwall(n, -.86, .86, -.56, .56, .1, .42, 3); aframe(n, -.86, .86, -.56, .56, .44, .34, roof, 'log', .14, True, False, .02); logwall(n, -.66, .66, -.36, .36, .66, .98, 3); aframe(n, -.66, .66, -.36, .36, .98, .62, roof, 'log', .14, True, True, .05)
    for i in range(5): hole(n, -.5 + i * .25, .78, .37, .045, .12, 'glass')
    logwall(n, -.28, .28, -.22, .22, 1.4, 1.74, 3); aframe(n, -.28, .28, -.22, .22, 1.74, .42, roof, 'log', .12, True, True, .06); logwall(n, -.13, .13, -.11, .11, 2.0, 2.3, 2); cone(n, 0, 0, .27, 2.28, 3.0, 'tar', 'tard', 8); cone(n, 0, 0, .12, 2.7, 3.02, 'snow', 'snowd', 8); cyl(n, 0, 0, .02, 2.95, 3.2, 'gold', n=6)
    hole(n, 0, .1, .57, .13, .3, 'tard'); q = M(); gabz(q, -.2, .2, .4, .82, .44, .28, roof, 'log', .06); n.t += q.t; n.c += q.c
    for e in (-.2, .2): n.box(e - .03, e + .03, .1, .44, .76, .82, 'log')
    shift(m, n, x, z, s, y)
def v5():
    m = M(); m.prism([(1.42 * math.cos(2 * pi * i / 13), 1.15 * math.sin(2 * pi * i / 13)) for i in range(13)], 0, .06, 'rock', cap='snow'); stave(m, 0, -.16, .98, .06); firt(.75, m, 1.25, -.35, .06); firt(.75, m, -1.25, -.3, .06)
    for x in (-.72, .72): stone(m, x, .92, .13, .5, 3 + int(x * 3), 'rock'); hole(m, x, .16, 1.02, .02, .22, 'neond')
    return m
def v6():
    m = M(); g = random.Random(8); p = [(1.78 * math.cos(2 * pi * i / 15) * k, 1.4 * math.sin(2 * pi * i / 15) * k) for i in range(15) for k in [1 + g.uniform(-.06, .05)]]; m.prism(p, 0, .3, 'rockd', top=.95, cap='snow'); m.prism([(x * .72, z * .66 - .3) for x, z in p], .3, .85, 'rock', top=.92, cap='snow')
    stave(m, 0, -.35, 1.05, .85, 'tar')
    for x, z, c in ((-1.35, .02, 'nred'), (1.35, .02, 'lapis')):
        fr(m, x - .22, x + .22, z - .22, z + .22, .3, 1.35, 'logd', .85); m.box(x - .28, x + .28, 1.35, 1.44, z - .28, z + .28, 'log'); cone(m, x, z, .34, 1.62, 2.2, 'tar', 'tard', 8); cone(m, x, z, .17, 1.94, 2.23, 'snow', 'snowd', 8); [m.box(x + a - .02, x + a + .02, 1.44, 1.66, z + b - .02, z + b + .02, 'log') for a in (-.22, .22) for b in (-.22, .22)]; shield(m, x, .95, z + .21, c, .12)
    for i in range(8): m.box(-.2, .2, .3, .36 + i * .07, 1.12 - i * .07, 1.19 - i * .07, 'stone')
    shift(m, v_h('turf', 'lemon'), -.98, .72, .6, .3); drakkar(m, .95, 1.02, .72, .26, .15); palis(m, [(1.66 * math.cos(2 * pi * i / 46), 1.3 * math.sin(2 * pi * i / 46)) for i in range(46) if i > 22], .55); firt(.6, m, -1.5, .55, .28); return m
def v_prop():
    m = M(); stone(m, 0, 0, .24, .85, 3, 'rock', 7); [hole(m, -.02, .16 + i * .15, .23 - i * .018, .07 - .02 * (i % 2), .035, 'neond', e=.03) for i in range(4)]; stone(m, .3, .14, .1, .12, 5); stone(m, -.28, .16, .12, .1, 6); pad(m, 0, .8, 0, .16, .08, ('snow', 'snow'), 2); return m

# ================= 증기 산업 =================
def clockf(m, x, y, z, r, axis='z'):
    a = (lambda e, rr, c: disc(m, x, y, z + e, rr, c)) if axis == 'z' else (lambda e, rr, c: disc(m, x + e, y, z, rr, c, 'x')); a(0, r, 'brass'); a(.012, r * .8, 'clock')
    if axis == 'z': m.box(x - .012, x + .012, y, y + r * .6, z + .012, z + .03, 'coal'); m.box(x, x + r * .45, y - .012, y + .012, z + .012, z + .03, 'coal')
    else: m.box(x + .012, x + .03, y, y + r * .6, z - .012, z + .012, 'coal'); m.box(x + .012, x + .03, y - .012, y + .012, z - r * .45, z, 'coal')
def gear(m, x, y, z, r, col='brass', n=10, t=.07):
    pts = []
    for i in range(n):
        for a, k in ((-.32, 1), (-.2, 1.2), (.2, 1.2), (.32, 1)): b = 2 * pi * (i + a) / n; pts.append((x + r * k * math.cos(b), y + r * k * math.sin(b)))
    N = len(pts)
    for i in range(N): (a, b), (c, d) = pts[i], pts[(i + 1) % N]; m.quad((a, b, z), (c, d, z), (c, d, z + t), (a, b, z + t), 'copperd'); m.tri((x, y, z + t), (a, b, z + t), (c, d, z + t), col)
    disc(m, x, y, z + t + .006, r * .62, 'copper'); disc(m, x, y, z + t + .012, r * .22, 'coal')
def chim(m, x, z, r, y0, y1, puff=True):
    cyl(m, x, z, r * 1.15, y0, y0 + .12, 'brid', n=9); cyl(m, x, z, r, y0 + .12, y1, 'bri', .74, 9); cyl(m, x, z, r * .92, y1 - .08, y1, 'coal', n=9); cyl(m, x, z, r * .88, (y0 + y1) / 2, (y0 + y1) / 2 + .05, 'cloth', n=9)
    if puff: [ball(m, x + a * r * 5, y1 + b * r * 5, z, c * r * 5, 'smoke', .85, 8, 5) for a, b, c in ((.08, .22, .24), (.32, .5, .31), (.68, .82, .38))]
def pipe(m, pts, r=.05, col='copper'):
    for p, q in zip(pts, pts[1:]): a, b = [min(p[i], q[i]) - r for i in range(3)], [max(p[i], q[i]) + r for i in range(3)]; m.box(a[0], b[0], a[1], b[1], a[2], b[2], col)
def s_h(roof='coal', two=True):
    m = M(); h = .84 if two else .5; m.box(-.5, .42, 0, .06, -.36, .36, 'rock'); m.box(-.46, .38, .06, h, -.32, .32, 'bri'); m.box(-.48, .4, .44, .49, -.34, .34, 'cloth'); hole(m, -.06, .06, .32, .075, .28, 'patinad')
    for x in (-.3, .22): hole(m, x, .18, .32, .07, .16, 'glass', e=.03); (hole(m, x, .56, .32, .06, .16, 'glass', e=.03) if two else None)
    if two: hole(m, -.05, .56, .32, .06, .16, 'glass', e=.03); hole(m, .38, .56, 0, .07, .16, 'glass', 'x')
    hole(m, .38, .18, 0, .07, .16, 'glass', 'x'); fr(m, -.52, .44, -.38, .38, h, h + .24, roof, .68, roof + 'd'); m.box(-.3, -.14, h + .1, h + .5, -.2, -.06, 'brid'); m.box(-.32, -.12, h + .46, h + .52, -.22, -.04, 'coal'); hole(m, .1, h + .02, .3, .08, .15, 'glass', e=.06); return m
def lampost(m, x, z, y=0, s=1.0): cyl(m, x, z, .05 * s, y, y + .06 * s, 'coal', n=7); m.box(x - .015 * s, x + .015 * s, y, y + .62 * s, z - .015 * s, z + .015 * s, 'coal'); cyl(m, x, z, .035 * s, y + .62 * s, y + .74 * s, 'glass', 1.6, 6); cyl(m, x, z, .065 * s, y + .74 * s, y + .82 * s, 'coal', 0.1, 6)
def s1():
    m = site('coald', 'coal', 'brass'); gear(m, -.14, .2, -.06, .13); log(m, .16, .1, -.2, .24, .07); m.c = [B.KEYS.index({'bark': 'copper', 'barkd': 'copperd'}.get(B.KEYS[c], B.KEYS[c])) for c in m.c]; log(m, .3, .1, -.2, .24, .07); return m
B.PAL['copperdd'] = (150, 82, 50); B.KEYS[:] = list(B.PAL)
def s2():
    m = M(); m.box(-.38, .34, 0, .42, -.28, .28, 'bri'); hole(m, -.08, 0, .28, .11, .28, 'logd'); hole(m, .34, .16, 0, .08, .14, 'glass', 'x'); gab(m, -.38, .34, -.28, .28, .42, .22, 'coal', 'bri'); chim(m, -.24, -.14, .075, .3, 1.0, False); gear(m, .2, .27, .28, .08, t=.04); cyl(m, .5, .2, .09, 0, .22, 'log', 1.05, 9, 'coal'); return m
def tower_tank(m, x, z, s=1.0, y=0):
    for a in (-.2, .2):
        for b in (-.2, .2): m.box(x + a * s - .02, x + a * s + .02, y, y + .6 * s, z + b * s - .02, z + b * s + .02, 'coal')
    cyl(m, x, z, .3 * s, y + .58 * s, y + 1.0 * s, 'copper', n=12); cyl(m, x, z, .31 * s, y + .74 * s, y + .78 * s, 'brass', n=12); cone(m, x, z, .34 * s, y + 1.0 * s, y + 1.2 * s, 'patina', 'patinad', 12)
def s3():
    m = M(); shift(m, s_h('patina'), -.42, 0); q = s_h('coal'); shift(m, q, .5, .02, .96); lampost(m, 0, .66); lampost(m, 1.0, .62); m.box(-.95, 1.05, 0, .025, .4, .8, 'gravel'); pipe(m, [(.98, .1, 0), (.98, .74, 0), (.8, .74, 0)], .035); return m
def s4():
    m = M(); m.box(-1.38, 1.38, 0, .05, -1.05, 1.05, 'asph', cap='gravel'); m.box(-1.1, .72, .05, .78, -.78, .3, 'bri'); m.box(-1.13, .75, .4, .46, -.81, .33, 'cloth')
    for i in range(4):
        a, b = -1.1 + i * .455, -1.1 + (i + 1) * .455; m.quad((a, .78, -.78), (a, .78, .3), (b, 1.12, .3), (b, 1.12, -.78), 'coal'); m.quad((b, .78, -.78), (b, .78, .3), (b, 1.12, .3), (b, 1.12, -.78), 'glass'); m.tri((a, .78, .3), (b, .78, .3), (b, 1.12, .3), 'bri')
    for i in range(4): hole(m, -.87 + i * .455, .16, .3, .1, .2, 'glass', e=.03) if i != 1 else None; hole(m, -.87 + i * .455, .54, .3, .1, .14, 'glass', e=.03)
    hole(m, -.42, .05, .3, .16, .34, 'logd', e=.03); hole(m, .72, .54, -.2, .14, .14, 'glass', 'x'); gear(m, .26, .52, .33, .2); gear(m, .52, .28, .33, .11, 'copper', 8); chim(m, -.75, -.92, .13, .05, 1.95); chim(m, -.1, -.92, .13, .05, 1.7); tower_tank(m, 1.08, -.4, .9, .05); pipe(m, [(1.08, .5, -.14), (1.08, .22, -.14), (.74, .22, -.14)], .04)
    for x, z in ((.95, .5), (1.15, .5), (1.05, .7)): cyl(m, x, z, .1, .05, .27, 'log', 1, 9, 'coal')
    m.box(-1.2, .2, .06, .075, .62, .66, 'coal'); m.box(-1.2, .2, .06, .075, .82, .86, 'coal'); m.box(-.95, -.55, .1, .3, .58, .9, 'copper', cap='coal'); m.box(-.45, -.05, .1, .3, .58, .9, 'patina', cap='brass'); lampost(m, .5, .85, .05); return m
def clocktower(m, x, z, s, y=0):
    n = M(); fr(n, -.4, .4, -.4, .4, 0, .3, 'rock', .92); n.box(-.3, .3, .3, 1.7, -.3, .3, 'bri')
    for e in (-.3, .3):
        for f in (-.3, .3): n.box(e - .045, e + .045, .3, 1.78, f - .045, f + .045, 'cloth')
    for i in range(3): hole(n, 0, .5 + i * .36, .3, .07, .2, 'glass', e=.03); hole(n, .3, .5 + i * .36, 0, .07, .2, 'glass', 'x', .03)
    n.box(-.4, .4, 1.7, 1.8, -.4, .4, 'cloth'); n.box(-.34, .34, 1.8, 2.42, -.34, .34, 'brid'); clockf(n, 0, 2.1, .345, .24); clockf(n, .345, 2.1, 0, .24, 'x'); n.box(-.42, .42, 2.42, 2.52, -.42, .42, 'brass'); fr(n, -.38, .38, -.38, .38, 2.52, 2.86, 'patina', .5); n.box(-.17, .17, 2.86, 3.04, -.17, .17, 'glass'); fr(n, -.23, .23, -.23, .23, 3.04, 3.5, 'patinad', 0); cyl(n, 0, 0, .02, 3.45, 3.72, 'brass', n=6); shift(m, n, x, z, s, y)
def s5():
    m = M(); m.box(-1.42, 1.42, 0, .06, -1.1, 1.1, 'asph', cap='gravel'); 
    for e in (-1, 1): a, b = sorted((e * 1.2, e * .3)); m.box(a, b, .06, .78, -.55, .22, 'bri'); m.box(a - .03, b + .03, .74, .8, -.58, .25, 'cloth'); fr(m, a - .04, b + .04, -.6, .27, .8, 1.08, 'patina', .7, 'patinad'); [hole(m, a + .18 + i * .27, .2, .22, .075, .36, 'glass', e=.03) for i in range(3)]
    hole(m, 1.2, .24, -.16, .12, .32, 'glass', 'x'); clocktower(m, 0, -.04, 1.0, .06); hole(m, 0, .06, .4, .13, .32, 'logd', e=.02); gear(m, -.52, 1.12, .1, .2); gear(m, -.86, 1.08, .1, .13, 'copper', 8); lampost(m, -.6, .8, .06); lampost(m, .6, .8, .06); chim(m, 1.0, -.7, .08, .06, 1.6); return m
def train(m, x, z, s=1.0, y=0):
    n = M(); n.box(-.5, .5, .08, .16, -.13, .13, 'coal'); p = [(math.cos(2 * pi * i / 9) * .12, math.sin(2 * pi * i / 9) * .12) for i in range(9)]
    for i in range(9): (a, b), (c, d) = p[i], p[(i + 1) % 9]; n.quad((-.1, .28 + a, b), (-.1, .28 + c, d), (.48, .28 + c, d), (.48, .28 + a, b), 'patina' if i % 2 else 'patinad')
    disc(n, .485, .28, 0, .12, 'brass', 'x', 9); n.box(-.46, -.1, .16, .5, -.14, .14, 'bri'); n.box(-.5, -.06, .5, .55, -.17, .17, 'coal'); hole(n, -.28, .32, .14, .08, .12, 'glass'); cyl(n, .32, 0, .04, .38, .58, 'coal', 1.4, 8); ball(n, .3, .7, 0, .1, 'smoke'); ball(n, .18, .84, 0, .13, 'smoke')
    for a in (-.32, -.02, .28): disc(n, a, .09, .145, .085, 'brass')
    for j in (1, 2): n.box(-.55 - j * .56 + .06, -.55 - (j - 1) * .56, .12, .42, -.13, .13, ('', 'copper', 'patina')[j], cap='coal'); [hole(n, -.55 - j * .56 + .16 + k * .16, .24, .13, .05, .1, 'glass') for k in range(3)]; [disc(n, -.55 - j * .56 + .16 + k * .3, .09, .14, .07, 'brass') for k in range(2)]
    shift(m, n, x, z, s, y)
def s6():
    m = M(); m.box(-1.8, 1.8, 0, .1, -1.4, 1.4, 'asph', cap='gravel'); clocktower(m, -.95, -.5, 1.0, .1)
    # 유리 돔 역사
    m.box(-.5, 1.45, .1, .95, -.95, .35, 'bri'); m.box(-.54, 1.49, .9, .98, -.99, .39, 'cloth')
    for i in range(6): arch(m, -.3 + i * .32, .25, .35, .1, .3, 'glass', e=.03)
    for z in (-.7, -.3, .1): arch(m, 1.45, .25, z, .12, .3, 'glass', 'x', .03)
    dome(m, .66, .98, .82, 'pane', 16, 'brass', .48, -.3); cyl(m, .48, -.3, .1, 1.76, 1.92, 'brass', n=9); cone(m, .48, -.3, .13, 1.92, 2.16, 'patina', 'patinad', 9)
    gear(m, 1.0, 1.2, .24, .24); gear(m, 1.32, 1.02, .24, .14, 'copper', 8); gear(m, -.24, 1.14, .24, .18, 'copper', 9)
    chim(m, 1.3, -1.15, .13, .1, 2.3); chim(m, .85, -1.2, .13, .1, 1.95); chim(m, -1.55, -1.1, .12, .1, 1.7); tower_tank(m, -1.5, .15, .75, .1)
    m.box(-1.75, 1.75, .1, .34, .72, 1.2, 'rock', cap='coald'); [arch(m, -1.5 + i * .43, .1, 1.2, .11, .08, 'coald', e=.012) for i in range(8)]; m.box(-1.75, 1.75, .34, .36, .84, .87, 'brass'); m.box(-1.75, 1.75, .34, .36, 1.05, 1.08, 'brass'); train(m, .85, .96, .95, .36); return m
def s_tree(m=None, x=0, z=0, s=1.0, y=0):
    m = m or M(); tube(m, [(x, y, z), (x, y + .3 * s, z), (x + .03 * s, y + .6 * s, z)], [.07 * s, .05 * s, .04 * s], 'log', 7); [pad(m, x + a * s, y + b * s, z + c * s, r * s, .3 * s, ('aut', 'autd'), i + 2) for i, (a, b, c, r) in enumerate(((-.12, .42, .06, .26), (.15, .5, 0, .26), (0, .7, 0, .24)))]; return m

# ================= 현대 도시 =================
def tower(m, x0, x1, z0, z1, y0, n, f=.17, a='pane', wall='wht', cols=4):
    """층마다 띠창이 있는 건물"""
    for i in range(n):
        y = y0 + i * f; m.box(x0, x1, y, y + f * .36, z0, z1, wall); m.box(x0 + .015, x1 - .015, y + f * .36, y + f, z0 + .015, z1 - .015, a)
        for k in range(cols + 1): x = x0 + (x1 - x0) * k / cols; m.box(x - .013, x + .013, y, y + f, z1 - .02, z1 + .006, wall); z = z0 + (z1 - z0) * k / cols; m.box(x1 - .02, x1 + .006, y, y + f, z - .013, z + .013, wall)
    t = y0 + n * f; m.box(x0 - .02, x1 + .02, t, t + .06, z0 - .02, z1 + .02, wall, cap='concd'); return t + .06
def mtree(m=None, x=0, z=0, s=1.0, y=0, c=('lawn', 'lawnd')):
    m = m or M(); cyl(m, x, z, .045 * s, y, y + .4 * s, 'log', n=7); ball(m, x, y + .62 * s, z, .3 * s, c[0], 1.0, 9, 6); m.c = m.c; ball(m, x + .14 * s, y + .46 * s, z + .1 * s, .17 * s, c[1], 1.0, 8, 5); return m
def m_h(c='coral2', two=True):
    m = M(); m.box(-.56, .5, 0, .04, -.42, .42, 'conc'); m.box(-.5, .42, .04, .42, -.36, .3, 'wht'); hole(m, -.28, .12, .3, .16, .2, 'pane', e=.02); hole(m, .06, .04, .3, .07, .28, c); hole(m, .42, .14, -.05, .16, .18, 'pane', 'x'); m.box(-.54, .46, .42, .47, -.4, .36, 'concd')
    if two: m.box(-.34, .56, .47, .84, -.34, .4, c); hole(m, .12, .54, .4, .34, .2, 'pane', e=.02); hole(m, .56, .54, 0, .22, .2, 'pane', 'x'); m.box(-.38, .6, .84, .9, -.38, .44, 'wht', cap='conc'); m.quad((-.2, .92, -.26), (.2, .92, -.26), (.2, .97 - .02, .06), (-.2, .95, .06), 'solar')
    else: m.box(-.4, .0, .47, .5, -.3, .1, 'lawn'); m.box(.12, .34, .47, .6, -.24, 0, 'concd')
    return m
def coney(m, x, z, y=.03): cyl(m, x, z, .055, y, y + .02, 'orng', n=6); cyl(m, x, z, .042, y + .02, y + .15, 'orng', .2, 7); cyl(m, x, z, .034, y + .07, y + .1, 'wht', .8, 7)
def m1():
    m = site('earth', 'orng', 'lemon'); m.box(-.24, .06, .07, .13, -.13, .13, 'coal'); m.box(-.24, .02, .13, .25, -.11, .11, 'lemon'); m.box(-.12, .02, .25, .38, -.1, .05, 'pane'); tube(m, [(.0, .22, .06), (.14, .42, .06), (.28, .3, .06), (.27, .14, .06)], [.03, .028, .025, .02], 'copper', 5); m.box(.22, .33, .06, .14, .0, .12, 'coal'); coney(m, -.32, .27); coney(m, .3, -.24); return m
def m2():
    m = M(); m.box(-.42, .38, 0, .4, -.22, .22, 'teal2'); [m.box(-.42 + i * .1, -.4 + i * .1, .02, .38, .22, .235, 'teal') for i in range(8)]; hole(m, -.12, .13, .22, .18, .18, 'glass', e=.03); hole(m, .22, 0, .22, .07, .3, 'wht', e=.03); hole(m, .38, .12, 0, .12, .16, 'pane', 'x'); m.box(-.44, .4, .4, .44, -.24, .24, 'wht')
    for i in range(4): u, v = -.32 + i * .1, -.22 + i * .1; m.quad((u, .37, .24), (v, .37, .24), (v, .29, .42), (u, .29, .42), 'coral2' if i % 2 else 'wht')
    m.box(-.24, .0, .44, .47, -.12, .1, 'solar'); return m
def m3():
    m = m_h('lemon'); mtree(m, .92, -.16, .85); m.box(-.74, .86, 0, .035, .42, .98, 'lawn'); m.prism(rect(.02, .7, .56, .88), .035, .05, 'wht'); m.prism(rect(.07, .65, .6, .84), .05, .055, 'water'); m.box(-.5, -.18, .035, .2, .58, .86, 'coral2'); m.box(-.42, -.26, .2, .29, .62, .82, 'pane'); return m
def m4():
    m = M(); m.box(-1.38, 1.38, 0, .05, -1.05, 1.05, 'conc', cap='lawn'); m.box(-.4, .5, .05, .055, -.2, 1.0, 'gravel'); t = tower(m, -1.1, .3, -.85, -.35, .05, 6, .17, 'pane', 'wht', 7); m.box(-1.0, -.4, t, t + .05, -.78, -.42, 'lawn'); mtree(m, -.8, -.6, .4, t + .04); mtree(m, -.55, -.62, .35, t + .04); m.box(0, .22, t, t + .16, -.75, -.5, 'concd')
    t = tower(m, .42, 1.12, -.85, .35, .05, 4, .17, 'paned', 'wht', 5); m.box(.5, 1.04, t, t + .04, -.75, .25, 'lawn'); mtree(m, .72, -.45, .4, t + .03); mtree(m, .82, .05, .35, t + .03); m.box(.2, .48, .39, .56, -.62, -.44, 'pane')
    t = tower(m, -1.15, -.55, .1, .75, .05, 2, .19, 'paned', 'coral2', 3); m.box(-1.0, -.7, t, t + .03, .22, .6, 'solar'); mtree(m, -.05, .1, .6, .05); mtree(m, .95, .75, .65, .05); m.prism(at(ring(.24, 12), .28, .62), .05, .1, 'wht'); m.prism(at(ring(.19, 12), .28, .62), .1, .105, 'water'); cyl(m, .28, .62, .025, .1, .3, 'wht', n=6); return m
def m5():
    m = M(); m.box(-1.42, 1.42, 0, .05, -1.1, 1.1, 'conc', cap='concd'); t = tower(m, -1.0, .95, -.7, .4, .05, 2, .2, 'glass', 'wht', 8); m.box(-.95, -.45, t, t + .04, -.6, .3, 'lawn'); mtree(m, -.72, 0, .45, t + .03); t = tower(m, -.38, .5, -.55, .25, t, 13, .17, 'pane', 'wht', 5); t = tower(m, -.26, .38, -.44, .14, t, 3, .17, 'paned', 'wht', 4); cyl(m, .06, -.15, .03, t, t + .55, 'conc', .4, 7); ball(m, .06, t + .56, -.15, .035, 'coral2')
    t = tower(m, .62, 1.18, -.9, -.4, .05, 7, .17, 'panen', 'conc', 3); m.box(-1.42, 1.42, .05, .055, .72, 1.02, 'asph'); [m.box(-1.2 + i * .4, -1.0 + i * .4, .055, .06, .86, .88, 'wht') for i in range(6)]
    for x, c in ((-.7, 'coral2'), (.3, 'lemon')): m.box(x - .17, x + .17, .07, .17, .78, .94, c); m.box(x - .09, x + .09, .17, .25, .8, .92, 'pane')
    mtree(m, -1.2, .52, .5, .05); mtree(m, 1.2, .5, .5, .05); mtree(m, 1.22, -.15, .45, .05); return m
def m6():
    m = M(); m.prism([(1.78 * math.cos(2 * pi * i / 20), 1.4 * math.sin(2 * pi * i / 20)) for i in range(20)], 0, .08, 'conc', cap='lawn'); m.box(-1.35, 1.35, .08, .085, .62, .98, 'gravel')
    # 비틀린 초고층
    n = 24; f = .15; c = (0, -.35)
    for i in range(n):
        w = .58 * (1 - .5 * (i / n) ** 1.3); a = i * .07; y = .08 + i * f; P = lambda w, a: [(c[0] + w * 1.12 * math.cos(a + pi / 4 + k * pi / 2), c[1] + w * 1.12 * math.sin(a + pi / 4 + k * pi / 2)) for k in range(4)]; m.prism(P(w, a), y, y + f * .34, 'wht'); m.prism(P(w * .96, a), y + f * .34, y + f, 'pane' if i % 6 else 'glass')
    t = .08 + n * f; cyl(m, *c, .2, t, t + .1, 'wht', n=10); cyl(m, *c, .04, t + .1, t + .8, 'conc', .3, 7); ball(m, c[0], t + .82, c[1], .045, 'coral2')
    a = tower(m, -1.42, -.8, -.6, 0, .08, 11, .17, 'paned', 'wht', 4); b = tower(m, .82, 1.42, -.6, 0, .08, 9, .17, 'panen', 'conc', 4); m.box(-1.36, -.86, a, a + .04, -.54, -.06, 'lawn'); mtree(m, -1.1, -.3, .45, a + .03); cyl(m, 1.12, -.3, .26, b, b + .05, 'asph', n=12); cyl(m, 1.12, -.3, .19, b + .05, b + .055, 'lemon', n=12); m.box(1.04, 1.07, b + .056, b + .06, -.4, -.2, 'asph'); m.box(1.17, 1.2, b + .056, b + .06, -.4, -.2, 'asph'); m.box(1.04, 1.2, b + .056, b + .06, -.315, -.285, 'asph')
    m.box(-.85, -.3, 1.2, 1.38, -.42, -.2, 'pane'); m.box(-.87, -.28, 1.38, 1.42, -.45, -.17, 'wht'); m.box(.3, .88, .9, 1.08, -.42, -.2, 'pane'); m.box(.28, .9, 1.08, 1.12, -.45, -.17, 'wht'); tower(m, -.62, .62, .12, .46, .08, 2, .19, 'glass', 'wht', 7)
    # 관람차
    cx, cy, cz, r = 1.12, .72, .66, .44
    for i in range(14): p, q = 2 * pi * i / 14, 2 * pi * (i + 1) / 14; [m.quad((cx + e * math.cos(p), cy + e * math.sin(p), cz), (cx + e * math.cos(q), cy + e * math.sin(q), cz), (cx + (e + .04) * math.cos(q), cy + (e + .04) * math.sin(q), cz + .02), (cx + (e + .04) * math.cos(p), cy + (e + .04) * math.sin(p), cz + .02), 'coral2') for e in (r, )]
    for i in range(7): p = 2 * pi * i / 7; u, v = math.cos(p), math.sin(p); m.quad((cx - v * .012, cy + u * .012, cz), (cx + v * .012, cy - u * .012, cz), (cx + r * u + v * .012, cy + r * v - u * .012, cz), (cx + r * u - v * .012, cy + r * v + u * .012, cz), 'wht'); m.box(cx + r * u - .05, cx + r * u + .05, cy + r * v - .1, cy + r * v, cz, cz + .09, ('lemon', 'teal2', 'wht')[i % 3])
    for e in (-.2, .2): tube(m, [(cx + e, .08, cz - .04), (cx, cy, cz - .02)], [.03, .025], 'copper', 5)
    [mtree(m, x, z, s, .08) for x, z, s in ((-1.45, .45, .55), (-1.1, .72, .6), (-.65, 1.05, .5), (.2, 1.1, .5))]; m.prism([(-.25 + x * 1.5, 0.78 + z * .6) for x, z in ring(.2, 12)], .085, .1, 'water'); return m
B.PAL['tealdd'] = (50, 150, 142)
def m_prop():
    m = M(); m.box(-.42, .42, 0, .04, -.2, .24, 'conc'); m.box(-.4, .4, .04, .62, -.2, -.17, 'pane'); [m.box(x - .02, x + .02, .04, .64, -.2, .16, 'coal') if x < 0 else m.box(x - .02, x + .02, .04, .64, -.2, -.14, 'coal') for x in (-.4, .4)]; m.box(-.46, .46, .64, .7, -.26, .26, 'coral2'); m.box(-.3, .3, .16, .2, -.14, .02, 'log'); m.box(.56, .59, 0, .8, .06, .09, 'coal'); disc(m, .575, .84, .1, .1, 'solar'); return m
def m_shop():
    m = M(); m.box(-.5, .3, .1, .68, -.24, .24, 'lemon'); m.box(.3, .58, .1, .46, -.24, .24, 'wht'); hole(m, .58, .28, 0, .18, .14, 'pane', 'x'); hole(m, .44, .28, .24, .08, .14, 'pane'); hole(m, -.12, .3, .24, .28, .22, 'coal'); [disc(m, x, .1, .25, .1, 'coal') for x in (-.32, .4)]; [disc(m, x, .1, .256, .05, 'conc') for x in (-.32, .4)]
    for i in range(6): u, v = -.44 + i * .105, -.335 + i * .105; m.quad((u, .58, .25), (v, .58, .25), (v, .5, .5), (u, .5, .5), 'coral2' if i % 2 else 'wht')
    cyl(m, -.1, 0, .05, .68, .78, 'thatch', 1.6, 8); ball(m, -.1, .85, 0, .1, 'bloom'); return m

# ================= 미래 우주 =================
def hab(m, x, z, r, y=0, a='hullc', b='hulld', light='neon', h=.8):
    cyl(m, x, z, r * 1.08, y, y + .06, 'deep', n=16); cyl(m, x, z, r, y + .06, y + .2, a, n=16); cyl(m, x, z, r * 1.015, y + .1, y + .15, light, n=16); dome(m, r, y + .2, r * h, a, 16, b, x, z); cyl(m, x, z, r * .2, y + .2 + r * h - .02, y + .24 + r * h, 'deep', n=8); cyl(m, x, z, .015, y + .2 + r * h, y + .42 + r * h, 'hulld', n=5); ball(m, x, y + .43 + r * h, z, .03, 'orng', 1, 6, 4)
def lock(m, x, z, y=0, s=1.0, axis='z'):
    if axis == 'z': m.box(x - .12 * s, x + .12 * s, y, y + .3 * s, z - .16 * s, z, 'hulld'); arch(m, x, y + .03, z, .07 * s, .14 * s, 'deep'); hole(m, x, y + .27 * s, z, .08 * s, .025, 'neon')
def panel(m, x, z, s=1.0, y=0): m.box(x - .015, x + .015, y, y + .26 * s, z - .015, z + .015, 'hulld'); [[m.quad((x + (-.3 + i * .2) * s, y + .4 * s - j * .13 * s, z + (-.16 + j * .15) * s), (x + (-.12 + i * .2) * s, y + .4 * s - j * .13 * s, z + (-.16 + j * .15) * s), (x + (-.12 + i * .2) * s, y + .29 * s - j * .13 * s, z + (-.03 + j * .15) * s), (x + (-.3 + i * .2) * s, y + .29 * s - j * .13 * s, z + (-.03 + j * .15) * s), 'solar' if (i + j) % 2 else 'solard') for i in range(3)] for j in range(2)]
def tubew(m, x0, x1, z, y=0, r=.11):
    n = 8
    for i in range(n): a, b = pi * i / n, pi * (i + 1) / n; m.quad((x0, y + .06 + r * math.sin(a), z + r * math.cos(a)), (x1, y + .06 + r * math.sin(a), z + r * math.cos(a)), (x1, y + .06 + r * math.sin(b), z + r * math.cos(b)), (x0, y + .06 + r * math.sin(b), z + r * math.cos(b)), 'hulld' if i % 2 else 'pane')
def dish(m, x, z, s=1.0, y=0):
    cyl(m, x, z, .16 * s, y, y + .08 * s, 'deep', n=9); cyl(m, x, z, .05 * s, y + .08 * s, y + .4 * s, 'hulld', n=8); o = (x + .02 * s, y + .5 * s, z); ax = (.35, .72, .6); L = math.sqrt(sum(v * v for v in ax)); ax = [v / L for v in ax]; u = (ax[2], 0, -ax[0]); q = math.hypot(*u); u = [v / q for v in u]; v = (ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]); P = lambda r, h, t: tuple(o[k] + s * (ax[k] * h + r * (u[k] * math.cos(t) + v[k] * math.sin(t))) for k in range(3))
    for i in range(12):
        a, b = 2 * pi * i / 12, 2 * pi * (i + 1) / 12; m.quad(P(.36, .14, a), P(.36, .14, b), P(.2, .03, b), P(.2, .03, a), 'hullc' if i % 2 else 'hulld'); m.tri(P(.2, .03, a), P(.2, .03, b), P(0, 0, 0), 'hulld' if i % 2 else 'hullc')
    tube(m, [P(0, 0, 0), P(0, .26, 0)], [.02 * s, .015 * s], 'deep', 5); ball(m, *P(0, .28, 0), .045 * s, 'orng', 1, 6, 4)
def f_h(light='neon', two=False):
    m = M(); hab(m, -.04, -.02, .44, 0, light=light); lock(m, -.04, .54); [disc(m, .445, .3, z, .05, 'glass', 'x') for z in (0,)]
    if two: hab(m, .48, .3, .24, 0, light=light)
    return m
def crystal(s=1.0, a='neon', b='neond'):
    m = M(); g = random.Random(4)
    for x, z, h, r, t in ((0, 0, .85, .13, .05), (.18, .06, .55, .09, .16), (-.17, .04, .6, .1, -.14), (.03, .2, .36, .08, .04), (-.1, -.15, .45, .08, -.06)):
        p = [(math.cos(2 * pi * i / 6) * r, math.sin(2 * pi * i / 6) * r) for i in range(6)]; f = lambda i, y, k: ((x + p[i % 6][0] * k + t * y) * s, y * s, (z + p[i % 6][1] * k) * s)
        for i in range(6): m.quad(f(i, 0, .8), f(i + 1, 0, .8), f(i + 1, h * .74, 1), f(i, h * .74, 1), a if i % 2 else b); m.tri(f(i, h * .74, 1), f(i + 1, h * .74, 1), ((x + t * h) * s, h * s, z * s), 'wht' if i % 2 else a)
    return m
def alien(m=None, x=0, z=0, s=1.0, y=0):
    m = m or M(); q = lambda a, b, c: (x + a * s, y + b * s, z + c * s); tube(m, [q(0, 0, 0), q(-.06, .3, 0), q(.05, .62, 0), q(0, .85, 0)], [.09 * s, .055 * s, .045 * s, .03 * s], 'deep', 7); [pad(m, *q(a, b, c), r * s, .16 * s, ('violet', 'violetd'), i) for i, (a, b, c, r) in enumerate(((.2, .48, .04, .2), (-.18, .62, .05, .21), (0, .82, 0, .28)))]; [ball(m, *q(a, b, c), .035 * s, 'neon', 1, 6, 4) for a, b, c in ((.3, .44, .12), (-.26, .58, .16), (.14, .8, .2), (-.12, .8, .22))]; return m
def f1():
    m = M(); m.prism(ring(.5, 8), 0, .04, 'deep'); m.prism(ring(.42, 8), .04, .045, 'hulld'); m.box(-.03, .03, .045, .05, -.3, .3, 'orng'); m.box(-.3, .3, .045, .05, -.03, .03, 'orng')
    for x, z in ring(.48, 4): m.box(x - .025, x + .025, 0, .26, z - .025, z + .025, 'hullc'); ball(m, x, .3, z, .05, 'neon', 1, 6, 4)
    m.box(-.09, .09, .34, .42, -.09, .09, 'hullc'); [cyl(m, a, b, .08, .42, .435, 'neond', n=8) for a in (-.14, .14) for b in (-.14, .14)]; ball(m, 0, .33, 0, .05, 'orng', 1, 6, 4); return m
def f2(): m = M(); hab(m, 0, -.04, .36); lock(m, 0, .46); return m
def f3():
    m = M(); hab(m, -.36, -.06, .44); lock(m, -.36, .52); tubew(m, .02, .45, -.1); hab(m, .66, -.1, .34, 0, 'pane', 'lawn', 'lemon'); panel(m, .3, .66, .9); panel(m, .95, .55, .9); return m
def f4():
    m = M(); m.prism([(1.42 * math.cos(2 * pi * i / 12 + .26), 1.15 * math.sin(2 * pi * i / 12 + .26)) for i in range(12)], 0, .06, 'deep', cap='hulld'); cyl(m, 0, -.2, .8, .06, .22, 'hullc', n=20); cyl(m, 0, -.2, .81, .12, .17, 'neon', n=20); dome(m, .76, .22, .86, 'pane', 18, 'hullc', 0, -.2); cyl(m, 0, -.2, .14, 1.05, 1.16, 'deep', n=9); ball(m, 0, 1.22, -.2, .08, 'orng'); cyl(m, 0, -.2, .715, .62, .67, 'hullc', n=20)
    for x, z, l in ((-1.05, .35, 'violet'), (1.05, .35, 'orng')): hab(m, x, z, .29, .06, light=l)
    tubew(m, -.85, -.5, .2, .06); tubew(m, .5, .85, .2, .06); lock(m, 0, .74, .06, 1.2); dish(m, 1.05, -.55, .85, .06); panel(m, -1.1, -.5, .9, .06); panel(m, -.5, .92, .75, .06); panel(m, .5, .92, .75, .06); return m
def rocket(m, x, z, s=1.0, y=0):
    n = M(); cyl(n, 0, 0, .2, 0, .14, 'deep', .7, 12); cyl(n, 0, 0, .27, .14, 1.5, 'hullc', 1, 14); cyl(n, 0, 0, .28, .4, .5, 'orng', n=14); cyl(n, 0, 0, .28, 1.3, 1.36, 'neond', n=14)
    for (r0, y0), (r1, y1) in (((.27, 1.5), (.25, 1.8)), ((.25, 1.8), (.17, 2.1)), ((.17, 2.1), (0, 2.42))): cyl(n, 0, 0, r0, y0, y1, 'orng' if y0 > 2 else 'hullc', r1 / r0, 14)
    disc(n, 0, 1.62, .275, .1, 'deep'); disc(n, 0, 1.62, .285, .07, 'neon'); disc(n, .275, 1.62, 0, .1, 'deep', 'x'); disc(n, .285, 1.62, 0, .07, 'neon', 'x')
    for i in range(4): a = pi / 4 + i * pi / 2; c, d = math.cos(a), math.sin(a); n.quad((c * .26, .75, d * .26), (c * .56, .3, d * .56), (c * .56, 0, d * .56), (c * .26, .15, d * .26), 'orng'); cyl(n, c * .36, d * .36, .09, .1, .8, 'hulld', n=9); cone(n, c * .36, d * .36, .09, .8, 1.0, 'orng', 'orng', 9)
    shift(m, n, x, z, s, y)
def f5():
    m = M(); m.prism([(1.42 * math.cos(2 * pi * i / 12 + .26), 1.15 * math.sin(2 * pi * i / 12 + .26)) for i in range(12)], 0, .06, 'deep', cap='hulld'); cyl(m, .1, -.1, .72, .06, .22, 'deep', .94, 16, 'hulld'); cyl(m, .1, -.1, .56, .22, .225, 'lemon', n=16); cyl(m, .1, -.1, .5, .225, .23, 'deep', n=16); rocket(m, .1, -.1, 1.1, .22)
    for x in (-.78, -.5):
        for z in (-.5, -.22): m.box(x - .025, x + .025, .06, 2.5, z - .025, z + .025, 'nred')
    for i in range(9): y = .3 + i * .26; m.box(-.8, -.48, y, y + .03, -.24, -.2, 'nred'); m.box(-.5, -.46, y, y + .03, -.52, -.2, 'nred')
    m.box(-.84, -.44, 2.5, 2.58, -.56, -.16, 'coal'); [m.box(-.5, -.14, y, y + .08, -.4, -.3, 'hulld') for y in (1.0, 1.75)]; ball(m, -.64, 2.68, -.36, .07, 'orng')
    hab(m, 1.05, .5, .3, .06, light='violet'); hab(m, -1.0, .5, .3, .06); [cyl(m, x, .92, .1, .06, .42, 'hullc', n=10) or dome(m, .1, .42, .08, 'orng', 10, None, x, .92) for x in (-.36, -.1, .16)]; dish(m, 1.12, -.55, .7, .06); return m
def halo(m, x, z, r, w, y, h, cols=('hullc', 'hulld'), n=28):
    for i in range(n):
        a, b = 2 * pi * i / n, 2 * pi * (i + 1) / n; p = lambda t, q, k: (x + q * math.cos(t), k, z + q * math.sin(t)); m.quad(p(a, r, y), p(b, r, y), p(b, r, y + h), p(a, r, y + h), 'neon' if i % 4 == 0 else cols[1]); m.quad(p(a, r, y + h), p(b, r, y + h), p(b, r - w, y + h), p(a, r - w, y + h), cols[0]); m.quad(p(a, r - w, y), p(b, r - w, y), p(b, r - w, y + h), p(a, r - w, y + h), cols[1])
def f6():
    m = M(); m.prism([(1.78 * math.cos(2 * pi * i / 16), 1.4 * math.sin(2 * pi * i / 16)) for i in range(16)], 0, .1, 'deep', cap='hulld'); c = (0, -.35)
    lev = [(.78, .1), (.5, .5), (.34, 1.1), (.27, 2.0), (.3, 2.6), (.42, 2.9), (.36, 3.1), (.16, 3.3), (.05, 3.7), (.012, 4.3)]
    for i, ((r, a), (q, b)) in enumerate(zip(lev, lev[1:])):
        n = 16
        for k in range(n):
            f = lambda t, rr, y: (c[0] + rr * math.cos(2 * pi * t / n), y, c[1] + rr * math.sin(2 * pi * t / n)); m.quad(f(k, r, a), f(k + 1, r, a), f(k + 1, q, b), f(k, q, b), ('pane' if i == 5 else 'neon' if k % 4 == 0 else 'hulld' if k % 2 else 'hullc'))
    halo(m, *c, 1.12, .2, 1.5, .1); halo(m, *c, .82, .16, 2.25, .09); [tube(m, [(c[0], 1.55, c[1]), (c[0] + 1.0 * math.cos(a), 1.55, c[1] + 1.0 * math.sin(a))], [.04, .035], 'deep', 5) for a in (.5, 2.6, 4.7)]; [tube(m, [(c[0], 2.3, c[1]), (c[0] + .74 * math.cos(a), 2.3, c[1] + .74 * math.sin(a))], [.035, .03], 'deep', 5) for a in (1.5, 3.6, 5.7)]
    for a in (.9, 2.2, 3.8, 5.6): x, z = c[0] + 1.02 * math.cos(a), c[1] + 1.02 * math.sin(a); cyl(m, x, z, .13, 1.6, 1.68, 'hullc', n=9); dome(m, .13, 1.68, .13, 'pane', 9, 'lawn', x, z)
    for x, z, r, l, p in ((-1.25, .3, .36, 'violet', 0), (1.25, .35, .34, 'orng', 1), (-.55, .85, .27, 'neon', 0)): hab(m, x, z, r, .1, *(('pane', 'lawn') if p else ('hullc', 'hulld')), l)
    rocket(m, .62, .82, .42, .1); cyl(m, .62, .82, .3, .1, .13, 'lemon', n=12); dish(m, 1.45, -.4, .75, .1); panel(m, -1.45, -.35, .9, .1); alien(m, 0, 1.18, .5, .1); alien(m, 1.15, .92, .55, .1); alien(m, -1.1, .88, .5, .1); return m
def f_shop():
    m = M(); m.box(-.42, .4, .16, .36, -.22, .22, 'hullc'); m.box(-.1, .34, .36, .6, -.18, .18, 'pane'); m.box(-.14, .36, .6, .64, -.2, .2, 'orng'); [(disc(m, x, .13, .26, .13, 'deep'), disc(m, x, .13, .268, .06, 'neon')) for x in (-.3, 0, .3)]; m.box(-.4, -.16, .36, .46, -.16, .16, 'lemon'); m.box(-.38, -.36, .36, .8, -.12, -.1, 'hulld'); ball(m, -.37, .82, -.11, .04, 'orng', 1, 6, 4); hole(m, .4, .22, 0, .14, .06, 'glass', 'x'); return m

one = lambda f, *a, **k: (lambda: f(*a, **k))
TH = {
 'egypt': (e1, e2, e3, e4, e5, e6, one(e_h, 'lapis'), one(e_h, 'nred', True), one(e_h, 'turq', True), one(palm), papyrus, e_prop, one(stall, 'lapis', 'cloth', 'log', ('orng', 'nred', 'palm', 'gold'), 'mud')),
 'greek': (g1, g2, g3, g4, g5, g6, one(g_h), one(g_h, 'terra', True), one(g_h, 'terra', False, .64), one(cypress), one(olivet), g_prop, one(stall, 'aegean', 'wht', 'marble', ('olived', 'terra', 'lemon', 'violet'), 'marble')),
 'viking': (v1, v2, v3, v4, v5, v6, one(v_h, 'turf', 'nred'), one(v_h, 'thatch', 'lapis', .14), one(v_h, 'tar', 'lemon'), one(firt), birch, v_prop, one(stall, 'nred', 'cloth', 'logd', ('sky', 'orng', 'crate', 'sky'), 'log')),
 'steam': (s1, s2, s3, s4, s5, s6, one(s_h, 'coal'), one(s_h, 'patina'), one(s_h, 'copper', False), one(s_tree), lambda: (lambda m: (lampost(m, 0, 0, 0, 1.25), m)[1])(M()), lambda: (lambda m: (tower_tank(m, 0, 0, .9), m)[1])(M()), one(stall, 'patinad', 'cloth', 'coal', ('brass', 'copper', 'nred', 'brass'), 'logd')),
 'modern': (m1, m2, m3, m4, m5, m6, one(m_h, 'coral2'), one(m_h, 'teal2'), one(m_h, 'lemon', False), one(mtree), one(mtree, None, 0, 0, .75), m_prop, m_shop),
 'space': (f1, f2, f3, f4, f5, f6, one(f_h, 'neon'), one(f_h, 'orng', True), one(f_h, 'violet'), one(alien), one(crystal), lambda: (lambda m: (dish(m, 0, 0, 1.2), m)[1])(M()), f_shop)}
SLOT = ('1', '2', '3', '4', '5', '6', 'ha', 'hb', 'hc', 'ta', 'tb', 'prop', 'shop')
def flip(m): m.t = [[(-x, y, z) for x, y, z in t] for t in m.t]; return m
B.MESH.update({f'{t}_{s}': (lambda f=f: flip(f())) for t, fs in TH.items() for s, f in zip(SLOT, fs)})
