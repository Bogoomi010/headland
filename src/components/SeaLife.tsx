// 카툰 바다에 가끔 지나가는 것 (크라켄, 고래, 돌고래 떼, 갈매기, 물고기 그림자 떼, 바다거북, 병): "섬 장식" 층. 한 번에 하나만, 1분 남짓에 한 번. 무엇이 어디에 나올지는 life.ts, 그림은 tools/planet/life.py 로 구운 PNG.
// 나와 있을 때만 요소가 있고(없을 때는 타이머 하나뿐) 움직임은 바다의 시계(useSeaClock)가 movers 로 부름
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gapMs, nextKind, place, type Kind, type Spot } from '../life';
import { TILT } from '../planet';
import type { Box } from '../islands';
import { PX } from './IslandPlanet';
import { movers } from './IslandSea';
import ART from '../assets/life/art.json';

const S = 11; // IslandMap 의 칸 반지름과 같게
const PNG = import.meta.glob<string>('../assets/life/*.png', { eager: true, query: '?url', import: 'default' });
type Event = Spot & { kind: Kind; t0: number };

const el = (p: Element, n: string, a: Record<string, string | number> = {}) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', n) as SVGElement;
  for (const k in a) e.setAttribute(k, String(a[k]));
  p.append(e);
  return e;
};
const img = (p: Element, n: keyof typeof ART) => { const [width, height, x, y] = ART[n]; return el(p, 'image', { href: PNG[`../assets/life/${n}.png`], width, height, x: -x, y: -y }); };
const c01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => { const k = c01(x); return k * k * (3 - 2 * k); };
const up = (t: number, a: number, b: number, c: number, d: number) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c))); // a~b 에 0 에서 1 로, c~d 에 다시 0 으로
const at = (e: Element, x: number, y: number, more = '') => e.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})${more}`);
const op = (e: Element, o: number) => e.setAttribute('opacity', o.toFixed(2));
const only = (list: Element[], i: number) => list.forEach((e, j) => e.setAttribute('visibility', j === i ? 'inherit' : 'hidden'));

// 수면: 물 위와 몸 앞쪽의 둥근 물가(rx, ry)까지만 보이게 자름. 안의 그림을 아래로 내리면 물에 잠김. rot = 몸이 놓인 방향
let uid = 0;
const water = (p: Element, rx: number, ry: number, rot = 0) => {
  const id = `life-w${uid++}`;
  el(el(p, 'clipPath', { id }), 'path', { d: `M-400 -400H400V0H${rx}A${rx} ${ry} 0 0 1 ${-rx} 0H-400Z`, transform: `rotate(${rot})` });
  return el(el(p, 'g', { 'clip-path': `url(#${id})` }), 'g');
};
// 몸 둘레의 물결 고리: 물 밖으로 나온 만큼(u) 커짐
const foam = (p: Element, rot = 0) => el(p, 'ellipse', { fill: 'none', stroke: 'var(--sea-foam)', 'stroke-width': 4, transform: `rotate(${rot})`, opacity: 0 });
const ripple = (e: Element, rx: number, ry: number, t: number, o: number, u = 1) => {
  const s = (0.45 + 0.55 * c01(u * 1.6)) * (1.12 + 0.07 * Math.sin(t * 2.6));
  e.setAttribute('rx', (rx * s).toFixed(1)); e.setAttribute('ry', (ry * s).toFixed(1)); op(e, o);
};

