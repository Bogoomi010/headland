// 스태시 시트: 새 스태시 저장, 목록, 선택한 스태시의 파일/변경 내용, 적용, 꺼내기, 삭제
import { useEffect, useRef, useState } from 'react';
import { askOk, lines, relTime, type Git, type Report } from '../lib/git';
import { numRows, type Stat } from '../lib/changes';
import { parseStashSubject, type Stash } from '../lib/stash';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { LaptopIcon } from '../ui/icons';
import PathLabel from '../ui/PathLabel';
import LongList from '../ui/LongList';
import { arrowRows } from '../ui/arrowRows';
import Sheet from '../ui/Sheet';
import { useMenu } from '../ui/ContextMenu';
import { useEsc } from '../ui/useEsc';
import { t } from '../i18n';
import { StatCell, statusLabel } from './ChangesSheet';
import StatusIcon from '../ui/StatusIcon';
import DiffPanel, { diffData, textData, type DiffData } from './DiffPanel';
import { revPreview, type PreviewData } from './Preview';

type SFile = { file: string; from?: string; stat: Stat | undefined; untracked: boolean; code: string };
const keyOf = (f: SFile) => (f.untracked ? '?' : '') + f.file; // 같은 경로가 추적 파일과 추적 안 된 파일 양쪽에 있을 수 있음 (rm --cached 뒤의 stash -u)

