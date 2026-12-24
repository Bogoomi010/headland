# icon.py 가 그린 두 그림의 바깥을 둥근 네모로 오리고, 32px 까지는 작은 크기용 그림으로 바꿔 넣음.
# 1. uv run --no-project --with pillow python tools/icon/pack.py cut
# 2. yarn tauri icon src-tauri/icons/source/headland.png   (모바일용 android, ios 폴더는 지움)
# 3. uv run --no-project --with pillow python tools/icon/pack.py small
import sys
from pathlib import Path
from PIL import Image, ImageDraw
D = Path(__file__).parents[2] / 'src-tauri/icons'; SRC = D / 'source'; SIZE = lambda im, s: im.resize((s, s), Image.LANCZOS)
if sys.argv[1] == 'cut':
    for n in ('headland', 'headland-small'):
        im = Image.open(SRC / f'{n}.png').convert('RGB'); u = im.width / 96; a, b = 7.4 * u, 88.6 * u; k = 4
        m = Image.new('L', (im.width * k,) * 2); ImageDraw.Draw(m).rounded_rectangle([a * k, a * k, b * k, b * k], 18.6 * u * k, fill=255)
        im.putalpha(SIZE(m, im.width)); im = im.crop((int(a), int(a), int(b) + 1, int(b) + 1)); SIZE(im, 1024 if n == 'headland' else 96).save(SRC / f'{n}.png', optimize=True)
else:
    big, small = (Image.open(SRC / f'{n}.png') for n in ('headland', 'headland-small'))
    for f, s in (('32x32.png', 32), ('Square30x30Logo.png', 30)): SIZE(small, s).save(D / f, optimize=True)
    layers = [SIZE(small if s <= 32 else big, s) for s in (256, 128, 64, 48, 40, 32, 24, 20, 16)]
    layers[0].save(D / 'icon.ico', sizes=[i.size for i in layers], append_images=layers[1:])
    ico = Image.open(D / 'icon.ico'); assert {(16, 16), (32, 32), (256, 256)} <= ico.info['sizes'], ico.info
