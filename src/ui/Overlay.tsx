// 화면을 덮는 큰 창(코드 뷰, blame, 비교, 충돌 해결)의 공용 틀: 바깥 클릭과 Esc 로 닫힘
import { useRef, type ReactNode } from 'react';
import { useEsc, useTrap } from './useEsc';

export default function Overlay({ onClose, className = '', children }: { onClose: () => void; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEsc(onClose);
  useTrap(box, '[data-scroll]'); // 글이 스크롤되는 칸이 포커스를 받아 화살표와 PageDown 이 바로 먹음
  return (
    <div ref={box} tabIndex={-1} data-diff-modal className={`fixed inset-x-0 top-(--ga-sheet-top) bottom-0 z-30 flex animate-fade bg-black/45 p-3.5 outline-none ${className}`} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {children}
    </div>
  );
}
