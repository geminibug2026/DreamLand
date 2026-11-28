// 실리태번 확장이 import 하는 본체 파일의 대역 모듈을 만든다: node scripts/st-shims.mjs
// vendor/st/exports.json (실리태번 파일마다 내보내는 이름 · 종류)을 읽어 vendor/st/<같은 경로> 에 쓴다.
// 이름은 모두 갖춘다 — 확장이 무엇을 import 하든 불러오다 멈추지 않게. 실제 동작은 앱이 globalThis.__dlST 에 채운다 (src/stext/runtime.ts)
import fs from 'node:fs'; import path from 'node:path';
const root = path.dirname(new URL(import.meta.url).pathname), base = path.join(root, '..', 'vendor', 'st');
const table = JSON.parse(fs.readFileSync(path.join(base, 'exports.json'), 'utf8'));
const ok = n => /^[A-Za-z_$][\w$]*$/.test(n);
let files = 0;
for (const [file, ex] of Object.entries(table)) {
  const K = file.replace(/\.js$/, ''), fns = [], vals = [], lines = [];
  for (const [n, kind] of Object.entries(ex)) { if (n === 'default' || !ok(n)) continue; (kind === 'fn' ? fns : vals).push(n); }
  lines.push('// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다');
  lines.push(`const R = globalThis.__dlST, K = ${JSON.stringify(K)};`);
  if (vals.length) {
    lines.push(`export let ${vals.map(n => `${n} = R.get(K, '${n}')`).join(',\n  ')};`);
    lines.push(`R.live(K, () => { ${vals.map(n => `${n} = R.get(K, '${n}');`).join(' ')} });`);
  }
  for (const n of fns) lines.push(`export function ${n}(...a) { return R.call(K, '${n}', a, this); }`);
  if ('default' in ex) lines.push(`export default R.get(K, 'default');`);
  const out = path.join(base, file); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, lines.join('\n') + '\n'); files++;
}
console.log('대역 모듈', files, '개');
