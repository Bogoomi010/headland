// 커스텀 제목 표시줄: 드래그 영역, 창 고정(항상 위), 설정 메뉴(다크 모드), 창 컨트롤
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import appIcon from '../../src-tauri/icons/source/headland-small.png';
import Switch from '../ui/Switch';
import { fieldCls } from '../ui/Dialog';
import { ChevronIcon, DownloadIcon, ImageIcon, PinIcon, ResetIcon } from '../ui/icons';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { applyTheme, getTheme, type Theme } from '../lib/theme';
import { calm, centerView, inSight, isSimple, plainIsle, restOn, setCenterView, setMotion, setPlainIsle, setRest, setSimple, subscribeUi } from '../lib/uiMode';
import { getDim, hasBackground, setBackground, setDim } from '../lib/background';
import { message, open as pickFile } from '@tauri-apps/plugin-dialog';
import { LANGS, getLang, setLang, t, tx } from '../i18n';
import { useAway, useEsc } from '../ui/useEsc';

const svg = { width: 10, height: 10, viewBox: '0 0 10 10', fill: 'none', stroke: 'currentColor', strokeWidth: 1 } as const;

function CtrlBtn({ title, onClick, danger, children }: { title: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      data-danger={danger ? '' : undefined}
      onClick={onClick}
      className={`grid h-9 w-10 flex-none place-items-center text-ink transition-colors ${danger ? 'hover:bg-danger hover:text-white' : 'hover:bg-fill'}`}
    >
      {children}
    </button>
  );
}

type Win = ReturnType<typeof getCurrentWindow>;
const win = (): Win | null => { try { return getCurrentWindow(); } catch { return null; } };

const AUTO_FETCH_MIN = [5, 10, 30];

// 받아 둔 업데이트, 마지막으로 확인한 때, 확인하고 받는 중인 것. 제목 표시줄이 다시 만들어져도(언어 변경, 탐색기 위아래에 붙었다 떨어짐) 이어지게 밖에 둠
let update: Update | null = null, last = 0, job: Promise<void> | undefined;

