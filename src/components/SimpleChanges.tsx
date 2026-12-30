// 심플 화면의 변경 창: stage, unstage, commit, 고른 파일의 변경 폐기와 파일 삭제를 하는 창. 제목 표시줄 아래를 모두 덮음 (정렬, 그림 미리보기 없음)
// 왼쪽 Unstaged, 오른쪽 Staged 카드 둘. 체크는 선택만 하고(체크박스를 눌러야만 체크됨), 카드 머리의 버튼이 체크한 파일에 실행함
// 체크박스에서 누른 채 위아래로 끌면 지나간 줄을 한꺼번에 체크 또는 해제. 코드 뷰에서는 고른 줄이나 hunk 만 stage, unstage
// 줄을 다른 카드로 끌어 놓으면 stage 또는 unstage (체크한 줄을 끌면 그 카드에서 체크한 것 전부). 더블클릭하면 코드 뷰가 창 전체 모달로 열림
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { Git } from '../lib/git';
import { cachedArgs, headPath, noPick, workArgs, unstageArgs, type Changes, type Entry, type DRow } from '../lib/changes';
import { commitWhy } from '../lib/gitHint';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Pic from '../ui/Pic';
import ContextMenu, { type MenuItem } from '../ui/ContextMenu';
import PathLabel from '../ui/PathLabel';
import LongList from '../ui/LongList';
import StatusIcon from '../ui/StatusIcon';
import { SwapIcon } from '../ui/icons';
import { useDragWidth } from '../ui/useDragWidth';
import { useEsc } from '../ui/useEsc';
import AmendCheck from '../ui/AmendCheck';
import { rowKey, useFileChecks, type CheckRow } from '../ui/useFileChecks';
import { useSlow } from '../ui/useSlow';
import { t } from '../i18n';
import { calm } from '../lib/uiMode';
import { byName } from '../sort';
import { statusLabel } from './ChangesSheet';
import { DiffModal, conflictData, diffData, keepDiff, newFileData, sideNames, type DiffData, type Sides } from './DiffPanel';
import { previewOf } from './Preview';

type Row = CheckRow;
// 이름순. 충돌 파일은 맨 위 (먼저 풀어야 할 것이라)
const toRows = (staged: boolean, es: Entry[]): Row[] =>
  [...es].sort((a, b) => Number(b.code === 'U') - Number(a.code === 'U') || byName(a.file, b.file)).map((e) => ({ key: rowKey(staged, e.file), staged, e }));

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
  amendWhy: string; // 지금 amend 할 수 없는 까닭 ('' = 할 수 있음)
  onAmend: (on: boolean) => void;
  onClose: () => void; // 닫기 요청 (✕, Esc): 받는 쪽이 leaving 을 켜면 아래로 내려간 뒤 onGone
  leaving: boolean;
  onGone: () => void;
  onDiscard: (es: Entry[]) => void; // 고른 파일의 변경 폐기 (확인은 받는 쪽에서)
  onDelete: (es: Entry[]) => void; // 고른 파일을 디스크에서 삭제
  onIgnore: (es: Entry[]) => void; // 고른 새 파일을 .gitignore 에 추가
  stashWhy: string; // 지금 stash 할 수 없는 까닭 ('' = 할 수 있음)
  onStash: (es: Entry[]) => void; // 고른 파일만 stash
  onBlame: (file: string) => void; // 줄마다 마지막으로 고친 commit 보기
  banner: ReactNode; // 멈춘 작업의 띠 (없으면 비어 있음)
  sides: Sides; // 충돌한 양쪽이 무엇인지 (이름이 달라짐)
  resolveMenu: (file: string) => MenuItem[]; // 충돌 파일이면 한쪽 내용으로 정하는 메뉴 (아니면 빈 목록)
  onLines: (file: string, staged: boolean, picked: number[], lines: DRow[], drop?: boolean) => void; // 코드 뷰에서 고른 줄만 stage(staged 이면 unstage)
};

