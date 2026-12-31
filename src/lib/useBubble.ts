// 말풍선 알림: 창이 내려가 있거나 트레이에 숨은 동안 저장소에 새 commit 이 생기면 트레이 위에 말풍선(BubbleWindow)을 띄움.
// 내려갈 때 git 을 한 번 읽어 두고, ref 가 움직일 때마다 다시 읽어 견줌. 말풍선이 떠 있는 동안 생긴 일은 사라진 뒤 하나로 묶어 보임.
// ponytail: 지금 열어 둔 저장소 하나만 (그 저장소의 다른 worktree 는 같은 ref 라 함께 봄). 다른 탭의 저장소까지 보려면 감시(watch_repo)를 여럿으로
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { boxOf, newsOf, sizeFrom, type News, type Size, type Snap } from '../bubble';
import { readMap } from '../islands';
import { repoName } from './repos';
import { lsGet, lsSet, type Git } from './git';
import type { Tree } from './trees';
import { t } from '../i18n';

const HOUR = 3600_000, CALM = 1200, REST = 5000; // ref 가 움직인 뒤 잠잠해지기를 기다림, 말풍선 뒤의 쉬는 틈 (ms)
let size: Size = sizeFrom(lsGet('ga.bubble')), until = Number(lsGet('ga.bubble.mute')) || 0;
const subs = new Set<() => void>(), sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const muted = () => until > Date.now();
export const useBubbleSize = () => useSyncExternalStore(sub, () => size);
export function setBubbleSize(v: Size) { size = v; lsSet('ga.bubble', v); subs.forEach((f) => f()); }
function mute(on: boolean) { until = on ? Date.now() + HOUR : 0; lsSet('ga.bubble.mute', String(until)); subs.forEach((f) => f()); }

/** 말풍선 창(BubbleWindow)에 넘기는 것. news 가 없으면 트레이에 남았다는 안내 */
export type BubbleData = { size: Exclude<Size, 'off'>; news: News[]; repo?: string; name?: string; trees?: Tree[]; was?: Snap; now?: Snap };

const onVisible = (f: () => void) => { document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); };
const open = (d: BubbleData) => { const { width, height } = boxOf(d.size, d.news); return invoke<boolean>('bubble_open', { data: d, width, height }).catch(() => false); };

/** stamp = ref 나 tag 가 움직이면 바뀌는 값, head = HEAD 의 commit, go = 말풍선을 누름: 그 commit 으로 */
export function useBubble({ repo, trees, stamp, branch, head, git, go }: { repo: string; trees: Tree[]; stamp: string; branch: string; head: string | null; git: Git; go: (hash: string) => void }) {
  const now = useSyncExternalStore(sub, () => size), till = useSyncExternalStore(sub, () => until), away = useSyncExternalStore(onVisible, () => document.hidden);
  const [turn, setTurn] = useState(0);
  const base = useRef<{ repo: string; snap: Promise<Snap | null> } | null>(null); // 지난번에 읽은 것
  const up = useRef<{ repo: string; hash: string } | null>(null), rest = useRef(0); // 떠 있는 말풍선, 이때까지 쉼
  const live = useRef({ repo, go });
  live.current = { repo, go };

  // 트레이 아이콘과 메뉴. 끄기 시간이 지나면 메뉴의 표시도 되돌림
  useEffect(() => {
    const set = () => { invoke('tray_set', { on: now !== 'off', muted: muted(), words: [t('Headland 열기'), t('말풍선 알림'), t('1시간 동안 끄기'), t('끝내기')] }).catch(() => {}); };
    set();
    const id = muted() ? window.setTimeout(set, until - Date.now() + 500) : 0;
    return () => window.clearTimeout(id);
  }, [now === 'off', till]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ls = [
      listen<string>('tray', (e) => { if (e.payload === 'tray-mute') mute(!muted()); else setBubbleSize('off'); }),
      listen<string>('bubble-done', (e) => {
        const was = up.current;
        up.current = null;
        if (e.payload === 'mute') mute(true);
        if (e.payload === 'go' && was?.hash && was.repo === live.current.repo) live.current.go(was.hash);
        rest.current = Date.now() + REST;
        setTurn((n) => n + 1);
      }),
      // 처음 ✕ 를 눌러 트레이로 숨은 때 한 번만 알림
      listen('to-tray', () => {
        if (lsGet('ga.bubble.told') || size === 'off' || up.current) return;
        lsSet('ga.bubble.told', '1');
        up.current = { repo: '', hash: '' };
        void open({ size, news: [] }).then((ok) => { if (!ok) up.current = null; });
      }),
    ];
    return () => { ls.forEach((l) => l.then((f) => f()).catch(() => {})); };
  }, []);
  // 창을 다시 열면 말풍선은 닫음
  useEffect(() => { if (!away && up.current) invoke('bubble_end', { what: 'close' }).catch(() => {}); }, [away]);

  useEffect(() => {
    if (now === 'off' || !away || !repo) { base.current = null; return; }
    const lone = branch ? '' : head ?? '';
    const read = async (): Promise<Snap | null> => {
      const [refs, log, tags] = await readMap(git, lone);
      return refs === null || log === null ? null : { refs, log, tags: tags ?? '', branch, head: lone };
    };
    const b = base.current;
    if (b?.repo !== repo) { base.current = { repo, snap: read() }; return; }
    let off = false;
    const id = window.setTimeout(async () => {
      if (up.current) return; // 사라지면 setTurn 으로 다시 옴
      const [was, next] = await Promise.all([b.snap, read()]);
      if (off || up.current || base.current !== b || !next) return;
      base.current = { repo, snap: Promise.resolve(next) };
      const news = was ? newsOf(was, next) : [];
      if (!was || !news.length || muted() || size === 'off') return;
      up.current = { repo, hash: news[news.length - 1].hash };
      if (!(await open({ size, news, repo, name: repoName(trees[0]?.path ?? repo), trees, was, now: next }))) up.current = null;
    }, Math.max(CALM, rest.current - Date.now()));
    return () => { off = true; window.clearTimeout(id); };
  }, [now === 'off', away, repo, stamp, branch, branch ? '' : head, turn, git]); // eslint-disable-line react-hooks/exhaustive-deps
}
