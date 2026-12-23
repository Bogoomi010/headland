// 화면 문구 다국어: 한국어 원문이 키. t('{n}개 선택', { n }) 처럼 {이름} 자리 채우기.
// 번역은 src/locales/*.ts 가 { en, ja, zh } 로 나눠 들고 있고 여기서 합침. 번역이 없으면 한국어 그대로
import { lsGet, lsSet } from './lib/git';
import { fill, makeTx, singular } from './i18nCore';

export type Lang = 'ko' | 'en' | 'ja' | 'zh';
type Other = Exclude<Lang, 'ko'>;
export type LocalePart = Record<Other, Record<string, string>>;

export const LANGS: { key: Lang; label: string; html: string }[] = [
  { key: 'ko', label: '한국어', html: 'ko' },
  { key: 'en', label: 'English', html: 'en' },
  { key: 'ja', label: '日本語', html: 'ja' },
  { key: 'zh', label: '中文', html: 'zh-CN' },
];

const parts = import.meta.glob<{ default: LocalePart }>('./locales/*.ts', { eager: true });
export const DICT: LocalePart = { en: {}, ja: {}, zh: {} };
for (const p of Object.values(parts)) for (const l of ['en', 'ja', 'zh'] as const) Object.assign(DICT[l], p.default[l]);

const load = (): Lang => {
  const v = lsGet('ga.lang');
  // 고른 적이 없으면 영어 (Windows 표시 언어를 따르지 않음)
  return v === 'ko' || v === 'en' || v === 'ja' || v === 'zh' ? v : 'en';
};
let lang: Lang = load();
const subs = new Set<() => void>();

export const getLang = () => lang;
export function setLang(l: Lang) {
  lang = l;
  lsSet('ga.lang', l);
  document.documentElement.lang = LANGS.find((x) => x.key === l)!.html;
  subs.forEach((f) => f());
}
export const subscribeLang = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
document.documentElement.lang = LANGS.find((x) => x.key === lang)!.html;

/** 한국어 원문 키 → 현재 언어 문구 */
export function t(ko: string, vars?: Record<string, string | number>): string {
  const s = lang === 'ko' ? ko : DICT[lang][ko] ?? ko;
  return fill(lang === 'en' && vars ? singular(s, vars) : s, vars);
}

/** 같은 한국어가 뜻이 둘일 때 (예: 상태 배지 '삭제' = Deleted, 버튼 '삭제' = Delete): '맥락|원문' 키를 먼저 찾음 */
export function tc(ctx: string, ko: string): string {
  return lang === 'ko' ? ko : DICT[lang][`${ctx}|${ko}`] ?? DICT[lang][ko] ?? ko;
}

/** 실행 중에 받은 한국어 문장(Rust 오류 등) → 현재 언어. 모르는 문장은 그대로 */
const txs: Partial<Record<Other, (m: string) => string>> = {};
export function tx(msg: string): string {
  if (lang === 'ko') return msg;
  return (txs[lang] ??= makeTx(DICT[lang]))(msg);
}
