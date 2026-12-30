// worktree 의 테마 (worktree 섬과, 그 안의 섬 지도의 branch 섬들): 땅 색, 어느 그림을 쓰는지, 어느 worktree 에 어느 테마를 줄지, 바뀐 줄 수에 따른 건물 크기.
// 그림은 src/assets/themes 의 <테마>_<칸>.webp (tools/planet/themes2.py 가 구움). 분재 정원만 마을 그림(src/assets/planet)을 그대로 씀. 이름은 ThemePicker
export type Slot = '1' | '2' | '3' | '4' | '5' | '6' | 'ta' | 'tb'; // 크기 1~6 건물, 나무 둘

// g = 땅, rim = 땅 가장자리와 칸 둘레, c1, c2 = 절벽. kind = 땅 색이 비슷해 헷갈리는 무리 (한 지도에 되도록 함께 쓰지 않음). f = 크기 4, 5, 6 건물의 배율
// 차례 = 테마 메뉴에 보이는 차례 (오래된 시대부터, 그다음 상상의 나라)
export const THEMES = {
  stoneage: { g: '#b9c27a', rim: '#e2d3a4', c1: '#8d7355', c2: '#6f5941', kind: 'olive', f: [1.12, 1.16, 1.2] },
  egypt: { g: '#f1d797', rim: '#fff0c8', c1: '#c9974f', c2: '#a87639', kind: 'sand', f: [1.15, 1.2, 1.2] },
  greek: { g: '#cfd98a', rim: '#f6ead0', c1: '#c3a98a', c2: '#a18768', kind: 'olive', f: [1.12, 1.12, 1.2] },
  maya: { g: '#6fbf73', rim: '#d9d3a0', c1: '#7d7448', c2: '#5f5836', kind: 'jungle', f: [1.12, 1.16, 1.2] },
  viking: { g: '#eaf3f8', rim: '#cfe3ee', c1: '#8796a8', c2: '#6c7a8d', kind: 'white', f: [1.12, 1.18, 1.2] },
  arabia: { g: '#f3c9a0', rim: '#fff1da', c1: '#cf9468', c2: '#ab744d', kind: 'sand', f: [1.12, 1.16, 1.2] },
  medieval: { g: '#a3d06a', rim: '#d8dbe2', c1: '#8c8f9c', c2: '#6d707e', kind: 'green', f: [1.12, 1.16, 1.2] },
  joseon: { g: '#d8cf9c', rim: '#f4ead0', c1: '#a89272', c2: '#877356', kind: 'olive', f: [1.12, 1.16, 1.2] },
  bonsai: { g: '#a9d86e', rim: '#fbe3ae', c1: '#a97149', c2: '#8a5a3c', kind: 'green', f: [1, 1.1, 1.3] },
  pirate: { g: '#ffe3a1', rim: '#fff6d8', c1: '#5fb7a4', c2: '#3f927f', kind: 'sand', f: [1.12, 1.16, 1.2] },
  west: { g: '#eb9f6b', rim: '#ffd6ac', c1: '#b85f3c', c2: '#93482c', kind: 'red', f: [1.12, 1.16, 1.2] },
  steam: { g: '#bcc48c', rim: '#e4d3b0', c1: '#8a6a58', c2: '#6d5146', kind: 'olive', f: [1.12, 1.18, 1.18] },
  modern: { g: '#a6dc8c', rim: '#e8ebf0', c1: '#a3abb8', c2: '#828b9a', kind: 'green', f: [1.12, 1.12, 1.2] },
  neon: { g: '#3d3f68', rim: '#5ce1f0', c1: '#2b2c4d', c2: '#1d1e38', kind: 'dark', f: [1.12, 1.16, 1.2] },
  space: { g: '#cbc3e6', rim: '#ece8f8', c1: '#7d74a8', c2: '#5f578a', kind: 'purple', f: [1.12, 1.18, 1.2] },
  icy: { g: '#cdefff', rim: '#ffffff', c1: '#7cc0ea', c2: '#559fd2', kind: 'white', f: [1.12, 1.16, 1.2] },
  ocean: { g: '#4fc3b8', rim: '#f6e3ac', c1: '#2f8f97', c2: '#22707c', kind: 'teal', f: [1.12, 1.16, 1.2] },
  mushroom: { g: '#4fa35f', rim: '#a9d08a', c1: '#6e4f3c', c2: '#553b2d', kind: 'jungle', f: [1.12, 1.16, 1.2] },
  candy: { g: '#ffc6dc', rim: '#fffaf5', c1: '#9b6248', c2: '#7a4a36', kind: 'pink', f: [1.12, 1.16, 1.2] },
  spooky: { g: '#8f86a8', rim: '#c0b6d6', c1: '#544a6e', c2: '#3d3553', kind: 'purple', f: [1.12, 1.16, 1.2] },
  funfair: { g: '#b5e38a', rim: '#fff3b8', c1: '#f08a7a', c2: '#d1685e', kind: 'green', f: [1.12, 1.16, 1.2] },
};
export type Theme = keyof typeof THEMES;
export const THEME_KEYS = Object.keys(THEMES) as Theme[];
export const isTheme = (k: unknown): k is Theme => (THEME_KEYS as unknown[]).includes(k);
// ponytail: 스킨은 모두 기본(분재 정원). 다른 테마는 지금 고르지 않음 (그림, THEMES, assign, ThemePicker, 예전에 고른 기록 ga.map.themes 는 남겨 둠: 다시 열면 TreeMap 에 고르는 곳을 되살림)
export const SKIN: Theme = 'bonsai';

