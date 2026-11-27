export default function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const ini = /[A-Za-z]/.test(name[0] ?? '') && words.length > 1 ? words[0][0] + words[1][0] : (name.trim()[0] ?? '?');
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return (
    <span
      title={name}
      style={{ background: `hsl(${h} 45% 42% / 0.9)` }}
      className="inline-grid size-5 flex-none place-items-center rounded-full text-[10px] font-bold text-white"
    >
      {ini.toUpperCase()}
    </span>
  );
}
