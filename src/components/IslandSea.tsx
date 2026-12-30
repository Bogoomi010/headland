// 카툰 바다 보기 (지도 설정 sea): IslandMap 이 look.sea 일 때 끼워 넣는 층과 모양. 끄면 이 파일의 그림은 하나도 그리지 않음.
// 크기는 모두 지도 단위 (칸 반지름 S 에 맞춘 배율 k): 확대, 축소해도 칸과 같은 비율. 색은 지도 칸의 CSS 변수(--sea-*, styles.css 의 [data-sea])로 하늘 세 벌.
// 움직임은 모두 한 시계(useSeaClock)가 돌림: data-m(움직임 종류)이 붙은 요소의 transform, opacity 를 고른 FPS 간격으로 DOM 에 바로 씀 (React 는 다시 그리지 않음)
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { hashOf, type Box } from '../islands';
import { HULL, ORIGIN, bow, flyAt, type Post } from '../life';
import { TILT } from '../planet';
import { ART, PX, art } from './IslandPlanet';
import planeUrl from '../assets/life/plane.png';

const S = 11; // IslandMap 의 칸 반지름과 같게
// 배 그림: 뱃머리 방향마다 한 파일 (life.ts 의 HULL, 위는 그림, 아래는 branch 색을 입힐 면). 한 줄로 잇지 않음: 보이는 방향의 그림만 메모리에 풀리게
const SHIPS = import.meta.glob<string>('../assets/ships/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
export const SEA_K = S / 13; // 그림 조각(시안은 칸 반지름 13 기준)의 배율
const INK = 'var(--sea-ink)';
// 섬마다 둘레 물거품, 원격 섬의 안개가 흔들리는 섬 수의 한도
// ponytail: 섬이 이보다 많거나 칸이 ANIM(IslandMap)을 넘으면 물거품, 안개는 멈춘 그림 (큰 섬 둘레가 함께 움직이면 프레임마다 다시 칠할 곳이 지도 전체가 됨.
// 호스트 GPU 합성에서 commit 3000개 지도의 물거품만으로 webview CPU 약 1.3코어)
export const SEA_LOOP = 60;

// 시계: on 인 동안 requestAnimationFrame 하나로, fps 간격(0 = 화면 주사율마다)이 찰 때만 한 걸음. 값은 실제 시각으로 셈 (FPS 를 낮춰도 느려지지 않고 걸음만 성김).
// 요소 목록은 지도 칸 안의 요소가 늘거나 줄 때만 다시 찾음. 꺼지면(창이 쉼, 카툰 바다 끔) 고리가 멈추고 그림은 그 자리
// 멈춰 있던 시간(idle)은 반복 움직임의 시각에서 뺌: 다시 돌 때 구름, 배가 건너뛰지 않고 멈춘 자리에서 이어짐
let idle = 0, stopped = 0;
export function useSeaClock(box: RefObject<HTMLElement | null>, fps: number, on: boolean, film?: RefObject<boolean>) { // film: 카메라가 배나 비행기를 따라가는 동안은 화면 주사율로 (카메라보다 성기게 움직이면 떨려 보임)
  useEffect(() => {
    if (!on) return;
    idle += performance.now() - stopped;
    let els: Element[] | null = null, raf = 0, last = -1e9, root: HTMLElement | null = null;
    const mo = new MutationObserver(() => { els = null; });
    const gap = fps ? 1000 / fps : 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (gap && !film?.current && now - last < gap - 2) return;
      last = gap && !film?.current && now - last < gap * 2 ? last + gap : now; // 카메라가 도는 동안은 걸음이 gap 보다 잦음: gap 씩 더하면 last 가 앞서 가 끝난 뒤 그만큼 멈춤
      if (root !== box.current) { root = box.current; els = null; mo.disconnect(); if (root) mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-m'] }); } // 지도 칸은 저장소를 읽은 뒤에 생김
      if (!root) return;
      els ??= [...root.querySelectorAll('[data-m]')];
      for (const e of els) step(e as SVGElement, now);
    };
    raf = requestAnimationFrame(tick);
    return () => { stopped = performance.now(); cancelAnimationFrame(raf); mo.disconnect(); };
  }, [box, fps, on]);
}

// 카툰 바다의 아래층, 위층 (data-sea-over: 물결과 물거품과 금테, 구름): 지도 svg 와 따로 합성되는 svg 에 두어, 움직일 때 다시 칠하는 곳이 그 층의 그림뿐이게
// (지도 svg 하나에 두면 프레임마다 섬과 칸까지 다시 칠함). 카메라는 지도 svg 의 transform 과 will-change 를 그대로 따라 함 (바뀐 그 자리에서, 그리기 전에)
export function useSeaMirror(box: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const root = box.current;
    if (!on || !root) return;
    let main: SVGSVGElement | null = null;
    const copy = () => { for (const o of root.querySelectorAll<SVGSVGElement>('svg[data-sea-over]')) { o.style.transform = main?.style.transform ?? ''; o.style.willChange = main?.style.willChange ?? ''; } };
    const watch = new MutationObserver(copy);
    const hook = () => { const m = root.querySelector<SVGSVGElement>(':scope > svg'); if (m !== main) { main = m; watch.disconnect(); if (m) watch.observe(m, { attributes: true, attributeFilter: ['style'] }); } copy(); };
    const kids = new MutationObserver(hook);
    kids.observe(root, { childList: true });
    hook();
    return () => { watch.disconnect(); kids.disconnect(); };
  });
}

