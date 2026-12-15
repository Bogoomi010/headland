// 오래 갈라져 사는 branch 여러 개 다루기: 변경이 든 branch 창, branch 비교표, 파일의 branch 별 보기가 함께 쓰는 계산 (React, git 의존 없음)

export type BranchRef = { name: string; ref: string; remote: boolean }; // ref: refs/heads/… 또는 refs/remotes/…
export type Hit = { hash: string; subject: string; time: number; same: boolean }; // Rust 의 same_change 결과

// 견줄 branch 목록: 로컬 branch 모두와, 어느 로컬 branch 도 추적하지 않는 원격 branch (추적 중인 원격 branch 는 로컬 것과 대개 같아 줄만 늘림)
export function branchRefs(locals: { name: string; upstream: string }[], remotes: string[], all = false): BranchRef[] {
  const tracked = new Set(locals.map((l) => l.upstream).filter(Boolean));
  return [
    ...locals.map((l) => ({ name: l.name, ref: `refs/heads/${l.name}`, remote: false })),
    ...remotes.filter((r) => all || !tracked.has(r)).map((r) => ({ name: r, ref: `refs/remotes/${r}`, remote: true })),
  ];
}

// branch 하나에 그 변경이 어떻게 들어 있는지
// has: 그 commit 자체가 들어 있음. same: 해시는 다르지만 변경 내용이 같은 commit 이 있음. moved: 옮긴 흔적은 있는데 내용이 다름. none: 없음
export type Where = { kind: 'has' } | { kind: 'same' | 'moved'; hit: Hit } | { kind: 'none' };
export const RANK = { has: 0, same: 1, moved: 2, none: 3 } as const;

// contains: 그 commit 이 든 ref 들. hitRefs: 같은 변경을 담은 commit 마다 그것이 든 ref 들 (hits 와 같은 순서, 내용이 같은 것이 앞)
export function whereIs(refs: BranchRef[], contains: Set<string>, hits: Hit[], hitRefs: Set<string>[]): (BranchRef & { where: Where })[] {
  return refs
    .map((b) => {
      if (contains.has(b.ref)) return { ...b, where: { kind: 'has' } as Where };
      const i = hitRefs.findIndex((s) => s.has(b.ref));
      return { ...b, where: (i < 0 ? { kind: 'none' } : { kind: hits[i].same ? 'same' : 'moved', hit: hits[i] }) as Where };
    })
    .sort((a, b) => RANK[a.where.kind] - RANK[b.where.kind] || Number(a.remote) - Number(b.remote) || a.name.localeCompare(b.name));
}

// 파일의 branch 별 보기: 내용(blob 해시)이 같은 branch 끼리 묶음. 많은 묶음이 앞, 그 파일이 없는 branch 들('')은 맨 뒤
export type BlobGroup = { blob: string; refs: BranchRef[] };
export function groupByBlob(rows: { ref: BranchRef; blob: string }[]): BlobGroup[] {
  const by = new Map<string, BranchRef[]>();
  for (const r of rows) by.set(r.blob, [...(by.get(r.blob) ?? []), r.ref]);
  return [...by].map(([blob, refs]) => ({ blob, refs })).sort((a, b) => Number(!a.blob) - Number(!b.blob) || b.refs.length - a.refs.length || a.refs[0].name.localeCompare(b.refs[0].name));
}

// `git ls-tree <ref> -- <파일>` 한 줄(`<mode> <type> <해시>\t<경로>`)에서 blob 해시. 파일이 없거나 폴더면 ''
export const blobOf = (out: string | null) => /^\d+ blob ([0-9a-f]+)\t/.exec(out ?? '')?.[1] ?? '';

// 여럿을 차례로 돌리되 한 번에 n 개까지만 (branch 가 수십 개일 때 git 프로세스를 한꺼번에 띄우지 않게)
export async function pool<T>(items: T[], n: number, run: (item: T, i: number) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; await run(items[i], i); } }));
}
