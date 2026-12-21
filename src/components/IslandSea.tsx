// 카툰 바다 보기 (지도 설정 sea): IslandMap 이 look.sea 일 때 끼워 넣는 층과 모양. 끄면 이 파일의 그림은 하나도 그리지 않음.
// 크기는 모두 지도 단위 (칸 반지름 S 에 맞춘 배율 k): 확대, 축소해도 칸과 같은 비율. 색은 지도 칸의 CSS 변수(--sea-*, styles.css 의 [data-sea])로 하늘 세 벌.
// 움직임은 모두 한 시계(useSeaClock)가 돌림: data-m(움직임 종류)이 붙은 요소의 transform, opacity 를 고른 FPS 간격으로 DOM 에 바로 씀 (React 는 다시 그리지 않음)
import { memo, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { hashOf, type Box } from '../islands';

const S = 11; // IslandMap 의 칸 반지름과 같게
export const SEA_K = S / 13; // 그림 조각(시안은 칸 반지름 13 기준)의 배율
const INK = 'var(--sea-ink)';
// 섬마다 둘레 물거품, 원격 섬의 안개가 흔들리는 섬 수의 한도
// ponytail: 섬이 이보다 많거나 칸이 ANIM(IslandMap)을 넘으면 물거품, 안개는 멈춘 그림 (큰 섬 둘레가 함께 움직이면 프레임마다 다시 칠할 곳이 지도 전체가 됨.
// 호스트 GPU 합성에서 commit 3000개 지도의 물거품만으로 webview CPU 약 1.3코어)
export const SEA_LOOP = 60;

// 시계: on 인 동안 requestAnimationFrame 하나로, fps 간격(0 = 화면 주사율마다)이 찰 때만 한 걸음. 값은 실제 시각으로 셈 (FPS 를 낮춰도 느려지지 않고 걸음만 성김).
// 요소 목록은 지도 칸 안의 요소가 늘거나 줄 때만 다시 찾음. 꺼지면(창이 쉼, 카툰 바다 끔) 고리가 멈추고 그림은 그 자리
export function useSeaClock(box: RefObject<HTMLElement | null>, fps: number, on: boolean) {
  useEffect(() => {
    if (!on) return;
    let els: Element[] | null = null, raf = 0, last = -1e9, root: HTMLElement | null = null;
    const mo = new MutationObserver(() => { els = null; });
    const gap = fps ? 1000 / fps : 0, still = matchMedia('(prefers-reduced-motion: reduce)'); // 움직임 줄이기를 켠 채 아직 다시 그리지 않았어도 멈춤
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (still.matches || (gap && now - last < gap - 2)) return;
      last = gap && now - last < gap * 2 ? last + gap : now;
      if (root !== box.current) { root = box.current; els = null; mo.disconnect(); if (root) mo.observe(root, { childList: true, subtree: true }); } // 지도 칸은 저장소를 읽은 뒤에 생김
      if (!root) return;
      els ??= [...root.querySelectorAll('[data-m]')];
      for (const e of els) step(e as SVGElement, now);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); mo.disconnect(); };
  }, [box, fps, on]);
}

