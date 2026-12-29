// 바람에 움직이는 마을 ("섬 장식" 층): 지도를 가까이서 볼 때만 마을 그림과 깃발을 지도 svg 대신 WebGL canvas 에 그림. 그림(PNG)은 그대로 쓰고, 그림마다의 격자를 셰이더가 휨:
// 나무는 뿌리가 붙은 채 위로 갈수록 휘고 끝이 늦게 따라옴, 깃발은 깃대에서 끝으로 물결침, 논은 바람이 지나는 자리가 밝아짐, 분수와 우물의 물은 반짝이고 대장간의 불은 일렁임.
// 얼마나 부는지는 wind.ts. 멀리서 볼 때, 움직임을 끌 때, WebGL 이 없을 때는 지도 svg 의 멈춘 그림([data-town]) 그대로 (지도 칸의 data-live 가 둘을 바꿔 보임)
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Thing } from '../planet';
import { alive, popOf, sway, thumpAt, windAt, type Flight, type Gust } from '../wind';
import { ART, PX, fit, url } from './IslandPlanet';
import { MOOR, movers, type Splash } from './IslandSea';

const S = 11; // IslandMap 의 칸 반지름과 같게
const NEAR = [15, 17]; // 칸 반지름이 화면에서 이만큼(px) 보이면 살아남 (작아질 때, 커질 때)
const LEAN = 16; // 바람 1 에 나무 끝이 휘는 거리 (그림 px)
// 그림마다의 움직임: [종류(셰이더의 kind), 휘는 정도, 흔들림의 빠르기(Hz)]. 없는 것은 멈춘 그림
const TREE = 1, FLAG = 2, FIELD = 3, WATER = 4, FIRE = 5;
const MOVES: Record<string, [number, number, number]> = {
  tree_a: [TREE, 1, 0.8], tree_b: [TREE, 1.1, 0.9], trees: [TREE, 0.75, 1], flag_head: [FLAG, 1, 1.6], flag_tag: [FLAG, 1, 1.6],
  grain: [FIELD, 1, 0.7], dirt: [FIELD, 0.6, 1], fountain: [WATER, 1, 1], well: [WATER, 1, 1], blacksmith: [FIRE, 1, 1], tent: [FIRE, 1, 1],
};
// 테마의 나무(themes.ts 의 ta, tb)도 휨. 돌, 수정, 통, 등처럼 단단한 것은 멈춘 그림
const HARD = new Set(['stoneage_tb', 'pirate_tb', 'west_ta', 'west_tb', 'steam_tb', 'neon_tb', 'space_tb', 'icy_ta', 'spooky_tb', 'funfair_tb']);
const moveOf = (art: string) => MOVES[art] ?? (/_t[ab]$/.test(art) && !HARD.has(art) ? MOVES.tree_a : STILL);
export type Pin = { key: string; hash: string; art: string; x: number; y: number }; // 깃발 (branch, tag)

