import { Component, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import OpenerWindow from './OpenerWindow';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import Button from './ui/Button';
import { dockSide, loadUi, showSimple, subscribeUi, type DockSide } from './lib/uiMode';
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
// (대신 저장소를 새로고침), Ctrl+P 는 인쇄 창, F7 은 캐럿 브라우징을 켤지 묻는 창
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const reload = e.key === 'F5' || (e.ctrlKey && k === 'r');
  if (!reload && !(e.ctrlKey && k === 'p') && e.key !== 'F7') return;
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
  return (
    <>
      <App key={lang} simple={simple} dock={dock} />
      {/* 탐색기 창에 붙는 순간: 창이 미끄러져 들어가는 동안 덮는 막과, 맞닿은 변의 빛 띠 (styles.css 의 fx-dock) */}
      {dock && <div key={dock} aria-hidden className="fx-dock" data-side={dock} />}
    </>
  );
}

// 붙을 자리 미리 보기 창 (dock.rs 가 ?win=ghost 로 만들어 숨겨 두고, Headland 창을 끄는 동안 붙을 자리에 띄움).
// 투명한 창 전체가 "놓으면 Headland 가 차지할 자리" 이고, 탐색기 창과 맞닿을 변은 빛 띠 (styles.css 의 dock-ghost)
function Ghost() {
  const [side, setSide] = useState<DockSide>('');
  useEffect(() => {
    const un = listen<DockSide>('dock-aim', (e) => setSide(e.payload));
    // 메인 창에서 언어를 바꾸면 이 창도 새 문구로
    // 메인 창이 저장하는 값(섬 자리 기억은 수백 KB)은 이 창에도 통째로 전달됨. 숨어 있는 창은 하는 일이 없어 GC 가 돌지 않고 쌓이기만 하므로
    // (200KB 를 300번 쓰면 260MB) 같은 크기를 잠깐 잡아 V8 이 GC 할 때를 알게 함
    const onStore = (e: StorageEvent) => { if (e.key === 'ga.lang') location.reload(); else new Uint8Array(((e.oldValue?.length ?? 0) + (e.newValue?.length ?? 0)) * 2); };
    window.addEventListener('storage', onStore);
    return () => { un.then((f) => f()); window.removeEventListener('storage', onStore); };
  }, []);
  if (!side) return null;
  const name = { left: t('왼쪽에 붙음'), right: t('오른쪽에 붙음'), top: t('위에 붙음'), bottom: t('아래에 붙음') }[side];
  return (
    <div className="dock-ghost" data-side={side}>
      <div>{name}<small>{side === 'left' || side === 'right' ? t('세로 패널') : t('가로 띠')}</small></div>
    </div>
  );
}

// 문서 제목은 창마다 다르게: 작업 관리자의 WebView2 렌더러 프로세스 이름이 이 제목을 따름 (네이티브 창 제목은 창을 만들 때 정한 그대로)
const win = new URLSearchParams(location.search).get('win');
if (win === 'ghost') {
  document.title = `Headland: ${t('붙을 자리 미리 보기')}`;
  document.documentElement.classList.add('ghost-win');
  createRoot(document.getElementById('root')!).render(<Ghost />);
} else if (win === 'opener') {
  // 따로 뜨는 저장소 열기 창 (메인 창이 ?win=opener 로 엶): 화면 종류, 배경 그림, 설치 뒤 되돌리기는 메인 창의 일이라 하지 않음
  document.title = `Headland: ${t('저장소 열기')}`;
  createRoot(document.getElementById('root')!).render(<Guard><OpenerWindow /></Guard>);
} else {
  // 설치 직후의 설정 되돌리기는 화면이 값을 읽기 전에 끝내야 해서 함께 기다림
  Promise.all([loadUi(), resetOnInstall()]).then(() => {
    createRoot(document.getElementById('root')!).render(<Guard><Root /></Guard>);
    loadBackground(); // 배경 그림은 화면이 뜬 뒤에 깔려도 됨
  });
}
