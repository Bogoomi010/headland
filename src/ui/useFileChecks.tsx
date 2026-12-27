// 변경 파일 목록의 체크 선택과 끌기 (심플 변경 창, 노멀 변경사항 창 공용)
// 체크는 체크박스를 눌러야만: 누르면 켜거나 끄고, Shift 는 앞서 누른 줄부터 범위, 누른 채 위아래로 끌면 지나간 줄을 한꺼번에
// 줄을 다른 카드(data-zone 이 s 또는 u 인 요소) 위에 놓으면 move (체크한 줄을 끌면 그 카드에서 체크한 것 전부)
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Entry } from '../lib/changes';
import { useEsc } from './useEsc';
import { t } from '../i18n';

// key: 카드까지 포함한 이름 ('s:파일' 또는 'u:파일'). 일부만 stage 된 파일은 두 카드에 모두 나옴
export type CheckRow = { key: string; staged: boolean; e: Entry };
export const rowKey = (staged: boolean, file: string) => (staged ? 's:' : 'u:') + file;
type Mark = 'all' | 'some' | 'none';
const baseName = (f: string) => f.replace(/\/$/, '').split('/').pop()!; // 안에 다른 저장소가 있는 폴더는 '이름/'

function Check({ mark, label, onChange }: { mark: Mark; label: string; onChange: (shift: boolean) => void }) {
  return <input type="checkbox" aria-label={label} checked={mark === 'all'} ref={(el) => { if (el) el.indeterminate = mark === 'some'; }} onChange={(e) => onChange((e.nativeEvent as MouseEvent).shiftKey)} className="size-3.5 flex-none cursor-pointer accent-brand" />;
}

