import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { app as conf } from '../src-tauri/tauri.conf.json';
import { LOG_ARGS, parseLog, layout, reachable, descendants, type Commit } from './graph';
import { hookSaid } from './lib/gitHint';
import { cancelNet, ALL_REFS, runGit, tryGit, rewrote, failText, lines, laneVar, lsGet, lsSet, askOk, asking, lostBy, lostText, list, type Git, type Report } from './lib/git';
import { makeTurns } from './lib/turns';
import { loadTabs, saveTabs, loadActive, saveActive, loadRecent, saveRecent, pushRecent, repoName, rootOrInit, samePath, noFolder, unplugged, type RepoTab } from './lib/repos';
import { headPath, parseStatus, parseNumstat, parseWorktrees, treeName, ignoreEsc, extName, goneOnDiscard, parseSubs, unstageArgs, withFrom, caseTwins, inWay, nested, type Changes, type Entry, type DRow } from './lib/changes';
import { parseStashList, type Stash } from './lib/stash';
import { useCommitSearch } from './lib/useCommitSearch';
import TitleBar from './components/TitleBar';
import appIcon from '../src-tauri/icons/source/headland-small.png';
import Pic, { type PicName } from './ui/Pic';
import { centerView, subscribeUi, type DockSide } from './lib/uiMode';
import AuthorMenu from './components/AuthorMenu';
import { authorOf, inView, loadView, sameAuthor, saveView, useRepoAuthors, type Author } from './lib/authors';
import TopBar, { type CurBranch, type TopAction } from './components/TopBar';
import BranchRail, { type Rail } from './components/BranchRail';
import GraphView, { type FocusInfo, type Mark, type ScrollReq } from './components/GraphView';
import { SimpleTop, SimpleBottom } from './components/SimpleFrame';
import { useDragWidth } from './ui/useDragWidth';
import { useMedia } from './ui/useMedia';
import DetailPanel from './components/DetailPanel';
import OpBanner, { type Op, type OpHow } from './components/OpBanner';
import { useBubble } from './lib/useBubble';
import IslandMap, { colorOf as isleColor, type BranchDrop, type MapCtl, type MapRef } from './components/IslandMap';
import ChangesSheet from './components/ChangesSheet';
import SimpleChanges from './components/SimpleChanges';
import BranchDialog from './components/BranchDialog';
import TreeMap from './components/TreeMap';
import TreeSheet from './components/TreeSheet';
import { useOtherTrees, treeState, uniqueFiles, type Tree } from './lib/trees';
import { mergeNote, MergeDialog, TagDialog, DiscardDialog, PullDialog, WorktreeDialog } from './components/OpsDialogs';
import IgnoreDialog from './components/IgnoreDialog';
import { RepoSettingsDialog } from './components/RepoSettings';
import ContextMenu, { type MenuItem } from './ui/ContextMenu';
import Dialog, { PromptDialog, ErrorDialog } from './ui/Dialog';
import StashSheet from './components/StashSheet';
import StartScreen from './components/StartScreen';
import BlameModal from './components/BlameModal';
import CompareModal from './components/CompareModal';
import ConflictModal from './components/ConflictModal';
import { mineLast, sideNames, type Sides } from './components/DiffPanel';
import PushDialog from './components/PushDialog';
import ReflogDialog from './components/ReflogDialog';
import AskpassDialog from './components/AskpassDialog';
import SshKeyDialog from './components/SshKeyDialog';
import { neverPushed, parseTrack } from './track';
import { byName } from './sort';
import { branchNameError, fitCase, knowRemotes, pushArgs, splitRemote } from './push';
import { t, tx } from './i18n';

type Pt = { clientX: number; clientY: number }; // 우클릭 메뉴를 띄울 자리
const PAGE = 400;
const FAR = 50000; // 한 번에 이보다 많이 불러와야 하면 먼저 물음
// 브라우저 옵션: 메인 창과 다르면 WebView2 가 창을 만들지 못함 (Tauri 의 타입에는 없지만 창 설정으로 읽음). GPU 래스터를 끔: 섬 지도를 확대할 때 GPU 메모리가 300MB 쯤 덜 듦
const BROWSER_ARGS = { additionalBrowserArgs: conf.windows[0].additionalBrowserArgs };
const WORK = 'WORK'; // '커밋 안 한 변경' 줄의 가짜 해시. 다른 worktree 의 줄은 'WORK:<폴더>'
const isWork = (hash: string) => hash === WORK || hash.startsWith(WORK + ':');

// 저장소 경로 → 쓰다 만 commit 메시지 (앱을 끄면 사라짐). App 밖에 둠: 언어를 바꾸면 App 을 새로 만듦 (main.tsx 의 key)
const drafts = new Map<string, string>();

// 모듈 수준에 둠: App 안의 closure 는 App 범위를 붙들어, stageOk 같은 다른 useCallback 과 번갈아 바뀌면 옛 렌더의 commit 목록이 쌓임
const colorBy = (center: string, isle: Map<string, string>, remotes: Set<string>, refColor: Map<string, string>) =>
  (n: string) => (center === 'island' ? isle.get(n) ?? isleColor({ name: n, local: !remotes.has(n) }) : refColor.get(n) ?? 'var(--color-silver)');

