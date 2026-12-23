// 우클릭 메뉴: 화면 밖으로 안 나가게 위치 보정, 바깥 클릭, Esc, 스크롤로 닫힘, 하위 메뉴는 마우스 올리면 펼침
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronIcon } from './icons';
import { t } from '../i18n';

export type MenuItem =
  | { sep: true }
  | { label: string; onClick?: () => void; disabled?: boolean; danger?: boolean; sub?: MenuItem[] };

// 하위 메뉴가 창 오른쪽으로 넘치면 왼쪽으로 펼치고, 아래로 넘치면 넘친 만큼 위로 올림 (기본 자리는 top -5px, 오른쪽)
const fitSub = (el: HTMLDivElement | null) => {
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.right > window.innerWidth - 4) Object.assign(el.style, { left: 'auto', right: '100%', paddingLeft: '0', paddingRight: '4px' });
  if (r.bottom > window.innerHeight - 4) el.style.top = `${-5 - (r.bottom - (window.innerHeight - 4))}px`;
};

function List({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const [open, setOpen] = useState(-1);
  return (
    <div role="menu" className="fx-pop origin-top-left min-w-56 rounded-card border border-line bg-surface p-1 text-caption shadow-subtle">
      {items.map((it, i) => {
        if ('sep' in it) return <div key={i} className="mx-1 my-1 h-px bg-line" />;
        const sub = it.sub && !it.disabled;
        return (
          <div key={i} className="relative" onMouseEnter={() => setOpen(i)} onMouseLeave={() => setOpen(-1)}>
            <button
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => { if (it.sub) return setOpen(i); onClose(); it.onClick?.(); }}
              className={`flex w-full items-center gap-2 rounded-chip px-2.5 py-1.5 text-left whitespace-nowrap transition-colors disabled:cursor-default disabled:text-silver ${it.danger ? 'text-danger' : 'text-ink'} enabled:hover:bg-fill`}
            >
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.sub && <ChevronIcon size={11} className="text-gray" />}
            </button>
            {sub && open === i && (
              <div ref={fitSub} className="absolute top-[-5px] left-full z-10 max-h-[60vh] overflow-y-auto pl-1">
                {it.sub!.length ? <List items={it.sub!} onClose={onClose} /> : <div className="rounded-card border border-line bg-surface px-3 py-2 text-small text-gray shadow-subtle">{t('항목 없음')}</div>}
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

export default function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useLayoutEffect(() => {
    const r = ref.current; // offset 크기: 나타나는 효과(fx-pop)의 줄어든 크기가 아니라 다 펼친 크기
    if (!r) return;
    const [gx, gy] = document.documentElement.hasAttribute('data-isle') ? [14, 10] : [4, 4]; // 창 가장자리와의 간격 (섬 모드는 판들의 끝에 맞춤)
    setPos({ x: Math.max(4, Math.min(x, window.innerWidth - r.offsetWidth - gx)), y: Math.max(4, Math.min(y, window.innerHeight - r.offsetHeight - gy)) });
  }, [x, y]);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onClose);
    // 긴 하위 메뉴 안에서 굴리는 것은 닫지 않음. 휠은 스크롤이 없는 곳(섬 지도의 확대)에서도 닫음
    const onScroll = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('wheel', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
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
