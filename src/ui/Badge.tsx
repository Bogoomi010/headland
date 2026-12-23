// 배지: 6~8px 반경
import type { HTMLAttributes } from 'react';

export type BadgeVariant = 'success' | 'neutral' | 'warn' | 'danger' | 'brand';

const VARIANT: Record<BadgeVariant, string> = {
  success: 'rounded-badge bg-success-subtle text-success-ink',
  neutral: 'rounded-chip bg-neutral-subtle text-neutral-ink',
  warn: 'rounded-badge bg-warn-subtle text-warn',
  danger: 'rounded-badge bg-danger-subtle text-danger',
  brand: 'rounded-badge bg-brand-subtle text-[color-mix(in_srgb,var(--color-brand)_45%,var(--color-ink))]',
};

type Props = HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant };

export default function Badge({ variant = 'neutral', className = '', ...rest }: Props) {
  return <span data-badge={variant} {...rest} className={`inline-block flex-none whitespace-nowrap px-2 py-px text-micro font-medium ${VARIANT[variant]} ${className}`} />;
}
