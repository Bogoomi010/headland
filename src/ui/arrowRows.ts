// 파일 목록의 키보드(비교, commit 상세, stash 공용): ↑, ↓ 는 이웃한 줄로 옮겨 그 줄을 누름, 단추가 아닌 줄에서는 Enter 도 누름
import type { KeyboardEvent } from 'react';

export function arrowRows(e: KeyboardEvent<HTMLElement>) {
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-row]')];
  const at = rows.indexOf(e.target as HTMLElement);
  if (at < 0) return;
  const to = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Enter' && rows[at].tagName !== 'BUTTON' ? at : -1;
  if (!rows[to]) return;
  e.preventDefault();
  rows[to].focus();
  rows[to].click();
}
