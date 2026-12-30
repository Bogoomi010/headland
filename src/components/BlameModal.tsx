// blame 창: 파일의 줄마다 그 줄을 마지막으로 고친 commit(짧은 해시, 작성자, 날짜)을 왼쪽에 보여 줌. 창 전체를 덮고 Esc 나 어두운 바깥으로 닫음
// 같은 commit 이 이어지는 줄은 한 묶음: 첫 줄에만 정보를 적고 묶음마다 바탕을 번갈아 칠함. 묶음을 누르면 가운데 보기(히스토리나 섬 지도)에서 그 commit 을 고름
// 묶음 우클릭: 그 commit 직전의 내용으로 다시 blame (줄을 마지막으로 고친 commit 이 서식 정리 같은 것일 때 그 앞을 따라감). 머리의 뒤로 버튼으로 돌아옴
// 직전 판은 git 이 알려 준 부모 commit 과 그때의 파일 이름(previous 줄)으로 봄: 그 commit 이 파일 이름을 바꿨어도 옛 이름으로 따라감
import { useEffect, useMemo, useState } from 'react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import ContextMenu from '../ui/ContextMenu';
import LineText from '../ui/LineText';
import PathLabel from '../ui/PathLabel';
import { fmtDate, tryGit } from '../lib/git';
import { parseBlame, TOO_BIG, type BlameRow } from '../lib/changes';
import { t } from '../i18n';
import LongList from '../ui/LongList';
import Overlay from '../ui/Overlay';

type Props = {
  repo: string;
  file: string;
  rev: string; // 처음 볼 판. '' = 작업 폴더의 지금 내용
  onPick: (hash: string) => void;
  onClose: () => void;
};

const NONE = /^0+$/; // 아직 commit 하지 않은 줄

const revLabel = (r: string) => (r ? r.slice(0, 7) + (r.endsWith('^') ? '^' : '') : t('작업 폴더'));

