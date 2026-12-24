// 이름을 `/` 기준 폴더 트리로 묶는 순수 로직 (잎 먼저, 폴더 나중, 각 그룹은 자연 정렬. asIs 면 준 순서 그대로)

export type TreeNode<T> =
  | { kind: 'folder'; name: string; path: string; count: number; children: TreeNode<T>[] }
  | { kind: 'leaf'; name: string; full: string; item: T };

const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

export function buildTree<T>(items: T[], nameOf: (t: T) => string, asIs = false): TreeNode<T>[] {
  const root: TreeNode<T>[] = [];
  const folders = new Map<string, Extract<TreeNode<T>, { kind: 'folder' }>>();
  for (const item of items) {
    const full = nameOf(item);
    const parts = full.split('/');
    let list = root;
    let path = '';
    for (const seg of parts.slice(0, -1)) {
      path = path ? `${path}/${seg}` : seg;
      let f = folders.get(path);
      if (!f) {
        f = { kind: 'folder', name: seg, path, count: 0, children: [] };
        folders.set(path, f);
        list.push(f);
      }
      f.count++;
      list = f.children;
    }
    list.push({ kind: 'leaf', name: parts[parts.length - 1], full, item });
  }
  const sort = (list: TreeNode<T>[]) => {
    list.sort((a, b) => Number(a.kind === 'folder') - Number(b.kind === 'folder') || (asIs ? 0 : collator.compare(a.name, b.name)));
    for (const n of list) if (n.kind === 'folder') sort(n.children);
  };
  sort(root);
  return root;
}
