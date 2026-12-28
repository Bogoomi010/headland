const first = (s: string) => [...s][0] ?? '?'; // 이모지도 반으로 잘리지 않게 글자 단위로

export default function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const ini = /[A-Za-z]/.test(name[0] ?? '') && words.length > 1 ? first(words[0]) + first(words[1]) : first(name.trim());
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  // text-white!: 섬 화면에서 고른 줄, 마우스를 올린 줄의 글자색 규칙(isle.css)이 머리글자까지 남색으로 바꿔 어두운 동그라미 위에서 안 보임
  return (
    <span
      title={name}
      style={{ background: `hsl(${h} 45% 32%)` }}
      className="inline-grid size-5 flex-none place-items-center rounded-full text-[10px] font-bold text-white!"
    >
      {ini.toUpperCase()}
    </span>
  );
}