const VERT = `attribute vec2 q; uniform vec4 box, cam, wind; uniform vec2 pop, at; uniform float ph; uniform highp int kind; varying vec2 uv, p0; varying float lit;
void main() {
  vec2 p = q * box.xy - box.zw; uv = q; p0 = p; lit = 1.; float t = wind.w;
  if (kind == 1) {
    float h = clamp(-p.y / box.w, 0., 1.2), leaf = smoothstep(.2, .55, h), d = (wind.x - wind.y * h) * pow(h, 1.6);
    vec2 r = vec2(sin(t * 6.3 + p.x * .13 + p.y * .19 + ph), .6 * sin(t * 5.1 + p.x * .17 - p.y * .08 + ph * 1.7));
    p += vec2(d, d * d / (1.6 * box.w) * h) + leaf * wind.z * r;
  } else if (kind == 2) {
    float u = clamp((p.x - 3.) / 46., 0., 1.), a = u * 5.2 - t * 6. + ph, up = 1. - smoothstep(-34., -24., p.y);
    p += wind.z * u * vec2(-.5 * (1. - cos(a)), sin(a)) * mix(.5, 1., up);
    lit = 1. + .05 * wind.z * u * cos(a) * up;
  } else if (kind == 3) {
    float in_ = (1. - smoothstep(.6, .95, abs(p.x) / box.z)) * smoothstep(-44., -30., p.y) * (1. - smoothstep(18., 36., p.y));
    p.x += in_ * (wind.x * .35 + wind.z * sin(t * 2.4 - (at.x + p.x * .15) * .16 - at.y * .1));
  }
  p *= pop;
  gl_Position = vec4(p.x * cam.x + cam.y - 1., 1. - p.y * cam.w - cam.z, 0., 1.);
}`;
const FRAG = `precision highp float; uniform sampler2D tex; uniform vec4 wind; uniform vec2 at; uniform float alpha, ph; uniform highp int kind; varying vec2 uv, p0; varying float lit;
void main() {
  vec4 c = texture2D(tex, uv); vec3 k = c.rgb / max(c.a, .001); float t = wind.w, g = lit;
  if (kind == 3) g += smoothstep(.2, .4, k.r - k.b) * step(.5, k.r) * clamp(wind.z * .1 + abs(wind.x) * .012, 0., .22) * sin(t * 2.4 - (at.x + p0.x * .15) * .16 - (at.y + p0.y * .15) * .1);
  if (kind == 4) { float w = smoothstep(.12, .3, k.b - k.r) * smoothstep(.55, .75, k.g); g += w * (.05 * sin(t * 2.1 + p0.x * .35 + p0.y * .5) + .28 * pow(max(0., sin(p0.x * .55 + t * 1.7) * sin(p0.y * .8 - t * 1.3)), 6.)); }
  if (kind == 5) g += smoothstep(.45, .6, k.r - k.b) * step(.8, k.r) * step(k.g, .72) * (.1 * sin(t * 9. + ph) + .08 * sin(t * 14.3 + ph * 2.));
  gl_FragColor = vec4(min(c.rgb * g, vec3(c.a)), c.a) * alpha;
}`;
const GRID: Record<number, [number, number]> = { 0: [1, 1], [TREE]: [8, 14], [FLAG]: [18, 4], [FIELD]: [12, 8], [WATER]: [1, 1], [FIRE]: [1, 1] };

type GL = ReturnType<typeof setup>;
function setup(cv: HTMLCanvasElement) {
  const gl = cv.getContext('webgl2', { antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const pr = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); }
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(pr)); return null; }
  gl.useProgram(pr);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  // 격자(가로 x 세로 칸)를 모두 한 버퍼에 이어 두고 종류마다 그 구간을 그림
  const pts: number[] = [], part: Record<number, [number, number]> = {};
  for (const [k, [nx, ny]] of Object.entries(GRID)) {
    const from = pts.length / 2;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) pts.push((x + a) / nx, (y + b) / ny);
    part[+k] = [from, pts.length / 2 - from];
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
  const q = gl.getAttribLocation(pr, 'q');
  gl.enableVertexAttribArray(q);
  gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['box', 'cam', 'wind', 'pop', 'at', 'ph', 'kind', 'alpha'].map((n) => [n, gl.getUniformLocation(pr, n)]));
  // 그림은 처음 쓸 때 읽음 (읽는 동안은 null)
  const texs = new Map<string, WebGLTexture | null>();
  const tex = (k: string) => {
    if (texs.has(k)) return texs.get(k)!;
    texs.set(k, null);
    const im = new Image();
    im.onload = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.generateMipmap(gl.TEXTURE_2D);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      texs.set(k, t);
    };
    im.src = url(k);
    return null;
  };
  return { gl, u, part, tex };
}

type Leaf = { key: string; hash: string; art: string; i: number; x: number; y: number; move: [number, number, number]; ph: number; born: number; b: number; v: number };
const STILL: [number, number, number] = [0, 0, 1];