export default function SimpleChanges({ repo, changes, msg, onMsg, git, onReload, onCommit, committing, amend, amendWhy, onAmend, onClose, leaving, onGone, onDiscard, onDelete, onIgnore, stashWhy, onStash, onBlame, banner, sides, resolveMenu, onLines }: Props) {
  // 화면에 놓인 순서(왼쪽 Unstaged 먼저)와 같게: Shift 범위 선택이 이 순서를 따름
  const rows = useMemo<Row[]>(() => [...toRows(false, changes?.unstaged ?? []), ...toRows(true, changes?.staged ?? [])], [changes]);
  const stagedN = changes?.staged.length ?? 0;
  // commit 메시지 칸 높이: 메시지 줄의 위 경계를 끌어 조절 (기본 두 줄)
  const { width: msgH, handle: msgHandle } = useDragWidth('ga.msg.simple.height', 54, 54, () => window.innerHeight - 230, 'top');
  const fileN = useMemo(() => new Set(rows.map((r) => r.e.file)).size, [rows]);
  const [slow, watch] = useSlow(); // stage, unstage: 파일이 많으면 수 초가 걸려 그동안 commit 단추에 실행 중이라고 보이고 다시 누르지 못하게 함
  const running = committing || slow;
  const off = commitWhy(sides, stagedN, amend, msg, changes?.conflicts.length ?? 0, t), canCommit = !running && !off;

  const run = (args: string[]) => watch((async () => { if ((await git(args)) !== null) await onReload(); })());
  // 옮긴 파일이 반대쪽 카드로 날아가는 연출(FLIP): 카드가 overflow-hidden 이라 줄 자체를 움직이면 잘리므로,
  // 옮기기 직전 줄을 복제해 두었다가 목록이 바뀐 뒤 화면 위(fixed)에서 옛 자리에서 새 자리로 날림. 새 줄은 그동안 숨김
  const boxRef = useRef<HTMLElement>(null);
  const flip = useRef<{ ghost: HTMLElement; from: DOMRect; key: string }[] | null>(null);
  // 옮기기: Staged 쪽 파일은 unstage, Unstaged 쪽 파일은 stage
  const move = (fromStaged: boolean, files: string[]) => {
    if (!files.length) return;
    // ponytail: 30개 넘게 옮기면 연출 없이 (복제본이 화면을 덮음)
    flip.current = files.length > 30 ? null : files.flatMap((f) => {
      const el = boxRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(rowKey(fromStaged, f))}"]`);
      return el ? [{ ghost: el.cloneNode(true) as HTMLElement, from: el.getBoundingClientRect(), key: rowKey(!fromStaged, f) }] : [];
    });
    run(fromStaged ? unstageArgs(files, changes?.staged ?? []) : ['add', '--', ...files]);
  };
  useLayoutEffect(() => {
    const fl = flip.current;
    if (!fl) return;
    flip.current = null;
    if (calm()) return;
    for (const { ghost, from, key } of fl) {
      const to = boxRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
      if (!to) continue;
      const b = to.getBoundingClientRect();
      Object.assign(ghost.style, { position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, margin: '0', zIndex: '50', pointerEvents: 'none', background: 'var(--color-surface)', boxShadow: 'var(--shadow-subtle)' });
      document.body.appendChild(ghost);
      to.style.visibility = 'hidden';
      ghost.animate([{ transform: 'none' }, { transform: `translate(${b.left - from.left}px, ${b.top - from.top}px)` }], { duration: 280, easing: 'cubic-bezier(0.3, 0.9, 0.4, 1)' })
        .finished.finally(() => { ghost.remove(); to.style.visibility = ''; });
    }
  }, [rows]);

  // 체크 선택과 끌기 (노멀 화면과 같은 훅)
  const { sel, setSel, inZone, checkedIn, onRowDown, dragging, checkCell, zoneCheck, zoneCls, dragLabel } = useFileChecks(rows, move);

  // 우클릭: 체크한 줄이면 체크한 것 전부, 아니면 그 줄 하나에 실행 (체크는 건드리지 않음)
  const [menu, setMenu] = useState<{ x: number; y: number; rows: Row[] } | null>(null);
  const onMenu = (ev: MouseEvent, r: Row) => {
    ev.preventDefault();
    setMenu({ x: ev.clientX, y: ev.clientY, rows: sel.has(r.key) ? rows.filter((x) => sel.has(x.key)) : [r] });
  };

  // 코드 뷰: 그 카드의 변경을 보여 줌. 보던 파일이 다른 카드로 옮겨 가면(stage, unstage) 따라감
  const [open, setOpen] = useState<string | null>(null);
  const [diff, setDiff] = useState<DiffData | null>(null);
  const cur = open ? rows.find((r) => r.key === open) ?? rows.find((r) => r.e.file === open.slice(2)) ?? null : null;
  const side = !!cur?.staged;
  const preview = useMemo(() => (cur ? previewOf(repo, cur.e, side, sideNames(sides)) : undefined), [cur, side, repo, sides]);
  useEffect(() => {
    if (!cur) { setDiff(null); if (open) setOpen(null); return; }
    if (cur.key !== open) return setOpen(cur.key); // 옮겨 간 쪽을 기억: 옛 카드에 그 파일이 다시 생겨도 보던 쪽 그대로
    let live = true;
    const file = cur.e.file;
    const key = `${side ? 1 : 0}:${file}`;
    (async () => {
      let data: DiffData | null = null;
      if (cur.e.untracked) {
        data = await newFileData(repo, key, file);
      } else if (!side && cur.e.code === 'U') {
        data = await conflictData(git, key, cur.e, sides);
      } else {
        const out = await git(side ? cachedArgs(cur.e, file) : workArgs(file));
        if (out !== null) data = diffData(key, out, !side, (side ? changes?.statS : changes?.statU)?.get(file) === 'bin');
      }
      if (live && data) { const d = data; setDiff((old) => keepDiff(old, d)); }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 고른 파일과 그 상태가 바뀔 때만
  }, [open, cur?.key, changes]);

  // Esc: 코드 뷰가 열려 있으면 나중에 뜬 그쪽이 먼저 받아 닫음. 다음은 체크 해제, 그다음 창 닫기
  useEsc(() => { if (sel.size) setSel(new Set()); else onClose(); });
  // Ctrl+A: 메시지 칸 밖에서는 모든 줄 체크
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 위에 다른 창(blame, 충돌 해결, 확인이나 오류 창)이 떠 있으면 받지 않음 (코드 뷰는 data-diff-modal 이라 여기서 함께 걸림)
      if (document.querySelector('[data-diff-modal]') || document.querySelectorAll('[role="dialog"]').length > 1) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !open && !(e.target instanceof Element && e.target.closest('textarea, input'))) {
        e.preventDefault();
        setSel(new Set(rows.map((r) => r.key)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rows, open]);

  const card = (staged: boolean) => {
    const list = inZone(staged);
    const picked = checkedIn(staged);
    const n = picked.length;
    const es = picked.map((r) => r.e);
    const zone = staged ? 'Staged' : 'Unstaged';
    return (
      <div
        data-zone={staged ? 's' : 'u'}
        className={`flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-card border bg-surface shadow-subtle transition-colors ${zoneCls(staged)}`}
      >
        {/* 노멀 화면 변경사항 창의 카드와 같은 모양: 굵은 제목, 색은 개수 배지에만 */}
        <div className="flex flex-none flex-wrap items-center gap-1.5 px-2.5 pt-2 pb-1">
          {zoneCheck(staged, `${zone}: ${t('전체 선택')}`)}
          <span className="ml-0.5 font-display text-body font-bold tracking-[-0.5px]">{zone}</span>
          <Badge variant={staged ? 'success' : 'warn'} className="min-w-5 text-center font-bold!">{list.length}</Badge>
          {/* stage(unstage)는 제목 옆 왼쪽(보라), 폐기와 삭제는 오른쪽 끝(빨강): 붙어 있으면 잘못 누르기 쉬움 */}
          <Button size="xs" variant="subtle" className="ml-1" disabled={!n || slow} title={n ? undefined : t('먼저 파일을 체크하세요')} onClick={() => move(staged, es.map((e) => e.file))}>{staged ? t('unstage') : t('stage')}</Button>
          {!staged && (
            <span className="ml-auto flex gap-1.5">
              <Button size="xs" variant="danger" disabled={!n} title={n ? t('선택한 변경 폐기') : t('먼저 파일을 체크하세요')} onClick={() => onDiscard(es)}>{t('폐기')}</Button>
              <Button size="xs" variant="danger" disabled={!n} title={n ? t('선택한 파일 삭제') : t('먼저 파일을 체크하세요')} onClick={() => onDelete(es)}>{t('삭제')}</Button>
            </span>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-1.5">
          {!list.length && <div className="px-1.5 pt-0.5 pb-1.5 text-small text-gray">{staged ? t('아직 commit에 넣은 파일이 없습니다. 파일을 체크하고 stage를 누르거나 이쪽으로 끌어 놓으세요.') : t('변경된 파일이 없습니다.')}</div>}
          <LongList items={list} row={(r) => (
            <div
              key={r.key}
              data-file={r.e.file}
              data-key={r.key}
              data-picked={sel.has(r.key) || undefined}
              onDoubleClick={() => setOpen(r.key)}
              onPointerDown={(ev) => onRowDown(ev, r)}
              onContextMenu={(ev) => onMenu(ev, r)}
              className={`flex h-7.5 items-center gap-2 rounded-chip px-1.5 transition-colors select-none ${sel.has(r.key) ? 'bg-brand-subtle shadow-[inset_2px_0_0_var(--color-brand)]' : 'hover:bg-fill'}`}
            >
              {checkCell(r)}
              <StatusIcon code={r.e.code} label={statusLabel(r.e.code)} />
              {/* 키보드: Tab 으로 와서 Enter 로 코드 뷰 (체크는 체크박스에서 Space) */}
              <button type="button" onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); setOpen(r.key); } }} className="flex min-w-0 flex-1 cursor-default text-caption"><PathLabel path={r.e.file} from={r.e.from} /></button>
            </div>
          )} />
        </div>
      </div>
    );
  };

  const mRows = menu?.rows ?? [];
  const mEs = [...new Map([...mRows].reverse().map((r) => [r.e.file, r.e])).values()].reverse(); // 두 카드에 모두 있는 파일(일부만 stage)은 하나로
  const mN = mEs.length, goneAll = mEs.every((e) => e.code === 'D'), goneMsg = goneAll ? t('삭제된 파일입니다') : undefined;
  const toStage = mRows.filter((r) => !r.staged).map((r) => r.e.file);
  const toUnstage = mRows.filter((r) => r.staged).map((r) => r.e.file);

  return (
    <>
      {/* 제목 표시줄(--ga-sheet-top) 아래부터 아래 버튼 줄(--ga-bottom) 위까지 덮음. 버튼 줄(pull, push, stash)은 그대로 보이고 눌림. 닫기는 ✕ 와 Esc */}
      <section ref={boxRef} role="dialog" aria-modal="true" aria-label={t('변경사항')} className={`fixed inset-x-0 top-(--ga-sheet-top) bottom-(--ga-bottom) z-10 flex flex-col bg-surface ga-plate isle:inset-x-3.5 isle:mt-[max(0px,40px-var(--ga-sheet-top))] isle:mb-1 isle:overflow-hidden ${leaving ? 'fx-sheet-down' : 'fx-sheet-up'}`}
        onAnimationEnd={(e) => { if (e.target === e.currentTarget && e.animationName === 'fx-sheet-down') onGone(); }}>
        <div className="flex flex-none items-center gap-2 border-b border-line px-3 py-2.5">
          <h2 className="m-0 flex items-center gap-2 text-body font-semibold"><Pic of="changes" />{t('변경')} {fileN}</h2>
          <span className="flex-1" />
          <Button data-x="" size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        {/* 낮은 창에 멈춘 작업의 띠까지 있으면 파일 목록이 눌려 없어짐: 목록은 두세 줄 높이를 지키고 이 안에서 스크롤 */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {banner}
        {/* 왼쪽 Unstaged, 오른쪽 Staged. 카드가 칸 높이를 다 채워 빈 곳에 놓아도 옮겨지고, 줄이 많으면 카드 안에서 스크롤 */}
        {/* 좁고 높은 창(slim-tall)은 위 Unstaged, 아래 Staged 로 쌓음: 나란히 두면 카드가 180px 라 파일 이름이 안 보임 */}
        <div className={`flex min-h-40 max-[520px]:min-h-60 flex-1 gap-1.5 bg-canvas p-2.5 isle:bg-transparent slim-tall:flex-col ${dragging ? 'cursor-grabbing' : ''}`}>
          {!rows.length ? <div className="flex-1 px-2 py-6 text-center text-small text-gray">{t('변경된 파일이 없습니다.')}</div> : (
            <>
              {card(false)}
              <SwapIcon size={22} className="flex-none self-center text-silver slim-tall:rotate-90" />
              {card(true)}
            </>
          )}
        </div>
        <div className="relative flex flex-none items-stretch gap-2 border-t border-line p-3">
          {msgHandle}
          <textarea
            value={msg}
            style={{ minHeight: msgH, maxHeight: `min(100vh - 230px, max(${msgH}px, 40vh))` }}
            placeholder={t('commit 메시지')}
            aria-label={t('commit 메시지')}
            onChange={(e) => onMsg(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canCommit) { e.preventDefault(); onCommit(); } }}
            className="block min-w-0 flex-1 field-sizing-content resize-none rounded-chip border border-line bg-canvas px-2.5 py-1.5 text-caption text-ink outline-none transition-colors placeholder:text-silver focus:border-brand"
          />
          <div className="flex flex-none flex-col justify-end gap-1.5">
            <AmendCheck on={amend} why={amendWhy} onChange={onAmend} />
            <Button variant="primary" className="max-h-8 flex-1" disabled={!canCommit} title={off || 'Ctrl+Enter'} onClick={onCommit}>{running ? t('실행 중…') : amend ? t('commit 수정') : t('commit ({n}개 파일)', { n: stagedN })}</Button>
          </div>
        </div>
        </div>
      </section>
      {dragLabel}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            ...(toStage.length ? [{ label: mN > 1 ? t('stage ({n}개)', { n: toStage.length }) : t('stage'), onClick: () => move(false, toStage) }] : []),
            ...(toUnstage.length ? [{ label: mN > 1 ? t('unstage ({n}개)', { n: toUnstage.length }) : t('unstage'), onClick: () => move(true, toUnstage) }] : []),
            ...(mN === 1 ? resolveMenu(mEs[0].file) : []),
            { label: mN > 1 ? t('stash ({n}개)', { n: mN }) : t('stash'), disabled: !!stashWhy, title: stashWhy || undefined, onClick: () => onStash(mEs) },
            ...(mN === 1 ? [{ label: t('blame'), disabled: !headPath(changes?.staged ?? [], mEs[0]) || goneAll, title: goneMsg ?? (headPath(changes?.staged ?? [], mEs[0]) ? undefined : t('아직 commit된 적이 없는 파일입니다')), onClick: () => onBlame(mEs[0].file) }] : []),
            // 새 파일만 고른 경우에만 (추적 중인 파일은 무시해도 계속 추적됨)
            ...(mEs.every((e) => e.untracked) ? [{ sep: true } as const, { label: mN > 1 ? t('.gitignore 에 추가 ({n}개)', { n: mN }) : t('.gitignore 에 추가'), onClick: () => onIgnore(mEs) }] : []),
            { sep: true },
            { label: mN > 1 ? t('변경 폐기 ({n}개)', { n: mN }) : t('변경 폐기'), danger: true, onClick: () => onDiscard(mEs) },
            { label: mN > 1 ? t('파일 삭제 ({n}개)', { n: mN }) : t('파일 삭제'), danger: true, disabled: goneAll, title: goneMsg, onClick: () => onDelete(mEs) },
          ]}
        />
      )}
      {cur && <DiffModal file={cur.e.file} staged={side} data={diff} preview={preview} icon={<StatusIcon code={cur.e.code} label={statusLabel(cur.e.code)} />} onClose={() => setOpen(null)} onPick={noPick(cur.e, side) ? undefined : (picked, lines, drop) => onLines(cur.e.file, side, picked, lines, drop)} />}
    </>
  );
}
