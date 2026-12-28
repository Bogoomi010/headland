// 커밋 연결 그래프 계산 (순수 로직, DOM, tauri 의존 없음)

export type Commit = { hash: string; parents: string[]; refs: string[]; subject: string; author: string; time: number };
// 행 r의 y 중심에서 행 r+1 의 y 중심까지 그려지는 선. hash=선이 향하는 부모, child=그 선을 시작한 커밋
export type Edge = { fromLane: number; toLane: number; color: number; kind: 'straight' | 'merge' | 'fork'; hash?: string; child?: string; name?: string };
export type Row = { commit: Commit; lane: number; color: number; edges: Edge[]; isMerge: boolean };

// parseLog 가 읽는 git log 인자. --decorate-refs 를 직접 주어야 사용자 설정(log.excludeDecoration, log.initialDecorationSet)이 %D 에서 branch 를 빼거나 다른 ref 를 넣지 않음
export const LOG_ARGS = ['--format=%H%x1f%P%x1f%D%x1f%s%x1f%an%x1f%at%x1e', ...['HEAD', 'refs/heads', 'refs/remotes', 'refs/tags'].map((r) => `--decorate-refs=${r}`)];
// 위 인자로 받은 git log 출력 파싱
// none: 메시지가 빈 commit 의 제목 자리에 적을 글
export function parseLog(raw: string, none = ''): Commit[] {
  const out: Commit[] = [];
  // 제목에 \x1e, \x1f 가 든 commit 이 있음: 기록은 줄 끝의 \x1e 에서만 나누고(제목에는 줄바꿈이 없음), 제목은 앞의 셋과 뒤의 둘을 뺀 가운데 전부
  for (const rec of raw.split(/\x1e(?=\r?\n|$)/)) {
    const [hash, parents, decor, ...rest] = rec.replace(/^\n+/, '').split('\x1f');
    if (!hash) continue;
    const [author, at] = rest.splice(-2), subject = rest.join('\x1f');
    const refs: string[] = [];
    for (const r of (decor ?? '').split(', ').filter(Boolean)) {
      if (r.startsWith('HEAD -> ')) refs.push('HEAD', r.slice(8));
      else if (r !== 'grafted') refs.push(r); // grafted: 얕게 받은(shallow) 저장소의 끝 commit 에 git 이 붙이는 표시 (ref 가 아님)
    }
    out.push({ hash, parents: (parents ?? '').split(' ').filter(Boolean), refs, subject: subject || none, author: author ?? '', time: Number(at) || 0 });
  }
  return out;
}

export function pickOwnerRef(refs: string[]): string | null {
  // TODO(human): 여러 ref가 같은 커밋을 가리킬 때 레인 이름을 정할 우선순위
  return refs.find((r) => r !== 'HEAD' && !r.startsWith('tag: ')) ?? null;
}

type Lane = { h: string | null; child: string; color: number; name?: string };
const MERGE_RE = /Merge (?:remote-tracking )?branch '([^']+)'/;

export const LANE_COLORS = 100;
export const hueOf = (i: number) => Math.round((i * 137.508) % 360); // 색 번호 → 색상(도). 이웃 번호끼리도 멀게 황금각으로 흩음

const far = (x: number, from: number[], gap: number) => from.every((y) => { const d = Math.abs(hueOf(x) - hueOf(y)); return x !== y && Math.min(d, 360 - d) >= gap; });
const TRUNKS = [/^([^/]+\/)?(main|master)$/, /^([^/]+\/)?(develop|trunk)$/]; // 줄기 branch (앞의 것이 먼저)

