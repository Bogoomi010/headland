// node src/i18n.check.ts — 다국어 누락 검사
// 1) t('…') 키마다 en/ja/zh 번역이 있는지  2) t() 밖에 남은 한국어 문자열(주석, locales 제외)  3) 번역의 {자리} 이름이 원문과 같은지
// 4) Rust 쪽(src-tauri/src/*.rs) 한국어 오류 문장이 tx() 로 번역되는지
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fill, makeTx, singular } from './i18nCore.ts';

// tx: Rust 오류 문장을 키 패턴으로 맞춰 번역, {자리} 값 옮기기, 모르는 문장은 그대로
const txTest = makeTx({ '파일이 없습니다: {rel}': 'File not found: {rel}', "실행 파일(.{ext})은 열지 않습니다.": 'No .{ext}', '닫기': 'Close' });
assert.equal(txTest('파일이 없습니다: a/b (1).txt'), 'File not found: a/b (1).txt');
assert.equal(txTest('실행 파일(.exe)은 열지 않습니다.'), 'No .exe');
assert.equal(txTest('닫기'), 'Close');
assert.equal(txTest('fatal: not a git repository'), 'fatal: not a git repository');
assert.equal(fill('{n}개 선택, {n}', { n: 3 }), '3개 선택, 3');
assert.deepEqual(['Discard {n} changes?', '{n} changed files', 'Deleted {n} remote branches', '{n} matches', '… and {n} more'].map((s) => fill(singular(s, { n: 1 }), { n: 1 })), ['Discard 1 change?', '1 changed file', 'Deleted 1 remote branch', '1 match', '… and 1 more']);
assert.equal(singular('{n} files', { n: 2 }), '{n} files');
assert.equal(singular('{n} repositories using', { n: 1 }), '{n} repository using');
// 더 구체적인 키가 먼저: 일반 키가 앞에 있어도 반만 번역되지 않음
assert.equal(makeTx({ '{cmd} 실패: {err}': '{cmd} failed: {err}', 'git 실행 실패: {e}': 'Could not run git: {e}' })('git 실행 실패: x'), 'Could not run git: x');

const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const LANGS = ['en', 'ja', 'zh'] as const;
const dict: Record<string, Record<string, string>> = { en: {}, ja: {}, zh: {} };
const owner: Record<string, Record<string, string>> = { en: {}, ja: {}, zh: {} }; // 키 → 처음 정의한 locale 파일
const clash: string[] = []; // 같은 키를 다른 파일이 다르게 번역 (나중 파일이 이김 → 화면마다 뜻이 달라질 수 있음)
for (const f of fs.readdirSync(path.join(root, 'locales'))) {
  const part = (await import('./locales/' + f)).default;
  for (const l of LANGS) for (const [k, v] of Object.entries(part[l] as Record<string, string>)) {
    if (k in dict[l] && dict[l][k] !== v) clash.push(`${l} '${k}': ${owner[l][k]}="${dict[l][k]}" / ${f}="${v}"`);
    else if (!(k in dict[l])) owner[l][k] = f;
    dict[l][k] = v;
  }
}

const files: string[] = [];
(function walk(d: string) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) { if (f !== 'locales') walk(p); }
    else if (/\.tsx?$/.test(f) && !/\.check\.ts$/.test(f) && f !== 'i18n.ts') files.push(p);
  }
})(root);

const HANGUL = /[가-힣]/;
const keys = new Map<string, string>(); // 키 → 처음 쓴 파일
const raw: string[] = [];
for (const f of files) {
  const rel = path.relative(root, f);
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/); // 줄 끝이 CRLF 인 파일도 (\r 이 남으면 주석을 못 걷어 냄)
  lines.forEach((line, i) => {
    // t('…') 키를 먼저 뽑아 자리표시로 바꾼 뒤 주석 제거 (문자열 안 'https://' 를 주석으로 오인하지 않게)
    // 키는 소스 그대로가 아니라 JS 가 해석한 값('\n' → 줄바꿈)으로 비교
    const lit = (q: string, k: string) => { try { return Function(`return ${q}${k}${q}`)() as string; } catch { return k; } };
    // '// i18n-ok' 표시 줄: 일부러 둔 한국어 (예: 표시할 때 t() 를 거치는 라벨 표, 호출부가 번역하는 메시지)
    if (line.includes('i18n-ok')) return;
    const withKeys = line
      .replace(/\btc\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g, 'tc(')
      .replace(/\bt\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g, (_m, q, k) => { const v = lit(q, k); keys.set(v, keys.get(v) ?? rel); return 't()'; });
    const code = withKeys.replace(/(^|[^:'"`])\/\/.*$/, '$1').replace(/\/\*.*?\*\//g, '').replace(/\{\/\*.*?\*\/\}/g, '');
    if (/^\s*\*/.test(code)) return;
    const rest = code;
    if (HANGUL.test(rest)) raw.push(`${rel}:${i + 1}: ${line.trim().slice(0, 140)}`);
  });
}

const missing: string[] = [];
const badVars: string[] = [];
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
for (const [k, f] of keys) for (const l of LANGS) {
  const v = dict[l][k];
  if (v === undefined) missing.push(`${l} ${f}: ${k}`);
  else if (vars(v) !== vars(k)) badVars.push(`${l} ${f}: ${k} → ${v}`);
}

// Rust 오류 문장: 시험 코드(#[cfg(test)] 뒤)와 주석은 빼고, format 자리({…})에 아무 값이나 넣어 tx() 가 옮기는지 봄
// ponytail: `{0}` 처럼 같은 값을 두 번 쓰는 문장(rm, clean 의 형태 안내)은 값마다 키가 따로라 건너뜀
const rustTx = makeTx(dict.en);
const rustMiss: string[] = [];
const rsDir = path.join(root, '..', 'src-tauri', 'src');
for (const f of fs.readdirSync(rsDir).filter((x) => x.endsWith('.rs'))) {
  fs.readFileSync(path.join(rsDir, f), 'utf8').split('#[cfg(test)]')[0].split(/\r?\n/).forEach((line, i) => {
    for (const m of line.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
      const s = m[1];
      if (!/[가-힣]/.test(s) || s.includes('{0}') || line.slice(0, m.index).includes('//')) continue;
      const sample = s.replace(/\{[^}]*\}/g, 'X').replace(/\\n/g, '\n').replace(/\\"/g, '"');
      const got = rustTx(sample);
      if (got === sample || /[가-힣]/.test(got)) rustMiss.push(`${f}:${i + 1}: ${s}`); // 한글이 남았으면 일반 키에 걸려 반만 번역된 것
    }
  });
}

const show = (title: string, xs: string[]) => { if (xs.length) console.log(`\n${title} ${xs.length}\n` + xs.slice(0, 200).join('\n')); };
show('번역 없음', missing);
show('파일끼리 번역 다름', clash);
show('{자리} 불일치', badVars);
show('t() 밖 한국어', raw);
show('번역 없는 Rust 문장', rustMiss);
console.log(`\n키 ${keys.size}개, 번역 없음 ${missing.length}, 자리 불일치 ${badVars.length}, 파일끼리 다름 ${clash.length}, t() 밖 한국어 ${raw.length}, 번역 없는 Rust 문장 ${rustMiss.length}`);
if (missing.length || badVars.length || clash.length || rustMiss.length) process.exit(1);