const c01 = (x: number) => Math.max(0, Math.min(1, x));
const inOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const inBack = (q: number) => (q < 0.5 ? Math.sqrt(q / 2) : 1 - Math.sqrt((1 - q) / 2)); // inOut 의 거꾸로: 그만큼 갔을 때의 k
const outCubic = (k: number) => 1 - (1 - k) ** 3;
const wave = (t: number, sec: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / sec); // 0 → 1 → 0
const paths = new WeakMap<Element, { p: SVGPathElement; n: number }>();
const along = (e: Element, k: number) => {
  let c = paths.get(e);
  if (!c) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', e.getAttribute('data-d') ?? ''); c = { p, n: p.getTotalLength() }; paths.set(e, c); }
  const a = c.p.getPointAtLength(c.n * c01(k));
  return [a.x, a.y];
};
// 배의 바다 구간 (data-wet = 길이 비율 k0 k1 k0 k1 ...): 배는 첫 구간의 시작에서 끝 구간의 끝까지 가고, 그 사이 섬 칸 위(구간 밖)에서는 보이지 않음. 없으면 [lo, hi] 전체
const seas = new WeakMap<Element, number[]>();
const seaOf = (e: Element, lo: number, hi: number) => {
  let s = seas.get(e);
  if (!s) { s = (e.getAttribute('data-wet') ?? `${lo} ${hi}`).split(' ').filter(Boolean).map(Number); if (!s.length) s = [lo, hi]; seas.set(e, s); }
  return s;
};
// 배의 뱃머리를 뱃길이 나아가는 쪽으로 (길이 비율 at 의 앞뒤로 잰 접선): 이웃한 방향의 그림 두 장(Hull)을 겹쳐 넘기고(bow), 고물의 물결(data-trail)도 같은 쪽으로. 바뀐 것만 고침
const hulls = new WeakMap<Element, { two: Element[]; kind: keyof typeof HULL; trail: Element | null; heave: SVGElement | null; was: string }>();
const steer = (e: Element, at: number) => {
  let h = hulls.get(e);
  if (!h) { const two = [...e.querySelectorAll('[data-hull]')]; h = { two, kind: two[0].getAttribute('data-hull') as keyof typeof HULL, trail: e.querySelector('[data-trail]'), heave: e.querySelector('[data-m="heave"]'), was: '' }; hulls.set(e, h); }
  const [x0, y0] = along(e, at - 0.01), [x1, y1] = along(e, at + 0.01), dx = x1 - x0, dy = y1 - y0, now = Math.atan2(dy, dx).toFixed(3);
  if (now === h.was) return;
  h.was = now;
  bow(dx, dy, HULL[h.kind]).forEach(({ n, a, m }, q) => { const u = h.two[q]; u.setAttribute('href', `#sea-${h.kind}-${n}`); u.setAttribute('opacity', a.toFixed(2)); u.setAttribute('transform', `matrix(${m.map((x) => x.toFixed(4)).join(' ')} 0 0)`); });
  h.trail?.setAttribute('transform', `scale(1 ${TILT}) rotate(${((Math.atan2(dy / TILT, dx) * 180) / Math.PI).toFixed(1)})`);
  if (h.heave) h.heave.dataset.side = (dx / (Math.hypot(dx, dy / TILT) || 1)).toFixed(2);
};
const wet = (s: number[], k: number) => { for (let j = 0; j < s.length; j += 2) if (k >= s[j] && k <= s[j + 1]) return 1; return 0; };
const put = (e: SVGElement, tf: string | null, op?: number) => {
  if (tf !== null) e.setAttribute('transform', tf);
  if (op !== undefined) e.setAttribute('opacity', op.toFixed(2));
};
// 움직임 한 걸음. 반복: data-p = 위상(초). 한 번짜리: data-t0 = 시작 시각(ms, performance.now), data-at = 늦춤(ms), data-dur = 길이(ms), 앞뒤로는 보이지 않음.
// data-v = 종류마다의 수 (쉼표)
let lamp = { off: 0, ask: 0, from: 0, now: 0 };
const FRAMES = 24, CELL = 110; // plane.png (tools/planet/plane.py)
export const movers = new WeakMap<Element, (now: number) => void>(); // data-m="life" 인 요소를 움직이는 함수 (SeaLife)
function step(e: SVGElement, now: number) {
  const d = e.dataset, t = (now - idle) / 1000 + Number(d.p ?? 0), v = (d.v ?? '').split(',').map(Number);
  switch (d.m) {
    case 'bob': { const s = wave(t, 4.5); return put(e, `translate(${(S * 0.55 * s).toFixed(2)} 0)`, 0.25 + 0.55 * s); }
    case 'foam': { const s = wave(t, 4), [x, y, a] = v; return put(e, `translate(${x} ${y}) scale(${(1 + a * s).toFixed(4)}) translate(${-x} ${-y})`, 0.7 - 0.3 * s); }
    case 'fog': return put(e, `translate(${(-3 + 7 * wave(t, 7)).toFixed(2)} 0)`);
    case 'mill': { const x = String(-(Math.floor((t / 2.4) * v[0]) % v[0]) * v[1]); if (e.getAttribute('x') !== x) e.setAttribute('x', x); return; } // 90도를 2.4초에, 장이 바뀔 때만 다시 칠함
    case 'smoke': { const k = (t / 3.6) % 1, [x, y, s] = v; return put(e, `translate(${(x + (18 * k * k + 3.5 * Math.sin(k * 7 + t * 0.4) * k) * s).toFixed(2)} ${(y - 46 * k * s).toFixed(2)}) scale(${(0.45 + 1.3 * k).toFixed(3)})`, 0.75 * Math.min(k / 0.15, (1 - k) / 0.85)); }
    case 'life': return movers.get(e)?.(now);
    case 'glow': return put(e, null, 1 - 0.45 * wave(t, 2.4));
    // 등대 불빛: 평소에는 돌고, data-ask(물은 시각 ms)가 있는 동안은 origin 쪽을 보며 깜빡임. 끝나면 보던 쪽에서 이어 돎
    case 'spin': {
      const ask = Number(d.ask ?? 0);
      if (ask && lamp.ask !== ask) lamp = { ...lamp, ask, from: t * 40 + lamp.off };
      if (!ask && lamp.ask) lamp = { ...lamp, ask: 0, off: lamp.now - t * 40 };
      if (!ask) return put(e, `rotate(${((t * 40 + lamp.off) % 360).toFixed(2)})`, 1);
      const s = (now - ask) / 1000, q = (s - 0.7) % 1.3, to = lamp.from + ((((ORIGIN - lamp.from) % 360) + 540) % 360) - 180;
      lamp.now = lamp.from + (to - lamp.from) * inOut(c01(s / 0.7));
      return put(e, `rotate(${(lamp.now % 360).toFixed(2)})`, s < 0.7 ? 0.5 : q < 0.22 || (q > 0.4 && q < 0.62) ? 1 : 0.12);
    }
    case 'drift': { const [x0, x1, sec] = v, k = (((t / sec) % 1) + 1) % 1; return put(e, `translate(${(x0 + (x1 - x0) * k).toFixed(1)} 0)`, Math.min(1, k * 12, (1 - k) * 12)); }
    case 'rock': return put(e, `rotate(${(-5 * Math.cos((2 * Math.PI * t) / 2.4)).toFixed(2)})`);
    case 'sail': { const [sec] = v, k = (((t / sec) % 1) + 1) % 1, s = seaOf(e, 0.12, 0.88), at = s[0] + (s[s.length - 1] - s[0]) * k, [x, y] = along(e, at); steer(e, at); return put(e, `translate(${x.toFixed(1)} ${y.toFixed(1)})`, Math.min(1, k * 20, (1 - k) * 20) * wet(s, at)); }
  }
  const q = (now - Number(d.t0) - Number(d.at ?? 0)) / Number(d.dur), on = q > 0 && q < 1, k = c01(q);
  switch (d.m) {
    case 'trip': { const s = seaOf(e, 0, 1), at = s[0] + (s[s.length - 1] - s[0]) * inOut(k), [x, y] = along(e, at); steer(e, at); return put(e, `translate(${x.toFixed(1)} ${y.toFixed(1)})`, on ? wet(s, at) : 0); }
    case 'reply': return put(e, null, on ? 0.85 * Math.min(1, k * 6, (1 - k) / 0.5) : 0);
    case 'fly': { const [x, y] = flyAt(k, v); return put(e, `translate(${(x + v[4]).toFixed(1)} ${(y * TILT - v[3] * (1 + 0.012 * Math.sin(k * 38))).toFixed(1)})`, on ? 1 : 0); }
    case 'bank': { const x = String(-Math.round(flyAt(k, v)[2] * (FRAMES - 1)) * CELL); if (e.getAttribute('x') !== x) e.setAttribute('x', x); return; }
    case 'ring': return put(e, `scale(${(0.2 + 0.8 * outCubic(k)).toFixed(3)})`, on ? Math.min(1, k * 12) * (1 - k) : 0);
    case 'toss': { const s = k; return put(e, `translate(${(v[0] * (1 - s)).toFixed(1)} ${(v[1] * (1 - s) - Math.sin(Math.PI * s) * v[2]).toFixed(1)})`, on ? 1 : 0); }
    // 낙하산: 꼭대기(v[1] 위)를 축으로 시계추처럼 흔들리며 내려옴
    case 'drop': return put(e, `translate(0 ${(v[0] * (1 - (k * k * 0.35 + k * 0.65))).toFixed(1)}) rotate(${(11 * Math.sin(k * 10) * (1 - k * 0.75) * c01((1 - k) * 8)).toFixed(2)} 0 ${(-v[1]).toFixed(1)})`, on ? 1 : 0);
    // 놓인 상자: 눌렸다 되튀고, 조금 뒤 톡 튀어 오르며 사라짐. 낙하산은 그 옆으로 내려앉으며 접힘
    case 'thud': { const c = c01((k - 0.72) / 0.28), z = 1 + 0.18 * Math.sin(Math.PI * Math.min(1, c * 2)) - c * c; return put(e, `translate(0 ${(-9 * Math.sin(Math.PI * Math.min(1, c * 1.4))).toFixed(1)}) ${squash((q * Number(d.dur)) / 1000, z)}`, on ? 1 : 0); }
    case 'fold': { const s = inOut(k); return put(e, `translate(${(26 * s).toFixed(1)} ${(-47 + 38 * s).toFixed(1)}) rotate(${(24 * s).toFixed(1)}) scale(${(1 + 0.12 * Math.sin(Math.PI * k)).toFixed(3)} ${(1 - 0.72 * s).toFixed(3)}) translate(0 47)`, on ? 1 - c01((k - 0.55) / 0.45) : 0); }
    // 물방울: 포물선으로 튀었다가 물에 떨어짐
    case 'drip': return put(e, `translate(${(v[0] * (0.2 + 0.8 * k)).toFixed(1)} ${(v[1] * (0.2 + 0.8 * k) - 4 * k * (1 - k) * v[2]).toFixed(1)}) scale(${(1 - 0.35 * k).toFixed(2)})`, on ? Math.min(1, (1 - k) * 7) : 0);
    // 먼지: 낮게 퍼지며 부풀다 옅어짐
    case 'dust': { const s = outCubic(k); return put(e, `translate(${(v[0] * s).toFixed(1)} ${(v[1] * s - v[2] * s).toFixed(1)}) scale(${(0.35 + 1.1 * s).toFixed(3)})`, on ? 0.85 * Math.min(1, k * 9) * (1 - k) ** 1.4 : 0); }
    // 색종이: 솟구쳤다가 좌우로 나부끼고 뒤집히며 천천히 떨어짐. v = [옆으로, 위로, 저마다의 위상]
    case 'paper': {
      const s = (Math.max(0, q) * Number(d.dur)) / 1000, up = 1 - Math.exp(-4.2 * s), fall = Math.max(0, s - 0.22) ** 1.2;
      return put(e, `translate(${(v[0] * up + 5 * Math.sin(s * 4.2 + v[2]) * Math.min(1, s)).toFixed(1)} ${(-v[1] * up + 21 * fall).toFixed(1)}) rotate(${(50 * Math.sin(s * 3.4 + v[2]) + 90 * s).toFixed(0)}) scale(1 ${Math.cos(s * 8 + v[2]).toFixed(2)})`, on ? 1 - c01((k - 0.72) / 0.28) : 0);
    }
    // 배의 몸: 물결에 끄덕이고, 떠날 때 뱃머리가 들리고 멈출 때 숙여짐 (data-side = 뱃머리가 화면의 옆을 보는 정도 -1~1. 앞이나 뒤를 보면 끄덕임이 기울기로 보이지 않음)
    case 'heave': { const s = now / 1000; return put(e, `translate(0 ${(1.1 * Math.sin(s * 2.3)).toFixed(2)}) rotate(${(1.3 * Math.sin(s * 1.7 + 0.8) - 2.4 * Math.sin(2 * Math.PI * k) * (on ? 1 : 0) * Number(d.side ?? 1)).toFixed(2)})`); }
    // 배가 지나간 자리의 물길: v = [길의 처음, 끝 (음수면 바다 구간 전체), 그 사이 어디, 옆으로 벌어지는 쪽]. 배가 지나는 순간부터 두 갈래로 벌어지고 부풀었다가 잦아듦 (거품끼리 겹친 자국이 없게 옅기는 묶음에)
    case 'wake': {
      const s = seaOf(e, 0, 1), a = v[0] < 0 ? s[0] : v[0], b = v[0] < 0 ? s[s.length - 1] : v[1], at = a + (b - a) * v[2], u = (now - Number(d.t0) - Number(d.at) - inBack(v[2]) * Number(d.dur)) / 2300;
      if (u <= 0 || u >= 1) return put(e, null, 0);
      const [x, y] = along(e, at), [x1, y1] = along(e, at + 0.01), n = Math.hypot(x1 - x, y1 - y) || 1, w = v[3] * (1 + 3.2 * outCubic(u));
      return put(e, `translate(${(x - ((y1 - y) / n) * w).toFixed(1)} ${(y + ((x1 - x) / n) * w * TILT).toFixed(1)}) scale(${(Math.min(1, 0.3 + u * 6) * (1 + 0.8 * u) * (1 - u) ** 0.7).toFixed(3)})`, wet(s, at));
    }
    case 'hop': {
      const s = inOut(k), air = on ? 0.1 * Math.sin(Math.PI * k) : q > -0.3 && q <= 0 ? -0.14 * Math.sin((Math.PI * (q + 0.3)) / 0.3) : 0, form = q >= 1 ? squash(((q - 1) * Number(d.dur)) / 1000, 1, 0.12) : `scale(${(1 - air * 0.6).toFixed(3)} ${(1 + air).toFixed(3)})`;
      return put(e, `translate(${(v[0] * (1 - s)).toFixed(1)} ${(v[1] * (1 - s) - Math.sin(Math.PI * s) * v[2]).toFixed(1)}) rotate(${(Math.sin(2 * Math.PI * s) * 7).toFixed(1)}) ${form}`);
    }
  }
  // merge 화물선 장면 (MOOR): moor = 배가 뱃길의 길이 비율 v[0](나오는 자리)에서 v[1](머무는 자리)까지 바다 구간을 건너 흔들리며 머묾, land = 컨테이너가 v 만큼 떨어진 갑판에서 날아와 놓임, flag = 깃발이 솟음. 모두 MOOR.fade 부터 함께 흐려짐
  const ms = now - Number(d.t0), gone = 1 - c01((ms - MOOR.fade) / (MOOR.end - MOOR.fade));
  switch (d.m) {
    case 'moor': {
      const s = seaOf(e, 0, 1), u = inOut(c01((ms - MOOR.sail) / (MOOR.dock - MOOR.sail))), at = v[0] + (v[1] - v[0]) * u, [x, y] = along(e, at);
      steer(e, at);
      return put(e, `translate(${x.toFixed(1)} ${y.toFixed(1)})`, on ? wet(s, at) * c01(ms / MOOR.sail) * gone : 0);
    }
    case 'land': return put(e, `translate(${(v[0] * (1 - k)).toFixed(1)} ${(v[1] * (1 - k) - Math.sin(Math.PI * k) * v[2]).toFixed(1)}) rotate(${(on ? -16 * Math.sin(2 * Math.PI * k) : 0).toFixed(1)}) ${q >= 1 ? squash(((q - 1) * Number(d.dur)) / 1000, 1, 0.34) : ''}`, q > 0 ? gone : 0);
    case 'cloth': { const s = now / 1000, [a, b] = [1.5 * Math.sin(s * 7), 1.8 * Math.sin(s * 7 - 1.4)]; e.setAttribute('d', `M0 -11Q5 ${(-10 + a).toFixed(2)} 11 ${(-7.5 + b).toFixed(2)}Q5 ${(-5 + a).toFixed(2)} 0 -4Z`); return; }
    case 'flag': { const u = c01(q * 2.4), p = u < 0.7 ? 1.15 * inOut(u / 0.7) : 1.15 - 0.15 * inOut((u - 0.7) / 0.3); return put(e, `scale(${p.toFixed(3)})`, on ? gone : 0); }
  }
}
// 떨어져 닿은 것이 눌렸다 되튀는 모습: 닿은 지 s 초, z = 전체 배율, p = 눌리는 정도
const squash = (s: number, z = 1, p = 0.36) => { const a = s < 0 ? 0 : p * Math.exp(-7.5 * s) * Math.cos(19 * s); /* 닿기 전(음수)에는 그대로: exp 가 터져 보이지 않는 거대한 그림이 되면 화면이 멈춤 */ return `scale(${(z * (1 + a * 0.55)).toFixed(3)} ${(z * (1 - a)).toFixed(3)})`; };
// merge 화물선 장면의 시각 (ms, 장면 시작부터): 출항 물결(0 ~ sail), 항해(sail ~ dock), 새 칸이 솟음(rise), 하역(컨테이너 j 가 unload + j * gap 에서 fly 동안), 축하(party), 모두 흐려짐(fade ~ end)
export const MOOR = { sail: 300, dock: 3200, rise: 3150, unload: 3400, gap: 280, fly: 520, party: 4500, fade: 6000, end: 6600 };
// 한 번짜리 움직임의 속성 (t0 = 시작 시각 ms)
const once = (m: string, t0: number, at: number, dur: number, v?: (number | string)[]) => ({ 'data-m': m, 'data-t0': t0, 'data-at': at, 'data-dur': dur, 'data-v': v?.join(','), opacity: 0 });

