// 무시 목록 창: 저장소의 무시 파일(.gitignore 들, 나만 쓰는 .git/info/exclude)을 고침
// 위 = 무시 규칙(파일에 적힌 줄, × 나 우클릭 메뉴로 빼기), 아래 = 아직 무시하지 않은 새 파일과 폴더(추적 안 된 항목, + 로 넣기). 넣고 뺀 것은 저장을 눌러야 파일에 씀
// 두 목록을 좌우로 나란히 두면 같은 줄의 경로끼리 짝처럼 읽혀서 위아래로 나누고 아래는 바탕색을 달리함
// 내용은 글(text) 하나로 들고 있고 목록은 그 글의 줄을 보여 주는 것이라, 주석과 빈 줄, 줄 순서가 그대로 남음
// 줄 끝(CRLF)과 BOM 은 Rust 쪽이 원래 파일대로 지킴
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type { Exec, Done } from './BranchDialog';
import { extName, ignoreEsc } from '../lib/changes';
import { askOk, lines, list, tryGit } from '../lib/git';
import { useSlow } from '../ui/useSlow';
import Dialog, { fieldCls } from '../ui/Dialog';
import Button from '../ui/Button';
import Segmented from '../ui/Segmented';
import { useMenu } from '../ui/ContextMenu';
import { FileIcon, FolderIcon } from '../ui/icons';
import { t, tx } from '../i18n';

const ROOT = '.gitignore';
const MINE = '.git/info/exclude';
const SHOW_MAX = 300; // 추적 안 된 항목을 한 번에 보여 줄 최대 개수

// 기본 묶음: 고르면 아직 없는 줄만 맨 끝에 붙임
const PRESETS: [string, string[]][] = [
  ['Node', ['node_modules/', 'dist/', '.env', '.env.local', '.env.*.local', 'npm-debug.log*', 'yarn-error.log*']],
  ['Rust', ['/target/', '**/*.rs.bk']],
  ['Python', ['__pycache__/', '*.py[cod]', '.venv/', 'venv/', '.pytest_cache/', '*.egg-info/']],
  ['Visual Studio', ['.vs/', '[Bb]in/', '[Oo]bj/', '[Dd]ebug/', '[Rr]elease/', 'x64/', 'ipch/', '*.user', '*.suo', '*.pdb', '*.obj', '*.ilk', '*.tlog']],
  ['VS Code, JetBrains', ['.vscode/', '.idea/', '*.iml']],
  ['Windows, macOS', ['Thumbs.db', 'Desktop.ini', '$RECYCLE.BIN/', '.DS_Store']],
];

const errText = (e: unknown) => tx(String(e).trim());
const rowCls = 'flex items-center gap-1.5 rounded-chip px-1.5 py-1 hover:bg-fill';
const nameCls = 'min-w-0 flex-1 truncate font-mono text-small text-ink';
const miniCls = 'flex size-5 flex-none items-center justify-center rounded-chip text-silver transition-colors hover:bg-fill';

