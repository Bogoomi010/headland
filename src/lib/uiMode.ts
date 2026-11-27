// 화면 종류(심플, 노멀). 값은 Rust 가 앱 설정 폴더의 파일에 보관 (창이 뜨기 전에 창 크기를 맞추려고), 여기서는 현재 값과 구독만
import { invoke } from '@tauri-apps/api/core';

let simple = true; // 고른 적이 없으면 심플
const subs = new Set<() => void>();

export const isSimple = () => simple;
export const subscribeUi = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** 앱을 그리기 전에 한 번 */
export async function loadUi() {
  try { simple = (await invoke<string>('ui_mode')) !== 'normal'; } catch { /* 브라우저 미리보기: 기본값 */ }
}

/** 설정 메뉴의 토글: 화면을 바로 바꾸고, 저장과 창 크기 맞춤은 Rust 가 함 */
export function setSimple(v: boolean) {
  simple = v;
  subs.forEach((f) => f());
  invoke('set_ui_mode', { mode: v ? 'simple' : 'normal' }).catch(() => { /* 저장 실패해도 이번 실행에서는 바뀐 화면 유지 */ });
}