// 그림 조각: 깃발, 등대, 돛단배, 비행기, 구름, 화물선, 상자. 구운 그림(art)은 그림 px 단위로 원점(바닥 가운데)이 0, 0 이라 PX 배율로 놓으면 칸에 맞음.
// 그림자 구름(sea-puff)은 그린 모양 (시안 단위, SEA_K 배율)
export const SeaDefs = memo(function SeaDefs({ ships }: { ships?: boolean }) { // ships = 배가 다니는 지도 (섬 지도)
  return (
    <defs>
      {ships && Object.entries(HULL).flatMap(([n, { w, h, ways }]) => Array.from({ length: ways }, (_, i) => {
        const at = { x: -w / 2, y: -h / 2, width: w, height: h }, half = (y: number) => <svg {...at} viewBox={`0 ${y} ${w} ${h}`}><image href={SHIPS[`../assets/ships/${n}_${i}.webp`]} width={w} height={h * 2} /></svg>;
        return <g key={n + i} id={`sea-${n}-${i}`}><mask id={`sea-${n}-tint-${i}`}>{half(h)}</mask>{half(0)}<rect {...at} fill="currentColor" mask={`url(#sea-${n}-tint-${i})`} /></g>;
      }))}
      <g id="sea-flag">{art('flag_head')}</g>
      <g id="sea-tag">{art('flag_tag')}</g>
      <g id="sea-light">{art('light')}</g>
      <g id="sea-boat">{art('boat')}</g>
      <radialGradient id="sea-reply"><stop stopColor="#fffbe0" /><stop offset=".35" stopColor="#fff1a8" stopOpacity=".8" /><stop offset="1" stopColor="#fff1a8" stopOpacity="0" /></radialGradient>
      <g id="sea-puff"><circle cx="-16" cy="4" r="13" /><circle cx="2" cy="-4" r="18" /><circle cx="22" cy="5" r="12" /><rect x="-28" y="4" width="62" height="13" rx="6.5" /></g>
      <g id="sea-cloud_big">{art('cloud_big')}</g>
      <g id="sea-cloud_small">{art('cloud_small')}</g>
      <g id="sea-box">{art('box')}</g>
      <g id="sea-canopy">{art('canopy')}</g>
      <g id="sea-crate">{art('crate')}</g>
    </defs>
  );
});
// 배의 몸: 이웃한 두 방향의 그림. 무엇을 얼마나 진하게 그릴지는 시계가 정함 (steer)
const Hull = ({ kind }: { kind: keyof typeof HULL }) => <g transform={`scale(${PX / SEA_K})`}><use data-hull={kind} /><use data-hull={kind} /></g>;

