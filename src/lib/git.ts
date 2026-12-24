// git 호출 래퍼와 작은 유틸 (React 의존 없음)
import { invoke } from '@tauri-apps/api/core';
import { confirm as confirmDialog } from '@tauri-apps/plugin-dialog';
import { t } from '../i18n';
import { hueOf } from '../graph';

export type Report = (msg: string, err?: boolean) => void;
export type Git = (args: string[], quiet?: boolean) => Promise<string | null>;

// 오류 창에 낼 글 ('<제목>: <내용>'). 충돌은 실패가 아니라 고르면 이어지는 일이라 제목을 달리함
export const failText = (cmd: string, err: string) => (/^CONFLICT/m.test(err) ? t('{cmd} 충돌: {err}', { cmd, err }) : t('{cmd} 실패: {err}', { cmd, err }));

export async function runGit(repo: string, args: string[], report: Report, quiet = false): Promise<string | null> {
  if (!repo) { report(t('저장소를 먼저 여세요'), true); return null; }
  try {
    return await invoke<string>('git', { repo, args });
  } catch (e) {
    if (!quiet) report(failText(`git ${args[0]}`, String(e).trim()), true);
    return null;
  }
}

// 실패 메시지가 필요한 호출용 (예: 병합되지 않은 브랜치 삭제 → 강제 삭제 제안). 상태줄 보고는 호출부 몫
export async function tryGit(repo: string, args: string[]): Promise<{ ok: true; out: string } | { ok: false; err: string }> {
  try {
    return { ok: true, out: await invoke<string>('git', { repo, args }) };
  } catch (e) {
    return { ok: false, err: String(e).trim() };
  }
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
    return await confirmDialog(message, { okLabel: t('확인'), cancelLabel: t('취소') });
  } catch {
    return false;
  } finally {
    askingNow = false;
  }
}

// '모든 branch' 로 볼 때의 범위: stash, git notes 의 메모, filter-branch 가 남긴 옛 기록은 branch 가 아니므로 히스토리에 넣지 않음
export const ALL_REFS = [...['stash', 'notes/*', 'original/*'].map((r) => `--exclude=refs/${r}`), '--all'];
export const lines =(s: string | null) => (s ?? '').split('\n').map((l) => l.replace(/\r$/, '')).filter(Boolean);

// branch 를 지우면 어디에도 남지 않는 commit (다른 branch, 원격, tag 에 없는 것): 개수와 알릴 글. 알 수 없으면 글은 ''
export async function lostBy(repo: string, names: string[]): Promise<{ n: number; text: string }> {
  const r = await tryGit(repo, ['log', '--format=%h %s', ...names.map((n) => `refs/heads/${n}`), '--not', ...names.map((n) => `--exclude=${n}`), '--branches', '--remotes', '--tags']);
  if (!r.ok) return { n: 0, text: '' };
  const ls = lines(r.out), n = ls.length;
  return { n, text: n ? `${t('다른 branch, tag, 원격에 없어 함께 사라지는 commit {n}개:', { n })}\n${ls.slice(0, 5).join('\n')}${n > 5 ? '\n…' : ''}` : t('commit은 모두 다른 branch나 tag, 원격에 남아 있습니다.') };
}

// i18n.ts 와 서로 import 하므로 호이스팅되는 function 선언으로 둠 (어느 쪽이 먼저 평가돼도 i18n 최상위의 lsGet 호출이 안전)
export function lsGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
export function lsSet(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* 무시 */ } }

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
