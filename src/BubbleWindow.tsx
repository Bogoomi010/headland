// 말풍선 창: 트레이 아이콘 위에 떠서, 메인 창이 내려가 있는 동안 생긴 일을 섬 지도의 장면으로 보여 줌 (주소 ?win=bubble 로 뜸. 띄우는 곳은 lib/useBubble)
// 지도는 메인과 같은 IslandMap: 일이 생기기 전의 git 출력으로 한 번 그린 뒤 지금 것으로 바꾸면, 앱에서와 같은 장면이 벌어지고 카메라가 따라감
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import IslandMap, { type MapCtl } from './components/IslandMap';
import Avatar from './ui/Avatar';
import { boxOf, EDGE, GAP, HEAD, listed, PAD, ROW, rowsOf, SCENE, WHO, WIDTH, type News } from './bubble';
import { runGit, type Git } from './lib/git';
import type { BubbleData } from './lib/useBubble';
import { t } from './i18n';

const LIFE = { commit: 7000, merge: 10500, fetch: 10500 }, NOTE = 7000, STAY = 2500; // 장면이 시작된 뒤 떠 있는 시간, 안내, 마우스가 떠난 뒤 (ms)
const none = () => {};

function Scene({ d, onPlay }: { d: BubbleData; onPlay: () => void }) {
  const [on, setOn] = useState(false), snap = useRef(d.was!), ctl = useRef<MapCtl | null>(null), timer = useRef(0);
  const [git] = useState((): Git => async (args) => {
    if (args[0] === 'for-each-ref') return args[args.length - 1] === 'refs/tags' ? snap.current.tags : snap.current.refs;
    return args[0] === 'log' && args[1] === '--branches' ? snap.current.log : runGit(d.repo!, args, none, true);
  });
  const play = () => { if (snap.current === d.now) return; snap.current = d.now!; setOn(true); onPlay(); };
  // 앞의 지도가 다 그려지고 떠오른 뒤에. 빈 저장소의 첫 commit 처럼 그릴 섬이 없어도 넘어감
  const ready = () => { timer.current ||= window.setTimeout(play, 900); };
  useEffect(() => { const id = window.setTimeout(play, 4000); return () => { window.clearTimeout(id); window.clearTimeout(timer.current); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const s = on ? d.now! : d.was!;
  return <IslandMap scene repo={d.repo!} trees={d.trees ?? []} stamp={on ? 'now' : 'was'} git={git} branch={s.branch} head={s.head || null} logBad={false} ctl={ctl} find="" busy={null} answer={0}
    onTints={ready} onMenu={none} onBranchDrop={none} onFileMenu={() => none} onSwitch={none} />;
}

const titleOf = (n: News) => (n.kind === 'fetch' ? t('원격에서 commit {n}개 도착', { n: n.n }) : n.kind === 'commit' ? (n.n > 1 ? t('새 commit {n}개', { n: n.n }) : t('새 commit'))
  : n.from ? t('{from} branch를 {to}에 merge', { from: n.from, to: n.branch }) : t('{to}에 merge', { to: n.branch }));
const countOf = (n: News) => (n.kind === 'merge' ? 'merge' : n.kind === 'fetch' ? t('원격 commit {n}개', { n: n.n }) : t('commit {n}개', { n: n.n }));

export default function BubbleWindow() {
  const [got, setGot] = useState<{ data: BubbleData; tail: number | null; up: boolean } | null>(null);
  const [leave, setLeave] = useState(false), [files, setFiles] = useState(0);
  const timer = useRef(0), over = useRef(false), ends = useRef(Infinity);
  const end = (what: 'close' | 'go' | 'mute') => {
    window.clearTimeout(timer.current);
    if (what !== 'close') { void invoke('bubble_end', { what }); return; }
    setLeave(true);
    window.setTimeout(() => { void invoke('bubble_end', { what }); }, 200);
  };
  const live = (ms: number) => { ends.current = performance.now() + ms; window.clearTimeout(timer.current); if (!over.current) timer.current = window.setTimeout(() => end('close'), ms); };
  useEffect(() => {
    invoke<typeof got>('bubble_data').then((g) => {
      if (!g) return end('close');
      setGot(g);
      const { news, size, repo } = g.data, one = news.length === 1 ? news[0] : null;
      live(news.length ? 15000 : NOTE); // 지도가 끝내 그려지지 않아도 사라지게
      if (size === 'l' && one && (one.kind === 'merge' || one.n === 1)) void runGit(repo!, ['show', '--format=', '--name-only', '-z', '-m', '--first-parent', one.hash], none, true).then((o) => setFiles((o ?? '').split('\0').filter((x) => x.trim()).length));
    }, () => end('close'));
    return () => window.clearTimeout(timer.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 그린 뒤에 창을 보임: 웹뷰가 뜨는 동안의 빈 바탕이 보이지 않게
  useEffect(() => { if (got) void invoke('bubble_show'); }, [got]);
  if (!got) return null;
  const { data: d, tail, up } = got, { news, size } = d, one = news.length === 1 ? news[0] : null, total = news.reduce((a, n) => a + (n.kind === 'merge' ? 1 : n.n), 0);
  const row = (kids: ReactNode, key?: string) => <div key={key} style={{ height: ROW, lineHeight: `${ROW}px` }} className="flex justify-between gap-2.5 text-small text-gray">{kids}</div>;
  const line = (s: string) => row(<span className="min-w-0 truncate">{s}</span>);
  const { rows, rest } = listed(news);
  return (
    <div data-leave={leave || undefined} data-up={up || undefined} className="ga-bubble absolute" style={{ left: GAP.x, width: WIDTH[size], height: boxOf(size, news).card, top: up ? GAP.tail : GAP.far }}
      onPointerEnter={() => { over.current = true; window.clearTimeout(timer.current); }}
      onPointerLeave={() => { over.current = false; live(Math.max(STAY, ends.current - performance.now())); }}>
      <div role="button" title={t('Headland 열기')} onClick={() => end('go')} style={{ borderWidth: EDGE }} className="ga-bubble-card group flex h-full cursor-pointer flex-col overflow-hidden rounded-[16px] border-(--ol) bg-surface text-ink select-none">
        {news.length > 0 && (
          <div style={{ height: SCENE[size] + EDGE, borderBottomWidth: EDGE, clipPath: 'inset(0 round 14px 14px 0 0)' }} className="ga-bubble-sea relative isolate flex flex-none border-(--ol)">{/* 마을 canvas 는 창 전체 크기라 overflow 로는 잘리지 않음 */}
            <Scene d={d} onPlay={() => live(Math.max(...news.map((n) => LIFE[n.kind])))} />
            <div className="absolute inset-0 z-30" />{/* 지도는 보기만: 누르면 앱이 열림 */}
          </div>
        )}
        <div style={{ paddingBlock: PAD }} className="min-h-0 px-3.5">
          <div style={{ height: HEAD, lineHeight: `${HEAD}px` }} className="truncate text-body font-bold">{one ? titleOf(one) : news.length ? t('{repo}에서 새 소식 {n}개', { repo: d.name!, n: total }) : t('트레이에 남아 있습니다')}</div>
          {!news.length ? <div style={{ height: ROW * rowsOf(size, news), lineHeight: `${ROW}px` }} className="overflow-hidden text-small text-gray">{t('새 commit이 생기면 여기서 알려 드립니다. 끝내려면 트레이 아이콘을 우클릭하세요.')}</div>
            : one ? <>
              {size !== 's' && line(one.kind === 'merge' ? t('commit {n}개가 합쳐짐', { n: one.n }) : one.subject)}
              {line(`${d.name}, ${one.branch}`)}
              {size === 'l' && <div style={{ height: WHO }} className="flex items-end gap-1.5 text-small"><Avatar name={one.author} /><span className="min-w-0 flex-1 truncate leading-5">{one.author}</span>{files > 0 && <span className="flex-none leading-5 text-gray">{t('파일 {n}개 바뀜', { n: files })}</span>}</div>}
            </> : size === 's' ? line([...new Set(rows.map((n) => n.branch))].join(', ')) : <>
              {rows.map((n) => row(<><span className="min-w-0 truncate text-ink">{n.branch}</span><span className="flex-none">{countOf(n)}</span></>, n.kind + n.hash))}
              {rest > 0 && line(t('외 {n}개', { n: rest }))}
            </>}
        </div>
        <div className="absolute top-2.5 right-2.5 z-40 flex gap-1.5 opacity-0 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
          {news.length > 0 && <button type="button" onClick={() => end('mute')} className="ga-key h-7 rounded-btn border border-line bg-surface px-2 text-small font-semibold text-ink">{t('1시간 끄기')}</button>}
          <button type="button" title={t('닫기')} aria-label={t('닫기')} onClick={() => end('close')} className="ga-key grid size-7 place-items-center rounded-btn border border-line bg-surface text-small text-ink">✕</button>
        </div>
      </div>
      {tail !== null && <i aria-hidden className="ga-bubble-tail" style={{ left: tail - GAP.x }} />}
    </div>
  );
}
