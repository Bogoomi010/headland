// 분할 선택: bg-fill 바탕에 활성 칸만 흰색 + shadow-micro
import type { ReactNode } from 'react';

export type SegItem<T extends string> = { key: T; label: ReactNode; title?: string; sort?: 'ascending' | 'descending' };

export default function Segmented<T extends string>({ items, value, onChange, label, small = false }: {
  items: SegItem<T>[]; value: T | null; onChange: (k: T) => void; label: string; small?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-btn bg-fill p-0.5">
      {items.map((it) => {
        const on = it.key === value;
        return (
          <button
            key={it.key}
            type="button"
            title={it.title}
            aria-sort={on ? it.sort : undefined}
            onClick={() => onChange(it.key)}
            className={`flex-none whitespace-nowrap rounded-[calc(var(--radius-btn)-2px)] transition-colors ${small ? 'px-2.5 py-0.5 text-small' : 'px-3 py-1 text-caption'} ${
              on ? 'bg-surface font-semibold text-brand shadow-micro' : 'text-gray hover:text-ink'
            }`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
