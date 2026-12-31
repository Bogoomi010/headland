import { Component, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import OpenerWindow from './OpenerWindow';
import BubbleWindow from './BubbleWindow';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import Button from './ui/Button';
import { dockSide, loadUi, showSimple, subscribeUi } from './lib/uiMode';
import { loadBackground, resetOnInstall } from './lib/background';
import './styles.css';
import { applyTheme, getTheme } from './lib/theme';
import { getLang, subscribeLang, t } from './i18n';

applyTheme(getTheme());

// 웹뷰 기본 우클릭 메뉴(뒤로, 새로 고침, 인쇄 등) 끄기. 입력칸과 텍스트 선택 중일 때만 복사, 붙여넣기용으로 남김
document.addEventListener('contextmenu', (e) => {
  const editable = e.target instanceof Element && e.target.closest('input, textarea, [contenteditable="true"]');
  if (!editable && !window.getSelection()?.toString()) e.preventDefault();
});

// 웹뷰의 브라우저 단축키 중 앱에 맞지 않는 것 끄기: F5 와 Ctrl+R 은 화면을 통째로 다시 불러와 쓰던 commit 메시지와 열린 창이 사라짐
// (대신 저장소를 새로고침), Ctrl+P 는 인쇄 창, F7 은 캐럿 브라우징을 켤지 묻는 창, Ctrl+F, Ctrl+G, F3 은 화면의 글자만 찾는 웹뷰의 찾기 막대 (히스토리와 섬 지도의 Ctrl+F 는 FindBar 가 받아 commit 검색으로)
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const reload = e.key === 'F5' || (e.ctrlKey && k === 'r');
  if (!reload && !(e.ctrlKey && !e.altKey && ['p', 'f', 'g'].includes(k)) && e.key !== 'F7' && e.key !== 'F3') return;
  e.preventDefault();
  if (reload && !e.repeat) window.dispatchEvent(new Event('ga-refresh'));
}, true);

// Ctrl+A: 입력칸 밖에서는 화면의 글자가 통째로 선택됨. 코드가 스크롤되는 칸 안에서만 그 내용을 선택하고 나머지에서는 막음 (목록을 모두 체크하는 창은 스스로 처리)
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey && e.key.toLowerCase() === 'a') || e.defaultPrevented || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
  e.preventDefault();
  const box = e.target instanceof Element && e.target.closest('[data-scroll]');
  if (box) window.getSelection()?.selectAllChildren(box);
});

// 화면을 그리다 난 오류를 받는 자리. 없으면 React 가 화면을 통째로 떼어 내 제목 표시줄까지 사라지고, 창을 닫을 수도 없음
class Guard extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: '' };
  static getDerivedStateFromError(e: unknown) { return { err: String(e) }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div data-tauri-drag-region className="flex h-full flex-col items-center justify-center gap-3 bg-surface p-6 text-center">
        <div className="text-caption">{t('화면을 그리다 오류가 나서 멈췄습니다. 저장소의 파일은 그대로입니다.')}</div>
        <div className="max-h-40 max-w-full overflow-auto rounded-btn bg-fill px-3 py-2 font-mono text-small break-words text-danger">{this.state.err}</div>
        <div className="flex gap-2">
          <Button onClick={() => getCurrentWindow().close()}>{t('닫기')}</Button>
          <Button variant="primary" onClick={() => location.reload()}>{t('화면 다시 열기')}</Button>
        </div>
      </div>
    );
  }
}

// 언어를 바꾸면 앱을 다시 그림(key). 열린 저장소 탭은 localStorage 에서 다시 열림
// ponytail: 통째로 다시 마운트 — memo 된 행까지 새 문구로 바뀌는 가장 단순한 방법. 바꾸는 일이 드물어 감수
// 화면 종류(심플, 노멀)는 설정 메뉴의 토글로 바꿈. 상태와 훅은 두 화면이 같아서 다시 마운트하지 않고 배치만 바뀜
function Root() {
  const lang = useSyncExternalStore(subscribeLang, getLang);
  const simple = useSyncExternalStore(subscribeUi, showSimple);
  const dock = useSyncExternalStore(subscribeUi, dockSide);
  // 탐색기 창에 붙을 자리의 미리 보기는 Rust 가 그림 (dock/ghost.rs): 거기 쓸 글과 글꼴을 언어에 맞춰 알림
  useEffect(() => {
    const text = [t('왼쪽에 붙음'), t('오른쪽에 붙음'), t('위에 붙음'), t('아래에 붙음'), t('세로 패널'), t('가로 띠')];
    invoke('dock_words', { text, font: { ko: 'Malgun Gothic', en: 'Segoe UI', ja: 'Yu Gothic UI', zh: 'Microsoft YaHei UI' }[lang] }).catch(() => {});
  }, [lang]);
  return (
    <>
      <App key={lang} simple={simple} dock={dock} />
      {/* 탐색기 창에 붙는 순간: 창이 미끄러져 들어가는 동안 덮는 막과, 맞닿은 변의 빛 띠 (styles.css 의 fx-dock) */}
      {dock && <div key={dock} aria-hidden className="fx-dock" data-side={dock} />}
    </>
  );
}

// 문서 제목은 창마다 다르게: 작업 관리자의 WebView2 렌더러 프로세스 이름이 이 제목을 따름 (네이티브 창 제목은 창을 만들 때 정한 그대로)
const win = new URLSearchParams(location.search).get('win');
if (win === 'opener') {
  // 따로 뜨는 저장소 열기 창 (메인 창이 ?win=opener 로 엶): 화면 종류, 배경 그림, 설치 뒤 되돌리기는 메인 창의 일이라 하지 않음
  document.title = `Headland: ${t('저장소 열기')}`;
  createRoot(document.getElementById('root')!).render(<Guard><OpenerWindow /></Guard>);
} else if (win === 'bubble') {
  document.documentElement.dataset.bubble = '';
  createRoot(document.getElementById('root')!).render(<BubbleWindow />);
} else {
  // 설치 직후의 설정 되돌리기는 화면이 값을 읽기 전에 끝내야 해서 함께 기다림
  Promise.all([loadUi(), resetOnInstall()]).then(() => {
    createRoot(document.getElementById('root')!).render(<Guard><Root /></Guard>);
    loadBackground(); // 배경 그림은 화면이 뜬 뒤에 깔려도 됨
  });
}
