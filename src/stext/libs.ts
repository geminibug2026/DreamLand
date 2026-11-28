// 실리태번 확장이 기대하는 라이브러리 · 도우미 함수의 가벼운 대역 (lib.js · utils.js 의 자리).
// 원본을 옮겨 오지 않고, 확장들이 실제로 많이 쓰는 꼴만 같은 이름 · 같은 쓰임으로 만든다
import { render, sanitize } from '../lib/format';
import { uid } from '../lib/core';

type Obj = Record<string, unknown>;

// ── Handlebars (확장 템플릿 · settings.html 용): {{a.b}} · {{{html}}} · {{#if}} · {{#unless}} · {{#each}} · {{else}} · {{this}} · {{@index}} ──
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const helpers: Record<string, (...a: unknown[]) => unknown> = {};
function lookup(path: string, ctx: unknown[], meta: Obj): unknown {
  path = path.trim(); if (path === 'this' || path === '.') return ctx[0];
  if (path.startsWith('@')) return meta[path.slice(1)];
  let up = 0; while (path.startsWith('../')) { up++; path = path.slice(3); }
  let v: unknown = ctx[Math.min(up, ctx.length - 1)];
  for (const k of path.replace(/^this\./, '').split('.')) { if (v == null) return undefined; v = (v as Obj)[k]; }
  return v;
}
function evalExpr(expr: string, ctx: unknown[], meta: Obj): unknown {
  const parts = expr.trim().match(/"[^"]*"|'[^']*'|\S+/g) || [];
  const val = (p: string) => /^["']/.test(p) ? p.slice(1, -1) : /^-?\d+(\.\d+)?$/.test(p) ? +p : p === 'true' ? true : p === 'false' ? false : lookup(p, ctx, meta);
  const h0 = parts[0]; if (parts.length > 1 && h0 && helpers[h0]) return helpers[h0](...parts.slice(1).map(val));
  return val(parts[0] || '');
}
type Node = { t: 'text'; v: string } | { t: 'var'; v: string; raw: boolean } | { t: 'block'; name: string; arg: string; body: Node[]; alt: Node[] };
function parse(src: string): Node[] {
  const root: Node[] = [], stack: { node: Extract<Node, { t: 'block' }>; inAlt: boolean }[] = [];
  const push = (n: Node) => { const top = stack[stack.length - 1]; (top ? (top.inAlt ? top.node.alt : top.node.body) : root).push(n); };
  const re = /\{\{(\{)?\s*([#/^]?)([^}]*?)\s*\}?\}\}/g; let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) push({ t: 'text', v: src.slice(last, m.index) }); last = re.lastIndex;
    const [, triple, sig, body] = m;
    if (body.startsWith('!')) continue;   // 주석
    if (sig === '#') { const [name, ...rest] = body.split(/\s+/); const node: Extract<Node, { t: 'block' }> = { t: 'block', name, arg: rest.join(' '), body: [], alt: [] }; push(node); stack.push({ node, inAlt: false }); }
    else if (sig === '/') stack.pop();
    else if (body === 'else' || sig === '^') { const top = stack[stack.length - 1]; if (top) top.inAlt = true; }
    else push({ t: 'var', v: body, raw: !!triple });
  }
  if (last < src.length) push({ t: 'text', v: src.slice(last) });
  return root;
}
function run(nodes: Node[], ctx: unknown[], meta: Obj): string {
  let out = '';
  for (const n of nodes) {
    if (n.t === 'text') out += n.v;
    else if (n.t === 'var') { const v = evalExpr(n.v, ctx, meta); out += n.raw ? String(v ?? '') : esc(v); }
    else {
      const v = evalExpr(n.arg, ctx, meta), truthy = Array.isArray(v) ? v.length > 0 : !!v;
      if (n.name === 'if') out += run(truthy ? n.body : n.alt, ctx, meta);
      else if (n.name === 'unless') out += run(truthy ? n.alt : n.body, ctx, meta);
      else if (n.name === 'with') out += truthy ? run(n.body, [v, ...ctx], meta) : run(n.alt, ctx, meta);
      else if (n.name === 'each') {
        const list = Array.isArray(v) ? v.map((x, i) => [i, x] as const) : v && typeof v === 'object' ? Object.entries(v as Obj) : [];
        out += list.length ? list.map(([k, x], i) => run(n.body, [x, ...ctx], { ...meta, index: i, key: k, first: i === 0, last: i === list.length - 1 })).join('') : run(n.alt, ctx, meta);
      } else if (helpers[n.name]) { const r = helpers[n.name](v, { fn: (c: unknown) => run(n.body, [c, ...ctx], meta), inverse: (c: unknown) => run(n.alt, [c, ...ctx], meta) }); out += String(r ?? ''); }
      else out += run(truthy ? n.body : n.alt, ctx, meta);
    }
  }
  return out;
}
export const Handlebars = {
  compile: (src: string) => { const tree = parse(String(src)); return (data: unknown = {}) => run(tree, [data], {}); },
  registerHelper: (name: string, fn: (...a: unknown[]) => unknown) => { helpers[name] = fn; },
  unregisterHelper: (name: string) => { delete helpers[name]; },
  SafeString: class { constructor(public s: string) { } toString() { return this.s; } },
  escapeExpression: esc,
};

// ── showdown: 마크다운 → HTML (앱의 글 그리기) ──
export const showdown = {
  Converter: class { constructor(public opts: Obj = {}) { } makeHtml(md: string) { return render(String(md || ''), { style: 'plain', prose: false }); } setOption() { } getOption() { return undefined; } setFlavor() { } },
  setOption() { }, getOption() { return undefined; }, extension() { }, setFlavor() { },
};

// ── DOMPurify ──
export const DOMPurify = { sanitize: (html: unknown) => sanitize(String(html ?? '')), addHook() { }, removeHook() { }, removeAllHooks() { }, setConfig() { }, isSupported: true };

// ── moment (자주 쓰는 것만): moment(), moment(ts), .format('YYYY-MM-DD HH:mm'), .fromNow(), .valueOf(), .unix(), .add/.subtract, .diff, .isValid ──
type Mo = ReturnType<typeof mk>;
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const UNITS: Record<string, number> = { ms: 1, millisecond: 1, milliseconds: 1, s: 1e3, second: 1e3, seconds: 1e3, m: 6e4, minute: 6e4, minutes: 6e4, h: 36e5, hour: 36e5, hours: 36e5, d: 864e5, day: 864e5, days: 864e5, w: 6048e5, week: 6048e5, weeks: 6048e5 };
function mk(d: Date) {
  const o = {
    _d: d, _isAMomentObject: true,
    isValid: () => !isNaN(d.getTime()), valueOf: () => d.getTime(), unix: () => Math.floor(d.getTime() / 1000), toDate: () => new Date(d), toISOString: () => d.toISOString(), toString: () => d.toString(),
    format(f = 'YYYY-MM-DDTHH:mm:ssZ') {
      const H = d.getHours(), map: Record<string, string> = { YYYY: String(d.getFullYear()), YY: String(d.getFullYear()).slice(-2), MMMM: d.toLocaleString('en', { month: 'long' }), MMM: d.toLocaleString('en', { month: 'short' }), MM: pad(d.getMonth() + 1), M: String(d.getMonth() + 1), DD: pad(d.getDate()), D: String(d.getDate()), dddd: d.toLocaleString('en', { weekday: 'long' }), ddd: d.toLocaleString('en', { weekday: 'short' }), HH: pad(H), H: String(H), hh: pad(H % 12 || 12), h: String(H % 12 || 12), mm: pad(d.getMinutes()), m: String(d.getMinutes()), ss: pad(d.getSeconds()), s: String(d.getSeconds()), A: H < 12 ? 'AM' : 'PM', a: H < 12 ? 'am' : 'pm', Z: (() => { const z = -d.getTimezoneOffset(); return (z >= 0 ? '+' : '-') + pad(Math.floor(Math.abs(z) / 60)) + ':' + pad(Math.abs(z) % 60); })() };
      if (f === 'LL') f = 'MMMM D, YYYY'; else if (f === 'LLL') f = 'MMMM D, YYYY h:mm A'; else if (f === 'LT') f = 'h:mm A'; else if (f === 'L') f = 'MM/DD/YYYY';
      return f.replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|m|ss|s|A|a|Z/g, (t, lit) => lit ?? map[t] ?? t);
    },
    fromNow() { const s = (Date.now() - d.getTime()) / 1000, a = Math.abs(s), f = (n: number, u: string) => `${n} ${u}${n === 1 ? '' : 's'}`; const t = a < 45 ? 'a few seconds' : a < 3600 ? f(Math.round(a / 60) || 1, 'minute') : a < 86400 ? f(Math.round(a / 3600), 'hour') : a < 2592000 ? f(Math.round(a / 86400), 'day') : a < 31536000 ? f(Math.round(a / 2592000), 'month') : f(Math.round(a / 31536000), 'year'); return s >= 0 ? `${t} ago` : `in ${t}`; },
    add(n: number, u = 'ms') { return mk(new Date(d.getTime() + n * (UNITS[u] || 1))); },
    subtract(n: number, u = 'ms') { return mk(new Date(d.getTime() - n * (UNITS[u] || 1))); },
    diff(b: unknown, u = 'ms') { return (d.getTime() - toDate(b).getTime()) / (UNITS[u] || 1); },
    isBefore: (b: unknown) => d < toDate(b), isAfter: (b: unknown) => d > toDate(b), isSame: (b: unknown) => +d === +toDate(b),
    clone: () => mk(new Date(d)), startOf: (u: string) => { const x = new Date(d); if (u === 'day') x.setHours(0, 0, 0, 0); return mk(x); },
  };
  return o;
}
const toDate = (v: unknown): Date => v instanceof Date ? v : v && typeof v === 'object' && '_d' in (v as Obj) ? (v as { _d: Date })._d : v == null ? new Date() : new Date(v as string | number);
export const moment = Object.assign((v?: unknown) => mk(toDate(v)), { unix: (s: number) => mk(new Date(s * 1000)), isMoment: (v: unknown) => !!(v as Obj)?._isAMomentObject, duration: (n: number, u = 'ms') => ({ asMilliseconds: () => n * (UNITS[u] || 1), asSeconds: () => n * (UNITS[u] || 1) / 1e3, humanize: () => mk(new Date(Date.now() - n * (UNITS[u] || 1))).fromNow().replace(/ ago$/, '') }), locale: () => 'en' });
export type { Mo };

// ── Fuse (흐린 찾기): 글자가 들어 있는지로 가린다 ──
export class Fuse<T> {
  constructor(private list: T[], private opts: { keys?: (string | { name: string })[] } = {}) { }
  setCollection(list: T[]) { this.list = list; }
  search(q: string) { const term = String(q || '').toLowerCase(), keys = (this.opts.keys || []).map(k => typeof k === 'string' ? k : k.name);
    const hay = (x: T) => keys.length ? keys.map(k => String(k.split('.').reduce<unknown>((v, p) => (v as Obj)?.[p], x) ?? '')).join(' ') : String(x);
    return this.list.map((item, refIndex) => ({ item, refIndex, score: hay(item).toLowerCase().indexOf(term) })).filter(r => r.score >= 0).sort((a, b) => a.score - b.score); }
}

// ── localforage: 확장마다 브라우저 저장소에 따로 (IndexedDB 한 칸) ──
function forage(name = 'localforage') {
  const dbp = new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('dl-st-forage-' + name, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest) => dbp.then(db => new Promise<T>((res, rej) => { const q = fn(db.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => res(q.result as T); q.onerror = () => rej(q.error); }));
  return {
    getItem: <T,>(k: string) => tx<T | undefined>('readonly', s => s.get(k)).then(v => v ?? null),
    setItem: <T,>(k: string, v: T) => tx('readwrite', s => s.put(v, k)).then(() => v),
    removeItem: (k: string) => tx('readwrite', s => s.delete(k)).then(() => undefined),
    clear: () => tx('readwrite', s => s.clear()).then(() => undefined),
    keys: () => tx<IDBValidKey[]>('readonly', s => s.getAllKeys()).then(a => a.map(String)),
    length: () => tx<number>('readonly', s => s.count()),
    iterate: async (fn: (v: unknown, k: string, i: number) => unknown) => { const ks = await tx<IDBValidKey[]>('readonly', s => s.getAllKeys()); let i = 0; for (const k of ks) { const v = await tx('readonly', s => s.get(k)); const r = fn(v, String(k), ++i); if (r !== undefined) return r; } return undefined; },
    ready: () => dbp.then(() => undefined), config() { }, createInstance: (o: { name?: string; storeName?: string } = {}) => forage(`${o.name || name}-${o.storeName || ''}`),
  };
}
export const localforage = forage();

// ── utils.js 에서 확장들이 자주 쓰는 것 ──
export function getStringHash(str: string, seed = 0) {   // 32비트 정수 지문 (같은 글이면 같은 값)
  if (typeof str !== 'string') return 0;
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
export const utils = {
  debounce: <F extends (...a: never[]) => unknown>(fn: F, ms = 300) => { let t = 0; return (...a: Parameters<F>) => { clearTimeout(t); t = window.setTimeout(() => fn(...a), ms); }; },
  debounceAsync: <F extends (...a: never[]) => unknown>(fn: F, ms = 300) => { let t = 0; return (...a: Parameters<F>) => new Promise(res => { clearTimeout(t); t = window.setTimeout(() => res(fn(...a)), ms); }); },
  throttle: <F extends (...a: never[]) => unknown>(fn: F, ms = 300) => { let last = 0; return (...a: Parameters<F>) => { const n = Date.now(); if (n - last >= ms) { last = n; return fn(...a); } }; },
  delay: (ms: number) => new Promise(r => setTimeout(r, ms)),
  uuidv4: () => (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() || uid() + uid(),
  escapeHtml: esc, escapeRegex: (s: string) => String(s).replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&'),
  getStringHash,
  isTrueBoolean: (s: unknown) => ['on', 'true', '1', 'yes'].includes(String(s ?? '').trim().toLowerCase()),
  isFalseBoolean: (s: unknown) => ['off', 'false', '0', 'no'].includes(String(s ?? '').trim().toLowerCase()),
  onlyUnique: (v: unknown, i: number, a: unknown[]) => a.indexOf(v) === i,
  waitUntilCondition: (cond: () => unknown, timeout = 1000, interval = 100) => new Promise<void>((res, rej) => { const start = Date.now(); const tick = () => { let ok = false; try { ok = !!cond(); } catch { } if (ok) return res(); if (Date.now() - start > timeout) return rej(new Error('Timed out waiting for condition to be true')); setTimeout(tick, interval); }; tick(); }),
  copyText: async (text: string) => { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); } },
  download: (content: BlobPart, fileName: string, contentType = 'text/plain') => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([content], { type: contentType })); a.href = u; a.download = fileName; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); },
  getBase64Async: (file: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); }),
  getFileText: (file: Blob) => file.text(),
  parseJsonFile: async (file: Blob) => JSON.parse(await file.text()),
  trimToEndSentence: (s: string) => { const m = String(s || '').match(/^[\s\S]*[.!?…。！？"”』」)\]*~]/); return m ? m[0] : String(s || ''); },
  stringFormat: (f: string, ...a: unknown[]) => String(f).replace(/{(\d+)}/g, (m, i) => a[+i] !== undefined ? String(a[+i]) : m),
  isValidUrl: (s: string) => { try { new URL(s); return true; } catch { return false; } },
  sortMoments: (a: { valueOf(): number }, b: { valueOf(): number }) => b.valueOf() - a.valueOf(),
  timestampToMoment: (ts: unknown) => moment(typeof ts === 'number' ? ts : Date.parse(String(ts || '')) || undefined),
  humanizedDateTime: () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}@${pad(d.getHours())}h${pad(d.getMinutes())}m${pad(d.getSeconds())}s`; },
  splitRecursive: (input: string, length: number) => { const out: string[] = []; for (let i = 0; i < input.length; i += Math.max(1, length)) out.push(input.slice(i, i + length)); return out; },
  getSortableDelay: () => 50, isDataURL: (s: string) => /^data:/.test(String(s)), isOdd: (n: number) => n % 2 === 1,
  shuffle: <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; },
  deepMerge: (a: Obj, b: Obj) => ({ ...a, ...b }), ensureImageFormatSupported: async (s: string) => s,
  getCharaFilename: () => '', saveBase64AsFile: async (data: string) => 'data:image/png;base64,' + data,
  flashHighlight: () => { }, setInfoBlock: () => { }, initScrollHeight: () => { }, resetScrollHeight: () => { },
  clearInfoBlock: () => { }, onlyUniqueJson: (v: unknown, i: number, a: unknown[]) => a.findIndex(x => JSON.stringify(x) === JSON.stringify(v)) === i,
  equalsIgnoreCaseAndAccents: (a: string, b: string) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' }) === 0,
  includesIgnoreCaseAndAccents: (a: string, b: string) => String(a).toLowerCase().includes(String(b).toLowerCase()),
  getBase64Image: async () => '', createThumbnail: async (s: string) => s, regexFromString: (s: string) => { const m = String(s).match(/^\/([\s\S]+)\/([gimsuy]*)$/); try { return m ? new RegExp(m[1], m[2]) : new RegExp(String(s)); } catch { return undefined; } },
};
