# 앱 아이콘(파도에서 솟은 h) 원본. 세로줄 = main, 갈라진 아치 = branch, 공 = HEAD.
# 그림: blender -b --factory-startup -P tools/icon/icon.py -- src-tauri/icons/source
# 세트: tools/icon/pack.py (머리말 참고)
import bpy, os, sys, math, numpy as np
from mathutils import Vector
out = os.path.abspath(sys.argv[sys.argv.index('--') + 1])  # blender 는 상대 경로를 드라이브 맨 위로 읽음
G, U, PX = 1200, 96, 1024  # 높이 격자, 그림 크기(단위), 렌더 px
X, Y = np.meshgrid(np.linspace(0, U, G), np.linspace(0, U, G))  # y 는 아래로
# 큰 그림과, 32px 까지 쓰는 작은 크기용(파도 하나, 굵은 h, 큰 공, 진한 하늘)
KINDS = {
    'headland': dict(k=.93, dx=1.2, dy=-1.2, r=7.2, ball=1, sky=('#A8EEF2', '#4CC4EA'), back=('#2FB0E4', '#1F93D6'), mid=('#1F86D6', '#1670C4'), front=('#0E66BC', '#0A4F9C')),
    'headland-small': dict(k=1.04, dx=.6, dy=-.6, r=8.6, ball=1.18, sky=('#5CCBEA', '#2F9FDB'), back=None, mid=('#1A78C8', '#0C529F'), front=None),
}
rgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2
mix = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]
def smooth(a, b, t):
    u = np.clip((t - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)
def dome(s, r):  # 가장자리에서 s 만큼 안쪽의 둥근 높이 (0 에서 r 까지)
    return np.sqrt(np.maximum(r * r - (r - np.clip(s, 0, r)) ** 2, 0))
def glyph(k, dx, dy, r):  # h 까지의 거리(안쪽이 음수), 공의 중심과 반지름, 획 반지름
    at = lambda x, y: (48 + (x - 48.5) * k + dx, 48 + (y - 48) * k + dy)
    (x0, y0), (_, y1), (cx, cy), arc, r = at(33, 21), at(33, 74), at(48.5, 53), 15.5 * k, r * k
    stem = np.hypot(X - x0, Y - np.clip(Y, y0, y1)) - r
    ends = np.minimum(np.hypot(X - cx - arc, Y - cy), np.hypot(X - cx + arc, Y - cy))
    arch = np.where(Y <= cy, np.abs(np.hypot(X - cx, Y - cy) - arc), ends) - r
    w = .01 + 5 * smooth(x0 + 1, x0 + r + 3, X) * (1 - smooth(cy - 11, cy + 1, Y))  # 줄기와 아치가 만나는 안쪽만 둥글게
    return np.minimum(stem, arch) - np.maximum(w - np.abs(stem - arch), 0) ** 2 / (4 * w), at(64, 74), 8.4 * k, r
def plate(half=41, r=19):  # 둥근 네모까지의 거리
    x, y = np.abs(X - 48) - half + r, np.abs(Y - 48) - half + r
    return np.hypot(np.maximum(x, 0), np.maximum(y, 0)) + np.minimum(np.maximum(x, y), 0) - r
def material(rough, coat, sss=0, color=None):
    m = bpy.data.materials.new('m'); m.use_nodes = True; t = m.node_tree
    s = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED').inputs
    for key, v in (('Roughness', rough), ('Coat Weight', coat), ('Coat Roughness', .08), ('Subsurface Weight', sss), ('Subsurface Scale', .25)): s[key].default_value = v
    if color is None:
        c = t.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'Col'; t.links.new(c.outputs['Color'], s['Base Color'])
    else: s['Base Color'].default_value = (*color, 1)
    return m
def relief(z, color, keep, mat):  # 높이 z 와 색의 격자에서 keep 인 곳만 면으로
    k = keep.ravel(); idx = np.full(G * G, -1); idx[k] = np.arange(k.sum()); idx = idx.reshape(G, G)
    q = np.stack([idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:], idx[:-1, :-1]], -1).reshape(-1, 4); q = q[(q >= 0).all(1)]
    m = bpy.data.meshes.new('m'); m.vertices.add(int(k.sum())); m.loops.add(q.size); m.polygons.add(len(q))
    m.vertices.foreach_set('co', (np.c_[X.ravel()[k] - 48, 48 - Y.ravel()[k], z.ravel()[k]] / 10).ravel())
    m.loops.foreach_set('vertex_index', q.ravel().astype(np.int32)); m.polygons.foreach_set('loop_start', np.arange(0, q.size, 4, dtype=np.int32))
    m.update(calc_edges=True); m.shade_smooth()
    m.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[color.reshape(-1, 3)[k], np.ones(k.sum())].ravel().astype(np.float32))
    o = bpy.data.objects.new('m', m); bpy.context.collection.objects.link(o); m.materials.append(mat)
