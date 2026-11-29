// 긴 data: 그림(캐릭터 초상 등)을 화면에 걸 때는 짧은 blob: 주소로 바꿔 건다.
// 같은 그림을 수십 장 그리거나 다시 그릴 때마다 수 MB 글자를 스타일 · 속성에 다시 풀지 않게. 한 번 바꾼 것은 기억한다
// 캐릭터 초상은 메모리에 꼬리표(avkey.ts)로만 있을 수 있다 — 그때는 일꾼이 저장소에서 읽어 Blob 으로 건네준다 (그림 글자가 화면 쪽 메모리에 올라오지 않는다)
import { avKey, isAvTok, tokParts } from './avkey';
import { avJob } from './avwork';

const memo = new Map<string, string>();
const MIN = 4096;   // 짧은 것은 그대로

export function dataToBlob(d: string): Blob | null {
  if (!d.startsWith('data:')) return null;
  try {
    const at = d.indexOf(','), head = d.slice(5, at), b64 = /;base64$/i.test(head), body = d.slice(at + 1);
    const bin = b64 ? atob(body) : decodeURIComponent(body), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: head.split(';')[0] || 'image/png' });
  } catch { return null; }
}

// ── 알림: 그림이 준비되면 화면이 다시 그린다 (useThumbs · useThumb) ──
let ver = 0, notifyT = 0; const subs = new Set<() => void>();
export const thumbSub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const thumbVer = () => ver;
const notify = () => { if (notifyT) return; notifyT = window.setTimeout(() => { notifyT = 0; ver++; for (const f of [...subs]) f(); }, 60); };

// ── 꼬리표의 원본 그림 (크게 보는 자리: 프로필 · 대화 머리 · 편집기) ──
const fulls = new Map<string, string>(), fullWait = new Map<string, Promise<string>>(), fullGone = new Set<string>();   // fullGone: 꺼내지 못한 것 (그림이 없어졌다) — 화면이 그릴 때마다 다시 찾지 않게
const FULL_MAX = 24;
// 그림 열쇠(avKey)로 기억한다 — 꼬리표로 꺼낸 것을, 같은 그림을 글자로 들고 있는 곳(지금 대화의 캐릭터)도 그대로 쓴다 (그림 글자를 화면 쪽에서 다시 풀지 않는다)
function fullLoad(tok: string): Promise<string> {
  const part = tokParts(tok), key = part?.key || tok;
  let p = fullWait.get(key); if (p) return p;
  if (fullGone.has(key) || !part) return Promise.resolve('');
  p = avJob({ full: part.id }).then(r => {
    const u = r.blob ? URL.createObjectURL(r.blob) : '';
    if (!u) fullGone.add(key);
    if (u) { fulls.set(key, u); if (fulls.size > FULL_MAX) { const [k, v] = fulls.entries().next().value as [string, string]; fulls.delete(k); setTimeout(() => URL.revokeObjectURL(v), 60000); } }
    return u;
  }).finally(() => { fullWait.delete(key); notify(); });
  fullWait.set(key, p); return p;
}
const fullHit = (key: string) => { const u = fulls.get(key); if (u) { fulls.delete(key); fulls.set(key, u); } return u; };   // 방금 쓴 것은 뒤로 (오래 안 쓴 것부터 버린다)

/** 화면에 걸 주소. 꼬리표인데 아직 꺼내 오지 못했으면 작은 그림(있으면)이나 '' — 준비되면 thumbSub 로 알린다 */
export function shownUrl(src?: string | null): string {
  if (!src) return '';
  if (isAvTok(src)) {
    const p = tokParts(src); if (!p) return '';
    const u = fullHit(p.key); if (u) return u;
    if (!fullGone.has(p.key)) void fullLoad(src);
    return thumbs.get(p.key + '@' + THUMB_PX) || '';
  }
  if (src.length < MIN || !src.startsWith('data:')) return src;
  let u = memo.get(src); if (u) return u;
  if (fulls.size && (u = fullHit(avKey(src)))) return u;
  const b = dataToBlob(src); u = b ? URL.createObjectURL(b) : src;
  memo.set(src, u);
  if (u.startsWith('blob:')) { const k = 'm:' + avKey(src); const im = new Image(); im.src = u; void (typeof im.decode === 'function' ? im.decode() : Promise.resolve()).then(() => holdDecoded(k, im), () => { }); }
  if (memo.size > 160) { const [k, v] = memo.entries().next().value as [string, string]; memo.delete(k); if (v.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(v), 60000); }
  return u;
}
/** 그림 주소를 그대로 쓰는 곳용: 꼬리표가 아니면 그대로, 꼬리표면 지금 준비된 주소(없으면 '' — 꼬리표가 주소 자리에 들어가지 않게) */
export const plainUrl = (src?: string | null): string => !src ? '' : isAvTok(src) ? shownUrl(src) : src;
/** 화면에 걸 주소를 기다려 받는다 (React 밖의 코드용) */
export const shownUrlReady = (src?: string | null): Promise<string> => !src ? Promise.resolve('') : isAvTok(src) ? (fullHit(tokParts(src)?.key || '') ? Promise.resolve(fulls.get(tokParts(src)!.key)!) : fullLoad(src)) : Promise.resolve(shownUrl(src));

