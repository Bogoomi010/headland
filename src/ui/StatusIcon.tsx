// 파일 상태 아이콘: 색 네모 안에 모양. 글자(수정, 새 파일 등)는 툴팁과 읽기 프로그램용 이름으로만
// M 수정 = 연필, A 추가와 ? 새 파일 = 더하기, D 삭제 = 빼기, R 이름 변경 = 화살표, C 복사 = 겹친 네모, U 충돌 = 느낌표, T 유형 변경 = 맞바꿈
import type { ReactNode } from 'react';

const WARN = 'bg-warn-subtle text-warn', OK = 'bg-success-subtle text-success-ink', BAD = 'bg-danger-subtle text-danger', BRAND = 'bg-brand-subtle text-brand-dark';
const PLUS = <path d="M8 3.5v9M3.5 8h9" />;
const KIND: Record<string, [color: string, shape: ReactNode]> = {
  M: [WARN, <path d="M3 13l.5-2.6 7-7 2.1 2.1-7 7z" />],
  A: [OK, PLUS],
  '?': [OK, PLUS],
  D: [BAD, <path d="M3.5 8h9" />],
  R: [BRAND, <path d="M3 8h10M9.5 4.5 13 8l-3.5 3.5" />],
  C: [BRAND, <><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1" /><path d="M3 10.5V3h7.5" /></>],
  U: ['bg-danger text-white', <path d="M8 3v6.5M8 12.5h.01" />],
  T: [WARN, <path d="M3 6h9.5L10 3.5M13 10H3.5L6 12.5" />],
};

export default function StatusIcon({ code, label }: { code: string; label: string }) {
  const [color, shape] = KIND[code] ?? KIND.M;
  return (
    <span role="img" aria-label={label} title={label} data-status={code} className={`grid size-5 flex-none place-items-center rounded-badge ${color}`}>
      <svg viewBox="0 0 16 16" width={12} height={12} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{shape}</svg>
    </span>
  );
}
