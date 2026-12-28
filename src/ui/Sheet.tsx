// 오른쪽에서 열리는 시트. left 는 시트 왼쪽에 붙는 보조 패널(변경 내용)
// 왼쪽 가장자리를 드래그해 너비 조절(왼쪽으로 끌면 넓어짐), 더블클릭은 기본값, 너비는 ga.sheet.width 에 저장
// 너비는 --sheet-w 로도 내보내 보조 패널(DiffPanel)이 남는 폭에 맞춤
import { useRef, type CSSProperties, type ReactNode } from 'react';
import Button from './Button';
import Pic, { type PicName } from './Pic';
import { useDragWidth } from './useDragWidth';
import { useTrap } from './useEsc';
import { t } from '../i18n';

export default function Sheet({ title, pic, onClose, left, children }: { title: string; pic?: PicName; onClose: () => void; left?: ReactNode; children: ReactNode }) {
  const { width, handle } = useDragWidth('ga.sheet.width', 560, 420, () => window.innerWidth - 120);
  const box = useRef<HTMLDivElement>(null);
  useTrap(box); // 키보드로 열면 시트부터 Tab 이 돌게 (보조 패널 포함)
  // 창이 작아져도 넘치지 않게 CSS 로 한 번 더 제한. 왼쪽에 120px 은 남기되(눌러서 닫는 곳), 그러면 400px 도 안 되는 좁은 창에서는 창 너비까지 씀
  const w = `min(${width}px, max(100vw - 120px, min(100vw, 400px)))`;
  return (
    <div
      ref={box}
      tabIndex={-1}
      style={{ ['--sheet-w' as string]: w } as CSSProperties}
      className="outline-none fixed inset-x-0 top-(--ga-sheet-top) bottom-(--ga-bottom) z-10 flex animate-fade justify-end bg-black/35 isle:gap-3 isle:p-3.5 isle:pt-1 isle:pb-4.5 isle:shadow-[0_calc(-1*var(--ga-sheet-top))_0_var(--veil),0_var(--ga-bottom)_0_var(--veil)]"
      onMouseDown={(e) => { if (e.button === 0 && e.target === e.currentTarget) onClose(); }}
    >
      {left}
      <section role="dialog" aria-modal="true" aria-label={title} style={{ width: w }} className="relative ga-plate flex h-full flex-none animate-slide flex-col border-l border-line bg-canvas shadow-subtle isle:overflow-hidden isle:bg-surface">
        {handle}
        <div className="flex items-center justify-between border-b border-line bg-surface px-5 py-3.5 isle:px-4 isle:py-2.5">
          <h2 className="m-0 flex items-center gap-2 font-display text-title font-semibold">{pic && <Pic of={pic} />}{title}</h2>
          <Button data-x="" size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        {children}
      </section>
    </div>
  );
}