// authorMenu: 작성자 전환 메뉴 (App 이 만들어 넘김). autoMin: 자동 fetch 간격(분), 0 = 끔 (수동 fetch). onSshKeys: SSH 키 등록 창 열기
export default function TitleBar({ authorMenu, autoMin, onAutoMin, onSshKeys, okQuit }: { authorMenu: ReactNode; autoMin: number; onAutoMin: (min: number) => void; onSshKeys: () => void; okQuit: () => Promise<boolean> }) {
  const [maximized, setMaximized] = useState(false);
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(getTheme);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let off: (() => void) | undefined;
    let dead = false;
    const sync = async () => { try { const m = await win()!.isMaximized(); setMaximized(m); document.documentElement.toggleAttribute('data-max', m); } catch { /* 브라우저 미리보기 */ } };
    sync();
    try { win()?.onResized(sync).then((u) => { if (dead) u(); else off = u; }).catch(() => {}); } catch { /* 무시 */ }
    return () => { dead = true; off?.(); };
  }, []);

  useAway(menu, () => setOpen(false), open);
  useEsc(() => setOpen(false), open);

  // 자동 업데이트: 켤 때와 창에 다시 들어올 때(5분에 한 번까지) 새 버전을 확인해 뒤에서 받아 두고, 다 받으면 녹색 버튼을 띄움. 누르면 설치하고 다시 켬
  // 개발 빌드는 확인 안 함, 확인이나 받기 실패(오프라인 등)는 조용히 넘기고 다음 확인 때 다시 시도
  const [ready, setReady] = useState(update);
  const [installing, setInstalling] = useState(false);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const look = () => {
      if (!update && !job && Date.now() - last >= 5 * 60_000) {
        last = Date.now();
        job = check().then(async (u) => { if (u) { await u.download(); update = u; } }).catch(() => {}).finally(() => { job = undefined; });
      }
      job?.then(() => setReady(update));
    };
    look();
    addEventListener('focus', look);
    return () => removeEventListener('focus', look);
  }, []);
  const installUpdate = async () => {
    if (!ready || installing || !(await okQuit())) return;
    setInstalling(true);
    try { await ready.install(); await relaunch(); } catch (e) { setInstalling(false); message(t('업데이트 실패: {e}', { e: String(e) }), { kind: 'error', okLabel: t('확인') }).catch(() => {}); }
  };

  const call = (f: (w: Win) => Promise<unknown>) => () => { try { const w = win(); if (w) f(w).catch(() => {}); } catch { /* 무시 */ } };
  // 창 고정: 다른 창들 위에 항상 띄움. 켠 상태는 저장하지 않아 앱을 다시 열면 꺼져 있음
  // 처음 값은 창에 물음: 제목 표시줄이 다시 만들어져도(언어 변경, 화면 전환, 탐색기 위아래에 붙었다 떨어짐) 창은 고정된 채라 버튼이 어긋나지 않게
  const [pinned, setPinned] = useState(false);
  useEffect(() => { try { win()?.isAlwaysOnTop().then(setPinned).catch(() => {}); } catch { /* 브라우저 미리보기 */ } }, []);
  const togglePin = () => { const v = !pinned; try { win()?.setAlwaysOnTop(v).then(() => setPinned(v)).catch(() => {}); } catch { /* 브라우저 미리보기 */ } };
  const setDark = (dark: boolean) => { const th: Theme = dark ? 'dark' : 'light'; setTheme(th); applyTheme(th); };
  const lang = getLang();
  const [langOpen, setLangOpen] = useState(false);
  const simple = useSyncExternalStore(subscribeUi, isSimple);
  const center = useSyncExternalStore(subscribeUi, centerView), plain = useSyncExternalStore(subscribeUi, plainIsle);
  const rest = useSyncExternalStore(subscribeUi, restOn);
  const still = useSyncExternalStore(subscribeUi, calm);
  // 배경: 이미지 파일(PNG, JPEG, GIF, WebP)을 골라 저장하거나('' 이면 없앰), 실패하면 메뉴 안에 이유를 보여 줌
  const [bg, setBg] = useState(hasBackground);
  const [bgErr, setBgErr] = useState('');
  const [dim, setDimV] = useState(getDim);
  useEffect(() => { if (open) { setBg(hasBackground()); setBgErr(''); } }, [open]);
  const changeBg = async (path: string) => {
    try { await setBackground(path); setBgErr(''); } catch (e) { setBgErr(tx(String(e))); }
    setBg(hasBackground());
  };
  const pickBg = async () => {
    try {
      const p = await pickFile({ multiple: false, title: t('배경'), filters: [{ name: t('이미지'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] });
      if (typeof p === 'string') await changeBg(p);
    } catch (e) { setBgErr(String(e)); }
  };

  return (
    <div data-tauri-drag-region data-title-bar="" className="flex h-9 min-w-0 select-none items-center border-b border-line bg-surface pl-3 isle:relative isle:z-10 isle:border-0 isle:bg-transparent isle:pl-3.5 isle:has-[[aria-expanded=true]]:z-21">
      <img src={appIcon} alt="" width={16} height={16} draggable={false} data-tauri-drag-region className="pointer-events-none mr-2 flex-none" />
      <span data-tauri-drag-region className="font-display text-[12.5px] font-semibold">Headland</span>
      <span data-tauri-drag-region className="flex-1 self-stretch" />
      {ready && (
        <button
          type="button"
          title={t('업데이트 준비 완료! 누르면 {v}(으)로 다시 켜집니다', { v: ready.version })}
          aria-label={t('업데이트 준비 완료! 누르면 {v}(으)로 다시 켜집니다', { v: ready.version })}
          disabled={installing}
          onClick={installUpdate}
          className="fx-bounce relative grid h-9 w-9 flex-none place-items-center text-success transition-colors hover:bg-success-subtle disabled:opacity-50"
        >
          <DownloadIcon size={17} />
        </button>
      )}
      {authorMenu}
      <button
        type="button"
        title={pinned ? t('창 고정 해제') : t('창 고정 (항상 위)')}
        aria-label={t('창 고정 (항상 위)')}
        aria-pressed={pinned}
        onClick={togglePin}
        className={`grid h-9 w-9 flex-none place-items-center transition-colors hover:bg-fill ${pinned ? 'bg-fill text-brand' : 'text-ink'}`}
      >
        <PinIcon size={16} />
      </button>
      <div ref={menu} className="relative">
        <button
          type="button"
          title={t('설정')}
          aria-label={t('설정')}
          aria-haspopup="true"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={`grid h-9 w-9 place-items-center text-ink transition-colors hover:bg-fill ${open ? 'bg-fill' : ''}`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
        {open && (
          <div className="absolute top-full right-0 z-21 max-h-[calc(100vh-3rem)] w-65 overflow-y-auto rounded-card border border-line bg-surface p-3.5 shadow-subtle slim:fixed slim:top-9 slim:right-3 slim:max-w-[calc(100vw-1.5rem)]">
            <div className="mb-2.5 text-small text-gray isle:text-[15px] isle:font-bold isle:text-ink">{t('설정')}</div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-body font-medium">{t('다크 모드')}</div>
                <div className="text-small text-gray">{t('어두운 화면으로 표시')}</div>
              </div>
              <Switch label={t('다크 모드')} checked={theme === 'dark'} onChange={setDark} />
            </div>
            <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3">
              <div>
                <div className="text-body font-medium">{t('심플 화면')}</div>
                <div className="text-small text-gray">{t('목록 없이 보기만 가운데에, 조작은 위아래에')}</div>
              </div>
              <Switch label={t('심플 화면')} checked={simple} onChange={setSimple} />
            </div>
            {/* 가운데 보기: 켜면 섬 지도(기본) 대신 히스토리를 가운데에 (두 화면 공통). 섬 지도를 보는 동안은 그 그림을 심플 섬으로 바꿀 수 있음 */}
            <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3">
              <div>
                <div className="text-body font-medium">{t('기존 히스토리')}</div>
                <div className="text-small text-gray">{t('섬 지도 대신 commit 그래프를 가운데에')}</div>
              </div>
              <Switch label={t('기존 히스토리')} checked={center === 'history'} onChange={(v) => setCenterView(v ? 'history' : 'island')} />
            </div>
            {center === 'island' && (
              <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3">
                <div>
                  <div className="text-body font-medium">{t('심플 섬')}</div>
                  <div className="text-small text-gray">{t('카툰 바다 대신 평평한 칸과 기본 화면으로')}</div>
                </div>
                <Switch label={t('심플 섬')} checked={plain} onChange={setPlainIsle} />
              </div>
            )}
            <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3">
              <div>
                <div className="text-body font-medium">{t('움직임')}</div>
                <div className="text-small text-gray">{t('끄면 여닫는 효과와 섬 지도의 움직임을 모두 멈춤')}</div>
              </div>
              <Switch label={t('움직임')} checked={!still} onChange={setMotion} />
            </div>
            <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3">
              <div>
                <div className="text-body font-medium">{t('절전 모드')}</div>
                <div className="text-small text-gray">{t('다른 창을 쓰는 동안 움직이는 표시를 세워 CPU 를 덜 씀')}</div>
              </div>
              <Switch label={t('절전 모드')} checked={rest} onChange={setRest} />
            </div>
            <div className="mt-3.5 border-t border-line pt-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-body font-medium">{t('자동으로 fetch')}</div>
                  <div className="text-small text-gray">{t('끄면 fetch 버튼으로 직접 확인')}</div>
                </div>
                <Switch label={t('자동으로 fetch')} checked={autoMin > 0} onChange={(v) => onAutoMin(v ? 10 : 0)} />
              </div>
              {autoMin > 0 && (
                <select aria-label={t('자동으로 fetch')} value={autoMin} onChange={(e) => onAutoMin(Number(e.target.value))} className={`${fieldCls} mt-2`}>
                  {AUTO_FETCH_MIN.map((m) => <option key={m} value={m}>{t('{n}분마다', { n: m })}</option>)}
                </select>
              )}
            </div>
            <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3">
              <div>
                <div className="text-body font-medium">{t('SSH 키')}</div>
                <div className="text-small text-gray">{t('이 PC 의 공개 키를 서버에 등록')}</div>
              </div>
              <button type="button" onClick={() => { setOpen(false); onSshKeys(); }} className="ga-key flex h-7 flex-none items-center rounded-btn border border-line px-2.5 text-caption text-ink transition-colors hover:bg-fill">{t('열기')}</button>
            </div>
            {/* 배경: 이미지 파일을 골라 히스토리 뒤에 깔기 (두 화면 공통). 히스토리를 가운데에 둘 때만 (섬 지도에는 깔리지 않음). 초기화 아이콘은 배경이 있을 때만 */}
            {center === 'history' && <div className="mt-3.5 border-t border-line pt-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-body font-medium">{t('배경')}</div>
                  <div className="text-small text-gray">{t('히스토리 뒤에 까는 그림')}</div>
                </div>
                <span className="flex gap-1.5">
                  <button type="button" onClick={pickBg} className="ga-key flex h-7 items-center gap-1.5 rounded-btn border border-line px-2.5 text-caption text-ink transition-colors hover:bg-fill"><ImageIcon size={15} className="text-gray" />{t('이미지')}</button>
                  {bg && <button type="button" title={t('배경 초기화')} aria-label={t('배경 초기화')} onClick={() => changeBg('')} className="ga-key grid size-7 place-items-center rounded-btn border border-line text-gray transition-colors hover:bg-fill hover:text-ink"><ResetIcon size={15} /></button>}
                </span>
              </div>
              {bg && (
                <label className="mt-2 flex items-center gap-2 text-small text-gray">
                  <span className="flex-none">{t('투명도')}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={dim}
                    onChange={(e) => { const n = Number(e.target.value); setDimV(n); setDim(n); }}
                    className="min-w-0 flex-1 accent-brand"
                  />
                  <span className="w-9 flex-none text-right tabular-nums">{dim}%</span>
                </label>
              )}
              {bgErr && <div className="mt-1.5 text-small text-danger">{bgErr}</div>}
            </div>}
            {/* 언어: 현재 언어 버튼 하나, 누르면 아래로 목록 */}
            <div className="mt-3.5 border-t border-line pt-3">
              <div className="flex items-center justify-between gap-3">
                <div className="text-body font-medium">{t('언어')}</div>
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={langOpen}
                  title={t('언어 변경')}
                  onClick={() => setLangOpen((v) => !v)}
                  className={`ga-key flex items-center gap-1.5 rounded-btn border border-line px-2.5 py-1 text-caption text-ink transition-colors hover:bg-fill ${langOpen ? 'bg-fill' : ''}`}
                >
                  {LANGS.find((l) => l.key === lang)!.label}
                  <ChevronIcon size={11} className={`text-gray transition-transform ${langOpen ? '-rotate-90' : 'rotate-90'}`} />
                </button>
              </div>
              {langOpen && (
                <ul ref={inSight} role="listbox" aria-label={t('언어')} className="mt-2 overflow-hidden rounded-btn border border-line">
                  {LANGS.map((l) => (
                    <li
                      key={l.key}
                      role="option"
                      aria-selected={lang === l.key}
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
                      lang={l.html}
                      onClick={() => { setLangOpen(false); if (l.key !== lang) setLang(l.key); }}
                      className={`flex cursor-pointer items-center gap-2 border-b border-line px-2.5 py-1.5 text-caption last:border-b-0 focus-visible:bg-fill ${lang === l.key ? 'bg-brand-subtle font-semibold text-brand' : 'text-ink hover:bg-fill'}`}
                    >
                      <span className={`w-3 ${lang === l.key ? '' : 'invisible'}`}>✓</span>
                      {l.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {/* 후원: GitHub Sponsors 를 브라우저로 (README 의 후원 배지와 같은 곳). 후원해도 열리는 기능은 없음 */}
            <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3">
              <div>
                <div className="text-body font-medium">{t('후원')}</div>
                <div className="text-small text-gray">{t('무료 앱이라 후원해도 열리는 기능은 없음')}</div>
              </div>
              <button type="button" onClick={() => { setOpen(false); invoke('open_url', { url: 'https://github.com/sponsors/Bogoomi010' }).catch((e) => message(String(e), { kind: 'error' })); }} className="ga-key flex h-7 flex-none items-center rounded-btn border border-line px-2.5 text-caption text-ink transition-colors hover:bg-fill">{t('열기')}</button>
            </div>
          </div>
        )}
      </div>
      <CtrlBtn title={t('최소화')} onClick={call((w) => w.minimize())}>
        <svg {...svg}><path d="M0 5.5h10" /></svg>
      </CtrlBtn>
      <CtrlBtn title={maximized ? t('이전 크기로') : t('최대화')} onClick={call((w) => w.toggleMaximize())}>
        {maximized ? (
          <svg {...svg}><rect x="0.5" y="2.5" width="7" height="7" /><path d="M2.5 2.5v-2h7v7h-2" /></svg>
        ) : (
          <svg {...svg}><rect x="0.5" y="0.5" width="9" height="9" /></svg>
        )}
      </CtrlBtn>
      <CtrlBtn title={t('닫기')} danger onClick={call((w) => w.close())}>
        <svg {...svg}><path d="M0 0l10 10M10 0L0 10" /></svg>
      </CtrlBtn>
    </div>
  );
}