// 섬 아래: 그림자, 얕은 바다, 물거품 (IslandMap 의 Shallows 자리). foam = 물거품을 그림, loop = 물거품이 섬 가운데(c = [x, y, 반지름])에서 조금 커졌다 돌아오며 옅어짐
// late = 새 칸이 늦게 솟으면(ms) 그때까지 옛 둘레(d)로 둠 (early: 그 안의 path 모두). gen(자료를 읽은 회차)이 key 라 장면마다 처음부터 돎
export type Early = { d: string; ms: number; gen: number };
export const early = (late?: Early) => late && { className: 'fx-shore', style: { ['--shore' as string]: `path("${late.d}")`, ['--late' as string]: `${late.ms}ms` } };
export const shore = (d: string, i: number, foam: boolean, loop: boolean, c: number[], late?: Early) => (
  <g key={late?.gen} {...early(late)}>
    <path d={d} transform={`translate(0 ${S * 0.7})`} fill="var(--sea-shade)" stroke="var(--sea-shade)" strokeWidth={S * 1.4} strokeLinejoin="round" opacity={0.28} />
    <path d={d} fill="var(--sea-shallow)" stroke="var(--sea-shallow)" strokeWidth={S * 2.8} strokeLinejoin="round" opacity={0.55} />
    {foam && <path d={d} fill="none" stroke="var(--sea-foam)" strokeWidth={S * 1.5} strokeLinejoin="round" opacity={0.7}
      {...(loop ? { 'data-m': 'foam', 'data-p': i % 4, 'data-v': `${c[0].toFixed(1)},${c[1].toFixed(1)},${Math.min(0.12, (S * 0.4) / c[2]).toFixed(4)}` } : {})} />}
  </g>
);
// 섬 땅: 굵은 남색 외곽선과 모래 띠 (IslandMap 의 절벽, 바탕 땅 자리). data-i 는 칸 사이를 눌렀을 때 그 섬으로
export const lateBy = (ms: number) => ({ animationDelay: `${ms}ms`, animationFillMode: 'backwards' });
// late = 늦게 솟는 칸들의 둘레와 그 시각(ms): 땅도 그 칸과 함께 나타남. gen 이 key: 지난 장면의 요소를 이어 쓰면 이미 끝난 효과라 늦추지 못하고 바로 보임
// themed = worktree 테마가 있는 지도: 외곽선 대신 worktree 섬(TreeMap)과 같은 절벽. 색은 지도 칸의 변수 (themes.ts)
const EDGE: [string, number, number][] = [[INK, 0.95, 0], ['var(--sea-sand)', 0.45, 0]]; // 색, 굵기, 아래로 내린 거리 (칸 반지름의 배수)
export const DROP = 0.75; // 절벽의 높이
const CLIFF: typeof EDGE = [['var(--cliff2)', 0.6, DROP], ['var(--cliff1)', 0.6, 0.42], ['var(--sea-sand)', 0.6, 0.08]];
export const sand = (d: string, i: number, themed: boolean, late?: { d: string; ms: number; gen?: number }) => (themed ? CLIFF : EDGE).map(([col, w, dy], j) => {
  const at = { 'data-i': i, fill: col, stroke: col, strokeWidth: S * w, strokeLinejoin: 'round' as const, transform: dy ? `translate(0 ${S * dy})` : undefined };
  return <Fragment key={j}><path d={d} {...at} />{late && <path key={late.gen} d={late.d} {...at} className="fx-fade" style={lateBy(late.ms)} />}</Fragment>;
});
// 칸의 빛 반사 (ty = 지도 세로 배율: 누운 칸에서는 반사도 같이 눌림)
export const gloss = (x: number, y: number, f: number, ty: number) => (
  <path d={`M${(x - S * 0.42 * f).toFixed(1)} ${(y - S * 0.3 * f * ty).toFixed(1)}q${(S * 0.25 * f).toFixed(1)} ${(-S * 0.32 * f * ty).toFixed(1)} ${(S * 0.58 * f).toFixed(1)} ${(-S * 0.32 * f * ty).toFixed(1)}`}
    fill="none" stroke="#fff" strokeWidth={S * 0.14 * f} strokeLinecap="round" opacity={0.5} pointerEvents="none" />
);

