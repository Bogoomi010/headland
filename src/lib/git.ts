// git 호출 래퍼와 작은 유틸 (React 의존 없음)
import { invoke } from '@tauri-apps/api/core';
import { confirm as confirmDialog } from '@tauri-apps/plugin-dialog';
import { t } from '../i18n';
import { hueOf } from '../graph';
import { momentary } from './gitHint';

export type Report = (msg: string, err?: boolean) => void;
export type Git = (args: string[], quiet?: boolean) => Promise<string | null>;

// 오류 창에 낼 글 ('<제목>: <내용>'). 충돌은 실패가 아니라 고르면 이어지는 일이라 제목을 달리함
export const failText = (cmd: string, err: string) => (/^CONFLICT/m.test(err) ? t('{cmd} 충돌: {err}', { cmd, err }) : t('{cmd} 실패: {err}', { cmd, err }));

// git 명령을 부르는 곳. 잠깐의 실패(momentary)는 조금 뒤에 두 번까지 다시 함
async function call(repo: string, args: string[]): Promise<string> {
  for (const wait of [200, 500]) {
    try { return await invoke<string>('git', { repo, args }); }
    catch (e) {
      // sparse-checkout 범위 밖 파일(merge 충돌 때 git 이 꺼냄)은 --sparse 없이는 stage 되지 않아 merge 를 끝낼 수 없음: 화면에서 직접 고른 파일이라 묻지 않고 다시 함
      if ((args[0] === 'add' || args[0] === 'rm') && !args.includes('--sparse') && /outside of your sparse-checkout/i.test(String(e))) return call(repo, [args[0], '--sparse', ...args.slice(1)]);
      if (!momentary(args, String(e))) throw e;
    }
    await new Promise((r) => setTimeout(r, wait));
  }
  return invoke<string>('git', { repo, args });
}

export async function runGit(repo: string, args: string[], report: Report, quiet = false): Promise<string | null> {
  if (!repo) { report(t('저장소를 먼저 여세요'), true); return null; }
  try {
    return await call(repo, args);
  } catch (e) {
    if (!quiet) report(failText(`git ${args[0]}`, String(e).trim()), true);
    return null;
  }
}

// 실패 메시지가 필요한 호출용 (예: 병합되지 않은 브랜치 삭제 → 강제 삭제 제안). 상태줄 보고는 호출부 몫
export async function tryGit(repo: string, args: string[]): Promise<{ ok: true; out: string } | { ok: false; err: string }> {
  try {
    return { ok: true, out: await call(repo, args) };
  } catch (e) {
    return { ok: false, err: String(e).trim() };
  }
}

// 네트워크 명령 취소: 백엔드가 git 프로세스 번호를 적기 전의 net_cancel 은 그냥 끝나므로, going 인 동안(그 작업이 끝날 때까지) 다시 보냄
export function cancelNet(clone: boolean, going: () => boolean) {
  if (!going()) return;
  invoke('net_cancel', { clone }).catch(() => {});
  setTimeout(() => cancelNet(clone, going), 200);
}

// 확인 창: 확인을 눌렀을 때만 true (취소, ✕, Esc, 창을 띄우지 못함은 false). window.confirm 을 직접 부르지 않음:
// Tauri 에서는 dialog 플러그인이 그것을 Promise 를 돌려주는 함수로 바꿔 끼워 늘 참으로 읽힘 (브라우저 미리보기에서만 원래 것)
// 한 번에 하나만 띄우고, 떠 있는 동안 부른 것은 묻지 않고 false. 떠 있는 동안 asking() 이 참: 저장소를 바꾸는 입구들이 보고 받지 않음
let askingNow = false;
export const asking = () => askingNow;
export async function askOk(message: string): Promise<boolean> {
  if (askingNow) return false;
  askingNow = true;
  try {
    if (!('__TAURI_INTERNALS__' in window)) return window.confirm(message);
    // 창에 스크롤이 없어 아주 긴 줄(제목이 수천 자인 stash, commit)은 버튼을 화면 밖으로 밀어냄: 300자에서 자름 (반으로 잘린 이모지는 뺌)
    const short = message.replace(/^(.{300}).+$/gm, '$1…').replace(/[\ud800-\udbff](?=…)/g, '');
    return await confirmDialog(short, { okLabel: t('확인'), cancelLabel: t('취소') });
  } catch {
    return false;
  } finally {
    askingNow = false;
  }
}

// '모든 branch' 로 볼 때의 범위: stash, git notes 의 메모, filter-branch 가 남긴 옛 기록은 branch 가 아니므로 히스토리에 넣지 않음
export const ALL_REFS = [...['stash', 'notes/*', 'original/*'].map((r) => `--exclude=refs/${r}`), '--all'];
export const lines =(s: string | null) => (s ?? '').split('\n').map((l) => l.replace(/\r$/, '')).filter(Boolean);

// 확인 창, 오류 창에 적는 목록: 길면 창의 버튼이 화면 밖으로 나가므로 12개까지
export const list = (xs: string[]) => xs.slice(0, 12).join('\n') + (xs.length > 12 ? '\n' + t('… 외 {n}개', { n: xs.length - 12 }) : '');