const quote = (a: string) => (/[\s()"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
const cmdText = (args: string[]) => 'git ' + args.map(quote).join(' ');

type Props = {
  repo: string;
  stashes: Stash[];
  changeN: number;
  inner: boolean; // 안에 다른 git 저장소가 있어 담지 못하는 폴더가 있음 (changeN 에는 없음)
  newN: number; // changeN 가운데 추적 안 된 파일
  blocked: string; // 비어 있지 않으면 새 stash 를 막고 이 글을 알림 (멈춘 merge 등이 있을 때)
  git: Git;
  report: Report;
  onReload: () => Promise<void>;
  onClose: () => void;
};

export default function StashSheet({ repo, stashes, changeN, inner, newN, blocked, git, report, onReload, onClose }: Props) {
  const [selHash, setSelHash] = useState<string | null>(null); // 목록이 밀려도 같은 스태시를 가리키도록 해시로 기억
  const [files, setFiles] = useState<{ hash: string; list: SFile[] } | null>(null);
  const [file, setFile] = useState<string | null>(null); // 고른 파일의 keyOf
  const [diff, setDiff] = useState<DiffData | null>(null);
  const [preview, setPreview] = useState<PreviewData>();
  const [msg, setMsg] = useState('');
  const [untracked, setUntracked] = useState(false);
  const [busy, setBusy] = useState(false);
  const gitRef = useRef(git);
  gitRef.current = git;

  const entry = stashes.find((s) => s.hash === selHash) ?? null;

  useEffect(() => { if (selHash && !entry) setSelHash(null); }, [entry, selHash]);
  useEffect(() => { setFile(null); }, [selHash]);

  // 선택한 스태시의 파일 목록: 추적 파일(numstat) + 추적 안 된 파일(^3 이 있을 때만). 읽는 사이 번호(stash@{n})가 밀릴 수 있어 해시로 읽음
  useEffect(() => {
    if (!entry) { setFiles(null); return; }
    let live = true;
    const { hash } = entry;
    (async () => {
      const g = gitRef.current;
      const num = await g(['diff', '-M', '--numstat', '-z', `${hash}^1`, hash]);
      if (num === null) return;
      const st = ((await g(['diff', '--name-status', '--no-renames', '-z', `${hash}^1`, hash])) ?? '').split('\0'), codes = new Map<string, string>(); // 상태, 경로가 번갈아 나옴
      for (let i = 1; i < st.length; i += 2) codes.set(st[i], st[i - 1]);
      const list: SFile[] = numRows(num).map((r) => ({ file: r.file, from: r.from, stat: r.bin ? 'bin' : r, untracked: false, code: r.from ? 'R' : codes.get(r.file) ?? 'M' }));
      if ((await g(['rev-parse', '--verify', '-q', `${hash}^3`], true)) !== null) {
        const names = await g(['show', '--name-only', '--format=', `${hash}^3`]);
        for (const f of lines(names)) list.push({ file: f, stat: undefined, untracked: true, code: '?' });
      }
      if (live) setFiles({ hash, list });
    })();
    return () => { live = false; };
  }, [entry?.hash]);

  // 목록 아래쪽의 것을 펼치면 내용이 화면 밖에 생기므로 보이는 곳까지 올림
  const openRef = useRef<HTMLElement>(null);
  useEffect(() => { if (files) openRef.current?.scrollIntoView({ block: 'nearest' }); }, [files]);

  // 선택한 파일의 변경 내용
  const cur = files && files.hash === selHash ? files.list.find((x) => keyOf(x) === file) ?? null : null;
  useEffect(() => {
    setDiff(null);
    setPreview(undefined);
    if (!cur || !selHash) return;
    let live = true;
    const key = `0:${cur.file}`;
    (async () => {
      // 추적 안 된 파일은 ^3 에 통째로 들어 있음 (전체를 추가 줄로)
      const out = await gitRef.current(cur.untracked ? ['show', `${selHash}^3:${cur.file}`] : ['diff', '-M', `${selHash}^1`, selHash, '--', cur.file, ...(cur.from ? [cur.from] : [])]);
      if (!live || out === null) return;
      setDiff(cur.untracked ? textData(key, out) : diffData(key, out));
      setPreview(cur.untracked ? revPreview(repo, cur, '', `${selHash}^3`, 'new file mode') : revPreview(repo, cur, `${selHash}^1`, selHash, out));
    })();
    return () => { live = false; };
  }, [cur?.file, cur?.untracked, selHash]);

  // Esc: 변경 내용 패널 → 시트. 글을 적던 메시지 칸의 것은 그 칸이 받음 (아래 onKeyDown)
  useEsc((e) => {
    if (e.isComposing || (e.target instanceof HTMLInputElement && e.target.type === 'text' && e.target.value)) return false;
    if (file) setFile(null); else onClose();
  });

  const run = async (args: string[], ask: string, clearSel = false): Promise<boolean> => {
    if (busy || !(await askOk(ask))) return false;
    setBusy(true);
    // stash 는 번호(stash@{n})로 가리키는데, 목록을 그린 뒤 번호가 밀렸을 수 있음 (터미널이나 다른 worktree 에서 넣고 뺌): 같은 stash 인지 먼저 확인
    const target = args[1] === 'apply' || args[1] === 'drop' ? stashes.find((s) => s.ref === args[2]) : undefined;
    if (target && (await git(['rev-parse', '--verify', '-q', target.ref], true))?.trim() !== target.hash) {
      report(t('stash 목록이 그사이 바뀌었습니다. 목록을 다시 불러왔으니 다시 고르세요.'), true);
      await onReload();
      setBusy(false);
      return false;
    }
    const out = await git(args);
    if (out !== null && out.includes('No local changes to save')) {
      report(t("저장할 변경이 없습니다. 추적 안 된 파일만 있다면 '추적 안 된 파일 포함'을 켜세요."), true);
    } else if (out !== null) {
      report(args[1] === 'apply' ? t('stash를 적용했습니다. 목록에는 그대로 남아 있습니다.') : t('완료: {cmd}', { cmd: cmdText(args) }));
      if (clearSel) setSelHash(null);
    }
    await onReload(); // 충돌로 실패해도 작업 폴더는 바뀌었을 수 있으므로 항상 다시 읽음
    setBusy(false);
    return out !== null;
  };
  const [openMenu, menu] = useMenu();
  const drop = (s: { ref: string; subject: string }) => run(['stash', 'drop', s.ref], `${t('stash {ref}을(를) 삭제할까요?', { ref: s.ref })}\n\n${s.subject}\n\n${t('삭제하면 되돌리기 어렵습니다.')}`); // 펼쳐 둔 것을 지웠으면 위에서 접음
  const confirmRun = (args: string[], clearSel = false) => run(args, `${t('다음 명령을 실행할까요?')}\n\n${cmdText(args)}`, clearSel);

  const saveN = untracked ? changeN : changeN - newN;
  const pushArgs = ['stash', 'push', ...(msg.trim() ? ['-m', msg.trim()] : []), ...(untracked ? ['-u'] : [])];
  const savePush = async () => {
    if (blocked) return report(blocked, true); // 멈춘 merge 등이 있는 동안의 stash 는 그 작업을 말없이 없앰
    if (await confirmRun(pushArgs, true)) setMsg('');
  };

  return (
    <>
    <Sheet
      title={t('stash')}
      pic="stash"
      onClose={onClose}
      left={cur && <DiffPanel file={cur.file} staged={false} data={diff} preview={preview} tag={{ text: cur.untracked ? t('새 파일') : t('stash'), variant: cur.untracked ? 'success' : 'brand' }} onClose={() => setFile(null)} />}
    >
      <div className="flex-1 overflow-y-auto px-5 pt-3.5 pb-6">
        <div className="rounded-card border border-line bg-surface p-4 shadow-subtle">
          <h3 className="m-0 font-display text-body font-bold tracking-[-0.5px]">{t('새 stash')}</h3>
          <div className="mt-0.5 text-small text-gray">{saveN > 0 ? t('현재 변경 {n}개 파일을 잠시 치워 둠', { n: saveN }) : changeN ? t("저장할 변경이 없습니다. 추적 안 된 파일만 있다면 '추적 안 된 파일 포함'을 켜세요.") : inner ? t('안에 다른 git 저장소가 있는 폴더는 stash에 담을 수 없습니다.') : t('변경된 파일이 없습니다.')}</div>
          <input
            value={msg}
            placeholder={t('메시지 (선택)')}
            spellCheck={false}
            onChange={(e) => setMsg(e.target.value)}
            // Esc: 적은 글이 있으면 글은 둔 채 칸에서 나옴 (다음 Esc 가 시트를 닫음), 비었으면 바로 닫기. 한글 조합 중의 Esc 는 조합만 끝냄
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              const composing = e.nativeEvent.isComposing;
              if (composing || msg) e.stopPropagation();
              if (!composing && msg) e.currentTarget.blur();
            }}
            className="mt-2.5 w-full rounded-btn border border-line bg-surface px-2.5 py-2 text-body text-ink outline-none transition-colors placeholder:text-silver focus:border-brand"
          />
          <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-caption text-ink">
            <input type="checkbox" checked={untracked} onChange={(e) => setUntracked(e.target.checked)} className="size-3.5 accent-brand" />
            {t('추적 안 된 파일 포함')}
          </label>
          <code className="my-3 block rounded-chip bg-canvas px-2.5 py-2 font-mono text-small break-all text-gray">{cmdText(pushArgs)}</code>
          <Button variant="primary" disabled={saveN <= 0 || busy} onClick={savePush}>{t('현재 변경 저장')}</Button>
        </div>

        <div className="mt-4 mb-2 flex items-center gap-2 text-small font-semibold text-gray">
          {t('저장된 stash')} <Badge variant="neutral" className="min-w-5 text-center font-bold!">{stashes.length}</Badge>
        </div>
        {!stashes.length && <div className="py-8 text-center text-caption text-gray">{t('stash가 없습니다.')}</div>}
        <div className="flex flex-col gap-2">
          {stashes.map((s) => {
            const on = s.hash === selHash;
            const { branch, message, wip } = parseStashSubject(s.subject);
            const ready = files && files.hash === s.hash;
            return (
              <section key={s.hash} ref={on ? openRef : undefined} className={`overflow-hidden rounded-card border bg-surface shadow-subtle transition-colors ${on ? 'border-brand' : 'border-line'}`}>
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={on}
                  onKeyDown={(e) => { if (e.key === 'Enter') setSelHash(on ? null : s.hash); }}
                  onClick={() => setSelHash(on ? null : s.hash)}
                  onContextMenu={(ev) => openMenu(ev, [{ label: t('적용'), disabled: busy, onClick: () => confirmRun(['stash', 'apply', s.ref]) }, { label: t('제거'), danger: true, disabled: busy, onClick: () => drop(s) }])}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-2.5 transition-colors ${on ? 'bg-brand-subtle' : 'hover:bg-fill'}`}
                >
                  <span className="flex-none font-mono text-small text-silver">{s.ref}</span>
                  {branch && (
                    <span className="inline-flex max-w-40 flex-none items-center gap-1 rounded-full bg-neutral-subtle px-2 text-small leading-[18px] whitespace-nowrap text-neutral-ink" title={branch}>
                      <LaptopIcon size={11} /><span className="truncate">{branch}</span>
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate" title={s.subject}>{wip ? t('메시지 없음 (“{title}” 다음에 넣음)', { title: message }) : message || t('(메시지 없음)')}</span>
                  <span className="flex-none text-small text-silver" title={s.hash.slice(0, 7)}>{relTime(s.time)}</span>
                </div>
                {on && (
                  <div className="border-t border-line">
                    <div className="flex items-center gap-2 px-3 py-2">
                      <span className="flex-1 text-small text-gray">{ready ? t('파일 {n}개', { n: files.list.length }) : t('불러오는 중...')}</span>
                      <Button variant="primary" disabled={busy} title={`git stash apply ${s.ref}`} onClick={() => confirmRun(['stash', 'apply', s.ref])}>{t('적용')}</Button>
                      <Button
                        className="!text-danger"
                        disabled={busy}
                        title={`git stash drop ${s.ref}`}
                        onClick={() => drop(s)}
                      >{t('제거')}</Button>
                    </div>
                    <div onKeyDown={arrowRows} className="px-1.5 pb-2">
                      {ready && <LongList items={files.list} row={(f) => (
                        <div
                          key={keyOf(f)}
                          data-row
                          role="button"
                          tabIndex={0}
                          onClick={() => setFile(file === keyOf(f) ? null : keyOf(f))}
                          className={`flex cursor-pointer items-center gap-2 rounded-chip px-2 py-1 transition-colors ${file === keyOf(f) ? 'bg-brand-subtle shadow-[inset_2px_0_0_var(--color-brand)]' : 'hover:bg-fill'}`}
                        >
                          <StatusIcon code={f.code} label={statusLabel(f.code)} />
                          <PathLabel path={f.file} from={f.from} />
                          <StatCell st={f.stat} />
                        </div>
                      )} />}
                      {ready && !files.list.length && <div className="px-2 py-1.5 text-small text-gray">{t('변경된 파일이 없습니다.')}</div>}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </Sheet>
    {menu}
    </>
  );
}
