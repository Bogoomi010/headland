// 앱에 들어가는 오픈소스의 라이선스 원문을 모아 THIRD-PARTY-NOTICES.txt 를 만듦 (tauri.conf.json 의 beforeBuildCommand, 설치 폴더에 함께 깔림).
// 원문을 못 찾은 패키지가 있으면 빌드를 멈춤: 고지 없이 배포하지 않게
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const own = (f) => join(root, 'tools/notices', f);
const cargo = (...a) => execFileSync('cargo', [...a, '--manifest-path', join(root, 'src-tauri/Cargo.toml')], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] });
const TARGET = 'x86_64-pc-windows-msvc';

// 패키지에 원문이 빠진 것: 같은 저장소의 다른 패키지나 공식 원문(tools/notices)에서 가져옴
const FALLBACK = {
  selectors: ['=cssparser'], 'alloc-stdlib': ['=alloc-no-stdlib'], 'tauri-plugin': ['=tauri'],
  'webview2-com': [own('webview2-com.txt')], 'webview2-com-macros': [own('webview2-com.txt')], 'webview2-com-sys': [own('webview2-com.txt'), own('webview2-sdk.txt')],
};

const NPM = ['react', 'react-dom', 'scheduler', 'tailwindcss', '@tauri-apps/api', '@tauri-apps/plugin-dialog', '@tauri-apps/plugin-process', '@tauri-apps/plugin-updater'];
const pkgs = NPM.map((name) => {
  const dir = join(root, 'node_modules', name), j = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  return { name, version: j.version, license: j.license, dir, url: `https://www.npmjs.com/package/${name}/v/${j.version}` };
});
for (const n of NPM.filter((x) => x.startsWith('@tauri-apps/plugin'))) FALLBACK[n] = ['=@tauri-apps/api'];

const shipped = new Set(cargo('tree', '-e', 'normal', '--target', TARGET, '--prefix', 'none', '-f', '{p}').split(/\r?\n/).map((l) => l.split(' ').slice(0, 2).join(' ')));
for (const p of JSON.parse(cargo('metadata', '--format-version', '1', '--filter-platform', TARGET)).packages)
  if (p.name !== 'headland' && shipped.has(`${p.name} v${p.version}`)) pkgs.push({ name: p.name, version: p.version, license: p.license, dir: dirname(p.manifest_path), url: `https://crates.io/crates/${p.name}/${p.version}` });

// 여러 라이선스 가운데 고를 수 있으면 MIT 원문만
function files(p) {
  const all = readdirSync(p.dir).filter((f) => /^(licen[sc]e|copying|notice|unlicense)/i.test(f) && !/\.spdx$/i.test(f)).map((f) => join(p.dir, f)).filter((f) => { try { return readFileSync(f, 'utf8').trim(); } catch { return false; } });
  const mit = / OR |\//.test(p.license) && !/ AND /.test(p.license) ? all.filter((f) => /mit/i.test(f.slice(p.dir.length))) : [];
  return mit.length ? mit : all;
}
const texts = new Map(), missing = [];
for (const p of pkgs) {
  let fs = files(p);
  if (!fs.length || p.name === 'webview2-com-sys') fs = (FALLBACK[p.name] ?? []).flatMap((f) => (f[0] === '=' ? files(pkgs.find((x) => x.name === f.slice(1))) : [f]));
  if (!p.license || !fs.length) missing.push(`${p.name} ${p.version} (${p.license})`);
  for (const f of fs) {
    const t = readFileSync(f, 'utf8').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim(), k = t.replace(/\s+/g, ' ');
    texts.set(k, { t, by: [...(texts.get(k)?.by ?? []), `${p.name} ${p.version}`] });
  }
}
if (missing.length || pkgs.length < 100) { console.error(`라이선스 원문이 없는 패키지 (tools/notices.mjs 의 FALLBACK 에 추가):\n${missing.join('\n') || `목록이 너무 짧음: ${pkgs.length}`}`); process.exit(1); }

const line = '-'.repeat(60);
const out = `Headland includes the open source software listed below.
Each component is covered by its own license. Its source code is available at the address next to it.
The components under MPL-2.0 are used without changes.

${pkgs.map((p) => `${p.name} ${p.version} | ${p.license} | ${p.url}`).join('\n')}

${[...texts.values()].map((x) => `${line}\n${x.by.join(', ')}\n${line}\n\n${x.t}\n`).join('\n')}`;
const file = join(root, 'THIRD-PARTY-NOTICES.txt');
if (!existsSync(file) || readFileSync(file, 'utf8') !== out) writeFileSync(file, out);
console.log(`THIRD-PARTY-NOTICES.txt: ${pkgs.length} packages, ${texts.size} texts, ${Math.round(out.length / 1024)} KB`);
