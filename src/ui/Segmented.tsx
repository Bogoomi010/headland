// 분할 선택: bg-fill 바탕에 활성 칸만 흰색 + shadow-micro. 흰 바탕은 칸을 바꿀 때 옆으로 미끄러짐
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export type SegItem<T extends string> = { key: T; label: ReactNode; title?: string; sort?: 'ascending' | 'descending' };

export default function Segmented<T extends string>({ items, value, onChange, label, small = false }: {
  items: SegItem<T>[]; value: T | null; onChange: (k: T) => void; label: string; small?: boolean;
}) {
  // 흰 바탕 위치: 활성 칸의 위치와 너비를 따라감. 글자가 숨거나 다시 보여 칸 너비가 바뀌어도 따라가게 묶음 크기를 지켜봄
  const box = useRef<HTMLDivElement>(null);
  const [th, setTh] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const g = box.current;
    if (!g) return;
    const place = () => {
      const b = g.querySelector<HTMLElement>('[data-on]');
      setTh(b ? { left: b.offsetLeft, width: b.offsetWidth } : null);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(g);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div ref={box} role="group" data-seg="" aria-label={label} className="relative inline-flex gap-0.5 rounded-btn bg-fill p-0.5">
      {th && <span aria-hidden style={th} className="absolute inset-y-0.5 rounded-[calc(var(--radius-btn)-2px)] bg-surface shadow-micro transition-[left,width] duration-200 ease-out motion-reduce:transition-none" />}
      {items.map((it) => {
        const on = it.key === value;
        return (
          <button
            key={it.key}
            type="button"
            title={it.title}
            data-on={on || undefined}
            aria-sort={on ? it.sort : undefined}
            onClick={() => onChange(it.key)}
            className={`relative flex-none whitespace-nowrap rounded-[calc(var(--radius-btn)-2px)] transition-colors ${small ? 'px-2.5 py-0.5 text-small' : 'px-3 py-1 text-caption'} ${
              on ? 'font-semibold text-brand' : 'text-gray hover:text-ink'
            }`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
