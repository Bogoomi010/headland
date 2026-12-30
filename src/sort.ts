// 탐색기식 파일 정렬 (순수 로직)
export type SortKey = 'name' | 'type' | 'path' | 'change';
export type SortState = { key: SortKey; asc: boolean };
type Info = { path: string; add?: number; del?: number; bin?: boolean };

const col = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });
/** 이름순: 숫자는 수로(file2, file10), 대소문자 구분 없이. git 이 준 바이트 순서 대신 목록과 고르기 상자가 함께 씀 */
export const byName = (a: string, b: string) => col.compare(a, b);
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const dir = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);

export function extOf(path: string): string {
  const b = base(path);
  const i = b.lastIndexOf('.');
  return i < 0 ? '' : b.slice(i + 1).toLowerCase();
}

function change(i: Info): number {
  return i.bin || i.add === undefined || i.del === undefined ? -1 : i.add + i.del;
}

export function sortFiles<T>(items: T[], s: SortState, get: (t: T) => Info): T[] {
  const primary = (a: Info, b: Info): number => {
    switch (s.key) {
      case 'name': return col.compare(base(a.path), base(b.path));
      case 'type': { const x = extOf(a.path), y = extOf(b.path); return col.compare(x, y) || (x < y ? -1 : x > y ? 1 : 0); } // .1 과 .01 은 숫자로는 같지만 다른 묶음
      case 'path': return col.compare(dir(a.path), dir(b.path)) || col.compare(base(a.path), base(b.path));
      case 'change': return change(a) - change(b);
    }
  };
  return items
    .map((t) => ({ t, i: get(t) }))
    .sort((x, y) => (s.asc ? 1 : -1) * primary(x.i, y.i) || (s.key === 'type' ? col.compare(base(x.i.path), base(y.i.path)) : 0) || col.compare(x.i.path, y.i.path))
    .map((x) => x.t);
}