// 안개: 원격에만 있는 commit 칸 위의 구름 뭉치 (칸 중 몇 칸만). loop = 조금 흔들림. late 에 든 칸(한 번짜리 장면)의 뭉치는 그 칸과 같이 늦게 솟음
// ponytail: 섬마다 FOG 뭉치까지 (칸이 많은 원격 섬은 고르게 건너뛰며)
const FOG = 6;
export function fog(tiles: { h: string; at: number[] }[], loop: boolean, late?: Map<string, number>) {
  if (!tiles.length) return null;
  const step = Math.max(1, Math.ceil(tiles.length / FOG));
  return (
    <g pointerEvents="none" fill="#fff" opacity={0.82}>
      {tiles.filter((_, j) => j % step === 0 || late?.has(tiles[j].h)).map(({ h, at: [x, y] }, j) => {
        const ms = late?.get(h);
        return (
          <g key={h} {...(loop ? { 'data-m': 'fog', 'data-p': j } : {})}>
            <g className={ms === undefined ? undefined : 'fx-land'} style={ms === undefined ? undefined : { animationDelay: `${ms + 150}ms` }}>
              <use href="#sea-puff" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(SEA_K * (j % 2 ? 0.26 : 0.32)).toFixed(3)})`} />
            </g>
          </g>
        );
      })}
    </g>
  );
}

// 등대 (HEAD 칸). beam = 등대 대신 그 불빛만 (등불 높이 LAMP 에서 돎): 불빛은 배와 같은 위층 svg 에 둠
// (등대와 같이 지도 svg 에 두면 돌 때마다 칸 수천 개를 다시 칠함). 둘 다 같은 자리, 같은 건너기
// HEAD 가 옮기면 옛 칸에서 새 칸으로 포물선을 그리며 폴짝 건너감 (t0 = 그린 시각, late = 그때부터 건너기 시작까지 ms, 새 칸이 솟은 뒤에. 음수면 바로 그 칸에). f = 칸 크기 배율
const LAMP = 88 * PX; // 등불 가운데: 구운 등대 그림(light.png)에서 보이는 등불 앞면이 원점보다 88px 위 (모형의 등불 중심은 지붕 앞 끝에 가려 그보다 높음)
// ask = fetch, pull 로 origin 에 묻기 시작한 시각 (0 = 묻지 않음): 그동안 불빛이 origin 쪽으로 깜빡임
export function Lighthouse({ x, y, f, name, t0: now, late, beam, ask }: { x: number; y: number; f: number; name?: string; t0: number; late: number; beam?: boolean; ask?: number }) {
  const pos = `${x},${y}`, hop = useRef<{ pos: string; v?: number[]; t0: number; late: number }>({ pos, t0: 0, late: 0 });
  if (late < 0 && hop.current.v) hop.current = { pos, t0: 0, late: 0 }; // 건너는 중에 움직임을 끄면 공중에 멈추지 않고 새 칸에
  if (hop.current.pos !== pos) {
    const [a, b] = hop.current.pos.split(',').map(Number);
    hop.current = late < 0 ? { pos, t0: 0, late: 0 } : { pos, v: [a - x, b - y, Math.min(S * 5, S * 1.5 + Math.hypot(x - a, y - b) * 0.25)], t0: now, late };
  }
  const { v, t0 } = hop.current, g = useRef<SVGGElement>(null);
  // 같은 요소를 이어 씀 (새로 붙이면 돌던 불빛이 한 걸음 동안 0도로 튐). 앞의 건너기와 v 가 같으면 React 가 transform 을 다시 적지 않으므로 여기서 떠나는 자리로
  useLayoutEffect(() => { if (v) g.current?.setAttribute('transform', `translate(${v[0]} ${v[1]})`); }, [pos]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <g data-head={name} pointerEvents="none" transform={`translate(${x} ${y})`}>
      <g ref={g} {...(v ? { 'data-m': 'hop', 'data-t0': t0, 'data-at': hop.current.late, 'data-dur': 600, 'data-v': v.join(','), transform: `translate(${v[0]} ${v[1]})` } : {})}>
        {beam
          ? <g transform={`translate(0 ${(-LAMP * f).toFixed(2)}) scale(${(SEA_K * f).toFixed(3)})`} style={{ opacity: ask ? 'calc(var(--sea-beam) * 2)' : 'var(--sea-beam)' }}><path d="M0 0L70 -22A73 73 0 0 1 70 22Z" fill="#fff2a8" data-m="spin" data-ask={ask || undefined} /></g>
          : <use href="#sea-light" transform={`scale(${(PX * f).toFixed(4)})`} />}
      </g>
    </g>
  );
}

// 한 번짜리 장면 (움직임 시안): commit = 새 칸 자리의 물결 고리와 물방울, merge = 화물선에서 컨테이너가 새 칸 자리로 날아가고 색종이,
// fetch = 원격에서 온 새 칸 자리로 낙하산 상자가 내려오고 먼지 (post 가 있으면 우편 비행기가 그 위를 지나며 떨어뜨리고 origin 쪽으로 돌아감). at = 새 칸이 솟는 ms (IslandMap 이 그 칸의 솟아오름도 같은 만큼 늦춤), from = 컨테이너가 떠나는 자리.
// 조작을 막지 않고(pointer-events 없음) 끝나면 목록에서 빠짐
// merge 에 화물선이 있으면(sail = 배가 나오는 자리) 시안 A "입항과 하역": 출항 물결, 배가 from 에 머물고, 갑판의 컨테이너 셋이 차례로 새 칸에 날아와 놓이면 색종이와 깃발(들어온 섬의 색), 끝나면 함께 흐려짐 (MOOR).
// dir = 머무는 배의 뱃머리가 보는 쪽 (화면의 방향, 갑판의 컨테이너 자리)
export type Splash = { key: string; kind: 'commit' | 'merge' | 'fetch'; x: number; y: number; at: number; from?: number[]; sail?: number[]; dir?: number[]; color?: string; post?: Post; wait?: number }; // wait = 따라가는 카메라가 먼저 가 있도록 늦추는 시간 (ms, film.ts)
const DECK = [-7, 1, 8]; // 화물선 갑판의 컨테이너 자리: 배 가운데에서 뱃머리 쪽으로 (시안 단위, 높이 5)
const deck = ([x, y]: number[], d: number) => { const n = Math.hypot(x, y / TILT) || 1; return [(x / n) * d * SEA_K, ((y / n) * d - 5) * SEA_K]; };
const STACK = [[-5.5, 3], [4.5, 3], [-0.5, -1]]; // 새 칸에 쌓이는 상자의 바닥 자리 (시안 단위, 위 상자는 아래 둘의 윗면에)
const CONFETTI = ['#ff7b6b', '#ffd23f', '#7cc7ff', '#b388f5', '#6fd053', '#fff'];
export function Splashes({ list, f }: { list: Splash[]; f: number }) {
  const [live, setLive] = useState<(Splash & { t0: number })[]>([]);
  const key = list.map((s) => s.key).join(' ');
  useEffect(() => {
    if (!list.length) return;
    const ids = new Set(list.map((s) => s.key)), t0 = performance.now();
    setLive((l) => [...l.filter((s) => !ids.has(s.key)), ...list.map((s) => ({ ...s, t0: t0 + (s.wait ?? 0) }))]);
    window.setTimeout(() => setLive((l) => l.filter((s) => !ids.has(s.key))), Math.max(...list.map((s) => (s.wait ?? 0) + (s.sail ? MOOR.end + 100 : Math.max(s.at + 1600, s.post?.ms ?? 0)))));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const k = SEA_K * f;
  return live.map((s) => (
    <g key={s.key} transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})`} pointerEvents="none" style={{ color: s.color }}>
      {s.kind === 'merge' && s.from && !s.sail && (
        <g {...once('toss', s.t0, s.at - 700, 700, [(s.from[0] - s.x).toFixed(1), (s.from[1] - s.y).toFixed(1), (46 * k).toFixed(1)])}><use href="#sea-box" transform={`scale(${(PX * f).toFixed(4)})`} /></g>
      )}
      {s.kind === 'merge' && s.from && s.sail && (
        <>
          <g transform={`translate(${(s.sail[0] - s.x).toFixed(1)} ${(s.sail[1] - s.y).toFixed(1)})`}><ellipse rx={25 * k} ry={12.5 * k} fill="none" stroke="var(--sea-foam)" strokeWidth={2.4 * k} {...once('ring', s.t0, 0, 800)} /></g>
          {DECK.map((d, j) => (
            <g key={j} transform={`translate(${(STACK[j][0] * SEA_K).toFixed(1)} ${(STACK[j][1] * SEA_K).toFixed(1)})`}>
              <g {...once('land', s.t0, MOOR.unload + j * MOOR.gap, MOOR.fly, [(s.from![0] + deck(s.dir!, d)[0] - s.x - STACK[j][0] * SEA_K).toFixed(1), (s.from![1] + deck(s.dir!, d)[1] - s.y - STACK[j][1] * SEA_K).toFixed(1), (30 * SEA_K).toFixed(1)])}>
                <use href="#sea-box" transform={`scale(${PX.toFixed(4)})`} />
              </g>
            </g>
          ))}
          {/* 깃발은 맨 위 상자(STACK[2]) 윗면에 꽂힘: 깃대 밑동(그림의 y 6)이 상자 윗면(상자 가운데 -4)에 닿게, 솟는 크기도 밑동에서 */}
          <g transform={`translate(${(STACK[2][0] * SEA_K).toFixed(1)} ${((STACK[2][1] - 4) * SEA_K).toFixed(1)})`}>
            <g {...once('flag', s.t0, MOOR.party, MOOR.end - MOOR.party)}><g transform={`translate(0 ${(-6 * SEA_K * 1.2).toFixed(2)}) scale(${(SEA_K * 1.2).toFixed(3)})`}><line y1="6" y2="-11" stroke={INK} strokeWidth="1.8" strokeLinecap="round" /><path d="M0 -11L10 -7.5L0 -4Z" fill="currentColor" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" data-m="cloth" /></g></g>
          </g>
        </>
      )}
      {s.kind === 'fetch' && (
        <>
          <g {...once('drop', s.t0, s.at - 1300, 1300, [(s.post ? 40 * s.post.k - s.post.h : -120 * k).toFixed(1), ((s.post?.k ?? PX * f) * 66).toFixed(1)])}>
            <g transform={`scale(${(s.post?.k ?? PX * f).toFixed(4)})`}><use href="#sea-canopy" /><use href="#sea-crate" /></g>
          </g>
          <g transform={`scale(${(s.post?.k ?? PX * f).toFixed(4)})`}>
            <g {...once('fold', s.t0, s.at, 950)}><use href="#sea-canopy" /></g>
            <g {...once('thud', s.t0, s.at, 1500)}><use href="#sea-crate" /></g>
          </g>
        </>
      )}
      {/* 비행기: 바다 위의 그림자, 그 위에 비행기 (떨어지는 상자보다 위) */}
      {s.post && [0.17, 1].map((o, j) => {
        const { k: z, d, r, past, h, ms } = s.post!, v = [d, r, past, j ? h : 41 * z, j ? 0 : 100 * z].map((n) => n.toFixed(1));
        return (
          <g key={o} opacity={o}><g {...once('fly', s.t0, 0, ms, v)} style={j ? undefined : { filter: 'brightness(0)' }}>
            <svg x={-CELL * z} y={-CELL * z} width={2 * CELL * z} height={2 * CELL * z} viewBox={`0 0 ${CELL} ${CELL}`}><image href={planeUrl} width={CELL * FRAMES} height={CELL} {...once('bank', s.t0, 0, ms, v)} opacity={1} /></svg>
          </g></g>
        );
      })}
      {s.kind !== 'fetch' && !s.sail && [0, 1].map((j) => (
        <ellipse key={j} rx={25 * k} ry={12.5 * k} fill="none" stroke="var(--sea-foam)" strokeWidth={2.4 * k} {...once('ring', s.t0, (s.kind === 'commit' ? 0 : s.at - 150) + j * 250, 700)} />
      ))}
      {s.kind === 'commit' && Array.from({ length: 18 }, (_, j) => {
        const a = j * 2.4, r = 19 + ((j * 7) % 15);
        return <g key={j} {...once('drip', s.t0, s.at - 40 + (j % 3) * 45, 560 + ((j * 37) % 260), [(Math.cos(a) * r * k).toFixed(1), (Math.sin(a) * r * 0.62 * k).toFixed(1), ((15 + ((j * 13) % 20)) * k).toFixed(1)])}><circle r={(0.9 + ((j * 5) % 4) * 0.42) * k} fill="var(--sea-foam)" stroke="var(--sea-shade)" strokeOpacity={0.45} strokeWidth={0.4 * k} /></g>;
      })}
      {s.kind === 'merge' && Array.from({ length: 22 }, (_, j) => (
        <g key={j} {...once('paper', s.t0, (s.sail ? MOOR.party : s.at) + (j % 4) * 40, 1900, [(Math.cos(j * 2.4) * (12 + (j * 7) % 26) * k).toFixed(1), ((26 + (j * 11) % 24) * k).toFixed(1), (j * 1.7).toFixed(1)])}>
          <rect x={-2 * k} y={-1.25 * k} width={4 * k} height={2.5 * k} rx={0.5 * k} fill={CONFETTI[j % 6]} stroke={INK} strokeOpacity={0.6} strokeWidth={0.3 * k} />
        </g>
      ))}
      {s.kind === 'fetch' && Array.from({ length: 9 }, (_, j) => (
        <g key={j} {...once('dust', s.t0, s.at, 900, [(Math.cos(j * 0.7) * (17 + (j % 3) * 4) * k).toFixed(1), (Math.sin(j * 0.7) * (9 + (j % 3) * 2) * k).toFixed(1), ((2 + (j % 2) * 3) * k).toFixed(1)])}><circle r={(3.4 + (j % 3)) * k} fill="#fff" /></g>
      ))}
    </g>
  ));
}