// branch 를 지우면 어디에도 남지 않는 commit (다른 branch, 원격, tag 에 없는 것): 개수와 알릴 글. 알 수 없으면(branch 가 많아 명령줄 한도를 넘는 것 등) 확인하지 못했다고 알림
// gone: 함께 지우는 원격 branch (origin/foo). 그것과, 그것을 가리킬 수 있는 origin/HEAD 는 남는 쪽으로 세지 않음
export async function lostBy(repo: string, names: string[], gone: string[] = []): Promise<{ n: number; text: string }> {
  const r = await tryGit(repo, ['log', '--format=%h %s', ...names.map((n) => `refs/heads/${n}`), '--not', ...names.map((n) => `--exclude=${n}`), '--branches', ...(gone.length ? [...gone, '*/HEAD'] : []).map((n) => `--exclude=${n}`), '--remotes', '--tags']);
  return lostText(r);
}
// 사라지는 commit 을 읽은 git log --format=%h %s 의 결과로 만드는 개수와 알릴 글 (lostBy 와 worktree 제거가 함께 씀)
export function lostText(r: Awaited<ReturnType<typeof tryGit>>): { n: number; text: string } {
  if (!r.ok) return { n: 0, text: t('함께 사라지는 commit이 있는지 확인하지 못했습니다.') };
  const ls = lines(r.out), n = ls.length;
  return { n, text: n ? `${t('다른 branch, tag, 원격에 없어 함께 사라지는 commit {n}개:', { n })}\n${ls.slice(0, 5).join('\n')}${n > 5 ? '\n…' : ''}` : t('commit은 모두 다른 branch나 tag, 원격에 남아 있습니다.') };
}

// i18n.ts 와 서로 import 하므로 호이스팅되는 function 선언으로 둠 (어느 쪽이 먼저 평가돼도 i18n 최상위의 lsGet 호출이 안전)
export function lsGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
// 말풍선 창은 읽기만: 옛 자료로 그리는 지도가 섬 자리 같은 기억을 덮지 않게
export function lsSet(k: string, v: string) { try { if (location.search === '?win=bubble') return; localStorage.setItem(k, v); } catch { /* 무시 */ } }

// 레인 색 0..99: 색상은 황금각(137.5°)으로 흩어 이웃 번호끼리도 멀게, 밝기 3단계로 한 번 더 구별. 채도, 밝기 기준은 테마(--lane-s/--lane-l)
const LIGHT_STEP = [0, -8, 8];
// --lane-h0, --lane-k: 배경 그림이 있을 때 lib/background.ts 가 넣는 값. 바탕색과 겹치는 색상 구간을 빼고 남은 호에 펴 놓음 (없으면 원래 배치)
export const laneVar = (i: number) => `hsl(calc(var(--lane-h0, 0) + ${hueOf(i)} * var(--lane-k, 1)) var(--lane-s) calc(var(--lane-l) + ${LIGHT_STEP[i % 3]}%))`;

const pad = (n: number) => String(n).padStart(2, '0');
export function fmtDate(sec: number, withTime = false): string {
  const d = new Date(sec * 1000);
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime ? `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}` : day;
}
export function relTime(sec: number, now = Date.now() / 1000): string {
  const d = now - sec;
  if (d < -3600) return fmtDate(sec); // 시계가 어긋난 PC 에서 만든 미래의 commit (조금 앞선 것은 '방금')
  if (d < 60) return t('방금');
  if (d < 3600) return t('{n}분 전', { n: Math.floor(d / 60) });
  if (d < 86400) return t('{n}시간 전', { n: Math.floor(d / 3600) });
  if (d < 86400 * 7) return t('{n}일 전', { n: Math.floor(d / 86400) });
  return fmtDate(sec);
}

// 원격의 끝이 이 branch 가 거쳐 온 commit 이면 이미 push 한 것을 고쳐 쓴 것: 그때 할 일의 안내 ('' = 아님). 원격이 앞서 있거나 push 가 거부됐을 때만 부름.
// 이때 pull 하라고 하면 고치기 전의 commit 이 다시 합쳐짐
export async function rewrote(repo: string, local: string, upstream: string): Promise<string> {
  const [tip, was] = await Promise.all([tryGit(repo, ['rev-parse', '-q', '--verify', `refs/remotes/${upstream}`]), tryGit(repo, ['log', '-g', '--format=%H', `refs/heads/${local}`, '--'])]);
  return tip.ok && was.ok && lines(was.out).includes(tip.out.trim()) ? t('이미 push한 commit을 고쳐 쓴 branch입니다 (amend, rebase, reset). 고친 내용으로 원격을 바꾸려면 강제 push가 필요한데 이 앱에는 없으므로, 터미널에서 git push --force-with-lease --force-if-includes 를 실행하세요. 함께 쓰는 branch라면 먼저 알리세요. pull 하면 고치기 전의 commit이 다시 합쳐집니다.') : '';
}