// 위상 정렬된 커밋 목록 -> 행별 레인/선. 색은 100색 중 해시로 고름(새로고침해도 같은 색):
// - 새 레인: 시작 커밋 해시로. 첫 부모로 이어지는 동안 유지
// - 브랜치 머리 커밋: 그 브랜치 이름으로 새 색 → 한 줄기에 브랜치가 여럿 있어도 브랜치마다 다른 색
// 고른 색이 다른 살아 있는 레인이나 다른 브랜치의 색과 비슷하면(색상 차이 50도, 안 되면 28도, 14도 안) 다음 색으로 비킴. 브랜치가 많아 자리가 없으면 나란한 레인끼리만 멀게, 그것도 안 되면 같은 색만 피함
// remotes: 원격 branch 이름들 (없으면 이름의 모양으로만 봄: feature/login 이 login 의 원격으로 보일 수 있음)
export function layout(commits: Commit[], keep = new Map<string, number>(), remotes?: Set<string>): { rows: Row[]; maxLanes: number; laneName: Map<number, string> } {
  const lanes: Lane[] = [];
  const rows: Row[] = [];
  const laneName = new Map<number, string>();
  const byName = new Map<string, number>();
  const pick = (seed: string, self = -1) => {
    let h = 2166136261; // FNV-1a
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    const first = (h >>> 0) % LANE_COLORS, live = lanes.filter((l, i) => i !== self && l.h !== null).map((l) => l.color), all = [...live, ...(byName.size < LANE_COLORS ? new Set([...byName.values(), ...keep.values()]) : [])];
    const tries: [number[], number][] = [[all, 50], [all, 28], [all, 14], ...(live.length ? [[live, 28], [live, 14]] as [number[], number][] : []), [all, 0], [live, 0]];
    for (const [from, gap] of tries) for (let n = 0; n < LANE_COLORS; n++) if (far((first + n) % LANE_COLORS, from, gap)) return (first + n) % LANE_COLORS;
    return first;
  };
  const newColor = (seed: string) => pick(seed);
  const nameColor = (name: string, self: number) => {
    let c = byName.get(name);
    if (c === undefined) { c = pick(name, self); byName.set(name, c); }
    return c;
  };
  const freeSlot = () => {
    const i = lanes.findIndex((l) => l.h === null);
    if (i >= 0) return i;
    lanes.push({ h: null, child: '', color: 0 });
    return lanes.length - 1;
  };
  let maxLanes = 1;
  // git 은 HEAD 의 branch 를 맨 앞에 적음: 그대로 고르면 checkout 할 때마다 레인 색이 바뀜. 짧은 이름부터(로컬이 그 원격보다 먼저) 늘 같은 순서로
  const refsOf = (c: Commit) => c.refs.filter((n) => !n.endsWith('/HEAD')).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  const twin = (l: string, r: string) => r.endsWith('/' + l) && (!remotes || remotes.has(r)); // r 이 로컬 branch l 의 원격
  // 같은 줄의 위쪽에 로컬 branch 가 있는 원격(dev 아래의 origin/dev)은 줄을 이어받지 않음: 이어받으면 commit 할 때마다 그 아래 기록이 통째로 다른 색이 되었다가 push 하면 돌아옴
  const heir = (now: string | undefined, next: string | null) => (next && !(now && twin(now, next)) ? next : now);
  // 줄기(main 등)의 첫 부모 줄은 그 위의 branch 머리를 이어받음: 옛 commit 에서 갈라져 나간 branch 가 먼저 나와도, 갈라진 곳 아래의 기록이 그 branch 의 색과 이름을 갖지 않게
  const at = new Map(commits.map((c) => [c.hash, c])), trunkAt = new Map<string, string>();
  for (const re of TRUNKS) for (const c of commits) {
    if (!c.refs.some((n) => !n.startsWith('tag: ') && re.test(n))) continue;
    let name = '';
    for (let x: Commit | undefined = c; x && !trunkAt.has(x.hash); x = at.get(x.parents[0])) { name = heir(name, pickOwnerRef(refsOf(x))) ?? ''; trunkAt.set(x.hash, name); }
  }
  const owners = commits.map((c) => trunkAt.get(c.hash) ?? pickOwnerRef(refsOf(c)));
  const ownerOf = new Map(commits.map((c, i) => [c.hash, owners[i]]));
  // 겹친 색은 먼저 고른 쪽이 가지므로 이름순으로 미리 정해 둠: commit 해서 줄 순서가 바뀌어도 branch 의 색은 그대로. 줄기 branch 가 먼저: 새 branch 를 만들어도 main 의 색은 바뀌지 않게
  // keep: 앞서 그린 색. 다른 branch 가 생기거나 없어져도 이미 보던 branch 의 색은 그대로. 비슷한 색인지는 새 이름을 고를 때만 봄: branch 가 25개를 넘으면 모두 멀 수는 없어, 다시 견주면 그릴 때마다 줄줄이 바뀜
  const trunk = (n: string) => (TRUNKS.some((re) => re.test(n)) ? 0 : 1);
  // branch 를 지우거나 새로 checkout 해 줄의 이름이 dev 와 origin/dev 사이에서 바뀌면 앞의 색을 이어 씀
  const names = new Set(owners.filter((x) => x !== null)), kin = (n: string) => { for (const [m, c] of keep) if (!names.has(m) && (m.endsWith('/' + n) || n.endsWith('/' + m))) return c; };
  for (const n of [...names].sort((a, b) => Number(keep.has(b)) - Number(keep.has(a)) || trunk(a) - trunk(b) || (a < b ? -1 : 1))) {
    const k = keep.get(n) ?? kin(n), c = k !== undefined && (byName.size >= LANE_COLORS || far(k, [...byName.values()], 0)) ? k : pick(n); // 이름이 색보다 많으면 겹쳐도 보던 색 그대로
    byName.set(n, c);
    keep.set(n, c);
  }

  for (const [ci, c] of commits.entries()) {
    let lane = lanes.findIndex((l) => l.h === c.hash);
    if (lane < 0) {
      lane = freeSlot();
      const on = c.refs.length ? undefined : byName.get(ownerOf.get(c.parents[0]) ?? ''); // ref 없이 시작하는 줄은 commit 안 한 변경: 그 아래 branch 의 색
      lanes[lane] = { h: c.hash, child: '', color: on ?? newColor(c.hash) };
    }
    // 이 자리의 원격 branch(origin/dev)에서 갈라 만든 새 branch 가 먼저 나와도, 함께 기다리던 dev 의 줄이면 그 색으로 이어 감
    const owner = owners[ci], mate = owner ? lanes.find((l) => l.h === c.hash && l.name && byName.has(l.name) && twin(l.name, owner)) : undefined;
    // 같은 커밋을 기다리던 다른 레인은 여기로 합류: 직전 행의 선을 이 레인으로 돌려 끝맺음
    const prev = rows[rows.length - 1];
    lanes.forEach((l, j) => {
      if (j === lane || l.h !== c.hash) return;
      for (const e of prev?.edges ?? []) {
        if (e.toLane === j && e.hash === c.hash) { e.toLane = lane; if (e.kind === 'straight') e.kind = 'fork'; }
      }
      lanes[j] = { h: null, child: '', color: 0 };
    });

    const above = lanes[lane].name; // merge 제목에서 온 이름은 branch 가 아님: 그 아래의 origin/dev 는 제 색을 가짐
    if (mate) { lanes[lane].name = mate.name; lanes[lane].color = mate.color; }
    else if (owner && heir(above && byName.has(above) ? above : undefined, owner) === owner) { lanes[lane].name = owner; lanes[lane].color = nameColor(owner, lane); }

    const edges: Edge[] = [];
    lanes.forEach((l, i) => {
      if (i !== lane && l.h !== null) edges.push({ fromLane: i, toLane: i, color: l.color, kind: 'straight', hash: l.h, child: l.child, name: l.name });
    });
    const color = lanes[lane].color;
    const name = lanes[lane].name;
    const p0 = c.parents[0];
    if (p0) {
      lanes[lane] = { h: p0, child: c.hash, color, name };
      edges.push({ fromLane: lane, toLane: lane, color, kind: 'straight', hash: p0, child: c.hash, name });
    } else {
      lanes[lane] = { h: null, child: '', color: 0 };
    }
    c.parents.slice(1).forEach((p, n) => {
      const k = lanes.findIndex((l) => l.h === p);
      if (k >= 0) {
        edges.push({ fromLane: lane, toLane: k, color: lanes[k].color, kind: 'merge', hash: p, child: c.hash, name: lanes[k].name });
        return;
      }
      const nm = n === 0 ? c.subject.match(MERGE_RE)?.[1] : undefined;
      const nl = freeSlot();
      const col = byName.get(ownerOf.get(p) ?? '') ?? keep.get(nm ?? '') ?? newColor(p); // 합친 commit 이 branch 머리면 그 branch 의 색 (아래에서 이어지는 줄과 같게), 지운 branch 면 있을 때의 색
      lanes[nl] = { h: p, child: c.hash, color: col, name: nm };
      if (nm) laneName.set(nl, nm);
      edges.push({ fromLane: lane, toLane: nl, color: col, kind: 'merge', hash: p, child: c.hash, name: nm });
    });

    maxLanes = Math.max(maxLanes, lanes.length);
    rows.push({ commit: c, lane, color, edges, isMerge: c.parents.length > 1 });
  }
  return { rows, maxLanes, laneName };
}