export default function BlameModal({ repo, file: firstFile, rev: first, onPick, onClose }: Props) {
  const [revs, setRevs] = useState([{ rev: first, file: firstFile }]); // 따라온 판들 (마지막이 지금 보는 판). 판마다 파일 이름이 다를 수 있음
  const { rev, file } = revs[revs.length - 1];
  const [menu, setMenu] = useState<{ x: number; y: number; row: BlameRow } | null>(null);
  const [noRevs, setNoRevs] = useState(''); // git 설정 blame.ignoreRevsFile 이 가리키는데 없는 파일: 이것 때문에 실패했을 때만
  const [raw, setRaw] = useState<string | null | undefined>(undefined); // undefined = 불러오는 중, null = 실패
  useEffect(() => {
    let live = true;
    setRaw(undefined);
    tryGit(repo, ['blame', '--porcelain', ...(rev ? [rev] : []), '--', file]).then((r) => {
      if (!live) return;
      if (!r.ok && /no such path/.test(r.err) && rev && !rev.endsWith('^')) return setRevs([{ rev: `${rev}^`, file }]); // 그 commit 이 지운 파일: 지우기 직전의 내용으로
      setNoRevs(r.ok ? '' : /could not open object name list: (.+)/.exec(r.err)?.[1] ?? '');
      setRaw(r.ok ? r.out : null);
    });
    return () => { live = false; };
  }, [repo, file, rev]);
  const bin = !!raw?.includes('\0');
  const rows = useMemo(() => (raw && !bin ? parseBlame(raw) : []), [raw, bin]);
  // 묶음 번호의 홀짝으로 바탕을 번갈아 칠함
  const band = useMemo(() => { let k = 0; return rows.map((r) => (r.first ? ++k : k) % 2 === 0); }, [rows]);
  const numW = `calc(${String(rows.length).length}ch + 1rem)`; // 줄 번호 칸: 만 줄이 넘어도 번호가 꺾이지 않게
  return (
    <Overlay onClose={onClose}>
      <section role="dialog" aria-modal="true" aria-label={t('blame')} className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
          <b className="flex-none text-caption">{t('blame')}</b>
          <PathLabel path={file} />
          {revs.length > 1 && <Button size="xs" className="flex-none" title={t('이전에 보던 판으로: {rev}', { rev: revLabel(revs[revs.length - 2].rev) })} onClick={() => setRevs(revs.slice(0, -1))}>{t('← 뒤로')}</Button>}
          <Badge variant="neutral">{revLabel(rev)}</Badge>
          <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        <div data-scroll tabIndex={-1} className="flex-1 overflow-auto font-mono text-small leading-5 outline-none">
          {raw === undefined && <div className="px-4 py-3 font-sans text-gray">{t('불러오는 중…')}</div>}
          {raw === null && <div className="px-4 py-3 font-sans text-gray">{noRevs ? t('git 설정 blame.ignoreRevsFile 이 가리키는 파일이 이 저장소에 없어 blame 을 볼 수 없습니다: {f}', { f: noRevs }) : t('이 파일은 blame 을 볼 수 없습니다. 새 파일이거나, 그 commit 에 없는 파일이거나, 바이너리입니다.')}</div>}
          {bin && <div className="px-4 py-3 font-sans text-gray">{t('바이너리 파일입니다')}</div>}
          {raw === '' && <div className="px-4 py-3 font-sans text-gray">{t('빈 파일입니다.')}</div>}
          {raw === TOO_BIG && <div className="px-4 py-3 font-sans text-gray">{t('내용이 너무 커서 표시하지 않습니다 (20MB 넘음).')}</div>}
          {/* 5000줄씩 이어 그림 (그중 화면 밖 줄은 content-visibility 로 건너뜀) */}
          <div className="w-max min-w-full">
            <LongList key={`${rev} ${file}`} items={rows} step={5000} row={(r, i) => {
              const none = NONE.test(r.hash);
              return (
                <div
                  key={i}
                  style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 20px' }}
                  className={`flex ${band[i] ? 'bg-canvas' : 'bg-surface'} ${r.first && i ? 'border-t border-line' : ''}`}
                >
                  <button
                    type="button"
                    tabIndex={r.first ? 0 : -1}
                    disabled={none}
                    onClick={() => onPick(r.hash)}
                    onContextMenu={(e) => { e.preventDefault(); if (!none) setMenu({ x: e.clientX, y: e.clientY, row: r }); }}
                    title={none ? t('아직 commit하지 않은 줄') : `${r.summary}\n${r.author}, ${fmtDate(r.time, true)}\n${r.hash}`}
                    className="sticky left-0 flex w-64 flex-none items-center gap-2 border-r border-line bg-inherit px-2 text-left font-sans select-none enabled:cursor-pointer enabled:hover:text-brand slim:w-28"
                  >
                    {r.first && (
                      <>
                        {!none && <span className="flex-none font-mono text-silver">{r.hash.slice(0, 7)}</span>}
                        <span className="min-w-0 flex-1 truncate text-ink">{none ? t('commit 안 됨') : r.author}</span>
                        {!none && <span className="flex-none text-gray slim:hidden">{fmtDate(r.time)}</span>}
                      </>
                    )}
                  </button>
                  <span style={{ width: numW }} className="min-w-12 flex-none px-2 text-right text-silver select-none">{r.n}</span>
                  <span className="pr-4 whitespace-pre text-ink"><LineText s={r.text} /></span>
                </div>
              );
            }} />
          </div>
        </div>
      </section>
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
          { label: t('이 commit으로 이동'), onClick: () => onPick(menu.row.hash) },
          // 그 commit 이 파일을 처음 만들었으면 직전 판이 없음
          { label: t('이 commit 직전의 내용으로 blame'), disabled: !menu.row.prev, title: menu.row.prev ? undefined : t('이 commit에서 처음 생긴 파일이라 직전 내용이 없습니다'), onClick: () => { const p = menu.row.prev; if (p) setRevs([...revs, { rev: p.hash, file: p.file }]); } },
        ]} />
      )}
    </Overlay>
  );
}
