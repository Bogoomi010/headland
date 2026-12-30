// 떠 있는 창의 키보드: Esc 와 Tab
// Esc: 떠 있는 것(창, 메뉴, 목록) 가운데 맨 나중에 뜬 하나만 받음. 뒤에 있는 것이 함께 닫히지 않게 함
import { useEffect, useRef, useState, type RefObject } from 'react';

type Fn = (e: KeyboardEvent) => unknown;
const stack: { current: Fn }[] = [];
// 캡처 단계: 앱의 다른 Esc 처리보다 먼저. false 를 돌려주면 받지 않은 것으로 보고 그대로 흘려보냄
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !stack.length) return;
  // 단추에 붙어 열린 목록 안에 포커스가 있었으면, 닫힌 뒤에는 그 단추로 (목록과 함께 사라지면 Tab 이 맨 처음부터 다시 돎)
  let at = document.activeElement, opener: HTMLElement | null = null;
  while (at && !opener) { opener = at.querySelector(':scope > [aria-haspopup][aria-expanded="true"]'); at = at.parentElement; }
  if (stack[stack.length - 1].current(e) === false) return;
  e.stopImmediatePropagation();
  requestAnimationFrame(() => { if (document.activeElement === document.body) opener?.focus({ preventScroll: true }); });
}, true);

export function useEsc(fn: Fn, on = true) {
  const f = useRef(fn);
  f.current = fn;
  useEffect(() => {
    if (!on) return;
    stack.push(f);
    return () => { stack.splice(stack.indexOf(f), 1); };
  }, [on]);
}

// 단추에 붙어 열린 목록: 바깥을 누르거나 안에 있던 초점이 Tab 으로 나가면 닫음 (떠 있으면 초점이 그 뒤에 숨음). box 는 단추까지 감싼 것
export function useAway(box: RefObject<HTMLElement | null>, close: () => void, on: boolean) {
  const f = useRef(close);
  f.current = close;
  useEffect(() => {
    if (!on) return;
    const inside = (n: EventTarget | null) => n instanceof Node && !!box.current?.contains(n);
    const down = (e: Event) => { if (!inside(e.target)) f.current(); };
    const tab = (e: KeyboardEvent) => { if (e.key === 'Tab' && inside(document.activeElement)) setTimeout(() => { if (!inside(document.activeElement)) f.current(); }); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', tab);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', tab); };
  }, [on, box]);
}

// 포커스: 창을 열면 창 안으로(first 가 있으면 그 칸, 없으면 창 자체), Tab 은 맨 나중에 뜬 창 안에서만 돌고, 닫으면 있던 자리로
const boxes: HTMLElement[] = [];
window.addEventListener('keydown', (e) => {
  const el = boxes[boxes.length - 1];
  // 누른 단추가 사라지면(hunk stage 등) 포커스가 body 로 떨어짐: 다음 키는 다시 창이 받게
  if (el && document.activeElement === document.body) (el.querySelector<HTMLElement>('[data-scroll]') ?? el).focus({ preventScroll: true });
  const at = document.activeElement;
  if (e.key !== 'Tab' || at?.closest('[role="menu"]')) return;
  if (!el) { skipCovered(e, at); return; }
  const els = [...el.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea')].filter((x) => !x.matches(':disabled') && x.offsetParent);
  const more = el.contains(at) && els.some((x) => at!.compareDocumentPosition(x) & (e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING));
  if (!more) { e.preventDefault(); els[e.shiftKey ? els.length - 1 : 0]?.focus(); }
}, true);

// 옆에 붙는 변경 내용(data-diff-side)은 창이 아니라 Tab 을 가두지 않음: 대신 그 뒤에 덮여 안 보이는 곳은 건너뜀 (안 보이는 단추가 눌리지 않게).
// 덮였는지는 그것이 든 패널의 가운데로 봄 (패널 안에서 스크롤 밖에 있는 줄도 함께)
function skipCovered(e: KeyboardEvent, at: Element | null) {
  const side = document.querySelector('[data-diff-side]');
  if (!side || !at || at === document.body) return;
  const covered = (x: Element) => {
    if (side.contains(x)) return false;
    const r = (x.closest('aside') ?? x).getBoundingClientRect();
    return side.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  };
  const all = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex="0"]')].filter((x) => !x.matches(':disabled, [tabindex="-1"]') && x.checkVisibility({ visibilityProperty: true }));
  if (e.shiftKey) all.reverse();
  const rest = all.filter((x) => at.compareDocumentPosition(x) & (e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING));
  if (!rest.length || !covered(rest[0])) return;
  e.preventDefault();
  (rest.find((x) => !covered(x)) ?? all.find((x) => !covered(x)))?.focus();
}

export function useTrap(box: RefObject<HTMLElement | null>, first = '') {
  const [from] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    const el = box.current!;
    boxes.push(el);
    if (!el.contains(document.activeElement)) ((first && el.querySelector<HTMLElement>(first)) || el).focus({ preventScroll: true });
    const back = () => { if (from?.isConnected) from.focus({ preventScroll: true }); };
    // 바깥을 눌러(mousedown) 닫으면 그 누름이 뒤이어 포커스를 body 로 옮기므로 한 번 더
    return () => { boxes.splice(boxes.indexOf(el), 1); back(); requestAnimationFrame(() => { if (document.activeElement === document.body) back(); }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 열 때 한 번
  }, []);
}