// ── 목록용 작은 초상 ──
// 카드 목록 · 작은 동그라미처럼 작게 그리는 자리에 수 MB 원본을 걸면, 장마다 원본 크기로 풀고 줄이느라 화면이 멈춘다.
// 처음 한 번 일꾼이 작은 그림(가로 THUMB_PX)을 만들어 브라우저 저장소에 두고, 다음부터는 그것을 건다. 원본은 그대로 둔다
const THUMB_PX = 448, THUMB_MIN = 120_000;   // 이보다 짧은 그림은 원본 그대로
const thumbs = new Map<string, string>(), state = new Map<string, 'wait' | 'orig' | 'gone'>();
const keyOf = (src: string) => avKey(src) + '@' + THUMB_PX;
let tdb: Promise<IDBDatabase | null> | null = null;
const thumbDb = () => tdb ||= new Promise(res => { try { const r = indexedDB.open('dreamland-thumbs', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); } });
// 만들어 둔 작은 그림 찾기: 한 화면이 한꺼번에 찾는 수십 장을 트랜잭션 하나로 읽는다 (장마다 따로 열면 그만큼 늦게 뜬다)
let tq: [string, (b: Blob | undefined) => void][] = [], tqOn = false;
const tget = (k: string) => new Promise<Blob | undefined>(res => { tq.push([k, res]); if (!tqOn) { tqOn = true; void tflush(); } });
async function tflush() {
  const d = await thumbDb(), batch = tq; tq = []; tqOn = false;
  const none = () => { for (const [, r] of batch) r(undefined); };
  if (!d) return none();
  try { const o = d.transaction('t').objectStore('t'); for (const [k, r] of batch) { const q = o.get(k); q.onsuccess = () => r(q.result as Blob | undefined); q.onerror = () => r(undefined); } } catch { none(); }
}
const tput = async (k: string, b: Blob) => { const d = await thumbDb(); if (!d) return; try { d.transaction('t', 'readwrite').objectStore('t').put(b, k); } catch { /* 저장 못 해도 이번엔 쓴다 */ } };
// 줄 세우기: 가장 최근에 화면이 찾은 묶음부터 (쪽을 넘기거나 검색을 바꾸면, 지나간 쪽의 그림보다 지금 보이는 것을 먼저), 묶음 안에서는 찾은 차례대로. 둘씩 나란히
interface Task { k: string; run: () => Promise<void>; at: number; seq: number; tok: boolean }
const tasks = new Map<string, Task>(), done = new Map<string, Promise<void>>(); let running = 0, seq = 0;
const batchNow = () => Math.floor(performance.now() / 120);
function pump() {
  while (running < 2 && tasks.size) {
    let best: Task | null = null; for (const t of tasks.values()) if (!best || t.at > best.at || (t.at === best.at && t.seq < best.seq)) best = t;
    const t = best as Task; tasks.delete(t.k); running++;
    void t.run().catch(() => { state.set(t.k, t.tok ? 'gone' : 'orig'); }).finally(() => { running--; notify(); pump(); });
  }
}
// 먼저 만들어 둔 것을 찾고(바로 · 한꺼번에), 없으면 만드는 줄에 세운다
const ask = (k: string, tok: boolean, run: () => Promise<void>) => {
  state.set(k, 'wait'); let fin!: () => void; done.set(k, new Promise<void>(r => { fin = r; }));
  const end = () => { done.delete(k); fin(); }, at = batchNow(), n = seq++;
  void tget(k).then(hit => {
    if (hit) { void keep(k, hit).then(() => { end(); notify(); }); return; }
    tasks.set(k, { k, tok, at, seq: n, run: () => run().finally(end) }); pump();
  });
};
// 준비된 작은 그림: 미리 풀어 두고 건다 (바로 쓰는 그림에서 바꿔 끼울 때 한 번 빈 칸이 보이지 않게).
// 최근 48장의 Image 객체를 쥐고 있어, 탭(홈 ↔ 대화 ↔ 기능)을 오가며 DOM 이 내려갔다 올라와도 모바일 브라우저가 디코드 캐시를 버리지 않게 한다
const decodedImgs = new Map<string, HTMLImageElement>(), DECODED_MAX = 48;
const holdDecoded = (k: string, im: HTMLImageElement) => {
  decodedImgs.delete(k); decodedImgs.set(k, im);
  while (decodedImgs.size > DECODED_MAX) decodedImgs.delete(decodedImgs.keys().next().value as string);
};
const touchDecoded = (k: string) => { const im = decodedImgs.get(k); if (im) { decodedImgs.delete(k); decodedImgs.set(k, im); } };
const keep = async (k: string, b: Blob, shown = true) => {
  const u = URL.createObjectURL(b); blobKey.set(u, k);
  try { const im = new Image(); im.src = u; await im.decode(); holdDecoded(k, im); } catch { /* 못 풀어도 건다 */ }
  thumbs.set(k, u); state.delete(k);
  if (shown) noteRecent(k);
  setTimeout(() => void quickPut(k, b), shown ? 300 : 2500);   // 덮개용 아주 작은 그림 (미리 꺼낸 것은 한가할 때)
};

