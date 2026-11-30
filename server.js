// Dreamland 로컬 서버 — 의존성 없음 (Node 18+)
// 1) 정적 파일 제공  2) CORS 우회 프록시  3) 다른 앱의 데이터 폴더 읽기 전용 브리지
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { Readable } = require('stream');
const https = require('https');
const net = require('net');
const tls = require('tls');

/** 바깥 프록시(VPN 프로그램이 열어 둔 주소 등)를 거쳐 요청을 보낸다. http://호스트:포트 (CONNECT 터널) 와 socks5://호스트:포트 를 안다.
 *  응답은 { status, type, stream } 으로 돌려준다 */
function viaProxy(via, target, { method, headers, body, signal }) {
  return new Promise((resolve, reject) => {
    let px; try { px = new URL(via); } catch { return reject(new Error('프록시 주소가 올바르지 않습니다')); }
    const socks = /^socks5h?:$/.test(px.protocol); if (!socks && px.protocol !== 'http:') return reject(new Error('프록시 주소는 http:// 또는 socks5:// 로 시작해야 합니다'));
    const secure = target.protocol === 'https:', host = target.hostname, port = Number(target.port) || (secure ? 443 : 80);
    const sock = net.connect(Number(px.port) || (socks ? 1080 : 8080), px.hostname);
    let done = false; const fail = e => { if (done) return; done = true; sock.destroy(); reject(e); };
    const tm = setTimeout(() => fail(new Error('프록시가 응답하지 않습니다')), 15000);
    sock.once('error', e => fail(new Error('프록시 연결 실패: ' + e.message)));
    if (signal) signal.addEventListener('abort', () => fail(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
    const go = () => {
      clearTimeout(tm); sock.removeAllListeners('data');
      const conn = secure ? tls.connect({ socket: sock, servername: host, ALPNProtocols: ['http/1.1'] }) : sock;
      const h = { ...headers }; for (const k of Object.keys(h)) if (/^(host|content-length|connection)$/i.test(k)) delete h[k];
      if (body != null) h['Content-Length'] = Buffer.byteLength(body);
      const req = (secure ? https : http).request({ host, port, path: target.pathname + target.search, method, headers: h, agent: false, createConnection: () => conn }, res => {
        done = true; resolve({ status: res.statusCode || 502, type: res.headers['content-type'] || 'application/octet-stream', stream: res });
      });
      req.once('error', e => fail(new Error('프록시를 거친 연결 실패: ' + e.message)));
      if (signal) signal.addEventListener('abort', () => req.destroy(), { once: true });
      req.end(body == null ? undefined : body);
    };
    sock.once('connect', () => {
      if (!socks) {
        const auth = px.username ? `Proxy-Authorization: Basic ${Buffer.from(decodeURIComponent(px.username) + ':' + decodeURIComponent(px.password)).toString('base64')}\r\n` : '';
        sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth}\r\n`);
        let buf = ''; sock.on('data', d => { buf += d.toString('latin1'); if (!buf.includes('\r\n\r\n')) return; const code = Number((buf.match(/^HTTP\/1\.\d (\d{3})/) || [])[1]); if (code === 200) go(); else fail(new Error('프록시가 연결을 거절했습니다 (' + (code || '?') + ')')); });
        return;
      }
      // SOCKS5: 인증 없음 → 도메인 이름으로 연결을 청한다 (이름 풀이도 프록시가 한다)
      let step = 0, buf = Buffer.alloc(0);
      sock.write(Buffer.from([5, 1, 0]));
      sock.on('data', d => {
        buf = Buffer.concat([buf, d]);
        if (step === 0 && buf.length >= 2) {
          if (buf[0] !== 5 || buf[1] !== 0) return fail(new Error('SOCKS5 프록시가 인증을 요구합니다 (지원하지 않음)'));
          buf = buf.subarray(2); step = 1; const name = Buffer.from(host);
          sock.write(Buffer.concat([Buffer.from([5, 1, 0, 3, name.length]), name, Buffer.from([port >> 8, port & 255])]));
        }
        if (step === 1 && buf.length >= 5) {
          if (buf[1] !== 0) return fail(new Error('SOCKS5 프록시가 연결을 거절했습니다 (' + buf[1] + ')'));
          const need = 4 + (buf[3] === 1 ? 4 : buf[3] === 4 ? 16 : 1 + buf[4]) + 2; if (buf.length >= need) { step = 2; go(); }
        }
      });
    });
  });
}

const PORT = Number(process.env.PORT) || 4173;
// 기본은 이 PC 에서만 접속. 같은 공유기 안의 휴대폰에서도 쓰려면  node server.js --lan
const LAN = process.argv.includes('--lan');
const HOST = LAN ? '0.0.0.0' : '127.0.0.1';
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.webm': 'video/webm',
};

// 접속 보호: 허용한 호스트 이름만 받고(DNS 리바인딩 차단), LAN 모드에서는 접속 키를 요구한다
const LAN_KEY = LAN ? require('crypto').randomBytes(6).toString('hex') : '';
const lanIps = () => Object.values(os.networkInterfaces()).flat().filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address);
const hostOk = host => { const name = String(host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, ''); return ['localhost', '127.0.0.1', '::1'].includes(name) || (LAN && lanIps().includes(name)); };
// 접속 키를 마구 넣어 보는 시도 막기: 기기당 10번 틀리면 10분 동안 받지 않는다
const fails = new Map();
const blocked = ip => { const f = fails.get(ip); return !!f && f.n >= 10 && Date.now() - f.t < 600000; };
const failed = ip => { const f = fails.get(ip); if (!f || Date.now() - f.t > 600000) fails.set(ip, { n: 1, t: Date.now() }); else { f.n++; f.t = Date.now(); } };
// 터널(ngrok · Cloudflare Tunnel 등)이나 역방향 프록시는 같은 PC 에서 돌기 때문에 요청이 127.0.0.1 에서 온 것처럼 보인다.
// 그런 프로그램이 붙이는 머리글이 있으면 바깥에서 온 요청으로 본다 (접속 키 없이 들어오거나 "이 PC 에서만" 기능을 쓰지 못하게)
const FWD = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'cf-ray', 'true-client-ip', 'x-original-forwarded-for', 'ngrok-trace-id', 'tailscale-user-login'];
const forwarded = req => FWD.some(h => req.headers[h] !== undefined);
const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !forwarded(req);
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; font-src 'self' data: https://cdn.jsdelivr.net https://fonts.gstatic.com; img-src 'self' data: blob: https: http:; media-src 'self' data: blob: https:; connect-src *; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

// ── 비밀 값 보관함: API 키는 이 파일에만 두고, 브라우저에는 "@@dl:연결:칸@@" 꼬리표만 돌려준다 ──
// 값은 다시 내주지 않고, 프록시가 요청을 내보낼 때에만 끼워 넣는다. 끼워 넣을 수 있는 곳은 키를 넣을 때 정한 주소로 제한한다.
// 자료 폴더: 기본은 이 폴더의 data/. 시험할 때는 DL_DATA_DIR 로 다른 폴더를 쓴다
const DATA_DIR = process.env.DL_DATA_DIR ? path.resolve(process.env.DL_DATA_DIR) : path.join(ROOT, 'data');
const SECRET_FILE = path.join(DATA_DIR, 'secrets.json');
const SECRET_RE = /@@dl:([\w-]+):(\w+)@@/g;
let secretCache = null;
const loadSecrets = () => { if (!secretCache) { try { secretCache = JSON.parse(fs.readFileSync(SECRET_FILE, 'utf8')); } catch { secretCache = {}; } } return secretCache; };
const saveSecrets = () => { fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true }); const tmp = SECRET_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(secretCache, null, 1), { mode: 0o600 }); fs.renameSync(tmp, SECRET_FILE); };
const hostAllowed = (hosts, name) => (hosts || []).some(h => h && (name === h || name.endsWith('.' + h)));
const tail4 = v => { const s = String(v); return s.length > 8 ? s.slice(-4) : ''; };
/** 꼬리표를 실제 값으로 바꾼다. 허락되지 않은 주소면 오류 */
function fillSecrets(text, hostname) {
  if (typeof text !== 'string' || text.indexOf('@@dl:') < 0) return text;
  const all = loadSecrets();
  return text.replace(SECRET_RE, (m, id, field) => {
    const rec = all[id]?.[field]; if (!rec) throw new Error('보관된 키를 찾을 수 없습니다. 연결 설정에서 키를 다시 넣어 주세요.');
    if (!hostAllowed(rec.hosts, hostname)) throw new Error(`이 키는 ${rec.hosts.join(', ')} 로만 보낼 수 있습니다 (요청한 곳: ${hostname}). 주소를 바꿨다면 키를 다시 넣어 주세요.`);
    return rec.value;
  });
}

const exists = async p => { try { await fsp.access(p); return true; } catch { return false; } };
const isDir = async p => { try { return (await fsp.stat(p)).isDirectory(); } catch { return false; } };

function send(res, code, body, type = 'application/json; charset=utf-8') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': buf.length, 'Cache-Control': 'no-store', ...SEC_HEADERS });
  res.end(buf);
}

function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(new Error('요청이 너무 큽니다')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

// ── 브리지: 허용되는 루트인지 확인 (가져오기를 허용한 데이터 폴더만) ──
async function rootKind(root) {
  if (!root || !path.isAbsolute(root)) return null;
  if (await exists(path.join(root, 'storage', 'tables'))) return 'marinara';
  if (await exists(path.join(root, 'settings.json')) && (await isDir(path.join(root, 'characters')))) return 'st';
  return null;
}
function inside(root, rel) {
  const full = path.resolve(root, rel || '.');
  const r = path.resolve(root);
  if (full !== r && !full.startsWith(r + path.sep)) throw new Error('허용되지 않은 경로');
  return full;
}

// 설치 폴더(또는 데이터 폴더)를 받아 실제 데이터 루트 후보를 찾는다
async function resolveInstall(p) {
  const out = [];
  if (!p) return out;
  p = path.resolve(p);
  const direct = await rootKind(p);
  if (direct) { out.push({ kind: direct, root: p, label: path.basename(p) }); return out; }
  // 설치 폴더 (형식 A) → data/<user>
  const dataDir = path.join(p, 'data');
  if (await isDir(dataDir)) {
    for (const name of await fsp.readdir(dataDir)) {
      const u = path.join(dataDir, name);
      if ((await rootKind(u)) === 'st') out.push({ kind: 'st', root: u, label: name });
    }
  }
  // 예전 폴더 구조 → public
  if ((await rootKind(path.join(p, 'public'))) === 'st') out.push({ kind: 'st', root: path.join(p, 'public'), label: 'public' });
  // 설치 폴더 (형식 B)
  for (const sub of ['packages/server/data', 'data']) {
    const m = path.join(p, sub);
    if ((await rootKind(m)) === 'marinara') out.push({ kind: 'marinara', root: m, label: 'Marinara Engine' });
  }
  return out;
}

async function detect() {
  const home = os.homedir();
  const bases = [path.dirname(ROOT), path.join(home, 'Documents'), home, path.join(home, 'Desktop'), path.join(home, 'Downloads')];
  const names = ['SillyTavern', 'sillytavern', 'SillyTavern-Launcher/SillyTavern', 'Marinara-Engine', 'marinara-engine', 'Marinara Engine'];
  const seen = new Set(); const found = [];
  for (const b of bases) for (const n of names) {
    const p = path.join(b, n);
    if (seen.has(p) || !(await isDir(p))) continue;
    seen.add(p);
    for (const r of await resolveInstall(p)) if (!found.some(f => f.root.toLowerCase() === r.root.toLowerCase())) found.push({ ...r, install: p });
  }
  return found;
}

// ── 자료 폴더: 브라우저 저장소(IndexedDB)의 거울. 저장소마다 폴더, 레코드마다 파일 하나 ──
// 파일 꼴: 1줄 = 머리 {v,store,id,hash,at,dev,size}, 2줄 = 값(JSON). 긴 base64 · dataURL 은 _bin/ 의 파일로 빼고 {"$dlbin":sha,"h":앞머리} 로 남긴다.
// 지우기 · 덮어쓰기는 조용히 버리지 않는다: 지운 것은 _trash/ 로, 다른 기기의 것과 부딪친 것은 _conflicts/ 로 옮긴다.
const STORE_DIR = path.join(DATA_DIR, 'store');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
// 복원 차례: 복원할 때마다 바뀐다. 창(탭 · 기기)은 켤 때 이것을 받아 저장할 때마다 함께 보낸다.
// 복원 전에 열린 창은 옛 자료를 메모리에 들고 있으므로, 그 창의 저장은 지금 자료를 덮지 않고 _conflicts 에 남긴다 (복원한 것이 시간이 지나 옛 판으로 되돌아가지 않게)
const EPOCH_FILE = path.join(STORE_DIR, '.epoch');
let storeEpoch = (() => { try { return fs.readFileSync(EPOCH_FILE, 'utf8').trim(); } catch { return ''; } })();
function newEpoch() { storeEpoch = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); fs.mkdirSync(STORE_DIR, { recursive: true }); fs.writeFileSync(EPOCH_FILE, storeEpoch); return storeEpoch; }
if (!storeEpoch) { try { newEpoch(); } catch (e) { console.error('복원 차례를 저장하지 못함', e); } }
const BIN_MIN = 8192;
const DAY = 86400000;
let clockShift = Number(process.env.DL_CLOCK_SHIFT || 0);   // 시험용: 시계를 앞뒤로 돌린다
const clock = () => Date.now() + clockShift;
const Store = {};

/** 브라우저(src/datafolder/codec.ts)와 똑같은 해시. 값의 JSON 글자열로 계산한다 */
function dlHash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x9e3779b9 ^ str.length, h4 = 0x85ebca6b;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    h3 = Math.imul(h3 ^ c, 2246822507); h4 = Math.imul(h4 ^ c, 3266489909);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  h3 = Math.imul(h3 ^ (h3 >>> 16), 2246822507) ^ Math.imul(h4 ^ (h4 >>> 13), 3266489909);
  h4 = Math.imul(h4 ^ (h4 >>> 16), 2246822507) ^ Math.imul(h3 ^ (h3 >>> 13), 3266489909);
  const x = n => (n >>> 0).toString(16).padStart(8, '0');
  return x(h1) + x(h2) + x(h3) + x(h4) + str.length.toString(36);
}

const storeOk = s => typeof s === 'string' && /^[a-z][a-z0-9_]{0,31}$/.test(s);
const idOk = id => (typeof id === 'string' && id.length > 0 && id.length <= 1000) || (typeof id === 'number' && Number.isFinite(id));
/** 레코드 id → 파일 이름. Windows 는 대소문자를 가리지 않으므로 소문자 · 숫자 · _ · - 만 그대로 두고 나머지는 ~hh 로 */
function fileOf(id) {
  let s = typeof id === 'number' ? 'n~' + String(id).replace(/[^0-9a-z]/g, c => '~' + c.charCodeAt(0).toString(16).padStart(2, '0')) : '';
  if (!s) for (const b of Buffer.from(id, 'utf8')) { const c = String.fromCharCode(b); s += /[a-z0-9_-]/.test(c) ? c : '~' + b.toString(16).padStart(2, '0'); }
  if (s.length > 150) s = 'h~' + require('crypto').createHash('sha1').update(typeof id + ':' + id).digest('hex');
  return s + '.json';
}
const recPath = (store, id) => path.join(STORE_DIR, store, fileOf(id));

async function fsyncFile(p) { let fh; try { fh = await fsp.open(p, 'r+'); await fh.sync(); } catch { } finally { await fh?.close().catch(() => { }); } }
async function renameRetry(a, b) {
  for (let i = 0; ; i++) { try { return await fsp.rename(a, b); } catch (e) { if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; await new Promise(r => setTimeout(r, 30 * (i + 1))); } }
}
/** 원자적 쓰기: 같은 폴더의 임시 파일에 쓰고 fsync → rename. 반쯤 쓴 파일은 남지 않는다 */
async function atomicWrite(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2) + '-' + path.basename(file));
  const fh = await fsp.open(tmp, 'w');
  try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
  try { await renameRetry(tmp, file); } catch (e) { await fsp.unlink(tmp).catch(() => { }); throw e; }
}

// 모든 쓰기 · 백업 · 복원은 한 줄로 차례차례 (같은 레코드를 동시에 써도 들어온 순서대로)
let chain = Promise.resolve();
const serial = fn => { const p = chain.then(fn); chain = p.catch(() => { }); return p; };

// 비밀 값(secrets.json)이 자료에 섞여 들어오면 지운다 — 자료 폴더 · 백업에는 꼬리표만
let scrubbed = 0;
function scrubSecrets(str) {
  const all = loadSecrets();
  for (const fields of Object.values(all)) for (const rec of Object.values(fields || {})) {
    const v = rec && rec.value; if (typeof v !== 'string' || v.length < 6) continue;
    for (const form of [JSON.stringify(v).slice(1, -1), JSON.stringify(JSON.stringify(v).slice(1, -1)).slice(1, -1)]) if (str.includes(form)) { str = str.split(form).join(''); scrubbed++; }
  }
  return str;
}

const canonB64 = s => /^[A-Za-z0-9+/]*={0,2}$/.test(s) && s.length % 4 === 0 && Buffer.from(s, 'base64').toString('base64') === s;
const binPath = sha => path.join(STORE_DIR, '_bin', sha.slice(0, 2), sha + '.bin');
/** 값 안의 긴 base64 를 파일로 뺀다. esc(이스케이프된 객체)의 자기 키는 건드리지 않는다 */
async function extractBins(v, out) {
  if (typeof v === 'string') {
    if (v.length < BIN_MIN) return v;
    const m = /^(data:[^,]{0,200};base64,)/.exec(v); const head = m ? m[1] : '', body = v.slice(head.length);
    if ((m || !v.startsWith('data:')) && canonB64(body)) {
      const buf = Buffer.from(body, 'base64'); const sha = require('crypto').createHash('sha256').update(buf).digest('hex');
      out.set(sha, buf); return { $dlbin: sha, h: head };
    }
    return v;
  }
  if (Array.isArray(v)) { const a = []; for (const x of v) a.push(await extractBins(x, out)); return a; }
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = await extractBins(v[k], out); return o; }
  return v;
}
const isBinRef = v => v && typeof v === 'object' && !Array.isArray(v) && typeof v.$dlbin === 'string' && Object.keys(v).length === 2 && 'h' in v;
async function resolveBins(v, get) {
  if (Array.isArray(v)) { const a = []; for (const x of v) a.push(await resolveBins(x, get)); return a; }
  if (v && typeof v === 'object') {
    if (isBinRef(v)) return v.h + (await get(v.$dlbin)).toString('base64');
    const o = {}; for (const k of Object.keys(v)) o[k] = await resolveBins(v[k], get); return o;
  }
  return v;
}
const readBin = sha => { if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error('bad bin'); return fsp.readFile(binPath(sha)); };
async function writeBins(map) { for (const [sha, buf] of map) { const p = binPath(sha); if (!(await exists(p))) await atomicWrite(p, buf); } }

/** 레코드 파일 읽기: { meta, raw(2줄 글자) } */
async function readRec(file) {
  let txt; try { txt = await fsp.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  const nl = txt.indexOf('\n'); if (nl < 0) return null;
  return { meta: JSON.parse(txt.slice(0, nl)), raw: txt.slice(nl + 1) };
}
async function readMeta(file) {
  let fh; try { fh = await fsp.open(file, 'r'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  try {
    let size = 4096, pos = 0, acc = Buffer.alloc(0);
    for (; ;) { const b = Buffer.alloc(size); const { bytesRead } = await fh.read(b, 0, size, pos); acc = Buffer.concat([acc, b.subarray(0, bytesRead)]); const i = acc.indexOf(10); if (i >= 0) return JSON.parse(acc.subarray(0, i).toString('utf8')); if (!bytesRead) return null; pos += bytesRead; size *= 2; }
  } finally { await fh.close(); }
}
const metaMemo = new Map();
async function readMetaCached(file) {
  const st = await fsp.stat(file).catch(() => null); if (!st || !st.isFile()) return null;
  const hit = metaMemo.get(file); if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit.meta;
  const meta = await readMeta(file);
  if (meta) { metaMemo.set(file, { mtime: st.mtimeMs, size: st.size, meta }); if (metaMemo.size > 20000) metaMemo.clear(); }
  return meta;
}
async function storeNames() { try { return (await fsp.readdir(STORE_DIR, { withFileTypes: true })).filter(d => d.isDirectory() && storeOk(d.name)).map(d => d.name); } catch { return []; } }
async function listMetas(only) {
  const files = [];
  for (const s of await storeNames()) {
    if (only && s !== only) continue;
    const dir = path.join(STORE_DIR, s);
    for (const f of await fsp.readdir(dir).catch(() => [])) if (f.endsWith('.json') && !f.startsWith('.')) files.push(path.join(dir, f));
  }
  const out = []; let idx = 0;
  await Promise.all(Array.from({ length: Math.min(16, files.length) }, async () => {
    while (idx < files.length) { const f = files[idx++]; try { const m = await readMetaCached(f); if (m) out.push(m); } catch { } }
  }));
  return out;
}
async function moveAside(kind, store, id, note) {   // _trash 또는 _conflicts 로 옮긴다 (지우지 않는다)
  const src = recPath(store, id); const rec = await readRec(src); if (!rec) return false;
  const dst = path.join(STORE_DIR, kind, store, clock() + '-' + Math.random().toString(36).slice(2, 6) + '-' + fileOf(id));
  await atomicWrite(dst, JSON.stringify({ ...rec.meta, [kind === '_trash' ? 'deletedAt' : 'asideAt']: clock(), note: note || '' }) + '\n' + rec.raw);
  if (kind === '_trash') await fsp.unlink(src);
  return true;
}
let lastWrite = 0;
// 기기(브라우저)마다 "마지막으로 서버 목록을 본 뒤 다른 기기가 쓴 것이 있나" — STORE_DIR/.devseen.json 에도 적어 두어
// git pull 뒤 서버를 다시 켜더라도 같은 기기라면 첫 화면을 막고 전체 목록을 다시 훑지 않는다 (다른 기기가 썼거나 복원했을 때만 foreign: true)
const DEV_SEEN_FILE = path.join(STORE_DIR, '.devseen.json');
const devSeen = new Map();
try {
  const raw = JSON.parse(fs.readFileSync(DEV_SEEN_FILE, 'utf8'));
  if (raw && typeof raw === 'object') for (const [d, f] of Object.entries(raw)) if (d && typeof f === 'boolean') devSeen.set(d.slice(0, 64), { foreign: f });
} catch { /* 첫 실행 또는 아직 없음 */ }
let devSaveTimer = null;
const saveDevSeen = () => {
  if (devSaveTimer) return;
  devSaveTimer = setTimeout(() => {
    devSaveTimer = null;
    const obj = {}; for (const [d, s] of devSeen) obj[d] = !!s.foreign;
    atomicWrite(DEV_SEEN_FILE, JSON.stringify(obj)).catch(() => { });
  }, 400);
};
const noteWrite = dev => { let ch = false; for (const [d, s] of devSeen) if (d !== dev && !s.foreign) { s.foreign = true; ch = true; } if (ch) saveDevSeen(); };
const sawList = dev => { if (!dev) return; const prev = devSeen.get(dev); devSeen.delete(dev); devSeen.set(dev, { foreign: false }); if (devSeen.size > 200) devSeen.delete(devSeen.keys().next().value); if (!prev || prev.foreign) saveDevSeen(); };
/** 레코드 하나 쓰기 (serial 안에서 부른다). value 는 브라우저가 보낸 JSON 값 */
async function putRec(store, id, value, { dev = '', base, at, keep } = {}) {
  let str = JSON.stringify(value === undefined ? null : value); str = scrubSecrets(str); value = JSON.parse(str);
  const hash = dlHash(str), file = recPath(store, id); const cur = await readMeta(file);
  if (cur && cur.hash === hash) return { ok: true, hash, same: true };
  if (cur && keep) await moveAside('_conflicts', store, id, '양쪽이 다 바뀌어 서버 판을 남겨 둠');
  else if (cur && base === undefined) await moveAside('_conflicts', store, id, '이전 판을 모르는 채로 덮어씀');
  else if (cur && base !== undefined && cur.hash !== base && cur.dev && cur.dev !== dev) await moveAside('_conflicts', store, id, '다른 기기의 저장과 부딪침');
  const bins = new Map(); const packed = await extractBins(value, bins); await writeBins(bins);
  const meta = { v: 1, store, id, hash, at: at || clock(), dev, size: str.length };
  await atomicWrite(file, JSON.stringify(meta) + '\n' + JSON.stringify(packed)); lastWrite = clock(); noteWrite(dev);
  return { ok: true, hash };
}
async function delRec(store, id, { dev = '', base } = {}) {
  const file = recPath(store, id); const cur = await readMeta(file); if (!cur) return { ok: true, gone: true };
  await moveAside('_trash', store, id, base !== undefined && cur.hash !== base && cur.dev !== dev ? '다른 기기에서 고친 뒤 지워짐' : ''); lastWrite = clock(); noteWrite(dev);
  return { ok: true };
}
// 밀려난 판(_conflicts · _trash) 가운데 한 레코드의 것: 새것부터. 덮이거나 지워지기 전 판을 되살릴 때 고른다
const ASIDE_KINDS = ['_conflicts', '_trash'];
async function asideList(store, id) {
  const out = [], want = fileOf(id);
  for (const kind of ASIDE_KINDS) {
    const dir = path.join(STORE_DIR, kind, store); let names = [];
    try { names = await fsp.readdir(dir); } catch { continue; }
    for (const f of names) {
      if (f.replace(/^\d+-[0-9a-z]{1,8}-/, '') !== want || f === want) continue;   // 이름: <시각>-<글자 몇>-<레코드 파일 이름>
      try {
        const rec = await readRec(path.join(dir, f)); if (!rec || rec.meta.id !== id) continue;
        let sum = null;   // 설정이면 무엇이 들어 있는지 조금 (고를 때 알아보게)
        if (store === 'kv' && id === 'settings') { try { const v = JSON.parse(rec.raw); sum = { theme: String(v.theme || ''), themes: Array.isArray(v.customThemes) ? v.customThemes.length : 0, qr: Array.isArray(v.qr?.sets) ? v.qr.sets.length : 0 }; } catch { } }
        out.push({ name: kind + '/' + store + '/' + f, kind: kind.slice(1), at: rec.meta.asideAt || rec.meta.deletedAt || rec.meta.at || 0, savedAt: rec.meta.at || 0, note: rec.meta.note || '', size: rec.meta.size || rec.raw.length, sum });
      } catch { }
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 60);
}
const asideOk = name => typeof name === 'string' && /^_(conflicts|trash)\/[a-z][a-z0-9_]{0,31}\/\d+-[0-9a-z]{1,8}-[a-z0-9_~.-]+\.json$/.test(name) && !name.includes('..');
async function asideGet(name) {
  const rec = await readRec(path.join(STORE_DIR, ...name.split('/'))); if (!rec) return null;
  return { store: rec.meta.store, id: rec.meta.id, value: await resolveBins(JSON.parse(rec.raw), readBin) };
}
async function getRec(store, id) {
  const rec = await readRec(recPath(store, id)); if (!rec) return null;
  return { store, id: rec.meta.id, hash: rec.meta.hash, at: rec.meta.at, value: await resolveBins(JSON.parse(rec.raw), readBin) };
}

// ── 백업: 전체를 한 파일(줄 단위 JSON + gzip)로. 이름 = YYYYMMDD-HHMMSS-종류.dlbak.gz ──
const zlib = require('zlib');
const pad = n => String(n).padStart(2, '0');
const stamp = t => { const d = new Date(t); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; };
const BK_RE = /^(\d{8})-(\d{6})-([a-z-]+)(?:-\d+)?\.dlbak\.gz$/;
const parseBk = name => { const m = BK_RE.exec(name); if (!m) return null; const [y, mo, d] = [m[1].slice(0, 4), m[1].slice(4, 6), m[1].slice(6)], [hh, mi, ss] = [m[2].slice(0, 2), m[2].slice(2, 4), m[2].slice(4)]; return { name, at: new Date(+y, +mo - 1, +d, +hh, +mi, +ss).getTime(), kind: m[3] }; };
async function listBackups() {
  let names = []; try { names = await fsp.readdir(BACKUP_DIR); } catch { }
  const out = [];
  for (const n of names) { const b = parseBk(n); if (!b) continue; try { b.size = (await fsp.stat(path.join(BACKUP_DIR, n))).size; } catch { continue; } out.push(b); }
  return out.sort((a, b) => b.at - a.at);
}
/** 보관 규칙: 최근 3일은 모두, 최근 14일은 하루에 하나, 최근 8주는 주마다 하나, 최근 6개월은 달마다 하나 (각 칸의 가장 새 것). 나머지만 지운다 */
function planPrune(list, now) {
  const keep = new Set(), sorted = [...list].sort((a, b) => b.at - a.at);
  const firstIn = (keyOf, from) => { const seen = new Set(); for (const b of sorted) { if (b.at < from || b.at > now + DAY) continue; const k = keyOf(b.at); if (!seen.has(k)) { seen.add(k); keep.add(b.name); } } };
  for (const b of sorted) if (b.at >= now - 3 * DAY) keep.add(b.name);
  const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  firstIn(dayKey, startOfDay(now) - 13 * DAY);
  const weekKey = t => { const d = new Date(startOfDay(t)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d.getTime()); };
  firstIn(weekKey, startOfDay(now) - 8 * 7 * DAY);
  const n = new Date(now); const m6 = new Date(n.getFullYear(), n.getMonth() - 5, 1).getTime();
  firstIn(t => { const d = new Date(t); return d.getFullYear() * 100 + d.getMonth(); }, m6);
  return { keep: sorted.filter(b => keep.has(b.name)), drop: sorted.filter(b => !keep.has(b.name)) };
}
async function pruneBackups() {
  const { drop } = planPrune(await listBackups(), clock());
  for (const b of drop) await fsp.unlink(path.join(BACKUP_DIR, b.name)).catch(() => { });
  // 지운 자료(_trash)는 30일 뒤에 정리한다 (그 사이의 하루 백업에 들어 있다)
  const tdir = path.join(STORE_DIR, '_trash');
  for (const s of await fsp.readdir(tdir).catch(() => [])) for (const f of await fsp.readdir(path.join(tdir, s)).catch(() => [])) { const t = Number(f.split('-')[0]); if (t && t < clock() - 30 * DAY) await fsp.unlink(path.join(tdir, s, f)).catch(() => { }); }
  return drop.length;
}
async function countRecords(per) { let n = 0; for (const s of await storeNames()) { const c = (await fsp.readdir(path.join(STORE_DIR, s))).filter(f => f.endsWith('.json') && !f.startsWith('.')).length; n += c; if (per) per[s] = c; } return n; }
/** 전체 스냅숏을 만든다 (serial 안에서 부른다). 자료가 없으면 만들지 않는다 */
/** 기록 파일(그림 말고)을 한꺼번에 읽어 둔다. 저장 줄(serial) 안에서 부르면 그 순간의 온전한 모습이다 — 긴 방의 머리와 조각이 서로 다른 때의 것으로 섞이지 않게 */
async function snapRecords() {
  const recs = [];
  for (const s of await storeNames()) for (const f of await fsp.readdir(path.join(STORE_DIR, s))) if (f.endsWith('.json') && !f.startsWith('.')) { const rec = await readRec(path.join(STORE_DIR, s, f)); if (rec) recs.push(rec); }
  return recs;
}
/** snap: 미리 읽어 둔 기록 (없으면 여기서 읽는다 — 저장 줄 안에서 부르는 백업) */
async function makeBackup(reason, snap) {
  if (!(await countRecords())) return null;
  await fsp.mkdir(BACKUP_DIR, { recursive: true });
  let name = `${stamp(clock())}-${reason}.dlbak.gz`; for (let i = 2; await exists(path.join(BACKUP_DIR, name)); i++) name = `${stamp(clock())}-${reason}-${i}.dlbak.gz`;
  const file = path.join(BACKUP_DIR, name), tmp = path.join(BACKUP_DIR, '.tmp-' + name);
  const gz = zlib.createGzip({ level: 6 }); const ws = fs.createWriteStream(tmp);
  const done = new Promise((res, rej) => { ws.on('finish', res); ws.on('error', rej); gz.on('error', rej); });
  gz.pipe(ws);
  const write = s => new Promise(r => { if (gz.write(s)) r(); else gz.once('drain', r); });
  let records = 0; const seenBins = new Set(); const recs = snap || await snapRecords();
  await write(JSON.stringify({ t: 'head', app: 'dreamland-backup', v: 1, at: clock(), reason, records: recs.length }) + '\n');
  for (const rec of recs) {
    const refs = []; JSON.parse(rec.raw, (k, v) => { if (isBinRef(v)) refs.push(v.$dlbin); return v; });
    for (const sha of refs) if (!seenBins.has(sha)) { seenBins.add(sha); await write(JSON.stringify({ t: 'bin', sha, b64: (await readBin(sha)).toString('base64') }) + '\n'); }
    await write('{"t":"rec","meta":' + JSON.stringify(rec.meta) + ',"value":' + rec.raw + '}\n'); records++;
  }
  await write(JSON.stringify({ t: 'end', records }) + '\n');
  gz.end(); await done; await fsyncFile(tmp); await renameRetry(tmp, file);
  await pruneBackups();
  return { name, records };
}
async function readBackup(name, onLine) {
  if (!parseBk(name)) throw new Error('백업 이름이 올바르지 않습니다');
  const rl = require('readline').createInterface({ input: fs.createReadStream(path.join(BACKUP_DIR, name)).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  let head = null, end = null;
  for await (const line of rl) { if (!line) continue; const o = JSON.parse(line); if (o.t === 'head') head = o; else if (o.t === 'end') end = o; else await onLine(o); }
  if (!head || head.app !== 'dreamland-backup' || !end) throw new Error('백업 파일이 온전하지 않습니다');
  return { head, end };
}
/** 복원: 고른 백업으로 되돌린다. 바로 전에 지금 상태를 백업하고, 백업에 없는 레코드는 _trash 로 옮긴다 */
async function restoreBackup(name) {
  // 먼저 끝까지 읽어 온전한지 확인한다 (깨진 백업으로 지금 자료를 덮지 않게)
  let n = 0; await readBackup(name, async o => { if (o.t === 'rec') n++; });
  const pre = await makeBackup('pre-restore');
  const keepKeys = new Set(); let written = 0;
  await readBackup(name, async o => {
    if (o.t === 'bin') { if (!/^[0-9a-f]{64}$/.test(String(o.sha))) return; const p = binPath(o.sha); if (!(await exists(p))) await atomicWrite(p, Buffer.from(o.b64, 'base64')); return; }
    if (o.t !== 'rec' || !storeOk(o.meta.store) || !idOk(o.meta.id)) return;
    const file = recPath(o.meta.store, o.meta.id); keepKeys.add(file.toLowerCase());
    const cur = await readMeta(file); if (cur && cur.hash === o.meta.hash) return;
    await atomicWrite(file, JSON.stringify({ ...o.meta, at: clock(), restoredFrom: name }) + '\n' + JSON.stringify(o.value)); written++;
  });
  let trashed = 0;
  for (const m of await listMetas()) if (!keepKeys.has(recPath(m.store, m.id).toLowerCase())) { await moveAside('_trash', m.store, m.id, '복원: ' + name); trashed++; }
  lastWrite = clock(); devSeen.clear(); saveDevSeen();   // 복원: 모든 기기가 '모름'
  return { records: n, written, trashed, pre: pre?.name || '', epoch: newEpoch() };
}
let lastDaily = '', lastBig = 0;
async function dailyCheck() {   // 오늘 백업이 없으면 하나 만든다 (kickDaily 가 저장 줄 밖에서 부른다)
  const today = dayKey(clock()); if (lastDaily === today) return null;
  const has = (await listBackups()).some(b => dayKey(b.at) === today);
  if (has) { lastDaily = today; await pruneBackups(); return null; }
  // 기록은 저장 줄 안에서 한 번에 읽어(짧다) 그 순간의 온전한 모습을 잡고, 무거운 그림 묶기 · 압축은 줄 밖에서 한다 (저장을 붙잡지 않게)
  const snap = await serial(snapRecords);
  const r = await makeBackup('daily', snap); if (r) lastDaily = today;   // 자료가 아직 없으면 다음 저장 때 다시 본다
  return r;
}
// 하루 백업: 기록은 저장 줄 안에서 한 번에 읽고, 그림(내용 이름이라 바뀌지 않는다) 묶기 · 압축은 줄 밖에서 돈다
let dailyRun = null;
function kickDaily() {
  if (dailyRun || lastDaily === dayKey(clock())) return;
  dailyRun = new Promise(r => setTimeout(r, 3000)).then(() => dailyCheck()).catch(e => console.error('하루 백업 실패', e)).finally(() => { dailyRun = null; });
}
async function bigBackup(reason) { if (clock() - lastBig < 120000) return null; lastBig = clock(); return makeBackup(reason); }   // 큰 작업 직전 (2분에 한 번까지)
async function dirSize(dir) { let n = 0; for (const d of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) { const p = path.join(dir, d.name); n += d.isDirectory() ? await dirSize(p) : (await fsp.stat(p).catch(() => ({ size: 0 }))).size; } return n; }
async function cleanTmp(dir) { for (const d of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) { const p = path.join(dir, d.name); if (d.isDirectory()) await cleanTmp(p); else if (d.name.startsWith('.tmp-')) await fsp.unlink(p).catch(() => { }); } }

/** 값 하나를 _conflicts 에 남긴다 (지금 자료는 건드리지 않는다) */
async function asideValue(store, id, value, dev, note) {
  const str = scrubSecrets(JSON.stringify(value ?? null)); const bins = new Map(); const packed = await extractBins(JSON.parse(str), bins); await writeBins(bins);
  await atomicWrite(path.join(STORE_DIR, '_conflicts', store, clock() + '-' + Math.random().toString(36).slice(2, 6) + '-' + fileOf(id)), JSON.stringify({ v: 1, store, id, hash: dlHash(str), at: clock(), dev: String(dev || ''), note: String(note || '').slice(0, 200) }) + '\n' + JSON.stringify(packed));
}
const staleSeen = new Set();
async function storeOps(body) {
  const ops = Array.isArray(body.ops) ? body.ops : []; const dev = String(body.dev || '').slice(0, 64);
  // 복원 전에 열린 창(또는 옛 판 앱)의 저장: 덮지 않고 남겨 둔 뒤 "낡았다"고 알린다 — 그 창은 서버 자료로 다시 맞추고 새로 연다
  if (storeEpoch && String(body.epoch || '') !== storeEpoch) {
    return serial(async () => {
      for (const o of ops) if (o && o.op === 'put' && storeOk(o.store) && idOk(o.id) && o.value !== undefined) { try {
        const k = o.store + '|' + o.id + '|' + dlHash(JSON.stringify(o.value)); if (staleSeen.has(k)) continue; if (staleSeen.size > 5000) staleSeen.clear(); staleSeen.add(k);   // 옛 창이 같은 것을 되풀이해 보내도 한 번만 남긴다
        await asideValue(o.store, o.id, o.value, dev, '복원 전에 열린 창에서 온 저장 (덮지 않고 남겨 둠)'); } catch (e) { console.error(e); } }
      return { stale: true, epoch: storeEpoch, results: ops.map(() => ({ ok: false, stale: true, error: 'stale' })) };
    });
  }
  return serial(async () => {
    kickDaily();   // 하루 백업은 저장을 붙잡지 않고 뒤에서 (그림이 많으면 몇 분 걸려, 그동안 모든 저장이 기다리다 실패하던 것)
    if (ops.filter(o => o && o.op === 'del').length >= 20) await bigBackup('pre-delete').catch(e => console.error('백업 실패', e));
    const results = [];
    for (const o of ops) {
      try {
        if (!o || !storeOk(o.store) || !idOk(o.id)) { results.push({ ok: false, error: '잘못된 레코드' }); continue; }
        results.push(o.op === 'del' ? await delRec(o.store, o.id, { dev, base: o.base }) : await putRec(o.store, o.id, o.value, { dev, base: o.base, keep: o.keep === true }));
      } catch (e) { results.push({ ok: false, error: e.message }); }
    }
    return { results };
  });
}

async function storeApi(req, res, url) {
  const p = url.pathname.slice('/api/store/'.length);
  if (req.method === 'GET') {
    if (p === 'status') {
      const backups = await listBackups();
      const perStore = {};
      return send(res, 200, { on: true, epoch: storeEpoch, perStore, dir: STORE_DIR, backupDir: BACKUP_DIR, records: await countRecords(perStore), bytes: await dirSize(STORE_DIR), lastWrite, scrubbed, backups: { count: backups.length, bytes: backups.reduce((n, b) => n + b.size, 0), last: backups[0]?.at || 0 }, now: clock() });
    }
    if (p === 'list') { const s = url.searchParams.get('store'); if (!s) sawList(String(url.searchParams.get('dev') || '').slice(0, 64)); return send(res, 200, await listMetas(s && storeOk(s) ? s : '')); }
    // 켤 때: 이 기기가 마지막으로 목록을 본 뒤 다른 기기가 쓴 것이 있나 (모르는 기기 · 서버를 다시 켠 뒤는 '있다')
    if (p === 'changed') { const d = String(url.searchParams.get('dev') || '').slice(0, 64), s = devSeen.get(d); return send(res, 200, { foreign: !s || s.foreign, epoch: storeEpoch }); }
    if (p === 'dump') {   // 한꺼번에 받기: 줄 단위 JSON 으로 흘려 보낸다
      const only = url.searchParams.get('store'), except = new Set(String(url.searchParams.get('except') || '').split(',').filter(Boolean));
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', ...SEC_HEADERS });
      for (const s of await storeNames()) {
        if ((only && s !== only) || except.has(s)) continue;
        for (const f of await fsp.readdir(path.join(STORE_DIR, s))) {
          if (!f.endsWith('.json') || f.startsWith('.')) continue;
          const rec = await readRec(path.join(STORE_DIR, s, f)).catch(() => null); if (!rec) continue;
          const line = JSON.stringify({ store: s, id: rec.meta.id, hash: rec.meta.hash, at: rec.meta.at, value: await resolveBins(JSON.parse(rec.raw), readBin) }) + '\n';
          if (!res.write(line)) await new Promise(r => res.once('drain', r));
        }
      }
      return res.end();
    }
    if (p === 'backups') return send(res, 200, await listBackups());
    if (p === 'aside') { const st = url.searchParams.get('store'), id = url.searchParams.get('id'); if (!storeOk(st) || !idOk(id)) return send(res, 400, { error: '잘못된 레코드' }); return send(res, 200, await asideList(st, id)); }
    if (p === 'aside-get') { const name = url.searchParams.get('name'); if (!asideOk(name)) return send(res, 400, { error: '잘못된 이름' }); const r = await asideGet(name); return r ? send(res, 200, r) : send(res, 404, { error: 'not found' }); }
    if (p === 'backup-file') {
      const name = url.searchParams.get('name') || ''; if (!parseBk(name) || !(await exists(path.join(BACKUP_DIR, name)))) return send(res, 404, { error: 'not found' });
      const st = await fsp.stat(path.join(BACKUP_DIR, name));
      res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Length': st.size, 'Content-Disposition': `attachment; filename="dreamland-${name}"`, 'Cache-Control': 'no-store', ...SEC_HEADERS });
      return fs.createReadStream(path.join(BACKUP_DIR, name)).pipe(res);
    }
    return send(res, 404, { error: 'unknown api' });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  // 창을 닫을 때의 sendBeacon 은 머리글을 달 수 없다: 같은 출처(Origin)일 때만 받는다
  if (p === 'beacon') { if (!req.headers.origin || !sameHost(req)) return send(res, 403, { error: 'forbidden' }); }
  else if (req.headers['x-dreamland'] !== '1') return send(res, 403, { error: 'forbidden' });
  const body = await readBody(req, 512 * 1024 * 1024);
  if (p === 'put' || p === 'beacon') return send(res, 200, await storeOps(body));
  if (p === 'get') {
    const out = []; for (const k of Array.isArray(body.keys) ? body.keys : []) if (k && storeOk(k.store) && idOk(k.id)) out.push(await getRec(k.store, k.id));
    return send(res, 200, out);
  }
  if (p === 'conflict') {   // 브라우저 쪽에서 밀려난 판을 남겨 둔다
    if (!storeOk(body.store) || !idOk(body.id)) return send(res, 400, { error: '잘못된 레코드' });
    await serial(() => asideValue(body.store, body.id, body.value, body.dev, body.note));
    return send(res, 200, { ok: true });
  }
  if (p === 'backup') { const r = await serial(() => body.reason && body.reason !== 'manual' ? bigBackup(String(body.reason).replace(/[^a-z-]/g, '').slice(0, 20) || 'manual') : makeBackup('manual')); return send(res, 200, { ok: true, backup: r }); }
  if (p === 'restore') { try { return send(res, 200, { ok: true, ...(await serial(() => restoreBackup(String(body.name || '')))) }); } catch (e) { return send(res, 400, { error: e.message }); } }
  return send(res, 404, { error: 'unknown api' });
}
Object.assign(Store, { dlHash, planPrune, makeBackup, restoreBackup, listBackups, pruneBackups, fileOf, setClockShift: n => { clockShift = n; lastDaily = ''; }, serial, storeOps, STORE_DIR, BACKUP_DIR });

// ── 터미널 로그 ── 브라우저가 보낸 모델 호출 기록을 읽기 좋게 찍는다 (설정 › 터미널 로그)
const TC = { dim: '\x1b[90m', cyan: '\x1b[36m', green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', mag: '\x1b[35m', bold: '\x1b[1m', off: '\x1b[0m' };
const ROLE_C = { system: TC.yellow, user: TC.green, assistant: TC.cyan };
const termW = () => Math.max(50, Math.min(140, process.stdout.columns || 100));
const isWide = ch => /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꥠ-꥿가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch);
const dispW = s => { let n = 0; for (const ch of String(s)) n += isWide(ch) ? 2 : 1; return n; };
/** 화면 칸 수(한글 · 한자는 2칸)로 자른다 */
const fitW = (s, w) => { s = String(s); if (dispW(s) <= w) return s; let out = '', n = 0; for (const ch of s) { const d = isWide(ch) ? 2 : 1; if (n + d > w - 1) break; out += ch; n += d; } return out + '…'; };
const padW = (s, w) => s + ' '.repeat(Math.max(0, w - dispW(s)));
const fmtN = n => Number(n || 0).toLocaleString('en-US');
const secs = ms => (Number(ms || 0) / 1000).toFixed(1) + 's';
function termPrint(b) {
  const tm = new Date().toTimeString().slice(0, 8), out = [], W = termW(), rule = ch => TC.dim + ch.repeat(W) + TC.off;
  if (b.v === 2 && (b.req || b.res)) {   // 전체: 업체에 실제로 보낸 요청 · 받은 응답을 그대로 (실리태번처럼)
    const show = v => require('util').inspect(v, { depth: null, colors: !!process.stdout.isTTY || process.platform === 'win32', maxArrayLength: null, maxStringLength: null, breakLength: W });
    if (b.req) out.push(`${TC.cyan}request #${b.req.id}${TC.off} ${TC.dim}${b.req.method || 'POST'} ${b.req.url || ''}${TC.off}\n${show(b.req.body)}`);
    if (b.res) out.push(`${b.res.status >= 400 ? TC.red : TC.green}response #${b.res.id}${TC.off} ${TC.dim}${b.res.status}${TC.off}\n${show(b.res.body)}`);
    return console.log(out.join('\n'));
  }
  if (b.v !== 2 || !(b.call || b.done || b.err)) {   // 한 줄 기록 (앱 열림 · 예전 화면에서 온 기록)
    const c = { call: TC.cyan, done: TC.green, err: TC.red, info: TC.dim }[b.kind] || '';
    out.push(`${c}[${tm}] ${String(b.line || '').slice(0, 2000)}${TC.off}`);
    if (b.prompt) out.push(`${TC.dim}──── prompt ────${TC.off}\n${String(b.prompt)}\n${TC.dim}────────────────${TC.off}`);
    if (b.out) out.push(`${TC.dim}──── output ────${TC.off}\n${String(b.out)}\n${TC.dim}────────────────${TC.off}`);
    return console.log(out.join('\n'));
  }
  if (b.call) {
    const c = b.call, msgs = Array.isArray(c.msgs) ? c.msgs : [], tokIn = msgs.reduce((n, m) => n + (Number(m.tok) || 0), 0);
    const params = [c.stream ? 'stream' : 'no stream', `max ${c.max ?? '-'}`, ...Object.entries(c.params || {}).map(([k, v]) => `${k} ${v}`)];
    out.push(rule('━'));
    out.push(`${TC.cyan}${TC.bold}▶ ${tm}  ${c.label || 'call'}${TC.off}  ${TC.dim}#${c.id}${TC.off}`);
    out.push(`  ${TC.dim}model ${TC.off} ${c.model || '?'}  ${TC.dim}· ${c.conn || c.provider || ''}${c.host ? ' · ' + c.host : ''}${TC.off}`);
    out.push(`  ${TC.dim}params${TC.off} ${params.join(' · ')}`);
    out.push(`  ${TC.dim}prompt${TC.off} ${msgs.length} messages · ≈${fmtN(tokIn)} tokens`);
    const head = (m, i) => { const rc = ROLE_C[m.role] || TC.mag; return `${TC.dim}${String(i + 1).padStart(3)}${TC.off} ${rc}${padW(fitW(m.role, 9), 9)}${TC.off} ${TC.dim}${fmtN(m.tok).padStart(6)}${TC.off}`; };
    if (c.raw) { /* 전체: 메시지는 아래 request 에 그대로 나온다 */ }
    else if (!c.full) {   // 요약: 메시지마다 한 줄 (길면 앞뒤만)
      const rows = msgs.map((m, i) => [m, i]), show = rows.length > 14 ? [...rows.slice(0, 4), null, ...rows.slice(-8)] : rows;
      for (const r of show) {
        if (!r) { out.push(`${TC.dim}    … ${rows.length - 12} more …${TC.off}`); continue; }
        const [m, i] = r, pre = (m.name ? `[${m.name}] ` : '') + (m.img ? `(${m.img} img) ` : '') + String(m.text || '');
        out.push(`${head(m, i)}  ${fitW(pre, Math.max(10, W - 23))}`);
      }
    } else {   // 전체: 메시지마다 머리줄 + 내용
      msgs.forEach((m, i) => {
        const rc = ROLE_C[m.role] || TC.mag, title = `[${i + 1}] ${m.role}${m.name ? ' · ' + m.name : ''} · ${fmtN(m.tok)} tok${m.img ? ` · ${m.img} img` : ''} `;
        out.push(`${rc}── ${title}${'─'.repeat(Math.max(3, W - 4 - dispW(title)))}${TC.off}`);
        out.push(String(m.text || '') + (m.cut ? `\n${TC.dim}(… cut)${TC.off}` : ''));
      });
    }
  }
  if (b.done) {
    const d = b.done;
    if (d.stopped) out.push(`${TC.yellow}■ ${tm}  stopped after ${secs(d.ms)}${TC.off}  ${TC.dim}#${d.id}${TC.off}`);
    else {
      const u = d.usage || {}, rate = d.ms > 0 && d.tok ? ` · ${(d.tok / (d.ms / 1000)).toFixed(1)} tok/s` : '';
      const bits = [secs(d.ms), `${fmtN(d.chars)} chars`, `≈${fmtN(d.tok)} tok${rate}`, `finish ${d.finish || '-'}`];
      if (u.in || u.out) bits.push(`usage in ${fmtN(u.in)} / out ${fmtN(u.out)}`);
      if (u.in && u.hit != null) bits.push(`cache ${Math.round(u.hit / u.in * 100)}% (${fmtN(u.hit)})${u.put ? ` · cache write ${fmtN(u.put)}` : ''}`);   // 캐시로 읽은 몫 (업체가 알려 줄 때)
      if (d.thinkTok) bits.push(`thinking ≈${fmtN(d.thinkTok)} tok`);
      out.push(`${TC.green}${TC.bold}✓ ${tm}${TC.off}${TC.green}  ${bits.join(' · ')}${TC.off}  ${TC.dim}#${d.id}${TC.off}`);
      if (d.think) out.push(`${TC.mag}── thinking ${'─'.repeat(Math.max(3, W - 12))}${TC.off}\n${d.think}`);
      if (d.out && d.think) out.push(`${TC.cyan}── reply ${'─'.repeat(Math.max(3, W - 9))}${TC.off}`);
      if (d.out) out.push(d.think || dispW(d.out) > W - 4 || /\n/.test(d.out) ? String(d.out) : `  ${d.out}`);
    }
    out.push(rule('━'));
  }
  if (b.err) {
    const e = b.err;
    out.push(`${TC.red}${TC.bold}✗ ${tm}  error after ${secs(e.ms)}${TC.off}  ${TC.dim}#${e.id}${TC.off}`);
    out.push(`${TC.red}  ${String(e.msg || '').slice(0, 2000)}${TC.off}`);
    out.push(rule('━'));
  }
  console.log(out.join('\n'));
}

/** 같은 곳에서 온 요청인지: 주소의 호스트(이름:포트)가 이 서버와 같은지만 본다 — https 터널 · 역방향 프록시로 열어도 앱이 서버와 이야기할 수 있게 (다른 웹사이트는 그대로 막힌다) */
function sameHost(req) {
  // 프록시가 여럿이면 x-forwarded-host 가 "a.example.com, 127.0.0.1:4173" 처럼 이어진다 · 대소문자 · 기본 포트(:80 · :443)는 같은 호스트로 본다
  const norm = h => String(h || '').split(',')[0].trim().toLowerCase().replace(/:(80|443)$/, '');
  let oh = ''; try { oh = norm(new URL(String(req.headers.origin)).host); } catch { return false; }
  return !!oh && (oh === norm(req.headers.host) || oh === norm(req.headers['x-forwarded-host']));
}
const UNSAFE_KEY = /^(__proto__|constructor|prototype)$/;
async function api(req, res, url) {
  // 다른 웹사이트가 이 로컬 서버를 호출하지 못하게 한다
  if (req.headers.origin && !sameHost(req)) return send(res, 403, { error: 'forbidden origin' });
  // 폴더 읽기는 서버를 실행한 PC 에서 접속했을 때만 허용한다
  const local = isLocal(req);
  if (!local && /^\/api\/(fs|detect|resolve)/.test(url.pathname)) return send(res, 403, { error: '이 기능은 서버를 실행한 PC 에서만 쓸 수 있습니다' });
  if (url.pathname.startsWith('/api/store/')) return storeApi(req, res, url);
  if (req.method === 'POST' && req.headers['x-dreamland'] !== '1') return send(res, 403, { error: 'forbidden' });

  if (url.pathname === '/api/ping') return send(res, 200, { ok: true, bridge: true, secrets: true, store: true });
  if (url.pathname === '/api/secrets' && req.method === 'GET') {   // 무엇이 보관돼 있는지만 알려 준다 (값은 주지 않음)
    const out = {}; for (const [id, fields] of Object.entries(loadSecrets())) out[id] = Object.fromEntries(Object.entries(fields).map(([f, r]) => [f, { tail: r.tail || '', hosts: r.hosts || [], note: r.note || '', at: r.at || 0 }]));
    return send(res, 200, out);
  }
  if (url.pathname.startsWith('/api/stext/')) return stxApi(req, res, url);
  if (url.pathname === '/api/detect') return send(res, 200, await detect());
  if (url.pathname === '/api/extensions') {
    const dir = path.join(ROOT, 'extensions'); const out = [];
    if (await isDir(dir)) for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      try {
        const m = JSON.parse(await fsp.readFile(path.join(dir, d.name, 'manifest.json'), 'utf8'));
        const main = path.join(dir, d.name, m.main || 'index.js'); const st = await fsp.stat(main);
        const base = '/extensions/' + encodeURIComponent(d.name) + '/';
        out.push({ id: String(m.id || d.name), name: m.name || d.name, version: m.version || '', author: m.author || '', description: m.description || '', entry: base + (m.main || 'index.js') + '?v=' + Math.round(st.mtimeMs), css: m.css ? base + m.css : '' });
      } catch { }
    }
    return send(res, 200, out);
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const body = await readBody(req);

  if (url.pathname === '/api/resolve') return send(res, 200, await resolveInstall(body.path));

  if (url.pathname === '/api/secrets/put') {
    const { id, field, value, hosts, note } = body;
    if (UNSAFE_KEY.test(id || '') || UNSAFE_KEY.test(field || '')) return send(res, 400, { error: '잘못된 요청' });
    if (!/^[\w-]+$/.test(id || '') || !/^\w+$/.test(field || '') || typeof value !== 'string' || !value) return send(res, 400, { error: '잘못된 요청' });
    const list = (Array.isArray(hosts) ? hosts : []).map(h => String(h).toLowerCase().replace(/^\.+/, '')).filter(h => /^[a-z0-9.-]+$/.test(h));
    if (!list.length) return send(res, 400, { error: '이 키를 보낼 주소를 알 수 없습니다. 연결의 주소를 먼저 넣어 주세요.' });
    const all = loadSecrets(); (all[id] ||= {})[field] = { value, hosts: list, tail: field === 'serviceAccount' ? '' : tail4(value), note: String(note || '').slice(0, 200), at: Date.now() };
    saveSecrets(); return send(res, 200, { ok: true, tail: all[id][field].tail });
  }
  if (/^\/api\/secrets\/(delete|reveal)$/.test(url.pathname) && (UNSAFE_KEY.test(String(body.id || '')) || UNSAFE_KEY.test(String(body.field || '')))) return send(res, 400, { error: '잘못된 요청' });
  if (url.pathname === '/api/secrets/delete') {
    const all = loadSecrets(); if (body.field) { if (all[body.id]) { delete all[body.id][body.field]; if (!Object.keys(all[body.id]).length) delete all[body.id]; } } else delete all[body.id];
    saveSecrets(); return send(res, 200, { ok: true });
  }
  if (url.pathname === '/api/secrets/reveal') {   // 값 꺼내기는 서버를 실행한 PC 에서만 (서버 보관을 끌 때 쓴다)
    if (!local) return send(res, 403, { error: '키를 꺼내는 일은 서버를 실행한 PC 에서만 할 수 있습니다' });
    const rec = loadSecrets()[body.id]?.[body.field]; if (!rec) return send(res, 404, { error: 'not found' });
    return send(res, 200, { value: rec.value });
  }

  if (url.pathname === '/api/fs/list') {
    if (!(await rootKind(body.root))) return send(res, 400, { error: '지원하지 않는 폴더' });
    if (/[:\0]/.test(String(body.sub || ''))) return send(res, 403, { error: '읽을 수 없는 경로' });
    const dir = inside(body.root, body.sub);
    if (!(await isDir(dir))) return send(res, 200, []);
    const items = [];
    for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
      let size = 0, mtime = 0;
      if (d.isFile()) { try { const s = await fsp.stat(path.join(dir, d.name)); size = s.size; mtime = s.mtimeMs; } catch { } }
      items.push({ name: d.name, dir: d.isDirectory(), size, mtime });
    }
    return send(res, 200, items);
  }

  if (url.pathname === '/api/fs/read') {
    if (!(await rootKind(body.root))) return send(res, 400, { error: '지원하지 않는 폴더' });
    if (/[:\0]/.test(String(body.rel || ''))) return send(res, 403, { error: '읽을 수 없는 경로' });
    const file = inside(body.root, body.rel);
    const base = path.basename(file).toLowerCase().replace(/[. ]+$/, '');
    if (base === 'secrets.json' || base.startsWith('.encryption')) return send(res, 403, { error: '비밀 값은 읽지 않습니다' });
    if (!(await exists(file))) return send(res, 404, { error: 'not found' });
    return send(res, 200, await fsp.readFile(file), 'application/octet-stream');
  }

  if (url.pathname === '/api/vertex-token') {
    let sa = body.serviceAccount || {};
    if (body.ref) { const rec = loadSecrets()[body.ref]?.serviceAccount; if (!rec) return send(res, 400, { error: '보관된 서비스 계정 키를 찾을 수 없습니다. 연결 설정에서 다시 넣어 주세요.' }); try { sa = JSON.parse(rec.value); } catch { return send(res, 400, { error: '보관된 서비스 계정 키가 올바른 JSON 이 아닙니다' }); } }
    if (!sa.client_email || !sa.private_key) return send(res, 400, { error: '서비스 계정 키가 올바르지 않습니다' });
    const aud = 'https://oauth2.googleapis.com/token';   // 키 파일의 token_uri 는 믿지 않고 고정 주소만 쓴다
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud, iat: now, exp: now + 3600 });
    let sig;
    try { sig = require('crypto').createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url'); }
    catch (e) { return send(res, 400, { error: '개인 키로 서명하지 못했습니다: ' + e.message }); }
    const r = await fetch(aud, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + sig }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return send(res, 502, { error: 'Google 인증 실패: ' + (j.error_description || j.error || r.status) });
    return send(res, 200, { access_token: j.access_token, expires_in: j.expires_in });
  }

  // 브라우저가 보내는 기록(모델 호출 · 오류)을 이 터미널에 찍는다
  if (url.pathname === '/api/log') {
    try { termPrint(body); } catch (e) { console.log(String(body.line || '').slice(0, 2000)); }
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/proxy') {
    let target, pHeaders, pBody;
    try {
      const host0 = new URL(String(body.url).replace(SECRET_RE, 'x')).hostname;   // 주소 안의 꼬리표를 채우기 전에 어디로 가는지 먼저 본다
      target = new URL(fillSecrets(String(body.url), host0));
      if (target.hostname !== host0) return send(res, 400, { error: 'bad url' });
      pHeaders = Object.fromEntries(Object.entries(body.headers || {}).map(([k, v]) => [k, fillSecrets(String(v), target.hostname)]));
      // bodyB64: 글자가 아닌 것(그림 올리기 등)을 그대로 보낼 때
      pBody = body.bodyB64 != null ? Buffer.from(String(body.bodyB64), 'base64') : body.body == null ? undefined : fillSecrets(typeof body.body === 'string' ? body.body : JSON.stringify(body.body), target.hostname);
    } catch (e) { return send(res, 400, { error: e.message }); }
    if (!/^https?:$/.test(target.protocol)) return send(res, 400, { error: 'bad url' });
    for (const k of Object.keys(pHeaders)) if (k.toLowerCase() === 'x-dl-proxied') delete pHeaders[k];
    pHeaders['x-dl-proxied'] = '1';
    const ac = new AbortController();
    res.on('close', () => ac.abort());
    if (body.via) {   // 바깥 프록시를 거쳐서 (지역 때문에 막히는 요청을 다른 나라로 돌려 보낼 때)
      try {
        const r = await viaProxy(String(body.via), target, { method: body.method || 'POST', headers: pHeaders, body: pBody, signal: ac.signal });
        res.writeHead(r.status, { 'Content-Type': r.type, 'Cache-Control': 'no-store' });
        r.stream.on('error', () => res.end()).pipe(res);
      } catch (e) { if (!res.headersSent) send(res, 502, { error: e.message }); }
      return;
    }
    let up;
    try {
      up = await fetch(target, {
        method: body.method || 'POST', headers: pHeaders,
        body: pBody, redirect: 'manual',
        signal: ac.signal,
      });
    } catch (e) {
      return send(res, 502, { error: '프록시 연결 실패: ' + (e.cause?.message || e.message) });
    }
    res.writeHead(up.status, { 'Content-Type': up.headers.get('content-type') || 'application/octet-stream', 'Cache-Control': 'no-store' });
    if (!up.body) return res.end();
    Readable.fromWeb(up.body).on('error', () => res.end()).pipe(res);
    return;
  }
  send(res, 404, { error: 'unknown api' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${HOST}:${PORT}`);
    if (!hostOk(req.headers.host)) return send(res, 403, 'forbidden host', 'text/plain');
    if (req.headers['x-dl-proxied']) return send(res, 403, 'forbidden', 'text/plain');   // 프록시를 거쳐 되돌아온 요청 ("이 PC 에서만" 제한을 우회하지 못하게)
    // 메시지 속 HTML 화면을 그리는 빈 틀. 자료는 하나도 없고, 앱이 sandbox(다른 출처) iframe 으로 열어 내용을 postMessage 로 넣는다
    if (url.pathname === '/frame') {
      const buf = await fsp.readFile(path.join(ROOT, 'vendor', 'frame.html'));
      // 판 번호(?v=)가 붙은 주소는 내용이 바뀌지 않는다: 오래 들고 있게 해 상태창마다 다시 받지 않게 한다
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': buf.length, 'Cache-Control': url.searchParams.get('v') ? 'public, max-age=31536000, immutable' : 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'self'" });
      return res.end(buf);
    }
    if (!LAN && forwarded(req)) return send(res, 403, '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dreamland</title><body style="font-family:sans-serif;display:grid;place-items:center;height:90vh;margin:0;padding:16px"><div style="text-align:center;line-height:1.7;max-width:30em"><b>바깥에서 들어온 접속은 막혀 있어요</b><br>터널(ngrok · Cloudflare Tunnel 등)이나 프록시를 거쳐 열려면, 서버를 <code>node server.js --lan</code> 으로 켜서 접속 키를 쓰세요.</div>', 'text/html; charset=utf-8');
    let vendorOnly = false; try { const r = path.relative(path.join(ROOT, 'vendor'), path.resolve(ROOT, '.' + decodeURIComponent(url.pathname))); vendorOnly = url.pathname.startsWith('/vendor/') && !!r && !r.startsWith('..') && !path.isAbsolute(r); } catch { }
    if (LAN && !isLocal(req) && !vendorOnly) {   // 다른 기기에서 올 때는 접속 키가 있어야 한다 (공개 라이브러리 /vendor 는 빼고)
      const cookie = String(req.headers.cookie || '').match(/(?:^|;\s*)dl_key=([0-9a-f]+)/)?.[1];
      const ip = req.socket.remoteAddress;
      if (blocked(ip)) return send(res, 429, '접속 키를 여러 번 틀렸습니다. 10분 뒤에 다시 시도해 주세요.', 'text/plain; charset=utf-8');
      if (url.searchParams.has('key') && url.searchParams.get('key') !== LAN_KEY) failed(ip);
      if (url.searchParams.get('key') === LAN_KEY) { fails.delete(ip); res.writeHead(302, { 'Set-Cookie': `dl_key=${LAN_KEY}; HttpOnly; SameSite=Strict; Path=/`, Location: '/' }); return res.end(); }
      if (cookie !== LAN_KEY) return send(res, 401, '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dreamland</title><body style="font-family:sans-serif;display:grid;place-items:center;height:90vh;margin:0"><form method="get" action="/" style="display:grid;gap:12px;text-align:center"><b>접속 키</b><input name="key" autofocus autocomplete="off" style="font-size:20px;padding:10px;text-align:center"><button style="padding:10px">들어가기</button><small>서버를 실행한 PC 의 창에 표시된 키를 넣어 주세요.</small></form>', 'text/html; charset=utf-8');
    }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/script.js' || rel === '/lib.js' || rel.startsWith('/scripts/') || rel.startsWith('/lib/')) return await stxStatic(req, res, rel);
    if (rel === '/thumbnail') return await stxAvatar(res, url.searchParams.get('type') === 'persona' ? 'persona' : 'avatar', url.searchParams.get('file') || '');
    if (rel.startsWith('/User Avatars/') || rel.startsWith('/characters/')) return await stxAvatar(res, rel.startsWith('/User') ? 'persona' : 'avatar', rel.split('/').pop() || '');   // 실리태번 확장과 그 대역 모듈
    if (rel === '/' || rel === '/index.html') {   // 앱은 빌드된 dist/ 에 있다 (저장소에 함께 들어 있다)
      if (!(await exists(path.join(ROOT, 'dist', 'index.html')))) return send(res, 503, '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dreamland</title><body style="font-family:sans-serif;display:grid;place-items:center;height:90vh;margin:0"><div style="text-align:center;line-height:1.7"><b>dist 폴더가 없어요</b><br>드림랜드 폴더를 다시 받거나, 개발 중이라면 <code>npm install</code> 뒤 <code>npm run build</code> 를 실행해 주세요.</div>', 'text/html; charset=utf-8');
      rel = '/dist/index.html';
    }
    if (rel.toLowerCase().startsWith('/node_modules')) return send(res, 403, 'forbidden', 'text/plain');
    if (rel.includes(':') || rel.includes('\0')) return send(res, 403, 'forbidden', 'text/plain');
    const file = path.resolve(ROOT, '.' + rel);
    const inData = (() => { const r = path.relative(DATA_DIR, file); return !r.startsWith('..') && !path.isAbsolute(r); })();
    if (!file.startsWith(ROOT + path.sep) || inData || path.basename(file).toLowerCase() === 'server.js' || /^data([\\/]|$)/i.test(path.relative(ROOT, file)) || /(^|[\\/])\./.test(path.relative(ROOT, file)) || /\.(bat|cmd|sh|md)$/i.test(file)) return send(res, 403, 'forbidden', 'text/plain');
    if (rel === '/css/_boot.css') return await sendBootCss(req, res, url.searchParams.get('v'));
    if (!(await exists(file)) || (await isDir(file))) return send(res, 404, 'not found', 'text/plain');
    if (file === path.join(ROOT, 'dist', 'index.html')) await sendIndex(req, res, file);
    else await sendStatic(req, res, file, url.searchParams.get('v'));
  } catch (e) {
    if (!res.headersSent) send(res, 500, { error: e.message });
    else res.end();
  }
});

// ── 실리태번 확장 (third-party) ──
// 실리태번과 같은 주소로 내보낸다: /scripts/extensions/third-party/<이름>/… (확장이 제 파일을 그 주소로 찾는다).
// 확장이 import 하는 실리태번 본체 파일(/script.js · /lib.js · /scripts/…)에는 vendor/st 의 대역 모듈을 준다 (scripts/st-shims.mjs 가 만든다)
const STX_DIR = path.join(DATA_DIR, 'st-extensions');
const stxName = s => typeof s === 'string' && /^[\w.\- ]{1,100}$/.test(s) && !/^\.+$/.test(s.trim());
const within = (dir, file) => { const r = path.relative(dir, file); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
async function stxStatic(req, res, rel) {
  if (rel.startsWith('/scripts/extensions/third-party/')) {
    const rest = rel.slice('/scripts/extensions/third-party/'.length), name = rest.split('/')[0];
    const file = path.resolve(STX_DIR, rest);
    if (!stxName(name) || !within(STX_DIR, file) || /(^|[\\/])\.git([\\/]|$)/.test(rest)) return send(res, 403, 'forbidden', 'text/plain');
    if (!(await exists(file)) || (await isDir(file))) return send(res, 404, 'not found', 'text/plain');
    return sendStatic(req, res, file);
  }
  const shims = path.join(ROOT, 'vendor', 'st'), file = path.resolve(shims, '.' + rel);
  if (!within(shims, file) || !(await exists(file)) || (await isDir(file))) return send(res, 404, 'not found', 'text/plain');
  return sendStatic(req, res, file);
}
/** 실리태번 아바타 주소 (/thumbnail?type=avatar&file=<캐릭터 id> · /User Avatars/<페르소나 id> · /characters/<캐릭터 id>): 자료 폴더의 그림을 그대로 준다 */
async function stxAvatar(res, kind, file) {
  const store = kind === 'persona' ? 'personas' : 'chars'; let rec = null;
  try { if (file && idOk(file)) rec = await getRec(store, file); } catch { }
  const v = rec && rec.value && rec.value.avatar, m = typeof v === 'string' && v.match(/^data:([^;,]+);base64,([\s\S]*)$/);
  // 그림이 없으면 실리태번처럼 기본 얼굴을 준다 (확장이 그림에서 색을 뽑다가 멈추지 않게)
  if (!m) return send(res, 200, '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#8a8f98"/><circle cx="32" cy="25" r="11" fill="#c9ccd2"/><path d="M12 58c3-12 11-18 20-18s17 6 20 18z" fill="#c9ccd2"/></svg>', 'image/svg+xml');
  const buf = Buffer.from(m[2], 'base64');
  res.writeHead(200, { 'Content-Type': m[1], 'Content-Length': buf.length, 'Cache-Control': 'no-cache', ...SEC_HEADERS }); res.end(buf);
}
async function stxList() {
  const out = [];
  for (const d of await fsp.readdir(STX_DIR, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory() || !stxName(d.name)) continue;
    const dir = path.join(STX_DIR, d.name); let manifest = null;
    try { manifest = JSON.parse(await fsp.readFile(path.join(dir, 'manifest.json'), 'utf8')); } catch { }
    const source = await fsp.readFile(path.join(dir, '.dl-source'), 'utf8').catch(() => '');
    out.push({ name: d.name, manifest, git: await exists(path.join(dir, '.git')), source: source.trim() });
  }
  return out;
}
/** zip 풀기 (저장 · deflate). [{ name, data }] */
function unzip(buf) {
  let eocd = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip 파일이 아닙니다');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16); const out = []; let total = 0;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip 목록이 깨졌습니다');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8'); p += 46 + nlen + elen + clen;
    if (name.endsWith('/')) continue;
    const lnlen = buf.readUInt16LE(off + 26), lelen = buf.readUInt16LE(off + 28), raw = buf.slice(off + 30 + lnlen + lelen, off + 30 + lnlen + lelen + csize);
    const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null; if (!data) throw new Error('지원하지 않는 압축 방식: ' + name);
    total += data.length; if (total > 200 * 1024 * 1024) throw new Error('zip 이 너무 큽니다');
    out.push({ name, data });
  }
  return out;
}
/** zip 의 파일들을 확장 폴더로. manifest.json 이 든 폴더를 확장의 맨 위로 본다 */
async function stxFromZip(buf, hint) {
  const files = unzip(buf).filter(f => !/(^|\/)(__MACOSX|\.git)\//.test(f.name));
  const man = files.map(f => f.name).filter(n => /(^|\/)manifest\.json$/.test(n)).sort((a, b) => a.split('/').length - b.split('/').length)[0];
  if (!man) throw new Error('manifest.json 이 없습니다 — 실리태번 확장 폴더를 묶은 zip 인지 확인해 주세요');
  const top = man.slice(0, -'manifest.json'.length);
  let name = (top.replace(/\/$/, '').split('/').pop() || hint || '').replace(/-(main|master|release|staging)$/, '').trim();
  if (!stxName(name)) name = String(hint || 'extension').replace(/[^\w.\- ]+/g, '-').slice(0, 60) || 'extension';
  const dir = path.join(STX_DIR, name); await fsp.rm(dir, { recursive: true, force: true }); await fsp.mkdir(dir, { recursive: true });
  for (const f of files) {
    if (!f.name.startsWith(top)) continue;
    const target = path.resolve(dir, f.name.slice(top.length)); if (!within(dir, target)) continue;
    await fsp.mkdir(path.dirname(target), { recursive: true }); await fsp.writeFile(target, f.data);
  }
  return name;
}
const run = (cmd, args, opts = {}) => new Promise((ok, no) => { const p = require('child_process').spawn(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; p.stderr.on('data', d => { err += d; }); const t = setTimeout(() => { p.kill(); no(new Error('시간이 너무 오래 걸립니다')); }, 180000); p.on('error', e => { clearTimeout(t); no(e); }); p.on('close', c => { clearTimeout(t); c === 0 ? ok() : no(new Error(err.trim().split('\n').pop() || 'git 실패')); }); });
let gitOk = null; const hasGit = async () => gitOk ??= await run('git', ['--version']).then(() => true, () => false);
/** 실리태번처럼 Git 주소로 받는다 (git 이 없으면 GitHub 의 zip 으로) */
async function stxInstall(url, branch) {
  url = String(url || '').trim().replace(/\/+$/, '').replace(/\.git$/, '');
  if (!/^https:\/\/[\w.-]+\/[\w.\-~/]+$/.test(url)) throw new Error('https:// 로 시작하는 저장소 주소를 넣어 주세요');
  const name = url.split('/').pop(); if (!stxName(name)) throw new Error('저장소 이름을 읽지 못했습니다');
  const dir = path.join(STX_DIR, name); await fsp.mkdir(STX_DIR, { recursive: true });
  if (await exists(dir)) throw new Error(`이미 있는 확장입니다: ${name} (업데이트를 눌러 주세요)`);
  if (await hasGit()) {
    try { await run('git', ['clone', '--depth', '1', ...(branch ? ['--branch', String(branch)] : []), '--', url + '.git', dir]); }
    catch (e) { await fsp.rm(dir, { recursive: true, force: true }); throw e; }
  } else {
    const m = url.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)$/); if (!m) throw new Error('git 이 없어 GitHub 주소만 받을 수 있습니다');
    const r = await fetch(`https://codeload.github.com/${m[1]}/${m[2]}/zip/${branch ? 'refs/heads/' + branch : 'HEAD'}`); if (!r.ok) throw new Error('받지 못했습니다: ' + r.status);
    const got = await stxFromZip(Buffer.from(await r.arrayBuffer()), name); if (got !== name) await fsp.rename(path.join(STX_DIR, got), dir).catch(() => { });
  }
  await fsp.writeFile(path.join(dir, '.dl-source'), url + (branch ? '#' + branch : ''));
  return name;
}
async function stxUpdate(name) {
  const dir = path.join(STX_DIR, name); if (!stxName(name) || !(await exists(dir))) throw new Error('없는 확장입니다');
  if (await exists(path.join(dir, '.git'))) { await run('git', ['-C', dir, 'pull', '--ff-only']); return; }
  const src = (await fsp.readFile(path.join(dir, '.dl-source'), 'utf8').catch(() => '')).trim(); if (!src) throw new Error('받아 온 곳을 모르는 확장입니다 (zip 으로 다시 올려 주세요)');
  const [url, branch] = src.split('#'); const keep = dir + '.old'; await fsp.rm(keep, { recursive: true, force: true }); await fsp.rename(dir, keep);
  try { await stxInstall(url, branch); await fsp.rm(keep, { recursive: true, force: true }); } catch (e) { await fsp.rm(dir, { recursive: true, force: true }); await fsp.rename(keep, dir); throw e; }
}
async function stxApi(req, res, url) {
  const op = url.pathname.slice('/api/stext/'.length);
  if (op === 'list') return send(res, 200, await stxList());
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const body = await readBody(req, 120 * 1024 * 1024);
  try {
    if (op === 'install') return send(res, 200, { name: await stxInstall(body.url, body.branch) });
    if (op === 'upload') { await fsp.mkdir(STX_DIR, { recursive: true }); return send(res, 200, { name: await stxFromZip(Buffer.from(String(body.zip || ''), 'base64'), String(body.name || '').replace(/\.zip$/i, '')) }); }
    if (op === 'update') { await stxUpdate(String(body.name)); return send(res, 200, { ok: true }); }
    if (op === 'delete') { const name = String(body.name); if (!stxName(name)) return send(res, 400, { error: '잘못된 이름' }); await fsp.rm(path.join(STX_DIR, name), { recursive: true, force: true }); return send(res, 200, { ok: true }); }
  } catch (e) { return send(res, 400, { error: e.message || String(e) }); }
  return send(res, 404, { error: 'unknown' });
}

// ── 앱 파일 보내기 ──
// 빌드된 dist/assets/ 의 파일은 이름에 내용의 지문이 들어 있어 바뀌지 않는다: 오래 들고 있게 한다.
// 나머지(index.html · css · 그림)는 매번 바뀌었는지만 묻고(ETag) 그대로면 304 로 끝낸다. 글자 파일은 gzip 으로 줄여 보낸다 (줄인 것은 기억해 둔다).
const gzMemo = new Map();
// 같은 기기(Termux localhost 등 127.0.0.1 / ::1) 접속은 루프백 대역폭이 매우 커서 gzip 압축 · 해제가 오히려 첫 로딩 CPU 병목이 된다 — LAN 원격 접속에서만 압축한다
const isLoopback = req => { const ip = req.socket?.remoteAddress || ''; return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1'; };
// css/ · vendor/ 파일의 판 번호(내용 지문). 앱 첫 문서(index.html)를 보낼 때 그 파일 주소 뒤에 ?v=판번호 를 붙이고,
// 그 번호가 지금 파일 내용과 같으면 브라우저가 오래 들고 있게 한다 — 새로 고칠 때마다 CSS 수십 개를 "바뀌었나요" 하고 다시 묻지 않게.
// 파일을 고치면 번호가 바뀌어 새 주소가 되니 바로 새것을 받는다
const verMemo = new Map();
async function fileVer(file) {
  const st = await fsp.stat(file).catch(() => null); if (!st || !st.isFile()) return '';
  const m = verMemo.get(file); if (m && m.mtime === st.mtimeMs && m.size === st.size) return m.v;
  const v = require('crypto').createHash('sha1').update(await fsp.readFile(file)).digest('hex').slice(0, 10);
  verMemo.set(file, { mtime: st.mtimeMs, size: st.size, v }); return v;
}
// 첫 화면 렌더링을 막는 CSS 16개를 서버에서 한 파일(/css/_boot.css)로 합쳐 보낸다 — HTTP/1.1 6연결 제한의 직렬 왕복을 1번으로 줄인다
const BOOT_CSS_RE = /^[ \t]*<link\s+rel="stylesheet"\s+href="(css\/[^"?#]+)"([^>]*)>[ \t]*\r?\n?/gm;
let bootCssMemo = null;
async function buildBootCss(refs, vers) {
  const key = refs.map(r => `${r}:${vers.get(r) || ''}`).join('|');
  if (bootCssMemo && bootCssMemo.key === key) return bootCssMemo;
  const parts = await Promise.all(refs.map(async r => {
    const f = path.join(ROOT, r), [st, raw] = await Promise.all([fsp.stat(f).catch(() => null), fsp.readFile(f, 'utf8').catch(() => '')]);
    return { r, raw, mtime: st ? st.mtimeMs : 0 };
  }));
  const buf = Buffer.from(parts.map(p => `/* ${p.r} */\n${p.raw}`).join('\n'));
  const ver = require('crypto').createHash('sha1').update(buf).digest('hex').slice(0, 10);
  const newest = parts.reduce((m, p) => Math.max(m, p.mtime), 0);
  bootCssMemo = { key, ver, etag: `W/"bcss-${ver}"`, buf, gz: null, newest, names: refs.map(r => r.slice(4)) };
  return bootCssMemo;
}
async function getBootCss() {
  const idx = path.join(ROOT, 'dist', 'index.html');
  const html = await fsp.readFile(idx, 'utf8').catch(() => '');
  const refs = [...html.matchAll(BOOT_CSS_RE)].map(m => m[1]);
  if (!refs.length) return null;
  const vers = new Map(await Promise.all(refs.map(async r => [r, await fileVer(path.join(ROOT, r))])));
  return buildBootCss(refs, vers);
}
async function sendBootCss(req, res, ver) {
  const b = await getBootCss();
  if (!b) return send(res, 404, 'not found', 'text/plain');
  const settled = Date.now() - b.newest > 30000;
  const head = { 'Content-Type': MIME['.css'], 'Cache-Control': ver && ver === b.ver && settled ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: b.etag, Vary: 'Accept-Encoding', ...SEC_HEADERS };
  if (req.headers['if-none-match'] === b.etag) { res.writeHead(304, head); return res.end(); }
  let body = b.buf;
  if (!isLoopback(req) && body.length > 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
    if (!b.gz) b.gz = await new Promise((ok, no) => zlib.gzip(body, { level: 1 }, (e, out) => e ? no(e) : ok(out)));
    body = b.gz; head['Content-Encoding'] = 'gzip';
  }
  head['Content-Length'] = body.length;
  res.writeHead(200, head);
  res.end(req.method === 'HEAD' ? undefined : body);
}
async function sendIndex(req, res, file) {
  let html = await fsp.readFile(file, 'utf8');
  const bootLinks = [...html.matchAll(BOOT_CSS_RE)], bootRefs = bootLinks.map(m => m[1]), hasSb = bootLinks.some(m => /data-sb=/.test(m[2]));
  const refs = [...new Set([...html.matchAll(/\s(?:href|src)="((?:css|vendor)\/[^"?#]+)"/g)].map(m => m[1]))];
  const cssDir = path.join(ROOT, 'css'), names = (await fsp.readdir(cssDir).catch(() => [])).filter(f => f.endsWith('.css'));
  const vers = new Map(await Promise.all([...new Set([...refs, ...names.map(f => 'css/' + f)])].map(async r => [r, await fileVer(path.join(ROOT, r))])));
  if (bootRefs.length > 1) {
    const b = await buildBootCss(bootRefs, vers);
    let inserted = false;
    html = html.replace(BOOT_CSS_RE, () => {
      if (inserted) return '';
      inserted = true;
      return `<link rel="stylesheet" href="css/_boot.css?v=${b.ver}" data-bundled="${b.names.join(' ')}"${hasSb ? ' data-sb="1"' : ''}>\n`;
    });
  }
  html = html.replace(/(\s(?:href|src)=")((?:css|vendor)\/[^"?#]+)(")/g, (m, a, r, z) => vers.get(r) ? `${a}${r}?v=${vers.get(r)}${z}` : m);
  // 앱이 나중에 붙이는 CSS(기능마다 따로)도 같은 번호로 부르게 알려 준다 (src/addons/parts.tsx 의 cssHref)
  const list = names.filter(f => vers.get('css/' + f)).map(f => `${f}:${vers.get('css/' + f)}`).join(',');
  html = html.replace(/<html\b/, `<html data-cssv="${list}"`);
  const body = Buffer.from(html), etag = `W/"i-${require('crypto').createHash('sha1').update(body).digest('hex').slice(0, 16)}"`;
  const head = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ETag: etag, ...SEC_HEADERS };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); return res.end(); }
  head['Content-Length'] = body.length; res.writeHead(200, head); res.end(req.method === 'HEAD' ? undefined : body);
}
async function sendStatic(req, res, file, ver) {
  const st = await fsp.stat(file), type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const rel = path.relative(ROOT, file).split(path.sep).join('/'), fixed = rel.startsWith('dist/assets/') || rel.startsWith('vendor/fonts/') || rel.startsWith('vendor/bubbles/');   // vendor/fonts · vendor/bubbles: 글꼴 · 말풍선 모델 파일은 바뀌지 않는다
  const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  // 막 바뀐 파일은 오래 들고 있게 하지 않는다: 업데이트(git pull)가 파일을 쓰는 도중에 앱을 열면 반만 쓰인 파일이 나갈 수 있고,
  // 그것을 브라우저가 1년 동안 들고 있으면 켤 때마다 빈 화면으로 멈춘다. 잠시 뒤 다시 물을 때(ETag) 온전한 파일로 바뀐다
  const settled = Date.now() - st.mtimeMs > 30000;
  const pinned = !!ver && /^(css|vendor)\//.test(rel) && ver === await fileVer(file);   // 판 번호가 지금 내용과 같다 (index.html 이 붙여 준 주소)
  const head = { 'Content-Type': type, 'Cache-Control': (fixed || pinned) && settled ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: etag, Vary: 'Accept-Encoding', ...SEC_HEADERS };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); return res.end(); }
  let body = await fsp.readFile(file);
  if (body.length !== st.size) { head['Cache-Control'] = 'no-store'; delete head.ETag; }   // 읽는 사이에 바뀌었다 (쓰는 중): 들고 있지 않게
  if (!isLoopback(req) && /^(text\/|application\/(json|javascript)|image\/svg)/.test(type) && body.length > 1024 && body.length < 16 * 1024 * 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
    const memo = gzMemo.get(file);
    if (memo && memo.etag === etag) body = memo.gz;
    else { const gz = await new Promise((ok, no) => zlib.gzip(body, { level: 1 }, (e, b) => e ? no(e) : ok(b))); if (body.length === st.size) gzMemo.set(file, { etag, gz }); body = gz; }
    head['Content-Encoding'] = 'gzip';
  }
  head['Content-Length'] = body.length;
  res.writeHead(200, head);
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** src/ 를 고친 뒤 빌드하지 않았으면 알려 준다 (받는 사람은 dist/ 를 그대로 쓴다) */
async function staleBuild() {
  const built = await fsp.stat(path.join(ROOT, 'dist', 'index.html')).catch(() => null);
  if (!built) return '  dist/ 가 없습니다 — npm install 뒤 npm run build 를 실행해 주세요.\n';
  // git 으로 받은 폴더면 파일 시간이 받은 순서로 뒤섞이므로, src 를 직접 고쳤는지만 본다
  const git = await new Promise(res => require('child_process').execFile('git', ['status', '--porcelain', '--', 'src'], { cwd: ROOT, timeout: 5000 }, (e, out) => res(e ? null : String(out))));
  if (git !== null) return git.trim() ? '  src/ 를 고쳤습니다 — 고친 것을 보려면 npm run build 를 실행해 주세요.\n' : '';
  let newest = 0;
  const walk = async dir => { for (const d of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) { const f = path.join(dir, d.name); if (d.isDirectory()) await walk(f); else newest = Math.max(newest, (await fsp.stat(f)).mtimeMs); } };
  await walk(path.join(ROOT, 'src'));
  return newest > built.mtimeMs ? '  src/ 가 dist/ 보다 새롭습니다 — 고친 것을 보려면 npm run build 를 실행해 주세요.\n' : '';
}

module.exports = { Store, server };
if (require.main !== module) return;
setTimeout(() => cleanTmp(STORE_DIR).then(() => cleanTmp(BACKUP_DIR)).then(() => kickDaily()).catch(e => console.error('자료 폴더 확인 실패', e)), 5000);
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`\n  ${PORT}번 포트를 이미 쓰고 있어요. 드림랜드가 이미 켜져 있다면 브라우저에서 http://localhost:${PORT} 를 열어 주세요.\n  다른 포트로 열려면 PORT 환경 변수를 정해 주세요. (예: PORT=4180)\n`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  const u = `http://localhost:${PORT}`;
  console.log(`\n  Dreamland  →  ${u}`);
  if (LAN) console.log(`  접속 키  →  ${LAN_KEY}   (다른 기기에서 처음 열 때 한 번 입력)`);
  if (LAN) for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) console.log(`  같은 공유기의 기기에서  →  http://${n.address}:${PORT}`);
  console.log('  (이 창을 닫으면 서버가 종료됩니다)\n');
  // 첫 요청 때 CSS · vendor · 핵심 번들 파일 수십 개를 한꺼번에 읽고 압축하느라 늦어지지 않게 판 번호와 묶음 CSS · LAN 용 gzip 을 미리 준비해 둔다
  fsp.readdir(path.join(ROOT, 'css')).then(ns => Promise.all(ns.filter(f => f.endsWith('.css')).map(f => fileVer(path.join(ROOT, 'css', f))))).then(() => getBootCss()).then(b => {
    if (LAN && b && !b.gz) zlib.gzip(b.buf, { level: 6 }, (e, out) => { if (!e && b) b.gz = out; });
  }).catch(() => { });
  Promise.all(['boot-guard.js', 'boot-look.js', 'boot-snap.js'].map(f => fileVer(path.join(ROOT, 'vendor', f)))).catch(() => { });
  if (LAN) fsp.readFile(path.join(ROOT, 'dist', 'index.html'), 'utf8').then(async html => {
    const assets = [...html.matchAll(/(?:src|href)="\/(dist\/assets\/[^"]+\.js)"/g)].map(m => path.join(ROOT, m[1]));
    const dir = path.join(ROOT, 'dist', 'assets');
    const ko = (await fsp.readdir(dir).catch(() => [])).find(f => /^ko-[^.]+\.js$/.test(f));
    if (ko) assets.push(path.join(dir, ko));
    for (const f of new Set(assets)) {
      const st = await fsp.stat(f).catch(() => null); if (!st || !st.isFile()) continue;
      const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
      if (gzMemo.get(f)?.etag === etag) continue;
      const body = await fsp.readFile(f).catch(() => null); if (!body) continue;
      const gz = await new Promise((ok, no) => zlib.gzip(body, { level: 6 }, (e, out) => e ? no(e) : ok(out))).catch(() => null);
      if (gz) gzMemo.set(f, { etag, gz });
    }
  }).catch(() => { });
  staleBuild().then(w => { if (w) console.log(w); }, () => { });
  if (process.argv.includes('--open')) {
    const cmd = process.platform === 'win32' ? `start "" "${u}"` : process.platform === 'darwin' ? `open "${u}"` : process.platform === 'android' ? `termux-open-url "${u}"` : `xdg-open "${u}"`;
    require('child_process').exec(cmd, () => { });   // 열지 못해도 서버는 그대로 둔다 (주소는 위에 적혀 있다)
  }
});
