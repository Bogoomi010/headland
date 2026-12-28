// 다국어 순수 로직 (Vite 없이 node 검사에서도 쓰려고 i18n.ts 와 분리)

export const fill = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;

/** 영어 복수형: 값이 1 인 자리 뒤의 명사를 단수로 ('{n} changed files' → '{n} changed file') */
export const singular = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\} ((?:\w+ )?)(\w+?)(?:(ch)es|(ie)s|s)\b(?!\()/g, (m, k, adj, noun, ch, ie) => (vars[k] === 1 ? `{${k}} ${adj}${noun}${ch ?? (ie ? 'y' : '')}` : m));

/** 실행 중 받은 문장 번역기: 정확히 같은 키 → {자리}가 있는 키를 패턴으로 맞춰 자리 값을 옮김 */
export function makeTx(dict: Record<string, string>) {
  const patterns = Object.keys(dict).filter((k) => /\{\w+\}/.test(k)).map((key) => {
    const names: string[] = [];
    const src = key.split(/(\{\w+\})/).map((s) => {
      const m = /^\{(\w+)\}$/.exec(s);
      if (m) { names.push(m[1]); return '([\\s\\S]*?)'; }
      return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    return { re: new RegExp(`^${src}$`), key, names, fixed: key.replace(/\{\w+\}/g, '').length };
  }).sort((a, b) => b.fixed - a.fixed); // 고정 글자가 긴(더 구체적인) 키부터: 'git 실행 실패: {e}' 가 '{cmd} 실패: {err}' 에 먼저 걸려 반만 번역되지 않게
  return (msg: string): string => {
    if (!msg) return msg;
    if (dict[msg]) return dict[msg];
    for (const p of patterns) {
      const m = p.re.exec(msg);
      if (m) return fill(dict[p.key], Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]])));
    }
    return msg;
  };
}
