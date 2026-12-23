// 노멀 화면의 변경사항 창: 위 commit에 포함, 아래 작업 중 카드. 정렬, 변경량, 그림 미리보기, 옆으로 펼쳐지는 변경 내용 패널
// 체크는 선택만 하고(체크박스를 눌러야만 체크됨, 끌어서 여러 줄), 카드 머리의 버튼이 체크한 파일에 실행함. 줄을 다른 카드로 끌어 놓으면 stage 또는 unstage
// 줄을 누르면 변경 내용이 열림 (심플 화면의 변경 창과 체크, 끌기 로직은 같은 훅)
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { sortFiles, extOf, type SortKey, type SortState } from '../sort';
import { lsGet, lsSet, type Git } from '../lib/git';
import { cachedArgs, noPick, unstageArgs, type Changes, type Entry, type Stat, type StatMap } from '../lib/changes';
import Badge, { type BadgeVariant } from '../ui/Badge';
import Button from '../ui/Button';
import PathLabel from '../ui/PathLabel';
import Segmented from '../ui/Segmented';
import Sheet from '../ui/Sheet';
import StatusIcon from '../ui/StatusIcon';
import LongList from '../ui/LongList';
import { SwapIcon } from '../ui/icons';
import { useDragWidth } from '../ui/useDragWidth';
import AmendCheck from '../ui/AmendCheck';
import { useSlow } from '../ui/useSlow';
import { rowKey, useFileChecks, type CheckRow } from '../ui/useFileChecks';
import { t, tc, tx } from '../i18n';
import DiffPanel, { diffData, keepDiff, textData, type DiffData } from './DiffPanel';
import { previewKind, type Src } from './Preview';

type Sel = { file: string; staged: boolean };
type Item = { kind: 'row'; e: Entry } | { kind: 'ext'; text: string };
type Group = { title: string; items: Item[] };
type ZoneModel = { staged: boolean; entries: Entry[]; stats: StatMap; groups: Group[] };
type Row = CheckRow & { file: string };

// 한국어 키 표: 화면에는 t(SORT_LABEL[k]), tc('파일 상태', 라벨) 로 번역해서 냄
const SORT_LABEL: Record<SortKey, string> = { name: '이름', type: '유형', path: '경로', change: '변경량' }; // i18n-ok
const CODE_LABEL: Record<string, [string, BadgeVariant]> = {
  M: ['수정', 'warn'], A: ['추가', 'success'], D: ['삭제', 'danger'], R: ['이름 변경', 'brand'], C: ['복사', 'brand'], // i18n-ok
  U: ['충돌', 'danger'], '?': ['새 파일', 'success'], T: ['유형 변경', 'warn'], // i18n-ok
};

function loadSort(): SortState {
  try {
    const v = JSON.parse(lsGet('ga.sort') ?? '');
    if (v && v.key in SORT_LABEL && typeof v.asc === 'boolean') return { key: v.key, asc: v.asc };
  } catch { /* 기본값 */ }
  return { key: 'path', asc: true };
}

function sortList(list: Entry[], stats: StatMap, s: SortState): Entry[] {
  return sortFiles(list, s, (e) => {
    const st = stats.get(e.file);
    return { path: e.file, bin: st === 'bin', add: st && st !== 'bin' ? st.add : undefined, del: st && st !== 'bin' ? st.del : undefined };
  });
}

function buildZone(staged: boolean, entries: Entry[], stats: StatMap, s: SortState): ZoneModel {
  const group = (title: string, list: Entry[]): Group | null => {
    if (!list.length) return null;
    const sorted = sortList(list, stats, s);
    const items: Item[] = [];
    let prev: string | null = null;
    for (let i = 0; i < sorted.length; i++) {
      if (s.key === 'type') {
        const x = extOf(sorted[i].file);
        if (x !== prev) {
          let n = 0;
          while (i + n < sorted.length && extOf(sorted[i + n].file) === x) n++;
          items.push({ kind: 'ext', text: `${x ? '.' + x : t('확장자 없음')} (${n})` });
          prev = x;
        }
      }
      items.push({ kind: 'row', e: sorted[i] });
    }
    return { title, items };
  };
  const groups = staged
    ? [group('', entries)]
    : [group(t('수정됨'), entries.filter((e) => !e.untracked)), group(t('새 파일'), entries.filter((e) => e.untracked))];
  return { staged, entries, stats, groups: groups.filter((g): g is Group => !!g) };
}