// 바다의 잔물결: 지도 좌표의 격자마다 hash 로 둘지와 자리를 정함 (섬이 늘어 지도가 넓어져도 옛 물결은 그 자리). 섬(pts) 둘레에는 두지 않음.
// 격자 크기는 지도 범위(box)로 정하고, 두는 범위는 가장 축소했을 때 보이는 범위 (box 가운데에서 창 비율 ar 로 넓힌 크기의 out 배): 축소해도 화면 끝까지 같은 밀도.
// 일부는 밤에 야광 (--sea-glow 는 밤 하늘에만 있음).
// ar 은 반올림한 값이라 확대, 옮기기로는 다시 만들지 않고 창 비율이 바뀔 때만
// ponytail: 지도 범위 안에서 많아야 WAVES 개 정도 (넓은 지도는 격자를 키움). 둘 범위 전체는 그 몇 배지만 범위 밖은 멈춘 그림
const WAVES = 70;
// still = 멈춘 물결만 (따로 합성되는 svg 에 두어, 움직이는 물결이 칠할 때마다 함께 다시 칠하지 않게)
export const SeaBack = memo(function SeaBack({ box, pts, ar, out: zoomOut, still: only }: { box: Box; pts: { x: number; y: number }[]; ar: number; out: number; still: boolean }) {
  const near = new Set(pts.map((p) => `${Math.floor(p.x / (S * 3))},${Math.floor(p.y / (S * 3))}`));
  const busy = (x: number, y: number) => {
    const bx = Math.floor(x / (S * 3)), by = Math.floor(y / (S * 3));
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (near.has(`${bx + a},${by + b}`)) return true;
    return false;
  };
  const [bx, by, bw, bh] = box, w = Math.max(bw, bh * ar) * zoomOut, h = Math.max(bh, bw / ar) * zoomOut, x0 = bx + bw / 2 - w / 2, y0 = by + bh / 2 - h / 2;
  const g = Math.max(S * 9, Math.sqrt((bw * bh) / (WAVES * 2.2)));
  const out = [];
  let still = '';
  for (let gx = Math.floor(x0 / g); gx * g < x0 + w; gx++) for (let gy = Math.floor(y0 / g); gy * g < y0 + h; gy++) {
    const v = Math.abs(hashOf(`${gx},${gy}`));
    if (v % 2) continue;
    const x = (gx + (v % 97) / 97) * g, y = (gy + ((v >> 7) % 89) / 89) * g;
    if (busy(x, y)) continue;
    const q = S * 0.36, d = `M${x.toFixed(0)} ${y.toFixed(0)}q${q} ${-q * 1.1} ${q * 2} 0t${q * 2} 0t${q * 2} 0`;
    // ponytail: 지도 범위(box)에서 격자 한 칸 넘게 먼 물결은 움직이지 않는 path 하나 (전부 움직이면 webview CPU 가 카툰 전체의 약 1.6배). 축소했을 때 바깥 물결만 멈춰 있음
    if (x < bx - g || x > bx + bw + g || y < by - g || y > by + bh + g) still += d;
    else out.push(<path key={`${gx},${gy}`} d={d} data-m="bob" data-p={(v % 6) * 0.75} opacity={0.5} stroke={(v >> 4) % 3 ? undefined : 'var(--sea-glow, var(--sea-foam))'} />);
  }
  return <g fill="none" stroke="var(--sea-foam)" strokeWidth={S * 0.2} strokeLinecap="round" pointerEvents="none" opacity={0.9}>{only ? still && <path d={still} opacity={0.5} /> : out}</g>;
});

