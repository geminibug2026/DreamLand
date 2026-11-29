// 자료 폴더 거울: 앱의 DB 객체(put/del/clear/bulk)를 감싸 서버 자료 폴더(data/store)에도 같은 내용을 보낸다.
// js/core.js 의 DB 와 src/lib/core.ts 의 DB 는 모양이 같다 — installMirror(DB) 하나로 둘 다 감싼다.
// 원칙: 어떤 경우에도 조용히 지우지 않는다. 판단이 애매하면 둘 다 남긴다(서버의 _conflicts/).
import { decode, keepSecrets, pack, packSync, timeOf, type Json } from './codec';
import { t, tn } from '../i18n';
import { Server, SERVER_HEADERS } from '../lib/server';
import { isAvTok } from '../lib/avkey';

type Fn = (...a: never[]) => unknown;
export interface MirrorDb {
  all: (s: string) => Promise<unknown>;
  get: (s: string, id: unknown) => Promise<unknown>;
  put: (s: string, v: unknown) => Promise<unknown>;
  del: (s: string, id: unknown) => Promise<unknown>;
  clear: (s: string) => Promise<unknown>;
  bulk: (s: string, list: unknown[]) => Promise<unknown>;
  /** 한 트랜잭션에서 여러 줄을 쓰고 지운다 (메시지 조각 저장) — 다 되면 쓴 줄 · 지운 id */
  batch?: (s: string, fn: (...a: never[]) => void) => Promise<{ put: unknown[]; del: unknown[] }>;
  [k: string]: Fn | unknown;
}
export const STORES = ['chars', 'chats', 'msgs', 'personas', 'lore', 'presets', 'conns', 'regex', 'kv', 'assets', 'mem'];
const SKIP_KV = /^dlmirror:/;   // 거울 자신의 표시는 보내지 않는다
const BATCH = 4 * 1024 * 1024;

export interface MirrorState {
  server: 'unknown' | 'on' | 'off';   // 서버 자료 폴더를 쓸 수 있는가
  enabled: boolean;                   // 사용자가 켜 두었는가
  phase: 'idle' | 'sync' | 'restore';
  pending: number;                    // 보내지 못하고 쌓인 수
  lastSync: number;                   // 마지막으로 서버와 맞춘 시각
  error: string;
  dir: string;
  pulled: number; pushed: number; conflicts: number;
}

interface QEntry { k: string; store: string; id: unknown; del: boolean; t: number }
interface BaseEntry { k: string; h: string | null; gen: string }
interface Meta { store: string; id: unknown; hash: string; at: number }
interface WorkerReply { gone?: boolean; same?: boolean; error?: string; hash?: string; result?: { ok: boolean; hash?: string; error?: string; stale?: boolean }; hashes?: [unknown, string][] }
interface Op { op: 'put' | 'del'; store: string; id: unknown; value?: Json; base?: string | null; keep?: boolean }
/** 보낼 값의 JSON 길이 (pack 이 이미 만든 글자에서) — 묶음 크기를 재려고 한 번 더 JSON 으로 바꾸지 않게 */
const sizes = new WeakMap<Op, number>();

const keyOf = (store: string, id: unknown) => store + '\u0001' + JSON.stringify(id);
const idOf = (v: unknown) => (v && typeof v === 'object' ? (v as { id?: unknown }).id : undefined);
const skip = (store: string, id: unknown) => id == null || (store === 'kv' && SKIP_KV.test(String(id)));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const EPOCH_KEY = 'dl-datafolder-epoch';
// 켜기 전에 서버에서 그대로 가져온 것(src/datafolder/hydrate.ts)의 서버 해시: 처음 맞출 때 기준(base)으로 삼는다 — 같은 것을 다시 받거나 새로 열지 않게
let primed: [string, unknown, string][] | null = null;
export const primeBases = (list: [string, unknown, string][]) => { primed = list; };
// 켠 뒤 뒤에서 그림을 가져오는 동안(hydrate.ts)은 처음 맞추기를 미룬다 — 아직 안 온 그림을 따로 또 받아 오지 않게
let hold: Promise<unknown> | null = null;
export const holdReconcile = (p: Promise<unknown>) => { hold = p; };
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 저장소를 못 쓰는 창 */ } };

// ── 거울 전용 IndexedDB: 보낼 줄(q)과 마지막으로 서버와 같았던 해시(base) ──
function openMirrorDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('dreamland-mirror', 1);
    r.onupgradeneeded = () => { for (const s of ['q', 'base']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'k' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function mtx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (o: IDBObjectStore) => IDBRequest | void): Promise<T> {
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode); const r = fn(t.objectStore(store));
    t.oncomplete = () => res((r ? r.result : undefined) as T); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}

/** 켜기 전에(앱이 저장소를 읽기 전에) 다른 기기가 서버에서 바꾼 것을 먼저 받아 둔다 — 켠 뒤 받아 와서 화면을 새로 여는 일(두 번 켜짐 · 깜빡임)이 없게.
 *  서버에 "이 기기가 마지막으로 본 뒤 다른 기기가 썼나"만 먼저 묻고, 그렇다고 할 때만 목록을 받는다 (보통은 작은 요청 하나).
 *  받는 것: 이 브라우저가 바꾸지 않은 것만 — 보낼 줄에 없고, 지금 값이 마지막으로 서버와 같았던 판(base)과 같은 것 · 서버에만 새로 생긴 것.
 *  둘 다 바뀐 것 · 지운 것 · 너무 많은 것은 켠 뒤 맞추기(예전 흐름)에 맡긴다. 값을 다 받은 뒤에만 쓴다 (반쯤 쓰다 마는 일이 없게). 받은 수를 돌려준다 */
