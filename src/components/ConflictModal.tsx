// 충돌 해결 창: 충돌 파일을 충돌 구간마다 위쪽, 아래쪽, 둘 다 중에서 골라 해결. 창 전체를 덮고 Esc 나 어두운 바깥으로 닫음
// 화면은 충돌마다 고른 쪽의 번호만 보내고, 파일은 Rust(resolve_conflict)가 바이트 그대로 고침 (CP949, CRLF 유지)
import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import LineText from '../ui/LineText';
import PathLabel from '../ui/PathLabel';
import { inlineMarks, parseConflicts, type DRow } from '../lib/changes';
import { t } from '../i18n';
import Overlay from '../ui/Overlay';
import type { Sides } from './DiffPanel';

type Props = {
  repo: string;
  file: string;
  sides: Sides; // 충돌한 양쪽이 무엇인지
  branch: string; // 현재 branch ('' = HEAD 분리)
  nameOf: (hash: string) => string | undefined; // 그 commit 에 있는 원격 branch
  onDone: () => void; // 파일을 고쳐 쓴 뒤 (stage 는 부모가)
  onError: (msg: string) => void;
  onClose: () => void;
};

// 충돌 표시에 git 이 적은 이름을 알아볼 말로: stash 를 꺼낸 충돌, revert, pull 한 commit(hash 전체)
const sideName = (label: string, { sides, branch, nameOf }: Pick<Props, 'sides' | 'branch' | 'nameOf'>) => (label === 'HEAD' ? sides === 'rebase' ? t('HEAD (올라탈 branch)') : branch ? t('{name} (현재 branch)', { name: branch }) : t('HEAD (현재 branch)')
  : label === 'Updated upstream' ? t('현재 branch (commit된 내용)') : label === 'Stashed changes' ? t('내 변경 (stash에 넣었던 내용)')
  : label.startsWith('parent of ') ? t('되돌린 쪽 ({commit} 전의 내용)', { commit: label.slice(10) }) // revert
  : sides === 'rebase' && /^[0-9a-f]{7,40} \(/.test(label) ? t('내 commit {commit}', { commit: label })
  : /^[0-9a-f]{40,64}$/.test(label) ? nameOf(label) ?? t('가져온 commit {hash}', { hash: label.slice(0, 10) }) : label);
const KEEP = 3; // 충돌 앞뒤로 보여 줄 그대로인 줄 수 (나머지는 접음)

export default function ConflictModal({ repo, file, onDone, onError, onClose, ...at }: Props) {
  const [text, setText] = useState<string | null | undefined>(undefined); // undefined = 불러오는 중, null = 읽기 실패
  const [picks, setPicks] = useState<(number | undefined)[]>([]);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false); // 창이 열린 사이 파일이 바뀌어 다시 읽었음
  useEffect(() => {
    let live = true;
    invoke<string>('read_repo_file', { repo, rel: file }).then((s) => { if (live) setText(s); }, () => { if (live) setText(null); });
    return () => { live = false; };
  }, [repo, file]);
  const parts = useMemo(() => (text ? parseConflicts(text) : null), [text]);
  const total = parts?.filter((p) => p.t === 'conflict').length ?? 0;
  const left = Array.from({ length: total }, (_, i) => picks[i]).filter((p) => p === undefined).length; // 배열의 빈 칸도 세도록 번호로 하나씩 확인
  const ready = total > 0 && !left;
  const pick = (k: number, side: number) => { setStale(false); setPicks((ps) => { const x = [...ps]; x.length = total; x[k] = side; return x; }); };
  const submit = async () => {
    setBusy(true);
    try {
      // 바깥(터미널, 에이전트)에서 바뀐 파일에는 적용하지 않음: 고른 번호가 화면에 없던 충돌을 해결해 버림
      const now = await invoke<string>('read_repo_file', { repo, rel: file });
      if (now !== text) { setText(now); setPicks([]); setStale(true); }
      else {
        await invoke('resolve_conflict', { repo, rel: file, picks });
        onDone();
      }
    } catch (e) {
      onError(String(e));
    }
    setBusy(false);
  };
  const row = 'min-h-5 px-4 break-all whitespace-pre-wrap'; // 긴 줄은 접어 내림 (가로 스크롤 없이 머리 줄의 버튼이 늘 보이게)
  let k = -1; // 충돌 번호
  return (
    <Overlay onClose={onClose}>
      <section role="dialog" aria-modal="true" aria-label={t('충돌 해결')} className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
          <b className="flex-none text-caption slim:hidden">{t('충돌 해결')}</b>
          <PathLabel path={file} />
          {left > 0 && <Badge variant="danger">{t('고를 충돌 {n}곳', { n: left })}</Badge>}
          <Button size="xs" variant="primary" className="flex-none" disabled={!ready || busy} title={ready ? `git add -- ${file}` : t('충돌마다 남길 쪽을 고르세요')} onClick={submit}>{t('해결하고 stage')}</Button>
          <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        {stale && <div role="alert" className="border-b border-line bg-warn-subtle px-4 py-1.5 text-small text-ink">{t('파일이 바깥에서 바뀌어 다시 읽었습니다. 충돌을 다시 고르세요.')}</div>}
        <div data-scroll tabIndex={-1} className="flex-1 overflow-auto pb-3 font-mono text-small leading-5 outline-none">
          {text === undefined && <div className="px-4 py-3 font-sans text-gray">{t('불러오는 중…')}</div>}
          {(text === null || (text !== undefined && !total)) && <div className="px-4 py-3 font-sans text-gray">{t('이 파일은 구간별로 고를 수 없습니다. 충돌 표시가 없거나(한쪽에서 지운 파일, 바이너리), 내용에 ======= 줄이 있어 구간의 경계를 알 수 없습니다. 우클릭 메뉴에서 한쪽 내용 전체를 고르세요.')}</div>}
          <div>
            {total > 0 && parts!.map((p, i) => {
              if (p.t === 'text') {
                // 충돌과 맞닿은 쪽만 KEEP 줄씩 남기고 가운데는 접음 (파일 처음과 끝은 한쪽만)
                const head = i > 0 ? p.lines.slice(0, KEEP) : [];
                const tail = i < parts!.length - 1 ? p.lines.slice(Math.max(head.length, p.lines.length - KEEP)) : [];
                const cut = p.lines.length - head.length - tail.length;
                return (
                  <div key={i} className="text-gray">
                    {head.map((l, j) => <div key={j} className={row}><LineText s={l} /></div>)}
                    {cut > 0 && <div className="px-4 py-0.5 font-sans text-silver select-none">{t('⋯ 그대로인 {n}줄', { n: cut })}</div>}
                    {tail.map((l, j) => <div key={`t${j}`} className={row}><LineText s={l} /></div>)}
                  </div>
                );
              }
              const n = ++k;
              const cur = picks[n];
              const rows = [p.ours.map((s): DRow => ({ t: 'del', s })), p.theirs.map((s): DRow => ({ t: 'add', s }))], marks = inlineMarks(rows.flat()); // 아주 긴 줄은 두 쪽이 다른 곳부터 보임
              const side = (s: 0 | 1, label: string, lines: string[]) => (
                <div className={cur !== undefined && cur !== 2 && cur !== s ? 'opacity-35' : ''}>
                  <div className={`flex items-center gap-2 px-4 py-1 font-sans select-none ${s ? 'bg-warn-subtle' : 'bg-brand-subtle'}`}>
                    <span className="min-w-0 flex-1 truncate text-ink" title={label}>{label || (s ? t('아래쪽') : t('위쪽'))}</span>
                    <Button size="xs" variant={cur === s ? 'primary' : 'white'} aria-pressed={cur === s} onClick={() => pick(n, s)}>{t('이쪽 사용')}</Button>
                  </div>
                  {lines.map((l, j) => <div key={j} className={`${row} text-ink ${s ? 'bg-warn-subtle/40' : 'bg-brand-subtle/40'}`}><LineText s={l} mark={[marks.get(rows[s][j])?.[0] ?? 0, 0]} /></div>)}
                  {!lines.length && <div className={`${row} font-sans text-silver ${s ? 'bg-warn-subtle/40' : 'bg-brand-subtle/40'}`}>{t('(내용 없음: 이쪽은 그 줄들을 지움)')}</div>}
                </div>
              );
              return (
                <div key={i} data-conflict={n} className="my-1.5 border-y border-line">
                  <div className="flex items-center gap-2 px-4 py-1 font-sans select-none">
                    <b className="flex-1 text-ink">{t('충돌 {n}', { n: n + 1 })}</b>
                    <Button size="xs" variant={cur === 2 ? 'primary' : 'secondary'} aria-pressed={cur === 2} onClick={() => pick(n, 2)}>{t('둘 다 사용')}</Button>
                  </div>
                  {side(0, sideName(p.oursLabel, at), p.ours)}
                  {side(1, sideName(p.theirsLabel, at), p.theirs)}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </Overlay>
  );
}
