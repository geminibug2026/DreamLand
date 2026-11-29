import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { stRefPlugin } from './scripts/st-ref.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

// 메시지 화면 틀(vendor/frame.html)의 판 번호: 틀 주소에 붙여 브라우저가 오래 들고 있게 한다 (틀이 바뀌면 번호도 바뀐다)
const frameV = createHash('sha1').update(readFileSync(new URL('./vendor/frame.html', import.meta.url))).digest('hex').slice(0, 10);

// 켤 때 반드시 읽는 코드(시작 파일에서 정적 import 로 닿는 모듈 전부)는 묶어 둔다 — 수십 개 조각으로 나뉘어 있으면 휴대폰에서 조각마다 받기 · 준비하는 데 시간이 든다.
// node_modules(React 등)는 별도 vendor 묶음으로 분리해 git pull 뒤에도 브라우저 HTTP · V8 바이트코드 캐시가 깨지지 않게 한다.
// 처음 열 때 받는 화면 · 기능(동적 import)은 지금처럼 따로 둔다
type Ctx = { getModuleInfo(id: string): { importedIds: readonly string[]; isEntry: boolean } | null };
const normId = (p: string) => p.split('\\').join('/');
let boot: Set<string> | null = null;
function bootGroup(id: string, ctx: Ctx): string | null {
  if (!boot) {
    boot = new Set(); const main = [...MAIN].find(m => ctx.getModuleInfo(m)); const stack = main ? [main] : [];
    while (stack.length) { const m = stack.pop()!; const k = normId(m); if (boot.has(k)) continue; boot.add(k); for (const d of ctx.getModuleInfo(m)?.importedIds || []) stack.push(d); }
    if (main) boot.delete(normId(main));
  }
  return boot.has(normId(id)) ? 'boot' : null;
}
// 'virtual:dl-warm': 소스의 모든 동적 import 대상 목록 (켠 뒤 한가할 때 main.tsx 가 차례로 받아 둔다 — 탭 · 창을 처음 열 때 기다리거나 깜빡이지 않게)
const SRC = fileURLToPath(new URL('./src', import.meta.url));
function warmList(): string[] {
  const out = new Set<string>(), walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(tsx?|jsx?)$/.test(f) && !/\.d\.ts$/.test(f)) {
    const txt = readFileSync(p, 'utf8'); for (const m of txt.matchAll(/import\((['"])(\.{1,2}\/[^'"]+)\1\)/g)) { const abs = resolve(dirname(p), m[2]); if (abs.startsWith(SRC)) out.add('/src/' + relative(SRC, abs).split('\\').join('/')); }
  } } };
  walk(SRC); return [...out].sort();
}
const warmPlugin = { name: 'dl-warm', resolveId: (id: string) => id === 'virtual:dl-warm' ? '\0dl-warm' : null, load: (id: string) => id === '\0dl-warm' ? `export default [${warmList().map(p => `() => import(${JSON.stringify(p)})`).join(',\n')}];` : null };
const mainPath = fileURLToPath(new URL('./src/main.tsx', import.meta.url));
const MAIN = new Set([mainPath, normId(mainPath)]);

// index.html → dist/index.html. 서버는 / 에서 dist/index.html 을 연다 (dist/ 는 저장소에 함께 넣는다)
export default defineConfig({
  // stRefPlugin: STscript 명령이 읽는 이름 붙은 값을 소스에서 뽑아 'virtual:st-ref' 로 넣는다 (등불지기의 스크립트 점검용)
  plugins: [react(), stRefPlugin(), warmPlugin, { name: 'boot-chunk', buildStart() { boot = null; } }],   // 다시 빌드할 때(watch) 묶음을 새로 센다
  base: '/dist/',
  define: { __FRAME_V__: JSON.stringify(frameV) },
  publicDir: false,
  build: { outDir: 'dist', emptyOutDir: true, rollupOptions: { input: 'index.html', output: { codeSplitting: { groups: [{ name: 'vendor', test: /[/\\]node_modules[/\\](react|react-dom|scheduler)[/\\]/, priority: 20 }, { name: bootGroup, priority: 10 }] } } } },
});
