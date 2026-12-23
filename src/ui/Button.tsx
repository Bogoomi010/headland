// 버튼: 모든 변형이 rounded-btn (알약 금지)
import type { ButtonHTMLAttributes } from 'react';

// 포인트색 버튼: subtle = 보라(주된 동작), danger = 빨강(되돌리기 어려운 동작)
export type ButtonVariant = 'primary' | 'outline' | 'subtle' | 'danger' | 'white' | 'secondary';
type Size = 'xs' | 'sm' | 'md';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'rounded-btn bg-brand text-white hover:bg-brand-dark',
  outline: 'rounded-btn border border-brand-dark bg-surface text-brand-dark hover:bg-brand-subtle',
  subtle: 'rounded-btn bg-brand-subtle text-brand hover:bg-brand/25',
  danger: 'rounded-btn bg-danger-subtle text-danger hover:bg-danger/25',
  white: 'rounded-[calc(var(--radius-btn)-2px)] bg-surface text-ink shadow-subtle hover:bg-fill',
  secondary: 'rounded-btn bg-fill text-ink hover:bg-neutral-subtle',
};
const SIZE: Record<Size, string> = {
  xs: 'px-2 py-0.5 text-small',
  sm: 'px-3 py-1 text-caption',
  md: 'px-4 py-2 text-body',
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: Size };

export default function Button({ variant = 'secondary', size = 'sm', className = '', type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      data-btn={variant}
      data-size={size}
      {...rest}
      className={`inline-flex items-center justify-center gap-1 whitespace-nowrap font-medium transition-[color,background-color,border-color,filter] enabled:active:brightness-85 disabled:cursor-default disabled:opacity-40 ${VARIANT[variant]} ${SIZE[size]} ${className}`}
    />
  );
}
