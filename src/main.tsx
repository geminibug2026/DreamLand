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

// 자주 오가는 홈 · 기능 화면은 떠날 때 내리지 않고 숨겨 두어 다시 올 때 즉시 보인다 (나머지 화면은 떠날 때 내린다)
const KEEP_PAGES = new Set(['home', 'studio']);
const kept = new Map<string, { box: HTMLElement; root: Root; scrollTop: number }>();
let cur: Root | null = null, opening = 0, activeKept = '';
const drop = () => { cur?.unmount(); cur = null; };
// 떠나는 화면의 스크롤 자리는 스크롤할 때마다 적어 둔다 — 떠나는 순간 읽으면(scrollTop) 그 자리에서 배치를 다시 계산하게 해 화면 전환이 멈칫했다
let lastTop = 0, topHooked: HTMLElement | null = null;
const hookTop = (root: HTMLElement | null) => { if (!root || topHooked === root) return; topHooked = root; root.addEventListener('scroll', () => { lastTop = root.scrollTop; }, { passive: true }); };
const hideKept = (root: HTMLElement | null) => {
  if (!activeKept) return;
  const k = kept.get(activeKept);
  if (k) { if (root) k.scrollTop = topHooked === root ? lastTop : root.scrollTop; k.box.hidden = true; k.box.inert = true; k.box.setAttribute('aria-hidden', 'true'); }
  activeKept = '';
};
const dropKept = (name?: string) => {
  if (name) {
    const k = kept.get(name);
    if (k) { k.root.unmount(); k.box.remove(); kept.delete(name); }
    if (activeKept === name) activeKept = '';
    return;
  }
  for (const [, k] of kept) { k.root.unmount(); k.box.remove(); }
  kept.clear(); activeKept = '';
};
function mount(root: HTMLElement, arg: unknown, Component: ComponentType<{ arg?: unknown }>, name = '') {
  opening++; hookTop(root);
  if (name && KEEP_PAGES.has(name)) {
    const same = activeKept === name;
    drop();
    if (same) dropKept(name);
    else hideKept(root);
    const hit = kept.get(name);
    if (hit && hit.box.parentElement === root) {
      hit.box.hidden = false; hit.box.inert = false; hit.box.removeAttribute('aria-hidden');
      activeKept = name;
      if (hit.scrollTop || lastTop) root.scrollTop = hit.scrollTop; lastTop = hit.scrollTop;   // 이미 맨 위면 건드리지 않는다 (쓰기만 해도 배치를 다시 계산한다)
      return;
    }
    if (hit) dropKept(name);
    const box = document.createElement('div'); box.className = 'page-keep'; box.dataset.keepPage = name; root.append(box);
    const r = createRoot(box);
    flushSync(() => r.render(<Boundary label="화면" fallback={(err, retry) => <PageCrash err={err} retry={retry} />}><Component arg={arg} /></Boundary>));
    kept.set(name, { box, root: r, scrollTop: 0 }); activeKept = name;
    if (lastTop) root.scrollTop = 0; lastTop = 0;
    return;
  }
  drop(); hideKept(root);
  const box = document.createElement('div'); box.style.display = 'contents'; root.append(box);
  cur = createRoot(box); flushSync(() => cur!.render(<Boundary label="화면" fallback={(err, retry) => <PageCrash err={err} retry={retry} />}><Component arg={arg} /></Boundary>));
}
/** 화면 하나가 그리다 오류를 냈을 때: 앱 전체가 빈 화면이 되지 않고 이 칸만 알린다 (다시 시도 · 홈으로) */
function PageCrash({ err, retry }: { err: Error; retry: () => void }) {
  return <div className="page-crash" role="alert"><b>{t('shell.pageCrash')}</b><small>{err.message}</small>
    <div className="row"><button type="button" className="btn" onClick={retry}>{t('shell.retry')}</button><button type="button" className="btn ghost" onClick={() => go('home')}>{t('shell.goHome')}</button></div></div>;
}
on('route', page => { if (!names.has(String(page))) { drop(); hideKept(document.getElementById('page')); } });
on('data:imported', () => dropKept());
on('lang', () => dropKept());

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
    for (const { name, Component } of eager) registerPage(name, (root, arg) => mount(root, arg, Component, name));
    registerPreload('studio', () => preloadStudioTab());
    const fetchPage = new Map<string, () => Promise<unknown>>();   // 미리 받기도 같은 길로: 받아 둔 화면은 열 때 기다리지 않고 바로 그린다
    for (const [file, load0] of Object.entries(lazyPages)) {
      const name = pageName(file); let got: ComponentType<{ arg?: unknown }> | null = null;
      const load = () => load0().then(m => { if (!got && m.page) got = m.page.Component; return m; });
      fetchPage.set(file, load);
      registerPreload(name, () => { if (!got) return load().catch(() => { }); });
      registerPage(name, (root, arg) => {
        if (got) return mount(root, arg, got, name);
        drop(); hideKept(root); const ticket = ++opening;
        const wait = document.createElement('p'); wait.className = 'page-wait dim'; root.append(wait);
        setTimeout(() => { if (wait.isConnected) wait.textContent = t('shell.pageLoading'); }, 300);   // 금방 뜨면 아무것도 보이지 않게
        load().then(m => {
          if (!m.page) throw new Error('no page in ' + file);
          got = m.page.Component; if (m.page.name !== name) registerPage(m.page.name, (r, a) => mount(r, a, got!, m.page!.name));
          if (ticket === opening && route.page === name && root.isConnected) { wait.remove(); for (const ch of Array.from(root.children)) { if (!(ch as HTMLElement).dataset.keepPage) ch.remove(); } mount(root, route.arg, got, name); }   // 그사이 다른 화면으로 갔으면 그리지 않는다
        }).catch(e => { console.error('[화면]', name, e); if (ticket === opening) toast(t('shell.pageLoadFail'), 'err'); });
      });
    }
    // 켠 뒤 한가할 때 아래 고정 탭(프리셋 등)만 천천히 미리 받아 둔다 — 수백 개 창 · 무거운 도구(700KB 수식 파서 등)까지 켠 직후 한꺼번에 받아 폰이 드득거리지 않게
    const tabs = new Set(NAV.filter(n => n[3]).map(n => n[0]));
    const rest: (() => Promise<unknown>)[] = [...fetchPage].filter(([f]) => tabs.has(pageName(f))).map(([, load]) => load);
    const idle = (f: () => void) => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 1500 }); else setTimeout(f, 120); };
    let touched = 0; addEventListener('pointerdown', () => { touched = performance.now(); }, { capture: true, passive: true });
    const warm = () => {
      const next = rest.shift();
      if (!next) return;
      idle(() => { if (performance.now() - touched < 900) { rest.unshift(next); setTimeout(warm, 900); return; } next().catch(() => { }).finally(() => setTimeout(warm, 350)); });
    };
    setTimeout(warm, 2000);
  },
});
// 서버 터미널에 이 브라우저가 붙었다고 한 줄 남긴다 (새 버전이 열렸는지 + 부팅 단계별 시간 확인용)
const bootStat = (() => {
  try {
    const m = (k: string) => performance.getEntriesByName('dl:' + k).at(-1)?.startTime;
    const s = m('start'), b = m('before'), l = m('load'), p = m('pages'), t = m('thumbs'), g = m('go');
    if (s == null || g == null) return '';
    const d = (a?: number, c?: number) => a != null && c != null ? Math.max(0, Math.round(c - a)) : '-';
    return ` · boot ${Math.round(g)}ms (js ${Math.round(s)} · pre ${d(s, b)} · load ${d(b, l)} · pages ${d(l, p)} · pic ${d(p, t)})`;
  } catch { return ''; }
})();
termLog('info', `● app opened · ${/Mobi|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop'} · ${location.host}${bootStat}`);
