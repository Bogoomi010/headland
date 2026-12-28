// 화면을 덮는 큰 창(코드 뷰, blame, 비교, 충돌 해결)의 공용 틀: 바깥 클릭과 Esc 로 닫힘
// 바깥은 누를 때(mousedown) 닫음: click 으로 받으면 안의 코드를 끌어 고르다 바깥에서 놓은 것도 바깥 click 이 됨 (Sheet 와 옆에 붙는 변경 내용 패널도 같음)
// 앱의 맨 바깥 칸에 붙임: 상세 패널(z-10) 안에서 열면 아래 버튼 줄이 창 위에 그려져 코드의 끝이 가려짐
import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEsc, useTrap } from './useEsc';

export default function Overlay({ onClose, className = '', children }: { onClose: () => void; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEsc(onClose);
  useTrap(box, '[data-scroll]'); // 글이 스크롤되는 칸이 포커스를 받아 화살표와 PageDown 이 바로 먹음
  return createPortal(
    <div ref={box} tabIndex={-1} data-diff-modal className={`fixed inset-x-0 top-(--ga-sheet-top) bottom-0 z-30 flex animate-fade bg-black/45 p-3.5 outline-none ${className}`} onMouseDown={(e) => { if (e.button === 0 && e.target === e.currentTarget) onClose(); }}>
      {children}
    </div>,
    document.getElementById('root')?.firstElementChild ?? document.body,
  );
}
