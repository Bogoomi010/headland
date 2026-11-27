// 테마 상태: localStorage(ga.theme) 저장, 없으면 OS 설정을 따른다
import { getCurrentWindow } from '@tauri-apps/api/window';
import { lsGet, lsSet } from './git';

export type Theme = 'light' | 'dark';

export function getTheme(): Theme {
  const v = lsGet('ga.theme');
  if (v === 'light' || v === 'dark') return v;
  try { return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  lsSet('ga.theme', t);
  try { getCurrentWindow().setTheme(t).catch(() => {}); } catch { /* 브라우저 미리보기 */ }
}