// simple: 설정 메뉴에서 고른 심플 화면(히스토리가 가운데, 조작은 위아래 테두리). 상태와 git 흐름은 노멀 화면과 같고 배치만 다름
// dock: 탐색기 창에 붙어 있는 쪽. 좌우면 심플 화면 그대로 좁은 세로 패널, 위아래면 가로 띠(bar: 제목 줄과 위아래 조작 줄을 한 줄로 합침)
export default function App({ simple = false, dock = '' }: { simple?: boolean; dock?: DockSide }) {
  const bar = dock === 'top' || dock === 'bottom';
  const [repo, setRepo] = useState(''); // '' = 시작 화면
  const [tabs, setTabsState] = useState<RepoTab[]>(loadTabs);
  const [recent, setRecentState] = useState<string[]>(loadRecent);
  const [headName, setBranch] = useState(''); // HEAD 에 적힌 이름. 화면은 아래의 branch 를 씀
  // 브랜치 전환 연출: tick = 알약 애니메이션, settle = 데이터 갱신 완료 후 그래프/사이드바 연출, from = 이전 이름
  const [bfx, setBfx] = useState({ tick: 0, settle: 0, from: '' });
  const [commitFx, setCommitFx] = useState(0); // commit 직후 그래프의 새 HEAD 행 강조
  const prevBranch = useRef({ repo: '', name: '' });
  const [squash, setSquash] = useState(false); // merge --squash 를 한 뒤 아직 commit 하지 않음 (.git/SQUASH_MSG 가 있음)
  const squashSeen = useRef({ repo: '', text: '' }); // 이미 메시지 칸에 채워 본 SQUASH_MSG (지운 뒤 다시 채우지 않게)
  const [tags, setTags] = useState<string[]>([]);
  const [oddTags, setOddTags] = useState<string[]>([]); // commit 이 아니라 파일이나 폴더를 가리키는 tag (서명 키를 tag 로 둔 저장소 등): 옮겨 가거나 비교할 commit 이 없음
  const [loaded, setLoaded] = useState(false);
  const [rail, setRail] = useState<Rail>({ local: [], remote: [], worktrees: [], names: [] });
  const [refStamp, setRefStamp] = useState(''); // 모든 branch 끝 commit. 섬 지도를 다시 읽을 때 (불러온 히스토리 밖 branch 가 움직여도)
  const [remotes, setRemotes] = useState<Set<string>>(() => new Set());
  const [commits, setCommits] = useState<Commit[]>([]);
  const [logBad, setLogBad] = useState(false); // git log 가 실패함 (깨진 저장소 등): 보일 commit 이 없어도 'commit이 없다'고 하지 않음
  const [changes, setChanges] = useState<Changes | null>(null);
  const [stashes, setStashes] = useState<Stash[]>([]);
  const [op, setOp] = useState<Op>(''); // 충돌 등으로 멈춰 있는 작업 (히스토리 위 띠)
  const [selectedHash, setSelectedHash] = useState<string | null>(null);
  // 상세 패널 너비: 화면마다 따로 기억 (심플은 히스토리를 덮으므로 기본이 절반)
  const sideS = useDragWidth('ga.side.simple.width', 200, 160, () => window.innerWidth - 240);
  const sideN = useDragWidth('ga.side.width', 400, 280, () => window.innerWidth - 480);
  const side = simple ? sideS : sideN;
  // 상세 패널을 옆에 둘 자리가 없는 창(심플 520px, 노멀 900px 아래)에서는 히스토리 아래쪽에 깖. 가로 띠는 빼고 (styles.css 의 slim, mid 와 같은 숫자)
  const slim = useMedia('(max-width: 520px)');
  const mid = useMedia('(max-width: 900px)');
  const under = !bar && (simple ? slim : mid);
  // 가로 띠: 좁은 탐색기 창에서는 조작 버튼이 한 줄에 다 안 들어가 두 줄로 나눔 (윗줄 48px, 아랫줄 56px)
  // ponytail: 400px 아래로는 윗줄 버튼이 다시 겹침. 그만큼 좁은 탐색기 창에 붙여 쓰게 되면 범위 버튼을 더 보기 메뉴로 옮길 것
  const tight = useMedia('(max-width: 780px)');
  const barTwo = bar && tight;
  const barH = barTwo ? '104px' : '56px';
  const UNDER_H = 'calc(45vh - 40px)';
  // 심플 화면: 너비를 끌어 정한 적이 없으면 창 너비를 따라감 (넓은 창에서 200px 에 갇히지 않게)
  const sideW = simple && side.auto ? 'clamp(200px, 26vw, 420px)' : `${side.width}px`;
  const [hoverHash, setHoverHash] = useState<string | null>(null);
  const [allBranches, setAllBranches] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const [scrollReq, setScrollReq] = useState<ScrollReq | null>(null);
  const [head, setHead] = useState<string | null>(null); // HEAD 의 commit (없으면 null: 갓 만든 저장소)
  // 다른 프로그램이 feature/ 옆에 Feature/x 를 만들어 HEAD 와 목록의 대소문자가 어긋나 있으면 목록의 이름으로 (push.ts fitCase 의 설명). commit 이 없는 HEAD 는 그대로 둠: 목록의 그 branch 로 전환해 돌아올 수 있게
  const branch = useMemo(() => {
    if (!head || !headName || rail.local.some((l) => l.name === headName)) return headName;
    const low = headName.toLowerCase();
    return rail.local.find((l) => l.name.toLowerCase() === low)?.name ?? headName;
  }, [head, headName, rail.local]);
  const [sheet, setSheet] = useState<'changes' | 'stash' | null>(null);
  const centerSet = useSyncExternalStore(subscribeUi, centerView); // 설정 "섬 지도": 히스토리 대신 섬 지도
  const [fileLog, setFileLog] = useState(false); // 섬 지도를 보던 중에 연 파일 기록: 검색어를 지울 때까지 히스토리를 보임 (지도에는 검색이 없음)
  const center = fileLog ? 'history' : centerSet;
  const [msg, setMsg] = useState('');
  const [status, setStatusText] = useState('');

  // 비동기 흐름에서 방금 바꾼 값을 바로 읽기 위한 최신 값
  const live = useRef({ repo: '', tabs: tabs, recent: recent, allBranches: true, limit: PAGE });

  // ---------- 상태줄 / git ----------
  const statusTimer = useRef(0);
  // 오류는 상태줄 대신 모달로 (확인으로 닫음). '<제목>: <내용>' 형식이면 첫 콜론 앞이 제목 (언어와 무관)
  // 내용은 tx(): Rust 쪽 한국어 오류 문장을 현재 언어로 (git 자체 출력은 그대로)
  const [errDlg, setErrDlg] = useState<{ title: string; body: string; hint?: string; note?: boolean } | null>(null);
  const setStatus = useCallback((text: string, err = false) => {
    clearTimeout(statusTimer.current);
    // 취소한 네트워크 명령(Rust 의 CANCELED): 오류가 아니므로 창을 띄우지 않고 상태줄에 알림
    if (err && /(^|[:：]\s*)취소했습니다$/.test(text.trim())) { err = false; text = tx('취소했습니다'); } // i18n-ok: Rust 문장과 견줌
    if (err) {
      text = tx(text); // Rust 쪽 '<제목>: <내용>' 문장은 통째로 옮겨야 제목도 현재 언어가 됨
      const m = /^([^\n:：]{1,60})[:：]\s*([\s\S]*)$/.exec(text);
      const raw = !m || /^(fatal|error)$/i.test(m[1]); // git 의 말로 시작하는 오류: 'fatal' 은 제목이 되지 못함
      setErrDlg({ title: raw ? t('작업 실패') : m[1], body: tx((raw ? text : m[2]).trim()) });
      text = '';
    }
    setStatusText(text);
    if (text) statusTimer.current = window.setTimeout(() => setStatusText(''), 6000);
  }, []);
  // 도는 동안 다른 저장소로 옮겼을 수 있는 작업의 알림: 시작한 저장소(from)가 지금 화면이 아니면 이름을 붙임
  const away = useCallback((from: string, text: string) => (samePath(from, live.current.repo) ? text : `${repoName(from)}: ${text}`), []);
  const tell = useCallback((from: string): Report => (text, err) => setStatus(away(from, text), err), [away, setStatus]);
  const closeErr = useCallback(() => setErrDlg(null), []);
  const [sshDlg, setSshDlg] = useState<string | null>(null); // SSH 키 등록 창: 등록할 서버 이름 ('' = 저장소의 원격에서 찾음, null = 닫힘)
  const git = useCallback<Git>((args, quiet = false) => runGit(live.current.repo, args, setStatus, quiet), [setStatus]);

  // ---------- 불러오기 ----------
  const [turn] = useState(makeTurns); // 겹친 조회 가운데 먼저 시작한 쪽의 결과가 새 결과를 덮지 않게 함
  // 저장소 감시(아래 pump)의 상태. pending: 실행 중에 들어온 요청 하나로 합침 (git 이 worktree 를 대체), worktree 는 1초에 한 번.
  // calm: 연달아 읽어도 달라진 것(seen)이 없으면 2초, 4초에 한 번 (빌드가 무시된 폴더에 파일을 계속 쓰는 동안 git 을 쉬지 않고 실행하지 않게)
  const watch = useRef({ running: false, pending: null as 'git' | 'worktree' | null, last: 0, timer: 0, calm: 0, seen: '' });
  // 불러오는 동안 다른 저장소로 넘어갔으면(탭 전환) 늦게 도착한 결과를 버림: 안 그러면 새 저장소 화면에 이전 저장소의 파일, branch 가 덮어씌워짐
  // auto: 파일 감시에 의한 것. 실패하면 오류 창 대신 폴더가 없어졌는지 봄 (setLost)
  // --find-renames, -M: 이름 바꾼 파일을 찾지 않게 한 PC(status.renames, diff.renames)에서도 목록과 줄 수가 commit 상세와 같은 한 줄로
  const loadChangesN = useCallback(async (auto = false) => {
    const r = live.current.repo;
    const newest = turn('changes');
    const [raw, numU, numS] = await Promise.all([
      git(['status', '--porcelain=v1', '-z', '-uall', '--find-renames'], auto),
      git(['diff', '-M', '--numstat', '-z'], true),
      git(['diff', '--cached', '-M', '--numstat', '-z'], true),
    ]);
    if (raw === null && auto) setLost(r);
    if (raw === null || live.current.repo !== r) return 0;
    watch.current.seen = [raw, numU, numS].join('\0');
    const { staged, unstaged, conflicts } = parseStatus(raw);
    const fresh = unstaged.filter((e) => e.untracked && !nested(e)); // '이름/' 은 폴더라 셀 줄이 없음
    const statU = parseNumstat(numU), statS = parseNumstat(numS);
    // ponytail: 새 파일이 2000개를 넘으면 줄 수 계산을 건너뜀 (필요하면 상한을 올릴 것)
    if (fresh.length && fresh.length <= 2000) {
      try {
        const counts = await invoke<(number | null)[]>('line_counts', { repo: r, files: fresh.map((e) => e.file) });
        fresh.forEach((e, i) => statU.set(e.file, counts[i] == null ? 'bin' : { add: counts[i]!, del: 0 }));
      } catch { /* 줄 수 없이 표시 */ }
    }
    if (live.current.repo !== r) return 0;
    if (newest()) setChanges({ staged, unstaged, statS, statU, conflicts });
    return staged.length; // stage 된 파일 수
  }, [git]);
  const loadChanges = useCallback(async () => { await loadChangesN(); }, [loadChangesN]);

  const loadStashes = useCallback(async () => {
    const r = live.current.repo;
    const newest = turn('stash');
    const raw = await git(['stash', 'list', '--format=%gd%x1f%H%x1f%gs%x1f%at'], true);
    if (raw !== null && live.current.repo === r && newest()) setStashes(parseStashList(raw));
  }, [git]);
  const reloadWork = useCallback(async (auto = false) => { await Promise.all([loadChangesN(auto), loadStashes()]); }, [loadChangesN, loadStashes]);

  const loadRail = useCallback(async (auto = false) => { // auto: 실패해도 오류 창 없이
    // 이름은 refs/heads/ 뒤 그대로 (refname:short 는 같은 이름의 tag 가 있으면 heads/v1 로 바뀌어 branch --show-current 와 어긋남)
    // upstream 은 원격 branch 일 때만 (로컬 branch 를 추적하는 설정은 pull, push 대상이 아님)
    const here = live.current.repo;
    const newest = turn('rail');
    // 서로 기다리지 않게 한꺼번에 시작하고 아래에서 받음
    const asked = Promise.all([
      git(['for-each-ref', '--format=%(refname:lstrip=2)%09%(upstream)%09%(upstream:track,nobracket)%09%(worktreepath)%09%(objectname)', 'refs/heads'], auto),
      git(['for-each-ref', '--format=%(refname:lstrip=2)%09%(objectname)', 'refs/remotes'], auto),
      git(['remote'], true),
    ]);
    // worktree 목록. 실패(오래된 git 등)는 조용히 빈 목록
    const trees = async () => {
      const wt = await tryGit(here, ['worktree', 'list', '--porcelain']);
      const list = wt.ok ? parseWorktrees(wt.out) : [];
      // submodule 이나 --separate-git-dir 저장소는 본 worktree 자리에 작업 폴더가 아니라 git 폴더가 적힘: 작업 폴더로 바꾸고, 알 수 없으면 뺌
      const main = list[0];
      if (main?.main && !samePath(main.path, here)) {
        const win = (s: string) => s.trim().replace(/\//g, '\\');
        const top = await tryGit(main.path, ['rev-parse', '--show-toplevel']);
        if (top.ok) main.path = win(top.out);
        else if (/must be run in a work tree|cannot use bare repository/.test(top.err)) {
          const dir = await tryGit(here, ['rev-parse', '--absolute-git-dir']);
          if (dir.ok && samePath(win(dir.out), main.path)) main.path = here; else list.shift();
        }
      }
      // rebase 중이면 HEAD 가 분리돼 이름이 없음: rebase 하던 branch 로
      return Promise.all(list.map(async (w) => {
        const [rebase, held] = w.branch || w.prunable ? ['', ''] : await invoke<[string, string]>('rebase_head', { repo: w.path }).catch(() => ['', '']);
        return { ...w, branch: w.branch || rebase, held, cur: samePath(w.path, here) };
      }));
    };
    let worktrees = await trees();
    // 폴더를 옮긴 worktree 를 연 것: 목록에는 옛 자리가 없는 폴더로 남아 있음. 그대로 두면 기록 정리(prune)가 이 폴더의 stage 와 HEAD 까지 지움 (git 도 하루 지난 기록은 스스로 이렇게 고침)
    // 고칠 것이 아니면 바깥 저장소의 하위 폴더가 된 것: 저장소 안쪽의 worktree 가 제거되고 빈 폴더만 남았는지 봄
    if (worktrees.length && !worktrees.some((w) => w.cur && !w.prunable)) { if (await invoke<boolean>('repair_moved', { repo: here }).catch(() => false)) worktrees = await trees(); else setLost(here); }
    const [raw, rraw, rnames] = await asked;
    const remote = lines(rraw).map((l) => l.split('\t')[0]).filter((x) => !x.endsWith('/HEAD')).sort(byName);
    const local = lines(raw).map((l) => {
      const [name, up = '', track = '', worktree = ''] = l.split('\t');
      const said = up.startsWith('refs/remotes/') ? up.slice('refs/remotes/'.length) : '', upstream = neverPushed(said, parseTrack(track).gone, remote) ? '' : said;
      // rebase 나 bisect 중인 branch 는 HEAD 가 분리돼 git 이 worktree 를 알려 주지 않지만, 그동안은 checkout 중인 것처럼 거부함: 다른 worktree 의 것도 채움
      const wt = worktree.replace(/\//g, '\\') || (worktrees.find((w) => !w.cur && !w.prunable && (w.branch === name || w.held === name))?.path ?? '');
      return { name, upstream, near: up.startsWith('refs/heads/'), track: parseTrack(upstream ? track : ''), worktree: worktrees.some((w) => w.prunable && samePath(w.path, wt)) ? '' : wt }; // 폴더가 없어진 worktree 는 열 수 없음: 전환할 때 그 기록을 정리함 (doSwitch)
    }).sort((a, b) => byName(a.name, b.name));
    // git remote 는 이름순: 고르지 않았을 때 쓰는 원격이 origin 이 되게 맨 앞에 놓음
    const names = lines(rnames).sort((a, b) => Number(b === 'origin') - Number(a === 'origin'));
    if (live.current.repo !== here || !newest() || raw === null || rraw === null) return; // 읽지 못했으면 보던 목록 그대로
    knowRemotes(names);
    setRemotes(new Set(remote));
    setRefStamp(`${raw}\n${rraw}`);
    setRail({ local, remote, worktrees, names });
  }, [git]);

  // after: 이것이 끝난 뒤에 화면에 넣음 (읽기는 바로 시작)
  const shownCommits = useRef(0); shownCommits.current = commits.length; // 지금 화면의 commit 수 (저장소를 바꾸면 비움)
  const shownLog = useRef(''); // 화면의 commit 을 만든 git log 출력 (저장소를 바꾸면 비움)
  const loadLog = useCallback(async (after?: Promise<unknown>, auto = false) => {
    const { allBranches: all, limit: n } = live.current;
    const args = ['log', ...(all ? ALL_REFS : []), '--topo-order', '-n', String(n), ...LOG_ARGS, ...(all ? [] : ['HEAD'])];
    // 갓 만든 저장소(commit 이 아직 없음)는 git log 가 실패함: 오류 창 없이 빈 히스토리로 둠
    const from = live.current.repo;
    const newest = turn('log');
    let [r] = await Promise.all([tryGit(from, args), after]);
    const empty = /does not have any commits yet|bad default revision|unknown revision/;
    // 보던 commit 이 있는데 '없다'고 하면 잠깐의 실패일 수 있음: 한 번 더 읽고 비움 (갓 만든 저장소는 보던 것이 없어 늦어지지 않음)
    if (!r.ok && shownCommits.current && empty.test(r.err)) { await new Promise((done) => setTimeout(done, 200)); r = await tryGit(from, args); }
    if (live.current.repo !== from || !newest()) return;
    const bad = !r.ok && !empty.test(r.err);
    setLogBad(bad);
    if (!r.ok && bad) { if (!auto) setStatus(t('git {cmd} 실패', { cmd: 'log' }) + ': ' + r.err, true); return; }
    const out = r.ok ? r.out : '';
    if (out && out === shownLog.current) return; // 그대로면 두어 그래프 배치를 다시 셈하지 않게 (stage, fetch 뒤의 새로고침)
    shownLog.current = out;
    const cs = parseLog(out, t('(메시지 없음)'));
    setCommits(cs);
    setSelectedHash((h) => (h && !cs.some((c) => c.hash === h) ? null : h));
  }, [setStatus]);

  // auto: 파일 감시에 의한 자동 새로고침 (상태줄, 워크플로 입력은 건드리지 않음)
  const [held, setHeld] = useState(false); // 멈춘 작업이 끝나면 git 이 다시 꺼낼 변경(autostash)이 있음
  const [lost, setLost] = useState(''); // 자동 새로고침이 읽지 못한 저장소 (폴더가 없어졌는지는 openRepo 아래에서 확인)
  const refresh = useCallback(async (opts?: { auto?: boolean }) => {
    const { repo: r } = live.current;
    if (!r) return;
    const auto = opts?.auto === true;
    const newest = turn('refresh');
    if (!auto) setStatus('');
    // 자동 새로고침(파일 감시, 실패한 작업 뒤)은 조용히: 바깥에서 저장소를 지우고 다시 만드는 중처럼 잠깐 실패하는 때에 오류 창을 띄우지 않고, 다음 감시 이벤트에서 다시 함
    const br = await git(['branch', '--show-current'], auto);
    if (br === null && auto) return setLost(r);
    if (live.current.repo !== r) return;
    const b = (br ?? '').trim();
    // 브랜치 전환 감지: 같은 저장소에서 이전 비어있지 않은 이름과 달라졌을 때만 (첫 로드, 탭 전환 제외)
    const pb = prevBranch.current;
    const changed = pb.repo === r && !!pb.name && !!b && pb.name !== b;
    prevBranch.current = { repo: r, name: b || (pb.repo === r ? pb.name : '') };
    if (changed) setBfx((x) => ({ ...x, tick: x.tick + 1, from: pb.name }));
    setBranch(b);
    const opNow = invoke<Op>('repo_state', { repo: r }).catch((): Op => '');
    const tagsNow = git(['tag', '--sort=-v:refname', '--sort=-creatordate', '--format=%(refname:lstrip=2)%09%(objecttype)%(*objecttype)'], auto).then((v) => {
      if (live.current.repo !== r || !newest()) return;
      const all = lines(v).map((l) => l.split('\t'));
      setTags(all.map(([n]) => n)); setOddTags(all.filter(([, k]) => /blob|tree/.test(k)).map(([n]) => n));
    });
    const railNow = loadRail(auto); // remotes 집합이 그래프 알약보다 먼저 필요: 히스토리는 이것이 끝난 뒤에 넣음
    // 멈춘 작업의 띠는 충돌 목록을 읽은 뒤에: 먼저 띄우면 충돌이 남았는데도 잠깐 '남은 충돌이 없다'고 나옴
    const [nStaged, hd] = await Promise.all([loadChangesN(auto).then(async (n) => { const o = await opNow, kept = !!o && await invoke<boolean>('autostash_held', { repo: r }).catch(() => false); if (live.current.repo === r) { setOp(o); setHeld(kept); } return n; }), loadStashes().then(() => git(['rev-parse', '-q', '--verify', 'HEAD'], true)), loadLog(railNow, auto), railNow, tagsNow]);
    if (live.current.repo === r && newest()) setHead(hd?.trim() || null);
    // merge --squash 뒤: git 이 준비해 둔 메시지(가져온 commit 들의 목록)를 빈 commit 메시지 칸에 한 번만 채움.
    // stage 된 변경이 있을 때만: squash 를 폐기해도 git 은 .git/SQUASH_MSG 를 남겨 두므로, 그 뒤의 상관없는 commit 에 채워지지 않게
    if (live.current.repo !== r) return;
    invoke<string>('squash_msg', { repo: r }).then((m) => {
      if (live.current.repo !== r) return;
      setSquash(!!m);
      if (!nStaged) return;
      const seen = squashSeen.current;
      squashSeen.current = { repo: r, text: m };
      if (m && !(seen.repo === r && seen.text === m)) setMsg((cur) => (cur.trim() ? cur : m.trimEnd()));
    }, () => {});
    setLoaded(true);
    if (changed) setBfx((x) => ({ ...x, settle: x.settle + 1 })); // 그래프, 사이드바 데이터가 갱신된 뒤 스크롤/하이라이트
    watch.current.last = Date.now();
  }, [git, setStatus, loadRail, loadChangesN, loadStashes, loadLog]);

  // ---------- 저장소 감시 (바깥에서 한 변경 자동 반영) ----------
  const pump = useCallback(() => {
    const w = watch.current;
    if (w.running || !w.pending || !live.current.repo) return;
    if (w.pending === 'worktree') {
      const wait = w.last + 1000 * 2 ** w.calm - Date.now();
      if (wait > 0) {
        if (!w.timer) w.timer = window.setTimeout(() => { w.timer = 0; pump(); }, wait);
        return;
      }
    }
    const kind = w.pending, was = w.seen, chain = kind === 'worktree' && Date.now() - w.last < 1000 * 2 ** w.calm + 700; // chain: 앞 새로고침에 바로 이어짐
    w.pending = null;
    w.running = true;
    (kind === 'git' ? refresh({ auto: true }) : reloadWork(true))
      .catch(() => { /* 다음 이벤트에서 재시도 */ })
      .finally(() => { w.running = false; w.last = Date.now(); w.calm = chain && w.seen === was ? Math.min(w.calm + 1, 2) : 0; pump(); });
  }, [refresh, reloadWork]);
  const requestRefresh = useCallback((kind: 'git' | 'worktree') => {
    const w = watch.current;
    w.pending = w.pending === 'git' || kind === 'git' ? 'git' : 'worktree';
    pump();
  }, [pump]);
  const [watching, setWatching] = useState<boolean | null>(null); // null = 아직 시작 전 (새로고침 버튼 깜빡임 방지)
  const unwatch = useCallback(async () => {
    setWatching(false);
    watch.current.pending = null;
    try { await invoke('unwatch_repo'); } catch { /* 브라우저 미리보기 */ }
  }, []);

  const setTabs = (t: RepoTab[]) => { saveTabs(live.current.tabs, t); live.current.tabs = t; setTabsState(t); };
  // 작성자별 보기: 보는 작성자(view)의 저장소만 탭과 최근 목록에 보임. 전역 설정 작성자를 고르면 모든 저장소가 보임.
  // 지금 보는 저장소가 view 에게 안 보이는 저장소가 되면 view 가 그 저장소의 작성자로 넘어감
  const [authorTick, setAuthorTick] = useState(0); // 작성자 설정을 바꾼 뒤 다시 읽게 함
  const reloadAuthors = () => setAuthorTick((n) => n + 1);
  const repoPaths = useMemo(() => [...tabs.map((x) => x.path), ...recent], [tabs, recent]);
  const authors = useRepoAuthors(repoPaths, authorTick);
  const [view, setViewState] = useState<Author | null>(loadView);
  const setView = (a: Author) => { setViewState(a); saveView(a); };
  const repoAuthor = repo ? authorOf(authors, repo) : undefined;
  useEffect(() => { if (repo && repoAuthor && !inView(authors, view, repo)) { setView(repoAuthor); setToast({ text: t('이 저장소의 commit 작성자는 {name}입니다', { name: repoAuthor.name || t('(정해지지 않음)') }), n: Date.now(), kind: 'changes' }); } }, [repo, repoAuthor?.name, repoAuthor?.email, authors.global?.name, authors.global?.email]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = (path: string) => inView(authors, view, path);
  const viewTabs = tabs.filter((x) => shown(x.path));
  const viewRecent = recent.filter(shown);
  const setRecent = (r: string[]) => { live.current.recent = r; setRecentState(r); saveRecent(r); };
  // 없어진 폴더를 열린 저장소와 최근 저장소에서 뺌
  const forget = (gone: string[]) => { const left = (p: string) => !gone.some((g) => samePath(g, p)); setTabs(live.current.tabs.filter((x) => left(x.path))); setRecent(loadRecent().filter(left)); };
  // worktree 가 제거됨(이 앱의 메뉴, 터미널, 다른 도구). 첫 worktree 가 같을 때만 같은 저장소의 앞뒤 목록으로 봄
  const hadTrees = useRef<string[]>([]);
  useEffect(() => {
    const was = hadTrees.current, now = rail.worktrees.map((w) => w.path), gone = was.filter((p) => !now.some((x) => samePath(x, p)));
    hadTrees.current = now;
    if (gone.length && now.length && samePath(was[0], now[0])) forget(gone);
  }, [rail.worktrees]); // eslint-disable-line react-hooks/exhaustive-deps

  // 경로 검증 → 탭 추가/활성화 → 새로고침. 성공 여부 반환
  // worktree 가 둘 이상인 저장소는 worktree 화면(TreeMap)부터 보임. 거기서 섬 지도로 들어간 저장소를 기억해, 탭을 오가도 보던 화면 그대로
  const [mapOf, setMapOf] = useState<string[]>([]);
  const top = !mapOf.includes(repo);
  const setTop = useCallback((up: boolean, r = live.current.repo) => setMapOf((xs) => (up ? xs.filter((x) => x !== r) : xs.includes(r) ? xs : [...xs, r])), []);
  const topNow = useRef(false), treePaths = useRef<string[]>([]); // 지금 worktree 화면이 떠 있는지, 이 저장소의 worktree 폴더들
  // commit 메시지 초안은 저장소마다 따로: 다른 저장소나 시작 화면으로 넘어가면 쓰던 글을 그 저장소 몫으로 두고, 돌아오면 되살림 (안 그러면 A 에서 쓰던 메시지가 B 의 commit 에 들어감)
  const swapMsg = useCallback((to: string) => {
    const prev = live.current.repo, fill = amendFill.current; // amend 가 채운 메시지는 쓰던 글이 아님
    setMsg((cur) => { if (prev) drafts.set(prev, cur === fill ? '' : cur); return drafts.get(to) ?? ''; });
  }, []);
  const openTurn = useRef(0), openDone = useRef(0); // 여는 순번, 화면을 차지한 것 중 가장 나중 순번
  // hop: 같은 저장소의 다른 worktree 로 옮겨 감. 보던 worktree 의 탭을 바꿔 끼움 (섬을 드나들 때마다 같은 저장소가 열린 목록에 쌓이지 않게)
  const openRepo = useCallback(async (path: string, hop = false): Promise<boolean> => {
    const input = path.trim().replace(/^"(.*)"$/, '$1'); // 탐색기의 "경로로 복사"는 따옴표를 붙임
    if (!input) return false;
    const turn = ++openTurn.current;
    let root: string;
    try {
      root = await rootOrInit(input);
    } catch (e) {
      if (noFolder(e) && !(await unplugged(input))) forget([input]);
      setStatus(String(e).trim(), true);
      return false;
    }
    if (!root) return false;
    let tab = live.current.tabs.find((t) => samePath(t.path, root));
    if (!tab) {
      tab = { path: root, name: repoName(root) };
      const made = tab, all = live.current.tabs, from = hop && turn >= openDone.current ? all.findIndex((x) => samePath(x.path, live.current.repo)) : -1;
      setTabs(from < 0 ? [...all, made] : all.map((x, i) => (i === from ? made : x)));
    }
    if (turn < openDone.current) return true; // 느린 폴더를 여는 사이에 다른 저장소를 열었음: 탭만 더하고 화면은 나중 것 그대로
    openDone.current = turn;
    const prev = live.current.repo;
    if (!samePath(prev, root)) {
      swapMsg(root);
      // 앞 저장소의 목록을 비움: 새 저장소를 읽는 동안 남아 있으면 이름은 새 저장소인데 앞 저장소의 commit 과 파일에 작업하게 됨
      shownLog.current = '';
      setCommits([]); setLogBad(false); setChanges(null); setStashes([]); setTags([]); setBranch(''); setHead(null); setOp(''); setRail({ local: [], remote: [], worktrees: [], names: [] }); setRemotes(new Set()); setRefStamp('');
      setStatus(''); // 앞 저장소의 결과 글도
    }
    if (!samePath(prev, root)) { mapWant.current = null; if (treePaths.current.some((p) => samePath(p, root))) setTop(false, root); } // 같은 저장소의 다른 worktree 를 골라 열면 바로 그 섬 지도로
    live.current.repo = root;
    setRepo(root);
    setLoaded(false); // 섬 지도는 loaded 일 때만 그림: 새 저장소의 branch, HEAD 를 읽기 전에 앞 저장소 값으로 그리지 않게
    watch.current.pending = null;
    try {
      await invoke('watch_repo', { path: root });
      setWatching(true);
    } catch (e) {
      setWatching(false);
      setStatus(t('실시간 감시를 시작하지 못했습니다: {err}', { err: String(e).trim() }), true);
    }
    saveActive(tab.path);
    setRecent(pushRecent(loadRecent(), tab.path));
    setSelectedHash(null);
    live.current.limit = PAGE;
    setLimit(PAGE);
    await refresh();
    return true;
  }, [refresh, setStatus, setTop, swapMsg]);

  const hopTo = (path: string) => openRepo(path, true);
  // 열어 둔 저장소가 하나도 없을 때: 화면 전체가 저장소 열기
  const showStart = () => { swapMsg(''); live.current.repo = ''; setRepo(''); setSheet(null); saveActive(''); unwatch(); };
  // 보고 있던 폴더를 밖에서 지움(터미널의 git worktree remove 등): 없는 폴더의 옛 화면을 남기지 않고 본 worktree 로, 없으면 시작 화면으로. 지웠다 다시 만드는 중일 수 있어 잠시 뒤에 확인
  useEffect(() => {
    if (!lost) return;
    let id = 0, off = false, cut = false;
    const look = async () => {
      // 다른 프로그램이 쓰고 있어 빈 폴더만 남은 것도 없어진 것: 저장소가 아니거나, 바깥 저장소의 하위 폴더가 됨
      const gone = await invoke<string>('repo_root', { path: lost }).then((r) => !samePath(r, lost), (e) => noFolder(e) || String(e).startsWith('git 저장소가 아닙니다')); // i18n-ok: Rust 오류 문장과 맞춤
      if (off) return;
      // 드라이브나 공유 폴더째로 없으면 연결이 끊긴 것(절전에서 깨어난 직후 등): 닫지 않고, 돌아오면 감시까지 다시 시작
      if (gone && samePath(live.current.repo, lost) && await unplugged(lost)) {
        cut = true;
        if (!off) id = window.setTimeout(look, 5000);
        return;
      }
      setLost('');
      if (!samePath(live.current.repo, lost)) return;
      if (!gone) { if (cut) window.dispatchEvent(new Event('ga-refresh')); return; }
      forget([lost]);
      const home = treePaths.current[0];
      if (!home || samePath(home, lost) || !(await openRepo(home))) showStart();
      setStatus(t('보고 있던 저장소가 없어져 닫았습니다: {path}', { path: lost }), true);
    };
    id = window.setTimeout(look, 1500);
    return () => { off = true; window.clearTimeout(id); };
  }, [lost]);
  // 저장소 열기, clone: 저장소를 보는 중이면 보던 화면은 그대로 두고 따로 뜨는 창(OpenerWindow)을 엶. 메인 창 밖으로도 옮길 수 있음
  const [startClone, setStartClone] = useState(0); // 시작 화면에서 "+ clone" 을 누른 수: 바뀔 때마다 clone 칸을 펼친 채 다시 만듦
  const askOpen = async (clone = false) => {
    if (!live.current.repo) { if (clone) setStartClone((n) => n + 1); return showStart(); }
    try {
      const old = await WebviewWindow.getByLabel('opener');
      if (old) { await old.setFocus(); return; }
      const w = new WebviewWindow('opener', { url: `index.html?win=opener${clone ? '&clone=1' : ''}`, title: t('저장소 열기'), width: 600, height: 560, minWidth: 420, minHeight: 320, decorations: false, transparent: true, shadow: false, parent: 'main', center: true, ...BROWSER_ARGS });
      w.once('tauri://error', (e) => setStatus(String(e.payload), true));
    } catch (e) { setStatus(String(e), true); }
  };
  // clone 이나 저장소 열기 창에서 온 저장소: 창을 쓰는 중이면 목록에만 넣음. 열면 그 창의 동작이 새 저장소에 적용됨
  const openFrom = useCallback(async (path: string) => {
    if (!document.querySelector('[role="dialog"]') && !asking()) return openRepo(path);
    const name = repoName(path);
    if (!live.current.tabs.some((x) => samePath(x.path, path))) setTabs([...live.current.tabs, { path, name }]);
    setStatus(t("'{name}' 저장소를 열린 목록에 넣었습니다. 쓰던 창을 닫은 뒤 저장소 단추에서 고르면 열립니다.", { name }));
    return false;
  }, [openRepo, setStatus]);
  // 그 창과 주고받는 것: 메인 창을 누르면(포커스를 받으면) 닫으라고 알림, 고른 저장소를 받아 엶, 최근 목록이 바뀌면 다시 읽음
  useEffect(() => {
    const subs = [
      getCurrentWindow().onFocusChanged(({ payload: on }) => { if (on) emitTo('opener', 'opener-close').catch(() => {}); }),
      listen<string>('opener-open', (e) => { void openFrom(e.payload); }),
      // 붙어 있는 탐색기를 따라 여는 것: 창이 떠 있으면 받지 않음 (확인을 기다리는 동작이 다른 저장소에 적용되지 않게, 끌어다 놓기와 같음)
      listen<string>('dock-open', (e) => { if (!document.querySelector('[role="dialog"]') && !asking()) openRepo(e.payload); else invoke('dock_forget').catch(() => {}); }), // 받지 않았으면 Rust 쪽 기억을 지워, 그 저장소 안에서 폴더를 옮길 때 다시 열리게
      listen('opener-recent', () => { const r = loadRecent(); live.current.recent = r; setRecentState(r); }),
    ];
    return () => { subs.forEach((s) => s.then((f) => f())); };
  }, [openRepo]);

  const closeTab = async (path: string) => {
    const tab = live.current.tabs.find((t) => samePath(t.path, path));
    if (!tab || !(await askOk(t("'{name}' 저장소를 닫을까요?\n\n{path}\n\n목록에서만 빠지고 폴더, 파일은 지우지 않습니다.", { name: tab.name, path })))) return;
    const idx = live.current.tabs.findIndex((t) => samePath(t.path, path)); // 묻는 동안 목록이 바뀌었을 수 있어 다시 찾음
    if (idx < 0) return;
    const rest = live.current.tabs.filter((_, i) => i !== idx);
    setTabs(rest);
    if (!samePath(path, live.current.repo)) return;
    // 닫은 탭 다음(없으면 앞)의, 지금 보는 작성자의 저장소로. 없으면 시작 화면
    const next = rest.slice(idx).find((x) => shown(x.path)) ?? rest.slice(0, idx).reverse().find((x) => shown(x.path));
    if (next) openRepo(next.path); else showStart();
  };

  // 작성자 메뉴에서 작성자를 고치거나 지움: 보던 작성자가 그 작성자면 새 값(지웠으면 전역 설정 작성자)으로 옮기고, 저장소별 작성자를 다시 읽음
  const authorsChanged = (old?: Author, now?: Author | null) => {
    const next = now ?? authors.global;
    if (old && view && sameAuthor(view, old) && next) setView(next);
    reloadAuthors();
  };
  // 작성자 메뉴에서 고름: 그 작성자의 열어 둔 저장소로 가고, 없으면 시작 화면
  const switchAuthor = async (a: Author) => {
    setView(a);
    if (repo && inView(authors, a, repo)) return; // 지금 보는 저장소가 그 작성자에게도 보임 (같은 작성자이거나 전역 설정 작성자)
    // 열어 둔 순서대로 시도. 저장소가 아니게 된 폴더는 조용히 건너뜀 (사용자가 고른 탭이 아니라서 오류 창을 띄우지 않음)
    for (const tab of live.current.tabs) {
      const o = authorOf(authors, tab.path);
      if (!o || !sameAuthor(o, a)) continue;
      if (!(await invoke('repo_root', { path: tab.path }).then(() => true, () => false))) continue;
      if (await openRepo(tab.path)) return;
    }
    showStart();
  };

  const removeRecent = async (path: string) => {
    if (!(await askOk(t('최근 저장소 목록에서 제거할까요?\n\n{path}\n\n폴더, 파일은 지우지 않습니다.', { path })))) return;
    setRecent(loadRecent().filter((p) => !samePath(p, path)));
  };

  useEffect(() => {
    const a = loadActive();
    if (a) void openRepo(a).then(async (ok) => {
      if (ok || live.current.repo || live.current.recent.some((p) => samePath(p, a))) return;
      // 꺼져 있는 동안 폴더가 없어짐: 켜 둔 동안 없어졌을 때처럼 남은 저장소로. 열린 것부터, 다음은 최근 것
      for (const p of [...live.current.tabs.map((x) => x.path), ...live.current.recent]) if (await invoke('repo_root', { path: p }).then(() => true, () => false) && await openRepo(p)) break;
      setStatus(t('보고 있던 저장소가 없어져 닫았습니다: {path}', { path: a }), true);
    });
  }, []);

  useEffect(() => {
    let off: (() => void) | undefined;
    let gone = false;
    listen<{ path: string; kind: 'git' | 'worktree' }>('repo-changed', (e) => {
      if (live.current.repo && samePath(e.payload.path, live.current.repo)) requestRefresh(e.payload.kind);
    }).then((u) => { if (gone) u(); else off = u; }).catch(() => { /* 브라우저 미리보기 */ });
    const onFocus = () => {
      if (live.current.repo && Date.now() - watch.current.last > 2000) requestRefresh('git');
    };
    window.addEventListener('focus', onFocus);
    // F5, Ctrl+R: 저장소 새로고침 (main.tsx 가 웹뷰의 '페이지 다시 불러오기' 대신 이 이벤트를 보냄)
    // 감시도 다시 시작: 열어 둔 저장소 폴더를 바깥에서 지웠다 다시 만들면 감시가 말없이 끊김
    const onKey = () => {
      const r = live.current.repo;
      if (!r) return;
      invoke('watch_repo', { path: r }).then(() => { if (live.current.repo === r) setWatching(true); }, (e) => { if (live.current.repo === r) { setWatching(false); setStatus(t('실시간 감시를 시작하지 못했습니다: {err}', { err: String(e).trim() }), true); } }); // 실패(폴더가 없어짐 등): 알리고, 앞의 감시는 이미 멈췄으니 새로고침 버튼을 보임
      requestRefresh('git');
    };
    window.addEventListener('ga-refresh', onKey);
    return () => { gone = true; off?.(); window.removeEventListener('focus', onFocus); window.removeEventListener('ga-refresh', onKey); };
  }, [requestRefresh]);

  // ---------- 선택 / 포커스 ----------
  const hoverRef = useRef<string | null>(null);
  const hoverRaf = useRef(0);
  const hover = useCallback((h: string | null) => {
    if (h === hoverRef.current) return;
    hoverRef.current = h;
    cancelAnimationFrame(hoverRaf.current);
    hoverRaf.current = requestAnimationFrame(() => setHoverHash(h));
  }, []);
  const select = useCallback((hash: string | null, scroll = false) => {
    setSelectedHash(hash);
    if (hash && scroll) setScrollReq((s) => ({ hash, n: (s?.n ?? 0) + 1 }));
  }, []);

  const branchHead = (name: string) => commits.find((c) => c.refs.includes(name))?.hash ?? null;
  // 브랜치 지도 click: 선택(상세 패널) 없이 그래프 이동 + 효과만. 섬 지도를 보고 있으면 그 섬으로
  const mapCtl = useRef<MapCtl | null>(null);
  // 섬 지도의 한 단계 위: worktree 가 둘 이상이면 worktree 화면(TreeMap)부터. 거기서 branch, tag, commit 을 고르면 섬 지도로 들어가 지도가 다 읽힌 뒤에 그 칸으로 (mapWant)
  const mapWant = useRef<(() => void) | null>(null);
  const onMap = (go: () => void) => { if (mapCtl.current) go(); else { mapWant.current = go; setTop(false); } }; // 손잡이는 지도를 다 읽어야 생김
  const [railFind, setRailFind] = useState(''); // 브랜치 지도에서 찾는 글자 (섬 지도가 맞는 섬만 또렷하게)
  // 섬 지도의 tag: 불러온 히스토리에 있으면 거기서, 없으면 git 에 한 번 묻고 다시 읽을 때까지(tags 가 바뀔 때까지) 기억. 늦게 온 답은 마지막 click, 지금 hover 만 씀
  const tagAt = useMemo(() => new Map<string, Promise<string | null>>(), [tags]);
  const tagHash = (name: string) => {
    const h = branchHead(name);
    if (h) return Promise.resolve(h);
    let p = tagAt.get(name);
    if (!p) tagAt.set(name, (p = git(['rev-parse', '-q', '--verify', 'refs/tags/' + name.slice(5) + '^{commit}'], true).then((o) => o?.trim() || null)));
    return p;
  };
  const tagSeq = useRef({ go: 0, peek: null as string | null });
  const mapTag = async (name: string) => {
    const r = live.current.repo, n = ++tagSeq.current.go;
    const h = await tagHash(name);
    if (live.current.repo !== r || n !== tagSeq.current.go) return;
    if (!h) setStatus(t("'{name}' 을(를) 찾지 못했습니다", { name: name.slice(5) }), true);
    else onMap(() => { if (mapCtl.current && !mapCtl.current.at(h)) setStatus(t("'{name}' 은(는) 지도에 없습니다", { name })); });
  };
  const mapPeek = (name: string | null) => {
    if (tagSeq.current.peek === name) return;
    tagSeq.current.peek = name;
    if (!name?.startsWith('tag: ')) return mapCtl.current?.peek(name);
    const r = live.current.repo;
    mapCtl.current?.peek(null);
    void tagHash(name).then((h) => { if (tagSeq.current.peek === name && live.current.repo === r) mapCtl.current?.ring(h); });
  };
  const oddTag = (name: string) => (oddTags.includes(name) ? t('commit이 아니라 파일이나 폴더를 가리키는 tag입니다.') : undefined);
  const jumpTo = (name: string) => {
    const odd = name.startsWith('tag: ') && oddTag(name.slice(5));
    if (odd) return setStatus(odd);
    if (center === 'island' && name.startsWith('tag: ')) { void mapTag(name); return; }
    if (center === 'island') { onMap(() => { if (mapCtl.current && !mapCtl.current.go(name)) setStatus(t("'{name}' 은(는) 지도에 없습니다", { name })); }); return; }
    const go = (hash: string) => { if (selectedHash) select(hash); setScrollReq((s) => ({ hash, n: (s?.n ?? 0) + 1, fx: true })); }; // 상세 패널이 열려 있으면 누른 것의 commit 으로 따라감
    const h = branchHead(name);
    if (h) return go(h);
    // 이름이 서로 같거나 '-' 로 시작해도 다른 ref 나 옵션으로 읽히지 않게 온전한 이름으로
    const tag = name.startsWith('tag: ') ? name.slice(5) : '';
    void git(['rev-parse', `${tag ? 'refs/tags/' + tag : `refs/${remotes.has(name) ? 'remotes' : 'heads'}/${name}`}^{commit}`], true).then(async (o) => {
      const target = o?.trim();
      if (!target) setStatus(t("'{name}' 을(를) 찾지 못했습니다", { name: tag || name }), true);
      else if (await reach(target, tag || name)) go(target);
    });
  };
  // 불러온 범위 밖의 commit 까지 더 불러옴: 지금 보기(모든 branch 또는 현재 branch)와 같은 순서로 위치를 셈. 못 가면 알리고 false
  // ponytail: 불러온 수는 저장소를 바꿀 때까지 남아 새로고침마다 다시 읽으므로 많으면 먼저 물음. 아주 큰 저장소에서 느리면 그 자리 둘레만 불러오게 바꿀 것
  const reach = async (hash: string, name: string): Promise<boolean> => {
    const from = live.current.repo, all = live.current.allBranches;
    setStatus(t('불러오는 중…'));
    const order = await git(['log', ...(all ? ALL_REFS : ['HEAD']), '--topo-order', '--format=%H'], true);
    if (live.current.repo !== from) return false;
    setStatus('');
    const i = order === null ? -1 : lines(order).indexOf(hash);
    if (i < 0) { setStatus(all ? t("'{name}' 의 commit을 히스토리에서 찾지 못했습니다", { name }) : t("'{name}' 은(는) 현재 branch 에서 닿지 않습니다. '모든 branch' 로 보면 찾을 수 있습니다", { name })); return false; }
    const more = i + 1 - live.current.limit;
    if (more > FAR && !(await askOk(t('{name} 까지 commit {n}개를 더 불러와야 합니다.\n많이 불러오면 화면이 무거워질 수 있습니다. 불러와서 이동할까요?', { name, n: more })))) return false;
    if (more > 0) {
      live.current.limit = Math.ceil((i + 1) / PAGE) * PAGE;
      setLimit(live.current.limit);
      await loadLog();
    }
    return live.current.repo === from;
  };

  // 불러온 commit 에 HEAD 표시가 있으면 그것(목록과 늘 맞음), 없으면 git 에 물은 값(HEAD 가 불러온 범위 밖)
  const headHash = useMemo(() => commits.find((c) => c.refs.includes('HEAD'))?.hash ?? head, [commits, head]);
  const changeN = useMemo(() => (changes ? new Set([...changes.staged, ...changes.unstaged].map((e) => e.file)).size : 0), [changes]);
  const innerN = changes?.unstaged.filter(nested).length ?? 0; // stash 가 담지 못하는 폴더. 이것만 있으면 git 은 빈 stash 를 만듦
  // worktree 가 둘 이상이면 작업이 남은 worktree 마다 (지금 폴더 포함) 화면 종류와 상관없이 보임
  const others = useOtherTrees(rail.worktrees, () => loadRail(true));
  const many = rail.worktrees.length > 1 && rail.worktrees.some((w) => w.cur);
  // worktree 화면(TreeMap)은 할 일이 없는 worktree 도 섬으로 그림 (allTrees). git 이 알려 준 목록이 먼저고, status 는 읽는 대로 채움
  const allTrees = useMemo<Tree[]>(() => (!many ? [] : rail.worktrees.filter((w) => !w.prunable && w.head).map((w, _, all) => {
    const mine = w.cur && changes ? { path: w.path, branch: branch || w.branch, head: headHash ?? '', op, files: uniqueFiles([...changes.staged, ...changes.unstaged]), conflicts: changes.conflicts.length, cur: true } : null;
    const x = mine ?? others.find((o) => o.path === w.path) ?? { path: w.path, branch: w.branch, head: w.head, op: '', files: [], conflicts: 0, cur: w.cur, wait: true };
    const track = rail.local.find((i) => i.name === x.branch)?.track;
    return { ...x, name: treeName(w.path, all.map((o) => o.path)), ahead: track?.ahead, behind: track?.behind };
  })), [many, rail, changes, branch, headHash, op, others]);
  topNow.current = top && center === 'island' && loaded && allTrees.length > 1;
  treePaths.current = rail.worktrees.map((w) => w.path);
  // worktree 가 하나뿐인 저장소에서 섬 지도를 보던 중에 터미널 등으로 하나 더 생겨도 보던 지도 그대로
  const lone = loaded && rail.worktrees.length > 0 && allTrees.length < 2;
  useEffect(() => { if (lone) setTop(false); }, [lone, repo, setTop]);
  const trees = useMemo(() => allTrees.filter((w) => w.files.length || w.op), [allTrees]);
  const [treeFor, setTreeFor] = useState<string | null>(null); // 읽기 전용으로 보는 다른 worktree 의 폴더
  useEffect(() => setTreeFor(null), [repo]);
  // 커밋 안 한 변경을 그 HEAD 위의 가짜 커밋 한 줄로 그림 (레인 배치는 layout 이 그대로 처리). HEAD 가 불러온 범위 밖이면 부모 없는 줄
  // 가짜 줄은 글자(workKey)로 견줌: 파일을 저장할 때마다 줄의 내용이 그대로인데 layout 을 다시 하지 않게. 시각은 분 단위라 고치는 동안에도 많아야 1분에 한 번
  const workKey = useMemo(() => {
    const row = (hash: string, head: string | null, subject: string): Commit => ({ hash, parents: head && commits.some((c) => c.hash === head) ? [head] : [], refs: [], subject, author: '', time: Math.floor(Date.now() / 60000) * 60 });
    const rows = many ? trees.map((w) => row(w.cur ? WORK : `${WORK}:${w.path}`, w.head, `worktree ${w.name}: ${treeState(w)}`))
      : simple && changeN ? [row(WORK, headHash, t('commit 안 한 변경 {n}개', { n: changeN }))] : [];
    return rows.length ? JSON.stringify(rows) : '';
  }, [many, trees, simple, changeN, headHash, commits]);
  const viewCommits = useMemo<Commit[]>(() => (workKey ? [...(JSON.parse(workKey) as Commit[]), ...commits] : commits), [workKey, commits]);
  const hues = useRef(new Map<string, Map<string, number>>()); // 저장소(본 worktree)마다, branch 마다 앞서 그린 색
  const far = useRef(remotes); far.current = remotes; // 히스토리는 늘 이것 뒤에 바뀜 (loadLog 의 after)
  const { rows, maxLanes } = useMemo(() => {
    const r = treePaths.current[0] ?? live.current.repo, kept = hues.current.get(r) ?? new Map<string, number>();
    hues.current.set(r, kept);
    return layout(viewCommits, kept, far.current);
  }, [viewCommits]);
  // ref 색 = 그 ref 의 머리 커밋이 그려진 레인 색 (불러온 로그에 없으면 중립색)
  const refColor = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) for (const n of r.commit.refs) if (n !== 'HEAD' && !m.has(n)) m.set(n, laneVar(r.color));
    return m;
  }, [rows]);
  // 지도가 떠 있으면 섬 색 (목록의 점과 그 branch 의 섬이 같은 색으로 보임)
  const [tints, setTints] = useState('[]');
  const isle = useMemo(() => new Map<string, string>(JSON.parse(tints)), [tints]);
  const colorOf = useMemo(() => colorBy(center, isle, remotes, refColor), [center, isle, remotes, refColor]);
  const focusHash = hoverHash ?? selectedHash;
  const focus = useMemo<FocusInfo | null>(() => {
    const c = focusHash ? commits.find((x) => x.hash === focusHash) : null;
    if (!c) return null;
    const anc = reachable(commits, c.hash), desc = descendants(commits, c.hash);
    return { hash: c.hash, set: new Set([...anc, ...desc]), label: c.refs.find((r) => r !== 'HEAD' && !r.endsWith('/HEAD')) ?? c.hash.slice(0, 7), anc: anc.size - 1, desc: desc.size - 1 };
  }, [commits, focusHash]);
  const search = useCommitSearch({ repo, commits, rows, git, limit, allBranches, selected: selectedHash, select, reach });
  useEffect(() => { if (fileLog && !search.q) { setFileLog(false); setStatus(''); } }, [fileLog, search.q]); // Esc 안내도 함께 지움
  useEffect(() => { if (fileLog) search.onQ(''); }, [repo]); // eslint-disable-line react-hooks/exhaustive-deps -- 다른 저장소로 옮기면 앞 저장소의 파일 기록을 닫고 섬 지도로
  // 파일 기록이 끝나면(검색어를 지우면) 검색 대상을 보기 전의 것으로 되돌림
  const modeWas = useRef<typeof search.mode | null>(null);
  useEffect(() => {
    if (search.q || !modeWas.current) return;
    if (search.mode === 'file') search.onMode(modeWas.current);
    modeWas.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 검색어가 비는 순간에만
  }, [search.q]);
  // 불러온 commit 에 그 파일이 없으면 기록이 빈 것처럼 보이지 않게, 더 오래된 commit 에서 한 번 이어 찾음
  const firstLook = useRef(false);
  useEffect(() => {
    if (!firstLook.current || !search.active || search.busy) return;
    firstLook.current = false;
    if (search.matches.size) return;
    if (search.more) search.onStep(1);
    else setStatus(t('이 파일이 들어간 commit이 없습니다. Esc 를 누르면 돌아갑니다.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 찾기가 끝나는 순간에만
  }, [search.active, search.busy]);
  const [logN, setLogN] = useState(0); // 파일 기록을 본 횟수: 상세 패널을 새로 그려 펼쳐 둔 변경 내용을 닫음 (히스토리를 가리므로)
  const showFileLog = (file: string) => {
    modeWas.current ??= search.mode;
    firstLook.current = true;
    setLogN((n) => n + 1);
    if (center === 'island') { setFileLog(true); setStatus(t('파일 기록입니다. Esc 를 누르면 섬 지도로 돌아갑니다.')); }
    search.onMode('file');
    search.onQ(file);
  };
  // commit 하나를 가운데 보기에서 골라 보임: 히스토리면 그 줄, 섬 지도면 그 칸
  const showCommit = async (hash: string) => {
    if (center !== 'island') { if (commits.some((c) => c.hash === hash) || await reach(hash, hash.slice(0, 7))) select(hash, true); }
    else onMap(() => { if (mapCtl.current && !mapCtl.current.at(hash)) setStatus(t("'{name}' 은(는) 지도에 없습니다", { name: hash.slice(0, 7) })); });
  };
  useBubble({ repo: loaded ? repo : '', trees: allTrees, stamp: `${refStamp}\n${tags.join('\n')}`, branch, head: headHash, git, go: (h) => void showCommit(h) });
  const selected = selectedHash ? commits.find((c) => c.hash === selectedHash) ?? null : null;
  // 지금 보는 화면에서 고른 commit: 섬 지도면 지도에서 고른 칸, 아니면 히스토리에서 고른 줄 (비교 항목, tag 와 branch 창의 시작 commit)
  const pickedNow = () => (center === 'island' ? mapCtl.current?.pick() ?? null : selected?.hash ?? null);
  // commit 의 부모 수와 붙은 이름. 섬 지도에서는 히스토리가 불러오지 않은 commit(오래된 것, 현재 branch 만 보기)도 고르므로 지도가 읽은 것을 봄
  const metaOf = (hash: string) => { const c = commits.find((x) => x.hash === hash); return c ? { parents: c.parents.length, refs: c.refs } : mapCtl.current?.commit(hash) ?? null; };
  // 고른 commit s 와 hash 를 비교. 옛 commit 을 이전으로 놓음: 이어진 commit 이면 조상이 이전, 갈라진 commit 이면 날짜로. ref: 창에 보일 이름 (tag)
  const cmpPicked = async (s: string, hash: string, ref = hash) => {
    const [a, b] = ((await git(['show', '-s', '--format=%ct', s, hash])) ?? '').trim().split('\n').map(Number);
    setCmp(reachable(commits, hash).has(s) || (!reachable(commits, s).has(hash) && a <= b) ? { base: s, target: ref } : { base: ref, target: s });
  };

  const cur = useMemo<CurBranch | null>(() => {
    if (!loaded) return null;
    return { name: branch || 'detached HEAD', color: branch ? colorOf(branch) : 'var(--color-silver)' };
  }, [loaded, branch, colorOf]);

  // ---------- 동작 ----------
  const openSheet = (s: 'changes' | 'stash') => { setLeaving(false); setSheet(s); if (s === 'changes') loadChanges(); else reloadWork(); };
  // 심플 화면 변경 창 닫기: 바로 없애지 않고 아래로 내려가는 연출(leaving)이 끝나면 닫음 (SimpleChanges 가 onGone 을 부름)
  const [leaving, setLeaving] = useState(false);
  const closeChanges = () => { if (simple) setLeaving(true); else setSheet(null); };
  // 원격 작업 진행 표시: 버튼 스피너 + 상단 진행 줄 + 오른쪽 아래 알림(진행 → 완료/실패). 한 번에 하나만
  type NetKind = 'fetch' | 'pull' | 'push';
  const [net, setNet] = useState<{ kind: NetKind; text: string; from: string } | null>(null);
  const netHere = net && (samePath(net.from, repo) ? net.kind : 'other'); // 다른 저장소의 작업이면 단추는 막되(한 번에 하나만) 여기서 도는 것처럼 보이지 않게
  const netBusy = useRef(false);
  const NET_WHY = t('원격 작업이 진행 중입니다. 끝난 뒤에 할 수 있습니다.'), netWhy = net ? NET_WHY : ''; // 한 번에 하나만: 단추와 메뉴는 미리 막고, 이미 열려 있던 창에서 눌렀으면 알림
  const [answers, setAnswers] = useState(0); // 성공한 fetch, pull 의 수 (섬 지도에서 origin 이 답하는 불빛)
  const [toast, setToast] = useState<{ text: string; n: number; kind: PicName } | null>(null); // 완료 알림만 (실패는 오류 모달)
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(id);
  }, [toast]);
  const netStop = useRef(false); // 진행 알림의 취소를 눌렀음 (명령을 시작하기 전, 자동 fetch 를 기다리는 동안에도 듣게)
  const netExec = async (kind: NetKind, args: string[], doing: string, ok: string, report?: Report) => {
    let said = ok;
    if (netBusy.current) { setStatus(NET_WHY, true); return false; }
    netBusy.current = true;
    setToast(null);
    const from = live.current.repo;
    setNet({ kind, text: doing, from });
    netStop.current = false;
    await autoRun.current; // 자동 fetch 가 돌고 있으면 끝난 뒤에 (같은 ref 를 동시에 잠그지 않게)
    if (netStop.current) setStatus(tx('취소했습니다')); // 기다리는 동안 취소를 누름(멈춘 자동 fetch 를 끝냄): 이 명령도 시작하지 않음 // i18n-ok
    if (netStop.current) { netBusy.current = false; setNet(null); return false; }
    const res = await exec(args, (out) => (said = /^Everything up-to-date/m.test(out) ? t('원격이 이미 최신이라 push할 것이 없습니다.') : /deleting a non-existent ref/.test(out) ? t('원격 {remote} 에는 그 이름이 없어 지울 것이 없습니다.', { remote: args[1] }) : ok), report);
    netBusy.current = false;
    setNet(null);
    if (res) setToast({ text: away(from, said), n: Date.now(), kind });
    if (res && kind === 'fetch' && samePath(from, live.current.repo)) setAnswers((n) => n + 1);
    return res;
  };
  // branch 창의 원격 삭제, tag 창의 push 도 진행 알림과 취소가 있는 netExec 로. 다른 원격 작업 중이면 netExec 는 말없이 false 라 그대로 실행
  const dialogExec = (args: string[], ok: string | ((out: string) => string), report?: Report) => (args[0] === 'push' && !netBusy.current
    ? netExec('push', args, args[2] === '--delete' ? t('원격 서버에서 {name} 삭제 중…', { name: args.slice(3).map((a) => `${args[1]}/${a.replace('refs/heads/', '')}`).join(', ') }) : t('{target}(으)로 push 중…', { target: args[1] }), ok as string, report)
    : exec(args, ok, report));
  // 자동 fetch: 설정 메뉴에서 켜고 끔 (분, 0 = 끔, 기본 끔). 열려 있는 저장소에 실행하고, 끝나면 파일 감시가 화면을 갱신
  const autoRun = useRef<Promise<unknown> | null>(null);
  const fetchTo = useRef('');
  const [autoMin, setAutoMinState] = useState(() => Number(lsGet('ga.autofetch')) || 0);
  const setAutoMin = (m: number) => { setAutoMinState(m); lsSet('ga.autofetch', String(m)); };
  useEffect(() => {
    if (!repo || !autoMin) return;
    const id = window.setInterval(() => {
      if (netBusy.current || autoRun.current) return;
      autoRun.current = invoke('auto_fetch', { repo, remote: fetchTo.current }).catch(() => { /* 조용히 넘기고 다음 차례에 */ }).finally(() => { autoRun.current = null; });
    }, autoMin * 60_000);
    return () => window.clearInterval(id);
  }, [repo, autoMin]);
  // 등록된 원격이 없는 저장소: fetch 는 아무것도 하지 않고 성공으로 끝나고, push 는 없는 origin 으로 가려다 실패함. 먼저 알림
  const noRemote = async () => {
    const names = await git(['remote']);
    if (names === null) return true; // 저장소를 읽지 못함(폴더가 없어짐 등): 오류 창이 이미 알림
    if (lines(names).length) return false;
    setStatus(t('이 저장소에는 등록된 원격이 없습니다. 저장소 설정의 원격에서 추가하세요.'), true);
    return true;
  };
  const doFetch = async () => !(await noRemote()) && (fetchTo.current ? fetchFrom(fetchTo.current) : netExec('fetch', ['fetch', '--prune'], t('원격에서 fetch 중…'), t('fetch 완료')));
  const fetchFrom = (remote: string) => netExec('fetch', ['fetch', remote, '--prune'], t('{remote} 에서 fetch 중…', { remote }), t('{remote} fetch 완료', { remote }));
  const openPush = async (name: string) => { if (!(await noRemote())) setPushFor(name); };
  // 현재 브랜치의 원격 추적 정보 (분리된 HEAD 면 null)
  const curTrack = rail.local.find((i) => i.name === branch) ?? null;
  // fetch 에 적을 원격. 보통은 git 이 고르게 비워 둠(추적하는 원격, 없으면 origin. fetch.all 이면 모두).
  // 현재 branch 가 로컬 branch 를 추적하거나 origin 이 없으면 git 은 아무것도 받지 않고 성공으로 끝남: push 창이 먼저 고르는 원격을 적음
  fetchTo.current = !curTrack?.upstream && (curTrack?.near || !rail.names.includes('origin')) ? rail.names[0] ?? '' : '';
  const fetchCmd = ['git fetch', fetchTo.current, '--prune'].filter(Boolean).join(' ');
  // 현재 branch 를 가리키는 ref (tag 와 이름이 같으면 이름만으로는 git 이 tag 를 고름)
  const curRef = !branch ? 'HEAD' : tags.includes(branch) ? `refs/heads/${branch}` : branch;
  // 심플 화면의 동그라미 모양: 커밋 안 한 변경(w), push 안 한 커밋(u), pull 안 한 커밋(i). 추적 중인 원격 브랜치가 불러온 범위에 있을 때만
  const upName = curTrack?.upstream && !curTrack.track.gone ? curTrack.upstream : '';
  const marks = useMemo(() => {
    const m = new Map<string, Mark>();
    for (const c of viewCommits) if (isWork(c.hash)) m.set(c.hash, 'w');
    if (!simple) return m;
    const up = upName ? commits.find((c) => c.refs.includes(upName))?.hash : undefined;
    if (headHash && up && up !== headHash) {
      const mine = reachable(commits, headHash), theirs = reachable(commits, up);
      for (const h of mine) if (!theirs.has(h)) m.set(h, 'u');
      for (const h of theirs) if (!mine.has(h)) m.set(h, 'i');
    }
    return m;
  }, [simple, viewCommits, commits, headHash, upName]);
  // 탐색기에서 폴더를 창에 끌어다 놓으면 저장소로 엶 (여러 개면 첫째만)
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent((e) => { if (e.payload.type === 'drop' && e.payload.paths[0] && !document.querySelector('[role="dialog"]') && !asking()) openRepo(e.payload.paths[0]); }); // 창이 떠 있으면 받지 않음: 확인을 기다리는 동작이 다른 저장소에서 실행되지 않게
    return () => { un.then((f) => f(), () => {}); };
  }, [openRepo]);
  const [pushFor, setPushFor] = useState(''); // push 창 대상 로컬 브랜치 ('' = 닫힘)
  const closePush = useCallback(() => setPushFor(''), []);
  const pushTrack = pushFor ? rail.local.find((i) => i.name === pushFor) ?? null : null;
  // push 창에서 고른 대상으로 실행 (창이 확인 역할)
  const narrow = useRef(new Set<string>()); // 아래 안내를 이미 띄운 branch
  const doPush = async (args: string[]) => {
    setPushFor('');
    // args: push [-u] <원격> <로컬[:원격 브랜치]>
    const [remote, ref] = args.slice(-2), local = ref.split(':')[0].replace(/^refs\/heads\//, '');
    const target = `${remote}/${ref.slice(ref.indexOf(':') + 1).replace(/^refs\/heads\//, '')}`;
    const redone = await rewrote(repo, local, target);
    const ok = await netExec('push', args, t('{target}(으)로 push 중…', { target }), t('push 완료'), (m, err) => {
      setStatus(m, err);
      if (err && redone && /non-fast-forward/.test(m)) setErrDlg((d) => d && { ...d, hint: redone });
    });
    // 원격이 받았는데 추적 branch 가 생기지 않음: 받을 branch 가 정해진 저장소. 설정을 대신 고치지 않음 (branch 를 하나씩 더해 두면 서버에서 지워진 뒤 fetch 가 통째로 실패함)
    if (ok && !narrow.current.has(repo + target) && !(await gitHere(['rev-parse', '-q', '--verify', `refs/remotes/${target}`], true))?.trim()) {
      narrow.current.add(repo + target);
      setErrDlg({ title: away(repo, t('push 완료')), hint: t('이 저장소는 {remote} 에서 정해진 branch만 받게 되어 있어(git clone --depth, --single-branch), push한 {target} 이(가) 목록에 나오지 않고 commit도 push 안 한 것으로 보입니다. 모든 branch를 받으려면 터미널에서 아래 명령을 실행한 뒤 fetch 하세요.', { remote, target }), body: `git remote set-branches ${remote} "*"`, note: true });
    }
    return ok;
  };

  // 창들 공용: git 실행 → 성공 시 보고 + 새로고침 / 보고 + 새로고침
  // gitHere: 화면을 그릴 때의 저장소에 묶인 git. 여러 단계로 이어지는 동작은 이것을 씀: 도는 사이 다른 저장소로 넘어가도(git 은 지금 보는 저장소) 시작한 저장소에서 끝남
  const gitHere = useCallback<Git>((args, quiet = false) => runGit(repo, args, tell(repo), quiet), [repo, tell]);
  // 도는 중인 로컬 작업(stage, commit, stash 등)의 수: 0.4초를 넘기면 제목 표시줄 아래에 진행 줄 (파일이 많은 저장소, 느린 hook)
  const [working, setWorking] = useState(0);
  const work = useCallback(async <T,>(p: Promise<T>) => { setWorking((n) => n + 1); try { return await p; } finally { setWorking((n) => n - 1); } }, []);
  // 안쪽만 바뀐 submodule 은 stage 해도 git 이 말없이 그대로 둠: 눌러도 아무 일이 없는 것처럼 보이지 않게 알릴 글 (없으면 '')
  const unstagedSub = useCallback(async (args: string[]) => {
    if (args[0] !== 'add') return '';
    const left = [...((await gitHere(['diff', '--raw', '-z', '--ignore-submodules=none', ...args.slice(args[1] === '--' ? 1 : 2)], true)) ?? '').matchAll(/:160000 [^\0]*\0([^\0]+)/g)].map((m) => m[1]);
    return left.length ? t('submodule 안의 변경은 그 저장소를 열어 commit하세요: {f}', { f: left.join(', ') }) : '';
  }, [gitHere]);
  // 충돌 표시가 남은 파일을 stage 하면 git 은 해결한 것으로 쳐서 충돌 해결 메뉴가 사라짐: 먼저 물음
  // 안에 다른 git 저장소나 worktree 가 있는 새 폴더('이름/' 으로 나옴)는 stage 하면 commit 번호만 담김: 이것도 먼저 물음 (git 은 경고만 하고 담음)
  // 값은 ref 로 읽음: App 범위를 붙드는 useCallback 이 둘 이상 번갈아 바뀌면 옛 렌더의 commit 목록이 쌓임
  const changesNow = useRef(changes); changesNow.current = changes;
  const stageOk = useCallback(async (args: string[]) => {
    const { conflicts, unstaged } = changesNow.current ?? { conflicts: undefined, unstaged: undefined };
    const all = args[1] !== '--', inner = args[0] === 'add' ? (unstaged ?? []).filter((x) => nested(x) && (all || args.includes(x.file, 2))).map((x) => x.file) : [];
    if (inner.length && !(await askOk(`${t('안에 다른 git 저장소나 worktree가 있는 폴더입니다. stage하면 안의 파일은 담기지 않고 그 저장소의 commit 번호만 들어갑니다. 그래도 stage할까요?\n빼고 stage하려면 취소하고 그 폴더를 .gitignore에 추가하세요.')}\n\n${list(inner)}`))) return false;
    const left = args[0] === 'add' ? (conflicts ?? []).filter((f) => all || args.includes(f, 2)) : [];
    const marked = left.length ? lines(await gitHere(['diff', '--name-only', '-G^(<<<<<<<|>>>>>>>)( |$)', '--', ...left], true)) : [];
    return !marked.length || askOk(`${t('충돌 표시(<<<<<<<, >>>>>>>)가 남아 있는 파일입니다. stage하면 해결한 것으로 처리되어 충돌 해결 메뉴에서 고를 수 없게 됩니다. 그래도 stage할까요?')}\n\n${list([...new Set(marked)])}`);
  }, [gitHere]);
  const gitWork = useCallback<Git>(async (args, quiet) => {
    if (!['add', 'reset', 'rm'].includes(args[0])) return gitHere(args, quiet);
    if (!(await stageOk(args))) return null;
    const out = await work(gitHere(args, quiet)), note = out === null ? '' : await work(unstagedSub(args));
    if (note) setStatus(note);
    return out;
  }, [gitHere, work, unstagedSub, setStatus, stageOk]);
  const running = useRef(new Set<string>()); // 도는 중인 명령: 버튼을 거듭 눌러 같은 명령이 겹치면 둘째는 버림
  const exec = useCallback(async (args: string[], ok: string | ((out: string) => string), report: Report = tell(repo)) => {
    const id = args.join('\0');
    if (running.current.has(id)) return false;
    running.current.add(id);
    setStatus(t('{cmd} 중...', { cmd: args[0] }));
    const out = await work(runGit(repo, args, report)).finally(() => running.current.delete(id));
    if (out === null) { await refresh({ auto: true }); return false; }
    if (args[0] === 'stash' && /No local changes to save/i.test(out)) { await refresh(); setStatus(t('stash할 변경이 없습니다. submodule 의 변경은 stash에 담기지 않습니다.')); return false; } // git 은 성공으로 끝냄
    // 새로고침이 상태줄을 비우므로 결과 글은 새로고침 뒤에 띄움 (먼저 띄우면 같은 순간에 지워져 보이지 않음)
    await refresh();
    if (args[0] === 'switch' && hookSaid(out)) tell(repo)(t('{cmd} 실패: {err}', { cmd: 'post-checkout hook', err: hookSaid(out) }), true);
    else tell(repo)((await unstagedSub(args)) || (typeof ok === 'string' ? ok : ok(out)));
    return true;
  }, [repo, refresh, setStatus, tell, work, unstagedSub]);
  const stage = async (files: string[], ok: string) => { const args = ['add', '--', ...files]; if (await stageOk(args)) await exec(args, ok); }; // 파일 메뉴의 stage
  // 업데이트 설치는 앱을 껐다 켬: 쓰던 commit 메시지(다른 저장소의 것도)나 도는 작업이 있으면 먼저 물음
  const okQuit = async () => {
    const draft = (msg !== amendFill.current && msg.trim()) || [...drafts].some(([r, m]) => r !== repo && m.trim());
    return !(draft || net || running.current.size) || askOk(t('업데이트를 설치하면 앱이 꺼졌다 켜집니다. 쓰던 commit 메시지는 사라지고, 진행 중인 작업은 멈춥니다.\n\n지금 설치할까요?'));
  };
  const done = useCallback(async (m: string) => { await refresh(); if (m) tell(repo)(m); }, [repo, refresh, tell]);

  type Dlg = { k: 'branch'; tab: 'new' | 'delete'; from?: string; at?: string; name?: string } | { k: 'merge'; src: string } | { k: 'tag'; at?: string } | { k: 'discard' } | { k: 'ignore' } | { k: 'settings' } | { k: 'rename'; name: string } | { k: 'pull' } | { k: 'reflog' } | { k: 'worktree'; branch: string };
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const closeDlg = () => setDlg((d) => (d === dlg ? null : d)); // 제 창만 닫음: 실행 중에 닫은 창의 일이 끝났을 때, 그 뒤에 연 다른 창까지 닫지 않게
  const [blame, setBlame] = useState<{ file: string; rev: string } | null>(null); // rev '' = 작업 폴더의 지금 내용
  const [conflictFile, setConflictFile] = useState<string | null>(null); // 충돌 해결 창 (구간별로 고르기)
  useEffect(() => { setConflictFile((f) => (f && changes && !changes.conflicts.includes(f) ? null : f)); }, [changes]); // 바깥에서 해결하거나 merge 를 취소하면 닫음
  const [cmp, setCmp] = useState<{ base: string; target: string } | null>(null); // 비교 창. target '' = 작업 폴더
  const onAction = (a: TopAction) => {
    if (a === 'explorer' || a === 'terminal') {
      invoke(a === 'explorer' ? 'open_folder' : 'open_terminal', { path: repo }).catch((e) => setStatus(String(e), true));
      return;
    }
    if (a === 'discard') loadChanges();
    setDlg(a === 'branch' ? { k: 'branch', tab: 'new' } : a === 'merge' ? { k: 'merge', src: '' } : { k: a });
  };
  // 폐기 목록: 스테이징, 작업 중 변경을 파일 단위로 합침
  const discardEntries = useMemo(() => {
    const m = new Map<string, Entry>();
    for (const e of [...(changes?.staged ?? []), ...(changes?.unstaged ?? [])]) if (!m.has(e.file)) m.set(e.file, e);
    return [...m.values()];
  }, [changes]);

  // 멈춘 작업(merge, rebase, cherry-pick, revert)이 있는 동안 막는 동작. 다른 merge 를 시작하면 git 이 거부하며 내는 문장에 conflict 가 들어 있어
  // 취소를 권하게 되고(받아들이면 먼저 하던 merge 의 해결 내용이 사라짐), reset 과 stash 는 멈춘 작업을 말없이 없앰
  const stopped = op || (squash && changes?.conflicts.length ? 'merge --squash' : '');
  const sides: Sides = op || (squash ? 'merge' : 'stash');
  const stoppedMsg = op ? t('{op} 진행 중에는 할 수 없습니다. 먼저 화면 위쪽 띠에서 계속하거나 취소하세요.', { op }) : stopped ? t('{op} 진행 중에는 할 수 없습니다. 먼저 충돌을 해결하거나 화면 위쪽 띠에서 취소하세요.', { op: stopped })
    : changes?.conflicts.length ? t('충돌을 아직 해결하지 않은 파일이 있어 할 수 없습니다. 변경을 열어 충돌 파일(! 표시)을 우클릭하고 충돌 해결에서 고른 뒤 다시 하세요.') : ''; // stash 를 꺼내다 난 충돌: 진행 중인 작업은 없지만 git 은 전환, merge, stash 를 모두 거부함
  const noBranchMsg = branch ? undefined : stoppedMsg || t('HEAD가 분리되어 있어 할 수 없습니다. 먼저 branch로 전환하거나 새 branch를 만드세요.'); // 현재 branch 가 있어야 하는 항목이 꺼진 까닭
  const unbornMsg = branch && !headHash ? t('현재 branch에 아직 commit이 없어 할 수 없습니다. 먼저 첫 commit을 만드세요.') : undefined; // 빈 저장소나 checkout --orphan 뒤: merge, cherry-pick, reset 은 되지만 rebase, 비교, stash 는 git 이 거부함
  const noMergeMsg = rail.remote.length || rail.local.some((l) => l.name !== branch) ? '' : t('merge할 다른 branch가 없습니다.');
  const noTipMsg = noBranchMsg ?? unbornMsg;
  // halt: 멈춘 작업이 있는 동안 막는 메뉴 항목. 다른 까닭으로 이미 꺼진 것은 그대로
  const hold = (why: string) => (m: Exclude<MenuItem, { sep: true }>): MenuItem => (why && !m.disabled ? { ...m, disabled: true, title: why } : m);
  const halt = hold(stoppedMsg), online = hold(netWhy); // online: 원격과 주고받는 항목. 다른 원격 작업이 도는 동안
  const picks = hold(stoppedMsg || (changes?.staged.length ? t('stage한 변경이 있으면 cherry-pick이나 revert를 할 수 없습니다. commit하거나 unstage(또는 stash)한 뒤 다시 하세요.') : '')); // cherry-pick, revert: stage 한 것이 하나라도 있으면 git 은 늘 거부함
  const stashWhy = stoppedMsg || (unbornMsg ?? ''); // 새 stash 를 만들 수 없는 까닭 ('' = 할 수 있음)
  const opBlocks = () => {
    if (stoppedMsg) setStatus(stoppedMsg, true);
    return !!stoppedMsg;
  };
  // 확인 창이 떠 있는 사이 바깥(터미널, 다른 에이전트)에서 branch 가 바뀌면 '현재 branch' 에 하는 일이 엉뚱한 branch 에 감: 실행 직전에 다시 물음
  const stillOn = async (cmd: string) => {
    const now = (await gitHere(['branch', '--show-current']))?.trim();
    if (now === undefined) return false; // 읽지 못한 까닭은 gitHere 가 알림
    if (now === branch) return true;
    await refresh({ auto: true });
    setStatus(t('{cmd} 실패: {err}', { cmd: `git ${cmd}`, err: t('현재 branch가 그사이 {from} 에서 {to} (으)로 바뀌어 실행하지 않았습니다. 확인한 뒤 다시 하세요.', { from: branch || 'detached HEAD', to: now || 'detached HEAD' }) }), true);
    return false;
  };
  // 작성자가 정해지지 않으면 revert, cherry-pick, rebase 는 파일을 바꾼 뒤에야 실패해 stage 된 변경이나 멈춘 작업을 남김: 시작하기 전에 git 에 물어봄 (설정이 없어도 환경 변수로 될 수 있음)
  const noAuthor = async (cmd: string) => {
    const r = await tryGit(repo, ['var', 'GIT_COMMITTER_IDENT']);
    if (!r.ok) tell(repo)(failText(cmd, r.err), true);
    return !r.ok;
  };
  // 재배치(rebase). 충돌로 멈추면 오류 창이 알리고 히스토리 위의 띠에서 이어 감
  const doRebase = async (onto: string) => {
    if (opBlocks() || await noAuthor('rebase')) return;
    const warn = await mergeNote(repo, onto);
    if (!(await askOk(t("현재 branch({branch})의 commit을 '{onto}' 위로 rebase할까요?\n\ngit rebase {onto}\n\n이미 push 한 commit이면 원격과 어긋나 강제 push 가 필요해집니다. 강제 push 는 이 앱에 없어 터미널에서 해야 합니다.", { branch, onto }) + (warn && `\n\n${warn}`))) || !(await stillOn('rebase'))) return;
    setStatus(t('rebase 중...'));
    const before = await stashTop(); // 사용자 설정(rebase.autoStash)으로 넣어 둔 변경을 꺼내다 충돌하면 git 은 성공으로 끝내고 stash 에 남김
    let r = await tryGit(repo, ['rebase', onto]);
    const auto = ['rebase', '--autostash', onto]; // 작업 중인 변경 때문에 거부되면 pull 처럼 잠시 넣어 둘지 물음
    if (!r.ok && /cannot rebase: /.test(r.err) && !/needs merge/.test(r.err)) {
      if (!(await askOk(t('작업 중인 변경이 있어서 rebase하지 못했습니다.\n변경을 잠시 stash에 넣고 rebase한 뒤 다시 꺼낼까요?\n\ngit {cmd}', { cmd: auto.join(' ') })))) return setStatus('');
      if (!(await stillOn('rebase'))) return;
      r = await tryGit(repo, auto);
    }
    if (r.ok) { const kept = (await stashTop()) !== before; await refresh(); setStatus(kept ? keptMsg() : /^Current branch .* is up to date/m.test(r.out) ? t('이미 {onto} 위에 있어 rebase할 것이 없습니다.', { onto }) : t('{onto} 위로 rebase 완료', { onto }), kept); return; }
    tell(repo)(failText('rebase', r.err), true);
    await refresh();
  };
  // 로컬 브랜치 삭제: 병합 안 됐으면 강제 삭제 다시 묻기
  const doDeleteLocal = async (name: string) => {
    if (!(await askOk(t("로컬 branch '{name}' 을(를) 삭제할까요?\n\ngit branch -d {name}", { name })))) return;
    const r = await tryGit(repo, ['branch', '-d', name]);
    const it = rail.local.find((l) => l.name === name), left = (done: string) => (it?.upstream && !it.track.gone ? t('{done}. 원격의 {upstream} 은(는) 그대로 있습니다.', { done, upstream: it.upstream }) : done); // 지도와 목록에 원격 것이 남아 지워지지 않은 줄 알지 않게
    if (r.ok) return done(left(t('branch {name} 삭제', { name })));
    if (!/not fully merged/.test(r.err)) return setStatus(t('branch 삭제 실패: {err}', { err: r.err }), true);
    const lost = await lostBy(repo, [name]), forced = t('branch {name} 강제 삭제', { name });
    if (await askOk([t("'{name}' 에 merge되지 않은 commit이 있습니다. 강제로 삭제할까요?", { name }), lost.text, `git branch -D ${name}`].filter(Boolean).join('\n\n')))
      await exec(['branch', '-D', name], lost.n && it?.upstream && !it.track.gone ? t('{done}. 원격의 {upstream} 에는 push한 commit까지만 있습니다.', { done: forced, upstream: it.upstream }) : left(forced));
  };

  // 이름을 바꿔도 원격 branch 의 이름은 그대로임을 함께 알림
  const renamed = (old: string, to: string) => {
    const up = rail.local.find((l) => l.name === old), done = t('{old} → {new} 이름 변경', { old, new: to });
    return up?.upstream && !up.track.gone ? t('{done}. 원격 branch의 이름은 {upstream} 그대로입니다.', { done, upstream: up.upstream }) : done;
  };

  // 브랜치 우클릭 메뉴 (SourceTree 기준)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  // 변경사항 파일 우클릭 메뉴 (SourceTree 메뉴에서 핵심만)
  const call = (cmd: string, what: string, args: Record<string, string>) =>
    invoke(cmd, { repo, ...args }).then(() => true, (err) => { setStatus(t('{what} 실패: {err}', { what, err: String(err) }), true); return false; });
  // 코드 뷰에서 고른 줄이나 hunk 만 stage(staged = false) 또는 unstage. 패치는 Rust 가 git diff 원본에서 만듦
  // drop: stage 하지 않은 쪽에서 고른 줄의 변경을 작업 폴더에서 폐기 (되돌릴 수 없어 먼저 물음)
  const picking = useRef(false); // 도는 중: 버튼을 거듭 누르면 둘째 호출은 이미 바뀐 내용에 대고 실패함
  const pickLines = async (file: string, staged: boolean, picked: number[], rows: DRow[], drop = false) => {
    if (picking.current) return;
    picking.current = true;
    if (drop && !(await askOk(t("'{path}' 에서 고른 줄 {n}개의 변경을 폐기할까요?\n되돌릴 수 없습니다.", { path: file, n: picked.length })))) { picking.current = false; return; }
    // 화면에서 본 글자: 그사이 내용이 바뀌었으면 Rust 가 거부함
    const total = rows.length, seen = picked.map((i) => (rows[i].t === 'add' ? '+' : '-') + rows[i].s);
    invoke(drop ? 'discard_lines' : 'stage_lines', drop ? { repo, file, picked, total, seen } : { repo, file, staged, picked, total, seen })
      .catch((err) => setStatus(t('{what} 실패: {err}', { what: drop ? t('폐기') : staged ? t('unstage') : t('stage'), err: String(err) }), true))
      .then(loadChanges)
      .finally(() => { picking.current = false; });
  };
  const copy = (text: string, okMsg: string) => navigator.clipboard.writeText(text).then(() => setStatus(okMsg), () => setStatus(t('복사 실패'), true));
  // 같은 파일이 두 번 들어오면(일부만 stage 된 파일) 앞의 것 하나만
  // 폐기, 삭제 전에 한 번 더 묻는 모달. 답을 기다렸다가 true(실행) 또는 false(취소)
  const [ask, setAsk] = useState<{ title: string; text: string; files: string[]; label: string; done: (ok: boolean) => void } | null>(null);
  const askDanger = (title: string, text: string, files: string[], label: string) => new Promise<boolean>((done) => {
    (document.activeElement as HTMLElement | null)?.blur(); // 눌렀던 버튼에 남은 포커스로 Enter 가 그 버튼을 다시 누르지 않게
    setAsk({ title, text, files, label, done });
  });
  const answer = (ok: boolean) => { ask?.done(ok); setAsk(null); };
  const byFile = (es: Entry[]) => { const seen = new Set<string>(); return es.filter((x) => !seen.has(x.file) && seen.add(x.file)); };
  // 바로가기 폴더(junction) 안의 새 파일: 경로를 주고 지우면 git 도 링크를 따라가 원본을 지움
  const behindLink = async (es: Entry[]) => new Set(await invoke<string[]>('behind_link', { repo, files: es.filter((x) => x.untracked).map((x) => x.file) }));
  const subsNow = async () => parseSubs((await gitHere(['status', '--porcelain=v2', '-z', '-uno', '--ignore-submodules=none'], true)) ?? '');
  // 폐기 실행 (묻는 것은 부른 쪽이): 추적 파일은 마지막 commit 상태로(stage 포함), 새 파일은 디스크에서 삭제 (폐기 창, 여러 파일 메뉴, 심플 변경 창 공통)
  const discardRun = async (es: Entry[]) => {
    // 안에 다른 git 저장소가 있는 새 폴더('이름/' 으로 나옴)는 git clean 이 지우지 않고도 성공으로 끝냄: 빼고 따로 알림
    const kept = es.filter(nested).map((x) => x.file);
    const brandNew = new Set(goneOnDiscard(es, changes?.staged ?? []).filter((x) => x.untracked)); // 추적을 중지한 파일(D 와 ? 두 줄)은 새 파일이 아님: 지우지 않고 되돌림
    const far = await behindLink([...brandNew]);
    const untracked = [...brandNew].map((x) => x.file).filter((f) => !far.has(f));
    // 마지막 commit 에 없는 파일의 충돌(DU, UA, DD)은 git restore 가 거부하고 다른 파일까지 되돌리지 않음: 빼고 따로 알림
    const stuck = es.filter((x) => ['DU', 'UA', 'DD'].includes(x.xy ?? '')).map((x) => x.file);
    let tracked = es.filter((x) => !brandNew.has(x) && !nested(x) && !stuck.includes(x.file)).map((x) => x.file);
    // 그 자리에 고르지 않은 새 파일(또는 폴더)이 생긴 것은 되돌리면 그 새 파일이 말없이 지워짐: 빼고 따로 알림
    const chosen = new Set([...tracked, ...untracked]);
    const way = inWay(withFrom(tracked, changes?.staged ?? []), [...(changes?.staged ?? []), ...(changes?.unstaged ?? [])].filter((e) => e.code !== 'D' && !chosen.has(e.file)).map((e) => e.file));
    let blocked: string[] = [];
    if (way.stuck.size) {
      const from = new Map((changes?.staged ?? []).map((e) => [e.file, e.from])); // 파일마다 만들지 않게 한 번만 (파일이 많으면 화면이 멈춤)
      blocked = tracked.filter((f) => way.stuck.has(f) || way.stuck.has(from.get(f) ?? ''));
      const out = new Set(blocked);
      tracked = tracked.filter((f) => !out.has(f));
    }
    setStatus(t('{cmd} 중...', { cmd: 'restore' }));
    if (tracked.length) {
      // 이름 바꾼 파일의 옛 경로에 그사이 새 파일을 만들어 두었으면: 그 내용을 덮어쓰지 않게 index 만 되돌림 (옛 파일의 '수정'으로 남음)
      const fresh = new Set((changes?.unstaged ?? []).filter((e) => e.untracked).map((e) => e.file));
      const paths = withFrom(tracked, changes?.staged ?? []);
      const keep = paths.filter((p) => fresh.has(p) && !tracked.includes(p) && !untracked.includes(p)); // 그 새 파일까지 폐기하라고 골랐으면 남기지 않음
      let r = await tryGit(repo, ['restore', '--source=HEAD', '--staged', '--worktree', '--', ...paths.filter((p) => !keep.includes(p))]);
      if (r.ok && keep.length) r = await tryGit(repo, ['reset', '-q', '--', ...keep]);
      // 대소문자만 바꾼 이름 변경: git 이 옛 이름을 쓴 뒤 새 이름을 지우면 Windows 에서는 방금 쓴 파일이 지워짐. 지워진 것을 index 에서 다시 꺼냄
      const twins = caseTwins(paths);
      if (r.ok && twins.size) {
        // 경로를 넘기지 않고 골라냄 (ls-files 는 긴 경로 목록을 나눠 받지 못함)
        const back = ((await gitHere(['ls-files', '-d', '-z'])) ?? '').split('\0').filter((f) => twins.has(f));
        if (back.length && (await gitHere(['restore', '--', ...back])) === null) { await refresh({ auto: true }); return false; }
      }
      // commit 이 없는 저장소: 되돌릴 commit 이 없으므로 stage 를 풀고 새 파일로 지움
      if (!r.ok && /could not resolve 'HEAD'/.test(r.err) && (await gitHere(['reset', '-q', '--', ...tracked])) !== null) untracked.push(...tracked);
      else if (!r.ok) { setStatus(t('{cmd} 실패: {err}', { cmd: 'git restore', err: r.err }), true); await refresh({ auto: true }); return false; }
    }
    if (untracked.length && (await gitHere(['clean', '-f', '--', ...untracked])) === null) { await refresh({ auto: true }); return false; }
    // 폐기해도 남는 것: 안쪽이 바뀐 submodule(git restore 는 그 안의 파일을 건드리지 않음), git 이 늘 '수정됨'으로 보는 파일, 대소문자만 다른 짝.
    // 경로를 넘기지 않고 받아 거름: 짝은 폐기하지 않은 경로이고, 긴 경로 목록은 diff 에 넘기지 못함. --raw -z 는 ":옛모드 새모드 … 상태\0경로\0"
    const raw = tracked.length ? ((await gitHere(['diff', '--raw', '-z', '--no-renames', 'HEAD'], true)) ?? '').split('\0') : [];
    const picked = new Set(tracked), lower = new Map(tracked.map((f) => [f.toLowerCase(), f]));
    const inner: string[] = [], same: string[] = [], twins = new Set<string>();
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const f = raw[i + 1], twin = lower.get(f.toLowerCase());
      if (twin !== undefined && twin !== f) twins.add(twin).add(f);
      else if (picked.has(f)) (/^:(160000|\d+ 160000) /.test(raw[i]) ? inner : same).push(f);
    }
    await done(t('변경 {n}개 폐기', { n: es.length - stuck.length - inner.length - same.length - kept.length - far.size - blocked.length }));
    const left: string[] = []; // 폐기하지 못한 까닭들. 알림 창은 하나라 함께 적음
    if (kept.length) left.push(`${t('안에 다른 git 저장소가 있는 폴더는 폐기하지 않았습니다. 필요 없으면 탐색기에서 지우세요.')}\n\n${list(kept)}`);
    if (far.size) left.push(`${t('다른 폴더로 이어진 바로가기 폴더(junction) 안의 파일은 폐기하면 원본이 지워져 그대로 두었습니다. 변경 목록에서 빼려면 .gitignore에 그 폴더를 적으세요.')}\n\n${list([...far])}`);
    const subs = inner.length ? await subsNow() : null, moved = inner.filter((f) => subs?.get(f) === false), dirty = inner.filter((f) => !moved.includes(f));
    if (dirty.length) left.push(`${t('submodule 안의 변경은 여기서 폐기할 수 없습니다. 그 폴더를 저장소로 열어 폐기하세요.')}\n\n${list(dirty)}`);
    if (moved.length) left.push(`${t('submodule 폴더가 이 저장소에 적힌 것과 다른 commit에 있습니다. 적힌 commit으로 맞추려면 터미널에서 git submodule update 를 실행하세요.')}\n\n${list(moved)}`);
    if (same.length) left.push(`${t('폐기해도 변경으로 남는 파일이 있습니다. 파일은 마지막 commit의 내용으로 돌아갔지만, .gitattributes의 줄바꿈이나 LFS 설정이 commit된 내용과 맞지 않으면 git이 늘 변경으로 봅니다. 그런 파일은 stage해서 commit하면 사라집니다.')}\n\n${list(same)}`);
    if (twins.size) left.push(`${t('저장소에 대소문자만 다른 두 파일이 함께 들어 있습니다. Windows는 둘을 한 파일로 다루어 한쪽이 늘 변경으로 보입니다. 한쪽을 저장소에서 빼거나(파일 메뉴의 추적 중지) 다른 운영체제에서 이름을 바꾼 commit이 필요합니다.')}\n\n${list([...twins])}`);
    if (blocked.length) left.push(`${t('그 자리에 새 파일이 있어 폐기하지 않은 것이 있습니다. 새 파일을 옮기거나 함께 고른 뒤 다시 하세요.')}\n\n${list(way.by)}`);
    if (stuck.length) left.push(`${t('충돌 파일 {n}개는 폐기하지 못했습니다 (마지막 commit에 없는 파일의 충돌). 파일 메뉴의 충돌 해결에서 고르거나, 멈춘 작업을 취소하세요.', { n: stuck.length })}\n\n${list(stuck)}`);
    if (left.length) setStatus(t('{what} 실패: {err}', { what: t('폐기'), err: left.join('\n\n') }), true);
    return true;
  };
  // 멈춘 작업이 넣은 파일을 폐기하면 충돌이 풀린 것이 되어 그 변경이 빠진 채 이어짐: 확인 창에 함께 적음
  const discardNote = (es: Entry[]) => {
    const inOp = es.some((x) => changes?.conflicts.includes(x.file) || (stopped && changes?.staged.some((s) => s.file === x.file)));
    return !inOp ? '' : `\n${stopped ? t('{op} 이(가) 멈춰 있는 동안 폐기하면 그 파일에 들어오던 변경이 빠진 채로 이어집니다 (충돌 파일은 해결한 것으로 처리됨). 작업을 통째로 그만두려면 화면 위쪽 띠의 취소를 쓰세요.', { op: stopped })
      : t('충돌 파일을 폐기하면 꺼내던 stash의 변경이 그 파일에 남지 않습니다. stash 목록의 것은 그대로 있습니다.')}`;
  };
  const discardFiles = async (all: Entry[]) => {
    const es = byFile(all);
    const n = es.length;
    const [far, subs] = await Promise.all([behindLink(es), subsNow()]);
    if (n && es.every((x) => nested(x) || far.has(x.file) || (subs.has(x.file) && !changes?.staged.some((s) => s.file === x.file)))) { await discardRun(es); return; } // 폐기할 수 있는 것이 없음: 되돌릴 수 없다고 묻지 않고 까닭만 알림
    const gone = goneOnDiscard(es, changes?.staged ?? []).filter((x) => !far.has(x.file)).length;
    if (!n || !(await askDanger(t('변경 폐기'), t('변경 {n}개를 폐기할까요? 되돌릴 수 없습니다.', { n }) + (gone ? '\n' + t('새 파일 {n}개는 디스크에서 삭제됩니다.', { n: gone }) : '') + discardNote(es), es.map((x) => x.file), t('폐기')))) return;
    await discardRun(es);
  };
  // 파일 삭제: 디스크에서 지움 (추적 파일은 삭제 변경으로 남음). 이미 지워진 파일은 건너뜀
  const deleteFiles = async (all: Entry[]) => {
    const es = byFile(all.filter((x) => x.code !== 'D'));
    if (!es.length) return setStatus(t('삭제할 파일이 없습니다'));
    const [far, subs] = await Promise.all([behindLink(es), subsNow()]);
    const stuck = es.filter((x) => nested(x) || far.has(x.file) || subs.has(x.file)); // 하나라도 있으면 아무것도 지우지 않음: 되돌릴 수 없다고 묻지 않고, 막힐 것만 넘겨 까닭을 알림
    const files = (stuck.length ? stuck : es).map((x) => x.file), n = files.length;
    if (!stuck.length && !(await askDanger(t('파일 삭제'), t('파일 {n}개를 디스크에서 삭제할까요? 되돌릴 수 없습니다.', { n }), files, t('삭제')))) return;
    try { await invoke('delete_files', { repo, files }); await done(t('파일 {n}개 삭제', { n })); }
    catch (err) { setStatus(t('{what} 실패: {err}', { what: t('파일 삭제'), err: String(err) }), true); await refresh(); }
  };
  // .gitignore 에 여러 줄 추가 (여러 파일 메뉴, 심플 변경 창 공통)
  const ignoreAll = async (patterns: string[]) => {
    if (!(await askOk(t('.gitignore 에 {n}줄 추가할까요?\n\n{list}', { n: patterns.length, list: list(patterns) })))) return;
    for (const pattern of patterns) if (!(await call('add_gitignore', t('무시'), { pattern }))) return done('');
    await done(t('.gitignore 에 {n}줄 추가', { n: patterns.length }));
  };
  // 고른 파일만 stash (새 파일 포함). 그 파일의 stage 한 변경과 안 한 변경이 함께 들어감
  // 이름을 바꿔 stage 한 파일은 옛 경로도 함께 넘김 (안 그러면 옛 이름의 삭제가 stage 된 채 남음)
  const stashFiles = async (picked: Entry[]) => {
    const es = picked.filter((x) => !nested(x)); // git 은 담지 않으면서 빈 stash 를 만듦
    if (!es.length) return setStatus(t('안에 다른 git 저장소가 있는 폴더는 stash에 담을 수 없습니다.'), true);
    // 메뉴를 열어 둔 사이 변경이 더 생겼을 수 있어 지금의 목록과 견줌: 고르지 않은 것까지 들어가지 않게
    const { staged = [], unstaged = [] } = changesNow.current ?? {}, files = byFile(es).map((x) => x.file), chosen = new Set(files);
    const all = [...staged, ...unstaged].every((x) => nested(x) || chosen.has(x.file));
    const far = all ? new Set<string>() : await behindLink(es); // 모두 담을 때는 git 이 링크만 치우고 원본을 남김
    if (far.size) return setStatus(`${t('다른 폴더로 이어진 바로가기 폴더(junction) 안의 파일은 골라서 stash에 담을 수 없습니다. 담으면 원본이 지워집니다.')}\n\n${list([...far])}`, true);
    return exec(['stash', 'push', '-u', ...(all ? [] : ['--', ...withFrom(files, staged)])], t('stash 저장')); // 모두 골랐으면 경로 없이 (파일이 많아도 됨)
  };
  // 여러 파일 선택 메뉴: 선택 전체에 할 수 있는 것만 (열기, 탐색기, 충돌 해결, 기록은 한 파일 전용)
  const onFilesMenu = (ev: Pt, es: Entry[], staged: boolean) => {
    const fs = es.map((x) => x.file);
    const n = fs.length;
    const untracked = es.filter((x) => x.untracked).map((x) => x.file);
    const tracked = es.filter((x) => !x.untracked).map((x) => x.file);
    const exts = new Set(es.map((x) => extName(x.file)));
    const oneExt = exts.size === 1 ? [...exts][0] : '';
    const items: MenuItem[] = [
      staged
        ? { label: t('unstage ({n}개)', { n }), onClick: () => exec(unstageArgs(fs, changes?.staged ?? []), t('{n}개 unstage', { n })) }
        : { label: t('stage ({n}개)', { n }), onClick: () => stage(fs, t('{n}개 stage', { n })) },
      { sep: true },
      { label: t('경로 복사 ({n}개)', { n }), onClick: () => copy(fs.join('\n'), t('경로 {n}개 복사됨', { n })) },
      { label: t('stash ({n}개)', { n }), disabled: !!stashWhy, title: stashWhy || undefined, onClick: () => stashFiles(es) },
      { sep: true },
      { label: t('변경 폐기 ({n}개)', { n }), danger: true, onClick: () => discardFiles(es) },
      { label: t('파일 삭제 ({n}개)', { n }), danger: true, disabled: es.every((x) => x.code === 'D'), title: es.every((x) => x.code === 'D') ? t('삭제된 파일입니다') : undefined, onClick: () => deleteFiles(es) },
      ...(untracked.length === n ? [{ label: t('무시'), sub: [
        { label: t('선택한 파일 {n}개', { n }), onClick: () => ignoreAll(fs.map((f) => '/' + ignoreEsc(f))) },
        ...(oneExt ? [{ label: t('같은 확장자 전체  (*.{ext})', { ext: oneExt }), onClick: () => ignoreAll(['*.' + ignoreEsc(oneExt)]) }] : []),
      ] } as MenuItem] : []),
      ...(tracked.length === n && es.every((x) => !/[UD]/.test(x.code) && headPath(changes?.staged ?? [], x)) ? [{ label: t('추적 중지 ({n}개, 파일은 남김)', { n }), onClick: async () => {
        if (await askOk(t('파일 {n}개의 추적을 중지할까요?\n파일은 그대로 남고 저장소에서만 빠집니다. commit하면 다른 사람에게는 삭제로 보입니다.\n\n{list}', { n, list: list(fs) }))) exec(['rm', '--cached', '--', ...fs], t('{n}개 추적 중지', { n }));
      } } as MenuItem] : []),
    ];
    setMenu({ x: ev.clientX, y: ev.clientY, items });
  };
  // 충돌 파일을 한쪽 내용으로 정하고 stage (두 화면의 파일 메뉴 공통). 충돌 파일이 아니면 빈 목록
  const resolveMenu = (f: string): MenuItem[] => {
    const xy = changes?.unstaged.find((e) => e.file === f)?.xy;
    if (!xy) return [];
    const solved = t('{file} 충돌 해결', { file: f.slice(f.lastIndexOf('/') + 1) });
    // 한쪽에서 지운 충돌(UD, DU 등)은 그쪽에 내용이 없음 (checkout 이 거부): 그쪽을 고르면 파일을 지우는 것으로 해결
    const has = { ours: ['AU', 'UD', 'AA', 'UU'].includes(xy), theirs: ['UA', 'DU', 'AA', 'UU'].includes(xy) };
    const pick = (side: 'ours' | 'theirs', label: string): MenuItem => ({ label, onClick: async () => {
      if (has[side]) {
        // submodule 은 checkout --ours, --theirs 가 아무것도 하지 않고 성공함: 고른 쪽의 commit 을 index 에 바로 적음
        const sub = new RegExp(`^160000 (\\w+) ${side === 'ours' ? 2 : 3}\t`, 'm').exec((await gitHere(['ls-files', '-u', '--', f], true)) ?? '')?.[1];
        const cmd = sub ? ['update-index', '--cacheinfo', `160000,${sub},${f}`] : ['checkout', `--${side}`, '--', f];
        // 바이너리는 어차피 한쪽 전체를 고르는 것이라 알리지 않음
        const text = has.ours && has.theirs && !sub && !(await gitHere(['diff', '--numstat', `:2:${f}`, `:3:${f}`], true))?.startsWith('-');
        const whole = text ? `\n\n${t("파일 전체가 고른 쪽의 내용이 됩니다. 충돌하지 않은 곳에 들어온 반대쪽 변경도 이 파일에서 빠집니다. 충돌한 곳만 고르려면 취소하고 '구간별로 고르기' 를 쓰세요.")}` : '';
        if (!(await askOk(`${t("'{path}' 의 충돌을 아래 내용으로 정하고 stage할까요?", { path: f })}\n${label}${whole}\n\ngit ${cmd.join(' ')}`))) return;
        if (!sub) { if (await exec(cmd, label)) await exec(['add', '--', f], solved); return; }
        if (await exec(cmd, solved) && (await gitHere(['diff', '--name-only', '--', f], true))?.trim()) setStatus(t('충돌은 해결했지만 submodule 폴더는 아직 고른 commit이 아닙니다. 터미널에서 git submodule update 를 실행하세요.'));
      } else if (await askOk(`${t("'{path}' 은(는) 고른 쪽에 없는 파일입니다. 파일을 지우는 것으로 충돌을 해결할까요?", { path: f })}\n${label}\n\ngit rm --cached -- ${f}`)) {
        if (!(await exec(['rm', '--cached', '--', f], solved))) return;
        await invoke('delete_files', { repo, files: [f] }).catch(() => {}); // index 에서 뺀 뒤 작업 폴더에 남은 파일도 지움 (이미 없으면 넘어감)
        await refresh({ auto: true });
      }
    } });
    // 충돌 표시가 파일 안에 있는 것은 양쪽에 내용이 있을 때뿐
    const each: MenuItem = { label: t('구간별로 고르기…'), disabled: !(has.ours && has.theirs), title: has.ours && has.theirs ? undefined : t('양쪽에 다 있는 파일이 아니라서 고를 구간이 없습니다'), onClick: () => setConflictFile(f) };
    const { ours, theirs } = sideNames(sides), a = pick('ours', ours), b = pick('theirs', theirs);
    return [{ label: t('충돌 해결'), sub: [each, ...(mineLast(sides) ? [b, a] : [a, b])] }]; // 내 것이 먼저
  };
  // 그 commit 때의 내용으로 작업 폴더의 파일을 되돌림
  const fileBack = async (hash: string, file: string) => {
    const h = hash.slice(0, 10);
    const way = inWay([file], [...(changes?.staged ?? []), ...(changes?.unstaged ?? [])].filter((e) => e.code !== 'D').map((e) => e.file));
    if (way.by.length) return setStatus(t('{cmd} 실패: {err}', { cmd: 'git checkout', err: `${t('그 자리에 새 파일이 있어 되돌리지 않았습니다. 새 파일을 옮긴 뒤 다시 하세요.')}\n\n${list(way.by)}` }), true);
    if (!(await askOk(t("작업 폴더의 '{path}' 을(를) commit {hash} 의 내용으로 되돌릴까요?\n\n이 파일의 commit하지 않은 변경은 사라지고, 되돌린 내용은 stage됩니다.\n\ngit checkout {hash} -- {path}", { path: file, hash: h })))) return;
    let r = await tryGit(repo, ['checkout', hash, '--', file]);
    // 그 commit 이 지운 파일은 그 commit 안에 없음: 지우기 직전(부모 commit)의 내용으로 되살릴지 물음
    if (!r.ok && /pathspec .* did not match/.test(r.err)) {
      if (!(await askOk(t("commit {hash} 은(는) 이 파일을 지운 commit이라 그 안에 파일이 없습니다.\n지우기 직전의 내용으로 되살릴까요?\n\ngit checkout {hash}^ -- {path}", { path: file, hash: h })))) return;
      r = await tryGit(repo, ['checkout', `${hash}^`, '--', file]);
    }
    if (r.ok) setStatus(t('{file} 되돌림', { file: file.slice(file.lastIndexOf('/') + 1) }));
    else setStatus(t('{cmd} 실패: {err}', { cmd: 'git checkout', err: r.err }), true);
    await refresh({ auto: true });
  };
  // commit 상세의 파일 우클릭 메뉴 (히스토리의 상세 패널과 섬 지도의 commit 패널이 함께 씀)
  const commitFileMenu = (hash: string) => (ev: Pt, file: string, from?: string) => setMenu({ x: ev.clientX, y: ev.clientY, items: [
    { label: t('blame'), onClick: () => setBlame({ file, rev: hash }) },
    { label: t('이 파일 기록 보기'), onClick: () => showFileLog(file) },
    { label: t('이 commit의 내용으로 파일 되돌리기…'), onClick: () => fileBack(hash, file) },
    ...(from ? [{ label: t('옛 이름의 파일 되살리기…'), onClick: () => fileBack(hash, from) }] : []),
    { label: t('경로 복사'), onClick: () => copy(file, t('경로 복사됨: {path}', { path: file })) },
  ] });
  const onFileMenu = (ev: Pt, es: Entry[], staged: boolean) => {
    if (es.length > 1) return onFilesMenu(ev, es, staged);
    const e = es[0];
    const f = e.file;
    const slash = f.lastIndexOf('/');
    const dir = slash > 0 ? f.slice(0, slash) : '';
    const base = f.slice(slash + 1);
    const ext = extName(f), goneMsg = e.code === 'D' || e.xy === 'DD' ? t('삭제된 파일입니다') : undefined; // DD: 양쪽이 서로 다른 이름으로 바꾼 파일의 옛 이름
    const old = headPath(changes?.staged ?? [], e), newMsg = old ? undefined : t('아직 commit된 적이 없는 파일입니다');
    const ignore = async (pattern: string) => { if (await askOk(t('.gitignore 에 추가할까요?\n\n{pattern}', { pattern }))) call('add_gitignore', t('무시'), { pattern }).then((ok) => { if (ok) done(t('.gitignore 에 {pattern} 추가', { pattern })); }); };
    const items: MenuItem[] = [
      staged
        ? { label: t('unstage'), onClick: () => exec(unstageArgs([f], changes?.staged ?? []), t('{file} unstage', { file: base })) }
        : { label: t('stage'), onClick: () => stage([f], t('{file} stage', { file: base })) },
      ...resolveMenu(f),
      { sep: true },
      { label: t('열기'), disabled: !!goneMsg, title: goneMsg, onClick: () => call('open_path', t('열기'), { rel: f }) },
      { label: t('탐색기에서 보기'), onClick: () => call('reveal_path', t('탐색기에서 보기'), { rel: f }) },
      { label: t('경로 복사'), onClick: () => copy(f, t('경로 복사됨: {path}', { path: f })) },
      { label: t('stash'), disabled: !!stashWhy, title: stashWhy || undefined, onClick: () => stashFiles([e]) },
      { sep: true },
      { label: t('변경 폐기'), danger: true, onClick: () => discardFiles([e]) },
      { label: t('파일 삭제'), danger: true, disabled: !!goneMsg, title: goneMsg, onClick: () => deleteFiles([e]) },
      ...(e.untracked ? [{ label: t('무시'), sub: [
        { label: t('이 파일만  (/{path})', { path: f }), onClick: () => ignore('/' + ignoreEsc(f)) },
        ...(ext ? [{ label: t('같은 확장자 전체  (*.{ext})', { ext }), onClick: () => ignore('*.' + ignoreEsc(ext)) }] : []),
        ...(dir ? [{ label: t('폴더 전체  (/{dir}/)', { dir }), onClick: () => ignore('/' + ignoreEsc(dir) + '/') }] : []),
      ] } as MenuItem] : []),
      // 충돌 파일은 뺌: git 은 그 파일을 지우는 것으로 충돌을 해결해 버림. 지운 파일도 뺌: 남길 파일이 없고, stage 된 삭제(이미 추적을 중지한 파일)는 git 이 거부함
      ...(!e.untracked && old && !/[UD]/.test(e.code) ? [{ label: t('추적 중지 (파일은 남김)'), onClick: async () => {
        if (await askOk(t("'{path}' 의 추적을 중지할까요?\n\n파일은 그대로 남고 저장소에서만 빠집니다. commit하면 다른 사람에게는 삭제로 보입니다. 다시 생기지 않게 하려면 .gitignore 에도 추가하세요.\n\ngit rm --cached -- {path}", { path: f }))) exec(['rm', '--cached', '--', f], t('{file} 추적 중지', { file: base }));
      } } as MenuItem] : []),
      { sep: true },
      { label: t('이 파일 기록 보기'), disabled: !old, title: newMsg, onClick: () => { setSheet(null); showFileLog(old); } },
      { label: t('blame'), disabled: !old || !!goneMsg, title: goneMsg ?? newMsg, onClick: () => setBlame({ file: f, rev: '' }) },
    ];
    setMenu({ x: ev.clientX, y: ev.clientY, items });
  };

  // HEAD 가 분리된 채 만든 commit 은 다른 곳으로 전환하면 어느 branch 에도 남지 않음 (git 은 경고만 찍고 전환함): 전환 전에 물음
  // 어느 branch, tag, 원격 branch 에서도 닿지 않는 commit 이 HEAD 에 있는지 봄
  // to: 옮겨 갈 commit (그쪽에서 지금 commit 에 닿으면 잃는 것이 없으므로 묻지 않음)
  const orphanOk = async (to?: string) => {
    if (branch || op) return true;
    const lost = (await gitHere(['log', '-1', '--format=%h', 'HEAD', '--not', '--branches', '--tags', '--remotes', ...(to ? ['--end-of-options', to] : [])], true))?.trim();
    return !lost || await askOk(t('지금 HEAD 는 어느 branch 에도 속하지 않은 commit({hash})에 있습니다. 다른 곳으로 전환하면 이 commit은 reflog 에서만 찾을 수 있습니다.\n남기려면 취소한 뒤 branch 창에서 이 자리에 새 branch를 만드세요.\n\n그래도 전환할까요?', { hash: lost }));
  };
  // 원격 branch 에 맞는 로컬 branch: 이름이 같은 것. 그것이 다른 원격 branch 를 추적하면 이 원격 branch 를 추적하는 것을 먼저 (같은 이름의 로컬 branch 를 또 만들 수는 없음)
  // 이름이 같은 것이 없으면 없는 것으로 봄: origin/main 에서 갈라 만든 작업 branch 도 origin/main 을 추적하므로, 추적하는 것을 찾으면 main 이 아니라 그 branch 로 감
  const localOf = (r: string) => {
    const same = rail.local.find((l) => l.name === splitRemote(r).branch);
    return !same || !same.upstream || same.upstream === r ? same : rail.local.find((l) => l.upstream === r) ?? same;
  };
  // 로컬에 없는 원격 branch: 추적하는 로컬 branch 를 만들며 전환 (branch 메뉴와 commit 메뉴)
  const trackRemote = async (name: string) => {
    const rb = splitRemote(name).branch, as = fitCase(rb, rail.local.map((l) => l.name));
    if (!opBlocks() && await askOk(t("'{name}' 을(를) 추적하는 로컬 branch '{local}' 를 만들고 전환할까요?\n\ngit switch --track {name}", { name, local: as }) + carried) && await orphanOk()) switchTo(name, as === rb ? ['--track', name] : ['--create', as, '--track', name]);
  };
  const trackItem = (name: string): MenuItem => halt({ label: t('{name} checkout (로컬 branch 만들기)', { name }), onClick: () => trackRemote(name) });
  // 다른 worktree 에서 checkout 중인 branch 는 git 이 전환을 거부함: 메뉴에서 막고 까닭을 알림
  const awayOf = (n: string) => { const path = rail.local.find((l) => l.name === n)?.worktree; return path ? { disabled: true, title: t('다른 worktree 에서 checkout 중: {path}', { path }) } : {}; };
  const isDead = (n: string) => rail.worktrees.some((w) => w.prunable && w.branch === n), deadMsg = t('이 branch를 쓰던 worktree의 폴더가 없습니다. branch 목록에서 그 worktree의 기록을 먼저 정리하세요.');
  // 로컬 branch 를 지울 수 없는 까닭 (메뉴와 삭제 창). 다른 worktree 에서 쓰는 branch 는 git 이 거부함 (폴더가 없어진 worktree 의 것도 기록이 남아 있는 동안)
  const keepWhy = (n: string) => (n === branch ? t('현재 branch는 지울 수 없습니다. 먼저 다른 branch로 전환하세요.') : rebaseWhy(n) ?? (isDead(n) ? deadMsg : awayOf(n).title));
  // 여기서 rebase 하거나 bisect 를 시작한 branch: 끝날 때까지 git 이 삭제, 이름 변경, 새 worktree 를 거부함
  const rebaseWhy = (n: string) => (op === 'rebase' && rail.worktrees.some((w) => w.cur && w.branch === n) ? stoppedMsg : rail.worktrees.some((w) => w.cur && w.held === n) ? t('bisect를 시작한 branch입니다. 터미널에서 git bisect reset 으로 마친 뒤 할 수 있습니다.') : undefined);
  const cmpWith = (name: string) => (branch ? t('현재 branch와 {name} 비교', { name }) : t('HEAD와 {name} 비교', { name }));
  const noRemoteMsg = rail.names.length ? undefined : t('이 저장소에는 등록된 원격이 없습니다. 저장소 설정의 원격에서 추가하세요.'); // 주고받을 곳이 없어 항목이 꺼진 까닭
  // 지금 pull 할 수 없는 까닭 ('' = 할 수 있음)
  const pullWhy = curTrack?.track.gone ? t('원격 branch({upstream})가 삭제됨 — merge가 끝났다면 로컬 branch 정리 후보', { upstream: curTrack.upstream })
    : curTrack?.upstream ? stoppedMsg : !curTrack && !unbornMsg ? noBranchMsg ?? t('branch에 있을 때만 pull 할 수 있습니다') : noRemoteMsg ?? (curTrack ? t('추적 중인 원격 branch가 없습니다') : stoppedMsg);
  const pushWhy = curTrack ? noRemoteMsg ?? '' : unbornMsg ? t('아직 commit이 없습니다. 첫 commit을 만든 뒤에 push할 수 있습니다') : noBranchMsg ?? t('branch에 있을 때만 push 할 수 있습니다'); // 끝의 글은 branch 목록을 아직 읽지 못한 잠깐 동안만
  // lead: 메뉴 맨 위에 덧붙일 항목 (지도 우클릭의 cherry-pick, branch 전환 목록)
  const onBranchMenu = (e: Pt, kind: 'local' | 'remote' | 'tag' | 'worktree', name: string, lead: MenuItem[] = []) => {
    const openAway = (path: string): MenuItem[] => (path ? [{ label: t('worktree 열기 ({path})', { path }), onClick: () => { hopTo(path); } }] : []);
    const fetchItem = (remote: string) => ({ label: t('fetch {remote}', { remote }), onClick: () => fetchFrom(remote) });
    let items: MenuItem[];
    if (kind === 'local') {
      const it = rail.local.find((l) => l.name === name);
      const up = it?.upstream && !it.track.gone ? it.upstream : '';
      const goneUp = it?.upstream && it.track.gone ? t('원격 branch({upstream})가 삭제됨 — merge가 끝났다면 로컬 branch 정리 후보', { upstream: it.upstream }) : undefined;
      const isCur = name === branch;
      const away = !isCur && it?.worktree ? it.worktree : '';
      const dead = isDead(name);
      const r = up ? splitRemote(up) : null;
      // tag 와 이름이 같은 branch: 이름만 넘기면 git 이 tag 쪽을 고르므로(merge, rebase, 비교) refs/heads/ 로 가리킴
      const ref = tags.includes(name) ? `refs/heads/${name}` : name;
      const renameWhy = rebaseWhy(name) ?? (allTrees.some((w) => w.op === 'rebase' && w.branch === name) ? t('rebase나 bisect를 하는 중인 branch는 이름을 바꿀 수 없습니다. 그 작업을 마치거나 취소한 뒤 다시 하세요.') : undefined); // 다른 worktree 에서 rebase 중이어도 git 이 거부함
      const empty = isCur ? unbornMsg : undefined; // commit 이 없는 현재 branch: 섬 지도의 바다 메뉴에만 나옴
      const onIt = isCur ? t('이미 이 branch에 있습니다') : undefined, awayMsg = away ? t('다른 worktree 에서 checkout 중: {path}', { path: away }) : undefined;
      items = [
        // 다른 worktree 에서 checkout 중인 branch 는 여기서 checkout 할 수 없음 (git 이 거부): 그 worktree 를 여는 항목을 대신 냄
        ...openAway(away),
        halt({ label: t('checkout {name}', { name }), disabled: isCur || !!away, title: onIt ?? awayMsg, onClick: () => doSwitch(name) }),
        { label: t('{name} 에서 새 branch…', { name }), disabled: !!empty, title: empty, onClick: () => setDlg({ k: 'branch', tab: 'new', from: ref }) },
        // 이미 어느 worktree 에서 checkout 중인 branch 는 git 이 거부함 (현재 branch 포함)
        { label: t('{name} 을(를) 새 worktree 로 열기…', { name }), disabled: isCur || !!away || dead || !!rebaseWhy(name), title: dead ? deadMsg : onIt ?? rebaseWhy(name) ?? awayMsg, onClick: () => setDlg({ k: 'worktree', branch: name }) },
        halt({ label: t('현재 branch로 {name} merge', { name }), disabled: isCur || !branch, title: onIt ?? noBranchMsg, onClick: () => { if (!opBlocks()) setDlg({ k: 'merge', src: name }); } }),
        halt({ label: t('현재 branch를 {name} 위로 rebase…', { name }), disabled: isCur || !!noTipMsg, title: onIt ?? noTipMsg, onClick: () => doRebase(ref) }),
        { label: cmpWith(name), disabled: isCur || !!unbornMsg, title: onIt ?? unbornMsg, onClick: () => setCmp({ base: curRef, target: ref }) },
        { sep: true },
        online({ ...fetchItem(r?.remote ?? rail.names[0] ?? 'origin'), disabled: !!noRemoteMsg, title: noRemoteMsg }),
        online({ label: up ? t('pull {upstream} (추적됨)', { upstream: up }) : t('pull (추적 중인 원격 없음)'), disabled: !up || !isCur || !!pullWhy, title: up && !isCur ? t('현재 branch만 pull할 수 있습니다. 먼저 이 branch로 전환하세요.') : isCur ? pullWhy : goneUp, onClick: doPull }),
        online({ label: up ? t('{upstream}(으)로 push (추적됨)', { upstream: up }) : t('push (추적 중인 원격 없음)'), disabled: !up, title: goneUp, onClick: async () => { if (it?.track.behind) setPushFor(name); /* 반드시 거부됨: 까닭과 할 일은 push 창이 알림 */ else if (r && await askOk(t('{name} → {upstream}(으)로 push 할까요?\n\ngit push {remote} {name}:{branch}', { name, upstream: up, remote: r.remote, branch: r.branch }))) doPush(pushArgs(name, { kind: 'pick', remoteBranch: up }, r.remote, tags)); } }),
        online({ label: t('push…'), disabled: !!(noRemoteMsg ?? empty), title: noRemoteMsg ?? empty, onClick: () => openPush(name) }),
        { label: t('원격 branch 추적'), disabled: !!empty || (!rail.remote.length && !it?.upstream), title: noRemoteMsg ?? empty, sub: [
          ...rail.remote.map((rb): MenuItem => ({ label: rb === up ? `${rb}  ✓` : rb, disabled: rb === up, onClick: () => exec(['branch', '-u', rb, name], t('{name} → {upstream} 추적', { name, upstream: rb })) })),
          ...(it?.upstream ? [{ sep: true } as MenuItem, { label: t('추적 해제'), onClick: () => exec(['branch', '--unset-upstream', name], t('{name} 추적 해제', { name })) }] : []),
        ] },
        { sep: true },
        { label: t('{name} 이름 변경…', { name }), disabled: !!renameWhy, title: renameWhy, onClick: () => setDlg({ k: 'rename', name }) },
        { label: t('{name} 삭제', { name }), danger: true, disabled: !!keepWhy(name), title: keepWhy(name), onClick: () => doDeleteLocal(name) },
      ];
    } else if (kind === 'worktree') {
      // name = worktree 폴더 경로
      const w = rail.worktrees.find((x) => x.path === name);
      if (!w) return;
      const drop = async () => {
        // HEAD 가 분리된 worktree 에서 만든 commit 은 폴더와 함께 reflog 까지 지워져 찾을 길이 없음: 그 폴더에서 읽음 (화면의 head 는 낡았을 수 있음)
        const own = w.branch || w.prunable ? null : await tryGit(name, ['log', '--format=%h %s', 'HEAD', '--not', '--branches', '--remotes', '--tags']);
        const lost = own && (!own.ok || own.out.trim()) ? lostText(own) : null;
        const ask = lost
          ? [t("'{path}' worktree 를 제거할까요?\n그 폴더가 지워집니다.", { path: name }), lost.text, lost.n ? t('남기려면 취소하고 그 worktree 를 열어 branch를 만드세요.') : ''].filter(Boolean).join('\n\n')
          : t("'{path}' worktree 를 제거할까요?\n그 폴더가 지워집니다. branch와 commit은 그대로 남습니다.", { path: name });
        if (!(await askOk(`${ask}\n\ngit worktree remove ${name}`))) return;
        let r = await tryGit(repo, ['worktree', 'remove', name]);
        // commit 하지 않은 변경이나 추적하지 않는 파일이 있으면 git 이 거부함: 그래도 지울지 한 번 더 물음
        // submodule 이 들어 있으면 변경이 있는지 보지도 않고 거부함
        const sub = !r.ok && /containing submodules/.test(r.err);
        if (!r.ok && (sub || /use --force/.test(r.err))) {
          if (!(await askOk(`${sub ? t('이 worktree 에는 submodule 이 있어 강제로만 제거할 수 있습니다. commit하지 않은 변경과, submodule 안에서 만들고 push하지 않은 commit은 사라집니다. 제거할까요?') : t('이 worktree 에 commit하지 않은 변경이나 추적하지 않는 파일이 있습니다. 그래도 제거하면 그 내용은 사라집니다. 제거할까요?')}\n\ngit worktree remove --force ${name}`))) return;
          r = await tryGit(repo, ['worktree', 'remove', '--force', name]);
        }
        if (r.ok) setStatus(t('worktree 제거함'));
        else setStatus(t('{cmd} 실패: {err}', { cmd: 'git worktree remove', err: r.err }), true);
        await refresh({ auto: true });
      };
      items = [
        // worktree 화면에서는 지금 worktree 도 열 수 있음: 섬을 누른 것처럼 그 섬 지도로 들어감
        { label: t('worktree 열기'), disabled: (w.cur && !topNow.current) || w.prunable, title: w.prunable ? t('이 worktree의 폴더가 없습니다') : w.cur && !topNow.current ? t('지금 열려 있는 worktree입니다') : undefined, onClick: () => { if (w.cur) setTop(false); else hopTo(name); } },
        { label: t('탐색기에서 보기'), disabled: w.prunable, title: w.prunable ? t('이 worktree의 폴더가 없습니다') : undefined, onClick: () => { invoke('open_folder', { path: name }).catch((er) => setStatus(String(er), true)); } },
        { label: t('경로 복사'), onClick: () => copy(name, t('경로 복사됨: {path}', { path: name })) },
        { sep: true },
        ...(w.prunable ? [{ label: t('없는 worktree 기록 정리 (git worktree prune)'), onClick: async () => {
          const gone = rail.worktrees.filter((x) => x.prunable).map((x) => x.path);
          if (await askOk(`${t('폴더가 없어진 worktree 의 기록을 정리할까요?\n폴더를 지운 것이 아니라 옮겼다면 정리하지 말고, 옮긴 폴더를 이 앱에서 여세요. 정리하면 그 폴더에서 stage한 내용과 branch에 없는 commit을 잃습니다.')}\n\n${list(gone)}\n\ngit worktree prune`)) exec(['worktree', 'prune'], t('worktree 기록 정리함'));
        } } as MenuItem] : []),
        // 주 worktree 와 잠긴 worktree 는 git 이 제거를 거부하고, 지금 연 폴더는 여기서 지울 수 없음. 폴더가 없어진 것은 기록 정리로
        { label: t('worktree 제거…'), danger: true, disabled: w.main || w.cur || w.prunable || w.locked, title: w.main ? t('저장소의 원래 폴더라 제거할 수 없습니다') : w.cur ? t('지금 열려 있는 worktree입니다') : w.prunable ? t('이 worktree의 폴더가 없습니다') : w.locked ? t('잠겨 있는 worktree 라서 옮기거나 제거할 수 없습니다. 터미널에서 git worktree unlock <폴더> 로 잠금을 푼 뒤 다시 하세요.') : undefined, onClick: drop },
      ];
    } else if (kind === 'tag') {
      // tag 이름은 늘 refs/tags/<이름> 으로 넘김: branch 와 이름이 같거나 '-' 로 시작해도 다른 ref 나 옵션으로 읽히지 않게
      const ref = 'refs/tags/' + name;
      // 원격 이름: 등록된 원격들 (하나도 없으면 origin 으로 봄)
      const rs = rail.names.length ? rail.names : ['origin'];
      const pushTag = async (remote: string) => { if (await askOk(`${t('tag {name} 을(를) {remote} 에 push할까요?', { name, remote })}\n\ngit push ${remote} ${ref}`)) netExec('push', ['push', remote, ref], t('{target}(으)로 push 중…', { target: `${remote}/${name}` }), t('push 완료')); };
      const dropTag = async (remote: string) => { if (await askOk(`${t("원격 서버 {remote} 에서 tag '{name}' 을(를) 삭제할까요?\n다른 사람에게도 바로 반영됩니다.", { name, remote })}\n\ngit push ${remote} --delete ${ref}`)) netExec('push', ['push', remote, '--delete', ref], t('원격 서버에서 {name} 삭제 중…', { name: `tag ${name} (${remote})` }), t('원격 서버에서 {name} 삭제함', { name: `tag ${name} (${remote})` })); };
      const at = (h: string | null) => !!h && !!metaOf(h)?.refs.includes('tag: ' + name); // 이 tag 가 그 commit 에 붙어 있음
      const sel = pickedNow(), noSel = !sel || at(sel), onTag = !branch && at(headHash), odd = oddTag(name);
      items = [
        { label: t('{name} 에서 새 branch…', { name }), disabled: !!odd, title: odd, onClick: () => setDlg({ k: 'branch', tab: 'new', from: ref }) },
        halt({ label: t('{name} checkout (HEAD 분리)', { name }), disabled: onTag || !!odd, title: onTag ? t('이미 이 commit에 있습니다') : odd, onClick: async () => { if (!opBlocks() && await askOk(`${t('branch 가 아니라 tag {name} 을(를) checkout할까요? HEAD 가 분리됩니다.', { name })}\n\ngit switch --detach ${ref}`) && await orphanOk() && await switchTo(name, ['--detach', ref])) jumpTo('tag: ' + name); } }),
        { sep: true },
        { label: cmpWith(name), disabled: !!unbornMsg || !!odd, title: unbornMsg ?? odd, onClick: () => setCmp({ base: curRef, target: ref }) },
        // 멀리 떨어진 두 tag 는 한 화면에 없어 줄 우클릭으로는 견주기 어려움
        { label: t('선택한 commit과 비교'), disabled: noSel || !!odd, title: odd ?? (noSel ? t('먼저 비교할 다른 commit을 고르세요') : undefined), onClick: async () => { const h = await tagHash('tag: ' + name); if (h) await cmpPicked(sel!, h, ref); } },
        { sep: true },
        // 원격이 하나면 바로, 여럿이면 하위 메뉴에서 고름
        rs.length === 1 ? online({ label: t('{remote} 에 push', { remote: rs[0] }), disabled: !!noRemoteMsg, title: noRemoteMsg, onClick: () => pushTag(rs[0]) }) : online({ label: t('push'), sub: rs.map((r): MenuItem => ({ label: r, onClick: () => pushTag(r) })) }),
        { label: t('tag 이름 복사'), onClick: () => copy(name, t('tag 이름 복사됨: {name}', { name })) },
        { sep: true },
        { label: t('{name} 삭제', { name }), danger: true, onClick: async () => {
          // tag 에는 reflog 가 없어, 그 tag 에서만 닿는 commit 은 지우면 찾을 길이 없음 (HEAD 에서 닿는 것은 곧바로 잃지 않음). 읽지 못하면(commit 이 아닌 것의 tag 등) 덧붙이지 않음
          const own = await tryGit(repo, ['log', '--format=%h %s', `refs/tags/${name}`, '--not', `--exclude=${name}`, '--tags', '--branches', '--remotes', 'HEAD']);
          const lost = own.ok && own.out.trim() ? `\n\n${lostText(own).text}` : '';
          if (await askOk(`${t("tag '{name}' 을(를) 삭제할까요? 이 PC 의 tag 만 지워지고 원격 서버의 tag 는 그대로입니다.", { name })}${lost}\n\ngit tag -d ${name}`)) exec(['tag', '-d', '--', name], t('tag {name} 삭제', { name }));
        } },
        rs.length === 1 ? online({ label: t('{name} 삭제 (원격 서버)', { name }), danger: true, disabled: !!noRemoteMsg, title: noRemoteMsg, onClick: () => dropTag(rs[0]) }) : online({ label: t('{name} 삭제 (원격 서버)', { name }), danger: true, sub: rs.map((r): MenuItem => ({ label: r, danger: true, onClick: () => dropTag(r) })) }),
      ];
    } else {
      const { remote: rn, branch: rb } = splitRemote(name);
      const mine = localOf(name);
      items = [
        ...openAway(mine && mine.name !== branch ? mine.worktree : ''),
        mine ? halt({ label: t('checkout {name}', { name: mine.name }), disabled: mine.name === branch || !!mine.worktree, title: mine.name === branch ? t('이미 이 branch에 있습니다') : mine.worktree ? t('다른 worktree 에서 checkout 중: {path}', { path: mine.worktree }) : undefined, onClick: () => doSwitch(mine.name) }) : trackItem(name),
        { label: t('{name} 에서 새 branch…', { name }), onClick: () => setDlg({ k: 'branch', tab: 'new', from: name }) },
        halt({ label: t('현재 branch로 {name} merge', { name }), disabled: !branch, title: noBranchMsg, onClick: () => { if (!opBlocks()) setDlg({ k: 'merge', src: `refs/remotes/${name}` }); } }),
        halt({ label: t('현재 branch를 {name} 위로 rebase…', { name }), disabled: !!noTipMsg, title: noTipMsg, onClick: () => doRebase(name) }),
        { label: cmpWith(name), disabled: !!unbornMsg, title: unbornMsg, onClick: () => setCmp({ base: curRef, target: name }) },
        { sep: true },
        online(fetchItem(rn)),
        { sep: true },
        online({ label: t('{name} 삭제 (원격 서버)', { name }), danger: true, onClick: async () => { if (await askOk(t("원격 서버에서 '{name}' branch를 삭제할까요?\n다른 사람에게도 바로 반영되며 되돌리기 어렵습니다.\n\ngit push {remote} --delete {branch}", { name, remote: rn, branch: `refs/heads/${rb}` }))) netExec('push', ['push', rn, '--delete', `refs/heads/${rb}`], t('원격 서버에서 {name} 삭제 중…', { name }), t('원격 서버에서 {name} 삭제함', { name })); } }),
      ];
    }
    setMenu({ x: e.clientX, y: e.clientY, items: [...lead, ...items] });
  };
  // 섬 지도: 칸(commit)을 현재 branch 로 가져오는 항목
  const pickItem = (hash: string): MenuItem => picks({ label: t('이 commit을 cherry-pick'), disabled: hash === headHash || !branch || (metaOf(hash)?.parents ?? 0) > 1, title: (metaOf(hash)?.parents ?? 0) > 1 ? t('merge commit은 cherry-pick할 수 없습니다. 그 안에 든 commit을 하나씩 가져오세요.') : hash === headHash ? t('이미 이 commit에 있습니다') : noBranchMsg, onClick: async () => { const h = hash.slice(0, 10); if (!opBlocks() && await askOk(`${t('commit {hash} 의 변경을 현재 branch 위에 새 commit으로 가져올까요?', { hash: h })}\n\ngit cherry-pick ${h}`) && await stillOn('cherry-pick')) runOrStop('cherry-pick', [hash]); } });
  // 섬(branch)을 다른 로컬 branch 의 섬에 끌어다 놓음: 놓은 자리에 메뉴. 받는 쪽이 현재 branch 면 merge 창(그 commit 칸에서 끌기 시작했으면 cherry-pick 도),
  // 다른 branch 면 먼저 그 branch 로 전환(doSwitch 가 묻고, 전환을 그만두거나 실패하면 거기서 끝)한 뒤 merge 창. 멈춘 작업이 있으면 막음
  const onMapBranchDrop = (e: Pt, d: BranchDrop) => {
    const toCur = d.dst === branch;
    const merge = async () => {
      if (opBlocks()) return;
      if (!toCur && !(await doSwitch(d.dst))) return;
      setDlg({ k: 'merge', src: d.local ? d.src : `refs/remotes/${d.src}` });
    };
    const away = toCur ? '' : rail.local.find((l) => l.name === d.dst)?.worktree; // 다른 worktree 에서 checkout 중이면 여기서는 merge 할 수 없음: 그 worktree 를 여는 항목만
    setMenu({ x: e.clientX, y: e.clientY, items: away ? [{ label: t('{name}: 다른 worktree에서 쓰는 중이라 여기서 merge할 수 없음', { name: d.dst }), disabled: true, onClick: () => {} }, { label: t('worktree 열기 ({path})', { path: away }), onClick: () => { hopTo(away); } }] : [
      halt({ label: toCur ? t('현재 branch로 {name} merge', { name: d.src }) : t('{dst} checkout 후 {src} merge', { dst: d.dst, src: d.src }), onClick: () => { void merge(); } }),
      ...(toCur && d.hash ? [pickItem(d.hash)] : []),
    ] });
  };
  // 지도 우클릭: 섬 위면 그 칸의 commit 메뉴(하위 메뉴, 히스토리의 줄 메뉴와 같음)와 그 branch 의 메뉴. 그 밖에는 로컬 branch 로 전환하는 목록 + 현재 branch 의 메뉴 (HEAD 가 분리돼 있으면 전환 목록만)
  const onMapMenu = (e: Pt, ref?: MapRef) => {
    if (ref) {
      const items = commitItems(ref.hash);
      if (!ref.name) return setMenu({ x: e.clientX, y: e.clientY, items }); // 분리된 HEAD: branch 의 메뉴가 없음
      return onBranchMenu(e, ref.local ? 'local' : 'remote', ref.name, [{ label: `commit ${ref.hash.slice(0, 7)}`, sub: items }, { sep: true }]);
    }
    const sw: MenuItem = { label: t('checkout'), sub: rail.local.map((l) => halt({ label: l.name === branch ? `${l.name}  ✓` : l.name, ...(l.name === branch ? { disabled: true } : awayOf(l.name)), onClick: () => doSwitch(l.name) })) };
    if (!rail.local.length) return;
    if (branch) onBranchMenu(e, 'local', branch, [sw, { sep: true }]);
    else setMenu({ x: e.clientX, y: e.clientY, items: [sw] });
  };
  const doPull = async () => {
    if (opBlocks()) return;
    const upToDate = (upstream: string) => { const text = t('이미 최신입니다. {upstream} 에서 받을 commit이 없습니다.', { upstream }); setToast({ text, n: Date.now(), kind: 'pull' }); setStatus(text); };
    // commit 이 없는 branch (빈 저장소를 clone 한 뒤 다른 사람이 먼저 push): 같은 이름의 원격 branch 에서 시작함
    if (!curTrack && unbornMsg) {
      if (!(await doFetch()) || live.current.repo !== repo) return;
      const have = lines(await gitHere(['for-each-ref', '--format=%(refname:lstrip=2)', 'refs/remotes'], true)), ups = rail.names.map((n) => `${n}/${branch}`), from = ups.find((u) => have.includes(u));
      return from ? trackRemote(from) : upToDate(ups[0]);
    }
    if (!curTrack?.upstream) return;
    let { ahead, behind, gone } = curTrack.track;
    // 받을 것이 없다고 보이면 먼저 fetch: 마지막으로 받아 온 뒤에 원격이 앞서 나갔을 수 있음 (push 가 거부된 직후 등)
    if (!behind) {
      const at = live.current.repo;
      if (!(await fetchFrom(splitRemote(curTrack.upstream).remote)) || live.current.repo !== at) return;
      ({ ahead, behind, gone } = parseTrack(((await git(['for-each-ref', '--format=%(upstream:track,nobracket)', `refs/heads/${branch}`])) ?? '').trim()));
      if (gone) return setStatus(t('{cmd} 실패: {err}', { cmd: 'git pull', err: `no such ref was fetched: ${curTrack.upstream}` }), true); // 원격에서 지워진 branch: 오류 창이 이 문구로 할 일을 안내함
      if (!behind) return upToDate(curTrack.upstream);
    }
    // 갈라졌으면(양쪽에 서로 없는 commit) 합치는 방법을 고르는 창으로
    if (ahead > 0 && behind > 0) return setDlg({ k: 'pull' });
    if (!(await askOk(t('pull 할까요? ({upstream} 에서 commit {n}개)\n\ngit pull', { upstream: curTrack.upstream, n: behind }))) || !(await stillOn('pull'))) return;
    await pullRun([]);
  };
  // pull 실행. 작업 중인 변경 때문에 거부되면 그 변경을 잠시 stash 에 넣고 pull 할지 물음 (git 의 --autostash: pull 뒤에 git 이 다시 꺼냄)
  // 꺼내다 충돌하면 git 은 넣어 둔 변경을 stash 목록에 남기고도 성공(종료 코드 0)으로 끝남: stash 머리가 바뀌었는지로 앎
  // stash 목록의 머리. 잠시 넣어 둔 변경(autostash)을 git 이 다시 꺼내다 충돌하면 성공으로 끝나면서 stash 에 남기므로, 앞뒤를 견줘서 앎
  // (pull 이 충돌로 멈추면 꺼내기는 뒤이은 commit 이나 "계속" 때로 미뤄지므로 그쪽에서도 봄)
  const stashTop = async () => { const s = await tryGit(repo, ['rev-parse', '-q', '--verify', 'refs/stash']); return s.ok ? s.out.trim() : ''; };
  const keptMsg = () => `${t('넣어 둔 변경을 꺼내다 충돌')}: ${t('작업은 끝났지만, 잠시 넣어 둔 변경을 다시 꺼내다 충돌했습니다. 변경을 열어 충돌 파일(! 표시)을 우클릭하고 충돌 해결에서 고르세요.')}\n\n${t('넣어 둔 변경은 stash 목록에 그대로 있습니다.')}`;
  const pullRun = async (extra: string[]) => {
    if (netBusy.current) return setStatus(NET_WHY, true);
    if (!curTrack?.upstream || (extra.includes('--rebase') && await noAuthor('git pull'))) return;
    netBusy.current = true;
    setToast(null);
    setNet({ kind: 'pull', text: t('{upstream} pull 중…', { upstream: curTrack.upstream }), from: repo });
    netStop.current = false;
    await autoRun.current; // 자동 fetch 가 돌고 있으면 끝난 뒤에
    if (netStop.current) { netBusy.current = false; setNet(null); return setStatus(tx('취소했습니다')); } // i18n-ok
    const before = await stashTop(); // 넣어 둔 변경을 꺼내다 충돌하면 git 은 성공으로 끝내고 stash 에 남김 (아래의 --autostash 와 사용자 설정 pull.autostash 모두)
    let r = await tryGit(repo, ['pull', ...extra]);
    const auto = ['pull', ...extra, '--autostash'];
    if (!r.ok && /Your local changes to the following files would be overwritten by merge|cannot pull with rebase/i.test(r.err)) {
      netStop.current = false; // 앞 pull 에 누른 취소의 되풀이(cancelNet)를 멈춤: --autostash 가 도중에 끊기면 변경이 stash 에 남음. 창 뒤에 새로 누른 취소는 들음
      if (!(await askOk(t('작업 중인 변경이 있어서 pull 하지 못했습니다.\n변경을 잠시 stash에 넣고 pull 한 뒤 다시 꺼낼까요?\n\ngit {cmd}', { cmd: auto.join(' ') }))) || !(await stillOn('pull'))) { netBusy.current = false; setNet(null); return refresh({ auto: true }); } // 그만둔 것은 실패가 아님
      r = await tryGit(repo, auto);
    }
    const kept = r.ok && (await stashTop()) !== before;
    netBusy.current = false;
    setNet(null);
    if (r.ok && samePath(repo, live.current.repo)) setAnswers((n) => n + 1);
    if (!r.ok) tell(repo)(failText('git pull', r.err), true);
    else if (kept) tell(repo)(keptMsg(), true);
    else { tell(repo)(t('pull 완료')); setToast({ text: away(repo, t('pull 완료')), n: Date.now(), kind: 'pull' }); }
    await refresh(r.ok ? undefined : { auto: true });
  };
  // 충돌로 멈출 수 있는 명령(merge, revert, cherry-pick): 실패하면 원문을 보여 주고, 충돌이면 히스토리 위의 띠에서 이어 감
  const runOrStop = async (cmd: 'merge' | 'revert' | 'cherry-pick', args: string[]) => {
    if (opBlocks() || (cmd !== 'merge' && await noAuthor(cmd))) return;
    setStatus(t('{cmd} 중...', { cmd }));
    const before = await stashTop(), bare = cmd === 'revert' && (await gitHere(['diff', '--cached', '--name-only'], true)) === '';
    const r = await tryGit(repo, [cmd, ...args]);
    if (r.ok && (await stashTop()) !== before) { await refresh(); return setStatus(keptMsg(), true); } // merge.autoStash 로 넣어 둔 변경을 꺼내다 충돌
    if (r.ok) return done(/^Already up to date/m.test(r.out) ? t('이미 들어 있어 merge할 commit이 없습니다.') : t('{cmd} 완료', { cmd }));
    // 되돌릴 변경이 이미 없는 revert: git 은 아무것도 남기지 않고 실패로 끝냄 (status 출력만 나옴)
    if (cmd === 'revert' && /nothing (added )?to commit|no changes added to commit/i.test(r.err) && !(await invoke<Op>('repo_state', { repo }))) return done(t('이 commit의 변경은 현재 branch에 들어 있지 않아 되돌릴 것이 없습니다.'));
    // 가져올 변경이 이미 들어 있어 빈 commit 이 되는 경우는 충돌이 아님: 멈춘 cherry-pick 을 정리하고 알림 (계속으로는 끝나지 않음)
    if (cmd === 'cherry-pick' && /is now empty/i.test(r.err)) { await tryGit(repo, ['cherry-pick', '--skip']); return done(t('이 commit의 변경은 이미 현재 branch에 들어 있어 가져올 것이 없습니다.')); }
    // commit 을 만들다 실패한 revert(서명을 취소함 등): 멈춘 작업으로 남지 않고 되돌린 내용만 stage 에 남아 다음 commit 에 섞임. stage 가 비어 있었을 때만 걷어냄 (고쳐 둔 다른 파일은 그대로)
    if (bare && !(await invoke<Op>('repo_state', { repo }))) await tryGit(repo, ['reset', '--merge']);
    tell(repo)(failText(cmd, r.err), true);
    await refresh();
  };
  // 멈춰 있는 작업을 잇거나(continue), 지금 commit 을 건너뛰거나(skip), 그만둠(abort). 다시 충돌로 멈추면 git 원문을 보여 주고 띠는 남음
  const [opBusy, setOpBusy] = useState(false);
  const msgWas = useRef(new Map<string, string>()); // 저장소마다, 작업이 멈췄을 때 메시지 칸에 이미 있던 글
  useEffect(() => { const m = msgWas.current; if (loaded && !op) m.delete(repo); else if (loaded && !m.has(repo)) m.set(repo, msg); }, [op, loaded, repo]);
  // 충돌 표시가 남은 파일이 있는지: 충돌을 고치지 않고 stage 하면 git 은 그 표시째로 commit 함. 남았으면 진행할지 물음
  // all: stage 하지 않은 파일도 봄 (멈춘 작업을 이어 갈 때: 해결했다고 stage 했다가 unstage 한 파일은 그 변경이 빠진 채 commit 됨)
  const markersOk = async (all: boolean) => {
    const find = async (cached: boolean) => lines(await gitHere(['diff', ...(cached ? ['--cached'] : []), '--name-only', '-G^(<<<<<<<|>>>>>>>)( |$)'], true));
    const left = [...new Set([...(await find(true)), ...(all ? await find(false) : [])])];
    return !left.length || await askOk(`${t('충돌 표시(<<<<<<<, >>>>>>>)가 남아 있는 파일이 있습니다. 충돌을 마저 해결하지 않고 진행하면 잘못된 내용이 commit됩니다. 그래도 진행할까요?')}\n\n${list(left)}`);
  };
  // 검사하는 동안과 끝난 뒤 새로고침할 때까지 띠의 단추를 잠금: 이중 클릭의 두 번째가 이미 끝난 작업을 이으려다 실패했다고 알림
  const runOp = async (how: OpHow) => {
    if (!op || opBusy) return;
    setOpBusy(true);
    try { await stepOp(op, how); } finally { setOpBusy(false); }
  };
  const stepOp = async (op: NonNullable<Op>, how: OpHow) => {
    if (how === 'continue' && !(await markersOk(true))) return;
    // commit 여러 개를 옮기다 멈춘 것을 commit 으로 마친 뒤: 멈춘 commit 은 없고 남은 순서만 있음. git 도 --abort 로 되돌리지 않고 순서만 버림
    const between = (op === 'cherry-pick' || op === 'revert') && !(await gitHere(['rev-parse', '-q', '--verify', op === 'revert' ? 'REVERT_HEAD' : 'CHERRY_PICK_HEAD'], true))?.trim();
    if (between && how === 'skip') return setStatus(t('지금 멈춘 commit이 없어 건너뛸 것이 없습니다. 계속을 누르면 남은 commit을 이어서 진행합니다.'), true);
    const ask = how === 'abort' ? (between ? t('남은 commit을 진행하지 않고 여기서 마칠까요? 이미 만든 commit은 그대로 남습니다.') : t('{op} 을(를) 취소하고 시작하기 전 상태로 되돌릴까요?', { op })) : how === 'skip' ? t('지금 멈춘 commit을 건너뛸까요? 그 commit의 변경은 들어가지 않습니다.') : '';
    const flag = between && how === 'abort' ? 'quit' : how;
    if (ask && !(await askOk(`${ask}\n\ngit ${op} --${flag}`))) return;
    setStatus(t('{cmd} 중...', { cmd: op }));
    const before = await stashTop();
    // 멈춘 동안 메시지를 적었으면 그 글로 commit (--continue 는 git 이 준비한 메시지만 씀). 멈추기 전부터 있던 글은 다른 commit 에 쓰려던 것이라 그대로 둠. rebase, am 은 옮기던 commit 의 메시지를 지킴
    const own = how === 'continue' && !between && ['merge', 'cherry-pick', 'revert'].includes(op) && msg !== (msgWas.current.get(repo) ?? '') ? msg.trimEnd() : '';
    let r = await tryGit(repo, own ? ['commit', '-m', own] : [op, `--${flag}`]);
    if (own && r.ok) {
      if (live.current.repo === repo) setMsg(''); else drafts.delete(repo); // 도는 동안(느린 hook) 다른 저장소로 옮김: 그쪽의 쓰던 글은 그대로
      if (await invoke<Op>('repo_state', { repo })) r = await tryGit(repo, [op, '--continue']); // commit 여러 개를 옮기던 중: 남은 순서
    }
    // 해결한 결과가 지금 내용과 같아 commit 할 것이 없는 cherry-pick, revert: 계속으로는 끝나지 않으므로 건너뛰어 마침 (작업 중인 다른 변경은 그대로)
    // 단, 그 commit 이 건드린 파일에 stage 하지 않은 변경이 있으면 건너뛰지 않음: 해결해 놓고 unstage 만 한 것이라 건너뛰면 해결한 내용이 commit 없이 남음
    const emptied = async () => {
      const touched = await gitHere(['show', '--name-only', '--format=', op === 'revert' ? 'REVERT_HEAD' : 'CHERRY_PICK_HEAD'], true);
      const loose = await gitHere(['diff', '--name-only'], true);
      return touched !== null && loose !== null && !lines(loose).some((f) => lines(touched).includes(f));
    };
    if (!r.ok && how === 'continue' && (op === 'cherry-pick' || op === 'revert') && /is now empty|nothing (added )?to commit|no changes added to commit/i.test(r.err) && (await emptied()) && (await tryGit(repo, [op, '--skip'])).ok) {
      await refresh({ auto: true });
      return setStatus(t('해결한 결과가 현재 내용과 같아 새 commit 없이 마쳤습니다.'));
    }
    if (r.ok && sheet === 'changes') closeChanges(); // 끝났으면 빈 변경 창을 남기지 않음 (commit 한 뒤처럼)
    if (r.ok && (await stashTop()) !== before) setStatus(keptMsg(), true);
    else if (r.ok) setStatus(flag === 'quit' ? t('남은 commit을 진행하지 않고 마쳤습니다.') : how === 'abort' ? t('{cmd} 취소함', { cmd: op }) : how === 'skip' ? t('멈춘 commit을 건너뛰었습니다.') : t('{cmd} 완료', { cmd: op }));
    // commit 을 하나씩 옮기던 중(rebase, 여러 commit 의 cherry-pick 과 revert): 고른 것은 들어갔고 다음 commit 에서 또 멈춘 것이므로 실패라고 하지 않음
    else if (/^CONFLICT/m.test(r.err)) setStatus(t('{cmd} 다음 commit에서 또 충돌: {err}', { cmd: op, err: r.err }), true);
    else tell(repo)(failText(`${op} --${how}`, r.err), true);
    await refresh({ auto: true });
  };
  // 히스토리 줄 우클릭 메뉴 (SourceTree 메뉴에서 이 앱이 허용하는 명령만. reset --hard, 대화형 rebase, 패치, 아카이브는 없음)
  const commitItems = (hash: string): MenuItem[] => {
    const sel = pickedNow();
    const c = metaOf(hash);
    const h = hash.slice(0, 10);
    const here = hash === headHash, hereMsg = here ? t('이미 이 commit에 있습니다') : undefined;
    const ask = (text: string, cmd: string) => askOk(`${text}\n\n${cmd}`);
    const heads = (c?.refs ?? []).filter((n) => n !== branch && rail.local.some((l) => l.name === n));
    const far = (c?.refs ?? []).filter((n) => remotes.has(n) && !n.endsWith('/HEAD') && !localOf(n)).slice(0, 5); // 로컬에 없는 원격 branch
    const goTo = (n: string, label: string): MenuItem => halt({ label, ...awayOf(n), onClick: () => doSwitch(n) });
    const reset = async (mode: 'soft' | 'mixed') => {
      if (opBlocks()) return;
      if (await ask(t('현재 branch({branch})를 commit {hash} (으)로 reset할까요?\n이 commit 뒤의 commit은 branch에서 빠지고, 그 변경은 파일에 남습니다. 이미 push한 commit이면 원격과 어긋납니다.', { branch, hash: h }), `git reset --${mode} ${h}`) && await stillOn('reset')) exec(['reset', `--${mode}`, hash], t('{hash} (으)로 reset 완료', { hash: h }));
    };
    const merged = (c?.parents ?? 1) > 1;
    return [
      // 이 commit 에 로컬 branch 가 많으면 메뉴가 화면을 넘치므로 하위 메뉴로 묶음
      ...(heads.length > 5
        ? [{ label: t('branch checkout'), sub: heads.map((n) => goTo(n, n)) } as MenuItem]
        : heads.map((n) => goTo(n, t('checkout {name}', { name: n })))),
      ...far.map(trackItem),
      halt({ label: t('이 commit을 checkout (HEAD 분리)'), disabled: here && !branch, title: branch ? undefined : hereMsg, onClick: async () => { if (!opBlocks() && await ask(t('branch 가 아니라 commit {hash} 을(를) checkout할까요? HEAD 가 분리됩니다.', { hash: h }), `git switch --detach ${h}`) && await orphanOk(hash)) switchTo(h, ['--detach', hash]); } }),
      halt({ label: t('현재 branch로 이 commit을 merge…'), disabled: here || !branch, title: hereMsg ?? noBranchMsg, onClick: async () => { if (!opBlocks() && await ask(t('commit {hash} 을(를) 현재 branch({branch})로 merge할까요?', { hash: h, branch }), `git merge ${h}`) && await stillOn('merge')) runOrStop('merge', [hash]); } }),
      halt({ label: t('현재 branch를 이 commit 위로 rebase…'), disabled: here || !!noTipMsg, title: hereMsg ?? noTipMsg, onClick: () => doRebase(h) }),
      { sep: true },
      { label: t('여기에 tag…'), onClick: () => setDlg({ k: 'tag', at: hash }) },
      { label: t('여기에서 새 branch…'), onClick: () => setDlg({ k: 'branch', tab: 'new', at: hash }) },
      { sep: true },
      halt({ label: t('현재 branch를 이 commit으로 reset'), disabled: here || !branch, title: hereMsg ?? noBranchMsg, sub: [
        { label: t('soft: 변경을 stage한 채로 남김'), onClick: () => reset('soft') },
        { label: t('mixed: 변경을 작업 폴더에 남김'), onClick: () => reset('mixed') },
      ] }),
      picks({ label: t('이 commit을 revert…'), disabled: !!noTipMsg, title: noTipMsg, onClick: async () => {
        if (opBlocks()) return;
        // merge commit 은 첫 부모(받은 branch) 쪽을 남김: 들어온 변경만 되돌아감. 불러온 히스토리 밖의 commit 은 부모 수를 물어봄
        const n = c?.parents ?? ((await git(['show', '-s', '--format=%P', hash])) ?? '').trim().split(' ').length;
        const args = [...(n > 1 ? ['-m', '1'] : []), '--no-edit'];
        if (await ask(t('commit {hash} 의 변경을 되돌리는 새 commit을 만들까요?', { hash: h }) + (n > 1 ? `\n\n${t('merge로 들어온 변경을 모두 되돌립니다. 되돌린 뒤에는 같은 branch를 다시 merge해도 그 변경이 돌아오지 않습니다. 다시 넣으려면 새로 생긴 revert commit을 revert하세요.')}` : ''), `git revert ${args.join(' ')} ${h}`) && await stillOn('revert')) runOrStop('revert', [...args, hash]);
      } }),
      picks({ label: t('이 commit을 cherry-pick'), disabled: here || !branch || merged, title: merged ? t('merge commit은 cherry-pick할 수 없습니다. 그 안에 든 commit을 하나씩 가져오세요.') : hereMsg ?? noBranchMsg, onClick: async () => { if (!opBlocks() && await ask(t('commit {hash} 의 변경을 현재 branch 위에 새 commit으로 가져올까요?', { hash: h }), `git cherry-pick ${h}`) && await stillOn('cherry-pick')) runOrStop('cherry-pick', [hash]); } }),
      { sep: true },
      { label: t('선택한 commit과 비교'), disabled: !sel || sel === hash, title: !sel || sel === hash ? t('먼저 비교할 다른 commit을 고르세요') : undefined, onClick: () => { void cmpPicked(sel!, hash); } },
      { label: t('작업 폴더와 비교'), onClick: () => setCmp({ base: hash, target: '' }) },
      { sep: true },
      { label: t('SHA 복사'), onClick: () => copy(hash, t('SHA 복사됨: {hash}', { hash: h })) },
    ];
  };
  const onCommitMenu = (ev: Pt, hash: string) => { if (!isWork(hash)) setMenu({ x: ev.clientX, y: ev.clientY, items: commitItems(hash) }); };
  // 원격 branch 를 따라가는 같은 이름의 로컬 branch 만들기 창 (branch 지도와 섬 지도의 double click)
  // 이미 로컬에 있으면 그 branch 로 전환
  const onTrackRemote = (r: string) => {
    const mine = localOf(r);
    if (!mine) setDlg({ k: 'branch', tab: 'new', from: r, name: splitRemote(r).branch });
    else doSwitch(mine.name);
  };
  // branch 전환이 도는 동안의 알림 (큰 전환은 몇 초 걸리는데 그동안 화면이 그대로라 멈춘 것처럼 보임)
  const [doing, setDoing] = useState<string | null>(null);
  // branch 전환. 전환했으면 true (묻는 창에서 그만두거나 실패하면 false)
  const doSwitch = async (name: string) => {
    if (name === branch) { setStatus(t("'{name}' 은(는) 이미 현재 branch입니다", { name })); return true; }
    // 다른 worktree 에서 쓰는 branch 는 git 이 전환을 거부함: 그 worktree 를 열지 물음
    const away = rail.local.find((l) => l.name === name)?.worktree;
    if (away) { if (await askOk(t("'{name}' branch는 다른 worktree에서 checkout 중입니다. 그 worktree를 열까요?\n\n{path}", { name, path: away }))) hopTo(away); return false; }
    const dead = rail.worktrees.find((w) => w.prunable && w.branch === name)?.path;
    if (opBlocks() || !(await askOk((dead ? t("'{name}' branch를 쓰던 worktree의 폴더가 없습니다. 그 기록을 정리하고 전환할까요?\n폴더를 지운 것이 아니라 옮겼다면 정리하지 말고, 옮긴 폴더를 이 앱에서 여세요.\n\ngit worktree remove {path}\ngit switch {to}", { name, path: dead, to: name }) : t("'{name}' branch로 전환할까요?\n\ngit switch {name}", { name })) + carried)) || !(await orphanOk())) return false;
    if (dead && (await git(['worktree', 'remove', dead])) === null) return false;
    return switchTo(name);
  };
  // 작업 중인 변경은 옮겨 간 branch 에도 그대로 있음 (git 의 동작): 물을 때 함께 알림
  const carried = changeN ? `\n\n${t('commit하지 않은 변경 {n}개는 옮겨 간 branch로 따라갑니다.', { n: changeN })}` : '';
  // git switch 하나로 모음: branch 는 이름 그대로, tag 와 commit 은 ['--detach', …], 원격 branch 는 ['--track', …]. 전환했으면 true
  const switchTo = async (name: string, args = [name], told = '') => { // told: 끝난 뒤 알릴 글을 따로 줄 때
    const cmd = `git switch ${[...args.slice(0, -1), name].filter((a) => a !== '--end-of-options').join(' ')}`;
    const made = args[0] === '--track' ? splitRemote(name).branch : args[0] === '--create' ? args[1] : ''; // 원격 branch 에서 새로 만든 로컬 branch
    const said = told || (made ? t('로컬 branch {local} 을(를) 만들고 checkout ({name} 추적)', { local: made, name }) : t('{name} checkout', { name }));
    const fail = (what: string, err: string) => { tell(repo)(t('{cmd} 실패: {err}', { cmd: what, err }), true); return false; };
    try {
      setDoing(cmd);
      // 다른 프로그램이 쓰는 파일은 못 바꾸고도 git 은 성공으로 끝냄 (Rust 가 그 줄을 출력에 붙임): 모르고 commit 하면 옛 내용으로 되돌림
      const held = (out: string) => [...out.matchAll(/unable to unlink(?: old)? '(.+)'/g)].map((m) => m[1]);
      const tellHeld = (files: string[]) => setStatus(`git switch: ${t("'{name}' 으로 전환했지만 다른 프로그램이 쓰고 있어 바꾸지 못한 파일이 있습니다. 그 파일은 옛 내용 그대로라 변경으로 보입니다. 그 프로그램을 닫고 그 파일의 변경을 폐기하면 새 내용이 됩니다.\n\n{files}", { name, files: list(files) })}`, true);
      const r = await tryGit(repo, ['switch', ...args]);
      if (r.ok) { await refresh(); const stuck = held(r.out); if (stuck.length) tellHeld(stuck); else if (hookSaid(r.out)) fail('post-checkout hook', hookSaid(r.out)); else if (args.length > 1) tell(repo)(said); return true; } // 새로고침이 상태줄을 비우므로 그 뒤에 알림
      setDoing(null); // 물어보는 동안은 돌지 않음
      // 작업 중인 변경이 겹쳐서 거부되면: 변경을 stash 에 넣고 전환한 뒤 다시 꺼낼지 물음. 꺼내다 충돌하면 stash 는 목록에 그대로 남음 (git stash pop 의 동작)
      // 추적하지 않는 파일이 겹친 것이면 묻지 않음: 전환한 뒤에는 같은 이름의 파일이 있어 다시 꺼내지 못함
      if (unbornMsg || !/would be overwritten by checkout/i.test(r.err) || /untracked working tree files would be/i.test(r.err)) return fail('git switch', r.err);
      if (!(await askOk(t("작업 중인 변경이 '{name}' 의 내용과 겹쳐서 전환하지 못했습니다.\n변경을 stash에 넣고 전환한 뒤 다시 꺼낼까요?\n\ngit stash push -u\n{cmd}\ngit stash pop", { name, cmd })))) return false;
      setDoing(cmd);
      const st = await tryGit(repo, ['stash', 'push', '-u']);
      if (!st.ok) return fail('git stash', st.err);
      if (/No local changes to save/i.test(st.out)) return fail('git switch', r.err); // 넣은 것이 없으면 여기서 멈춤 (아래의 pop 이 전에 넣어 둔 다른 stash 를 꺼내지 않게)
      const mine = await stashTop(); // stash 목록은 worktree 끼리 함께 써서, 그사이 다른 곳에서 넣은 것이 위에 올 수 있음: 번호를 해시로 찾아 꺼냄
      const sw = await tryGit(repo, ['switch', ...args]);
      // 전환이 또 실패하면 넣어 둔 변경을 바로 되돌려 놓음
      const all = await tryGit(repo, ['stash', 'list', '--format=%H']);
      const at = all.ok ? lines(all.out).indexOf(mine) : -1;
      const pop = at >= 0 ? await tryGit(repo, ['stash', 'pop', `stash@{${at}}`]) : { ok: false as const, err: all.ok ? t('넣어 둔 stash를 목록에서 찾지 못했습니다.') : all.err };
      // pop 이 실패한 글: 넣어 둔 변경이 어디 있는지 함께 (전환까지 실패하면 이것이 없으면 변경을 잃은 줄 앎)
      const why = pop.ok ? '' : all.ok && at < 0 ? pop.err : `${pop.err}\n\n${t('넣어 둔 변경은 stash 목록에 그대로 있습니다.')}`;
      if (!sw.ok) fail('git switch', [sw.err, why].filter(Boolean).join('\n\n'));
      else if (!pop.ok && /CONFLICT/.test(pop.err)) setStatus(keptMsg(), true);
      else if (!pop.ok) fail('git stash pop', why);
      else if (held(sw.out).length) tellHeld(held(sw.out));
      else if (hookSaid(sw.out)) fail('post-checkout hook', hookSaid(sw.out));
      else tell(repo)(said);
      await refresh({ auto: true });
      return sw.ok;
    } finally { setDoing(null); }
  };
  // 마지막 commit 수정(amend): 켜면 빈 메시지 칸에 마지막 commit 메시지를 채움 (끄면 손대지 않은 경우만 비움)
  // HEAD 가 바뀌면(commit, branch 전환, 저장소 전환) 꺼짐. 멈춘 작업 중에는 git 이 amend 를 거부하므로 잠금
  const [amendOn, setAmendOn] = useState(false);
  const amendFill = useRef('');
  // App 이 사라질 때 쓰던 글을 남김 (swapMsg 와 같은 규칙). 새 App 이 저장소를 열 때 swapMsg 가 되살림
  const lastMsg = useRef(msg);
  lastMsg.current = msg;
  useEffect(() => () => { const r = live.current.repo, m = lastMsg.current; if (r) drafts.set(r, m === amendFill.current ? '' : m); }, []);
  const amendWhy = op ? stoppedMsg : unbornMsg ?? '';
  const amend = amendOn && !!headHash && !amendWhy;
  useEffect(() => { const fill = amendFill.current; amendFill.current = ''; setAmendOn(false); setMsg((m) => (m === fill ? '' : m)); }, [repo, headHash]);
  const setAmend = async (on: boolean) => {
    setAmendOn(on);
    if (!on) { if (msg === amendFill.current) setMsg(''); return; }
    if (msg.trim()) return;
    amendFill.current = ((await git(['log', '-1', '--format=%B'], true)) ?? '').replace(/\s+$/, '');
    setMsg(amendFill.current);
  };
  // 100 MB 넘는 파일이 stage 되어 있으면 commit 전에 물음 (GitHub 등은 이런 파일이 든 push 를 거부함. 크기는 index 에 든 내용 기준)
  const bigOk = async () => {
    const names = (changes?.staged ?? []).filter((e) => e.code !== 'D').map((e) => e.file);
    if (!names.length) return true;
    // ponytail: ls-files --format 은 git 2.38 부터라 더 옛 git 에서는 실패하고 묻지 않음. 경로가 아주 많으면 index 전체를 받아 거름
    const out = await gitHere(['ls-files', '-z', '--format=%(objectsize)%x09%(path)', ...(names.join('').length < 15000 ? ['--', ...names] : [])], true);
    const staged = new Set(names);
    const big = (out ?? '').split('\0').map((l) => l.split('\t')).filter(([n, p]) => Number(n) > 100 * 1024 * 1024 && staged.has(p));
    return !big.length || await askOk(t('100 MB가 넘는 파일이 commit에 들어 있습니다.\n\n{files}\n\nGitHub을 비롯한 여러 원격은 이런 파일이 든 push를 거부하고, commit한 뒤에는 기록에서 빼기가 번거롭습니다.\n\n그래도 commit할까요?', { files: list(big.map(([n, p]) => `${p} (${Math.round(Number(n) / 1048576)} MB)`)) }));
  };
  const [commitsIn, setCommitsIn] = useState<string[]>([]); // commit 이 도는 저장소 (느린 hook 을 기다리는 동안 다른 저장소로 옮겨 commit 할 수 있음)
  const committing = commitsIn.includes(repo);
  const doCommit = async () => {
    if (committing) return;
    setCommitsIn((xs) => [...xs, repo]);
    try { await work(runCommit()); } finally { setCommitsIn((xs) => xs.filter((x) => x !== repo)); }
  };
  const runCommit = async () => {
    const from = live.current.repo;
    // 이미 원격에 있는 commit 을 고치면 해시가 달라져 원격과 갈라짐
    const onUp = !!curTrack?.upstream && !curTrack.track.gone && curTrack.track.ahead === 0;
    if (amend && onUp && !(await askOk(t('마지막 commit은 이미 {upstream} 에 있습니다. 수정하면 원격과 어긋나고, 다시 push하려면 강제 push가 필요합니다 (이 앱에는 강제 push가 없습니다).\n\n그래도 수정할까요?', { upstream: curTrack!.upstream })))) return;
    // 추적하는 원격이 없는 branch(main 에서 막 만든 것 등)의 마지막 commit 도 다른 원격 branch 의 commit 일 수 있음
    if (amend && !onUp) {
      const on = lines(await gitHere(['branch', '-r', '--contains', 'HEAD', '--format=%(if)%(symref)%(then)%(else)%(refname:short)%(end)'], true));
      if (on.length && !(await askOk(t('마지막 commit은 이미 원격의 {names} 에 있습니다. 수정하면 그 commit은 그대로 있고, 이 branch에는 내용이 거의 같은 commit이 따로 생깁니다. 새로 한 일이라면 취소하고 마지막 commit 수정을 끈 뒤 commit하세요.\n\n그래도 수정할까요?', { names: on.length > 3 ? `${on.slice(0, 3).join(', ')} …` : on.join(', ') })))) return;
    }
    if (!(await markersOk(false)) || !(await bigOk())) return;
    // 확인 창이 떠 있는 사이(창 없이 눌러도 화면이 낡았으면) branch 나 HEAD 가 바뀌면 다른 곳에 commit 하거나 남의 commit 을 amend 함. 쓰던 글은 남김
    if (!(await stillOn('commit'))) return;
    if (amend && (await gitHere(['rev-parse', '-q', '--verify', 'HEAD'], true))?.trim() !== headHash) {
      await refresh({ auto: true });
      return setStatus(t('{cmd} 실패: {err}', { cmd: 'git commit --amend', err: t('마지막 commit이 그사이 바뀌어 수정하지 않았습니다. 확인한 뒤 다시 하세요.') }), true);
    }
    const before = op ? await stashTop() : null; // 멈춘 merge 를 commit 으로 마치면 git 이 넣어 둔 변경을 그때 꺼냄
    if ((await gitHere(['commit', ...(amend ? ['--amend'] : []), '-m', msg.replace(/\s+$/, '')])) === null) return;
    if (live.current.repo !== from) { drafts.delete(from); return tell(from)(t('commit 완료')); } // commit 이 도는 동안(느린 hook) 다른 저장소로 옮김: 그쪽의 쓰던 글과 창은 건드리지 않음
    setMsg('');
    closeChanges(); // commit 이 되면 변경 창을 닫음 (실패하면 위에서 return 하므로 열린 채 오류를 봄)
    const kept = before !== null && (await stashTop()) !== before;
    await refresh();
    if (kept) setStatus(keptMsg(), true);
    else setStatus(amend ? t('마지막 commit 수정 완료') : t('commit 완료'));
    setCommitFx((n) => n + 1); // 히스토리에 새로 생긴 commit 행(HEAD)을 한 번 강조
  };
  const closeSheet = useCallback(() => setSheet(null), []);

  // ---------- 심플 화면 동작 ----------
  const [barHost, setBarHost] = useState<HTMLElement | null>(null); // 위 테두리에서 검색 묶음이 그려질 자리
  const pickRow = (hash: string | null, scroll = false) => { if (hash === WORK) openSheet('changes'); else if (hash && isWork(hash)) setTreeFor(hash.slice(WORK.length + 1)); else select(hash, scroll); };
  // 새 파일도 함께 stash (이름 없이. 이름을 붙이려면 stash 창에서)
  const stashSimple = async () => {
    if (changeN === innerN) return setStatus(t('안에 다른 git 저장소가 있는 폴더는 stash에 담을 수 없습니다.'), true);
    await exec(['stash', 'push', '-u'], t('stash 저장'));
  };
  const stashOp = async (op: 'apply' | 'drop', s: Stash) => {
    if (!(await askOk(op === 'drop' ? `${t('stash {ref}을(를) 제거할까요?', { ref: s.ref })}\n\n${s.subject}\n\n${t('제거하면 되돌리기 어렵습니다.')}` : `${t('다음 명령을 실행할까요?')}\n\ngit stash apply ${s.ref}`))) return;
    // stash 는 번호(stash@{n})로 가리키는데, 목록을 그린 뒤 번호가 밀렸을 수 있음: 같은 stash 인지 먼저 확인
    if ((await gitHere(['rev-parse', '--verify', '-q', s.ref], true))?.trim() !== s.hash) { await refresh({ auto: true }); return setStatus(t('{what} 실패: {err}', { what: 'stash', err: t('stash 목록이 그사이 바뀌었습니다. 목록을 다시 불러왔으니 다시 고르세요.') }), true); }
    exec(['stash', op, s.ref], op === 'apply' ? t('stash를 적용했습니다. 목록에는 그대로 남아 있습니다.') : t('완료: {cmd}', { cmd: `git stash ${op} ${s.ref}` }));
  };
  // 가끔 쓰는 기능 모음 (위 테두리의 점 세 개)
  const onMore = (at: Pt) => setMenu({ x: at.clientX, y: at.clientY, items: [
    { label: t('새 branch, branch 삭제'), onClick: () => onAction('branch') },
    halt({ label: t('merge'), disabled: !cur || !branch || !!noMergeMsg, title: noBranchMsg ?? noMergeMsg, onClick: () => onAction('merge') }),
    { label: t('tag'), onClick: () => onAction('tag') },
    { label: t('reflog'), onClick: () => onAction('reflog') },
    { label: t('변경 폐기'), danger: true, disabled: !changeN, title: changeN ? undefined : t('폐기할 변경이 없습니다'), onClick: () => onAction('discard') },
    { sep: true },
    { label: t('무시 목록'), onClick: () => onAction('ignore') },
    { label: t('저장소 설정'), onClick: () => onAction('settings') },
    { sep: true },
    { label: t('탐색기'), onClick: () => onAction('explorer') },
    { label: t('터미널'), onClick: () => onAction('terminal') },
  ] });
  // 멈춘 작업의 띠: 히스토리 위, 지도 보기면 지도 위
  // merge --squash 가 충돌로 멈추면 git 에는 멈춘 작업이 남지 않음(MERGE_HEAD 없음): 띠에서 취소만 할 수 있게 함. 해결하고 나면 보통의 commit 으로 마침
  const stopSquash = async () => {
    if (await askOk(`${t('{op} 을(를) 취소하고 시작하기 전 상태로 되돌릴까요?', { op: 'merge --squash' })}\n\ngit reset --merge`)) await exec(['reset', '--merge'], t('merge 취소함'));
  };
  const opBand = (onChanges?: () => void) => !op && stopped ? <OpBanner op="merge" squash conflicts={changes!.conflicts.length} busy={opBusy} onChanges={onChanges} onRun={stopSquash} /> : op && <OpBanner op={op} held={held} conflicts={changes?.conflicts.length ?? 0} busy={opBusy} onChanges={onChanges} onRun={runOp} />;
  const opBanner = opBand(() => openSheet('changes'));
  const branchRail = (
    <BranchRail
      rail={rail}
      tags={tags}
      branch={branch}
      settleTick={bfx.settle}
      colorOf={colorOf}
      onJump={jumpTo}
      onHover={(name) => (center === 'island' ? mapPeek(name) : hover(name && !name.startsWith('tag: ') ? branchHead(name) : null))}
      onSwitch={doSwitch}
      onTrack={onTrackRemote}
      onMenu={onBranchMenu}
      onWorktree={hopTo}
      onCommit={showCommit}
      simple={simple}
      onFind={setRailFind}
    />
  );
  const setScope = (all: boolean) => { live.current.allBranches = all; setAllBranches(all); loadLog(); };

  // Esc: 시트는 자체 처리(변경 내용 패널 → 시트). 시트가 없을 때만 선택/포커스 해제
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || sheet) return;
      // 메뉴의 "이 파일 기록 보기"로 시작한 검색은 칸에 포커스가 없음. 마우스가 줄 위에 있기만 해도(hover) 검색을 먼저 지움
      if (!selectedHash && search.q) return search.onQ('');
      hoverRef.current = null; setHoverHash(null); select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, selectedHash, hoverHash, select, search.q, search.onQ]);

  // 가로 띠는 낮아서, 목록이나 창이 열려 있는 동안 Rust 가 창을 키움 (dock.rs 의 room)
  useEffect(() => {
    if (!bar) return;
    let on = false;
    const check = () => {
      const v = !!document.querySelector('[role="menu"], [role="dialog"], [data-diff-modal], [data-room]');
      if (v !== on) { on = v; invoke('dock_room', { on }).catch(() => {}); }
    };
    const mo = new MutationObserver(check);
    mo.observe(document.body, { childList: true, subtree: true });
    check();
    return () => mo.disconnect();
  }, [bar]);

  // 심플 화면의 위아래 조작 줄. 심플 화면은 위와 아래에, 가로 띠는 한 줄에 나란히 놓음
  const simpleTop = (
        <SimpleTop
          tabs={viewTabs}
          active={repo}
          recent={viewRecent}
          cur={cur}
          onOpen={openRepo}
          onClose={closeTab}
          onRemoveRecent={removeRecent}
          onStart={() => askOpen(true)}
          report={setStatus}
          watching={watching !== false}
          onReload={() => refresh()}
          onFetch={doFetch} fetchCmd={fetchCmd} noRemote={noRemoteMsg}
          net={netHere} netWhy={netWhy}
          onMore={onMore}
          setBar={setBarHost}
          branches={<div className="flex min-h-0 flex-1">{branchRail}</div>}
        />
  );
  const line = center === 'island' && (net || toast || doing) ? '' : status; // 섬 모드: 같은 말을 하는 토스트가 떠 있는 동안 상태 알약은 비움
  const simpleBottom = (
        <SimpleBottom
          changeN={changeN}
          onChanges={() => (sheet === 'changes' && !leaving ? setLeaving(true) : openSheet('changes'))}
          onStash={stashSimple} stashWhy={stashWhy}
          stashes={stashes}
          onStashOp={stashOp}
          onStashSheet={() => openSheet('stash')}
          track={curTrack && { upstream: curTrack.upstream, ...curTrack.track }}
          pushWhy={pushWhy}
          onPull={doPull} pullWhy={pullWhy}
          onPush={() => curTrack && openPush(branch)}
          net={netHere} netWhy={netWhy}
          status={line}
          down={bar}
        />
  );
  // 붙는 순간 내용이 펼쳐져 나오는 방향: 탐색기 창과 맞닿은 변에서부터 (styles.css 의 fx-dock-in)
  const dockVars = { left: { '--dock-dx': '16px' }, right: { '--dock-dx': '-16px' }, top: { '--dock-dy': '16px' }, bottom: { '--dock-dy': '-16px' }, '': {} }[dock];

  return (
    <div
      // --ga-top, --ga-right, --ga-bottom: 커밋 상세의 변경 내용 패널이 덮을 영역 (위 테두리 아래, 상세 패널 왼쪽, 아래 테두리 위)
      // 가로 띠는 제목 표시줄이 없고 조작 줄(56px) 하나가 맨 위에 있음: 시트도 그 아래부터 덮음 (--ga-sheet-top)
      style={{ ...(bar ? { '--ga-top': barH, '--ga-sheet-top': barH, '--ga-right': '413px', '--ga-bottom': '0px' } : simple ? { '--ga-top': '84px', '--ga-right': '413px', '--ga-bottom': center === 'island' ? '62px' : '56px' } : { '--ga-right': `${side.width}px` }), ...dockVars } as CSSProperties}
      className={`grid h-screen min-w-0 grid-cols-[minmax(0,1fr)] isle:overflow-clip ${bar ? (barTwo ? 'grid-rows-[104px_1fr]' : 'grid-rows-[56px_1fr]') : simple ? 'grid-rows-[36px_48px_1fr_auto] isle:grid-rows-[36px_56px_1fr_auto]' : 'grid-rows-[36px_auto_1fr_auto]'} ${dock ? 'fx-dock-in' : ''}`}
    >
      {bar && (
        // 가로 띠: 왼쪽 손잡이를 끌어 옮기면 탐색기 창에서 떨어짐
        // 두 줄일 때: 윗줄은 손잡이와 위 조작, 아랫줄은 아래 조작과 닫기. 섬 지도는 창 전체에 깔리므로 손잡이와 닫기도 조작 줄처럼 지도 위로 올림 (안 그러면 지도가 클릭을 가져감)
        <div className={`min-w-0 bg-canvas isle:bg-transparent ${barTwo ? 'grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] grid-rows-[48px_56px]' : 'flex items-center'}`}>
          <div data-tauri-drag-region title="Headland" className="grid h-full w-10 flex-none place-items-center isle:z-5">
            <img src={appIcon} alt="" width={16} height={16} draggable={false} className="pointer-events-none" />
          </div>
          <div className={barTwo ? 'col-span-2 min-w-0' : 'min-w-0 flex-1'}>{simpleTop}</div>
          {repo && <div className={barTwo ? 'col-span-2 min-w-0' : 'min-w-0 flex-1'}>{simpleBottom}</div>}
          <button type="button" title={t('닫기')} aria-label={t('닫기')} onClick={() => { getCurrentWindow().close().catch(() => {}); }} className="col-start-3 grid h-full w-10 flex-none place-items-center isle:z-5 text-gray transition-colors hover:bg-danger hover:text-white isle:text-(--on-sky)">✕</button>
        </div>
      )}
      {!bar && <TitleBar authorMenu={<AuthorMenu view={view} repo={repo || null} repoAuthor={repoAuthor ?? null} authors={authors} repos={repoPaths} onView={switchAuthor} onChange={authorsChanged} />} autoMin={autoMin} onAutoMin={setAutoMin} onSshKeys={() => setSshDlg('')} okQuit={okQuit} />}
      {bar ? null : simple ? simpleTop : (
      <TopBar
        tabs={viewTabs}
        active={repo}
        cur={cur}
        branchTick={bfx.tick}
        branchFrom={bfx.from}
        changeN={changeN}
        stashN={stashes.length}
        onTab={openRepo}
        onClose={closeTab}
        onAdd={() => askOpen()}
        watching={watching !== false}
        onReload={() => refresh()}
        onFetch={doFetch} fetchCmd={fetchCmd}
        track={curTrack && { upstream: curTrack.upstream, ...curTrack.track }}
        noRemote={noRemoteMsg} pushWhy={pushWhy}
        mergeWhy={noBranchMsg ?? (stoppedMsg || noMergeMsg)}
        onPush={() => curTrack && openPush(branch)}
        onPull={doPull} pullWhy={pullWhy}
        onSheet={openSheet}
        onAction={onAction}
        net={netHere} netWhy={netWhy}
      />
      )}
      {!repo && (
        <StartScreen
          key={startClone}
          clone={startClone > 0}
          recent={viewRecent}
          hidden={viewRecent.length < recent.length}
          report={setStatus}
          onOpen={openFrom}
          onRemoveRecent={removeRecent}
        />
      )}
      {/* 심플 화면: 가운데가 그림(히스토리). 테두리 색 위에 흰 판으로 얹음 */}
      {/* --ga-side, --ga-under: 상세 패널이 히스토리를 덮는 너비(심플 화면)와 높이(좁은 창). 히스토리의 선택 알림과 스크롤 여백이 그만큼 비켜섬 */}
      <div
        style={!selected ? undefined : under ? ({ ['--ga-under' as string]: UNDER_H } as CSSProperties) : simple ? ({ ['--ga-side' as string]: sideW } as CSSProperties) : undefined}
        className={!repo ? 'hidden' : simple ? `mx-3 flex min-h-0 overflow-hidden rounded-chip border border-line bg-surface isle:mx-3.5 isle:mb-1.5 isle:overflow-visible isle:border-0 isle:bg-transparent ${bar ? 'mb-3' : ''}` : 'flex min-h-0 isle:gap-4 isle:px-3.5 isle:pb-4.5 mid:isle:gap-3'}
      >
        {!simple && branchRail}
        {/* 가운데 보기가 지도면 히스토리와 상세 패널 자리를 지도가 씀. 멈춘 작업의 띠는 지도 위에 그대로 */}
        {center === 'island' ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {opBanner}
          <div className="flex min-h-0 flex-1">
            {/* 저장소가 열리고 첫 읽기(branch, HEAD, ref)가 끝난 뒤에만: 시작 화면이나 실행 직후의 빈 저장소로 git 을 부르지 않게 */}
            {repo && !loaded && <main className="flex min-w-0 flex-1 items-center justify-center text-caption text-gray"><span className="ga-pill flex items-center gap-2 isle:px-3.5 isle:py-1.5"><span className="fx-spin text-brand" />{t('불러오는 중…')}</span></main>}
            {repo && loaded && topNow.current && <TreeMap git={git} stamp={refStamp} trees={allTrees} onMenu={(e, path) => onBranchMenu(e, 'worktree', path)} onEnter={(path) => (samePath(path, repo) ? setTop(false) : void hopTo(path))} />}
            {repo && loaded && !topNow.current && <IslandMap key={repo} repo={repo} trees={allTrees} stamp={`${refStamp}\n${tags.join('\n')}`} git={git} branch={branch} head={headHash} logBad={logBad} onMenu={onMapMenu} onBranchDrop={onMapBranchDrop} onFileMenu={commitFileMenu} onTints={(j) => { setTints(j); const go = mapWant.current; mapWant.current = null; go?.(); }} onSwitch={(name, local) => (local ? void doSwitch(name) : onTrackRemote(name))} ctl={mapCtl} find={railFind} busy={netHere === 'other' ? null : netHere} answer={answers} onBack={allTrees.length > 1 ? () => { mapWant.current = null; setTop(true); } : undefined} findAt={simple ? barHost : undefined} />}
          </div>
        </div>
        ) : (
        // 섬 지도를 보던 중에 연 파일 기록은 바다가 아니라 판 위에
        <div className="ga-plate relative flex min-h-0 min-w-0 flex-1 isle:overflow-hidden isle:bg-surface">
        <GraphView
          rows={rows}
          maxLanes={maxLanes}
          headHash={headHash}
          settleTick={bfx.settle + commitFx}
          branch={branch}
          remotes={remotes}
          colorOf={colorOf}
          selected={selectedHash}
          focus={focus}
          scrollReq={scrollReq}
          count={commits.length}
          hasMore={commits.length >= limit}
          allBranches={allBranches}
          onScope={setScope}
          onMore={() => { if (live.current.limit > commits.length) return; live.current.limit += PAGE; setLimit(live.current.limit); loadLog(); }}
          onSelect={pickRow}
          onHover={hover}
          search={search}
          bar={simple ? barHost : undefined}
          marks={marks}
          onMenu={onCommitMenu}
          banner={opBanner}
          loading={!!repo && !loaded}
          logBad={logBad}
        />
        {/* 상세 패널: 노멀 화면은 히스토리 옆에 나란히(기본 400px), 심플 화면은 히스토리 위를 덮음(기본 너비는 창 너비를 따라 200~420px). 왼쪽 가장자리를 끌어 너비 조절 */}
        {/* 좁은 창(under)은 옆에 둘 자리가 없어 히스토리 아래쪽을 덮음: 히스토리는 제 너비를 그대로 쓰고 상세도 창 너비를 다 씀 */}
        <div
          data-room={selected ? '' : undefined}
          style={under ? { height: selected ? UNDER_H : 0 } : { width: selected ? sideW : 0 }}
          className={`${side.dragging ? '' : 'transition-[width,height] duration-200'} ${under ? 'absolute inset-x-0 bottom-0 z-10' : simple ? 'absolute inset-y-0 right-0 z-10 max-w-[calc(100%-10rem)]' : 'relative flex-none'}`}
        >
          {selected && !under && side.handle}
        <aside className={`h-full overflow-x-hidden overflow-y-auto bg-surface ${selected ? `${simple ? 'px-3' : 'px-4'} ${under ? 'border-t' : 'border-l'} border-line pt-3.5 pb-6` : ''}`}>
          {selected && (
            <DetailPanel key={selected.hash + logN} repo={repo} commit={selected} commits={commits} remotes={remotes} branch={branch} colorOf={colorOf} git={git} report={setStatus} onSelect={(h) => { if (h) void showCommit(h); else select(null); }} modal={simple || under}
              onFileMenu={commitFileMenu(selected.hash)} />
          )}
        </aside>
        </div>
        </div>
        )}
      </div>
      {treeFor && <TreeSheet key={treeFor} path={treeFor} tree={allTrees.find((w) => w.path === treeFor)} onClose={() => setTreeFor(null)} onOpen={() => { setTreeFor(null); hopTo(treeFor); }} />}
      {bar ? null : simple && repo ? simpleBottom : line && (
        <footer className={`ga-pill truncate px-4 py-1.25 text-small text-gray isle:fixed isle:max-w-[60vw] isle:px-3 ${sheet ? 'isle:bottom-4.5 isle:left-3.5 isle:z-20' : `isle:right-3.5 isle:z-5 ${center === 'island' ? 'isle:bottom-14' : 'isle:bottom-4.5'}`}`}>{line}</footer>
      )}
      {doing && !net && (
        <div role="status" className="fx-toast fixed right-4 bottom-[max(36px,calc(var(--ga-bottom)+8px))] z-20 flex max-w-96 items-center gap-2 isle:right-auto isle:bottom-[calc(var(--ga-bottom)+60px)] isle:left-1/2 isle:-translate-x-1/2 isle:font-semibold rounded-card border border-line bg-surface px-3.5 py-2.5 text-caption text-ink shadow-subtle">
          <span className="fx-spin text-brand" /><span className="truncate">{doing}</span>
        </div>
      )}
      {(net || (toast && !doing)) && (
        // branch, tag 창의 push 중에만 z-40: 취소를 누를 수 있게 창(z-35) 위에. 늘 올리면 변경 창의 commit 버튼을 가림
        <div key={net ? 'net' : toast!.n} role="status" className={`fx-toast fixed right-4 bottom-[max(36px,calc(var(--ga-bottom)+8px))] ${net && (dlg?.k === 'branch' || dlg?.k === 'tag') ? 'z-40' : 'z-20'} flex max-w-96 items-center gap-2 isle:right-auto isle:bottom-[calc(var(--ga-bottom)+60px)] isle:left-1/2 isle:-translate-x-1/2 isle:font-semibold rounded-card border border-line bg-surface px-3.5 py-2.5 text-caption text-ink shadow-subtle`}>
          <Pic of={(net ?? toast!).kind} className={`isle:-my-1 isle:-ml-1 isle:size-7 ${net ? 'is-busy' : ''}`} />
          {net ? <span className="fx-spin text-brand isle:hidden!" /> : <span className="font-bold text-success isle:hidden">✓</span>}
          <span className="truncate">{net ? away(net.from, net.text) : toast!.text}</span>
          {/* 서버가 답하지 않아 멈춰 있을 때 앱을 끄지 않고 그만두게 함 */}
          {net && <button type="button" onClick={() => { if (netStop.current) return; netStop.current = true; cancelNet(false, () => netBusy.current && netStop.current); }} className="flex-none rounded-btn px-1.5 py-0.5 text-small text-gray transition-colors hover:bg-fill hover:text-ink">{t('취소')}</button>}
        </div>
      )}
      {repo && sheet === 'changes' && simple && (
        <SimpleChanges banner={opBand()} sides={sides} repo={repo} changes={changes} msg={msg} onMsg={setMsg} git={gitWork} onReload={loadChanges} onCommit={doCommit} amend={amend} amendWhy={amendWhy} onAmend={setAmend} committing={committing} onClose={() => setLeaving(true)} leaving={leaving} onGone={() => { setLeaving(false); closeSheet(); }} onDiscard={discardFiles} onDelete={deleteFiles} onLines={pickLines} onIgnore={(es) => ignoreAll(es.map((x) => '/' + ignoreEsc(x.file)))} resolveMenu={resolveMenu} onStash={stashFiles} stashWhy={stashWhy} onBlame={(file) => setBlame({ file, rev: '' })} />
      )}
      {repo && sheet === 'changes' && !simple && (
        <ChangesSheet banner={opBand()} sides={sides} repo={repo} changes={changes} msg={msg} onMsg={setMsg} git={gitWork} onReload={loadChanges} onCommit={doCommit} amend={amend} amendWhy={amendWhy} onAmend={setAmend} committing={committing} onClose={closeSheet} onFileMenu={onFileMenu} onLines={pickLines} onDiscard={discardFiles} onDelete={deleteFiles} />
      )}
      {repo && sheet === 'stash' && (
        <StashSheet repo={repo} stashes={stashes} changeN={changeN - innerN} inner={innerN > 0} newN={(changes?.unstaged.filter((e) => e.untracked).length ?? 0) - innerN} blocked={stashWhy} git={gitHere} report={setStatus} onReload={reloadWork} onClose={closeSheet} />
      )}
      {pushTrack && (
        <PushDialog key={pushFor} repo={repo} local={pushFor} upstream={pushTrack.upstream} ahead={pushTrack.track.ahead} behind={pushTrack.track.behind} remoteBranches={rail.remote} remotes={rail.names} tags={tags} locals={rail.local.map((l) => l.name)} onCancel={closePush} onPush={doPush} />
      )}
      {repo && dlg?.k === 'branch' && (
        <BranchDialog tab={dlg.tab} repo={repo} branch={branch} locals={rail.local} remotes={rail.remote} startHash={dlg.at ?? pickedNow() ?? ''} startRef={dlg.from} startName={dlg.name} exec={dialogExec} switchTo={switchTo} done={done} report={setStatus} leaveOk={orphanOk} keepWhy={keepWhy} unborn={unbornMsg} stopped={stoppedMsg} onClose={closeDlg} />
      )}
      {repo && dlg?.k === 'merge' && (
        <MergeDialog repo={repo} branch={branch} locals={rail.local.map((l) => l.name)} remotes={rail.remote} tags={tags} initial={dlg.src} done={done} report={setStatus} kept={() => setStatus(keptMsg(), true)} onClose={closeDlg} />
      )}
      {repo && dlg?.k === 'tag' && <TagDialog startHash={dlg.at ?? pickedNow() ?? ''} locals={rail.local.map((l) => l.name)} tags={tags} remote={rail.names[0] ?? ''} unborn={unbornMsg} exec={dialogExec} onClose={closeDlg} />}
      {repo && dlg?.k === 'discard' && <DiscardDialog entries={discardEntries} note={discardNote} onDiscard={discardRun} onClose={closeDlg} />}
      {repo && dlg?.k === 'pull' && curTrack?.upstream && (
        <PullDialog repo={repo} branch={branch!} upstream={curTrack.upstream} ahead={curTrack.track.ahead} behind={curTrack.track.behind} onClose={closeDlg}
          onPull={(how) => { closeDlg(); pullRun([how === 'rebase' ? '--rebase' : '--no-rebase']); }} />
      )}
      {repo && blame && (
        <BlameModal key={`${blame.rev}:${blame.file}`} repo={repo} file={blame.file} rev={blame.rev} onClose={() => setBlame(null)}
          onPick={(hash) => { setBlame(null); closeSheet(); showCommit(hash); }} />
      )}
      {repo && conflictFile && (
        <ConflictModal sides={sides} branch={branch} nameOf={(h) => metaOf(h)?.refs.find((n) => remotes.has(n))} key={`${repo}\n${conflictFile}`} repo={repo} file={conflictFile} onClose={() => setConflictFile(null)}
          onError={(m) => setStatus(t('{what} 실패: {err}', { what: t('충돌 해결'), err: m }), true)}
          onDone={() => { const f = conflictFile; setConflictFile(null); exec(['add', '--', f], t('{file} 충돌 해결', { file: f.slice(f.lastIndexOf('/') + 1) })); }} />
      )}
      {repo && cmp && <CompareModal key={`${cmp.base}:${cmp.target}`} repo={repo} git={git} base={cmp.base} target={cmp.target} fresh={changes?.unstaged.filter((e) => e.untracked).length ?? 0}
        nameOf={(h) => { const r = metaOf(h)?.refs.filter((n) => n !== 'HEAD' && !n.endsWith('/HEAD')) ?? []; return (r.find((n) => n.startsWith('tag: ')) ?? r[0])?.replace('tag: ', ''); }} onClose={() => setCmp(null)} />}
      {repo && dlg?.k === 'reflog' && (
        <ReflogDialog git={git} loaded={(h) => commits.length >= limit || commits.some((c) => c.hash === h)} onClose={closeDlg}
          onBranch={(hash) => setDlg({ k: 'branch', tab: 'new', at: hash })}
          onShow={(hash) => { closeDlg(); showCommit(hash); }}
          onCopy={(hash) => copy(hash, t('SHA 복사됨: {hash}', { hash: hash.slice(0, 10) }))} />
      )}
      {repo && dlg?.k === 'ignore' && <IgnoreDialog repo={repo} exec={exec} done={done} onClose={closeDlg} />}
      {repo && dlg?.k === 'settings' && <RepoSettingsDialog repo={repo} exec={exec} known={[...authors.byRepo.values()]} onAuthor={reloadAuthors} onRemote={fetchFrom} onClose={closeDlg} />}
      {repo && dlg?.k === 'worktree' && (
        <WorktreeDialog repo={repo} home={rail.worktrees.find((w) => w.main)?.path ?? repo} branch={dlg.branch} report={setStatus} onClose={closeDlg} onDone={(p, on, hook) => { const made = t('worktree 만듦: {path}', { path: p }); if (!on) return void done(made); closeDlg(); setTop(false, p); hopTo(p).then(() => (hook ? setStatus(t('{cmd} 실패: {err}', { cmd: 'post-checkout hook', err: hook }), true) : setStatus(made))); }} />
      )}
      {repo && dlg?.k === 'rename' && (
        <PromptDialog
          title={t('branch 이름 변경')}
          label={t("'{name}' 의 새 이름", { name: dlg.name })}
          initial={dlg.name}
          validate={(v) => (v.trim() === dlg.name ? t('이름이 같습니다') : t(branchNameError(v, rail.local.map((l) => l.name).filter((n) => n !== dlg.name))))}
          submitLabel={t('이름 변경')}
          onClose={closeDlg}
          onSubmit={async (v) => { const to = fitCase(v.trim(), rail.local.map((l) => l.name).filter((n) => n !== dlg.name)); if (await exec(['branch', to.toLowerCase() === dlg.name.toLowerCase() ? '-M' : '-m', dlg.name, to], renamed(dlg.name, to))) closeDlg(); }}
        />
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
      {working > 0 && !net && <div aria-hidden className="fixed inset-x-0 top-9 z-31 h-px [animation:fade_150ms_ease_400ms_backwards]"><div className="fx-progress" /></div>}
      {/* 오류와 확인 창은 다른 창들 뒤에 그림: 같은 z-index 는 나중 것이 위라서, 창을 연 채 난 오류가 그 창에 가려지지 않게 */}
      {errDlg && <ErrorDialog {...errDlg} onClose={closeErr} onSshKey={(h) => { closeErr(); setSshDlg(h); }} />}
      {sshDlg !== null && <SshKeyDialog host={sshDlg} repo={repo} onClose={() => setSshDlg(null)} />}
      {ask && (
        <Dialog title={ask.title} danger submitLabel={ask.label} onClose={() => answer(false)} onSubmit={() => answer(true)}>
          <div className="text-caption whitespace-pre-line text-ink">{ask.text}</div>
          <pre className="m-0 max-h-48 flex-none overflow-auto rounded-btn bg-canvas px-3 py-2 font-mono text-small text-gray">{ask.files.join('\n')}</pre>
        </Dialog>
      )}
      {/* 인증 창은 맨 뒤에 그림: 같은 z-index 는 나중 것이 위라서, branch 삭제나 tag push 처럼 창을 연 채 도는 작업의 창에 가려지지 않게 */}
      <AskpassDialog />
    </div>
  );
}
