# 섬 모드 도구 그림(ui/Pic.tsx): 섬 그림(src/assets/planet)에서 그림자를 걷어 내고 같은 크기 칸에 한 줄로 모음. 순서는 isle.css 의 data-pic 과 같게
# 쓰는 법: python -I tools/planet/pics.py  (레포 폴더에서, Pillow 필요)
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2] / 'src/assets'
BOX = 102  # 화면에서 34px 의 3배


def cut(name):
    m = Image.open(ROOT / 'planet' / f'{name}.png').convert('RGBA')
    a = m.getchannel('A').point(lambda v: max(0, min(255, (v - 150) * 255 // 105)))
    m.putalpha(a)
    return m.crop(a.point(lambda v: 255 if v > 40 else 0).getbbox())


def drop():  # pull: 낙하산에 매달린 상자
    c, b = cut('canopy'), cut('crate')
    b = b.resize((round(b.width * .8), round(b.height * .8)))
    o = Image.new('RGBA', (c.width, c.height + b.height - 6))
    o.paste(b, ((c.width - b.width) // 2, c.height - 6), b)
    o.alpha_composite(c)
    return o


pics = [cut('light'), drop(), cut('cargo'), cut('lumber'), cut('barn'), cut('hill'), cut('boat'), cut('flag_tag')]
sheet = Image.new('RGBA', (BOX * len(pics), BOX))
for i, m in enumerate(pics):
    s = (BOX - 4) / max(m.size)
    m = m.resize((round(m.width * s), round(m.height * s)), Image.LANCZOS)
    sheet.paste(m, (i * BOX + (BOX - m.width) // 2, (BOX - m.height) // 2))
sheet.save(ROOT / 'isle/pics.webp', quality=90, method=6)