export async function prePull(DB: MirrorDb, timeoutMs = 450): Promise<number> {
  if (lsGet('dl-datafolder') === 'off') return 0;
  const dev = lsGet('dl-mirror-dev'), epoch = lsGet(EPOCH_KEY) || ''; if (!dev) return 0;
  const deadline = Date.now() + timeoutMs;
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await Server.get('store/changed?dev=' + encodeURIComponent(dev), { cache: 'no-store', signal: ac.signal }); if (!r.ok) return 0;
    const c = await r.json() as { foreign?: boolean; epoch?: string }; if (!c.foreign) return 0;
    if (c.epoch && epoch && c.epoch !== epoch) return 0;   // 다른 곳에서 복원했다: 켠 뒤 흐름이 서버에 통째로 맞춘다
    const genRec = await DB.get('kv', 'dlmirror:gen').catch(() => undefined) as { gen?: string } | undefined; const gen = genRec?.gen; if (!gen) return 0;
    const mdb = await openMirrorDb();
    const [bs, queued] = await Promise.all([mtx<BaseEntry[]>(mdb, 'base', 'readonly', o => o.getAll()), mtx<QEntry[]>(mdb, 'q', 'readonly', o => o.getAll())]);
    const base = new Map(bs.filter(b => b.gen === gen).map(b => [b.k, b.h])); if (!base.size) return 0;
    const inQ = new Set(queued.map(e => e.k));
    const lr = await Server.get('store/list?dev=' + encodeURIComponent(dev), { cache: 'no-store', signal: ac.signal }); if (!lr.ok) return 0;
    const metas = await lr.json() as Meta[];
    const want: Meta[] = [];
    for (const m of metas) {
      if (Date.now() > deadline) return 0;   // 시간 상한을 넘기면 첫 화면을 막지 않고 켠 뒤 reconcile 에 맡긴다
      if (!STORES.includes(m.store) || skip(m.store, m.id)) continue;
      const k = keyOf(m.store, m.id); if (inQ.has(k)) continue;   // 이 브라우저가 바꾸고 아직 못 보낸 것
      const B = base.get(k); if (B === m.hash) continue;
      const local = await DB.get(m.store, m.id).catch(() => undefined);
      if (B === undefined || B === null) { if (local === undefined) want.push(m); continue; }   // 서버에만 새로 생긴 것
      if (local === undefined) continue;   // 이 브라우저에서 지운 것
      if ((await pack(m.store, local)).hash !== B) continue;   // 이 브라우저도 바꿨다: 둘 다 남기는 판단은 켠 뒤 맞추기에
      want.push(m);
    }
    if (!want.length || want.length > 400) return 0;
    const got: { store: string; id: unknown; hash: string; value: Json }[] = [];
    for (let i = 0; i < want.length; i += 100) {
      const pr = await Server.post('store/get', { keys: want.slice(i, i + 100).map(m => ({ store: m.store, id: m.id })) }); if (!pr.ok) return 0;
      for (const x of await pr.json() as ({ store: string; id: unknown; hash: string; value: Json } | null)[]) if (x) got.push(x);
    }
    if (got.length !== want.length) return 0;   // 그사이 서버에서 지워졌거나 못 받았다: 켠 뒤 맞추기에
    // 저장소마다 한 번에 (긴 대화의 머리와 조각이 함께 들어가게)
    const by = new Map<string, unknown[]>();
    for (const x of got) { const local = await DB.get(x.store, x.id).catch(() => undefined); const list = by.get(x.store) || []; list.push(keepSecrets(x.store, decode(x.value), local)); by.set(x.store, list); }
    for (const [store, rows] of by) await DB.bulk(store, rows);
    await mtx(mdb, 'base', 'readwrite', o => { for (const x of got) o.put({ k: keyOf(x.store, x.id), h: x.hash, gen } satisfies BaseEntry); });
    return got.length;
  } catch { return 0; }
  finally { clearTimeout(timer); }
}

export interface Mirror {
  state(): MirrorState;
  subscribe(fn: () => void): () => void;
  setEnabled(on: boolean): void;
  flush(): Promise<void>;
  sync(): Promise<void>;
  restore(name: string): Promise<void>;
  /** 밀려난 판 하나를 되살린다 (부른 쪽이 새로 연다) */
  revive(name: string): Promise<void>;
  backupNow(): Promise<unknown>;
  ready: Promise<void>;
}

export interface MirrorOpts { base?: string; reload?: () => void; toast?: (msg: string, kind?: string) => void; autoStart?: boolean }

