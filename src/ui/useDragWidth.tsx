// 패널 가장자리를 끌어 너비 조절: 시트와 변경 내용 패널은 왼쪽 가장자리(왼쪽으로 끌면 넓어짐), 브랜치 지도는 오른쪽 가장자리, 섬 지도의 양쪽 패널은 지도 쪽 가장자리
// commit 메시지 줄은 위 가장자리(위로 끌면 높아짐, 이때 width 는 높이)
// 더블클릭은 기본값, 키보드 ←/→(높이는 ↑/↓) 16px, 크기는 localStorage 에 저장
// auto: 사용자가 크기를 정한 적이 없음(또는 더블클릭으로 기본값으로 돌림). 쓰는 쪽이 이때 창 크기에 맞춘 너비를 줄 수 있음
import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { lsGet, lsSet } from '../lib/git';
import { t } from '../i18n';

export function useDragWidth(key: string, def: number, min: number, max: () => number, side: 'left' | 'right' | 'top' = 'left') {
  const top = side === 'top';
  const dir = side === 'right' ? 1 : -1; // 마우스가 오른쪽(높이는 아래)으로 갈 때 크기가 변하는 방향
  const at = (e: { clientX: number; clientY: number }) => (top ? e.clientY : e.clientX);
  const clamp = (w: number) => Math.min(Math.max(min, max()), Math.max(min, Math.round(w)));
  const [width, setWidth] = useState(() => { const n = Number(lsGet(key)); return lsGet(key) && Number.isFinite(n) ? clamp(n) : def; });
  const [auto, setAuto] = useState(() => !lsGet(key));
  const [dragging, setDragging] = useState(false);
  const wRef = useRef(width);
  const drag = useRef<{ x: number; w: number; was: number } | null>(null);
  const setW = (w: number) => { wRef.current = w; setWidth(w); };
  const commit = (w: number) => { setW(w); lsSet(key, String(w)); setAuto(false); };
  const stop = () => { drag.current = null; setDragging(false); document.body.style.cursor = ''; document.body.style.userSelect = ''; };
  const undo = (was: number) => { setW(was); setAuto(!lsGet(key)); };
  // 끄는 도중에 손잡이가 사라지면(Esc 로 패널을 닫음) 놓았다는 이벤트가 오지 않음: 끌기를 그만두고 끌기 전 크기로
  const gone = useCallback((el: HTMLDivElement | null) => { if (!el && drag.current) { undo(drag.current.was); stop(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps -- key 는 바뀌지 않음

  const handle = (
    <div
      ref={gone}
      role="separator"
      aria-orientation={top ? 'horizontal' : 'vertical'}
      aria-valuenow={width}
      aria-valuemin={min}
      tabIndex={0}
      title={top ? t('드래그해서 높이 조절, 더블클릭으로 기본값') : t('드래그해서 너비 조절, 더블클릭으로 기본값')}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        // 시작 폭은 저장값이 아니라 화면에 실제로 보이는 폭 (CSS min() 으로 줄어 있을 수 있음)
        const shown = top ? 0 : e.currentTarget.parentElement?.getBoundingClientRect().width;
        drag.current = { x: at(e), w: shown ? Math.round(shown) : clamp(wRef.current), was: wRef.current };
        setDragging(true);
        document.body.style.cursor = top ? 'row-resize' : 'col-resize';
        document.body.style.userSelect = 'none';
      }}
      onPointerMove={(e) => { if (drag.current) { setW(clamp(drag.current.w + dir * (at(e) - drag.current.x))); setAuto(false); } }} // auto 면 쓰는 쪽이 이 너비를 보지 않아 끄는 동안 따라오지 않음
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => { setW(def); lsSet(key, ''); setAuto(true); }}
      onKeyDown={(e: KeyboardEvent) => {
        const fwd = top ? 'ArrowDown' : 'ArrowRight';
        if (e.key !== fwd && e.key !== (top ? 'ArrowUp' : 'ArrowLeft')) return;
        e.preventDefault();
        e.stopPropagation(); // 창의 화살표 이동(파일 고르기)까지 가지 않게
        // 끌 때와 같이 화면에 보이는 폭에서 시작 (auto 나 CSS min() 이면 저장값과 다름)
        const shown = top ? 0 : e.currentTarget.parentElement?.getBoundingClientRect().width;
        commit(clamp((shown ? Math.round(shown) : wRef.current) + (e.key === fwd ? dir : -dir) * 16));
      }}
      className={`group absolute z-10 flex outline-none ${top ? 'inset-x-0 -top-[3px] h-[6px] cursor-row-resize items-center' : `inset-y-0 w-[6px] cursor-col-resize justify-center ${side === 'left' ? '-left-[3px]' : '-right-[3px]'}`}`}
    >
      <span className={`${top ? 'h-0.5 w-full' : 'h-full w-0.5'} ${dragging ? 'bg-brand' : 'bg-transparent group-hover:bg-brand group-focus-visible:bg-brand'}`} />
    </div>
  );
  function end(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    stop();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (at(e) === d.x) undo(d.was); else commit(wRef.current); // 누르기만 했으면 저장하지 않음 (정한 적 없는 너비가 기본값으로 굳지 않게)
  }
  return { width, handle, dragging, auto };
}
