// ── 페이지 라우터 ── (옛 js/ui.js 의 route · registerPage · go · refresh · popstate 처리 그대로)
import { snapDone, snapPage } from './bootsnap';
import { S, emit } from './core';

export type PageRender = (root: HTMLElement, arg?: unknown) => unknown;
const pages: Record<string, PageRender> = {};
const preloaders: Record<string, () => unknown> = {};
export const route: { page: string; arg: unknown; from: string } = { page: '', arg: null, from: '' };
export const registerPage = (name: string, render: PageRender) => { pages[name] = render; };
export const registerPreload = (name: string, fn: () => unknown) => { preloaders[name] = fn; };
/** 화면을 누르기 시작할 때 · 켤 때 그 화면(또는 안의 기본 탭)의 코드를 미리 받는다 */
export const preloadPage = (name: string) => { try { void preloaders[name]?.(); } catch { /* 무시 */ } };
/** 등록된 화면 이름들 (등불지기의 open 도구가 쓴다) */
export const pageNames = () => Object.keys(pages);
/** 화면을 바꾸기 전에 읽어 둘 것 (대화 화면이 꽂는다): 읽는 동안은 지금 화면을 그대로 두고, 다 읽으면 바꾼다 — 바뀐 화면이 빈 채로 한 번 보였다 채워지지 않게 */
export const beforeGo: { fn: ((page: string, arg: unknown) => Promise<unknown> | null) | null } = { fn: null };
let goTicket = 0;
export function go(page: string, arg?: unknown, fromHistory?: boolean, ready = false) {
  if (!pages[page]) page = 'home';
  const tk = ++goTicket;
  if (!ready && route.page && beforeGo.fn) {
    const wait = beforeGo.fn(page, arg);
    if (wait) { void Promise.race([wait, new Promise(r => setTimeout(r, 800))]).catch(() => { }).then(() => { if (tk === goTicket) go(page, arg, fromHistory, true); }); return; }   // 그사이 다른 화면을 눌렀으면 그쪽으로
  }
  if (!fromHistory) try {   // 뒤로 가기가 앱 밖으로 나가지 않고 앞 화면으로 돌아가게 기록해 둔다 (같은 화면을 다시 그릴 때는 쌓지 않는다)
    const st = history.state as { dl?: number; page?: string; arg?: unknown } | null, next = { dl: 1, page, arg: arg ?? null };
    if (st?.dl !== 1) history.replaceState(next, ''); else if (st.page !== page || st.arg !== next.arg) history.pushState(next, '');
  } catch { }
  if (route.page && route.page !== page) route.from = route.page;   // 바로 앞 화면 (같은 화면을 다시 그릴 때는 그대로)
  route.page = page; route.arg = arg;
  if (snapPage() && snapPage() !== page) snapDone();   // 덮어 둔 첫 화면이 다른 화면의 것이면 바로 걷는다
  else if (snapPage()) setTimeout(snapDone, 2500);   // 같은 화면이어도 그사이 모양이 달라졌으면(지운 대화 등) 오래 덮어 두지 않는다
  const root = document.getElementById('page') as HTMLElement;
  root.className = 'page-' + page;
  for (const ch of Array.from(root.children)) { if (!(ch as HTMLElement).dataset.keepPage) ch.remove(); }
  document.querySelectorAll<HTMLElement>('#rail [data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === page));
  pages[page](root, arg);
  // lastPage 는 다음 부팅용 기록일 뿐 설정 변경이 아니다 — 전역 settings 이벤트(15+ 리스너 · 기능 탭 무효화)를 쏘지 않는다
  if (S.settings.lastPage !== page) { S.settings.lastPage = page; S.saveSettings(); }
  try { localStorage.setItem('dl-boot-page', page); } catch { /* 저장 칸이 없어도 그대로 */ }
  const html = document.documentElement; if (html.dataset.bootPage && html.dataset.bootPage !== page) delete html.dataset.bootPage;   // 첫 화면 바탕(vendor/boot-look.js)은 첫 화면에서만
  emit('route', page);
}
export const refresh = () => go(route.page, route.arg);

/** 뒤로 가기를 먼저 받아 보는 겹 (화면 위에 뜬 휴대폰 등). true 를 돌려주면 그 겹이 처리한 것 — 창을 닫거나 화면을 다시 그리지 않는다 */
export const backFirst = new Set<() => boolean>();
addEventListener('popstate', e => {
  for (const f of backFirst) if (f()) return;
  const st = e.state as { dl?: number; page: string; arg?: unknown } | null; if (st?.dl !== 1) return;
  // 창의 닫기(X) 단추: src/ui/Modal.tsx 의 .modal-x (언어와 상관없이). title="닫기" 는 옛 창을 위한 예비
  for (const m of document.querySelectorAll('.modal-wrap')) { const x = m.querySelector<HTMLElement>('.modal-head .modal-x, button[title="닫기"]'); if (x) x.click(); else m.remove(); }
  go(st.page, st.arg ?? undefined, true);
});
