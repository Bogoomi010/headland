// 우클릭 메뉴: 화면 밖으로 안 나가게 위치 보정, 바깥 클릭, Esc, 스크롤로 닫힘, 하위 메뉴는 마우스 올리면 펼침
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { ChevronIcon } from './icons';
import { useEsc } from './useEsc';
import { t } from '../i18n';

export type MenuItem =
  | { sep: true }
  | { label: string; title?: string; onClick?: () => void; disabled?: boolean; danger?: boolean; sub?: MenuItem[] };

// 하위 메뉴의 자리: 부모 줄의 오른쪽, 넘치면 왼쪽, 창이 좁아 양옆에 다 없으면 부모 줄 바로 아래(없으면 위): 줄을 덮으면 누르려던 클릭이 하위 항목에 들어감. 아래로 넘치면 넘친 만큼 위로. 긴 메뉴가 스크롤돼도 잘리지 않게 창 기준(fixed)으로 놓음
const fitSub = (el: HTMLDivElement | null) => {
  if (!el) return;
  const at = el.parentElement!.getBoundingClientRect(), w = el.offsetWidth, right = window.innerWidth - 4, bottom = window.innerHeight - 4;
  const left = at.right + w > right, under = left && at.left - w < 4;
  if (under) (el.firstElementChild as HTMLElement).style.maxHeight = `${Math.max(bottom - at.bottom, at.top - 4)}px`; // 부모 줄을 덮지 않게 남는 높이까지만
  const h = el.offsetHeight;
  const x = under ? Math.min(at.left + 12, right - w) : left ? at.left - w : at.right, y = !under ? Math.min(at.top - 5, bottom - h) : at.bottom + h <= bottom ? at.bottom : at.top - h;
  Object.assign(el.style, { left: `${Math.max(4, x)}px`, top: `${Math.max(4, y)}px`, ...(left ? { paddingLeft: '0', paddingRight: '4px' } : {}) });
};

// 키보드: ↑↓ Home End 로 고르고 → 로 하위 메뉴에 들어가고 ← 로 나옴. onBack 은 하위 메뉴에만 있음
function List({ items, onClose, onBack }: { items: MenuItem[]; onClose: () => void; onBack?: () => void }) {
  const [open, setOpen] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!onBack) box.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번
  const row = (i: number) => box.current?.children[i] as HTMLElement | undefined;
  const enter = (i: number) => { flushSync(() => setOpen(i)); row(i)?.querySelector<HTMLElement>('[role=menu] [role=menuitem]:enabled')?.focus(); };
  const onKeyDown = (e: KeyboardEvent) => {
    const els = [...box.current!.querySelectorAll<HTMLElement>(':scope > div > [role=menuitem]:enabled')];
    const at = els.indexOf(document.activeElement as HTMLElement), i = at < 0 ? -1 : [...box.current!.children].indexOf(els[at].parentElement!), it = items[i];
    if (e.key === 'ArrowDown') els[(at + 1) % els.length]?.focus();
    else if (e.key === 'ArrowUp') els[(at <= 0 ? els.length : at) - 1]?.focus();
    else if (e.key === 'Home') els[0]?.focus();
    else if (e.key === 'End') els[els.length - 1]?.focus();
    else if (e.key === 'ArrowRight') { if (it && !('sep' in it) && it.sub) enter(i); }
    else if (e.key === 'ArrowLeft') onBack?.();
    else if (e.key !== 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div ref={box} role="menu" tabIndex={-1} onKeyDown={onKeyDown} className="fx-pop max-h-[calc(100vh-0.5rem)] origin-top-left min-w-56 overflow-y-auto rounded-card border border-line bg-surface p-1 text-caption shadow-subtle outline-none">
      {items.map((it, i) => {
        if ('sep' in it) return <div key={i} className="mx-1 my-1 h-px bg-line" />;
        const sub = it.sub && !it.disabled;
        return (
          <div key={i} onMouseEnter={() => setOpen(i)} onMouseLeave={() => setOpen(-1)}>
            <button
              type="button"
              role="menuitem"
              aria-haspopup={it.sub ? 'menu' : undefined}
              disabled={it.disabled}
              title={it.title}
              onClick={(e) => { if (it.sub) return e.detail ? setOpen(i) : enter(i); onClose(); it.onClick?.(); }}
              onFocus={() => { if (open !== i) setOpen(-1); }}
              className={`flex w-full items-center gap-2 rounded-chip px-2.5 py-1.5 text-left whitespace-nowrap outline-none transition-colors focus-visible:bg-fill disabled:cursor-default disabled:text-silver ${it.danger ? 'text-danger' : 'text-ink'} enabled:hover:bg-fill`}
            >
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.sub && <ChevronIcon size={11} className="text-gray" />}
            </button>
            {sub && open === i && (
              <div ref={fitSub} className="fixed z-10 pl-1">
                {it.sub!.length ? <List items={it.sub!} onClose={onClose} onBack={() => { row(i)?.querySelector('button')?.focus(); setOpen(-1); }} /> : <div className="rounded-card border border-line bg-surface px-3 py-2 text-small text-gray shadow-subtle">{t('항목 없음')}</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// 우클릭 메뉴 상태 한 벌: 줄의 onContextMenu 에서 open(ev, 항목들) 을 부르고 node 를 그려 둠
export function useMenu() {
  const [m, setM] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const close = useCallback(() => setM(null), []);
  const open = (ev: { preventDefault: () => void; clientX: number; clientY: number }, items: MenuItem[]) => { ev.preventDefault(); setM({ x: ev.clientX, y: ev.clientY, items }); };
  return [open, m && <ContextMenu x={m.x} y={m.y} items={m.items} onClose={close} />] as const;
}

export default function ContextMenu({ x, y, items, onClose: gone }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // 닫을 때 메뉴를 열기 전 자리로 포커스를 돌려놓음 (항목이 여는 창이 그 자리를 기억하도록 닫기 전에)
  const [from] = useState(() => document.activeElement as HTMLElement | null);
  const onClose = useCallback(() => { from?.focus({ preventScroll: true }); gone(); }, [from, gone]);
  useEsc(onClose);
  const [pos, setPos] = useState({ x, y });
  useLayoutEffect(() => {
    const r = ref.current; // offset 크기: 나타나는 효과(fx-pop)의 줄어든 크기가 아니라 다 펼친 크기
    if (!r) return;
    const [gx, gy] = document.documentElement.hasAttribute('data-isle') ? [14, 10] : [4, 4]; // 창 가장자리와의 간격 (섬 모드는 판들의 끝에 맞춤)
    setPos({ x: Math.max(4, Math.min(x, window.innerWidth - r.offsetWidth - gx)), y: Math.max(4, Math.min(y, window.innerHeight - r.offsetHeight - gy)) });
  }, [x, y]);
  useEffect(() => {
    // pointerdown: 지도는 가운데 버튼의 pointerdown 을 막아 mousedown 이 오지 않음
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('blur', onClose);
    // 긴 하위 메뉴 안에서 굴리는 것은 닫지 않음. 휠은 스크롤이 없는 곳(섬 지도의 확대)에서도 닫음
    const onScroll = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('wheel', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('blur', onClose);
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('wheel', onScroll, true);
    };
  }, [onClose]);
  return (
    <div ref={ref} style={{ left: pos.x, top: pos.y }} className="fixed z-40" onContextMenu={(e) => e.preventDefault()}>
      <List items={items} onClose={onClose} />
    </div>
  );
}