// 종류마다: g 안에 그림을 만들고, 나온 지 t 초의 모습으로 바꾸는 함수를 돌려줌 (그림 px 좌표, 나온 자리가 0, 0)
const ACTS: Record<Kind, (g: Element, ev: Event) => (t: number) => void> = {
  // 물이 어두워지고 머리와 촉수 넷이 차례로 솟아 흔들리다 가라앉음 (뒤에 있는 것부터 그림)
  kraken(g) {
    const dark = el(g, 'ellipse', { rx: 170, ry: 105, fill: 'var(--sea-shade)' });
    const parts = ([['arm_a', 96, -34, 17, 0.9], ['arm_b', -118, -6, 17, 0.5], ['head', 0, 0, 43, 0], ['arm_b', 78, 44, 17, 0.7], ['arm_a', -62, 46, 17, 1.2]] as const).map(([n, x, y, r, d]) => {
      const q = el(g, 'g', { transform: `translate(${x} ${y})` }), ring = foam(q), body = water(q, r + 2, (r + 2) * TILT);
      img(body, n);
      return { n, r, d, ring, body, deep: ART[n][3] + 8 + r };
    });
    return (t) => {
      op(dark, 0.3 * up(t, 0, 1.5, 10, 12.5));
      for (const p of parts) {
        const u = up(t, 1.2 + p.d, 2.6 + p.d, 8.6 + p.d * 0.6, 10 + p.d * 0.6), head = p.n === 'head';
        at(p.body, 0, (1 - u) * p.deep + (head ? 3 * Math.sin(t * 1.7) : 0), head ? '' : ` rotate(${(7 * Math.sin(t * 1.5 + p.d * 5)).toFixed(1)})`);
        ripple(p.ring, p.r + 2, (p.r + 2) * TILT, t + p.d, 0.85 * c01(u * 6), u);
      }
    };
  },
  // 등이 떠올라 물을 뿜고, 잠긴 뒤 꼬리를 한 번 듦
  whale(g) {
    const m = el(g, 'g'), ring = foam(m, -17), back = water(m, 97, 35, -17);
    img(back, 'whale');
    const spout = Array.from({ length: 9 }, () => el(m, 'circle', { fill: 'var(--sea-foam)' }));
    const q = el(g, 'g', { transform: 'translate(10 -4)' }), ring2 = foam(q), tail = water(q, 22, 15);
    img(tail, 'fluke');
    return (t) => {
      const go = Math.min(t, 8), u = up(t, 0.4, 2.6, 6.2, 8.2), v = up(t, 7.6, 9, 10.4, 12);
      at(m, -70 + 11 * go, 22 - 3.4 * go);
      at(back, 0, (1 - u) * 84, ` rotate(${(6 * ease((t - 5.8) / 2)).toFixed(1)})`);
      ripple(ring, 97, 35, t, 0.8 * c01(u * 5), u);
      spout.forEach((c, j) => {
        const w = (t * 0.9 + j / 9) % 1, s = (j % 3) - 1;
        c.setAttribute('cx', (34 + s * w * 24).toFixed(1)); c.setAttribute('cy', (-44 - 78 * w + 58 * w * w * (1 + 0.5 * Math.abs(s))).toFixed(1)); c.setAttribute('r', (4 + 8 * w).toFixed(1));
        op(c, up(t, 2.9, 3.2, 4.6, 5.4) * (1 - w) * 0.95);
      });
      at(tail, 0, (1 - v) * 84, ` rotate(${(-8 + 14 * ease((t - 8) / 3)).toFixed(1)})`);
      ripple(ring2, 21, 14, t, 0.85 * c01(v * 5), v);
    };
  },
  // 세 마리가 줄지어 세 번 뛰어오름. 몸은 다섯 각도의 그림 중 가까운 것을 조금만 돌림 (많이 돌리면 빛 방향이 어긋남)
  dolphin(g) {
    const JUMP = 1.25, STEP = JUMP + 0.55, D = 150, TILTS = [50, 25, 0, -25, -50];
    const ground = (x: number, oy: number) => 40 - 0.22 * (x + 250) + oy;
    const pod = [0, 1, 2].map((j) => {
      const w = el(g, 'g'), rings = [0, 1].map(() => foam(g)), body = water(w, 300, 3);
      return { w, rings, body, poses: TILTS.map((_, i) => img(body, `dol${i}` as keyof typeof ART)), late: 0.3 + j * 0.42, x0: -250 - j * 46, oy: j * 26 - 20 };
    });
    return (t) => {
      for (const p of pod) {
        const q = t - p.late, n = Math.floor(q / STEP), k = (q - n * STEP) / JUMP, on = q > 0 && n < 3 && k < 1;
        p.w.setAttribute('visibility', on ? 'visible' : 'hidden');
        if (on) {
          const x = n * (D + 20) + D * k + p.x0, a = 58 * (1 - 2 * k), i = Math.round((50 - Math.max(-50, Math.min(50, a))) / 25);
          at(p.w, x, ground(x, p.oy));
          at(p.body, 0, 16 - 312 * k * (1 - k), ` rotate(${((TILTS[i] - a) * 0.85).toFixed(1)})`);
          only(p.poses, i);
        }
        // 물에서 나온 자리(0)와 들어간 자리(1)의 고리
        p.rings.forEach((e, j) => {
          const s = q - j * JUMP + 0.05, m = Math.floor(s / STEP), z = (s - m * STEP) / 0.8, x = m * (D + 20) + j * D + p.x0;
          at(e, x, ground(x, p.oy));
          e.setAttribute('rx', (8 + 26 * c01(z)).toFixed(1)); e.setAttribute('ry', ((8 + 26 * c01(z)) * TILT).toFixed(1));
          op(e, m >= 0 && m < 3 && z < 1 ? 0.9 * (1 - z) : 0);
        });
      }
    };
  },
  // 세 마리가 날갯짓과 활공을 번갈아 하며 화면을 가로지름. 바다에 그림자 (뒤집혀도 구름 그림자처럼 오른쪽 아래)
  gull(g, { far, sec, flip }) {
    const FLAP = [0, 1, 2, 3, 4, 3, 2, 1];
    const flock = [[0, 0, 0], [-54, -30, 0.35], [-66, 34, 0.7]].map(([dx, dy, d]) => {
      const sh = el(g, 'g', { style: 'filter:brightness(0)', opacity: 0.16 }), b = el(g, 'g');
      return { dx, dy, d, sh, b, wings: [sh, b].map((q) => [0, 1, 2, 3, 4].map((i) => img(q, `gull${i}` as keyof typeof ART))) };
    });
    return (t) => {
      const x = far * ((2 * t) / sec - 1);
      for (const p of flock) {
        const y = -0.24 * x + p.dy + 5 * Math.sin(t * 1.3 + p.d * 6), f = (t + p.d * 3) % 4.2;
        at(p.b, x + p.dx, y); at(p.sh, x + p.dx + (flip ? -34 : 34), y + 92, ' scale(.85)');
        for (const w of p.wings) only(w, f < 2.4 ? FLAP[Math.floor(f / 0.1) % 8] : 2);
      }
    };
  },
  // 물 아래 그림자 무리
  fish(g) {
    const m = el(g, 'g', { fill: 'var(--sea-shade)' });
    const list = [[0, 0], [44, -15], [51, 17], [-42, 8], [-50, -20], [8, 32], [-12, -34], [-88, -4]].map(([x, y], j) => ({ x, y, j, e: el(m, 'ellipse', { rx: 17, ry: 6 }) }));
    return (t) => {
      const x = -260 + 26 * t;
      at(m, x, 60 - 0.22 * (x + 260)); op(m, 0.38 * up(t, 0, 2.5, 17.5, 20));
      for (const f of list) at(f.e, f.x + 5 * Math.sin(t * 1.1 + f.j), f.y + 3 * Math.sin(t * 1.7 + f.j * 2), ` rotate(${(-13 + 6 * Math.sin(t * 5 + f.j)).toFixed(1)})`);
    };
  },
  // 물 아래에서 떠올라 느리게 헤엄치다 다시 내려감
  turtle(g) {
    const m = el(g, 'g');
    img(m, 'turtle');
    return (t) => { const x = -160 + (320 * t) / 26; at(m, x, -0.4 * x + 2 * Math.sin(t * 1.6), ` rotate(${(4 * Math.sin(t * 1.6)).toFixed(1)})`); op(m, 0.95 * up(t, 0, 2.5, 23.5, 26)); };
  },
  // 편지 든 병이 까딱거리며 흘러감
  bottle(g) {
    const m = el(g, 'g');
    img(m, 'bottle');
    return (t) => { const x = -100 + 5 * t; at(m, x, 0.15 * x + 4 * Math.sin(t * 2.1), ` rotate(${(6 * Math.sin(t * 2.1 + 1)).toFixed(1)} 15 -18)`); op(m, up(t, 0, 2.5, 37.5, 40)); };
  },
};