/** 자식 commit 에서 부모 commit 까지 이어진 선 하나. at: 시작 줄, lanes: 줄마다 지나는 레인 (첫 값이 시작 레인), e: 색과 양끝 */
export type Link = { at: number; lanes: number[]; e: Edge };
// 줄마다 끊긴 선을 한 줄기로 묶음: 그대로 그리면 요소가 줄 수 x 레인 수라 branch 가 수백 개인 저장소에서 화면이 멈춤
export function links(rows: Row[]): Link[] {
  const out: Link[] = [];
  const last = new Map<string, Link>();
  rows.forEach((r, i) => {
    for (const e of r.edges) {
      const key = `${e.child} ${e.hash}`, l = last.get(key);
      if (l && l.at + l.lanes.length - 1 === i && l.lanes[l.lanes.length - 1] === e.fromLane) { l.lanes.push(e.toLane); continue; }
      const n = { at: i, lanes: [e.fromLane, e.toLane], e };
      out.push(n);
      last.set(key, n);
    }
  });
  return out;
}

/** 줄 i 의 위쪽(low = false) 또는 아래쪽 절반에서 이 레인을 지나는 선의 branch 이름. 지워진 branch 는 merge commit 제목에 남은 이름, 모르면 '' */
export function nameAt(rows: Row[], i: number, low: boolean, lane: number): string {
  const es = (low ? rows[i] : rows[i - 1])?.edges.filter((e) => (low ? e.fromLane : e.toLane) === lane) ?? [];
  return (es.find((e) => e.kind === 'straight') ?? es[0])?.name ?? '';
}

