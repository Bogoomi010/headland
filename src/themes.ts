// worktree 대륙의 테마: 땅 색, 어느 그림을 쓰는지, 어느 worktree 에 어느 테마를 줄지, 바뀐 줄 수에 따른 건물 크기.
// 그림은 src/assets/themes 의 <테마>_<칸>.webp (tools/planet/themes2.py 가 구움). 분재 정원만 마을 그림(src/assets/planet)을 그대로 씀. 이름은 ThemePicker
export type Slot = '1' | '2' | '3' | '4' | '5' | '6' | 'ha' | 'hb' | 'hc' | 'ta' | 'tb' | 'prop' | 'shop'; // 크기 1~6 건물, 집 셋, 나무 둘, 소품, 가게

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

const BONSAI: Record<Slot, string> = { 1: 'work_1', 2: 'work_2', 3: 'work_3', 4: 'work_4', 5: 'work_5', 6: 'work_6', ha: 'home_a_blue', hb: 'home_b_red', hc: 'home_a_yellow', ta: 'tree_a', tb: 'tree_b', prop: 'well', shop: 'market' };
export const artOf = (theme: Theme, slot: Slot) => (theme === 'bonsai' ? BONSAI[slot] : `${theme}_${slot}`);
export const scaleOf = (theme: Theme, tier: number) => (tier > 3 ? THEMES[theme].f[tier - 4] : 1);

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
/** git diff --numstat -z --no-renames 의 더한 줄 + 뺀 줄 (binary 는 '-' 라 0) */
export const linesOf = (raw: string) => raw.split('\0').reduce((s, l) => {
  const [a, d, ...f] = l.split('\t');
  return f.length && !MADE.test(f.join('\t')) ? s + (Number(a) || 0) + (Number(d) || 0) : s;
}, 0);

// 대륙 위 branch 섬의 마을 그림을 그 테마의 것으로. 없는 것(풍차, 성당, 밭)은 가장 가까운 것으로 바꾸거나(null 이면 뺌)
const DRESS: [RegExp, Slot | null][] = [
  [/^(tent|home_a_(blue|green))$/, 'ha'], [/^home_a_/, 'hb'], [/^home_b_/, 'hc'], [/^(tree_a|trees|hill|mountain)$/, 'ta'], [/^(tree_b|stump|grain)$/, 'tb'],
  [/^(dirt|barn)$/, null], [/^(well|wheelbarrow|lumber|fountain)$/, 'prop'], [/^(market|fair|tavern|blacksmith|lumbermill|mine)$/, 'shop'], [/^rock_/, 'prop'],
];
export const dress = (theme: Theme, art: string) => {
  if (theme === 'bonsai') return art;
  const slot = DRESS.find(([re]) => re.test(art));
  return slot ? slot[1] && artOf(theme, slot[1]) : artOf(theme, '2'); // 나머지 큰 건물
};
