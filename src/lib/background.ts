// 사용자 배경 그림(PNG, JPEG, GIF, WebP). 파일은 Rust 가 앱 설정 폴더에 복사해 두고, 여기서는 읽어서 히스토리 영역 뒤에 깔기만 함
// 깔리는 자리와 덧씌움은 styles.css 의 .ga-bg (글자가 읽히게 테마 바탕색을 반투명으로 덮음)
import { invoke } from '@tauri-apps/api/core';
import { laneArc, toneOf } from '../tone';
import { centerView, subscribeUi } from './uiMode';

let url = '';
let img: HTMLImageElement | null = null;
const root = () => document.documentElement;

// 글자색 자동 전환: 그림에 테마 바탕색을 투명도만큼 덮은 결과가 밝으면 히스토리 영역만 라이트 테마 색(어두운 글자),
// 어두우면 다크 테마 색(밝은 글자)을 씀 (theme.css 의 data-bg-tone). 그림, 투명도, 테마가 바뀔 때마다 다시 판정
// ponytail: 그림 전체 평균 하나로 판정하고 GIF 는 첫 장면만 봄. 밝고 어두운 곳이 섞인 그림에서 묻히는 글자는 바탕색 번짐(styles.css 의 text-shadow)으로 살림. 그래도 모자라면 영역을 나눠 판정할 것
// 선 색 피하기: 같은 픽셀로 바탕의 색상을 재서, 그래프 선 색이 그 색상 근처에 떨어지지 않게 함 (tone.ts 의 laneArc)
function setArc(arc: { h0: number; k: number } | null) {
  if (arc) { root().style.setProperty('--lane-h0', String(arc.h0)); root().style.setProperty('--lane-k', String(arc.k)); }
  else { root().style.removeProperty('--lane-h0'); root().style.removeProperty('--lane-k'); }
}
// 배경은 히스토리를 가운데에 둘 때만 (설정 "가운데에 보기: 히스토리"): 섬 지도에서는 보이지 않으므로, 보이지 않는 그림 때문에 섬 색(laneVar)이 바뀌지 않게 선 색 피하기도 끔
const shown = () => !!url && centerView() === 'history';
function show() {
  if (shown()) root().dataset.bg = '1'; else delete root().dataset.bg;
}
subscribeUi(() => { if (!!root().dataset.bg !== shown()) { show(); retone(); } });
function retone(dim = getDim()) {
  if (!img || !shown()) { delete root().dataset.bgTone; setArc(null); return; }
  try {
    const N = 16;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    g.fillStyle = getComputedStyle(root()).getPropertyValue('--color-surface');
    g.fillRect(0, 0, N, N); // 그림의 투명한 부분 뒤에 비치는 바탕
    g.drawImage(img, 0, 0, N, N);
    g.globalAlpha = dim / 100;
    g.fillRect(0, 0, N, N);
    const px = g.getImageData(0, 0, N, N).data;
    root().dataset.bgTone = toneOf(px);
    setArc(laneArc(px));
  } catch { delete root().dataset.bgTone; setArc(null); }
}
new MutationObserver(() => retone()).observe(root(), { attributes: true, attributeFilter: ['data-theme', 'data-isle'] });

export const hasBackground = () => !!url;

// 투명도(0~100): 그림 위에 테마 바탕색을 덮는 정도. 0 이면 그림 그대로, 100 이면 안 보임
// ponytail: 화면 취향 값이라 localStorage 에만 둠 (창 크기처럼 Rust 가 먼저 알아야 할 값이 아님)
const DIM_KEY = 'ga-bg-dim';
const DIM_DEFAULT = 20; // 설치하고 고른 적이 없을 때의 값 (styles.css 의 --ga-bg-dim 기본값과 같게)
export function getDim() {
  try { const n = Number(localStorage.getItem(DIM_KEY) ?? DIM_DEFAULT); return n >= 0 && n <= 100 ? n : DIM_DEFAULT; } catch { return DIM_DEFAULT; }
}
export function setDim(n: number) {
  root().style.setProperty('--ga-bg-dim', `${n}%`);
  retone(n); // 저장 전이라 값을 직접 넘김
  try { localStorage.setItem(DIM_KEY, String(n)); } catch { /* 저장 못 해도 이번 실행에는 적용됨 */ }
}

/** 설치한 뒤 첫 실행이면 투명도를 처음 값으로 (설치 프로그램이 남긴 표시를 Rust 가 확인하고 지움). 화면을 그리기 전에 부름 */
export async function resetOnInstall() {
  try { if (await invoke<boolean>('take_install_reset')) localStorage.removeItem(DIM_KEY); } catch { /* 브라우저 미리보기 */ }
}

/** 저장된 배경을 읽어 적용 (앱 시작 때, 바꾼 뒤) */
export async function loadBackground() {
  let buf: ArrayBuffer | null = null;
  try { buf = await invoke<ArrayBuffer>('background'); } catch { /* 브라우저 미리보기: 배경 없음 */ }
  if (url) URL.revokeObjectURL(url);
  url = buf && buf.byteLength ? URL.createObjectURL(new Blob([buf])) : '';
  root().style.setProperty('--ga-bg-dim', `${getDim()}%`);
  if (url) root().style.setProperty('--ga-bg', `url("${url}")`); else root().style.removeProperty('--ga-bg');
  show();
  img = null;
  if (url) { const im = new Image(); im.src = url; try { await im.decode(); if (im.src === url) img = im; /* 읽는 사이 배경을 바꾸거나 없앴으면 버림 */ } catch { /* 못 읽는 그림: 톤은 테마 그대로 */ } }
  retone();
}

/** path: 고른 그림 파일 경로, '' 이면 배경 없애기. 실패하면 Rust 의 오류 문장을 던짐 */
export async function setBackground(path: string) {
  await invoke('set_background', { path });
  await loadBackground();
}