// towns = 섬마다의 마을, hashOf, at = 섬 i 의 칸 k 의 commit 과 지도 좌표, pins = 깃발, f = 칸 크기 배율. gen 회차의 장면(list)과 늦게 솟는 칸(late, ms), head = HEAD 의 commit 과 자리, 등대가 그리로 떠나는 때(ms)
export function TownWind({ box, towns, hashOf, at, pins, f, gen, list, late, head, filming }: {
  box: RefObject<HTMLElement | null>; towns: Thing[][]; hashOf: (i: number, k: number) => string; at: (i: number, k: number) => number[]; pins: Pin[]; f: number;
  gen: number; list: Splash[]; late: Map<string, number>; head: { hash: string | null; xy: number[] | null; leave: number }; filming: RefObject<boolean>;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const st = useRef({ leaves: [] as Leaf[], gusts: [] as Gust[], flights: [] as Flight[], gen: -1, head: null as string | null, scale: f, last: 0, calm: 0, draw: (_now: number) => {} });
  st.current.scale = f;

  // 마을이 바뀌면: 있던 것은 흔들리던 그대로 잇고, 새로 생긴 것은 그 칸이 솟을 때 (HEAD 가 떠난 칸이면 등대가 떠난 뒤) 솟음
  useLayoutEffect(() => {
    const s = st.current, now = performance.now(), old = new Map(s.leaves.map((l) => [l.key, l])), fresh = s.gen !== gen, first = s.gen < 0;
    if (fresh) {
      s.gen = gen;
      if (!first) for (const a of list) {
        const t0 = now + (a.wait ?? 0), hit = (ms: number, p: number) => s.gusts.push({ x: a.x, y: a.y, t0: t0 + ms, p });
        hit(a.at + 90, 1);
        if (a.sail) { for (let j = 0; j < 3; j++) hit(MOOR.unload + j * MOOR.gap + MOOR.fly, 0.35); hit(MOOR.party, 0.7); }
        if (a.post) s.flights.push({ x: a.x, y: a.y, t0, post: a.post });
      }
    }
    if (fresh && !first && head.xy && head.hash !== s.head && head.leave >= 0) s.gusts.push({ x: head.xy[0], y: head.xy[1], t0: now + head.leave + 600, p: 0.6 }); // 등대가 내려앉는 울림
    const make = (key: string, hash: string, art: string, i: number, x: number, y: number): Leaf => {
      const was = old.get(key), wait = late.get(hash) ?? (hash === s.head ? head.leave + 250 : 0);
      return { key, hash, art, i, x, y, move: moveOf(art), ph: (x * 0.7 + y * 1.3) % 6.28, born: was?.born ?? (first ? -1e9 : now + Math.max(0, wait)), b: was?.b ?? 0, v: was?.v ?? 0 };
    };
    s.leaves = [
      ...towns.flatMap((town, i) => town.map(({ k, art }) => { const [x, y] = at(i, k), h = hashOf(i, k); return make(`${h}:${art}`, h, art, i, x, y); }).sort((a, b) => a.y - b.y || a.x - b.x)),
      ...pins.map((p) => make(p.key, p.hash, p.art, -1, p.x, p.y)),
    ];
    if (fresh) s.head = head.hash;
    s.draw(performance.now());
  }, [towns, pins, f, gen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = cv.current!, root = box.current!, s = st.current;
    let g: GL | undefined, live = false, svg: SVGSVGElement | null = null;
    const off = () => { if (live) { live = false; delete root.dataset.live; if (g) { g.gl.clearColor(0, 0, 0, 0); g.gl.clear(g.gl.COLOR_BUFFER_BIT); } } };
    s.draw = (now) => {
      const dt = Math.min(0.1, Math.max(0, (now - s.last) / 1000));
      s.last = Math.max(s.last, now);
      const m = svg?.isConnected ? svg.getScreenCTM() : null, big = m ? S * s.scale * m.a : 0;
      if (!m || big < NEAR[live ? 0 : 1]) return off();
      if (g === undefined) g = setup(c);
      if (!g || g.gl.isContextLost()) return off();
      const { gl, u, part, tex } = g, dpr = devicePixelRatio || 1, W = innerWidth, H = innerHeight;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); gl.viewport(0, 0, c.width, c.height); }
      // 보이는 것만 (그림이 칸 밖으로 나온 만큼 넉넉히)
      const pad = big * 4, see = s.leaves.filter((l) => { const x = l.x * m.a + m.e, y = l.y * m.d + m.f; return x > -pad && y > -pad && x < W + pad && y < H + pad; });
      const ready = see.map((l) => tex(l.art));
      if (!live && ready.some((t) => !t)) return; // 그림을 다 읽은 뒤에 한꺼번에 바꿔 보임
      s.gusts = s.gusts.filter((x) => alive(x, now));
      s.flights = s.flights.filter((x) => now - x.t0 < x.post.ms);
      s.calm += ((filming.current ? 0.2 : 0.1) - s.calm) * Math.min(1, dt * 1.5);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const seen = new Map<number, { m: DOMMatrix; o: number }>(), t = (now / 1000) % (200 * Math.PI);
      see.forEach((l, j) => {
        if (!ready[j] || now < l.born) return;
        // 섬이 미끄러지거나 흐려지는 것은 지도 svg 의 그 섬 그림을 그대로 따름
        let q = seen.get(l.i);
        if (!q) {
          const e = l.i < 0 ? null : root.querySelector<SVGGElement>(`[data-town="${l.i}"]`);
          q = { m: e?.getScreenCTM() ?? m, o: e ? Number(getComputedStyle(e.closest('.fx-op') ?? e).opacity) : 1 };
          seen.set(l.i, q);
        }
        const [w, h, ox, oy] = ART[l.art], [kind, soft, hz] = l.move, z = PX * s.scale * q.m.a * fit(l.art), age = (now - l.born) / 1000, [sx, sy] = popOf(age), press = thumpAt(l.x, l.y, now, s.gusts) * (kind === FIELD ? 0 : 0.07);
        const wind = kind ? windAt(l.x, l.y, now, s.calm, s.gusts, s.flights) : 0;
        if (kind) sway(l, wind * soft, dt, hz);
        const stir = Math.min(1.2, Math.abs(wind) + Math.abs(l.b) * 0.6 + Math.abs(l.v) * 0.08); // 잎과 천이 떨리는 정도: 바람이 불거나 흔들리는 동안
        gl.uniform4f(u.box, w, h, ox, oy);
        gl.uniform4f(u.cam, (2 * z) / W, (2 * (l.x * q.m.a + q.m.e)) / W, (2 * (l.y * q.m.d + q.m.f)) / H, (2 * z) / H);
        gl.uniform4f(u.wind, l.b * LEAN, l.v * LEAN * 0.09, kind === FLAG ? 1.1 + 4.4 * stir : kind === FIELD ? 0.25 + 1.6 * stir : 0.12 + 1.15 * stir, t);
        gl.uniform2f(u.pop, sx * (1 + press * 0.6), sy * (1 - press));
        gl.uniform2f(u.at, l.x, l.y);
        gl.uniform1f(u.ph, l.ph);
        gl.uniform1i(u.kind, kind);
        gl.uniform1f(u.alpha, q.o);
        gl.bindTexture(gl.TEXTURE_2D, ready[j]);
        gl.drawArrays(gl.TRIANGLES, part[kind][0], part[kind][1]);
      });
      if (!live) { live = true; root.dataset.live = ''; }
    };
    movers.set(c, s.draw);
    // 카메라가 지도 svg 를 옮기거나 다시 그리면 그 자리에서 같이 (시계의 FPS 가 낮아도 땅과 어긋나지 않게)
    const watch = new MutationObserver(() => s.draw(performance.now()));
    const hook = () => { const e = root.querySelector<SVGSVGElement>(':scope > svg'); if (e === svg) return; svg = e; watch.disconnect(); if (e) watch.observe(e, { attributes: true, attributeFilter: ['style', 'viewBox'] }); s.draw(performance.now()); };
    const kids = new MutationObserver(hook);
    kids.observe(root, { childList: true });
    hook();
    return () => { watch.disconnect(); kids.disconnect(); off(); s.draw = () => {}; g?.gl.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, [box, filming]);

  return <canvas ref={cv} data-m="life" className="pointer-events-none fixed inset-0 size-full" />;
}