const Life = memo(function Life({ ev }: { ev: Event }) {
  const g = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const e = g.current!, step = ACTS[ev.kind](e, ev);
    step(0);
    movers.set(e, (now) => step((now - ev.t0) / 1000));
    return () => e.replaceChildren();
  }, [ev]);
  return <g ref={g} data-m="life" data-life={ev.kind} pointerEvents="none" transform={`translate(${ev.x.toFixed(1)} ${ev.y.toFixed(1)}) scale(${(ev.flip ? -PX : PX) * ev.k} ${PX * ev.k})`} />;
});

/** 네모 안을 칸 반지름마다 한 점으로: 바다 생물이 피할 점들 (lanes) */
export const dots = ({ x, y, width: w, height: h }: { x: number; y: number; width: number; height: number }) => {
  const nx = Math.ceil(w / S), ny = Math.ceil(h / S);
  return Array.from({ length: (nx + 1) * (ny + 1) }, (_, k) => [x + (w * (k % (nx + 1))) / Math.max(1, nx), y + (h * Math.floor(k / (nx + 1))) / Math.max(1, ny)]);
};
// 다음 것이 나올 시각과 바로 앞에 나온 것: 섬 지도와 worktree 화면, 다른 저장소를 오가도 기다린 시간이 이어지게 컴포넌트 밖에 둠 (바다는 한 번에 하나)
const due = { current: 0 }, last: { current: Kind | null } = { current: null };
// on = 창이 보이고 섬 장식이 켜짐 (꺼지면 나와 있던 것은 사라지고, 다시 켜지면 남은 시간을 이어 기다림). cells = 섬 칸의 가운데, lanes = 피할 점들 (돛단배의 뱃길, 이름표), busy = fetch, pull, push 중 (비행기, 화물선이 지나가므로 미룸)
export function SeaLife({ on, busy, view, px, cells, lanes }: { on: boolean; busy: boolean; view: Box; px: number; cells: { x: number; y: number }[]; lanes: () => number[][] }) {
  const [ev, setEv] = useState<Event | null>(null), [skips, skip] = useState(0);
  const live = useRef({ busy, view, px, cells, lanes });
  live.current = { busy, view, px, cells, lanes };
  useEffect(() => {
    if (!on) { setEv(null); return; }
    const now = performance.now();
    if (ev) { const id = window.setTimeout(() => setEv(null), ev.t0 + ev.sec * 1000 - now); return () => clearTimeout(id); }
    due.current ||= now + gapMs(Math.random);
    const id = window.setTimeout(() => {
      const s = live.current, t0 = performance.now(), kind = nextKind(last.current, Math.random);
      const spot = s.busy ? null : place(kind, s.view, s.cells, s.lanes(), PX, S, s.px, Math.random);
      due.current = t0 + gapMs(Math.random) + (spot?.sec ?? 0) * 1000;
      if (spot) { last.current = kind; setEv({ ...spot, kind, t0 }); } else skip((n) => n + 1);
    }, Math.max(3000, due.current - now));
    return () => clearTimeout(id);
  }, [on, ev, skips]);
  return ev && <Life key={ev.t0} ev={ev} />;
}