function walk(start: string, next: (h: string) => string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const h = stack.pop()!;
    if (seen.has(h)) continue;
    seen.add(h);
    stack.push(...next(h));
  }
  return seen;
}

// 조상 (자기 자신 포함, 불러온 범위 안)
export function reachable(commits: Commit[], fromHash: string): Set<string> {
  const parents = new Map(commits.map((c) => [c.hash, c.parents]));
  return walk(fromHash, (h) => (parents.get(h) ?? []).filter((p) => parents.has(p)));
}

// 자손 (자기 자신 포함)
export function descendants(commits: Commit[], fromHash: string): Set<string> {
  const kids = new Map<string, string[]>();
  for (const c of commits) for (const p of c.parents) kids.set(p, [...(kids.get(p) ?? []), c.hash]);
  return walk(fromHash, (h) => kids.get(h) ?? []);
}

// ---------- branch 가 많을 때의 히스토리 줄 ----------

/** 레인 간격(px): 평소 18. 레인이 많아 레인 칸이 목록 너비의 40% 를 넘으면 그 안에 들어오게 좁힘 (4 아래는 소수로). pad 는 레인 칸의 좌우 여백 */
// ponytail: 레인이 수백 개면 선이 겹쳐 띠처럼 보임 (점은 줄마다 하나라 보임). 하나씩 가려 봐야 하면 레인 칸만 옆으로 스크롤하게 바꿀 것
export const laneGap = (listW: number, lanes: number, pad: number) => {
  const gap = (listW * 0.4 - pad * 2) / Math.max(1, lanes);
  return listW > 0 ? Math.max(0, Math.min(18, gap < 4 ? gap : Math.floor(gap))) : 18;
};

/** 줄마다 글이 시작하는 레인 수: 그 둘레(앞뒤 10줄)에서 선이 지나는 데까지만 비움. 아래쪽에 레인이 많다고 위쪽 줄의 메시지까지 밀려나지 않게. 8개까지는 늘 비우고 4개씩 올려 글의 왼쪽 끝이 자주 어긋나지 않게 함 */
export function textLanes(rows: Row[], maxLanes: number): number[] {
  const used = rows.map((r) => r.edges.reduce((m, e) => Math.max(m, e.fromLane, e.toLane), r.lane) + 1);
  return used.map((_, i) => Math.min(maxLanes, Math.max(8, Math.ceil(Math.max(...used.slice(Math.max(0, i - 10), i + 11)) / 4) * 4)));
}

/** 줄에 알약으로 보일 ref 개수: 글 칸(목록 너비에서 레인 칸을 뺀 것)이 좁을수록 적게. 넘는 것은 +N 으로 묶음 (전부는 말풍선과 상세 패널에) */
export const pillMax = (textW: number) => (textW < 300 ? 1 : textW < 560 ? 2 : textW < 900 ? 3 : 4);