// ── 켤 때 미리 꺼내 두는 초상 ──
// 새로고침하면 위의 작은 그림 주소(blob)가 사라져서, 화면이 그린 뒤에야 저장소에서 꺼내 오느라 빈(까만) 동그라미가 잠깐 보였다.
// 최근에 화면에 걸었던 초상의 열쇠만 적어 두고(localStorage 'dl-thumbk' — 글자 몇 개), 켤 때 첫 화면을 그리기 전에 그 작은 그림들을
// 저장소(dreamland-thumbs)에서 한꺼번에 꺼내 미리 풀어 둔다 (boot.ts 가 잠깐 기다린다) — 그림 자체는 저장 칸(localStorage)에 넣지 않는다.
// 켤 때 덮어 보여 주는 지난번 화면(lib/bootsnap.ts)에 넣을 아주 작은 그림(글자)은 이번 실행 동안만 메모리에 만들어 둔다
const RK = 'dl-thumbk', RMAX = 64, QPX = 224, QBYTES = 40000;
let recent: string[] | null = null, rSave = 0;
const recentList = () => { if (recent) return recent; try { const v = JSON.parse(localStorage.getItem(RK) || '[]'); recent = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-RMAX) : []; } catch { recent = []; } return recent; };
const recentWrite = () => { try { localStorage.setItem(RK, JSON.stringify(recentList())); } catch { /* 없어도 그만 */ } };
const noteRecent = (k: string) => { const r = recentList(), i = r.indexOf(k); if (i === r.length - 1 && i >= 0) return; if (i >= 0) r.splice(i, 1); r.push(k); if (r.length > RMAX) r.splice(0, r.length - RMAX); if (!rSave) rSave = window.setTimeout(() => { rSave = 0; recentWrite(); }, 800); };
addEventListener('pagehide', () => { if (rSave) { clearTimeout(rSave); rSave = 0; recentWrite(); } });
try { localStorage.removeItem('dl-thumbq'); } catch { /* 예전 판이 적어 둔 그림 글자 (이제 쓰지 않는다) */ }
/** 켤 때: 최근 초상들을 미리 꺼내 풀어 둔다 (첫 화면이 기다릴 수 있게 Promise) */
export const thumbsWarm: Promise<void> = (async () => {
  const keys = recentList().slice(-36); if (!keys.length) return;
  const got = await Promise.all(keys.map(k => thumbs.has(k) ? Promise.resolve(undefined) : tget(k)));
  await Promise.all(got.map((b, i) => b && !thumbs.has(keys[i]) ? keep(keys[i], b, false) : null));
  notify();
})().catch(() => { });
/** 첫 화면 핵심 초상(홈 성도 가운데 · 위성 · 최근 대화 · 대화방 머리)을 그리기 전에 직접 꺼내 풀어 둔다 — 아래쪽 카드 50장에 밀려 dl-thumbk 에서 빠지거나, 120KB 미만 원본이 미디코드 상태로 깜빡이지 않게 */
export async function warmThumbsFor(srcs: (string | null | undefined)[]): Promise<void> {
  const seen = new Set<string>(), jobs: Promise<unknown>[] = [];
  for (const src of srcs) {
    if (!src) continue;
    const p = isAvTok(src) ? tokParts(src) : null;
    const k = p ? p.key + '@' + THUMB_PX : (src.startsWith('data:') ? keyOf(src) : '');
    if (!k || seen.has(k)) continue; seen.add(k);
    if (thumbs.has(k)) { touchDecoded(k); continue; }
    if (!p && (src.length < THUMB_MIN || !src.startsWith('data:'))) {
      const u = shownUrl(src);
      if (u) jobs.push((async () => { try { const im = new Image(); im.src = u; await im.decode(); holdDecoded('m:' + avKey(src), im); } catch { /* 무시 */ } })());
      continue;
    }
    jobs.push((async () => {
      const hit = await tget(k);
      if (hit) { if (!thumbs.has(k)) await keep(k, hit, false); return; }
      if (p) await makeTok(k, p.id).catch(() => { });
      else await make(k, src).catch(() => { });
    })());
  }
  if (jobs.length) { await Promise.all(jobs); notify(); }
}
const quick = new Map<string, string>();
const quickMap = () => quick;
const blobKey = new Map<string, string>();   // blob 주소 → 그 그림의 열쇠
// blob 주소 → 그 그림이 브라우저 저장소 어디에 있나 ('t:' 작은 초상 · 'p:' 삽화 사본). 켤 때 덮개(vendor/boot-snap.js)가 저장소에서 같은 그림을 꺼내
// 진짜 화면과 똑같은 선명한 그림으로 보여 준다 — 작은 사본(흐린 것)을 보였다가 진짜 그림으로 바뀌며 깜빡이지 않게
const dbRefs = new Map<string, string>();
export const snapDbRef = (u: string, ref: string) => { dbRefs.set(u, ref); };
/** 덮개에 적을 저장소 열쇠 (없으면 undefined) */
export const dbRefOfBlob = (u: string) => { const k = blobKey.get(u); return k ? 't:' + k : dbRefs.get(u); };
/** 그림의 아주 작은 사본(webp 그림 글자). 초상 일꾼이 화면 밖에서 만든다 — 일꾼을 못 쓰면 여기서 (켠 뒤 한동안 끊기던 것) */
async function tinyOf(b: Blob, px: number, q: number): Promise<string | null> {
  const r = await avJob({ tiny: b, px, q });
  if (typeof r.url === 'string') return r.url;
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  const bmp = await createImageBitmap(b), k = Math.min(1, px / bmp.width), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = new OffscreenCanvas(w, h); c.getContext('2d')!.drawImage(bmp, 0, 0, w, h); bmp.close();
  let out = await c.convertToBlob({ type: 'image/webp', quality: q });
  if (out.type !== 'image/webp') out = await c.convertToBlob({ type: 'image/jpeg', quality: q });   // 사파리: webp 대신 png 가 오면 너무 커서 덮개에서 빠진다
  return new Promise<string>((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.onerror = rej; f.readAsDataURL(out); });
}
async function quickPut(k: string, b: Blob) {
  const m = quickMap(); if (m.has(k)) return;
  try { const url = await tinyOf(b, QPX, 0.75); if (url && url.length <= QBYTES) m.set(k, url); } catch { /* 못 만들면 덮개에 그 초상만 빠진다 */ }
  // 큰 칸(홈 가운데 성도 초상 등)용: 진짜 화면이 거는 작은 그림과 같은 크기(THUMB_PX)의 사본. 224 사본을 크게 늘려 덮었다가
  // 진짜 화면의 선명한 그림으로 바뀌면 흐린 것 → 선명한 것으로 깜빡여 보였다. 너무 크면 화질을 낮춰 한 번 더 (그래도 크면 덮개가 저장소에서 꺼낸다)
  if (quickBig.has(k)) return;
  try { for (const q of [0.8, 0.6]) { const url = await tinyOf(b, THUMB_PX, q); if (url && url.length <= QBIG) { quickBig.set(k, url); break; } } } catch { /* 덮개가 저장소에서 꺼낸다 */ }
}
const quickBig = new Map<string, string>(), QBIG = 150000;
/** 큰 칸용 사본 (THUMB_PX — 없으면 undefined) */
export const quickBigOfBlob = (u: string) => { const k = blobKey.get(u); return k ? quickBig.get(k) : undefined; };
/** 작은 사본이 덮을 수 있는 칸 크기 (화소) — 이보다 큰 칸은 큰 사본이나 저장소의 그림으로 */
export const QUICK_PX = QPX;
/** blob 그림 주소의 아주 작은 사본 (켤 때 덮개용 — 없으면 undefined) */
export const quickOfBlob = (u: string) => { const k = blobKey.get(u); return (k ? quickMap().get(k) : undefined) || byUrl.get(u); };
// 초상이 아닌 그림(삽화 등)도 덮개에 넣을 작은 사본을 한가할 때 만들어 둔다 (이번 실행 동안만, 최근 12장).
// 너비 720: 휴대폰 화면 폭(3배 화소)에서 480 은 두 배 넘게 늘어나 새로 고칠 때 삽화가 뿌옇게 보였다. 자잘한 그림도 담기게 상한 16만 자
const byUrl = new Map<string, string>();
export function quickFor(u: string, b: Blob, px = 720) {
  setTimeout(async () => {
    if (byUrl.has(u)) return;
    try {
      const url = await tinyOf(b, px, 0.7);
      if (!url || url.length > 160000) return;
      byUrl.set(u, url); while (byUrl.size > 12) byUrl.delete(byUrl.keys().next().value as string);
    } catch { /* 덮개에 그 그림만 빠진다 */ }
  }, 1500);
}
async function make(k: string, src: string) {
  const r = await avJob({ src, px: THUMB_PX });
  if (r.blob) { await keep(k, r.blob); if (!r.orig) void tput(k, r.blob); }   // 줄이지 못한 것(원본 그대로)은 이번에만 쓴다
  else state.set(k, 'orig');   // 일꾼을 못 쓰거나 그림을 풀지 못했다: 원본을 건다
}
async function makeTok(k: string, id: string) {
  const r = await avJob({ id, px: THUMB_PX });
  if (!r.blob) { state.set(k, 'gone'); return; }   // 그림이 없어졌거나 일꾼을 못 쓴다
  await keep(k, r.blob); if (!r.orig || r.blob.size < 400_000) void tput(k, r.blob);   // 줄이지 못한 큰 원본은 이번에만 쓴다
}
/**
 * 작게 그릴 자리의 초상 주소. 작은 그림이 준비되기 전에는 '' (잠깐 빈 칸) — 원본을 걸면 그 순간 원본을 풀어야 해서 오히려 느리다.
 * 준비되면 thumbSub 로 알린다 (useThumbs · useThumb 를 쓰는 화면이 다시 그린다)
 */
