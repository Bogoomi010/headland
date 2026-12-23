# 도는 풍차: 날개를 뺀 몸체(windmill.png, 섬 그림에 놓임)와 날개만의 장들(src/assets/life/mill12|24|48.png, 한 줄로 이어 붙임)을 굽는다. 장 = 날개 네 개라 90도를 나눈 것.
# 날개의 그림자도 날개 쪽에 들어 있다. 움직임 FPS 설정에 따라 장 수를 고른다 (components/TownLife.tsx). bake.py 를 이름 없이 돌린 뒤에는 다시 돌린다.
# 사용: python -I tools/planet/mill.py <팩의 Assets/gltf 폴더>
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake as B
import numpy as np
from PIL import Image
N = 48; src = sys.argv[1]; out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets'); path = os.path.join(src, B.ART['windmill'] + '.gltf')
load, real = B.load, json.load(open(path, encoding='utf-8'))
def model(a):
    """날개가 a 도 돈 모델 (None = 날개 없음)"""
    g = json.loads(json.dumps(real)); f = g['nodes'][0]; tmp = path.replace('.gltf', '_tmp.gltf')
    if a is None: f['scale'] = [0, 0, 0]
    else: f['rotation'] = [0, 0, math.sin(math.radians(a) / 2), math.cos(math.radians(a) / 2)]
    try: json.dump(g, open(tmp, 'w', encoding='utf-8')); return load(tmp)
    finally: os.remove(tmp)
angles = [None, *(90 / N * i for i in range(N))]; models = [model(a) for a in angles]
p = np.concatenate([m[0].reshape(-1, 3) for m in models]); lo, hi = p.min(0), p.max(0)
corner = np.array([[[x, y, z]] * 3 for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])     # 넓이 없는 삼각형: 날개 각도와 상관없이 그림 범위와 비율이 같게
ims = []
for t, uv, tex in models:
    B.load = lambda _: (np.concatenate([t, corner]), np.concatenate([uv, np.zeros((8, 3, 2))]), tex)
    im, (x, y), _ = B.bake('windmill', src); c = Image.new('RGBA', (260, 220)); c.paste(im, (round(90 - x), round(150 - y))); ims.append(c)
body, a0 = ims[0], np.asarray(ims[0]).astype(float); frames = []
for im in ims[1:]:                                                 # 몸체 위에 얹으면 그 각도의 그림이 되는 덧그림
    f = np.asarray(im).astype(float); diff = np.abs(f - a0).max(-1) > 10; o = f.copy(); thin = (f[..., 3] < 250) & (a0[..., 3] > 0)
    o[..., 3] = np.where(thin, np.clip((f[..., 3] - a0[..., 3]) / np.maximum(255 - a0[..., 3], 1) * 255, 0, 255), f[..., 3]); o[~diff] = 0; frames.append(Image.fromarray(o.round().astype(np.uint8), 'RGBA'))
err = max(np.abs(np.asarray(Image.alpha_composite(body, f)).astype(int) - np.asarray(im)).max(-1)[np.asarray(im)[..., 3] > 200].mean() for f, im in zip(frames, ims[1:]))
# 좌우 2px 는 비워 둠: 줄여 그릴 때 옆 장이 비치지 않게
u = np.max([np.asarray(f)[..., 3] for f in frames], 0); ys, xs = np.where(u > 0); x0, x1, y0, y1 = xs.min() - 2, xs.max() + 3, ys.min(), ys.max() + 1; w, h = int(x1 - x0), int(y1 - y0)
for n in (12, 24, 48):
    s = Image.new('RGBA', (w * n, h))
    for j in range(n): s.paste(frames[j * N // n].crop((x0, y0, x1, y1)), (w * j, 0))
    s.quantize(256, method=Image.Quantize.FASTOCTREE).save(os.path.join(out, 'life', f'mill{n}.png'), optimize=True)
box = body.getbbox(); body.crop(box).save(os.path.join(out, 'planet', 'windmill.png'), optimize=True)
q = os.path.join(out, 'planet', 'art.json'); m = json.load(open(q)); m['art']['windmill'] = [box[2] - box[0], box[3] - box[1], 90 - box[0], 150 - box[1]]; m['mill'] = [w, h, int(90 - x0), int(150 - y0)]
json.dump(m, open(q, 'w'), separators=(',', ':')); print('날개', m['mill'], '몸체', m['art']['windmill'], '얹은 그림의 평균 오차', round(float(err), 2))
sheet = Image.new('RGBA', (260 * 4, 220 * 2), (151, 220, 131, 255))
for i, k in enumerate((0, 11, 23, 35)): sheet.alpha_composite(ims[k + 1], (260 * i, 0)); sheet.alpha_composite(body, (260 * i, 220)); sheet.alpha_composite(frames[k], (260 * i, 220))
if len(sys.argv) > 2: sheet.save(sys.argv[2])