// 카툰 바다의 아래층, 위층 (data-sea-over: 물결과 물거품과 금테, 구름): 지도 svg 와 따로 합성되는 svg 에 두어, 움직일 때 다시 칠하는 곳이 그 층의 그림뿐이게
// (지도 svg 하나에 두면 프레임마다 섬과 칸까지 다시 칠함). 카메라는 지도 svg 의 transform 을 그대로 따라 함 (바뀐 그 자리에서, 그리기 전에)
export function useSeaMirror(box: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const root = box.current;
    if (!on || !root) return;
    let main: SVGSVGElement | null = null;
    const copy = () => { for (const o of root.querySelectorAll<SVGSVGElement>('svg[data-sea-over]')) o.style.transform = main?.style.transform ?? ''; };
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
const outCubic = (k: number) => 1 - (1 - k) ** 3;
const wave = (t: number, sec: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / sec); // 0 → 1 → 0
const paths = new WeakMap<Element, { p: SVGPathElement; n: number }>();
const along = (e: Element, k: number) => {
  let c = paths.get(e);
  if (!c) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', e.getAttribute('data-d') ?? ''); c = { p, n: p.getTotalLength() }; paths.set(e, c); }
  const a = c.p.getPointAtLength(c.n * c01(k)), b = c.p.getPointAtLength(c.n * c01(k + 0.01));
  return [a.x, a.y, (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI];
};
// 배의 바다 구간 (data-sea = 길이 비율 k0 k1 k0 k1 ...): 배는 첫 구간의 시작에서 끝 구간의 끝까지 가고, 그 사이 섬 칸 위(구간 밖)에서는 보이지 않음. 없으면 [lo, hi] 전체
const seas = new WeakMap<Element, number[]>();
const seaOf = (e: Element, lo: number, hi: number) => {
  let s = seas.get(e);
  if (!s) { s = (e.getAttribute('data-sea') ?? `${lo} ${hi}`).split(' ').filter(Boolean).map(Number); if (!s.length) s = [lo, hi]; seas.set(e, s); }
  return s;
};
const wet = (s: number[], k: number) => { for (let j = 0; j < s.length; j += 2) if (k >= s[j] && k <= s[j + 1]) return 1; return 0; };
const put = (e: SVGElement, tf: string | null, op?: number) => {
  if (tf !== null) e.setAttribute('transform', tf);
  if (op !== undefined) e.setAttribute('opacity', op.toFixed(2));
};
// 움직임 한 걸음. 반복: data-p = 위상(초). 한 번짜리: data-t0 = 시작 시각(ms, performance.now), data-at = 늦춤(ms), data-dur = 길이(ms), 앞뒤로는 보이지 않음.
// data-v = 종류마다의 수 (쉼표)
function step(e: SVGElement, now: number) {
  const d = e.dataset, t = now / 1000 + Number(d.p ?? 0), v = (d.v ?? '').split(',').map(Number);
  switch (d.m) {
    case 'bob': { const s = wave(t, 4.5); return put(e, `translate(${(S * 0.55 * s).toFixed(2)} 0)`, 0.25 + 0.55 * s); }
    case 'foam': { const s = wave(t, 4), [x, y, a] = v; return put(e, `translate(${x} ${y}) scale(${(1 + a * s).toFixed(4)}) translate(${-x} ${-y})`, 0.7 - 0.3 * s); }
    case 'fog': return put(e, `translate(${(-3 + 7 * wave(t, 7)).toFixed(2)} 0)`);
    case 'glow': return put(e, null, 1 - 0.45 * wave(t, 2.4));
    case 'spin': return put(e, `rotate(${((t % 9) * 40).toFixed(2)})`);
    case 'drift': { const [x0, x1, sec] = v, k = (((t / sec) % 1) + 1) % 1; return put(e, `translate(${(x0 + (x1 - x0) * k).toFixed(1)} 0)`); }
    case 'rock': return put(e, `rotate(${(-5 * Math.cos((2 * Math.PI * t) / 2.4)).toFixed(2)})`);
    case 'sail': { const [sec] = v, k = (((t / sec) % 1) + 1) % 1, s = seaOf(e, 0.12, 0.88), at = s[0] + (s[s.length - 1] - s[0]) * k, [x, y] = along(e, at); return put(e, `translate(${x.toFixed(1)} ${y.toFixed(1)})`, Math.min(1, k * 20, (1 - k) * 20) * wet(s, at)); }
  }
  const q = (now - Number(d.t0) - Number(d.at ?? 0)) / Number(d.dur), on = q > 0 && q < 1, k = c01(q);
  switch (d.m) {
    case 'trip': { const s = seaOf(e, 0, 1), at = s[0] + (s[s.length - 1] - s[0]) * inOut(k), [x, y, r] = along(e, at); return put(e, `translate(${x.toFixed(1)} ${y.toFixed(1)})${v[0] ? ` rotate(${r.toFixed(1)})` : ''}`, on ? wet(s, at) : 0); }
    case 'trail': return put(e, null, on ? 0.45 * Math.min(1, k * 5, (1 - k) / 0.3) : 0);
    case 'ring': return put(e, `scale(${(0.2 + 0.8 * outCubic(k)).toFixed(3)})`, on ? Math.min(1, k * 12) * (1 - k) : 0);
    case 'out': { const s = outCubic(k); return put(e, `translate(${(v[0] * s).toFixed(1)} ${(v[1] * s - Math.sin(Math.PI * k) * v[2]).toFixed(1)}) rotate(${(240 * k).toFixed(0)})`, on ? 1 - k * k : 0); }
    case 'toss': { const s = inOut(k); return put(e, `translate(${(v[0] * (1 - s)).toFixed(1)} ${(v[1] * (1 - s) - Math.sin(Math.PI * s) * v[2]).toFixed(1)})`, on ? 1 : 0); }
    case 'drop': { const w = Math.sin(k * 7) * (1 - k); return put(e, `translate(${(w * v[1]).toFixed(1)} ${(v[0] * (1 - (k * k * 0.35 + k * 0.65))).toFixed(1)}) rotate(${(w * 9).toFixed(1)})`, on ? 1 : 0); }
    case 'shut': return put(e, null, 1 - c01((k - 0.88) / 0.12));
    case 'hop': { const s = inOut(k); return put(e, `translate(${(v[0] * (1 - s)).toFixed(1)} ${(v[1] * (1 - s) - Math.sin(Math.PI * s) * v[2]).toFixed(1)}) rotate(${(Math.sin(2 * Math.PI * s) * 10).toFixed(1)})`); }
    case 'keep': return put(e, null, on ? 1 : 0);
  }
  // merge 화물선 장면 (MOOR): moor = 배가 뱃길의 길이 비율 v[0](나오는 자리)에서 v[1](머무는 자리)까지 바다 구간을 건너 흔들리며 머묾, land = 컨테이너가 v 만큼 떨어진 갑판에서 날아와 놓임, flag = 깃발이 솟음. 모두 MOOR.fade 부터 함께 흐려짐
  const ms = now - Number(d.t0), gone = 1 - c01((ms - MOOR.fade) / (MOOR.end - MOOR.fade));
  switch (d.m) {
    case 'moor': {
      const s = seaOf(e, 0, 1), u = inOut(c01((ms - MOOR.sail) / (MOOR.dock - MOOR.sail))), at = v[0] + (v[1] - v[0]) * u, [x, y] = along(e, at);
      return put(e, `translate(${x.toFixed(1)} ${(y + (u >= 1 ? Math.sin(ms / 260) * 0.7 : 0)).toFixed(1)})`, on ? wet(s, at) * c01(ms / MOOR.sail) * gone : 0);
    }
    case 'land': { const s = inOut(k); return put(e, `translate(${(v[0] * (1 - s)).toFixed(1)} ${(v[1] * (1 - s) - Math.sin(Math.PI * s) * v[2]).toFixed(1)})`, q > 0 ? gone : 0); }
    case 'flag': { const u = c01(q * 2.4), p = u < 0.7 ? 1.15 * inOut(u / 0.7) : 1.15 - 0.15 * inOut((u - 0.7) / 0.3); return put(e, `scale(${p.toFixed(3)})`, on ? gone : 0); }
  }
}
// merge 화물선 장면의 시각 (ms, 장면 시작부터): 출항 물결(0 ~ sail), 항해(sail ~ dock), 새 칸이 솟음(rise), 하역(컨테이너 j 가 unload + j * gap 에서 fly 동안), 축하(party), 모두 흐려짐(fade ~ end)
export const MOOR = { sail: 300, dock: 3200, rise: 3150, unload: 3400, gap: 280, fly: 520, party: 4480, fade: 4700, end: 5300 };
// 한 번짜리 움직임의 속성 (t0 = 시작 시각 ms)
const once = (m: string, t0: number, at: number, dur: number, v?: (number | string)[]) => ({ 'data-m': m, 'data-t0': t0, 'data-at': at, 'data-dur': dur, 'data-v': v?.join(','), opacity: 0 });

// 그림 조각: 나무, 집, 산, 깃발, 등대, 돛단배, 비행기, 구름, 화물선
export function SeaDefs() {
  const ln = { stroke: INK, strokeWidth: 1.5, strokeLinejoin: 'round' as const };
  return (
    <defs>
      <g id="sea-tree"><rect x="-1.5" y="-2" width="3" height="8" rx="1.5" fill="#9a6b3f" /><circle cy="-6" r="6.5" fill="#2f9e5b" {...ln} /><circle cx="-2" cy="-8" r="2" fill="#8be79a" /></g>
      <g id="sea-house"><rect x="-5" y="-4" width="10" height="8" rx="1.5" fill="#fff6e6" {...ln} /><path d="M-7 -4L0 -11L7 -4Z" fill="#ff7b6b" {...ln} /><rect x="-1.5" y="0" width="3" height="4" fill="#9a6b3f" /></g>
      <g id="sea-mount"><path d="M-13 7L-2 -12L4 -2L7 -7L14 7Z" fill="#b9a58c" {...ln} /><path d="M-5.5 -6L-2 -12L1.2 -6.6L-2 -4.5Z" fill="#fff" /></g>
      <g id="sea-flag"><line y1="6" y2="-11" stroke={INK} strokeWidth="1.8" strokeLinecap="round" /><path d="M0 -11L10 -7.5L0 -4Z" fill="#ffd23f" {...ln} /></g>
      <g id="sea-pennant"><line y1="6" y2="-11" stroke={INK} strokeWidth="1.8" strokeLinecap="round" /><path d="M0 -11L10 -7.5L0 -4Z" fill="currentColor" {...ln} /></g>
      <g id="sea-tag"><line y1="6" y2="-11" stroke={INK} strokeWidth="1.8" strokeLinecap="round" /><path d="M0 -11L-10 -7.5L0 -4Z" fill="#3ec9d6" {...ln} /></g>
      <g id="sea-light"><path d="M-4.5 8L-3 -8H3L4.5 8Z" fill="#fff" {...ln} /><path d="M-3.6 -2H3.6L3.9 2H-3.9Z" fill="#ff6b5e" /><rect x="-4" y="-13" width="8" height="5" rx="1" fill="#ffe36b" {...ln} /><path d="M-5.5 -13L0 -18L5.5 -13Z" fill="#ff6b5e" {...ln} /></g>
      <g id="sea-boat"><path d="M-11 2H11L7 8H-7Z" fill="#c9773f" {...ln} /><line y1="2" y2="-14" stroke={INK} strokeWidth="1.6" strokeLinecap="round" /><path d="M1.6 -13L10.5 0H1.6Z" fill="currentColor" {...ln} /><path d="M-1.6 -10L-8 0H-1.6Z" fill="#fff" {...ln} /></g>
      <g id="sea-plane"><path d="M-1 -3L-7 -15H-1.5L6 -3ZM-1 3L-7 15H-1.5L6 3Z" fill="#ff7b6b" {...ln} /><path d="M-10 -3L-13.5 -8.5H-10L-7 -3ZM-10 3L-13.5 8.5H-10L-7 3Z" fill="#ff7b6b" {...ln} /><path d="M-12 0Q-12 -3.5 -6 -3.5H8Q14.5 -3.5 14.5 0Q14.5 3.5 8 3.5H-6Q-12 3.5 -12 0Z" fill="#fff" {...ln} /><circle cx="9.5" r="1.7" fill="#7cc7ff" /></g>
      <g id="sea-puff"><circle cx="-16" cy="4" r="13" /><circle cx="2" cy="-4" r="18" /><circle cx="22" cy="5" r="12" /><rect x="-28" y="4" width="62" height="13" rx="6.5" /></g>
      <g id="sea-hull">
        <path d="M-27 -2H29L22 10H-22Z" fill="#3f5f86" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M-23.5 5.5H24.5" stroke="#ff7b6b" strokeWidth="3" strokeLinecap="round" />
        <rect x="-24" y="-14" width="10" height="12" rx="1.5" fill="#fff" {...ln} />
        <rect x="-21.5" y="-11.5" width="5" height="3" rx="1" fill="#7cc7ff" />
        <rect x="-21" y="-20" width="4.5" height="6" rx="1" fill="#ff7b6b" {...ln} />
      </g>
      <g id="sea-cargo">
        <use href="#sea-hull" />
        <rect x="-11" y="-10" width="10" height="8" rx="1" fill="currentColor" {...ln} />
        <rect x="0" y="-10" width="10" height="8" rx="1" fill="#ffd23f" {...ln} />
        <rect x="11" y="-10" width="10" height="8" rx="1" fill="currentColor" {...ln} />
        <rect x="-5.5" y="-18" width="10" height="8" rx="1" fill="#7cc7ff" {...ln} />
        <rect x="5.5" y="-18" width="10" height="8" rx="1" fill="currentColor" {...ln} />
      </g>
      <g id="sea-box"><rect x="-5" y="-4" width="10" height="8" rx="1" fill="currentColor" {...ln} /><path d="M-5 0H5" stroke={INK} strokeWidth="1" opacity="0.5" /></g>
      <g id="sea-canopy"><path d="M-12 -16A12 11 0 0 1 12 -16Q6 -19.5 0 -16Q-6 -19.5 -12 -16Z" fill="#ff7b6b" {...ln} /><path d="M-12 -16L-4 -4M12 -16L4 -4M0 -16V-4" stroke={INK} strokeWidth="1" fill="none" /></g>
      <g id="sea-crate"><rect x="-5.5" y="-4.5" width="11" height="9" rx="1.2" fill="#e0a55e" {...ln} /><path d="M-5.5 0H5.5M0 -4.5V4.5" stroke={INK} strokeWidth="1" opacity="0.55" /></g>
    </defs>
  );
}

// 섬 아래: 그림자, 얕은 바다, 물거품 (IslandMap 의 Shallows 자리). foam = 물거품을 그림, loop = 물거품이 섬 가운데(c = [x, y, 반지름])에서 조금 커졌다 돌아오며 옅어짐
export const shore = (d: string, i: number, foam: boolean, loop: boolean, c: number[]) => (
  <>
    <path d={d} transform={`translate(0 ${S * 0.7})`} fill="var(--sea-shade)" stroke="var(--sea-shade)" strokeWidth={S * 1.4} strokeLinejoin="round" opacity={0.28} />
    <path d={d} fill="var(--sea-shallow)" stroke="var(--sea-shallow)" strokeWidth={S * 2.8} strokeLinejoin="round" opacity={0.55} />
    {foam && <path d={d} fill="none" stroke="var(--sea-foam)" strokeWidth={S * 1.5} strokeLinejoin="round" opacity={0.7}
      {...(loop ? { 'data-m': 'foam', 'data-p': i % 4, 'data-v': `${c[0].toFixed(1)},${c[1].toFixed(1)},${Math.min(0.12, (S * 0.4) / c[2]).toFixed(4)}` } : {})} />}
  </>
);
// 섬 땅: 굵은 남색 외곽선과 모래 띠 (IslandMap 의 절벽, 바탕 땅 자리). data-i 는 칸 사이를 눌렀을 때 그 섬으로
export const sand = (d: string, i: number) => (
  <>
    <path d={d} data-i={i} fill={INK} stroke={INK} strokeWidth={S * 0.95} strokeLinejoin="round" />
    <path d={d} data-i={i} fill="var(--sea-sand)" stroke="var(--sea-sand)" strokeWidth={S * 0.45} strokeLinejoin="round" />
  </>
);
// 칸의 빛 반사
export const gloss = (x: number, y: number, f: number) => (
  <path d={`M${(x - S * 0.42 * f).toFixed(1)} ${(y - S * 0.3 * f).toFixed(1)}q${(S * 0.25 * f).toFixed(1)} ${(-S * 0.32 * f).toFixed(1)} ${(S * 0.58 * f).toFixed(1)} ${(-S * 0.32 * f).toFixed(1)}`}
    fill="none" stroke="#fff" strokeWidth={S * 0.14 * f} strokeLinecap="round" opacity={0.5} pointerEvents="none" />
);

// 섬 위 장식 (나무, 집, 산): commit hash 로 칸과 종류를 정함 (다시 읽어도, 새 commit 이 생겨도 옛 장식은 그 자리). 오래된 commit 부터 골라
// commit 이 많은 섬일수록 늘어남. 바닷가(최근 3칸), skip(HEAD 칸, 깃발 칸)에는 두지 않음. 산은 큰 섬에만
// ponytail: 섬마다 DECOR 개까지
const DECOR = 14;
export function decor(commits: string[], pts: number[][], skip: Set<string>, f: number) {
  const out = [];
  for (let j = 0; j < commits.length - 3 && out.length < DECOR; j++) {
    const h = commits[j], v = Math.abs(hashOf(h));
    if (v % 4 || skip.has(h)) continue;
    const kind = commits.length >= 24 && v % 9 === 0 ? 'mount' : (v >> 3) % 3 ? 'tree' : 'house';
    const [x, y] = pts[j];
    out.push(<use key={h} href={`#sea-${kind}`} transform={`translate(${x.toFixed(1)} ${(y - S * 0.2).toFixed(1)}) scale(${(SEA_K * f * (kind === 'mount' ? 0.8 : 0.85)).toFixed(3)})`} />);
  }
  return out.length ? <g pointerEvents="none">{out}</g> : null;
}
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

// 등대 (HEAD 칸): beam = 불빛, spin = 불빛이 돎.
// ponytail: 칸이 ANIM 을 넘는 지도에서는 불빛이 멈춤 (등대는 지도 svg 안에 있어, 돌 때마다 칸 수천 개가 든 svg 를 다시 칠함)
// HEAD 가 옮기면 옛 칸에서 새 칸으로 포물선을 그리며 폴짝 건너감 (late = 건너기 시작까지 ms, 새 칸이 솟은 뒤에. 음수면 바로 그 칸에). f = 칸 크기 배율
export function Lighthouse({ x, y, f, name, late, beam, spin }: { x: number; y: number; f: number; name: string; late: number; beam: boolean; spin: boolean }) {
  const pos = `${x},${y}`, hop = useRef<{ pos: string; v?: number[]; t0: number; late: number }>({ pos, t0: 0, late: 0 });
  if (hop.current.pos !== pos) {
    const [a, b] = hop.current.pos.split(',').map(Number);
    hop.current = late < 0 ? { pos, t0: 0, late: 0 } : { pos, v: [a - x, b - y, Math.min(S * 5, S * 1.5 + Math.hypot(x - a, y - b) * 0.25)], t0: performance.now(), late };
  }
  const { v, t0 } = hop.current;
  return (
    <g data-head={name} pointerEvents="none" transform={`translate(${x} ${y - S * 0.25 * f})`}>
      <g key={pos} {...(v ? { 'data-m': 'hop', 'data-t0': t0, 'data-at': hop.current.late, 'data-dur': 600, 'data-v': v.join(','), transform: `translate(${v[0]} ${v[1]})` } : {})}>
        <g transform={`scale(${(SEA_K * f).toFixed(3)})`}>
          {beam && <g transform="translate(0 -10)"><path d="M0 0L70 -22A73 73 0 0 1 70 22Z" fill="#fff2a8" style={{ opacity: 'var(--sea-beam)' }} data-m={spin ? 'spin' : undefined} /></g>}
          <use href="#sea-light" />
        </g>
      </g>
    </g>
  );
}

// 한 번짜리 장면 (움직임 시안): commit = 새 칸 자리의 물결 고리와 물방울, merge = 화물선에서 컨테이너가 새 칸 자리로 날아가고 색종이,
// fetch = 원격 섬의 새 칸 자리로 낙하산 상자가 내려오고 먼지. at = 새 칸이 솟는 ms (IslandMap 이 그 칸의 솟아오름도 같은 만큼 늦춤), from = 컨테이너가 떠나는 자리.
// 조작을 막지 않고(pointer-events 없음) 끝나면 목록에서 빠짐
// merge 에 화물선이 있으면(sail = 배가 나오는 자리) 시안 A "입항과 하역": 출항 물결, 배가 from 에 머물고, 갑판의 컨테이너 셋이 차례로 새 칸에 날아와 놓이면 색종이와 깃발(들어온 섬의 색), 끝나면 함께 흐려짐 (MOOR).
// back = 배가 왼쪽을 봄 (갑판의 컨테이너 자리도 뒤집힘)
export type Splash = { key: string; kind: 'commit' | 'merge' | 'fetch'; x: number; y: number; at: number; from?: number[]; sail?: number[]; back?: boolean; color?: string };
const DECK = [-6, 5, 16]; // 화물선(sea-hull) 갑판의 컨테이너 x (배 그림 좌표, y = -6)
const STACK = [[-8, 5], [3.5, 5], [-2.5, -5]]; // 새 칸에 쌓이는 자리 (그림 좌표)
const CONFETTI = ['#ff7b6b', '#ffd23f', '#7cc7ff', '#b388f5', '#6fd053', '#fff'];
export function Splashes({ list, f }: { list: Splash[]; f: number }) {
  const [live, setLive] = useState<(Splash & { t0: number })[]>([]);
  const key = list.map((s) => s.key).join(' ');
  useEffect(() => {
    if (!list.length) return;
    const ids = new Set(list.map((s) => s.key)), t0 = performance.now();
    setLive((l) => [...l.filter((s) => !ids.has(s.key)), ...list.map((s) => ({ ...s, t0 }))]);
    window.setTimeout(() => setLive((l) => l.filter((s) => !ids.has(s.key))), Math.max(...list.map((s) => (s.sail ? MOOR.end + 100 : s.at + 1600))));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const k = SEA_K * f;
  // 사방으로 튀는 조각 n 개 (반지름 r, 위로 up 만큼 솟았다 떨어짐)
  const burst = (t0: number, at: number, n: number, r: number, up: number, piece: (j: number) => ReactNode) => Array.from({ length: n }, (_, j) => {
    const a = (j / n) * Math.PI * 2 + 0.4;
    return <g key={j} {...once('out', t0, at, 800, [(Math.cos(a) * r * k).toFixed(1), (Math.sin(a) * r * 0.55 * k).toFixed(1), (up * k).toFixed(1)])}>{piece(j)}</g>;
  });
  return live.map((s) => (
    <g key={s.key} transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})`} pointerEvents="none" style={{ color: s.color }}>
      {s.kind === 'merge' && s.from && !s.sail && (
        <g {...once('toss', s.t0, s.at - 700, 700, [(s.from[0] - s.x).toFixed(1), (s.from[1] - s.y).toFixed(1), (46 * k).toFixed(1)])}><use href="#sea-box" transform={`scale(${(k * 1.3).toFixed(3)})`} /></g>
      )}
      {s.kind === 'merge' && s.from && s.sail && (
        <>
          <g transform={`translate(${(s.sail[0] - s.x).toFixed(1)} ${(s.sail[1] - s.y).toFixed(1)})`}><ellipse rx={25 * k} ry={12.5 * k} fill="none" stroke="var(--sea-foam)" strokeWidth={2.4 * k} {...once('ring', s.t0, 0, 800)} /></g>
          {DECK.map((dx, j) => (
            <g key={j} transform={`translate(${(STACK[j][0] * SEA_K).toFixed(1)} ${(STACK[j][1] * SEA_K).toFixed(1)})`}>
              <g {...once('land', s.t0, MOOR.unload + j * MOOR.gap, MOOR.fly, [(s.from![0] + (s.back ? -dx : dx) * SEA_K - s.x - STACK[j][0] * SEA_K).toFixed(1), (s.from![1] - 6 * SEA_K - s.y - STACK[j][1] * SEA_K).toFixed(1), (30 * SEA_K).toFixed(1)])}>
                <use href="#sea-box" transform={`scale(${SEA_K.toFixed(3)})`} />
              </g>
            </g>
          ))}
          {/* 깃발은 맨 위 상자(STACK[2]) 윗면에 꽂힘: 깃대 밑동(그림의 y 6)이 상자 윗면(상자 가운데 -4)에 닿게, 솟는 크기도 밑동에서 */}
          <g transform={`translate(${(STACK[2][0] * SEA_K).toFixed(1)} ${((STACK[2][1] - 4) * SEA_K).toFixed(1)})`}>
            <g {...once('flag', s.t0, MOOR.party, MOOR.end - MOOR.party)}><use href="#sea-pennant" transform={`translate(0 ${(-6 * SEA_K * 1.2).toFixed(2)}) scale(${(SEA_K * 1.2).toFixed(3)})`} /></g>
          </g>
        </>
      )}
      {s.kind === 'fetch' && (
        <g {...once('drop', s.t0, s.at - 1300, 1300, [(-120 * k).toFixed(1), (6 * k).toFixed(1)])}>
          <g transform={`scale(${(k * 1.2).toFixed(3)})`}><use href="#sea-canopy" {...once('shut', s.t0, s.at - 1300, 1300)} opacity={1} /><use href="#sea-crate" /></g>
        </g>
      )}
      {s.kind !== 'fetch' && !s.sail && [0, 1].map((j) => (
        <ellipse key={j} rx={25 * k} ry={12.5 * k} fill="none" stroke="var(--sea-foam)" strokeWidth={2.4 * k} {...once('ring', s.t0, (s.kind === 'commit' ? 0 : s.at - 150) + j * 250, 700)} />
      ))}
      {s.kind === 'commit' && burst(s.t0, s.at, 7, 30, 16, () => <circle r={2.6 * k} fill="var(--sea-foam)" stroke={INK} strokeWidth={0.8 * k} />)}
      {s.kind === 'merge' && burst(s.t0, s.sail ? MOOR.party : s.at, 10, 40, 26, (j) => <rect x={-3 * k} y={-2 * k} width={6 * k} height={4 * k} rx={k} fill={CONFETTI[j % 6]} stroke={INK} strokeWidth={0.7 * k} />)}
      {s.kind === 'fetch' && burst(s.t0, s.at, 5, 20, 6, () => <circle r={4.5 * k} fill="#fff" />)}
    </g>
  ));
}

// 바다의 잔물결: 지도 좌표의 격자마다 hash 로 둘지와 자리를 정함 (섬이 늘어 지도가 넓어져도 옛 물결은 그 자리). 섬(pts) 둘레에는 두지 않음.
// 격자 크기는 지도 범위(box)로 정하고, 두는 범위는 가장 축소했을 때 보이는 범위 (box 가운데에서 창 비율 ar 로 넓힌 크기의 out 배): 축소해도 화면 끝까지 같은 밀도.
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
    else out.push(<path key={`${gx},${gy}`} d={d} data-m="bob" data-p={(v % 6) * 0.75} opacity={0.5} />);
  }
  return <g fill="none" stroke="var(--sea-foam)" strokeWidth={S * 0.2} strokeLinecap="round" pointerEvents="none" opacity={0.9}>{only ? still && <path d={still} opacity={0.5} /> : out}</g>;
});

// 구름과 그 그림자: 하늘 층이라 지도 좌표가 아니라 지도 칸의 화면 px 로 그림 (w, h = 지도 칸 크기, 지도와 함께 움직이지 않음).
// 확대, 옮기기와 상관없이 늘 지도 칸 왼쪽 밖에서 들어와 오른쪽 밖으로 나가고 크기가 같음 (네 개, 높이와 빠르기는 고정). 섬과 이름표를 오래 가리지 않게 작고 조금 비침
export const SeaClouds = memo(function SeaClouds({ w, h }: { w: number; h: number }) {
  const k = Math.min(0.9, Math.max(0.3, Math.min(w, h) / 1000)); // 고치기 전 전체 보기의 크기 (960x515 창에서 구름 16~27px)
  return (
    <svg className="pointer-events-none absolute inset-0 size-full will-change-transform">
      {[[0.12, 0.9, 96, 30], [0.42, 1.25, 128, 84], [0.7, 0.75, 110, 8], [0.9, 1, 140, 118]].map(([fy, s, dur, p], j) => {
        const a = -(34 * s + 26) * k - 4, b = w + 29 * k * s + 4; // 구름(-29..34)과 오른쪽으로 밀린 그림자가 다 가려지는 자리
        return (
          <g key={j} data-m="drift" data-p={p} data-v={`${a.toFixed(1)},${b.toFixed(1)},${dur}`} transform={`translate(${a.toFixed(1)} 0)`}>
            <use href="#sea-puff" transform={`translate(${26 * k} ${h * fy + 46 * k}) scale(${k * s})`} fill="var(--sea-shade)" opacity={0.13} />
            <use href="#sea-puff" transform={`translate(0 ${h * fy}) scale(${k * s})`} fill="#fff" stroke={INK} strokeWidth={1.6} opacity={0.8} />
          </g>
        );
      })}
    </svg>
  );
});

// 돛단배: 최근 merge 의 뱃길(d)을 들어온 섬에서 받은 섬 쪽으로 느리게 건너감 (반복). 돛 색 = 들어온 섬의 색. back = 왼쪽으로 가는 길 (배를 뒤집음)
export function Boats({ list, f }: { list: { key: string; d: string; sea: string; color: string; back: boolean; len: number }[]; f: number }) {
  return list.map((b, j) => (
    <g key={b.key + b.d} style={{ color: b.color }} pointerEvents="none" data-m="sail" data-d={b.d} data-sea={b.sea} data-p={j * 4} data-v={Math.round(Math.min(40, Math.max(14, b.len / (S * 0.9))))} opacity={0}>
      <g transform={`scale(${(b.back ? -1 : 1) * SEA_K * f} ${SEA_K * f})`}>
        <g data-m="rock" data-p={j * 0.7}>
          <path d="M-22 9q4 -3 8 0t8 0" fill="none" stroke="var(--sea-foam)" strokeWidth={2} strokeLinecap="round" />
          <use href="#sea-boat" />
        </g>
      </g>
    </g>
  ));
}

// 한 번짜리: fetch, pull 의 비행기 (origin 쪽 = 보이는 범위의 오른쪽 위 바깥에서 옴. fetch 는 지도를 가로질러 지나가고 pull 은 현재 branch 섬 위에서 끝남),
// push 의 화물선 (현재 branch 섬에서 origin 쪽으로), 방금 생긴 merge 의 화물선 (moor: 들어온 섬에서 받은 섬으로 뱃길을 따라 가서 바다 끝에 머묾, 갑판의 컨테이너는 하역 차례에 사라짐. Splashes 와 같은 시각).
// busy 가 켜진 순간, ships 가 바뀐 순간에 하나씩 띄우고 끝까지 감 (작업이 먼저 끝나도). 조작을 막지 않음
type Trip = { id: number; kind: 'plane' | 'ship' | 'moor'; d: string; ms: number; t0: number; color?: string; back?: boolean; sea?: string; ports?: number[] };
let tripId = 0;
export function Trips({ busy, ships, view, home, sea, f }: { busy: 'fetch' | 'pull' | 'push' | null; ships: { key: string; d: string; sea: string; color: string; back: boolean; ports: number[] }[]; view: Box; home: number[] | null; sea?: (q: number[]) => string; f: number }) {
  const [list, setList] = useState<Trip[]>([]);
  const add = (t: Omit<Trip, 'id' | 't0'>) => {
    const x = { ...t, id: ++tripId, t0: performance.now() };
    setList((l) => [...l, x]);
    window.setTimeout(() => setList((l) => l.filter((y) => y !== x)), t.ms + 200);
  };
  const was = useRef(busy), shipKey = ships.map((s) => s.key).join(' ');
  const at = useRef({ view, home });
  at.current = { view, home };
  useEffect(() => {
    const prev = was.current;
    was.current = busy;
    if (!busy || busy === prev) return;
    const [vx, vy, vw, vh] = at.current.view, h = at.current.home, o = [vx + vw + vw * 0.08, vy - vh * 0.08];
    const q = (a: number[], b: number[]) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}Q${((a[0] + b[0]) / 2).toFixed(1)} ${(Math.min(a[1], b[1]) - vh * 0.08).toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
    // push 화물선은 HEAD 섬의 바닷가에서 나타나 화면 밖으로, 몸통이 섬 칸에 걸치는 곳에서는 보이지 않음 (sea: 같은 곡선의 몸통 구간, 비면 띄우지 않음)
    if (busy === 'push') { const s = h ? sea?.([...h, (h[0] + o[0]) / 2, Math.min(h[1], o[1]) - vh * 0.08, ...o]) : ''; if (h && s !== '') add({ kind: 'ship', d: q(h, o), ms: 4200, sea: s }); return; }
    const end = busy === 'pull' && h ? [h[0], h[1] - S * 2] : [vx - vw * 0.08, vy + vh * 0.62];
    add({ kind: 'plane', d: q(o, end), ms: busy === 'pull' ? 3200 : 4200 });
  }, [busy]);
  useEffect(() => { for (const s of ships) add({ kind: 'moor', d: s.d, ms: MOOR.end, color: s.color, back: s.back, sea: s.sea, ports: s.ports }); }, [shipKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const k = SEA_K * f;
  return list.map((t) => {
    const go = (turn: boolean) => ({ ...once('trip', t.t0, 0, t.ms, [turn ? 1 : 0]), 'data-d': t.d, 'data-sea': t.sea });
    return t.kind === 'plane' ? (
      <g key={t.id} pointerEvents="none">
        <path d={t.d} fill="none" stroke="#fff" strokeWidth={S * 0.2} strokeDasharray={`${S * 0.25} ${S}`} strokeLinecap="round" {...once('trail', t.t0, 0, t.ms)} />
        <g transform={`translate(${S * 1.2} ${S * 2.4})`} opacity={0.16}><g {...go(true)}><use href="#sea-plane" transform={`scale(${k * 1.3})`} style={{ filter: 'brightness(0)' }} /></g></g>
        <g {...go(true)}><use href="#sea-plane" transform={`scale(${k * 1.3})`} /></g>
      </g>
    ) : (
      <g key={t.id} pointerEvents="none" style={{ color: t.color ?? '#ffd23f' }} {...(t.kind === 'moor' ? { ...once('moor', t.t0, 0, t.ms, t.ports!.map((k) => k.toFixed(4))), 'data-d': t.d, 'data-sea': t.sea } : go(false))}>
        <g transform={`scale(${(t.back ? -1 : 1) * k} ${k})`}>
          <path d="M-52 10q5 -4 10 0t10 0" fill="none" stroke="var(--sea-foam)" strokeWidth={2.2} strokeLinecap="round" />
          {t.kind === 'moor'
            ? <><use href="#sea-hull" />{DECK.map((x, j) => <use key={j} href="#sea-box" x={x} y={-6} {...once('keep', t.t0, 0, MOOR.unload + j * MOOR.gap)} />)}</>
            : <use href="#sea-cargo" />}
        </g>
      </g>
    );
  });
}