const BONSAI: Record<Slot, string> = { 1: 'work_1', 2: 'work_2', 3: 'work_3', 4: 'work_4', 5: 'work_5', 6: 'work_6', ta: 'tree_a', tb: 'tree_b' };
export const artOf = (theme: Theme, slot: Slot) => (theme === 'bonsai' ? BONSAI[slot] : `${theme}_${slot}`);
// 섬 지도의 마을(planet.ts 의 village)을 테마 그림으로: 마을 그림의 이름 → 칸. 자리는 village 가 정한 그대로라 테마를 바꿔도 옮겨 가지 않음.
// 천막은 오두막(2), 집은 지붕 색마다의 집, 밭은 숲. village 에서 이웃 칸을 비우는 큰 그림에만 큰 건물(3~6)
const TOWN: Record<string, Slot | 'ha' | 'hb' | 'hc' | 'prop' | 'shop'> = {
  tent: '2', home_a_blue: 'ha', home_a_red: 'hb', home_a_yellow: 'hc', home_a_green: 'ha', home_b_blue: 'ha', home_b_red: 'hb', home_b_yellow: 'hc', home_b_green: 'hb',
  tree_a: 'ta', tree_b: 'tb', grain: 'ta', dirt: 'tb', stump: 'ta', hill: 'ta', rock_a: 'tb', rock_b: 'tb', rock_c: 'ta', wheelbarrow: 'tb', trees: '3',
  well: 'prop', fountain: 'prop', mountain: 'prop', archery: 'prop', lumber: 'shop', market: 'shop', tavern: 'shop', fair: 'shop', barn: 'shop',
  lumbermill: '3', blacksmith: '3', tower: '3', tower_b: '3', mine: '3', observatory: '3', windmill: '4', hall: '4', bell: '4', library: '4', barracks: '4', church: '5', cathedral: '5', castle: '6',
};
/** 마을 그림 이름 → 이 테마의 그림 이름. 분재 정원은 마을 그림 그대로 */
export const townArt = (theme: Theme, art: string) => (theme === 'bonsai' ? art : `${theme}_${TOWN[art]}`);
// 작은 건물(1~3)은 그림이 한두 칸 크기라 섬 가운데에서 잘 보이게 키움
export const scaleOf = (theme: Theme, tier: number) => (tier > 3 ? THEMES[theme].f[tier - 4] : [2.2, 2.1, 1.7][tier - 1]);

/**
 * worktree 마다 테마: 기억해 둔 것(kept)은 그대로, 새 worktree 는 가장 덜 쓴 테마 중 가장 덜 쓴 무리(kind)의 것.
 * 그래서 21개까지는 서로 다르고, 비슷한 색끼리는 무리를 다 쓴 뒤에야 함께 나옴. 첫 worktree(git 이 늘 먼저 알려 주는 원래 폴더)는 분재 정원부터
 */
const FIRST: Theme[] = ['bonsai', 'egypt', 'icy', 'candy', 'neon', 'west', 'space', 'maya', 'ocean', 'joseon'];
const AUTO = [...FIRST, ...THEME_KEYS.filter((k) => !FIRST.includes(k))];
export function assign(paths: string[], kept: (path: string) => Theme | undefined): Map<string, Theme> {
  const out = new Map<string, Theme>();
  for (const p of paths) { const k = kept(p); if (k) out.set(p, k); }
  for (const p of paths) {
    if (out.has(p)) continue;
    const used = [...out.values()], n = (k: Theme) => used.filter((x) => x === k).length, m = (k: Theme) => used.filter((x) => THEMES[x].kind === THEMES[k].kind).length;
    out.set(p, AUTO.reduce((a, b) => (n(b) - n(a) || m(b) - m(a)) < 0 ? b : a));
  }
  return out;
}

/** 갈라진 뒤 바뀐 줄 수 → 건물 크기 1~6 */
export const tierOf = (n: number) => 1 + [10, 50, 200, 1000, 5000].filter((x) => n > x).length;
// 사람이 쓰지 않은 파일: 잠금 파일, 묶은 결과, 받아 둔 라이브러리
const MADE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|cargo\.lock|composer\.lock|gemfile\.lock|podfile\.lock|poetry\.lock|pdm\.lock|uv\.lock|pipfile\.lock|flake\.lock|pubspec\.lock|packages\.lock\.json|go\.sum)$|(^|\/)(node_modules|vendor|dist|\.yarn)\/|\.min\.(js|css)$|\.(js|css)\.map$/i;
/** git diff --numstat -z -M 의 더한 줄 + 뺀 줄 (binary 는 '-' 라 0). 이름 변경은 경로 칸이 비고 옛 경로, 새 경로가 따로 옴 (섬 지도 칸처럼 바뀐 줄만) */
export const linesOf = (raw: string) => {
  const p = raw.split('\0');
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [a, d, ...f] = p[i].split('\t');
    if (!f.length) continue;
    const path = f.join('\t') || p[(i += 2)] || '';
    if (!MADE.test(path)) s += (Number(a) || 0) + (Number(d) || 0);
  }
  return s;
};