// 구름과 그 그림자: 지도 위에 떠 있어 지도와 함께 옮겨지고 커짐 (지도 좌표, 크기는 칸에 맞춤). 모두 같은 바람(WIND)을 타고 왼쪽에서 오른쪽으로, 끝에서는 흩어졌다가 처음 자리에서 다시 모임.
// 떠 있는 곳 = 지도 범위(box)보다 넓은 곳 (창 전체가 바다라 옆 판의 뒤까지). 창 크기나 패널에는 매이지 않음: 여닫을 때 구름이 건너뛰지 않게. commit 이 늘어 지도가 조금 넓어져도 구름이 튀지 않게 큰 격자(G)에 맞춤.
// o = 구름의 진하기 (크게 확대하면 옅게: 구름 아래로 내려가 섬을 보는 셈. 그림자는 그대로)
// ponytail: 많아야 14개 (아주 넓은 지도는 성김)
const CLOUD = ['cloud_big', 'cloud_small']; // 흰 덩어리 (구운 그림, 그림자 구름 sea-puff 의 너비 62 에 맞춤)
const WIND = 8, G = S * 50; // 1초에 가는 지도 거리, 격자
export const SeaClouds = memo(function SeaClouds({ box: [bx, by, bw, bh], o }: { box: Box; o: number }) {
  const w = Math.max(bw, bh * 2) * 1.9, h = Math.max(bh, bw / 1.6) * 1.6, x0 = Math.floor((bx + bw / 2 - w / 2) / G) * G, y0 = Math.floor((by + bh / 2 - h / 2) / G) * G;
  const x1 = Math.ceil((bx + bw / 2 + w / 2) / G) * G, y1 = Math.ceil((by + bh / 2 + h / 2) / G) * G, sec = (x1 - x0) / WIND;
  return Array.from({ length: Math.min(14, Math.max(6, Math.round(((x1 - x0) * (y1 - y0)) / 90000))) }, (_, j) => {
    const at = (j * 0.7549 + 0.2) % 1, y = y0 + (y1 - y0) * ((j * 0.5698 + 0.1) % 1), k = 0.7 * [0.9, 1.25, 0.75, 1][j % 4];
    return (
      <g key={j} pointerEvents="none" data-m="drift" data-p={(at * sec).toFixed(1)} data-v={`${x0},${x1},${sec}`} transform={`translate(${(x0 + (x1 - x0) * at).toFixed(1)} 0)`}>
        <use href="#sea-puff" transform={`translate(${26 * k} ${(y + 46 * k).toFixed(1)}) scale(${k})`} fill="var(--sea-shade)" opacity={0.13} />
        <use href={`#sea-${CLOUD[j % 2]}`} transform={`translate(0 ${y.toFixed(1)}) scale(${((k * 62) / ART[CLOUD[j % 2]][0]).toFixed(4)})`} opacity={o} className="fx-op" />
      </g>
    );
  });
});