// 줄 모양에 맞는 표시: 글롭(* ? [) 은 별표, / 로 끝나면 폴더, 나머지는 파일
function Kind({ p }: { p: string }) {
  if (/[*?[]/.test(p)) return <span aria-hidden className="w-3 flex-none text-center text-small text-silver">✱</span>;
  return p.endsWith('/') ? <FolderIcon className="text-silver" /> : <FileIcon className="text-silver" />;
}

export default function IgnoreDialog({ repo, exec, done, onClose }: { repo: string; exec: Exec; done: Done; onClose: () => void }) {
  const [files, setFiles] = useState<string[]>([ROOT]); // 저장소 안의 .gitignore 들 (맨 위 것이 먼저)
  const [rel, setRel] = useState(ROOT); // 지금 고치는 무시 파일
  const [base, setBase] = useState<string | null>(null); // 불러온 내용 (null = 못 읽음)
  const [text, setText] = useState('');
  const [view, setView] = useState<'list' | 'text'>('list');
  const [add, setAdd] = useState('');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [saveErr, setSaveErr] = useState(''); // 저장 실패 (바깥에서 바뀜 등): 다시 불러오기를 함께 보여 줌
  const [hits, setHits] = useState<[string, number, string][]>([]); // [패턴이 적힌 파일, 줄 번호, 걸린 경로]
  const [tracked, setTracked] = useState<Set<string>>(() => new Set()); // 추적 중인데 패턴에 걸리는 파일
  const [cands, setCands] = useState<string[]>([]); // 추적 안 된 항목 (폴더째면 'dir/')
  const [probe, setProbe] = useState('');
  const [probeOut, setProbeOut] = useState<{ text: string; hit: boolean } | null>(null);
  const [openMenu, menu] = useMenu();

  // 저장된 내용 기준의 계산 (걸리는 항목, 추적 안 된 항목, 무시 파일 목록). 고치던 글은 건드리지 않음
  const loadReport = async (r = rel) => {
    const [h, tr, un, fl] = await Promise.all([
      invoke<[string, number, string][]>('ignore_hits', { repo }).catch(() => []),
      tryGit(repo, ['ls-files', '-ci', '--exclude-standard']),
      tryGit(repo, ['ls-files', '-o', '--exclude-standard', '--directory', '--no-empty-directory']),
      tryGit(repo, ['ls-files', '-co', '--exclude-standard', '--', ':(glob)**/.gitignore']),
    ]);
    setHits(h);
    setTracked(new Set(tr.ok ? lines(tr.out) : []));
    // 폴더째 추적 안 된 곳은 '이름/' 하나로 나옴: 그 안의 .gitignore 를 고칠 때는 안의 것을 따로 읽음 (첫 폴더까지만)
    const news = un.ok ? lines(un.out) : [], at = r === MINE ? '' : r.slice(0, -ROOT.length);
    const deep = at && news.some((p) => at.startsWith(p)) ? await tryGit(repo, ['ls-files', '-o', '--exclude-standard', '--', at]) : null;
    setCands(deep?.ok ? [...new Set(lines(deep.out).map((p) => at + p.slice(at.length).replace(/\/.*/, '/')))] : news);
    if (fl.ok) setFiles([ROOT, ...lines(fl.out).filter((f) => f !== ROOT).sort()]);
  };
  const load = async (r: string) => {
    setRel(r);
    setSaveErr('');
    try {
      const s = await invoke<string>('read_gitignore', { repo, rel: r });
      setBase(s); setText(s); setErr('');
    } catch (e) { setBase(null); setText(''); setErr(errText(e)); }
    await loadReport(r);
  };
  useEffect(() => { load(ROOT); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번

  const dirty = base !== null && text !== base;
  const keep = async () => !dirty || await askOk(t('저장하지 않은 변경을 버릴까요?'));
  const close = async () => { if (await keep()) onClose(); };
  const save = async () => {
    if (!dirty) return setSaved(true); // 고친 것이 없으면 쓰지 않음: 없던 .gitignore 가 빈 파일로 생기거나 줄 끝이 바뀌지 않게
    try {
      await invoke('write_gitignore', { repo, rel, base, text });
      await load(rel); // 저장하며 붙은 끝 줄바꿈과 새 계산까지 다시 읽음
      setSaved(true);
      await done('');
    } catch (e) { setSaveErr(errText(e)); }
  };

  const ls = text.split('\n');
  const have = new Set(ls.map((l) => l.trim()));
  const baseLines = useMemo(() => (base ?? '').split('\n').map((l) => l.trim()), [base]);
  const baseHave = useMemo(() => new Set(baseLines), [baseLines]);
  // 저장된 줄의 글 → 지금 그 줄에 걸리는 경로들 (줄 번호가 아니라 글로 찾으므로 줄을 빼거나 옮겨도 맞음)
  const byLine = useMemo(() => {
    const m = new Map<string, string[]>();
    // worktree 에서는 나만 무시 파일이 본 저장소의 .git 안에 있어 git 이 절대 경로로 알려 줌
    const mine = (src: string) => rel === MINE && src.split(String.fromCharCode(92)).join('/').endsWith('/info/exclude');
    for (const [src, n, p] of hits) if (src === rel || mine(src)) { const k = baseLines[n - 1] ?? '', at = m.get(k); if (at) at.push(p); else m.set(k, [p]); }
    return m;
  }, [hits, rel, baseLines]);

  const edited = () => { setErr(''); setSaved(false); };
  const append = (rows: string[]) => { setText((s) => s + (s && !s.endsWith('\n') ? '\n' : '') + rows.join('\n') + '\n'); edited(); };
  // 아직 없는 줄만 넣음. head 는 묶음 제목 주석
  const addMany = (ps: string[], head?: string) => {
    const fresh = [...new Set(ps)].filter((p) => !have.has(p));
    if (!fresh.length) return setErr(head ? t('{name} 묶음은 이미 모두 들어 있습니다', { name: head }) : t('이미 들어 있습니다: {pattern}', { pattern: ps[0] }));
    append(head ? [`# ${head}`, ...fresh] : fresh);
  };
  const addTyped = () => {
    if (off) return;
    const p = add.trim();
    if (!p) return setErr(t('추가할 경로나 패턴을 입력하세요'));
    addMany([p]);
    setAdd('');
  };
  const once = (e: MouseEvent) => { if (e.detail === 2) e.stopPropagation(); }; // 누르면 다음 줄이 그 자리로 올라옴: 더블클릭의 둘째 클릭은 치지 않음
  const removeLine = (i: number) => { setText(ls.filter((_, j) => j !== i).join('\n')); edited(); };

  // 패턴은 무시 파일이 있는 폴더 기준: 하위 폴더의 .gitignore 를 고칠 때는 그 폴더 안 항목만, 그 폴더 기준 경로로
  const dir = rel.endsWith('/' + ROOT) ? rel.slice(0, -ROOT.length) : '';
  // 넣었지만 아직 저장 전인 줄에 걸릴 항목은 아래 목록에서 바로 숨김 (이 파일, 같은 확장자, 윗 폴더)
  const covered = (p: string) => {
    if (have.has('/' + ignoreEsc(p))) return true;
    const ext = p.endsWith('/') ? '' : extName(p);
    if (ext && have.has('*.' + ignoreEsc(ext))) return true;
    for (let i = p.indexOf('/'); i >= 0 && i < p.length - 1; i = p.indexOf('/', i + 1)) if (have.has('/' + ignoreEsc(p.slice(0, i + 1)))) return true;
    return false;
  };
  // .gitignore 자체는 후보가 아님 (무시 파일을 무시할 일은 없음)
  const local = cands.filter((p) => p.startsWith(dir) && p !== ROOT && !p.endsWith('/' + ROOT)).map((p) => p.slice(dir.length)).filter((p) => p && !covered(p));

  // Windows 선택 창에서 고른 절대 경로 → 무시 파일 기준 경로
  const pick = async (directory: boolean) => {
    try {
      const got = await open({ directory, multiple: true, defaultPath: repo, title: directory ? t('무시할 폴더 선택') : t('무시할 파일 선택') });
      const picked = got ? [got].flat() : [];
      const root = `${repo}/${dir}`.replace(/\\/g, '/').replace(/\/+$/, '') + '/';
      const inside = picked.map((a) => a.replace(/\\/g, '/')).filter((a) => a.toLowerCase().startsWith(root.toLowerCase()));
      if (inside.length) addMany(inside.map((a) => '/' + ignoreEsc(a.slice(root.length)) + (directory ? '/' : '')));
      if (inside.length < picked.length) setErr(t('이 무시 파일이 있는 폴더 밖의 경로는 넣을 수 없습니다'));
    } catch (e) { setErr(errText(e)); }
  };

  const [slow, watch] = useSlow();
  const untrack = async (fs: string[]) => {
    if (!(await askOk(t('파일 {n}개의 추적을 중지할까요?\n파일은 그대로 남고 저장소에서만 빠집니다. commit하면 다른 사람에게는 삭제로 보입니다.\n\n{list}', { n: fs.length, list: list(fs) })))) return;
    // 경로가 많으면 Rust 가 표준 입력으로 한 번에 넘김. 그래도 수만 개면 10초쯤 걸려 단추에 실행 중이라고 보임
    await watch((async () => { await exec(['rm', '--cached', '--', ...fs], t('{n}개 추적 중지', { n: fs.length })); await loadReport(); })());
  };

  // 경로 시험: 저장된 내용 기준으로 git 에게 물음 (입력이 멈춘 뒤 0.3초)
  useEffect(() => {
    // 앞의 / 는 저장소 맨 위라는 뜻 (앱이 적는 `/경로` 규칙 모양). : 로 시작하면 git 이 pathspec 문법으로 읽으므로 ./ 를 붙여 글자 그대로
    const p = probe.trim().replace(/^[\\/]+/, '').replace(/^:/, './:');
    setProbeOut(null);
    if (!p) return;
    let live = true;
    const id = window.setTimeout(async () => {
      const r = await tryGit(repo, ['check-ignore', '-v', '--no-index', '--', p]);
      if (!live) return;
      const m = r.ok ? /^(.*?):(\d+):(.*)\t/.exec(r.out) : null; // <패턴 파일>:<줄>:<패턴> 탭 <경로>
      if (!m) return setProbeOut({ text: r.ok || !r.err ? t('무시되지 않음') : /is outside repository/.test(r.err) ? t('저장소 밖의 경로는 시험할 수 없습니다') : r.err, hit: false });
      const v = { file: m[1], line: m[2], pattern: m[3] };
      setProbeOut(m[3].startsWith('!') ? { text: t('무시되지 않음 (예외 줄: {file} {line}번째 줄 {pattern})', v), hit: false } : tracked.has(p.replace(/\\/g, '/')) ? { text: t('추적 중이라 무시되지 않음 ({file} {line}번째 줄 {pattern})', v), hit: false } : { text: t('무시됨: {file} {line}번째 줄 {pattern}', v), hit: true });
    }, 300);
    return () => { live = false; window.clearTimeout(id); };
  }, [probe, base, repo, tracked]);

  const off = base === null;
  const patternN = ls.filter((l) => l.trim() && !l.trim().startsWith('#')).length;
  const colHead = 'flex justify-between border-b border-line px-2.5 py-1.5 text-small text-gray';
  return (
    <Dialog title={t('무시 목록')} width={680} onClose={close} onSubmit={off ? undefined : save} submitLabel={t('저장')} cancelLabel={saved && !dirty ? t('닫기') : undefined}
      extra={<span className={`text-small ${dirty ? 'text-warn' : 'text-gray'}`}>{dirty ? t('저장 안 한 변경 있음') : saved ? t('저장됨') : ''}</span>}>
      <div className="flex items-center gap-2">
        <select aria-label={t('무시 파일')} value={rel} onChange={async (e) => { const v = e.target.value; if (await keep()) { setSaved(false); load(v); } }} className={`${fieldCls} min-w-0 flex-1 font-mono`}>
          {files.map((f) => <option key={f} value={f}>{f === ROOT ? t('.gitignore (저장소 맨 위)') : f}</option>)}
          <option value={MINE}>{t('나만 무시 (.git/info/exclude)')}</option>
        </select>
        <Segmented<'list' | 'text'> small label={t('보기 방식')} value={view} onChange={setView} items={[{ key: 'list', label: t('목록') }, { key: 'text', label: t('글로 편집') }]} />
      </div>
      {rel === MINE && <div className="text-small text-gray">{t('이 파일은 commit되지 않아 내 PC 에만 적용됩니다.')}</div>}
      <div className="flex flex-wrap gap-2">
        <input autoFocus value={add} readOnly={off} spellCheck={false} placeholder={t('경로나 패턴 (예: build/, *.log)')} onChange={(e) => { setAdd(e.target.value); setErr(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } }} className={`${fieldCls} min-w-64 flex-1 font-mono`} />
        <Button disabled={off} onClick={addTyped}>{t('추가')}</Button>
        <Button disabled={off} onClick={() => pick(false)}><FileIcon />{t('파일 고르기')}</Button>
        <Button disabled={off} onClick={() => pick(true)}><FolderIcon />{t('폴더 고르기')}</Button>
        <select aria-label={t('기본 묶음…')} value="" disabled={off} onChange={(e) => { const p = PRESETS.find(([n]) => n === e.target.value); if (p) addMany(p[1], p[0]); }} className={`${fieldCls} !w-36`}>
          <option value="">{t('기본 묶음…')}</option>
          {PRESETS.map(([n]) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>
      {view === 'list' ? (
        <div className="flex h-96 min-h-44 flex-col gap-2">
          <div className="flex min-h-0 flex-[3] flex-col overflow-hidden rounded-btn border border-line">
            <div className={colHead}><span>{t('무시 규칙 {n}줄', { n: patternN })}</span><span>{t('걸리는 항목')}</span></div>
            <div data-ignore-rows onClickCapture={once} className="min-h-0 flex-1 overflow-y-auto p-1">
              {!patternN && <div className="px-1.5 py-6 text-center text-small text-gray">{t('무시 규칙이 없습니다')}</div>}
              {ls.map((raw, i) => {
                const l = raw.trim();
                if (!l) return null;
                const out = t('{pattern} 빼기', { pattern: l });
                const del = <button type="button" aria-label={out} title={out} onClick={() => removeLine(i)} className={`${miniCls} hover:text-danger`}>×</button>;
                const outItem = { label: t('목록에서 제거'), danger: true, onClick: () => removeLine(i) };
                if (l.startsWith('#')) return <div key={i} onContextMenu={(ev) => openMenu(ev, [outItem])} className="flex items-center gap-1.5 px-1.5 pt-1.5 pb-0.5 text-small text-silver"><span className="min-w-0 flex-1 truncate" title={l}>{l}</span>{del}</div>;
                const fresh = !baseHave.has(l); // 아직 저장 안 한 줄
                const paths = byLine.get(l) ?? [];
                const tr = paths.filter((p) => tracked.has(p));
                return (
                  <div key={i} onContextMenu={(ev) => openMenu(ev, [...(tr.length ? [{ label: t('추적 중지'), onClick: () => untrack(tr) }, { sep: true as const }] : []), outItem])} className={`${rowCls} ${fresh ? 'shadow-[inset_2px_0_0_var(--color-brand)]' : ''}`}>
                    <Kind p={l} />
                    <span title={l} className={nameCls}>{l}</span>
                    {tr.length > 0 && (
                      <>
                        <span title={tr.slice(0, 15).join('\n')} className="flex-none rounded-chip bg-warn-subtle px-1.5 text-small text-warn">{t('추적 중 {n}개', { n: tr.length })}</span>
                        <Button size="xs" disabled={slow} onClick={() => untrack(tr)}>{slow ? t('실행 중…') : t('추적 중지')}</Button>
                      </>
                    )}
                    {!l.startsWith('!') && <span title={paths.slice(0, 15).join('\n')} className={`flex-none text-small ${paths.length ? 'text-gray' : 'text-silver'}`}>{fresh ? t('저장 뒤 계산') : t('{n}개', { n: paths.length })}</span>}
                    {del}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex min-h-0 flex-[2] flex-col overflow-hidden rounded-btn border border-dashed border-line bg-canvas">
            <div className={colHead}><span>{t('아직 무시하지 않은 새 파일과 폴더 {n}개', { n: local.length })}</span><span>{t('+ 를 눌러 무시 규칙에 넣기')}</span></div>
            <div data-ignore-cands onClickCapture={once} className="min-h-0 flex-1 overflow-y-auto p-1">
              {!local.length && <div className="px-1.5 py-6 text-center text-small text-gray">{t('무시하지 않은 새 파일이 없습니다')}</div>}
              {local.slice(0, SHOW_MAX).map((p) => {
                const isDir = p.endsWith('/');
                const slash = p.lastIndexOf('/', p.length - 2);
                const parent = !isDir && slash > 0 ? p.slice(0, slash + 1) : ''; // 파일이 든 폴더 ('a/b/')
                const ext = isDir ? '' : extName(p);
                const into = t('{path} 넣기', { path: p });
                return (
                  <div key={p} onContextMenu={(ev) => openMenu(ev, [
                    { label: into, onClick: () => addMany(['/' + ignoreEsc(p)]) },
                    ...(parent ? [{ label: `${t('폴더 전체')}: /${parent}`, onClick: () => addMany(['/' + ignoreEsc(parent)]) }] : []),
                    ...(ext ? [{ label: `${t('같은 확장자 전체')}: *.${ext}`, onClick: () => addMany(['*.' + ignoreEsc(ext)]) }] : []),
                  ])} className={rowCls}>
                    <Kind p={isDir ? '/' : ''} />
                    <span title={p} className={nameCls}>{p}</span>
                    {parent && <Button size="xs" className="max-w-24 font-mono" title={`${t('폴더 전체')}: /${parent}`} onClick={() => addMany(['/' + ignoreEsc(parent)])}><span className="truncate">{parent.slice(parent.lastIndexOf('/', parent.length - 2) + 1)}</span></Button>}
                    {ext && <Button size="xs" className="font-mono" title={t('같은 확장자 전체')} onClick={() => addMany(['*.' + ignoreEsc(ext)])}>{`*.${ext}`}</Button>}
                    <button type="button" aria-label={into} title={into} onClick={() => addMany(['/' + ignoreEsc(p)])} className={`${miniCls} hover:text-brand`}>+</button>
                  </div>
                );
              })}
              {local.length > SHOW_MAX && <div className="px-1.5 py-1 text-small text-gray">{t('… 외 {n}개', { n: local.length - SHOW_MAX })}</div>}
            </div>
          </div>
        </div>
      ) : (
        <textarea value={text} disabled={off} spellCheck={false} aria-label={rel} onChange={(e) => { setText(e.target.value); edited(); }}
          className={`${fieldCls} h-96 min-h-44 resize-none font-mono leading-relaxed whitespace-pre`} />
      )}
      <div className="flex items-center gap-2">
        <input value={probe} spellCheck={false} placeholder={t('경로 시험 (예: build/app.log)')} onChange={(e) => setProbe(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} className={`${fieldCls} !w-80 flex-none font-mono`} />
        {probeOut && <span data-probe className={`min-w-0 flex-1 truncate text-small ${probeOut.hit ? 'text-success' : 'text-gray'}`} title={probeOut.text}>{probeOut.text}</span>}
      </div>
      {dirty && <div className="text-small text-gray">{t('개수와 경로 시험은 저장한 내용 기준입니다.')}</div>}
      {(err || saveErr) && (
        <div className="flex items-start gap-2 text-small whitespace-pre-wrap text-danger">
          <span className="min-w-0 flex-1">{err || saveErr}</span>
          {off
            ? <Button size="xs" onClick={() => invoke('open_path', { repo, rel }).catch((e) => setErr(errText(e)))}>{t('편집기로 열기')}</Button>
            : !err && <Button size="xs" onClick={() => load(rel)}>{t('다시 불러오기')}</Button>}
        </div>
      )}
      {menu}
    </Dialog>
  );
}