def draw(name, v):
    bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
    d, (bx, by), br, r = glyph(v['k'], v['dx'], v['dy'], v['r']); br *= v['ball']; box = plate(); inside = box < 0; rim = (dome(-box, 6) - 6) * .8
    relief(rim, mix(rgb(v['sky'][0]), rgb(v['sky'][1]), Y / 60), inside, material(.3, .48))
    def wave(top, z, c):
        if c is None: return
        s = (Y - top) * .93; h = np.where(s > 0, z + dome(s, 3.2) - 3.2, z - 3.2 + s * 40)
        relief(h + rim, mix(rgb(c[0]), rgb(c[1]), s / 32), inside & (s > -.2), material(.16, .8))
    wave(50 + 3.6 * np.sin(X / 10.5 + .4), 3.4, v['back'])
    relief(np.where(d < 0, dome(-d, r) * .95, -d / r * 90) + 5, mix(rgb('#FFFFFF'), rgb('#E6F5FF'), Y / 96), d < .5, material(.22, .72, .15))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=64, radius=br / 10, location=((bx - 48) / 10, (48 - by) / 10, .76))
    bpy.context.object.data.shade_smooth(); bpy.context.object.data.materials.append(material(.2, .7, .1, rgb('#FF6B45')))
    wave(70.5 + 3.4 * np.sin(X / 9.5 + 1.4), 14, v['mid']); wave(79.4 + 3 * np.sin(X / 10 + 4.2), 18, v['front'])
    for loc, size, power, c in (((-7, 8, 9), 5, 900, (1, 1, 1)), ((8, -3, 8), 7, 160, (.75, .9, 1)), ((0, 9, 3), 4, 160, (1, 1, 1))):
        a = bpy.data.lights.new('l', 'AREA'); a.size, a.energy, a.color = size, power, c; o = bpy.data.objects.new('l', a); o.location = loc
        o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(o)
    S.world = bpy.data.worlds.new('w'); S.world.use_nodes = True; b = next(n for n in S.world.node_tree.nodes if n.type == 'BACKGROUND').inputs
    b[0].default_value = (.8, .92, 1, 1); b[1].default_value = .7
    c = bpy.data.cameras.new('c'); c.type, c.ortho_scale = 'ORTHO', U / 10; S.camera = bpy.data.objects.new('c', c); S.camera.location = (0, 0, 20); bpy.context.collection.objects.link(S.camera)
    p = bpy.context.preferences.addons['cycles'].preferences; S.render.engine = 'CYCLES'
    try:
        p.compute_device_type = 'OPTIX'; p.get_devices(); S.cycles.device = 'GPU'
        for x in p.devices: x.use = x.type != 'CPU'
    except TypeError: pass  # GPU 가 없으면 CPU 로
    S.cycles.samples = 128; S.cycles.use_denoising = True; S.view_settings.view_transform = 'Standard'
    S.render.resolution_x = S.render.resolution_y = PX; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGB'
    S.render.filepath = f'{out}/{name}.png'; bpy.ops.render.render(write_still=True)
for name, v in KINDS.items(): draw(name, v)
