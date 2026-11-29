// ── Dreamland (React) 시작 ──
import { termLog } from './lib/engine';
import type { ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { DB, emit, on } from './lib/core';
import { go, registerPage, registerPreload, route } from './lib/router';
import { preloadStudioTab } from './pages/Studio';
import { start, NAV } from './lib/boot';
import { installMirror, type MirrorDb } from './datafolder/mirror';
import { setMirror } from './datafolder/instance';
import { hydrateFromServer } from './datafolder/hydrate';
import { toast } from './ui';
import { Boundary } from './ui/Boundary';
import { lazyWarm } from './lib/lazy';
import { Rail, openPalette } from './Shell';
import { t, initLang } from './i18n';

/** 화면 파일(src/pages/*.tsx)은 이것을 page 라는 이름으로 내보낸다. 파일을 두기만 하면 등록된다 */
export interface PageDef { name: string; Component: ComponentType<{ arg?: unknown }> }
// 자주 여는 홈 · 대화 · 기능(가벼운 껍데기)은 처음부터 싣고, 나머지 화면은 처음 열 때 불러온다 (켤 때 읽고 푸는 코드를 줄인다).
// 화면 이름은 파일 이름에서 (QuickReplies → qr). 불러온 화면이 다른 이름을 내보내면 그 이름으로도 등록한다
const eager = Object.values(import.meta.glob<{ page?: PageDef }>(['./pages/Home.tsx', './pages/Chat.tsx', './pages/Studio.tsx'], { eager: true })).map(m => m.page).filter((p): p is PageDef => !!p);
const lazyPages = import.meta.glob<{ page?: PageDef }>(['./pages/*.tsx', '!./pages/Home.tsx', '!./pages/Chat.tsx', '!./pages/Studio.tsx', '!./pages/cfRelay.tsx']);
const pageName = (file: string) => { const b = file.replace(/^.*\/|\.tsx$/g, ''); return b === 'QuickReplies' ? 'qr' : b.toLowerCase(); };
const names = new Set([...eager.map(p => p.name), ...Object.keys(lazyPages).map(pageName)]);

/** 화면이 아닌 기능(대화 패널 · 창 · 명령 등)은 src/features/*.tsx 에서 feature 라는 이름으로 내보낸다. setup 은 첫 화면을 그리기 전에 파일 이름 차례로 한 번 불린다 */
export interface FeatureDef { name: string; setup: () => void | Promise<void>; /** setup 이 기다릴 저장소 읽기를 미리 시작한다 (기능마다 차례로 기다리지 않고 한꺼번에 읽게) */ prefetch?: () => unknown }
const feats = Object.values(import.meta.glob<{ feature?: FeatureDef }>('./features/*.tsx', { eager: true })).map(m => m.feature).filter((f): f is FeatureDef => !!f);

// 화면은 바꿀 때마다 새로 올리고, 떠날 때 내린다
let cur: Root | null = null, opening = 0;
const drop = () => { cur?.unmount(); cur = null; };
function mount(root: HTMLElement, arg: unknown, Component: ComponentType<{ arg?: unknown }>) {
  drop(); opening++;
  const box = document.createElement('div'); box.style.display = 'contents'; root.append(box);
  cur = createRoot(box); flushSync(() => cur!.render(<Boundary label="화면" fallback={(err, retry) => <PageCrash err={err} retry={retry} />}><Component arg={arg} /></Boundary>));
}
/** 화면 하나가 그리다 오류를 냈을 때: 앱 전체가 빈 화면이 되지 않고 이 칸만 알린다 (다시 시도 · 홈으로) */
function PageCrash({ err, retry }: { err: Error; retry: () => void }) {
  return <div className="page-crash" role="alert"><b>{t('shell.pageCrash')}</b><small>{err.message}</small>
    <div className="row"><button type="button" className="btn" onClick={retry}>{t('shell.retry')}</button><button type="button" className="btn ghost" onClick={() => go('home')}>{t('shell.goHome')}</button></div></div>;
}
on('route', page => { if (!names.has(String(page))) drop(); });

// 새 판으로 바뀐 뒤 열려 있던 창: 처음 여는 화면 · 기능의 코드 파일이 서버에서 사라져 받지 못한다 → 답을 받는 중이 아니면 새 판으로 다시 연다 (1분에 한 번까지)
addEventListener('vite:preloadError', ev => {
  ev.preventDefault();
  const last = Number(sessionStorage.getItem('dl-reload-new') || 0); if (Date.now() - last < 60000) { toast(t('shell.pageLoadFail'), 'err'); return; }
  const go = () => { sessionStorage.setItem('dl-reload-new', String(Date.now())); location.reload(); };
  toast(t('shell.newVersion'));
  const wait = () => { if (document.querySelector('.msg.streaming')) setTimeout(wait, 1000); else setTimeout(go, 800); }; wait();
});

const railRoot = createRoot(document.getElementById('rail')!);
let railUp = false;

const langReady = initLang();

await start({
  // 비어 있는 브라우저(처음 열었거나 브라우저 데이터를 지웠을 때): 앱을 그리기 전에 서버 자료 폴더의 자료를 그대로 가져온다 — 같은 서버면 같은 자료
  before: () => hydrateFromServer(),
  // 언어 사전(ko.js) 받기는 저장소 읽기와 나란히 끝낸다
  ready: () => langReady,
  // 자료 폴더 거울: 브라우저 저장소에 쓰는 모든 것을 서버의 data/store 에도 보낸다. 불러온 직후, 무엇이든 저장하기 전에 한 번 (파일로 열었으면 감싸지 않는다)
  loaded: () => { if (/^https?:$/.test(location.protocol)) setMirror(installMirror(DB as unknown as MirrorDb, { toast: (m, k) => toast(m, k) })); },
  rail: () => { if (!railUp) { railUp = true; flushSync(() => railRoot.render(<Rail />)); } else emit('rail'); },
  palette: openPalette,
  pages: async () => {
    for (const f of feats) try { void Promise.resolve(f.prefetch?.()).catch(() => { }); } catch { /* setup 에서 다시 읽는다 */ }
    for (const f of feats) try { const t0 = performance.now(); await f.setup(); const ms = performance.now() - t0; if (ms > 2) performance.measure('dl:f:' + f.name, { start: t0, duration: ms }); } catch (e) { console.error('[기능]', f.name, e); toast(t('shell.featureFail', { name: f.name }), 'err'); }
    for (const { name, Component } of eager) registerPage(name, (root, arg) => mount(root, arg, Component));
    registerPreload('studio', () => preloadStudioTab());
    const fetchPage = new Map<string, () => Promise<unknown>>();   // 미리 받기도 같은 길로: 받아 둔 화면은 열 때 기다리지 않고 바로 그린다
    for (const [file, load0] of Object.entries(lazyPages)) {
      const name = pageName(file); let got: ComponentType<{ arg?: unknown }> | null = null;
      const load = () => load0().then(m => { if (!got && m.page) got = m.page.Component; return m; });
      fetchPage.set(file, load);
      registerPreload(name, () => { if (!got) return load().catch(() => { }); });
      registerPage(name, (root, arg) => {
        if (got) return mount(root, arg, got);
        drop(); const ticket = ++opening;
        const wait = document.createElement('div'); wait.className = 'page-wait'; wait.setAttribute('role', 'status'); wait.setAttribute('aria-busy', 'true');
        const sp = document.createElement('span'); sp.className = 'dl-spin';
        const tx = document.createElement('p'); tx.className = 'dim'; tx.textContent = t('shell.pageLoading');
        wait.append(sp, tx); root.append(wait);
        load().then(m => {
          if (!m.page) throw new Error('no page in ' + file);
          got = m.page.Component; if (m.page.name !== name) registerPage(m.page.name, (r, a) => mount(r, a, got!));
          if (ticket === opening && route.page === name && root.isConnected) { root.replaceChildren(); mount(root, route.arg, got); }   // 그사이 다른 화면으로 갔으면 그리지 않는다
        }).catch(e => { console.error('[화면]', name, e); if (ticket === opening) toast(t('shell.pageLoadFail'), 'err'); });
      });
    }
    // 켠 뒤 한가할 때 나머지 코드를 모두 미리 받아 둔다 — 아래 탭 화면 → 화면 안의 늦게 받는 부품 → 그 밖의 창 · 기능 차례로.
    // 켤 때는 첫 화면에 필요한 것만 싣고(빠르게 뜨게), 탭 · 창을 처음 열 때는 이미 받아 둔 것이라 빈 칸 · 깜빡임 없이 바로 그린다.
    // 누르는 중(0.6초 안)이면 잠깐 미룬다 (받는 동안 누른 것이 굼뜨지 않게)
    const tabs = new Set(NAV.filter(n => n[3]).map(n => n[0]));
    const rest: (() => Promise<unknown>)[] = [...fetchPage].filter(([f]) => tabs.has(pageName(f))).map(([, load]) => load);
    const idle = (f: () => void) => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 400 }); else setTimeout(f, 30); };
    let touched = 0; addEventListener('pointerdown', () => { touched = performance.now(); }, { capture: true, passive: true });
    let more = true;
    const warm = () => {
      const next = rest.shift();
      if (!next) { if (lazyWarm.length) { rest.push(...lazyWarm.splice(0)); warm(); return; } if (more) { more = false; rest.push(...[...fetchPage].filter(([f]) => !tabs.has(pageName(f))).map(([, load]) => load), ...lazyWarm.splice(0)); void import('virtual:dl-warm').then(m => { rest.push(...m.default, ...lazyWarm.splice(0)); warm(); }, () => { }); } return; }
      idle(() => { if (performance.now() - touched < 600) { rest.unshift(next); setTimeout(warm, 600); return; } next().catch(() => { }).finally(warm); });
    };
    setTimeout(warm, 900);
  },
});
// 서버 터미널에 이 브라우저가 붙었다고 한 줄 남긴다 (새 버전이 열렸는지 확인용)
termLog('info', `● app opened · ${/Mobi|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop'} · ${location.host}`);