/** DB 객체를 받아 감싼다. 서버가 없으면 감싼 채로 아무것도 보내지 않고 앱은 그대로 돈다 */
export function installMirror(DB: MirrorDb, opts: MirrorOpts = {}): Mirror {
  // 서버와의 통신은 Server 를 거친다. base 를 주면 (다른 주소의 서버) 그 앞에 붙여서 직접 부른다
  const call = (p: string, init?: RequestInit) => opts.base ? fetch(opts.base + Server.url('store/' + p), init) : Server.fetch('store/' + p, init);
  const raw = { all: DB.all.bind(DB), get: DB.get.bind(DB), put: DB.put, del: DB.del, clear: DB.clear, bulk: DB.bulk, keys: typeof DB.keys === 'function' ? (DB.keys as (s: string) => Promise<unknown[]>).bind(DB) : null };
  const st: MirrorState = { server: 'unknown', enabled: lsGet('dl-datafolder') !== 'off', phase: 'idle', pending: 0, lastSync: Number(lsGet('dl-datafolder-last')) || 0, error: '', dir: '', pulled: 0, pushed: 0, conflicts: 0 };
  let snap = { ...st }; const subs = new Set<() => void>();
  const emit = () => { snap = { ...st }; subs.forEach(f => { try { f(); } catch { /* 화면 쪽 오류 */ } }); };
  let dev = lsGet('dl-mirror-dev'); if (!dev) { dev = Math.random().toString(36).slice(2, 12); lsSet('dl-mirror-dev', dev); }
  // 저절로 새로 열 때는 지난번에 적어 둔 첫 화면(src/lib/bootsnap.ts)을 지킨다 — 켜는 도중의 덜 그려진 화면으로 덮어쓰거나 지워서, 다시 켤 때 화면이 조각조각 채워지며 깜빡이지 않게
  const reloadNow = () => { try { document.documentElement.setAttribute('data-keep-snap', ''); } catch { /* 없음 */ } (opts.reload || (() => location.reload()))(); };

  let mdb: Promise<IDBDatabase> | null = null;
  const mirrorDb = () => (mdb ||= openMirrorDb());
  const live = new Map<string, { store: string; id: unknown; del: boolean; val?: unknown }>();   // 창을 닫을 때 보낼 것 (값을 들고 있다)
  const qWrites = new Set<Promise<unknown>>();
  let needBackup = '';
  let gen = '';
  const baseMem = new Map<string, string | null>();   // 창을 닫을 때 쓸 base 사본

  async function count() { try { st.pending = await mtx<number>(await mirrorDb(), 'q', 'readonly', o => o.count()); } catch { st.pending = live.size; } emit(); }
  function note(store: string, id: unknown, del: boolean, val?: unknown) {
    if (skip(store, id)) return;
    const k = keyOf(store, id); live.set(k, { store, id, del, val });
    const p = mirrorDb().then(db => mtx(db, 'q', 'readwrite', o => o.put({ k, store, id, del, t: Date.now() + Math.random() } satisfies QEntry))).catch(() => { });
    qWrites.add(p); p.finally(() => qWrites.delete(p));
    st.pending = Math.max(st.pending, live.size); emit();
    // 메시지 묶음은 크다(긴 방은 수 MB): 답장 하나에 여러 번 저장해도 한 번만 보내도록 조금 모았다가, 화면이 한가할 때 보낸다
    if (store === 'msgs') heavyAt = Date.now();
    schedule(Date.now() - heavyAt < 5000 ? 4000 : 300);
  }
  let heavyAt = 0;

  // ── 감싸기 ──
  // frozen: 서버 자료를 받아 와 화면을 새로 열기 직전. 이 창의 메모리 상태는 낡았으므로 그 사이의 쓰기는 버린다 (받아 온 것을 덮지 않게)
  let frozen = false; const idle = () => Promise.resolve(undefined);
  // 복원 차례 (서버가 복원할 때마다 바꾼다). 이 창이 본 차례와 브라우저에 적힌 차례가 다르면 같은 브라우저의 다른 창이 복원한 것:
  // 이 창의 메모리 자료는 복원 전의 것이므로 쓰지 않고 새로 연다 (복원한 것을 옛 판으로 되돌리지 않게)
  let epoch = lsGet(EPOCH_KEY) || '', staleHit = false;
  const staleLocal = () => !!epoch && (lsGet(EPOCH_KEY) || '') !== epoch;
  const reloadSoon = () => { if (staleHit) return; staleHit = true; frozen = true; opts.toast?.(t('datafolder.stale')); setTimeout(() => reloadNow(), 900); };
  const blocked = () => { if (frozen) return true; if (staleLocal()) { reloadSoon(); return true; } return false; };
  DB.put = (s: string, v: unknown) => { if (blocked()) return idle(); const p = raw.put(s, v); note(s, idOf(v), false, v); return p; };
  DB.del = (s: string, id: unknown) => { if (blocked()) return idle(); const p = raw.del(s, id); note(s, id, true); return p; };
  DB.bulk = (s: string, list: unknown[]) => { if (blocked()) return idle(); if (list.length >= 20) needBackup ||= 'pre-import'; const p = raw.bulk(s, list); for (const v of list) note(s, idOf(v), false, v); return p; };
  if (typeof DB.batch === 'function') { const rawBatch = DB.batch.bind(DB); DB.batch = ((s: string, fn: (...a: never[]) => void) => { if (blocked()) return Promise.resolve({ put: [], del: [] }); return rawBatch(s, fn).then(r => { for (const v of r.put) note(s, idOf(v), false, v); for (const id of r.del) note(s, id, true); return r; }); }) as MirrorDb['batch']; }
  DB.clear = (s: string) => blocked() ? idle() : (async () => {
    needBackup ||= 'pre-delete';
    let rows: unknown[] = []; try { rows = (await raw.all(s)) as unknown[] || []; } catch { /* 없는 저장소 */ }
    const r = await raw.clear(s); for (const v of rows) note(s, idOf(v), true); return r;
  })();

  // ── 서버와 주고받기 ──
  async function getJson<T>(path: string): Promise<T> {
    const r = await call(path, { cache: 'no-store' }); if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw new Error(t('datafolder.err.status', { status: r.status })); return r.json() as Promise<T>;
  }
  async function post<T>(path: string, body: unknown): Promise<T> {
    const r = opts.base ? await call(path, { method: 'POST', headers: { ...SERVER_HEADERS }, body: JSON.stringify(body) }) : await Server.post('store/' + path, body);
    const j = await r.json().catch(() => ({})) as T & { error?: string }; if (!r.ok) throw new Error(j.error || t('datafolder.err.status', { status: r.status })); return j;
  }
  async function ping() {
    try {
      const s = await getJson<{ on: boolean; dir: string; epoch?: string }>('status'); st.server = s.on ? 'on' : 'off'; st.dir = s.dir || '';
      if (s.epoch) {
        if (!epoch) { epoch = s.epoch; lsSet(EPOCH_KEY, epoch); }
        else if (s.epoch !== epoch) { outdated(s.epoch); emit(); return false; }   // 다른 기기 · 창에서 복원했다: 이 브라우저 자료를 서버에 맞춘 뒤 새로 연다
      }
    }
    catch { st.server = 'off'; }
    emit(); return st.server === 'on';
  }

  // base: 마지막으로 서버와 같았던 해시. 브라우저 자료(dreamland DB)가 통째로 지워지면 gen 이 사라져 base 도 무효가 된다
  async function loadGen() {
    const rec = await raw.get('kv', 'dlmirror:gen').catch(() => undefined) as { gen?: string } | undefined;
    if (rec?.gen) gen = rec.gen; else { gen = Math.random().toString(36).slice(2) + Date.now().toString(36); await raw.put('kv', { id: 'dlmirror:gen', gen }); }
  }
  async function bases(): Promise<Map<string, string | null>> {
    const all = await mtx<BaseEntry[]>(await mirrorDb(), 'base', 'readonly', o => o.getAll());
    const m = new Map(all.filter(b => b.gen === gen).map(b => [b.k, b.h])); for (const [k, h] of m) baseMem.set(k, h); return m;
  }
  async function setBases(list: [string, string | null][]) {
    if (!list.length) return; for (const [k, h] of list) baseMem.set(k, h); const db = await mirrorDb();
    await mtx(db, 'base', 'readwrite', o => { for (const [k, h] of list) { if (h == null) o.delete(k); else o.put({ k, h, gen } satisfies BaseEntry); } });
  }

  /** 줄에 쌓인 것을 보낸다 */
  async function sendOps(ops: Op[]): Promise<{ ok: boolean; hash?: string; error?: string }[]> {
    const out: { ok: boolean; hash?: string; error?: string }[] = [];
    let batch: Op[] = [], size = 0;
    const go = async () => { if (!batch.length) return; const r = await post<{ results: { ok: boolean; hash?: string; error?: string }[]; stale?: boolean; epoch?: string }>('put', { dev, epoch, ops: batch }); if (r.stale) { outdated(r.epoch || ''); throw new Error(t('datafolder.stale')); } out.push(...r.results); batch = []; size = 0; };
    for (const op of ops) { const n = op.value === undefined ? 100 : sizes.get(op) ?? JSON.stringify(op.value).length; if (size && size + n > BATCH) await go(); batch.push(op); size += n; }
    await go(); return out;
  }

  // ── 무거운 보내기 일꾼 (못 만들면 예전처럼 화면에서) ──
  const WORKER_STORES = new Set(['msgs', 'chars', 'assets', 'mem', 'lore', 'personas']);
  let worker: Worker | null | undefined; let wn = 0; const waits = new Map<number, (r: WorkerReply) => void>();
  const pusher = () => {
    if (worker !== undefined) return worker;
    if (opts.base || Server.web || typeof Worker === 'undefined') return (worker = null);
    try {
      worker = new Worker(new URL('./pusher.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<WorkerReply & { n: number }>) => { const f = waits.get(e.data.n); if (f) { waits.delete(e.data.n); f(e.data); } };
      worker.onerror = () => { worker = null; for (const f of waits.values()) f({ error: 'worker' }); waits.clear(); };
    } catch { worker = null; }
    return worker;
  };
  const viaWorker = (job: Record<string, unknown>) => new Promise<WorkerReply>(res => { const w = pusher(); if (!w) return res({ error: 'worker' }); const n = ++wn; waits.set(n, r => { if (r.result?.stale) outdated(''); res(r); }); w.postMessage({ ...job, epoch, n }); });

  let flushing: Promise<void> | null = null, again = false, timer = 0, backoff = 1000;
  function schedule(ms: number) { clearTimeout(timer); timer = window.setTimeout(() => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(() => void flush(), { timeout: 3000 }); else void flush(); }, ms); }
  const locked = <T,>(fn: () => Promise<T>): Promise<T> => {
    const L = (navigator as Navigator & { locks?: { request(n: string, f: () => Promise<T>): Promise<T> } }).locks;
    return L ? L.request('dl-mirror', fn) : fn();
  };

  async function flushOnce() {
    if (!st.enabled) return;
    if (st.server !== 'on' && !(await ping())) throw new Error(t('datafolder.err.unreachable'));
    await Promise.all([...qWrites]);
    if (needBackup) { await post('backup', { reason: needBackup }); needBackup = ''; }
    const db = await mirrorDb();
    const q = await mtx<QEntry[]>(db, 'q', 'readonly', o => o.getAll()); if (!q.length) { live.clear(); await count(); return; }
    const base = await bases();
    const ops: Op[] = [], meta: { e: QEntry; hash: string | null }[] = [], done: QEntry[] = [];
    const nb: [string, string | null][] = []; let bad = 0;
    for (const e of q) {
      const b = base.has(e.k) ? base.get(e.k) : undefined;
      // 무거운 것(메시지 묶음 · 초상이 든 캐릭터 · 그림 · 기억 · 로어북 — 하나가 수 MB 일 수 있다)은 일꾼이 화면 밖에서 읽고 · 바꾸고 · 보낸다.
      // 화면에서 하면 그동안 화면이 멈춘다 (캐릭터 탭이 몇 초씩 안 뜨던 까닭)
      if (WORKER_STORES.has(e.store) && !e.del && pusher()) {
        const r = await viaWorker({ store: e.store, id: e.id, base: b ?? null, dev, url: Server.url('store/put'), headers: { ...SERVER_HEADERS } });
        if (r.gone || r.same) { done.push(e); continue; }
        if (r.error) throw new Error(r.error);
        if (r.result?.ok) { nb.push([e.k, r.result.hash || r.hash || null]); done.push(e); } else { bad++; st.error = r.result?.error || t('datafolder.err.save'); }
        continue;
      }
      const v = await raw.get(e.store, e.id).catch(() => undefined);
      if (v === undefined) {
        if (!e.del) { done.push(e); continue; }   // 쓰라고 했는데 없다: 지우지 않는다 (다음 시작 때 다시 맞춘다)
        if (b === undefined) { /* 서버에 보낸 적이 없을 수도: 그래도 지우기를 알린다 (서버는 _trash 로 옮긴다) */ }
        ops.push({ op: 'del', store: e.store, id: e.id, ...(b !== undefined ? { base: b } : {}) }); meta.push({ e, hash: null }); continue;
      }
      const p = await pack(e.store, v);
      if (b === p.hash) { done.push(e); continue; }
      const op: Op = { op: 'put', store: e.store, id: e.id, value: p.json, ...(b !== undefined ? { base: b } : {}) }; sizes.set(op, p.str.length); ops.push(op); meta.push({ e, hash: p.hash });
    }
    const res = await sendOps(ops);
    res.forEach((r, i) => { const m = meta[i]; if (r.ok) { nb.push([m.e.k, m.hash === null ? null : r.hash || m.hash]); done.push(m.e); } else { bad++; st.error = r.error || t('datafolder.err.save'); } });
    await setBases(nb);
    // 보내는 사이 다시 바뀐 것(t 가 달라진 것)은 지우지 않고 남긴다
    await mtx(db, 'q', 'readwrite', o => { for (const e of done) { const g = o.get(e.k); g.onsuccess = () => { const cur = g.result as QEntry | undefined; if (cur && cur.t === e.t) o.delete(e.k); }; } });
    for (const e of done) { const l = live.get(e.k); if (l && !qWrites.size) live.delete(e.k); }
    st.pushed += nb.length; if (!bad) { st.error = ''; st.lastSync = Date.now(); lsSet('dl-datafolder-last', String(st.lastSync)); }
    await count();
  }
  async function flush(): Promise<void> {
    if (flushing) { again = true; return flushing; }
    flushing = (async () => {
      try { do { again = false; await locked(flushOnce); } while (again); backoff = 1000; }
      catch (e) { st.error = navigator.onLine === false ? t('datafolder.err.offline') : (e instanceof Error ? e.message : String(e)); emit(); schedule(backoff); backoff = Math.min(backoff * 2, 60000); }
      finally { flushing = null; }
    })();
    return flushing;
  }

  async function localRows(store: string): Promise<unknown[] | null> { try { return (await raw.all(store)) as unknown[] || []; } catch { return null; } }
  async function fetchValues(keys: { store: string; id: unknown }[]): Promise<Map<string, { hash: string; value: Json }>> {
    const out = new Map<string, { hash: string; value: Json }>();
    for (let i = 0; i < keys.length; i += 100) {
      const r = await post<({ store: string; id: unknown; hash: string; value: Json } | null)[]>('get', { keys: keys.slice(i, i + 100) });
      for (const x of r) if (x) out.set(keyOf(x.store, x.id), { hash: x.hash, value: x.value });
    }
    return out;
  }
  async function dump(): Promise<Map<string, { store: string; id: unknown; hash: string; value: Json }>> {
    const r = await call('dump', { cache: 'no-store' }); if (!r.ok || !r.body) throw new Error(t('datafolder.err.dump'));
    const out = new Map<string, { store: string; id: unknown; hash: string; value: Json }>();
    const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '';
    for (; ;) {
      const { value, done } = await rd.read(); if (value) buf += value;
      let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line) { const o = JSON.parse(line) as { store: string; id: unknown; hash: string; value: Json }; out.set(keyOf(o.store, o.id), o); } }
      if (done) break;
    }
    return out;
  }
  async function writeLocal(store: string, json: Json, local: unknown) { await raw.put(store, keepSecrets(store, decode(json), local)); }

  /** 시작할 때 맞추기. 서버에만 있거나 서버가 새로우면 받아 오고, 브라우저에만 있거나 브라우저가 새로우면 올린다 */
  let syncing: Promise<void> | null = null;
  // 무거운 저장소(삽화 · 메시지 · 캐릭터 · 대화방 · 로어 · 기억)는 켤 때마다 통째로 읽어 해시를 다시 내지 않는다:
  // 이 브라우저의 쓰기는 모두 줄(q)에 남으므로, 줄에 없고 지난번 서버와 같았던(base) 것은 그대로라고 본다. 열쇠만 읽어 지운 것은 알아챈다.
  // 그래도 혹시 모를 어긋남을 위해 사흘에 한 번, 그리고 사용자가 '지금 맞추기'를 누르면 전부 읽는다.
  const HEAVY = new Set(['assets', 'msgs', 'chars', 'chats', 'lore', 'mem', 'personas']), FULL_EVERY = 3 * 864e5;   // 페르소나도 초상이 들어 있어 무겁다
  const LIGHT_READ = new Set(['assets']);   // 전부 읽을 때도 값을 들고 있지 않는 저장소 (그림 · 영상 — 하나가 수 MB, 수천 개일 수 있다)
  let wantFull = false;
  // 켤 때 맞추기의 해시는 일꾼이 낸다: 초상이 든 캐릭터 수백 개 · 메시지 묶음 · 그림을 화면에서 바꾸면 그동안 화면이 몇 초씩 멈춘다 (사흘마다의 전부 읽기 · 첫 맞추기)
  // 값은 들고 오지 않는다 — 올릴 것은 일꾼이 다시 읽어 올리고, 견줄 것만 그때 읽는다. 페르소나는 처음 만든 기본값을 가려내야 해서 화면에서 읽는다
  const HASH_IN_WORKER = new Set(['chars', 'msgs', 'lore', 'mem', 'assets']);
  const hashVia = async (store: string, ids?: unknown[]): Promise<[unknown, string][] | null> => {
    if (!HASH_IN_WORKER.has(store) || !pusher()) return null;
    const r = await viaWorker({ op: 'hash', store, ...(ids ? { ids } : {}) }); return r.error || !r.hashes ? null : r.hashes;
  };
  function reconcile(full = false): Promise<void> { if (full) wantFull = true; return syncing ||= locked(reconcileOnce).finally(() => { syncing = null; }); }
  async function reconcileOnce() {
    if (hold) { const h = hold; await h.catch(() => { }); if (hold === h) hold = null; }
    if (!st.enabled || !(await ping())) return;
    st.phase = 'sync'; emit();
    try {
      await loadGen();
      if (primed) { const p = primed; primed = null; await setBases(p.map(([s, id, h]): [string, string | null] => [keyOf(s, id), h])); }
      // 줄에 남은 것은 먼저 보내지 않는다 (비어 있는 새 브라우저의 기본값이 서버 자료를 덮지 않게). 지우기 표시만 아래에서 따른다
      await Promise.all([...qWrites]);
      const qdb = await mirrorDb(); const queued = await mtx<QEntry[]>(qdb, 'q', 'readonly', o => o.getAll());
      const qDel = new Set(queued.filter(e => e.del).map(e => e.k));
      const metas = await getJson<Meta[]>('list?dev=' + encodeURIComponent(dev || ''));   // 기기를 알리면 서버가 '이 기기가 본 뒤 다른 기기가 썼나'를 다시 센다 (prePull)
      const server = new Map(metas.filter(m => !skip(m.store, m.id)).map(m => [keyOf(m.store, m.id), m]));
      const base = await bases();
      const stores = [...new Set([...STORES, ...metas.map(m => m.store)])];
      const local = new Map<string, { store: string; id: unknown; v?: unknown; hash: string; json?: Json }>();
      const known = new Set<string>();
      const lastFull = Number(lsGet('dl-datafolder-full')) || 0, quick = !wantFull && !!raw.keys && base.size > 0 && Date.now() - lastFull < FULL_EVERY;
      wantFull = false;
      const inQueue = new Set([...queued.map(e => e.k), ...live.keys()]);
      // 여기부터는 저장소를 읽어 해시를 내는 일: 첫 화면을 그리는 것과 겹치지 않게 화면이 한가해진 뒤에 한다
      await new Promise<void>(r => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: 1500 }); else setTimeout(r, 0); });
      for (const s of stores) {
        if (quick && HEAVY.has(s)) {
          let ids: unknown[] | null = null; try { ids = await raw.keys!(s); } catch { ids = null; }
          if (!ids) continue; known.add(s);
          const need: unknown[] = [];
          for (const id of ids) {
            if (skip(s, id)) continue; const k = keyOf(s, id), b = base.get(k);
            if (b != null && !inQueue.has(k)) { local.set(k, { store: s, id, hash: b }); continue; }
            need.push(id);
          }
          const hs = need.length ? await hashVia(s, need) : null;
          if (hs) { for (const [id, hash] of hs) local.set(keyOf(s, id), { store: s, id, hash }); await sleep(0); continue; }
          for (const id of need) {
            const v = await raw.get(s, id); if (v === undefined) continue;
            // 그림은 해시만 남긴다 (서버가 꺼져 있는 동안 그린 그림이 수백 장 쌓여 있어도 한꺼번에 메모리에 들지 않게 — 올릴 때 다시 읽는다)
            const p = await pack(s, v); local.set(keyOf(s, id), LIGHT_READ.has(s) ? { store: s, id, hash: p.hash } : { store: s, id, v, hash: p.hash, json: p.json });
          }
          await sleep(0); continue;
        }
        { const hs = await hashVia(s); if (hs) { known.add(s); for (const [id, hash] of hs) if (!skip(s, id)) local.set(keyOf(s, id), { store: s, id, hash }); await sleep(0); continue; } }
        // 그림 저장소는 전부 읽을 때도 한 장씩 읽어 해시만 남긴다 — 통째로 읽으면 그림이 많을 때 수백 MB 가 한꺼번에 메모리에 올라 폰에서 창이 죽는다.
        // 값은 들고 있지 않는다: 올리거나 견줄 때만 그 한 장을 다시 읽는다 (아래 later · decide)
        if (LIGHT_READ.has(s) && raw.keys) {
          let ids: unknown[] | null = null; try { ids = await raw.keys(s); } catch { ids = null; }
          if (ids) {
            known.add(s);
            for (const id of ids) { if (skip(s, id)) continue; const v = await raw.get(s, id); if (v === undefined) continue; const p = await pack(s, v); local.set(keyOf(s, id), { store: s, id, hash: p.hash }); }
            await sleep(0); continue;
          }
        }
        const rows = await localRows(s); if (!rows) continue; known.add(s);
        for (const v of rows) { const id = idOf(v); if (skip(s, id)) continue; const p = await pack(s, v); local.set(keyOf(s, id), { store: s, id, v, hash: p.hash, json: p.json }); }
        await sleep(0);
      }
      const empty = ['chars', 'chats', 'msgs', 'lore', 'assets', 'mem'].every(s => ![...local.values()].some(l => l.store === s));
      // 브라우저가 비었다 (지워졌거나 다른 기기): 서버 것을 따른다. 첫 맞추기가 도중에 끊겨(새로 열기 · 창 닫기) 일부만 받았어도
      // 끝까지 맞출 때까지는 빈 브라우저로 본다 — 그 사이 켜면서 저절로 만든 기본 설정이 서버의 설정 · 꾸미기 · 빠른 답장을 덮지 않게
      const fresh = !base.size && server.size > 0 && (empty || lsGet('dl-datafolder-fresh') === '1');
      if (fresh) lsSet('dl-datafolder-fresh', '1');
      const later: { store: string; id: unknown; base?: string | null }[] = [];
      const pulls: Meta[] = [], pushes: Op[] = [], asides: { store: string; id: unknown; value: Json; note: string }[] = [], decide: string[] = [], nb: [string, string | null][] = [];
      for (const k of new Set([...local.keys(), ...server.keys()])) {
        const L = local.get(k), R = server.get(k), B = base.has(k) ? base.get(k) : undefined;
        if (R && !known.has(R.store)) continue;   // 브라우저에 없는 저장소 (새 판의 것): 그대로 둔다
        if (L && R && L.hash === R.hash) { if (B !== L.hash) nb.push([k, L.hash]); continue; }
        if (!L && R) { if (qDel.has(k) || (B !== undefined && B === R.hash)) pushes.push({ op: 'del', store: R.store, id: R.id, base: B }); else pulls.push(R); continue; }
        if (L && !R) {
          if (L.json === undefined) { later.push(L); continue; }   // 읽지 않고 넘긴 것: 아래에서 읽어 올린다
          if (fresh && ['presets', 'personas'].includes(L.store) && (timeOf(L.store, L.v) || 0) > Date.now() - 10 * 60000) { asides.push({ store: L.store, id: L.id, value: L.json as Json, note: '처음 불러올 때 저절로 만들어진 것' }); continue; }
          pushes.push({ op: 'put', store: L.store, id: L.id, value: L.json as Json }); continue;
        }
        if (!L || !R) continue;
        if (B === L.hash) { pulls.push(R); continue; }
        if (B === R.hash) { if (L.json === undefined) { later.push({ store: L.store, id: L.id, base: B }); continue; } pushes.push({ op: 'put', store: L.store, id: L.id, value: L.json as Json, base: B }); continue; }
        decide.push(k);
      }
      for (const L of later) {
        const base0 = L.base !== undefined ? { base: L.base } : {};
        if (pusher() && WORKER_STORES.has(L.store)) { pushes.push({ op: 'put', store: L.store, id: L.id, ...base0 }); continue; }   // 값은 일꾼이 읽는다 (아래 '올리기')
        const v = await raw.get(L.store, L.id); if (v === undefined) continue; const p = await pack(L.store, v); pushes.push({ op: 'put', store: L.store, id: L.id, value: p.json, ...base0 });
      }
      // 양쪽이 다 바뀌었거나 이전 기록이 없다: 고친 시각으로 고르고, 밀려난 쪽은 _conflicts 에 남긴다
      if (decide.length) {
        const sv = await fetchValues(decide.map(k => { const m = server.get(k)!; return { store: m.store, id: m.id }; }));
        for (const k of decide) {
          const L = local.get(k)!, R = server.get(k)!, got = sv.get(k);
          if (L.json === undefined) { const v = await raw.get(L.store, L.id); if (v === undefined) continue; L.v = v; L.json = (await pack(L.store, v)).json; }   // 해시만 들고 있던 그림: 견줄 때만 읽는다
          if (!got) { pushes.push({ op: 'put', store: L.store, id: L.id, value: L.json as Json }); continue; }
          const tl = timeOf(L.store, L.v), tr = timeOf(R.store, decode(got.value));
          // 고친 시각을 모르는 것(설정 등)을 이 브라우저가 한 번도 서버와 맞춘 적 없으면(base 없음) 서버 판을 따른다: 브라우저 것은 켜면서 만든 기본값일 수 있다
          const serverWins = fresh ? true : tl != null && tr != null ? tr > tl : !base.has(k);
          if (serverWins) { asides.push({ store: L.store, id: L.id, value: L.json as Json, note: '서버 판이 더 새로워 브라우저 판을 남겨 둠' }); pulls.push(R); }
          else pushes.push({ op: 'put', store: L.store, id: L.id, value: L.json as Json, keep: true });   // 서버 판은 서버가 _conflicts 로 옮긴다
        }
      }
      for (const a of asides) await post('conflict', { ...a, dev });
      st.conflicts += asides.length + pushes.filter(p => p.keep).length;
      // 받아 오기
      // 긴 대화는 조각이 머리보다 먼저 닿아야 한다 (id 차례: '방!…' 이 '방' 앞) · 지우기는 쓰기를 모두 마친 뒤
      const byKey = (a: { store: string; id: unknown }, b: { store: string; id: unknown }) => { const x = keyOf(a.store, a.id), y = keyOf(b.store, b.id); return x < y ? -1 : x > y ? 1 : 0; };
      pulls.sort(byKey);
      pushes.sort((a, b) => ((a.op === 'del' ? 1 : 0) - (b.op === 'del' ? 1 : 0)) || byKey(a, b));
      if (pulls.length || asides.length) frozen = true;
      if (pulls.length) {
        const vals = pulls.length > 200 ? await dump() : await fetchValues(pulls.map(m => ({ store: m.store, id: m.id })));
        for (const m of pulls) { const k = keyOf(m.store, m.id), got = vals.get(k); if (!got) continue; await writeLocal(m.store, got.value, local.get(k)?.v); nb.push([k, got.hash]); }
      }
      for (const a of asides) if (!pulls.some(p => keyOf(p.store, p.id) === keyOf(a.store, a.id))) await raw.del(a.store, a.id);   // 저절로 만들어진 기본값만: 서버 _conflicts 에 남긴 뒤
      // 올리기 — 무거운 저장소의 보통 올리기는 일꾼이 화면 밖에서 (화면에서 수 MB 를 보내면 그동안 화면이 멈춘다)
      const viaW = pusher() ? pushes.filter(p => p.op === 'put' && !p.keep && WORKER_STORES.has(p.store)) : [], rest = pushes.filter(p => !viaW.includes(p));
      for (const p of viaW) {
        const r = await viaWorker({ store: p.store, id: p.id, base: p.base ?? null, dev, url: Server.url('store/put'), headers: { ...SERVER_HEADERS } });
        if (r.same) { nb.push([keyOf(p.store, p.id), r.hash || null]); continue; }
        if (r.result?.ok) nb.push([keyOf(p.store, p.id), r.result.hash || r.hash || null]);
      }
      for (let i = rest.length - 1; i >= 0; i--) { const p = rest[i]; if (p.op !== 'put' || p.value !== undefined) continue; const v = await raw.get(p.store, p.id); if (v === undefined) { rest.splice(i, 1); continue; } p.value = (await pack(p.store, v)).json; }
      const res = await sendOps(rest);
      res.forEach((r, i) => { const p = rest[i]; if (r.ok) nb.push([keyOf(p.store, p.id), p.op === 'del' ? null : r.hash || null]); });
      await setBases(nb); lsSet('dl-datafolder-fresh', '0');
      // 맞추기 전에 쌓여 있던 줄은 이제 처리했다 (그 사이 다시 바뀐 것은 남긴다)
      await mtx(qdb, 'q', 'readwrite', o => { for (const e of queued) { const g = o.get(e.k); g.onsuccess = () => { const cur = g.result as QEntry | undefined; if (cur && cur.t === e.t) o.delete(e.k); }; } });
      for (const e of queued) live.delete(e.k);
      st.pulled += pulls.length; st.pushed += pushes.length; st.lastSync = Date.now(); lsSet('dl-datafolder-last', String(st.lastSync)); st.error = '';
      if (!quick) lsSet('dl-datafolder-full', String(Date.now()));
      if (pulls.length || asides.length) {
        // 새로 연 뒤에도 또 받아 오면 무언가 맞지 않는 것: 2분 안에 세 번이면 멈추고 알린다 (무한히 새로 열지 않게)
        const hist = (sessionStorage.getItem('dl-mirror-reload') || '').split(',').map(Number).filter(t => t > Date.now() - 120000);
        if (hist.length < 3) { sessionStorage.setItem('dl-mirror-reload', [...hist, Date.now()].join(',')); opts.toast?.(tn('datafolder.pulled', pulls.length), 'ok'); await sleep(600); reloadNow(); }
        else { frozen = false; st.error = t('datafolder.err.loop'); opts.toast?.(st.error, 'err'); }
      }
    } catch (e) { st.error = e instanceof Error ? e.message : String(e); schedule(5000); }
    finally { st.phase = 'idle'; await count(); }
  }

  /** 밀려난 판(서버 _conflicts · _trash) 하나를 되살린다: 브라우저의 지금 판은 서버 _conflicts 에 남기고, 고른 판을 브라우저에 쓴 뒤(키는 브라우저 것을 지킨다) 서버로 보낸다 */
  async function revive(name: string) {
    const r = await getJson<{ store: string; id: unknown; value: Json } | null>('aside-get?name=' + encodeURIComponent(name));
    if (!r || !STORES.includes(r.store) || skip(r.store, r.id)) throw new Error('not found');
    const cur = await raw.get(r.store, r.id);
    if (cur !== undefined) await post('conflict', { store: r.store, id: r.id, value: (await pack(r.store, cur)).json, note: '되살리기 전 판', dev });
    await DB.put(r.store, keepSecrets(r.store, decode(r.value), cur));
    await flush();
  }

  /** 백업으로 되돌린다: 서버가 지금 상태를 먼저 백업하고 되돌린 뒤, 브라우저도 서버와 똑같이 맞춘다 */
  async function restore(name: string) {
    st.phase = 'restore'; emit();
    try {
      await flush(); if (st.pending) await flushOnce();
      const r = await post<{ epoch?: string }>('restore', { name });
      if (r.epoch) { epoch = r.epoch; lsSet(EPOCH_KEY, epoch); }   // 이 브라우저의 다른 창은 이제 낡았다: 쓰려 하면 새로 연다
      frozen = true;
      await adoptServer();
      try { new BroadcastChannel('dl-mirror').postMessage('restored'); } catch { /* 없음 */ }
      reloadNow();
    } finally { st.phase = 'idle'; await count(); }
  }
  /** 브라우저 자료를 서버와 똑같이 맞춘다 (복원 직후 · 다른 곳에서 복원한 뒤 낡은 창) */
  async function adoptServer() {
    await locked(async () => {
      const all = await dump(); const nb: [string, string | null][] = [];
      for (const s of STORES) {
        const rows = await localRows(s); if (!rows) continue;
        const mine = new Map(rows.map(v => [keyOf(s, idOf(v)), v]));
        for (const [k, o] of all) if (o.store === s) { const lv = mine.get(k); if (!lv || (await pack(s, lv)).hash !== o.hash) await writeLocal(s, o.value, lv); nb.push([k, o.hash]); }
        for (const [k, v] of mine) if (!all.has(k) && !skip(s, idOf(v))) { await raw.del(s, idOf(v)); nb.push([k, null]); }   // 지우기 전 상태는 서버 백업에 있다
      }
      await setBases(nb);
      const db = await mirrorDb(); await mtx(db, 'q', 'readwrite', o => o.clear()); live.clear();
    });
  }
  /** 서버에서 복원이 있었다 (다른 기기 · 다른 브라우저): 이 창의 쓰기를 멈추고, 이 브라우저 자료를 서버에 맞춘 뒤 새로 연다.
   *  이 창이 보내려던 것은 서버가 _conflicts 에 남겼다 */
  let outdating = false;
  function outdated(next: string) {
    if (outdating) return; outdating = true; frozen = true;
    // 같은 브라우저의 다른 창이 복원했으면 자료는 이미 맞춰져 있다: 새로 열기만
    if (staleLocal()) { reloadSoon(); return; }
    setTimeout(() => void (async () => {
      try {
        let e = next; if (!e) { try { e = (await getJson<{ epoch?: string }>('status')).epoch || ''; } catch { /* 아래에서 그대로 새로 연다 */ } }
        st.phase = 'restore'; emit(); opts.toast?.(t('datafolder.stale'));
        await adoptServer();
        if (e) { epoch = e; lsSet(EPOCH_KEY, e); }
      } catch (err) { console.warn('[자료 폴더] 서버에 맞추지 못함', err); }
      reloadNow();
    })(), 0);
  }

  // 창을 닫기 전에: 들고 있는 작은 것들을 sendBeacon 으로 (나머지는 줄에 남아 다음에 보낸다)
  function beacon() {
    if (!st.enabled || st.server !== 'on' || !live.size || !navigator.sendBeacon) return;
    let ops: Op[] = [], size = 0, msgsLeft = false;
    for (const l of live.values()) {
      try {
        const b = baseMem.get(keyOf(l.store, l.id)); const base = b === undefined ? {} : { base: b };
        if (l.del) { ops.push({ op: 'del', store: l.store, id: l.id, ...base }); size += 100; continue; }
        // 캐릭터의 초상 꼬리표(메모리에만 있는 꼴 — src/lib/avatars.ts)가 든 값은 보내지 않는다: 서버에 그림 대신 꼬리표가 남는다 (줄에 남아 있으니 다음에 저장소에서 읽어 보낸다)
        if (l.store === 'chars' && isAvTok((l.val as { avatar?: unknown } | undefined)?.avatar)) continue;
        const p = packSync(l.store, l.val); if (size + p.str.length > 60000) { if (l.store === 'msgs') msgsLeft = true; continue; } ops.push({ op: 'put', store: l.store, id: l.id, value: p.json, ...base }); size += p.str.length;
      } catch { if (l.store === 'msgs') msgsLeft = true; /* Blob 등: 다음에 */ }
    }
    // 긴 대화의 머리와 조각은 함께여야 한다: 하나라도 못 보내면 메시지는 모두 다음에 (줄에 남아 있다). 지우기는 쓰기 뒤에
    if (msgsLeft) ops = ops.filter(o => o.store !== 'msgs');
    ops.sort((a, b) => (a.op === 'del' ? 1 : 0) - (b.op === 'del' ? 1 : 0));
    if (!ops.length) return;
    // 서버 자료를 받아 와 새로 여는 중(frozen) · 복원 뒤 낡은 창: 메모리에 들고 있던 값은 옛것이다 — 보내면 방금 받은 것을 덮는다
    if (frozen || staleHit || staleLocal()) return;
    const blob = new Blob([JSON.stringify({ dev, epoch, ops })], { type: 'text/plain' });
    if (opts.base) navigator.sendBeacon(opts.base + Server.url('store/beacon'), blob); else Server.beacon('store/beacon', blob);
  }
  addEventListener('pagehide', beacon);
  addEventListener('online', () => { st.server = 'unknown'; void flush(); });
  try { new BroadcastChannel('dl-mirror').onmessage = e => { if (e.data === 'restored') reloadNow(); }; } catch { /* 없음 */ }
  // 서버가 꺼져 있다가 켜지면 쌓인 것을 보낸다
  window.setInterval(() => { if (st.enabled && (st.pending || st.server !== 'on')) void (st.server === 'on' ? flush() : ping().then(ok => { if (ok) void reconcile(); })); }, 30000);

  const ready = opts.autoStart === false ? Promise.resolve() : reconcile();
  void count();
  return {
    state: () => snap,
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
    setEnabled(on) { st.enabled = on; lsSet('dl-datafolder', on ? 'on' : 'off'); emit(); if (on) void reconcile(); },
    flush, sync: () => reconcile(true), restore, revive,
    backupNow: () => post('backup', { reason: 'manual' }),
    ready,
  };
}
