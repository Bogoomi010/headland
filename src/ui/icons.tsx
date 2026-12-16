// 레일, ref 알약이 함께 쓰는 인라인 SVG 아이콘 (색은 currentColor)
import type { ReactNode } from 'react';
type P = { size?: number; className?: string };
const base = (size: number) => ({ viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const });

export const TagIcon = ({ size = 12, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden><path d="M2 2h5.5l6.5 6.5-5.5 5.5L2 7.5z" /><circle cx="5.2" cy="5.2" r="0.9" fill="currentColor" stroke="none" /></svg>
);
export const CloudIcon = ({ size = 12, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden><path d="M4.5 12.5a3 3 0 0 1-.3-6 4 4 0 0 1 7.6 1 2.5 2.5 0 0 1-.3 5z" /></svg>
);
export const LaptopIcon = ({ size = 12, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden><rect x="3" y="3" width="10" height="7" rx="1" /><path d="M1.5 13h13" /></svg>
);
export const ChevronIcon = ({ size = 12, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden><path d="M6 4l4 4-4 4" /></svg>
);
export const FolderIcon = ({ size = 12, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden><path d="M2 4.5V12a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3.5H3a1 1 0 0 0-1 1z" /></svg>
);
export const FileIcon = ({ size = 12, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden><path d="M9.5 1.8H4a1 1 0 0 0-1 1v10.4a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5.3z" /><path d="M9.5 1.8v3.5H13" /></svg>
);
export const SearchIcon = ({ size = 12, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></svg>
);
export const DotsIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} strokeWidth={2.4} className={`flex-none ${className ?? ''}`} aria-hidden><path d="M3 8h.01M8 8h.01M13 8h.01" /></svg>
);
export const ClockIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3l2 1.5" /></svg>
);

// 상단 툴바 아이콘 (SourceTree식 큰 버튼)
const I = (d: ReactNode) => ({ size = 20, className }: P) => (
  <svg {...base(size)} className={`flex-none ${className ?? ''}`} aria-hidden>{d}</svg>
);
export const FetchIcon = I(<><path d="M4.5 11.5a3 3 0 0 1-.3-6 4 4 0 0 1 7.6 1 2.5 2.5 0 0 1-.3 5" /><path d="M8 8v6M6 12l2 2 2-2" /></>);
export const PullIcon = I(<><circle cx="8" cy="8" r="6.2" /><path d="M8 4.8v6.2M5.5 8.6 8 11l2.5-2.4" /></>);
export const PushIcon = I(<><circle cx="8" cy="8" r="6.2" /><path d="M8 11.2V5M5.5 7.4 8 5l2.5 2.4" /></>);
export const ChangesIcon = I(<><path d="M9.5 1.8H4a1 1 0 0 0-1 1v10.4a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5.3z" /><path d="M9.5 1.8v3.5H13M8 6.8v4M6 8.8h4M6 12.4h4" /></>);
export const StashIcon = I(<><rect x="1.8" y="2.5" width="12.4" height="3.2" rx="0.8" /><path d="M2.8 5.7v7a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1v-7M6.5 8.6h3" /></>);
export const ListIcon = I(<path d="M2.5 4h.01M2.5 8h.01M2.5 12h.01M5.5 4h8M5.5 8h8M5.5 12h8" />);
export const BranchIcon = I(<><circle cx="4.5" cy="3.5" r="1.6" /><circle cx="4.5" cy="12.5" r="1.6" /><circle cx="11.5" cy="5" r="1.6" /><path d="M4.5 5.1v5.8M11.5 6.6c0 2.6-2.2 3.4-6.4 4.4" /></>);
// 범위 선택: 현재 branch 는 한 줄기, 모든 branch 는 여러 줄기가 모이는 모양
export const OneBranchIcon = I(<><circle cx="8" cy="4" r="1.6" /><circle cx="8" cy="12" r="1.6" /><path d="M8 1v1.4M8 5.6v4.8M8 13.6V15" /></>);
export const AllBranchesIcon = I(<><circle cx="8" cy="12.5" r="1.6" /><circle cx="3" cy="3.5" r="1.4" /><circle cx="8" cy="3.5" r="1.4" /><circle cx="13" cy="3.5" r="1.4" /><path d="M8 4.9v6M3 4.9c0 3.2 5 3.4 5 6M13 4.9c0 3.2-5 3.4-5 6" /></>);
export const MergeIcon = I(<><circle cx="4.5" cy="3.5" r="1.6" /><circle cx="4.5" cy="12.5" r="1.6" /><circle cx="11.5" cy="11" r="1.6" /><path d="M4.5 5.1v5.8M5.3 4.9c1 3.3 3.2 5.2 4.6 5.8" /></>);
export const TagLargeIcon = I(<><path d="M2 2h5.5l6.5 6.5-5.5 5.5L2 7.5z" /><circle cx="5.2" cy="5.2" r="0.9" fill="currentColor" stroke="none" /></>);
export const ReflogIcon = I(<><path d="M2.6 8a5.4 5.4 0 1 0 1.7-3.9" /><path d="M2.4 2v2.7h2.7" /><path d="M8 5.2v3l2 1.3" /></>);
export const DiscardIcon = I(<><path d="M5 3.5 2.2 6.3 5 9.1" /><path d="M2.4 6.3h7.1a4 4 0 0 1 0 8H6.5" /></>);
export const IgnoreIcon = I(<><path d="M9.5 1.8H4a1 1 0 0 0-1 1v10.4a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5.3z" /><path d="M9.5 1.8v3.5H13M5.8 12l4.4-4.4" /></>);
export const SettingsIcon = I(<><path d="M2 4.5h6.8M12.2 4.5H14M2 11.5h1.8M7.2 11.5H14" /><circle cx="10.5" cy="4.5" r="1.7" /><circle cx="5.5" cy="11.5" r="1.7" /></>);
export const FolderLargeIcon = I(<path d="M2 4.5V12a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3.5H3a1 1 0 0 0-1 1z" />);
export const TerminalIcon = I(<><rect x="1.8" y="2.5" width="12.4" height="11" rx="1.2" /><path d="M4.6 6.2 6.8 8l-2.2 1.8M8.4 10.2h3" /></>);
export const MapIcon = I(<><path d="M8 1.8 13.4 4.9v6.2L8 14.2 2.6 11.1V4.9z" /><path d="M8 8v6.2M8 8 2.6 4.9M8 8l5.4-3.1" /></>);
export const RefreshIcon = I(<><path d="M13.2 6.5A5.4 5.4 0 0 0 3.4 5M2.8 9.5a5.4 5.4 0 0 0 9.8 1.5" /><path d="M3.2 2.4v2.8H6M12.8 13.6v-2.8H10" /></>);
// 설정 메뉴의 배경 줄: 이미지 고르기, 배경 초기화(반시계 방향 원형 화살표)
export const ImageIcon = I(<><rect x="2" y="2.5" width="12" height="11" rx="1.5" /><circle cx="10.6" cy="6" r="0.9" fill="currentColor" stroke="none" /><path d="M2.3 11.3l3.3-3.3a1 1 0 0 1 1.4 0l4.6 4.6" /><path d="M9.7 10.3l.9-.9a1 1 0 0 1 1.4 0l1.7 1.7" /></>);
export const ResetIcon = I(<><path d="M13.3 7.3a5.35 5.35 0 1 0-.35 2.7" /><path d="M13.3 13.3V10H10" /></>);
// 심플 변경 창의 두 카드 사이: 오른쪽(stage)과 왼쪽(unstage) 화살표
export const SwapIcon = I(<><path d="M2.5 5h11M10.8 2.3 13.5 5l-2.7 2.7" /><path d="M13.5 11h-11M5.2 8.3 2.5 11l2.7 2.7" /></>);
// 제목 표시줄의 창 고정(항상 위): 압정
export const PinIcon = I(<><path d="M9.8 2.6 13.4 6.2" /><path d="M10.4 3.2 7.6 6 4.9 7 3.8 8.1l4.1 4.1L9 11.1l1-2.7 2.8-2.8" /><path d="M5.8 10.2 2.8 13.2" /></>);
// 제목 표시줄의 업데이트 준비 완료: 아래 화살표와 받침
export const DownloadIcon = I(<><path d="M8 2v8.5M4.5 7 8 10.5 11.5 7" /><path d="M2.5 13.5h11" /></>);