function Delta({ add, del, className = '' }: { add: number; del: number; className?: string }) {
  return (
    <span className={`font-mono text-small whitespace-nowrap ${className}`}>
      {add ? <span className="text-success">{`+${add}`}</span> : null}
      {del ? <span className="ml-1.5 text-danger">{`−${del}`}</span> : null}
    </span>
  );
}

export function StatCell({ st }: { st: Stat | undefined }) {
  return (
    <span className="min-w-18 flex-none text-right">
      {st === 'bin' ? <span className="text-small text-gray">{t('바이너리')}</span> : st && (st.add || st.del) ? <Delta add={st.add} del={st.del} /> : null}
    </span>
  );
}

// 파일 상태 이름 (아이콘의 툴팁): 수정, 새 파일 등
export const statusLabel = (code: string) => tc('파일 상태', CODE_LABEL[code]?.[0] ?? code);

function FileRow({ e, k, staged, stat, cur, picked, check, onOpen, onDown, onToggle, onMenu }: { e: Entry; k: string; staged: boolean; stat: Stat | undefined; cur: boolean; picked: boolean; check: ReactNode; onOpen: () => void; onDown: (ev: RPointerEvent) => void; onToggle: () => void; onMenu: (ev: MouseEvent) => void }) {
  return (
    <div
      data-cur={cur}
      data-key={k}
      data-picked={picked || undefined}
      onClick={(ev) => { if (ev.detail < 2) onOpen(); }} // 더블클릭의 둘째 클릭은 치지 않음: 열었다가 바로 닫힘
      onPointerDown={onDown}
      onContextMenu={(ev) => { ev.preventDefault(); onMenu(ev); }}
      className={`group flex cursor-pointer items-center gap-2 rounded-chip px-2 py-1 transition-colors select-none ${cur ? 'bg-brand-subtle shadow-[inset_2px_0_0_var(--color-brand)]' : picked ? 'bg-brand-subtle/55 shadow-[inset_2px_0_0_color-mix(in_srgb,var(--color-brand)_55%,transparent)]' : 'hover:bg-fill'}`}
    >
      {check}
      <StatusIcon code={e.code} label={statusLabel(e.code)} />
      <PathLabel path={e.file} from={e.from} />
      <StatCell st={stat} />
      <Button
        data-nodrag
        size="xs"
        className="opacity-60 group-hover:opacity-100 group-data-[cur=true]:opacity-100 focus-visible:opacity-100"
        onClick={(ev) => { ev.stopPropagation(); onToggle(); }}
      >
        {staged ? t('unstage ↓') : t('stage ↑')}
      </Button>
    </div>
  );
}

type Props = {
  repo: string;
  changes: Changes | null;
  msg: string;
  onMsg: (m: string) => void;
  git: Git;
  onReload: () => Promise<void>;
  onCommit: () => void;
  committing: boolean; // commit 이 도는 중 (hook 이 있으면 오래 걸림)
  amend: boolean; // 마지막 commit 수정(amend)으로 commit
  canAmend: boolean;
  onAmend: (on: boolean) => void;
  onClose: () => void;
  onFileMenu: (ev: MouseEvent, es: Entry[], staged: boolean) => void; // 파일 우클릭 메뉴 (여러 개 선택 시 선택 전체)
  onLines: (file: string, staged: boolean, picked: number[], total: number, drop?: boolean) => void; // 코드 뷰에서 고른 줄만 stage(staged 이면 unstage)
  onDiscard: (es: Entry[]) => void; // 체크한 파일의 변경 폐기 (확인은 받는 쪽에서)
  onDelete: (es: Entry[]) => void; // 체크한 파일을 디스크에서 삭제
  banner: ReactNode; // 멈춘 작업의 띠 (없으면 비어 있음)
};