// rows: 화면에 놓인 순서 (Shift 범위와 끌어서 체크가 이 순서를 따름)
export function useFileChecks<R extends CheckRow>(rows: R[], move: (fromStaged: boolean, files: string[]) => void) {
  // 체크한 줄. 목록이 새로 불려오면 남아 있는 줄만 유지 (stage 된 파일은 이름이 u: 에서 s: 로 바뀌어 저절로 빠짐)
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState('');
  useEffect(() => { setSel((s) => { const left = new Set(rows.filter((r) => s.has(r.key)).map((r) => r.key)); return left.size === s.size ? s : left; }); }, [rows]);
  // 체크박스를 누름: 그 줄을 켜거나 끔. Shift 는 앞서 누른 줄부터 여기까지 모두 켬
  const toggle = (key: string, shift: boolean) => {
    const keys = rows.map((r) => r.key);
    const i = keys.indexOf(anchor), j = keys.indexOf(key);
    setAnchor(key);
    if (shift && i >= 0) return setSel((s) => new Set([...s, ...keys.slice(Math.min(i, j), Math.max(i, j) + 1)]));
    setSel((s) => { const x = new Set(s); if (x.has(key)) x.delete(key); else x.add(key); return x; });
  };
  const inZone = (staged: boolean) => rows.filter((r) => r.staged === staged);
  const checkedIn = (staged: boolean) => inZone(staged).filter((r) => sel.has(r.key));
  const toggleZone = (staged: boolean) => {
    const keys = inZone(staged).map((r) => r.key);
    const all = keys.every((k) => sel.has(k));
    setSel((s) => { const x = new Set(s); for (const k of keys) { if (all) x.delete(k); else x.add(k); } return x; });
  };

  // 체크박스에서 누른 채 위아래로 끌면 지나간 줄을 한꺼번에 체크(처음 줄이 체크돼 있었으면 해제). 같은 카드 안에서만, 되돌아가면 그만큼 되돌림
  // ponytail: 끄는 동안 목록이 저절로 스크롤되지는 않음. 긴 목록에서 필요해지면 가장자리 자동 스크롤 추가
  const painted = useRef(false); // 끌어서 칠한 직후에 오는 체크박스 click 은 치지 않음
  const onCheckDown = (ev: RPointerEvent, r: R) => {
    if (ev.button !== 0) return;
    const zone = inZone(r.staged).map((x) => x.key);
    const from = zone.indexOf(r.key);
    const base = new Set(sel);
    const turnOn = !sel.has(r.key);
    const onMove = (e: PointerEvent) => {
      const key = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-key]')?.dataset.key;
      const to = key ? zone.indexOf(key) : -1;
      if (to < 0 || (to === from && !painted.current)) return;
      painted.current = true;
      const x = new Set(base);
      for (const k of zone.slice(Math.min(from, to), Math.max(from, to) + 1)) { if (turnOn) x.add(k); else x.delete(k); }
      setSel(x);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.setTimeout(() => { painted.current = false; }, 0);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // 줄 끌기: 6px 넘게 움직이면 시작. 다른 카드 위에서 놓으면 옮김. HTML 끌어 놓기는 Tauri 가 창 단위로 가로채므로 포인터 이벤트로 직접 처리
  // 체크박스와 data-nodrag 를 단 요소(줄 안의 버튼)에서는 시작하지 않음
  const [drag, setDrag] = useState<{ label: string; from: boolean; x: number; y: number; over: boolean | null } | null>(null);
  const stop = useRef(() => {});
  useEsc(() => stop.current(), !!drag); // 끄는 중의 Esc 는 끌기만 그만둠 (변경 창은 그대로)
  const dragged = useRef(false); // 끈 직후에 오는 줄 click 은 치지 않음 (줄을 누르면 변경 내용이 열리는 화면용)
  const onRowDown = (ev: RPointerEvent, r: R) => {
    if (ev.button !== 0 || (ev.target as Element).closest('input, [data-nodrag]')) return;
    const x0 = ev.clientX, y0 = ev.clientY;
    const files = (sel.has(r.key) ? checkedIn(r.staged) : [r]).map((x) => x.e.file);
    const label = files.length > 1 ? t('파일 {n}개', { n: files.length }) : baseName(files[0]);
    let on = false, off = false; // off: Esc 로 그만둠
    const zoneAt = (e: PointerEvent) => { const z = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-zone]')?.dataset.zone; return z ? z === 's' : null; };
    const onMove = (e: PointerEvent) => {
      if (off || (!on && Math.hypot(e.clientX - x0, e.clientY - y0) < 6)) return;
      on = true;
      setDrag({ label, from: r.staged, x: e.clientX, y: e.clientY, over: zoneAt(e) });
    };
    const onUp = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDrag(null);
      if (!on) return;
      dragged.current = true;
      window.setTimeout(() => { dragged.current = false; }, 0);
      if (!off && e.type === 'pointerup' && zoneAt(e) === !r.staged) move(r.staged, files);
    };
    stop.current = () => { off = true; setDrag(null); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return {
    sel, setSel, inZone, checkedIn, onRowDown, dragged,
    dragging: !!drag,
    // 줄 맨 앞의 체크박스 칸 (줄의 클릭, 더블클릭으로 번지지 않게 막음)
    checkCell: (r: R) => (
      <span className="flex" onPointerDown={(ev) => onCheckDown(ev, r)} onClick={(ev) => ev.stopPropagation()} onDoubleClick={(ev) => ev.stopPropagation()}>
        <Check mark={sel.has(r.key) ? 'all' : 'none'} label={r.e.file} onChange={(shift) => { if (!painted.current) toggle(r.key, shift); }} />
      </span>
    ),
    // 카드 머리의 전체 선택: 일부만 체크되면 − 표시
    zoneCheck: (staged: boolean, label: string) => {
      const all = inZone(staged).length, n = checkedIn(staged).length;
      return <Check mark={!n ? 'none' : n === all ? 'all' : 'some'} label={label} onChange={() => toggleZone(staged)} />;
    },
    // 끄는 중이면 반대쪽 카드가 놓을 자리: 카드 테두리
    zoneCls: (staged: boolean) => (drag && drag.from !== staged ? (drag.over === staged ? 'border-brand outline-2 outline-brand' : 'border-dashed border-brand') : 'border-line'),
    // 끄는 동안 포인터를 따라다니는 이름표 (놓을 자리 판정을 가리지 않게 포인터 이벤트 없음). transform 이 걸린 요소 밖에 그릴 것
    dragLabel: drag && <div style={{ left: drag.x + 12, top: drag.y + 10 }} className="pointer-events-none fixed z-40 max-w-56 truncate rounded-chip border border-line bg-surface px-2 py-1 text-small text-ink shadow-subtle">{drag.label}</div>,
  };
}
