// 켜고 끄는 토글 스위치 (버튼이 아니므로 완전한 둥근 모양 허용)
type Props = { checked: boolean; onChange: (v: boolean) => void; label: string };

export default function Switch({ checked, onChange, label }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 flex-none rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${checked ? 'bg-brand' : 'bg-neutral-subtle'}`}
    >
      <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-micro transition-transform duration-150 ${checked ? 'translate-x-4' : ''}`} />
    </button>
  );
}
