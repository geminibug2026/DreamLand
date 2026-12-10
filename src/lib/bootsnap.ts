// 새로고침 · 다시 켤 때 첫 화면을 바로: 떠날 때(pagehide · 화면 숨김) 지금 보이는 화면을 글로 적어 두고(localStorage 'dl-boot-snap'),
// 다음에 켤 때 vendor/boot-snap.js 가 앱 코드보다 먼저 그 모양을 덮어 보여 준다. 진짜 화면이 다 그려지면 걷어 낸다 (같은 모양이라 바뀌는 게 보이지 않는다).
// 보이는 칸 근처만 남긴다 (긴 대화 · 목록도 작게). 그림(blob:) · 상태창(iframe) 같은 건 자리만 둔다.
import { route } from './router';
import { QUICK_PX, dbRefOfBlob, quickBigOfBlob, quickOfBlob } from './blobUrl';

const KEEP_ID = new Set(['app', 'rail', 'page']), BAND = 240, MAX = 1_200_000;   // 화면에 보이는 삽화 두세 장(덮개용 사본)이 들어갈 만큼
type Css = { h: string; d?: Record<string, string> };
function snap(): { html: string; ready: { sel: string; n: number; pic?: number }; css: Css[] } | null {
  const app = document.getElementById('app'), page = route.page;
  if (!app || !page || document.documentElement.classList.contains('dl-snapping')) return null;
  const clone = app.cloneNode(true) as HTMLElement;
  const live = new Map<Element, Element>(), back = new Map<Element, Element>();
  const lw = document.createTreeWalker(app, NodeFilter.SHOW_ELEMENT), cw = document.createTreeWalker(clone, NodeFilter.SHOW_ELEMENT);
  for (let l: Node | null = app, c: Node | null = clone; l && c; l = lw.nextNode(), c = cw.nextNode()) { live.set(l as Element, c as Element); back.set(c as Element, l as Element); }
  // 스크롤 칸: 대화 칸은 맨 아래에, 다른 칸은 맨 위에 있을 때만 (켤 때 그 자리로 열리므로 — 다른 데를 보고 있었으면 적지 않는다)
  for (const [l, c] of live) {
    if (!(l instanceof HTMLElement) || l.clientHeight <= 0 || l.scrollHeight <= l.clientHeight + 2) continue;
    const oy = getComputedStyle(l).overflowY; if (oy !== 'auto' && oy !== 'scroll') continue;
    const chat = !!l.querySelector('.msgs');
    if (chat ? l.scrollHeight - l.scrollTop - l.clientHeight > 40 : l.scrollTop > 8) return null;
    const r = l.getBoundingClientRect(), top = r.top - BAND, bot = r.bottom + BAND;   // 보이는 칸 위아래로 조금 더
    const prune = (le: Element) => {
      for (const ch of Array.from(le.children)) {
        const cc = live.get(ch); if (!cc) continue;
        if ((ch as HTMLElement).hidden && (ch as HTMLElement).dataset?.keepPage) { cc.remove(); continue; }   // 숨겨 둔 화면(css/app.css)은 재지 않고 뺀다
        const cr = ch.getBoundingClientRect(); if ((!cr.width && !cr.height) || (ch as HTMLElement).dataset?.keepPage) { if (ch.children.length) prune(ch); continue; }   // 크기 없는 칸(display: contents · keep-alive 틀)은 안으로
        if (cr.bottom < top || cr.top > bot) { cc.remove(); continue; }
        if (cr.height > (bot - top) * 1.5 && (ch.children.length > 3 || ch.tagName === 'SECTION')) prune(ch);
      }
    };
    prune(l); if (chat) c.setAttribute('data-snap-end', '');   // 대화 칸: 덮개에서는 아래에 붙여 그린다 (스크롤 자리를 재느라 켜기를 늦추지 않게 — css/app.css)
  }
  // 지금 안 보이는 것(display: none)은 덮개에서 뺀다 — 덮개를 그릴 때는 기능 css(삽화 등)가 아직 없어서, 숨겨 둔 것
  // (문단 사이로 옮긴 삽화의 원래 칸 · 꾸미기 전 원래 그림 등)이 드러나 같은 그림이 두 번 보였다
  // 숨겨 둔 홈 · 기능 화면: 모양은 남겨 두고 감춘 것이라(display 가 none 이 아니다) 따로 뺀다
  for (const el of clone.querySelectorAll('[data-keep-page][hidden]')) el.remove();
  for (const c of clone.querySelectorAll('*')) { const l = back.get(c); if (l && !l.getClientRects().length && getComputedStyle(l).display === 'none') c.remove(); }
  for (const el of clone.querySelectorAll('script, noscript, template')) el.remove();
  // 메시지 번호(data-id)를 뗀다: 켜는 동안 기능(삽화 · 장기기억 · 번역 …)이 문서 전체에서 메시지 칸을 찾다가 덮개 속 칸까지 고치지 않게
  // (삽화가 덮개 속 그림을 '주인 없는 칸'으로 보고 걷어 내 화면이 한 번 출렁였다)
  for (const el of clone.querySelectorAll('[data-id]')) el.removeAttribute('data-id');
  // 다시 켜면 쓸 수 없는 것: 상태창 · 그림판 · 영상은 같은 크기의 빈자리로, blob 그림 · 큰 data 그림은 자리만
  for (const el of clone.querySelectorAll('iframe, canvas, video, audio, object, embed')) {
    const r = back.get(el)?.getBoundingClientRect(), d = document.createElement('div');
    d.className = (el.getAttribute('class') || '') + ' dl-snap-hole'; d.style.cssText = `display:block;width:${Math.round(r?.width || 0)}px;height:${Math.round(r?.height || 0)}px`; el.replaceWith(d);
  }
  for (const img of clone.querySelectorAll('img')) {
    const s = img.getAttribute('src') || '', q = s.startsWith('blob:') ? quickOfBlob(s) : undefined, ref = s.startsWith('blob:') ? dbRefOfBlob(s) : undefined;
    if (ref) img.setAttribute('data-snap-db', ref);   // 켤 때 저장소에서 같은 그림(선명한 것)을 꺼내 건다 — 작은 사본은 꺼내지 못할 때만
    if (q) { img.setAttribute('src', q); img.removeAttribute('srcset'); continue; }   // 초상: 적어 둔 작은 그림으로 (lib/blobUrl.ts)
    if (s.startsWith('blob:') || (s.startsWith('data:') && s.length > 60000)) {
      const r = back.get(img)?.getBoundingClientRect(); img.removeAttribute('src'); img.removeAttribute('srcset'); img.setAttribute('data-snap-img', '');
      if (r) { img.style.width = Math.round(r.width) + 'px'; img.style.height = Math.round(r.height) + 'px'; }
    }
  }
  // 배경으로 건 초상(blob): 적어 둔 작은 그림이 있으면 그것으로, 없으면 뺀다 (다시 켜면 그 주소는 없다)
  // 칸이 작은 사본(QUICK_PX)보다 크면(홈 가운데 초상 등) 큰 사본으로 — 큰 사본도 없으면 덮개가 저장소에서 같은 그림을 꺼내 건다(data-snap-db).
  // 작은 사본을 늘려 흐리게 덮었다가 진짜 화면의 선명한 그림으로 바뀌며 깜빡이지 않게
  const dpr = devicePixelRatio || 1;
  for (const el of clone.querySelectorAll<HTMLElement>('[style*="blob:"]')) {
    const r = back.get(el)?.getBoundingClientRect(), big = !!r && Math.max(r.width, r.height) * dpr > QUICK_PX * 1.15;
    let needDb = false;
    const st = (el.getAttribute('style') || '').replace(/url\((["']?)(blob:[^"')]+)\1\)/g, (_m, _q, u: string) => {
      const d = big ? quickBigOfBlob(u) : quickOfBlob(u), ref = dbRefOfBlob(u);
      if (ref && !d) { el.setAttribute('data-snap-db', ref); needDb = true; }
      return d ? `url("${d}")` : needDb ? 'none' : (big && quickOfBlob(u) ? `url("${quickOfBlob(u)}")` : 'none');
    });
    if (/blob:/.test(st)) el.removeAttribute('style'); else el.setAttribute('style', st);
  }
  // 같은 이름(id)이 둘이 되지 않게: 앱 틀(#app · #rail · #page) 말고는 뗀다 (확장 · 앱이 id 로 찾는 것이 덮개를 잡지 않게)
  for (const el of clone.querySelectorAll('[id]')) if (!KEEP_ID.has(el.id)) el.removeAttribute('id');
  for (const el of clone.querySelectorAll('[autofocus]')) el.removeAttribute('autofocus');
  let html = clone.outerHTML;
  if (html.length > MAX) {   // 너무 크면 초상(작은 그림)을 빼고 한 번 더
    for (const el of clone.querySelectorAll<HTMLElement>('[style*="data:image"]')) el.style.backgroundImage = '';
    for (const img of clone.querySelectorAll('img[src^="data:"]')) { img.removeAttribute('src'); img.setAttribute('data-snap-img', ''); }
    html = clone.outerHTML; if (html.length > MAX) return null;
  }
  // 진짜 화면이 다 그려졌다고 볼 때: 대화는 메시지가 하나라도 뜨면, 다른 화면은 보이던 요소의 절반 넘게 생기면
  const ready: { sel: string; n: number; pic?: number } = page === 'chat' && clone.querySelector('.msgs > article.msg') ? { sel: '.msgs > article.msg', n: 1 } : { sel: '#page *', n: Math.max(1, Math.round(clone.querySelectorAll('#page *').length * 0.5)) };
  // 덮개에 초상이 있으면, 진짜 화면에도 그만큼 초상이 걸린 뒤에 바꿔 끼운다 (바꾸는 순간 초상이 빈 칸으로 보이지 않게)
  const pics = clone.querySelectorAll('#page [style*="data:image"], #page img[src^="data:image"], #page [data-snap-db]:not([style*="data:image"]):not([src^="data:image"])').length; if (pics) ready.pic = pics;
  // 나중에 붙은 기능 css(삽화 · 장기기억 등)도 적어 둔다 — 켤 때 덮개보다 먼저 붙여서 덮개가 지금 모양 그대로 보이게 (vendor/boot-snap.js)
  const css: Css[] = [];
  for (const l of document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) {
    if (!l.href || l.media === 'print' || l.hasAttribute('data-bundled') || /\/css\/_boot\.css(?:\?|$)/.test(l.href)) continue;
    const d: Record<string, string> = {}; for (const k in l.dataset) d[k] = l.dataset[k] || '';
    css.push(Object.keys(d).length ? { h: l.href, d } : { h: l.href });
  }
  return { html, ready, css };
}

/** 지금 화면을 적어 둔다 (떠날 때) */
let snapAt = 0;
export function saveBootSnap() {
  if (Date.now() - snapAt < 1500) return;   // 창을 숨길 때 · 닫을 때(pagehide)가 잇달아 오면 한 번만 찍는다 (한 번에 0.2초 남짓 든다)
  // 아직 덮개가 걸려 있다(켜는 도중) · 앱이 저절로 새로 연다(자료 폴더에서 받아 옴 등): 적어 둔 화면을 그대로 둔다.
  // 지우면 다음에 켤 때 덮개 없이 화면이 조각조각 채워지고, 덜 그려진 화면을 적으면 그림이 빈 채로 뜬다
  const R = document.documentElement; if (R.classList.contains('dl-snapping') || R.hasAttribute('data-keep-snap')) return;
  snapAt = Date.now();
  try {
    const s = snap();
    if (!s) { localStorage.removeItem('dl-boot-snap'); return; }
    const put = (html: string) => localStorage.setItem('dl-boot-snap', JSON.stringify({ v: 2, page: route.page, w: innerWidth, h: innerHeight, ts: Date.now(), html, ready: s.ready, css: s.css }));
    try { put(s.html); }
    catch { localStorage.removeItem('dl-boot-snap'); put(s.html.replace(/url\(&quot;data:image\/[^&]*&quot;\)|url\("data:image\/[^"]*"\)/g, 'none').replace(/ src="data:image\/[^"]*"/g, ' data-snap-img=""')); }   // 저장 칸이 모자라면 초상을 빼고
  } catch (e) { console.warn('[첫 화면 적기]', e); try { localStorage.removeItem('dl-boot-snap'); } catch { /* 없음 */ } }
}

/** 덮어 둔 첫 화면을 걷는다 (다른 화면으로 갔을 때 등) */
export const snapDone = () => { (window as unknown as { __dlSnap?: { done(): void } | null }).__dlSnap?.done(); };
/** 덮어 둔 화면이 이 화면의 것인지 */
export const snapPage = () => (window as unknown as { __dlSnap?: { page: string } | null }).__dlSnap?.page;

let hooked = false;
export function watchBootSnap() {
  if (hooked) return; hooked = true;
  addEventListener('pagehide', saveBootSnap);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveBootSnap(); });
}