// 돛단배: 최근 merge 의 뱃길(d)을 들어온 섬에서 받은 섬 쪽으로 느리게 건너감 (반복). 돛 색 = 들어온 섬의 색
export function Boats({ list, f }: { list: { key: string; d: string; sea: string; color: string; len: number }[]; f: number }) {
  return list.map((b, j) => (
    <g key={b.key + b.d + b.sea} style={{ color: b.color }} pointerEvents="none" data-m="sail" data-d={b.d} data-wet={b.sea} data-p={j * 4} data-v={Math.round(Math.min(40, Math.max(14, b.len / (S * 0.9))))} opacity={0}>
      <g transform={`scale(${SEA_K * f})`}>
        <g data-m="rock" data-p={j * 0.7}>
          <path data-trail d="M-10 -6q-6 0 -11 -4M-10 6q-6 0 -11 4" fill="none" stroke="var(--sea-foam)" strokeWidth={2} strokeLinecap="round" />
          <Hull kind="boat" />
        </g>
      </g>
    </g>
  ));
}

// fetch, pull 이 끝나 origin 이 답함 (answer 가 늘 때마다): 보이는 범위의 오른쪽 위 바깥에서 불빛이 한 번 번짐. 실패하면 답이 없음
export function Reply({ answer, view: [x, y, w] }: { answer: number; view: Box }) {
  const was = useRef(answer), [on, setOn] = useState<{ x: number; y: number; r: number; t0: number } | null>(null);
  useEffect(() => {
    if (was.current === answer) return;
    was.current = answer;
    setOn({ x: x + w, y, r: w * 0.09, t0: performance.now() });
    const id = window.setTimeout(() => setOn(null), 1100);
    return () => clearTimeout(id);
  }, [answer]); // eslint-disable-line react-hooks/exhaustive-deps
  return on && <circle key={on.t0} cx={on.x} cy={on.y} r={on.r} fill="url(#sea-reply)" pointerEvents="none" {...once('reply', on.t0, 0, 1000)} />;
}

// 한 번짜리: push 의 화물선 (현재 branch 섬에서 origin 쪽 = 보이는 범위의 오른쪽 위 바깥으로), 방금 생긴 merge 의 화물선 (moor: 들어온 섬에서 받은 섬으로 뱃길을 따라 가서 바다 끝에 머묾. Splashes 와 같은 시각).
// busy 가 push 로 바뀐 순간, ships 가 바뀐 순간에 하나씩 띄우고 끝까지 감 (작업이 먼저 끝나도). 조작을 막지 않음. fetch, pull 의 비행기는 Splashes (새 commit 이 왔을 때만)
type Trip = { id: number; kind: 'ship' | 'moor'; d: string; ms: number; t0: number; color?: string; sea?: string; ports?: number[] };
let tripId = 0;
const WAKE = 56; // 화물선이 남기는 물거품의 수 (양쪽 합쳐)
export function Trips({ busy, ships, view, home, sea, f }: { busy: 'fetch' | 'pull' | 'push' | null; ships: { key: string; d: string; sea: string; color: string; ports: number[]; wait?: number }[]; view: Box; home: number[] | null; sea?: (q: number[]) => string; f: number }) {
  const [list, setList] = useState<Trip[]>([]);
  const add = (t: Omit<Trip, 'id' | 't0'>, wait = 0) => {
    const x = { ...t, id: ++tripId, t0: performance.now() + wait };
    setList((l) => [...l, x]);
    window.setTimeout(() => setList((l) => l.filter((y) => y !== x)), t.ms + 200 + wait);
  };
  const was = useRef(busy), shipKey = ships.map((s) => s.key).join(' ');
  const at = useRef({ view, home });
  at.current = { view, home };
  useEffect(() => {
    const prev = was.current;
    was.current = busy;
    if (busy !== 'push' || busy === prev) return;
    const [vx, vy, vw, vh] = at.current.view, h = at.current.home, o = [vx + vw + vw * 0.08, vy - vh * 0.08];
    const q = (a: number[], b: number[]) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}Q${((a[0] + b[0]) / 2).toFixed(1)} ${(Math.min(a[1], b[1]) - vh * 0.08).toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
    // 화물선은 HEAD 섬의 바닷가에서 나타나 화면 밖으로, 몸통이 섬 칸에 걸치는 곳에서는 보이지 않음 (sea: 같은 곡선의 몸통 구간, 비면 띄우지 않음)
    const s = h ? sea?.([...h, (h[0] + o[0]) / 2, Math.min(h[1], o[1]) - vh * 0.08, ...o]) : '';
    if (h && s !== '') add({ kind: 'ship', d: q(h, o), ms: 4200, sea: s });
  }, [busy]);
  useEffect(() => { for (const s of ships) add({ kind: 'moor', d: s.d, ms: MOOR.end, color: s.color, sea: s.sea, ports: s.ports }, s.wait); }, [shipKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const k = SEA_K * f;
  return list.map((t) => {
    const go = { ...once('trip', t.t0, 0, t.ms), 'data-d': t.d, 'data-wet': t.sea }, moor = t.kind === 'moor', from = moor ? MOOR.sail : 0, ride = moor ? MOOR.dock - MOOR.sail : t.ms;
    return (
      <g key={t.id} pointerEvents="none">
      <g opacity={0.6}>{Array.from({ length: WAKE }, (_, j) => (
        <g key={j} {...once('wake', t.t0, from, ride, [...(moor ? t.ports! : [-1, -1]), ((j >> 1) + 0.5) / (WAKE / 2), (j % 2 ? 1 : -1) * 3.6 * k])} data-d={t.d} data-wet={t.sea}><ellipse rx={(4.4 + ((j * 5) % 3)) * k} ry={(2.2 + ((j * 5) % 3) * 0.5) * k} fill="var(--sea-foam)" /></g>
      ))}</g>
      <g style={{ color: t.color ?? '#ffd23f' }} {...(t.kind === 'moor' ? { ...once('moor', t.t0, 0, t.ms, t.ports!.map((k) => k.toFixed(4))), 'data-d': t.d, 'data-wet': t.sea } : go)}>
        <g transform={`scale(${k})`}>
          <g data-m="heave" data-t0={t.t0} data-at={from} data-dur={ride}><Hull kind="cargo" /></g>
        </g>
      </g>
      </g>
    );
  });
}