export function thumbUrl(src?: string | null): string {
  if (!src) return '';
  const p = isAvTok(src) ? tokParts(src) : null;
  // 꼬리표(dlav:)와 data: 원본이 같은 그림 열쇠를 쓰므로 이미 만들어 둔 작은 그림이 있으면 먼저 돌려준다 (대화 Av.hold 전환 때 주소가 바뀌며 깜빡이지 않게)
  const k = p ? p.key + '@' + THUMB_PX : (src.startsWith('data:') ? keyOf(src) : '');
  if (k) { const t = thumbs.get(k); if (t) { touchDecoded(k); noteRecent(k); return t; } }
  if (!p && (src.length < THUMB_MIN || !src.startsWith('data:'))) return isAvTok(src) ? '' : shownUrl(src);
  const s = state.get(k);
  if (s === 'orig') return shownUrl(src);
  if (s === 'gone') return p ? fulls.get(p.key) || '' : '';
  if (!s) ask(k, !!p, p ? () => makeTok(k, p.id) : () => make(k, src));
  else { const w = tasks.get(k); if (w) w.at = batchNow(); }   // 아직 줄에 있다: 지금 화면이 찾으니 앞으로
  return quickMap().get(k) || '';   // 준비되기 전: 지난번에 적어 둔 작은 그림이 있으면 그것을 (빈 동그라미 대신)
}
/** 작은 그림 주소를 기다려 받는다 (React 밖의 코드용: 색 뽑기 등) */
export async function thumbUrlReady(src?: string | null): Promise<string> {
  for (let i = 0; i < 3; i++) {
    const u = thumbUrl(src); if (u || !src) return u;
    const p = isAvTok(src) ? tokParts(src) : null, k = p ? p.key + '@' + THUMB_PX : keyOf(src), w = done.get(k);
    if (!w) break; await w;
  }
  return thumbUrl(src) || (isAvTok(src) ? shownUrlReady(src) : '');
}