export default function ChangesSheet({ repo, changes, msg, onMsg, git, onReload, onCommit, committing, amend, canAmend, onAmend, onClose, onFileMenu, onLines, onDiscard, onDelete, banner }: Props) {
  // commit 메시지 칸 높이: 메시지 줄의 위 경계를 끌어 조절 (기본 네 줄)
  const { width: msgH, handle: msgHandle } = useDragWidth('ga.msg.height', 98, 54, () => window.innerHeight - 320, 'top');
  const [sort, setSort] = useState<SortState>(loadSort);
  const [sel, setSel] = useState<Sel | null>(null);
  const [diff, setDiff] = useState<DiffData | null>(null);
  const zonesRef = useRef<HTMLDivElement>(null);

  const zones = useMemo(() => {
    if (!changes) return null;
    return [buildZone(true, changes.staged, changes.statS, sort), buildZone(false, changes.unstaged, changes.statU, sort)];
  }, [changes, sort]);
  // 화면 순서(커밋에 포함 → 작업 중)
  const rows = useMemo<Row[]>(() => (zones ?? []).flatMap((z) => z.groups.flatMap((g) => g.items.flatMap((it) => (it.kind === 'row' ? [{ key: rowKey(z.staged, it.e.file), file: it.e.file, staged: z.staged, e: it.e }] : [])))), [zones]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // stage, unstage: 파일이 많으면 수 초가 걸려 그동안 commit 단추에 실행 중이라고 보이고 다시 누르지 못하게 함
  const [slow, watch] = useSlow();
  const run = (args: string[]) => watch((async () => { if ((await git(args)) !== null) await onReload(); })());
  // 옮기기: commit에 포함 쪽 파일은 unstage, 작업 중 쪽 파일은 stage
  const move = async (fromStaged: boolean, files: string[]) => {
    if (files.length) await run(fromStaged ? unstageArgs(files, changes?.staged ?? []) : ['add', '--', ...files]);
  };
  // 체크 선택과 끌기 (심플 화면과 같은 훅)
  const { sel: checks, setSel: setChecks, checkedIn, onRowDown, dragged, dragging, checkCell, zoneCheck, zoneCls, dragLabel } = useFileChecks(rows, move);
  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);

  const applySort = (next: SortState) => { setSort(next); lsSet('ga.sort', JSON.stringify(next)); };

  // 목록이 새로 불려오면 선택한 파일을 같은 파일(우선 같은 구역)로 다시 맞춤
  useEffect(() => {
    setSel((s) => {
      if (!s) return s;
      const t = rowsRef.current.find((r) => r.file === s.file && r.staged === s.staged) ?? rowsRef.current.find((r) => r.file === s.file);
      return t ? (t.staged === s.staged ? s : { file: t.file, staged: t.staged }) : null;
    });
  }, [changes]);

  // 줄 클릭: 변경 내용 열기, 같은 줄을 다시 누르면 닫기 (체크는 체크박스로만). 끈 직후의 click 은 치지 않음
  const onRowClick = (e: Entry, staged: boolean) => {
    if (dragged.current) return;
    setSel(sel?.file === e.file && sel.staged === staged ? null : { file: e.file, staged });
  };

  const selKey = sel ? `${sel.staged ? 1 : 0}:${sel.file}` : '';
  useEffect(() => {
    if (!sel) { setDiff(null); return; }
    let live = true;
    (async () => {
      const { file, staged } = sel;
      const key = selKey;
      const entry = rowsRef.current.find((r) => r.file === file && r.staged === staged)?.e;
      const untracked = !staged && !!entry?.untracked;
      let data: DiffData | null = null;
      if (untracked) {
        let text: string | null = null;
        if (!file.endsWith('/')) { try { text = await invoke<string>('read_repo_file', { repo, rel: file }); } catch { text = null; } }
        data = text === null
          ? { key, kind: 'msg', text: file.endsWith('/') ? t('새 폴더입니다. 안의 파일은 올린 뒤 확인할 수 있습니다.') : t('내용을 표시할 수 없습니다. 바이너리이거나 UTF-8이 아닌 파일입니다.') }
          : textData(key, text);
      } else {
        // 충돌 파일은 내 쪽(HEAD) 내용과 견줌: 그냥 diff 는 두 쪽을 한꺼번에 견준 다른 형식이라 줄이 어긋나 보임
        const out = await git(staged ? cachedArgs(entry, file) : entry?.code === 'U' ? ['diff', '--ours', '--', file] : ['diff', '--', file]);
        if (out !== null) data = diffData(key, out);
      }
      if (live && data) { const d = data; setDiff((old) => keepDiff(old, d)); }
    })();
    return () => { live = false; };
  }, [selKey, changes]);

  useEffect(() => {
    zonesRef.current?.querySelector('[data-cur="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selKey]);

  // 키보드: ↑/↓ 파일 이동, Esc 는 변경 내용 패널 닫기 → 체크 해제 → 시트 닫기, Ctrl+A 는 메시지 칸 밖에서 모든 줄 체크
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 위에 다른 창(blame, 충돌 해결, 확인이나 오류 창)이 떠 있으면 받지 않음: 가려진 목록이 Ctrl+A 로 모두 체크되거나 선택이 옮겨 가지 않게
      if (document.querySelector('[data-diff-modal]') || document.querySelectorAll('[role="dialog"]').length > 1) return;
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !(e.target instanceof Element && e.target.closest('textarea, input, select'))) {
        if (!rows.length) return;
        e.preventDefault();
        const cur = rows.findIndex((r) => r.file === sel?.file && r.staged === sel.staged);
        const next = cur < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, cur + (e.key === 'ArrowDown' ? 1 : -1)));
        const r = rows[next];
        setSel({ file: r.file, staged: r.staged });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !(e.target instanceof Element && e.target.closest('textarea, input'))) {
        e.preventDefault();
        setChecks(new Set(rows.map((r) => r.key)));
        return;
      }
      if (e.key !== 'Escape') return;
      if (sel) setSel(null);
      else if (checks.size) setChecks(new Set());
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setChecks 는 바뀌지 않음
  }, [rows, sel, checks, onClose]);

  const stagedCount = changes?.staged.length ?? 0;
  const running = committing || slow;
  const canCommit = !running && !!msg.trim() && (stagedCount > 0 || amend); // amend 는 메시지만 고칠 수도 있음

  // 우클릭: 체크한 줄이면 그 카드에서 체크한 것 전부, 아니면 그 줄 하나 (체크는 건드리지 않음)
  const onRowMenu = (ev: MouseEvent, r: Row) => onFileMenu(ev, checks.has(r.key) ? checkedIn(r.staged).map((x) => x.e) : [r.e], r.staged);
  const all = async (staged: boolean) => {
    // 모두 unstage: stage 된 파일만 넘김. 경로 없는 reset 은 멈춘 merge 를 취소해 버리고(MERGE_HEAD 를 지움) 충돌 기록도 지움
    const st = changes?.staged ?? [];
    await run(staged ? unstageArgs(st.map((e) => e.file), st) : ['add', '-A']);
  };

  // 그림, HTML, PDF 미리보기: 무엇과 무엇을 나란히 볼지
  // 커밋에 포함 = 마지막 커밋(HEAD) → 스테이징된 버전, 작업 중 = 스테이징된 버전 → 작업 폴더 파일
  const preview = useMemo(() => {
    if (!sel) return undefined;
    const kind = previewKind(sel.file);
    const e = rows.find((r) => r.file === sel.file && r.staged === sel.staged)?.e;
    if (!kind || !e) return undefined;
    const f = sel.file;
    const blob = (rev: string, rel = f) => () => invoke<ArrayBuffer>('git_blob', { repo, rev, rel });
    const disk = () => invoke<ArrayBuffer>('read_repo_bytes', { repo, rel: f });
    const srcs: Src[] = [];
    if (sel.staged) {
      if (e.code !== 'A') srcs.push({ label: t('이전 (마지막 commit)'), load: blob('HEAD', e.from ?? f) }); // 이름을 바꾼 파일은 마지막 commit 에 옛 이름으로 있음
      if (e.code !== 'D') srcs.push({ label: t('지금 (commit에 포함)'), load: blob('') });
    } else {
      if (!e.untracked) srcs.push({ label: t('이전 (stage된 버전)'), load: blob('') });
      if (e.code !== 'D') srcs.push({ label: t('지금 (작업 폴더)'), load: disk });
    }
    // HTML, PDF 는 한 화면이라 '지금' 쪽만 (지워진 파일이면 이전 쪽)
    return { kind, srcs: kind === 'image' ? srcs : srcs.slice(-1), onError: (err: unknown) => tx(String(err)) };
  }, [sel, rows, repo]);

  return (
    <>
    <Sheet
      title={t('변경사항')}
      pic="changes"
      onClose={onClose}
      left={sel && <DiffPanel file={sel.file} staged={sel.staged} data={diff} preview={preview} onClose={() => setSel(null)}
        onPick={noPick(rows.find((r) => r.file === sel.file && r.staged === sel.staged)?.e, sel.staged) ? undefined : (picked, total, drop) => onLines(sel.file, sel.staged, picked, total, drop)} />}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {banner}
        <div ref={zonesRef} className={`flex-1 overflow-y-auto px-5 pb-4 ${dragging ? 'cursor-grabbing' : ''}`}>
          <div className="sticky top-0 z-2 -mx-5 mb-3 flex isle:mb-2.5 flex-wrap items-center gap-2 border-b border-line bg-surface px-5 py-2.5">
            <span className="text-small font-semibold whitespace-nowrap text-gray">{t('⇅ 정렬 기준')}</span>
            <Segmented
              label={t('정렬 기준')}
              value={sort.key}
              onChange={(k) => applySort(sort.key === k ? { key: k, asc: !sort.asc } : { key: k, asc: k !== 'change' })}
              items={(Object.keys(SORT_LABEL) as SortKey[]).map((k) => ({
                key: k,
                title: t('{by}순으로 정렬, 다시 누르면 순서 반대로', { by: t(SORT_LABEL[k]) }),
                sort: sort.asc ? 'ascending' : 'descending',
                label: <>{t(SORT_LABEL[k])}<span className="text-silver">{sort.key === k ? (sort.asc ? ' ▲' : ' ▼') : ' ↕'}</span></>,
              }))}
            />
            <Button className="ml-auto" size="xs" title={t('정렬 순서 바꾸기')} onClick={() => applySort({ key: sort.key, asc: !sort.asc })}>
              {sort.asc ? t('오름차순 ▲') : t('내림차순 ▼')}
            </Button>
          </div>
          {zones?.map((z, zi) => {
            let add = 0, del = 0;
            for (const e of z.entries) { const st = z.stats.get(e.file); if (st && st !== 'bin') { add += st.add; del += st.del; } }
            const title = z.staged ? t('commit에 포함') : t('작업 중');
            const es = checkedIn(z.staged).map((r) => r.e);
            return (
              <div key={zi}>
                {zi === 1 && <div className="my-2 flex justify-center text-silver"><SwapIcon size={22} className="rotate-90" /></div>}
                <section data-zone={z.staged ? 's' : 'u'} className={`overflow-hidden rounded-card border bg-surface shadow-subtle transition-colors ${zoneCls(z.staged)}`}>
                  <div className="flex flex-wrap items-center gap-2 px-3 pt-2.5 pb-1.5">
                    {zoneCheck(z.staged, `${title}: ${t('전체 선택')}`)}
                    <span className="font-display text-body font-bold tracking-[-0.5px]">{title}</span>
                    <span className="text-small text-gray">{z.staged ? t('stage됨') : t('stage 안 됨')}</span>
                    <Badge variant={z.staged ? 'success' : 'warn'} className="min-w-5 text-center font-bold">{z.entries.length}</Badge>
                    <Delta add={add} del={del} />
                    {/* stage(unstage)는 제목 옆 왼쪽(보라), 폐기와 삭제는 오른쪽 끝(빨강): 붙어 있으면 잘못 누르기 쉬움 */}
                    <Button size="xs" variant="subtle" disabled={!es.length || slow} onClick={() => move(z.staged, es.map((e) => e.file))}>{z.staged ? t('unstage') : t('stage')}</Button>
                    {z.entries.length > 0 && <Button size="xs" disabled={slow} onClick={() => all(z.staged)}>{z.staged ? t('모두 unstage') : t('모두 stage')}</Button>}
                    {!z.staged && (
                      <span className="ml-auto flex gap-1.5">
                        <Button size="xs" variant="danger" disabled={!es.length} title={t('선택한 변경 폐기')} onClick={() => onDiscard(es)}>{t('폐기')}</Button>
                        <Button size="xs" variant="danger" disabled={!es.length} title={t('선택한 파일 삭제')} onClick={() => onDelete(es)}>{t('삭제')}</Button>
                      </span>
                    )}
                  </div>
                  {!z.entries.length && (
                    <div className="px-3 pt-1.5 pb-3.5 text-small text-gray">{z.staged ? t('아직 commit에 넣은 파일이 없습니다. 아래 파일을 stage하세요.') : t('변경된 파일이 없습니다.')}</div>
                  )}
                  {z.entries.length > 0 && (
                    <div className="px-1.5 pb-2">
                      {z.groups.map((g, gi) => (
                        <div key={gi}>
                          {g.title && <div className="px-3 pt-1.5 pb-0.5 text-micro font-semibold text-silver">{`${g.title} ${g.items.filter((it) => it.kind === 'row').length}`}</div>}
                          <LongList items={g.items} need={sel?.staged === z.staged ? g.items.findIndex((it) => it.kind === 'row' && it.e.file === sel.file) + 1 : 0} row={(it) => it.kind === 'ext'
                            ? <div key={'x' + it.text} className="px-3 pt-1.5 pb-0.5 font-mono text-micro text-silver">{it.text}</div>
                            : ((r: Row) => (
                              <FileRow
                                key={r.key}
                                e={r.e}
                                k={r.key}
                                staged={r.staged}
                                stat={z.stats.get(r.file)}
                                cur={sel?.file === r.file && sel.staged === r.staged}
                                picked={checks.has(r.key)}
                                check={checkCell(r)}
                                onOpen={() => onRowClick(r.e, r.staged)}
                                onDown={(ev) => onRowDown(ev, r)}
                                onToggle={() => move(r.staged, [r.file])}
                                onMenu={(ev) => onRowMenu(ev, r)}
                              />
                            ))(byKey.get(rowKey(z.staged, it.e.file))!)} />
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            );
          })}
        </div>
        <div className="relative flex-none border-t border-line bg-surface px-5 pt-3 pb-4">
          {msgHandle}
          <textarea
            value={msg}
            style={{ height: msgH, maxHeight: 'calc(100vh - 320px)' }}
            placeholder={t('commit 메시지')}
            aria-label={t('commit 메시지')}
            onChange={(e) => onMsg(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canCommit) { e.preventDefault(); onCommit(); } }}
            className="block w-full resize-none rounded-btn border border-line bg-canvas px-2.5 py-2 font-mono text-caption outline-none transition-colors focus:border-brand"
          />
          <div className="mt-2"><AmendCheck on={amend} can={canAmend} onChange={onAmend} /></div>
          <Button variant="primary" size="md" className="mt-2 w-full" disabled={!canCommit} title="Ctrl+Enter" onClick={onCommit}>
            {running ? t('실행 중…') : amend ? t('commit 수정') : t('commit ({n}개 파일)', { n: stagedCount })}
          </Button>
        </div>
      </div>
    </Sheet>
    {/* 끄는 동안의 이름표: 시트는 미끄러져 나오는 변형이 걸려 있어 그 밖에 그림 */}
    {dragLabel}
    </>
  );
}
