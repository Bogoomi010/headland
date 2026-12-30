// 화면 종류(심플, 노멀). 값은 Rust 가 앱 설정 폴더의 파일에 보관 (창이 뜨기 전에 창 크기를 맞추려고), 여기서는 현재 값과 구독만
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { lsGet, lsSet } from './git';
import { lookFrom } from '../islands';

let simple = true; // 고른 적이 없으면 심플
/** 탐색기 창의 어느 쪽에 붙어 있는지 ('' 이면 붙어 있지 않음). 좌우는 세로 패널, 위아래는 가로 띠 */
export type DockSide = '' | 'left' | 'right' | 'top' | 'bottom';
let dock: DockSide = ''; // Rust 의 dock.rs 가 알림
const subs = new Set<() => void>();

export const isSimple = () => simple;
/** 그릴 화면: 탐색기 창에 붙어 있는 동안은 좁은 폭에 맞는 심플 화면 (설정값은 그대로 둠) */
export const showSimple = () => simple || dock !== '';
export const dockSide = () => dock;
export const subscribeUi = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/**
 * 설정 "기존 히스토리"(가운데 보기): 창 가운데에 섬 지도(기본)와 히스토리 중 무엇을 그릴지. ga.center 에 두고, 바꾸면 subscribeUi 로 바로 알림.
 * 히스토리를 고른 적이 있으면 그대로 히스토리, 고른 적이 없거나 없어진 폴더 지도('folder')면 섬 지도.
 * 예전에 지도 안에서 고르던 종류(ga.map.mode)는 지도를 여는 버튼과 함께 없어져 지움
 */
export type CenterView = 'history' | 'island';
let center: CenterView = lsGet('ga.center') === 'history' ? 'history' : 'island';
try { localStorage.removeItem('ga.map.mode'); } catch { /* 저장소를 못 쓰는 환경 */ }
export const centerView = () => center;
/** 설정 "심플 섬" (ga.isle.plain, 기본 꺼짐): 섬 지도를 카툰 바다 대신 예전 단순한 지도(평평한 칸)로 그리고, 창도 종이 판 없이 기본 화면으로 */
let plain = lsGet('ga.isle.plain') === '1';
export const plainIsle = () => plain;
/** 섬 모드: 카툰 섬 지도를 보는 동안 <html data-isle> (isle.css 의 종이 판). data-sky = 창 바탕의 하늘 (지도 설정의 하늘). 켜고 끌 때와 지도 설정을 바꿀 때 부름 */
export function paintIsle() {
  const d = document.documentElement.dataset;
  if (center === 'island' && !plain) { d.isle = ''; d.sky = lookFrom(lsGet('ga.map.look')).sky; } else { delete d.isle; delete d.sky; }
}
paintIsle();
export function setCenterView(v: CenterView) {
  center = v;
  lsSet('ga.center', v);
  paintIsle();
  subs.forEach((f) => f());
}
export function setPlainIsle(v: boolean) {
  plain = v;
  lsSet('ga.isle.plain', v ? '1' : '0');
  paintIsle();
  subs.forEach((f) => f());
}

/**
 * 설정 "절전 모드" (ga.motion.rest, 기본 꺼짐). awake(): 계속 도는 움직임(섬 지도의 시계와 현재 테두리, 장식 애니메이션)을 돌려도 되는지.
 * 창이 숨으면(최소화) 늘 멈추고, 켜 두면 포커스를 잃은 동안도 멈춤. 멈춘 동안은 <html> 의 still-motion 클래스로 장식 CSS 애니메이션도 세움 (styles.css)
 */
let rest = lsGet('ga.motion.rest') === '1';
let awakeNow = true;
const syncAwake = () => {
  const a = !document.hidden && (!rest || document.hasFocus());
  document.documentElement.classList.toggle('still-motion', !a);
  if (a !== awakeNow) { awakeNow = a; subs.forEach((f) => f()); }
};
addEventListener('focus', syncAwake);
addEventListener('blur', syncAwake);
document.addEventListener('visibilitychange', syncAwake);
syncAwake();
export const awake = () => awakeNow;
export const restOn = () => rest;
export function setRest(v: boolean) {
  rest = v;
  lsSet('ga.motion.rest', v ? '1' : '0');
  subs.forEach((f) => f());
  syncAwake();
}

/**
 * 설정 "움직임" (ga.motion). calm(): 화면의 움직임을 모두 끔 (여닫는 효과, 미끄러짐, 섬 지도의 바다). 고른 적이 없으면 Windows 의 "애니메이션 효과" 설정을 따르고, 고르면 고른 대로.
 * 끈 동안은 <html> 의 calm 클래스로 CSS 의 움직임도 끔 (styles.css)
 */
let motion = lsGet('ga.motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => (motion ? motion === 'off' : reduced.matches);
/** 스크롤해 보여 주는 움직임 (움직임을 끄면 바로) */
export const glide = (): ScrollBehavior => (calm() ? 'auto' : 'smooth');
/** 펼친 목록의 현재 줄(저장소, branch)을 보이는 곳으로: 목록이 길어도 펼치자마자 보이게 */
export const inSight = (e: Element | null) => e?.scrollIntoView({ block: 'nearest' });
const syncCalm = () => { document.documentElement.classList.toggle('calm', calm()); subs.forEach((f) => f()); };
reduced.addEventListener('change', syncCalm);
syncCalm();
export function setMotion(on: boolean) {
  motion = on ? 'on' : 'off';
  lsSet('ga.motion', motion);
  syncCalm();
}

/** 앱을 그리기 전에 한 번 */
export async function loadUi() {
  try {
    simple = (await invoke<string>('ui_mode')) !== 'normal';
    listen<DockSide>('dock', (e) => { dock = e.payload; subs.forEach((f) => f()); });
  } catch { /* 브라우저 미리보기: 기본값 */ }
}

/** 설정 메뉴의 토글: 화면을 바로 바꾸고, 저장과 창 크기 맞춤은 Rust 가 함 */
export function setSimple(v: boolean) {
  simple = v;
  subs.forEach((f) => f());
  invoke('set_ui_mode', { mode: v ? 'simple' : 'normal' }).catch(() => { /* 저장 실패해도 이번 실행에서는 바뀐 화면 유지 */ });
}
