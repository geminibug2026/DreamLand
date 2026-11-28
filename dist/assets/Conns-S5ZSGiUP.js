import{AS as e,Ax as t,Ay as n,Fs as r,Gb as i,Ib as a,Ix as o,Mx as s,Oy as c,PS as l,Qb as u,Rx as d,Ub as f,Ym as p,Zy as m,_x as h,cx as g,dx as _,eS as v,ix as y,jS as b,jx as x,ky as S,lb as C,qs as w,rx as T,tx as E,ux as D,vS as O,vp as k,zs as A}from"./boot-Hv7GcC2z.js";import{i as j,r as M,t as N}from"./jobs-D1eN_LLS.js";var P=l(),F=`// DreamLand Vertex 중계 — Cloudflare Workers 판 (무료, 카드 등록 없이)
//
// 하는 일은 하나뿐이다: 받은 요청을 그대로 Vertex AI(aiplatform.googleapis.com)로 넘기고, 답을 그대로(스트리밍 포함) 돌려준다.
// 워커를 미국 쪽에 두면(설정 › 런타임 › 배치 › 지역) Vertex 는 요청이 내 IP 가 아니라 그 지역의 서버에서 온 것으로 본다.
// 인증(서비스 계정 토큰 · API 키)은 DreamLand 가 붙여 보낸 것을 그대로 전달한다. 이 워커에는 구글 키를 넣지 않는다.
//
// 주소 모양:  https://<워커 이름>.<계정>.workers.dev/<RELAY_KEY>/v1/projects/…
// DreamLand 에서는 Vertex 연결의 "주소" 칸에  https://<워커 이름>.<계정>.workers.dev/<RELAY_KEY>  만 적으면 된다.
//
// 변수(설정 › 변수 및 비밀 — "비밀"로)
//   RELAY_KEY  (필수) 남이 내 워커를 쓰지 못하게 하는 암호. 주소에 들어간다. 길고 추측하기 어렵게.

const PASS = ['authorization', 'x-goog-api-key', 'x-goog-user-project', 'content-type', 'accept'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
async function same(a, b) {   // 걸린 시간으로 암호를 짐작하지 못하게 해시끼리 비교
  const enc = new TextEncoder(), [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const u = new Uint8Array(x), v = new Uint8Array(y); let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i]; return d === 0;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url), parts = url.pathname.split('/').filter(Boolean), KEY = String(env.RELAY_KEY || '').trim();
    if (parts[0] === 'health') return json(200, { ok: true, key: !!KEY, colo: request.cf?.colo || '', country: request.cf?.country || '' });
    if (!KEY) return json(500, { error: 'RELAY_KEY is not set on this worker.' });
    if (!parts.length || !(await same(parts[0], KEY))) return json(403, { error: 'forbidden' });
    const rest = '/' + parts.slice(1).join('/');
    // Vertex 의 길만 넘긴다 (아무 주소로나 보내 주는 열린 중계가 되지 않게)
    if (!/^\\/v1(beta1)?\\/(projects|publishers)\\//.test(rest)) return json(404, { error: 'Only Vertex AI paths (/v1/projects/… or /v1/publishers/…) are relayed.' });
    const loc = (rest.match(/\\/locations\\/([a-z0-9-]+)\\//) || [])[1] || 'global';
    const host = loc === 'global' ? 'https://aiplatform.googleapis.com' : \`https://\${loc}-aiplatform.googleapis.com\`;
    const headers = new Headers(); for (const k of PASS) { const v = request.headers.get(k); if (v) headers.set(k, v); }
    let up;
    try { up = await fetch(host + rest + url.search, { method: request.method, headers, body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body }); }
    catch (e) { return json(502, { error: 'relay could not reach Vertex AI: ' + (e && e.message || e) }); }
    const out = new Headers(CORS); out.set('Content-Type', up.headers.get('content-type') || 'application/octet-stream'); out.set('Cache-Control', 'no-store');
    return new Response(up.body, { status: up.status, headers: out });
  },
};
`,I=`// @ts-nocheck
// DreamLand Vertex 중계 — OpenAI 호환 길 (SillyTavern · Marinara 등 "Custom (OpenAI-compatible)" 로 붙는 프로그램용)
//
//   POST /v1/chat/completions   OpenAI 형식으로 받아 Vertex(Gemini) 형식으로 바꿔 보내고, 답을 다시 OpenAI 형식으로 돌려준다 (스트리밍 포함)
//   GET  /v1/models             쓸 모델 목록
//
// 이 길은 구글 키를 중계가 들고 있어야 한다 (프로그램이 OpenAI 형식으로만 말하므로). 환경 변수:
//   RELAY_KEY   (필수) 프로그램의 "API 키" 칸에 넣는 암호
//   API_1 … API_9, 또는 API_ 로 시작하는 아무 이름   서비스 계정 JSON 통째로, 또는 Vertex 익스프레스 API 키. 여럿이면 429 때 다음 것으로 넘어간다
//   STUDIO_1 …, 또는 STUDIO_ 로 시작하는 아무 이름   (선택) Google AI Studio(Gemini API) 키. Vertex 와 따로 매기는 몫이라, Vertex 키가 다 막히면 여기로 넘어간다
//   WAIT_SEC    (선택) 모든 키 · 지역이 429 일 때 중계 안에서 버티며 다시 해 볼 시간(초). 기본 60, 0 이면 바로 429 를 돌려준다 (최대 240)
//   FALLBACK_MODEL (선택) 그래도 막히면 이 모델로 한 번 답한다 (예: gemini-3.7-flash). 비우면 끔
//   NEXT_RELAY  (선택) 이 중계의 지역이 다 막히면 넘겨 볼 다른 중계의 OpenAI 주소 (예: https://<워커>.workers.dev/v1). 암호가 다르면 NEXT_RELAY_KEY
//   MODELS      (선택) 쉼표로 나눈 모델 이름
//   VERTEX_LOCATION (선택) 기본 global
//
// 429 가 나면: ① 다른 키(다른 프로젝트)로 → ② AI Studio 키로 → ③ 이 배포의 다른 지역 함수에 넘긴다 (지역 여섯 곳을 한 바퀴)
//   → ④ 그래도 다 막히면 연결을 열어 둔 채 잠깐씩 쉬며 키를 다시 돌린다(WAIT_SEC 동안) → ⑤ FALLBACK_MODEL 이 있으면 그 모델로
// 구글 쪽 전체가 붐비는 429 는 몇 초 ~ 몇십 초 안에 풀리는 일이 많아, ④가 가장 자주 듣는다. 받는 프로그램은 첫 글자가 늦게 올 뿐 오류를 보지 않는다
/** 설정 읽기: 입구가 globalThis.__relayEnv 를 넣어 주면 그것을(Supabase · Cloudflare — process.env 에 쓸 수 없는 곳이 있다), 아니면 process.env 를 */
const ENV = () => globalThis.__relayEnv || (typeof process !== 'undefined' && process.env) || {};
export const REGIONS = ['iad1', 'pdx1', 'cle1', 'sfo1', 'fra1', 'lhr1'];
/** 다른 지역으로 넘기는 길. Vercel 은 같은 배포의 지역 함수(/<지역>/v1/…)로 넘긴다.
 *  다른 곳에 올린 중계(Cloudflare 는 지역을 정한 Durable Object, Supabase 는 x-region 머리말)가 regions · send 를 바꿔 끼운다 */
export const hop = {
  regions: REGIONS,
  send: (url, next, init) => fetch(\`\${url.origin}/\${next}/v1/chat/completions\`, init),
};
const DEFAULT_MODELS = ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-4-argon', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-pro-preview', 'gemini-3-flash-preview', 'gemini-2.5-pro', 'gemini-2.5-flash'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const enc = new TextEncoder();
const fail = (status, message, code) => new Response(JSON.stringify({ error: { message, type: code || 'relay_error', code: code || status } }), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const b64url = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, ''); };

// ── 키: 서비스 계정(JSON) 또는 익스프레스 API 키 ──
/** 읽지 못한 열쇠들 (이름과 까닭만 — 값은 절대 내보내지 않는다) */
export const bad = [];
/** 읽을 수 있는 구글 열쇠 수 (확인용) */
export const keyCount = () => creds().length;
function creds() {
  bad.length = 0;
  const names = new Set(['GOOGLE_SERVICE_ACCOUNT', ...Array.from({ length: 9 }, (_, i) => 'API_' + (i + 1))]);
  try { for (const k of Object.keys(ENV())) if (/^API_/.test(k)) names.add(k); } catch { /* 열쇠 이름을 훑을 수 없는 곳이면 위의 정해진 이름만 */ }
  const out = [], seen = new Set();
  for (const name of names) {
    const v = String(ENV()[name] || '').trim(); if (!v || seen.has(v)) continue; seen.add(v);
    if (v.startsWith('{')) { try { const sa = JSON.parse(v); if (sa.client_email && sa.private_key) out.push({ name, sa }); else bad.push(name + ': client_email / private_key 가 없는 JSON'); } catch { bad.push(name + ': JSON 이 깨졌어요 (처음부터 끝까지 통째로 붙여 넣었는지 확인)'); } }
    else out.push({ name, key: v });
  }
  // AI Studio(Gemini API) 키: Vertex 열쇠 뒤에 선다 (Vertex 와 따로 매기는 몫이라 둘 다 막히는 일이 드물다)
  let studio = []; try { studio = Object.keys(ENV()).filter(k => /^STUDIO_/.test(k)).sort(); } catch { /* 훑을 수 없으면 정해진 이름만 */ }
  for (const name of new Set([...Array.from({ length: 9 }, (_, i) => 'STUDIO_' + (i + 1)), ...studio])) {
    const v = String(ENV()[name] || '').trim(); if (!v || seen.has(v)) continue; seen.add(v);
    if (v.startsWith('{')) bad.push(name + ': AI Studio 키 칸에는 키(AIza…)만 넣어요 — 서비스 계정 JSON 은 API_ 칸에'); else out.push({ name, studio: v });
  }
  return out;
}
export const studioCount = () => creds().filter(c => c.studio).length;
/** 방금 429 를 받은 열쇠: 잠깐은 뒤로 미룬다 (같은 함수가 이어서 받는 요청에서 막힌 열쇠부터 두드리지 않게) */
const cooling = new Map();
/** AI Studio 에 아직 없는 모델 (404): 10분 동안은 AI Studio 열쇠를 건너뛴다 */
const studioMissing = new Map();
const tokens = new Map();
async function accessToken(sa) {
  const hit = tokens.get(sa.client_email); if (hit && hit.exp - Date.now() > 60000) return hit.token;
  const now = Math.floor(Date.now() / 1000), aud = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const head = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))), claim = b64url(enc.encode(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud, iat: now, exp: now + 3600 })));
  const pem = String(sa.private_key).replace(/\\\\n/g, '\\n').replace(/-----[^-]+-----/g, '').replace(/\\s+/g, ''), der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + claim)));
  const r = await fetch(aud, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + sig });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('Google token: ' + (j.error_description || j.error || r.status));
  tokens.set(sa.client_email, { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 });
  return j.access_token;
}

// ── OpenAI 요청 → Gemini 요청 ──
const SAFETY = ['HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_DANGEROUS_CONTENT', 'HARM_CATEGORY_CIVIC_INTEGRITY'].map(category => ({ category, threshold: 'OFF' }));
function partsOf(content) {
  if (typeof content === 'string') return content ? [{ text: content }] : [];
  const out = [];
  for (const p of Array.isArray(content) ? content : []) {
    if (typeof p === 'string') { if (p) out.push({ text: p }); continue; }
    if (p?.type === 'text' && p.text) out.push({ text: String(p.text) });
    else if (p?.type === 'image_url') { const u = typeof p.image_url === 'string' ? p.image_url : p.image_url?.url, m = /^data:([^;,]+);base64,(.+)$/s.exec(u || ''); if (m) out.push({ inlineData: { mimeType: m[1], data: m[2] } }); }
  }
  return out;
}
export function toGemini(body) {
  const system = [], contents = []; let lead = true;
  for (const m of Array.isArray(body.messages) ? body.messages : []) {
    const parts = partsOf(m.content); if (!parts.length) continue;
    if ((m.role === 'system' || m.role === 'developer') && lead) { system.push(...parts); continue; }
    lead = false;
    const role = m.role === 'assistant' ? 'model' : 'user', last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(...parts); else contents.push({ role, parts });   // 같은 쪽이 이어지면 한 덩어리로 (Gemini 는 번갈아 오기를 바란다)
  }
  if (!contents.length) contents.push({ role: 'user', parts: [{ text: ' ' }] });
  const num = v => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  const g = {}, set = (k, v) => { if (v !== undefined && v !== null) g[k] = v; };
  set('temperature', num(body.temperature)); set('topP', num(body.top_p)); set('topK', num(body.top_k));
  set('maxOutputTokens', num(body.max_completion_tokens) ?? num(body.max_tokens)); { const sd = num(body.seed); if (sd != null && sd >= 0) set('seed', sd); }   // 실리태번의 -1(무작위)은 보내지 않는다
  if (num(body.frequency_penalty)) g.frequencyPenalty = body.frequency_penalty;   // 0 은 보내지 않는다 (받지 않는 모델이 있다)
  if (num(body.presence_penalty)) g.presencePenalty = body.presence_penalty;
  const stop = (Array.isArray(body.stop) ? body.stop : body.stop ? [body.stop] : []).filter(s => typeof s === 'string' && s).slice(0, 5); if (stop.length) g.stopSequences = stop;
  // 추론: reasoning_effort 가 오면 생각을 켜고 생각 글도 받는다. 2.5 는 토큰 수로, 그 뒤 모델은 단계 이름으로
  const effort = String(body.reasoning_effort || '').toLowerCase(), model = String(body.model || '');
  if (['minimal', 'low', 'medium', 'high'].includes(effort)) {
    g.thinkingConfig = /gemini-2\\.5/.test(model) ? { includeThoughts: true, thinkingBudget: { minimal: 512, low: 2048, medium: 8192, high: 24576 }[effort] } : { includeThoughts: true, thinkingLevel: effort };
  }
  const out = { contents, generationConfig: g, safetySettings: SAFETY };
  if (system.length) out.systemInstruction = { parts: system };
  return out;
}

// ── Gemini 답 → OpenAI 답 ──
const finishOf = r => !r ? null : r === 'STOP' ? 'stop' : r === 'MAX_TOKENS' ? 'length' : 'content_filter';
const usageOf = u => u ? { prompt_tokens: u.promptTokenCount || 0, completion_tokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), total_tokens: u.totalTokenCount || 0 } : undefined;
function pieces(j) {   // 한 조각에서 { text, think, finish, usage, blocked }
  const c = j?.candidates?.[0]; let text = '', think = '';
  for (const p of c?.content?.parts || []) { if (typeof p.text !== 'string') continue; if (p.thought) think += p.text; else text += p.text; }
  return { text, think, finish: finishOf(c?.finishReason), usage: usageOf(j?.usageMetadata), blocked: j?.promptFeedback?.blockReason || '' };
}
async function* events(res) {   // Vertex 의 SSE 를 JSON 조각으로
  const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let at; while ((at = buf.indexOf('\\n')) >= 0) { const line = buf.slice(0, at).trim(); buf = buf.slice(at + 1); if (line.startsWith('data:')) { try { yield JSON.parse(line.slice(5)); } catch { /* 깨진 줄은 넘긴다 */ } } }
  }
  const tail = buf.trim(); if (tail.startsWith('data:')) { try { yield JSON.parse(tail.slice(5)); } catch { /* 넘긴다 */ } }
}
function streamOut(up, model) {
  const id = 'chatcmpl-' + crypto.randomUUID(), created = Math.floor(Date.now() / 1000);
  const chunk = (delta, finish = null, usage) => enc.encode('data: ' + JSON.stringify({ id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta, finish_reason: finish }], ...(usage ? { usage } : {}) }) + '\\n\\n');
  return new ReadableStream({ async start(ctl) {
    try {
      ctl.enqueue(chunk({ role: 'assistant', content: '' }));
      let fin = null, usage;
      for await (const j of events(up)) {
        const p = pieces(j);
        if (p.blocked) { ctl.enqueue(enc.encode('data: ' + JSON.stringify({ error: { message: 'Blocked by Google: ' + p.blocked, type: 'content_filter' } }) + '\\n\\n')); fin = 'content_filter'; break; }
        if (p.think) ctl.enqueue(chunk({ reasoning_content: p.think }));
        if (p.text) ctl.enqueue(chunk({ content: p.text }));
        if (p.finish) fin = p.finish; if (p.usage) usage = p.usage;
      }
      ctl.enqueue(chunk({}, fin || 'stop', usage)); ctl.enqueue(enc.encode('data: [DONE]\\n\\n'));
    } catch (e) { ctl.enqueue(enc.encode('data: ' + JSON.stringify({ error: { message: 'relay stream error: ' + (e && e.message || e) } }) + '\\n\\n')); }
    ctl.close();
  } });
}
function jsonOut(up, model) {   // 스트리밍을 안 쓰는 요청: 다 모아서 한 번에. 오래 걸리는 동안 빈칸을 흘려 연결이 끊기지 않게 한다 (JSON 앞의 빈칸은 무시된다)
  return new ReadableStream({ async start(ctl) {
    const beat = setInterval(() => { try { ctl.enqueue(enc.encode(' ')); } catch { /* 닫혔다 */ } }, 8000);
    let text = '', think = '', fin = null, usage, err = '';
    try { for await (const j of events(up)) { const p = pieces(j); if (p.blocked) { err = 'Blocked by Google: ' + p.blocked; break; } text += p.text; think += p.think; if (p.finish) fin = p.finish; if (p.usage) usage = p.usage; } }
    catch (e) { err = 'relay stream error: ' + (e && e.message || e); }
    clearInterval(beat);
    ctl.enqueue(enc.encode(JSON.stringify(err && !text ? { error: { message: err, type: 'relay_error' } } : { id: 'chatcmpl-' + crypto.randomUUID(), object: 'chat.completion', created: Math.floor(Date.now() / 1000), model, choices: [{ index: 0, message: { role: 'assistant', content: text, ...(think ? { reasoning_content: think } : {}) }, finish_reason: fin || 'stop' }], ...(usage ? { usage } : {}) })));
    ctl.close();
  } });
}

async function callVertex(cred, model, payload) {
  if (cred.studio) return fetch(\`https://generativelanguage.googleapis.com/v1beta/models/\${encodeURIComponent(model)}:streamGenerateContent?alt=sse\`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cred.studio }, body: JSON.stringify(payload) });
  const loc = String(ENV().VERTEX_LOCATION || 'global').trim() || 'global', host = loc === 'global' ? 'https://aiplatform.googleapis.com' : \`https://\${loc}-aiplatform.googleapis.com\`;
  const headers = { 'Content-Type': 'application/json' }; let path;
  if (cred.sa) { headers.Authorization = 'Bearer ' + await accessToken(cred.sa); path = \`/v1/projects/\${cred.sa.project_id}/locations/\${loc}/publishers/google/models/\${encodeURIComponent(model)}\`; }
  else { headers['x-goog-api-key'] = cred.key; path = \`/v1/publishers/google/models/\${encodeURIComponent(model)}\`; }
  return fetch(host + path + ':streamGenerateContent?alt=sse', { method: 'POST', headers, body: JSON.stringify(payload) });
}
async function errorOf(r) { const t = await r.text().catch(() => ''); try { const j = JSON.parse(t), e = (Array.isArray(j) ? j[0] : j)?.error; return e?.message || t.slice(0, 400); } catch { return t.slice(0, 400) || r.statusText; } }

/** parts: 암호를 뗀 길 (['v1','models'] · ['v1','chat','completions']). authed: 길에 든 암호가 이미 맞았는지 */
const FAST_MS = 8000, PING_MS = 5000;
/** 오래 걸리는 답을 25초 제한에 걸리지 않게 감싼다. 빨리 끝나면 원래 상태 코드 그대로, 늦어지면 200 으로 먼저 열고 기다린다 */
async function keepAlive(run, stream, region) {
  const job = run().catch(e => fail(500, '중계 안에서 오류가 났어요: ' + String(e && e.message || e)));
  const early = await Promise.race([job, new Promise(r => setTimeout(() => r(null), FAST_MS))]);
  if (early) return early;
  const ts = new TransformStream(), w = ts.writable.getWriter(), tick = () => w.write(enc.encode(stream ? ': keep-alive\\n\\n' : ' ')).catch(() => { });
  tick(); const ping = setInterval(tick, PING_MS);
  (async () => {
    const r = await job; clearInterval(ping);
    try {
      if (stream && r.ok && r.body && /event-stream/.test(r.headers.get('content-type') || '')) { const rd = r.body.getReader(); for (; ;) { const { value, done } = await rd.read(); if (done) break; await w.write(value); } }
      else if (stream) { const t = await r.text(); let err = null; try { err = JSON.parse(t).error; } catch { /* 글 그대로 */ } await w.write(enc.encode('data: ' + JSON.stringify({ error: err || { message: t.slice(0, 500), code: r.status } }) + '\\n\\ndata: [DONE]\\n\\n')); }
      else await w.write(enc.encode(await r.text()));
    } catch { /* 받는 쪽이 끊었다 */ } finally { try { await w.close(); } catch { /* 이미 닫힘 */ } }
  })();
  return new Response(ts.readable, { status: 200, headers: { ...CORS, 'Cache-Control': 'no-store', 'X-Relay-Region': region, 'Content-Type': stream ? 'text/event-stream' : 'application/json' } });
}

/** 어디서든 터지면 빈 "Internal Server Error" 대신 까닭을 알린다 */
export async function openai(request, region, parts, url, authed) {
  try { return await openaiInner(request, region, parts, url, authed); }
  catch (e) { return fail(500, '중계 안에서 오류가 났어요: ' + String(e && e.message || e)); }
}
async function openaiInner(request, region, parts, url, authed) {
  const KEY = String(ENV().RELAY_KEY || '').trim();
  if (!KEY) return fail(500, 'RELAY_KEY is not set on this project.');
  const bearer = (request.headers.get('authorization') || '').replace(/^Bearer\\s+/i, '').trim();
  if (!authed && bearer !== KEY) return fail(401, 'Wrong relay password. Put RELAY_KEY in the API key field.', 'invalid_api_key');
  if (parts[1] === 'models') {
    const list = String(ENV().MODELS || '').split(',').map(s => s.trim()).filter(Boolean);
    return new Response(JSON.stringify({ object: 'list', data: (list.length ? list : DEFAULT_MODELS).map(id => ({ id, object: 'model', created: 0, owned_by: 'google' })) }), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }
  if (request.method !== 'POST') return fail(405, 'POST only');
  let body; try { body = await request.json(); } catch { return fail(400, 'Request body is not JSON.'); }
  const model = String(body.model || '').replace(/^(models\\/|google\\/)/, ''); if (!model) return fail(400, 'model is required.');
  const list = creds(); if (!list.length) return fail(500, '중계에 구글 열쇠가 없어요 (No Google key). Vercel → Settings → Environment Variables 에 API_1 이름으로 서비스 계정 JSON 을 통째로 넣고, Deployments 에서 Redeploy 하세요.' + (bad.length ? ' 읽지 못한 것: ' + bad.join(' / ') : ''));
  // Vercel Edge 는 25초 안에 답을 시작해야 끊지 않는다 (FUNCTION_INVOCATION_TIMEOUT). 생각이 긴 모델은 구글이 첫 글자를 25초 넘게 안 보내므로,
  // 8초 안에 끝나지 않으면 먼저 200 으로 답을 열고 5초마다 '아직 연결돼 있음' 신호를 보내며 기다린다 (스트리밍: SSE 주석 줄, 아니면 공백 — 둘 다 받는 쪽이 무시한다)
  const tried = (request.headers.get('x-relay-tried') || '').split(',').map(s => s.trim()).filter(Boolean), entry = !tried.length;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  /** 한 바퀴: 열쇠를 차례로 (Vertex → AI Studio, 방금 막힌 것은 뒤로) → 다 막히면 아직 안 가 본 지역의 함수에 넘긴다(here 면 이 지역만) */
  const attempt = async (mdl, here) => {
    let payload = toGemini({ ...body, model: mdl }), last = '';
    const now = Date.now(), vx = list.filter(c => !c.studio), st = list.filter(c => c.studio), turn = a => { const k = Math.floor(Math.random() * (a.length || 1)); return [...a.slice(k), ...a.slice(0, k)]; };
    const stOk = (studioMissing.get(mdl) || 0) > now ? [] : st;
    const order = [...turn(vx), ...turn(stOk)].map((c, i) => ({ c, i, cool: (cooling.get(c.name) || 0) > now })).sort((x, y) => (x.cool - y.cool) || (x.i - y.i)).map(x => x.c);
    let thrown = 0, busy = 0;
    for (const cred of order) {
      let r;
      try {
        r = await callVertex(cred, mdl, payload);
        if (r.status === 400 && payload.generationConfig.thinkingConfig) {   // 이 모델이 그 추론 설정을 받지 않으면 빼고 한 번 더
          const why = await errorOf(r);
          if (/think/i.test(why)) { payload = { ...payload, generationConfig: { ...payload.generationConfig } }; delete payload.generationConfig.thinkingConfig; r = await callVertex(cred, mdl, payload); }
          else return fail(400, why);
        }
      } catch (e) { last = String(e && e.message || e); thrown++; continue; }
      if (r.ok) {
        cooling.delete(cred.name);
        const head = { ...CORS, 'Cache-Control': 'no-store', 'X-Relay-Region': region, 'X-Relay-Key': cred.name, 'X-Relay-Model': mdl };
        return body.stream ? new Response(streamOut(r, mdl), { status: 200, headers: { ...head, 'Content-Type': 'text/event-stream' } }) : new Response(jsonOut(r, mdl), { status: 200, headers: { ...head, 'Content-Type': 'application/json' } });
      }
      last = await errorOf(r);
      if (r.status === 429) cooling.set(cred.name, Date.now() + (/per.?day|daily|perday/i.test(last) ? 3600000 : 20000));   // 하루 한도가 찬 열쇠는 한 시간 뒤로 (계속 떠 있는 중계 — 내 PC 중계 — 에서 특히 듣는다)
      if (r.status === 503) busy++;
      if (r.status === 404 && cred.studio) { studioMissing.set(mdl, Date.now() + 600000); continue; }   // AI Studio 에 아직 없는 모델이면 그 키는 건너뛴다 (Vertex 전용 모델)
      if (r.status !== 429 && r.status !== 503) return fail(r.status, last);   // 키 · 요청이 잘못된 것은 다른 곳으로 넘겨도 소용없다
    }
    // 모든 열쇠가 구글 인증에서 막혔다 (429 가 아니다): 다른 지역으로 넘겨도 소용없으니 까닭을 그대로 알린다
    if (thrown === list.length) return fail(502, '구글 인증에 실패했어요. 서비스 계정 JSON 이 맞는지, 그 계정에 Vertex AI 사용자 권한이 있는지 확인하세요. (' + last + ')', 'auth_error');
    // 이 지역에서는 모든 키가 막혔다: 아직 안 가 본 지역의 함수에 넘긴다 (버티는 중의 다시 해 보기는 이 지역에서만 — 지역마다 함수를 또 부르지 않게)
    const next = here || ENV().RELAY_HOPS === '0' ? null : hop.regions.find(x => x !== region && !tried.includes(x));   // 내 PC 중계처럼 지역 함수가 없는 곳은 넘기지 않는다
    if (next) {
      try {
        const sib = await hop.send(url, next, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY, 'x-relay-tried': [...tried, region].join(','), ...(busy || request.headers.get('x-relay-busy') === '1' ? { 'x-relay-busy': '1' } : {}) }, body: JSON.stringify({ ...body, model: mdl }) });
        const head = new Headers(CORS); for (const k of ['content-type', 'x-relay-region', 'x-relay-key', 'x-relay-model']) { const v = sib.headers.get(k); if (v) head.set(k, v); } head.set('Cache-Control', 'no-store');
        return new Response(sib.body, { status: sib.status, headers: head });
      } catch (e) { last = last || String(e && e.message || e); }
    }
    // 503 은 한도가 아니라 구글 쪽 모델이 붐비는 것 — 키 · 지역을 다 돌아도 그대로면 그렇다고 알린다
    if (busy || (request.headers.get('x-relay-busy') === '1')) return fail(503, '구글 쪽 모델이 지금 붐벼요 (503 · overloaded). 모든 키 · 지역에서 같은 답이 왔어요. 잠시 뒤 다시 하거나 다른 모델(예: flash)로 바꿔 보세요. ' + last, 'overloaded');
    return fail(429, '모든 키 · 지역이 429 예요 (Every key in every region returned 429). ' + last, 'rate_limit_exceeded');
  };
  // Vercel Edge 는 25초 안에 답을 시작해야 끊지 않는다 (FUNCTION_INVOCATION_TIMEOUT). 생각이 긴 모델은 구글이 첫 글자를 25초 넘게 안 보내므로,
  // 8초 안에 끝나지 않으면 먼저 200 으로 답을 열고 5초마다 '아직 연결돼 있음' 신호를 보내며 기다린다 (스트리밍: SSE 주석 줄, 아니면 공백 — 둘 다 받는 쪽이 무시한다)
  const chained = request.headers.get('x-relay-chain') === '1';
  return keepAlive(async () => {
    let r = await attempt(model, false);
    if (!entry) return r;   // 다른 지역에서 넘겨받은 요청은 버티지 않는다 (처음 받은 함수가 버틴다)
    // 다른 중계로: 이 중계의 지역이 다 막혔으면, 다른 곳(예: Vercel ↔ Cloudflare ↔ Supabase)에 올린 중계의 지역들을 한 바퀴 더 (같은 계정 그대로, 나가는 곳만 바뀐다)
    const nextRelay = String(ENV().NEXT_RELAY || '').trim().replace(/\\/+$/, '').replace(/\\/chat\\/completions$/, '');
    if ((r.status === 429 || r.status === 503) && nextRelay && !chained) {
      try {
        const r2 = await fetch(nextRelay + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (String(ENV().NEXT_RELAY_KEY || '').trim() || KEY), 'x-relay-chain': '1' }, body: JSON.stringify(body) });
        if (r2.ok) { const head = new Headers(CORS); for (const k of ['content-type', 'x-relay-region', 'x-relay-key', 'x-relay-model']) { const v = r2.headers.get(k); if (v) head.set(k, v); } head.set('Cache-Control', 'no-store'); head.set('X-Relay-Via', 'next'); return new Response(r2.body, { status: 200, headers: head }); }
      } catch { /* 다른 중계에 닿지 못했다: 이 중계에서 버틴다 */ }
    }
    if (chained) return r;   // 넘겨받은 요청은 버티지 않는다 (넘긴 쪽이 버틴다)
    // 버티기: 구글 쪽이 붐비는 429 · 503 은 금방 풀리는 일이 많다. 연결을 열어 둔 채 잠깐씩 쉬며 이 지역의 열쇠를 다시 돌린다
    const t0 = Date.now(), budget = Math.max(0, Math.min(240, Number(ENV().WAIT_SEC ?? 60) || 0)) * 1000; let delay = 3000, rounds = 0;
    while ((r.status === 429 || r.status === 503) && Date.now() - t0 + delay <= budget) {
      await sleep(delay * (0.8 + Math.random() * 0.4)); delay = Math.min(delay * 2, 20000); rounds++;
      r = await attempt(model, true);
    }
    // 그래도 막히면: 정해 둔 대신 쓸 모델로 한 번 (가벼운 모델은 대개 덜 붐빈다)
    const alt = String(ENV().FALLBACK_MODEL || '').trim().replace(/^(models\\/|google\\/)/, '');
    if ((r.status === 429 || r.status === 503) && alt && alt !== model) { const r2 = await attempt(alt, false); if (r2.ok) return r2; }
    if ((r.status === 429 || r.status === 503) && rounds) return fail(r.status, \`\${Math.round((Date.now() - t0) / 1000)}초 동안 \${rounds + 1}번 돌려 봤지만 모든 키 · 지역이 막혔어요. 잠시 뒤 다시 하거나, 다른 프로젝트 키(API_2 …) · AI Studio 키(STUDIO_1 …)를 더 넣거나, FALLBACK_MODEL 을 정해 두세요.\`, r.status === 503 ? 'overloaded' : 'rate_limit_exceeded');
    return r;
  }, !!body.stream, region);
}

// ════════ Supabase 입구 (이 위는 relay/vercel/lib/openai.js 와 같다 — relay/check-copies.mjs --fix 가 붙여 만든다) ════════
// DreamLand 중계 — Supabase Edge Function 판 (무료 · 카드 없이 · 함수 하나로 여러 지역)
// Supabase 는 요청마다 어느 지역에서 돌릴지 고를 수 있다 (x-region 머리말). 한 지역이 429 면 다음 지역에서 다시 돌린다.
//   주소 (실리태번 · 마리나라 · 드림랜드 Custom):  https://<프로젝트>.supabase.co/functions/v1/<함수 이름>/v1     API 키 = RELAY_KEY
//   비밀(Edge Function Secrets): RELAY_KEY(필수) · API_1 … · STUDIO_1 … · WAIT_SEC · FALLBACK_MODEL · MODELS · VERTEX_LOCATION · HOP_REGIONS
//   함수 Details 에서 "Verify JWT with legacy secret"(예전 이름 Enforce JWT Verification)을 꺼야 한다 — 프로그램은 Supabase 토큰이 아니라 RELAY_KEY 를 보낸다
//   드림랜드 Vertex 연결(키를 드림랜드가 붙여 보냄):  https://<프로젝트>.supabase.co/functions/v1/<함수 이름>/<지역>/<RELAY_KEY>  — 지역마다 하나씩 적으면 429 때 다음 지역으로
const SB_REGIONS = ['us-east-1', 'us-west-2', 'us-west-1', 'ca-central-1', 'eu-west-2', 'eu-central-1', 'eu-west-1', 'eu-west-3', 'sa-east-1', 'ap-southeast-2', 'ap-south-1', 'ap-southeast-1', 'ap-northeast-1'];
const SB_CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const sbJson = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...SB_CORS, 'Content-Type': 'application/json' } });
async function sbSame(a, b) {
  const e = new TextEncoder(), [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', e.encode(s))));
  const u = new Uint8Array(x), v = new Uint8Array(y); let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i]; return d === 0;
}
Deno.serve(async req => {
  try { return await handle(req); }
  catch (e) { return sbJson(500, { error: { message: '중계 안에서 오류가 났어요: ' + String(e && e.message || e) } }); }
});
async function handle(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: SB_CORS });
  const E = globalThis.__relayEnv = Deno.env.toObject();   // Supabase 는 환경 변수에 쓸 수 없다 — 중계 코드가 이것을 읽는다
  const url = new URL(req.url); let parts = url.pathname.split('/').filter(Boolean);
  const sp = new URLSearchParams(url.search); sp.delete('forceFunctionRegion'); const search = sp.toString() ? '?' + sp : '';   // 지역을 고르려고 붙인 것은 구글에 넘기지 않는다 (400 Unknown name)
  if (parts[0] === 'functions' && parts[1] === 'v1') parts = parts.slice(2);
  const fname = parts.shift() || 'relay', base = String(Deno.env.get('SUPABASE_URL') || url.origin).replace(/\\/+$/, ''), self = \`\${base}/functions/v1/\${fname}\`;
  const regions = (l => l.length ? l : SB_REGIONS)(String(E.HOP_REGIONS || '').split(/[\\s,]+/).filter(r => SB_REGIONS.includes(r) || /^[a-z]{2}-[a-z]+-\\d$/.test(r)));
  const at = req.headers.get('x-relay-at') || '', here = at || Deno.env.get('SB_REGION') || 'edge';
  if (parts[0] === 'health') return sbJson(200, { ok: true, key: !!String(E.RELAY_KEY || '').trim(), region: Deno.env.get('SB_REGION') || '', regions, googleKeys: keyCount(), studioKeys: studioCount(), unreadable: bad.slice() });
  const toRegion = (region, path, init) => fetch(\`\${self}\${path}\${path.includes('?') ? '&' : '?'}forceFunctionRegion=\${region}\`, { ...init, headers: { ...Object.fromEntries(new Headers(init.headers || {})), 'x-region': region, 'x-relay-at': region } });
  // 처음 받은 곳(보통 내게 가까운 서울 · 도쿄)에서 바로 구글로 보내지 않는다: 주소에 지역이 있으면 그 지역, 없으면 첫 지역에서 시작한다
  const isRegion = r => SB_REGIONS.includes(r) || /^[a-z]{2}-[a-z]+-\\d$/.test(r);
  if (!at) {
    const pinned = isRegion(parts[0]) ? parts[0] : '', rest = '/' + (pinned ? parts.slice(1) : parts).join('/') + search;
    return toRegion(pinned || regions[0], rest, { method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer() }).then(r => new Response(r.body, { status: r.status, headers: r.headers }));
  }
  hop.regions = regions;
  hop.send = (_u, next, init) => toRegion(next, '/v1/chat/completions', init);
  const KEY = String(E.RELAY_KEY || '').trim();
  const oa = i => parts[i] === 'v1' && (parts[i + 1] === 'models' || (parts[i + 1] === 'chat' && parts[i + 2] === 'completions'));
  if (oa(0)) return openai(req, here, parts, url, false);
  if (KEY && parts.length > 1 && oa(1) && (await sbSame(parts[0], KEY))) return openai(req, here, parts.slice(1), url, true);
  // Vertex 그대로 넘기기 (드림랜드): /<RELAY_KEY>/v1/projects/… — 키는 드림랜드가 붙여 보낸 것을 그대로 전달한다
  if (!KEY) return sbJson(500, { error: 'RELAY_KEY is not set on this function.' });
  if (!parts.length || !(await sbSame(parts[0], KEY))) return sbJson(403, { error: 'forbidden' });
  const rest = '/' + parts.slice(1).join('/');
  if (!/^\\/v1(beta1)?\\/(projects|publishers)\\//.test(rest)) return sbJson(404, { error: 'Use /v1/chat/completions (OpenAI-compatible) or a Vertex AI path.' });
  const loc = (rest.match(/\\/locations\\/([a-z0-9-]+)\\//) || [])[1] || 'global', host = loc === 'global' ? 'https://aiplatform.googleapis.com' : \`https://\${loc}-aiplatform.googleapis.com\`;
  const headers = new Headers(); for (const k of ['authorization', 'x-goog-api-key', 'x-goog-user-project', 'content-type', 'accept']) { const v = req.headers.get(k); if (v) headers.set(k, v); }
  let up; try { up = await fetch(host + rest + search, { method: req.method, headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer() }); }
  catch (e) { return sbJson(502, { error: 'relay could not reach Vertex AI: ' + (e && e.message || e) }); }
  const out = new Headers(SB_CORS); out.set('Content-Type', up.headers.get('content-type') || 'application/octet-stream'); out.set('Cache-Control', 'no-store'); out.set('X-Relay-Region', here);
  return new Response(up.body, { status: up.status, headers: out });
}
`,L=h(),R=/\.(workers\.dev|vercel\.app|supabase\.co)$/i,z=/^([a-z]{3}\d|enam|wnam|weur|eeur|sam|oc|apac(-ne|-se)?|afr|me|[a-z]{2}-[a-z]+-\d)$/,B={vc:[`iad1`,`pdx1`,`cle1`,`sfo1`,`fra1`,`lhr1`],cf:[`enam`,`wnam`,`weur`,`eeur`,`sam`,`oc`,`apac`],sb:[`us-east-1`,`us-west-2`,`us-west-1`,`ca-central-1`,`eu-west-2`,`eu-central-1`,`eu-west-1`,`eu-west-3`,`sa-east-1`,`ap-southeast-2`,`ap-south-1`,`ap-southeast-1`,`ap-northeast-1`]},V={vc:`https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fgeminibug2026%2FDreamLand%2Ftree%2Fmain%2Frelay%2Fvercel&project-name=dreamland-relay&repository-name=dreamland-relay&env=RELAY_KEY&envDescription=DreamLand%20relay%20password`,cf:`https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fgeminibug2026%2FDreamLand%2Ftree%2Fmain%2Frelay%2Fcloudflare`,sb:`https://supabase.com/dashboard/projects`},H={vc:`https://dreamland-relay.vercel.app`,cf:`https://dreamland-relay.myname.workers.dev`,sb:`https://abcd.supabase.co/functions/v1/relay`},U=e=>/\.vercel\.app/i.test(e)?`vc`:/\.workers\.dev/i.test(e)?`cf`:/\.supabase\.co/i.test(e)?`sb`:null,W=()=>Array.from(crypto.getRandomValues(new Uint8Array(18)),e=>`abcdefghijkmnpqrstuvwxyz23456789`[e%32]).join(``),G=e=>{let t=[],n=``;for(let r of String(e||``).split(/[\s,]+/).filter(Boolean)){let e;try{e=new URL(r)}catch{continue}if(e.protocol!==`https:`||!R.test(e.hostname))continue;let i=e.pathname.split(`/`).filter(Boolean),a=i.pop()||``;i.length&&z.test(i[i.length-1])&&i.pop();let o=e.origin+(i.length?`/`+i.join(`/`):``);t.includes(o)||t.push(o),n||=a}return[t,n]},K=async e=>await(await fetch(e+`/health`,{cache:`no-store`})).json();function q({n:e,children:t,act:n}){return(0,L.jsxs)(`li`,{className:`rl-step`,children:[(0,L.jsx)(`span`,{className:`rl-n`,children:e}),(0,L.jsxs)(`div`,{className:`rl-step-b`,children:[(0,L.jsx)(`p`,{children:t}),n?(0,L.jsx)(`div`,{className:`rl-act`,children:n}):null]})]})}function J({c:t,onSave:n,close:r}){let[i,a]=G(t.baseUrl),[o,s]=(0,P.useState)(U(i[0]||``)||`vc`),[c,l]=(0,P.useState)(i.join(` `)),[u,d]=(0,P.useState)(a||W()),[f,p]=(0,P.useState)(null),[m,h]=(0,P.useState)(!1),v=c.split(/[\s,]+/).map(e=>e.trim().replace(/\/+$/,``)).filter(Boolean),y=async(t,n)=>{try{await navigator.clipboard.writeText(t),E(n,`ok`)}catch{E(e(`conns.cf.copyFail`),`err`)}},b=(t,n,r=!1)=>(0,L.jsxs)(`a`,{className:`btn primary sm`,href:n,target:`_blank`,rel:`noreferrer`,onClick:()=>{r&&y(u,e(`conns.cf.keyCopied`))},children:[(0,L.jsx)(`span`,{children:t}),(0,L.jsx)(D,{name:`link`,size:14})]}),S=(0,L.jsx)(g,{label:e(`conns.relay.copyKey`),ic:`copy`,cls:`ghost sm`,onClick:()=>void y(u,e(`conns.cf.keyCopied`))}),C=async()=>{let e=u.trim(),t=[];for(let n of v){let r=U(n),i=r===`vc`?B.vc:null;if(r===`cf`||r===`sb`)try{let e=await K(n);Array.isArray(e.regions)&&e.regions.length?i=e.regions:r===`sb`&&(i=B.sb)}catch{i=r===`sb`?B.sb:null}if(i)for(let r of i)t.push(`${n}/${r}/${e}`);else t.push(`${n}/${e}`)}return t},w=async()=>{let t=v[0];if(!t||!/^https:\/\//i.test(t))return p({ok:!1,text:e(`conns.cf.addrBad`)});h(!0),p({ok:!0,text:e(`conns.cf.testing`)});try{let n=await K(t);if(!n.ok)throw Error(`?`);if(!n.key)return p({ok:!1,text:e(`conns.cf.testNoKey`)});let r=(await C()).length;p({ok:!0,text:e(`conns.relay.testOk`,{n:r})})}catch(t){p({ok:!1,text:e(`conns.cf.testFail`,{err:t instanceof Error?t.message:String(t)})})}finally{h(!1)}},T=async e=>{for(let n of[`apiKey`,`serviceAccount`]){let r=t[n];if(!r||!x.is(r))continue;let i=x.items[t.id]?.[n]?.hosts||[],a=[...new Set([...e?i:i.filter(e=>!R.test(e)),...e||[]])];if(a.join()===i.join())continue;let o=await x.reveal(t.id,n);t[n]=await x.put(t.id,n,o,a,t.name)}},O=async()=>{if(!v.length||v.some(e=>!/^https:\/\//i.test(e)||!U(e))||!u.trim())return p({ok:!1,text:e(`conns.cf.addrBad`)});h(!0);try{try{await T(v.map(e=>new URL(e).hostname))}catch{return p({ok:!1,text:e(`conns.cf.rekey`)})}let i=await C();t.baseUrl=i.join(` `),n(),E(e(i.length>1?`conns.cf.appliedMany`:`conns.cf.applied`,{n:i.length}),`ok`),r()}finally{h(!1)}},k=async()=>{try{await T(null)}catch{}t.baseUrl=``,n(),E(e(`conns.cf.removed`),`ok`),r()},A={vc:(0,L.jsxs)(L.Fragment,{children:[(0,L.jsx)(q,{n:1,act:b(e(`conns.relay.deploy`),V.vc,!0),children:e(`conns.relay.vc1`)}),(0,L.jsx)(q,{n:2,children:e(`conns.relay.vc2`)}),(0,L.jsx)(q,{n:3,children:e(`conns.relay.vc3`)})]}),cf:(0,L.jsxs)(L.Fragment,{children:[(0,L.jsx)(q,{n:1,act:b(e(`conns.relay.deploy`),V.cf),children:e(`conns.relay.cf1`)}),(0,L.jsx)(q,{n:2,act:S,children:e(`conns.relay.cf2`)}),(0,L.jsx)(q,{n:3,children:e(`conns.relay.cf3`)})]}),sb:(0,L.jsxs)(L.Fragment,{children:[(0,L.jsx)(q,{n:1,act:b(e(`conns.relay.openSb`),V.sb),children:e(`conns.relay.sb1`)}),(0,L.jsx)(q,{n:2,act:(0,L.jsx)(g,{label:e(`conns.relay.copyCode`),ic:`copy`,cls:`ghost sm`,onClick:()=>void y(I,e(`conns.relay.codeCopied`))}),children:e(`conns.relay.sb2`)}),(0,L.jsx)(q,{n:3,children:e(`conns.relay.sb3`)}),(0,L.jsx)(q,{n:4,act:S,children:e(`conns.relay.sb4`)}),(0,L.jsx)(q,{n:5,children:e(`conns.relay.sb5`)})]})};return(0,L.jsxs)(`div`,{className:`rl`,children:[(0,L.jsx)(`p`,{className:`rl-lead`,children:e(`conns.relay.lead`)}),(0,L.jsx)(`div`,{className:`rl-kinds`,role:`tablist`,"aria-label":e(`conns.relay.pick`),children:[`vc`,`cf`,`sb`].map(t=>(0,L.jsxs)(`button`,{type:`button`,role:`tab`,"aria-selected":o===t,className:`rl-kind`+(o===t?` on`:``),onClick:()=>s(t),children:[(0,L.jsx)(`b`,{children:e(`conns.cf.kind.`+t)}),(0,L.jsx)(`span`,{children:e(`conns.relay.where.`+t)})]},t))}),(0,L.jsx)(`ol`,{className:`rl-steps`,children:A[o]}),o===`cf`?(0,L.jsxs)(`details`,{className:`rl-more`,children:[(0,L.jsx)(`summary`,{children:e(`conns.relay.cfOld`)}),(0,L.jsx)(`ol`,{className:`rl-old`,children:[`s1`,`s2`,`s3`,`s4`,`s5`].map(t=>(0,L.jsx)(`li`,{children:e(`conns.cf.`+t)},t))}),(0,L.jsx)(g,{label:e(`conns.cf.copyCode`),ic:`copy`,cls:`ghost sm`,onClick:()=>void y(F,e(`conns.cf.codeCopied`))})]}):null,(0,L.jsxs)(`div`,{className:`rl-fields`,children:[(0,L.jsxs)(`label`,{className:`rl-field`,children:[(0,L.jsx)(`span`,{children:e(`conns.cf.key`)}),(0,L.jsxs)(`div`,{className:`rl-inrow`,children:[(0,L.jsx)(`input`,{className:`inp mono`,value:u,spellCheck:!1,autoComplete:`off`,onChange:e=>d(e.target.value.replace(/[^\w-]/g,``))}),(0,L.jsx)(_,{ic:`copy`,title:e(`conns.cf.copy`),onClick:()=>void y(u,e(`conns.cf.keyCopied`))}),(0,L.jsx)(_,{ic:`refresh`,title:e(`conns.cf.keyMake`),onClick:()=>d(W())})]}),(0,L.jsx)(`small`,{children:e(`conns.relay.keyHint`)})]}),(0,L.jsxs)(`label`,{className:`rl-field`,children:[(0,L.jsx)(`span`,{children:e(`conns.cf.addr`)}),(0,L.jsxs)(`div`,{className:`rl-inrow`,children:[(0,L.jsx)(`input`,{className:`inp`,value:c,placeholder:H[o],spellCheck:!1,autoComplete:`off`,inputMode:`url`,onChange:e=>{l(e.target.value),p(null)}}),(0,L.jsx)(g,{label:e(`conns.cf.test`),ic:`play`,cls:`ghost sm`,onClick:()=>void w()})]}),(0,L.jsx)(`small`,{children:e(`conns.relay.addrHint`)})]}),f?(0,L.jsxs)(`p`,{className:`rl-out `+(f.ok?`ok`:`bad`),role:`status`,children:[(0,L.jsx)(D,{name:f.ok?`check`:`x`,size:14}),(0,L.jsx)(`span`,{children:f.text})]}):null]}),(0,L.jsxs)(`div`,{className:`rl-foot`,children:[(0,L.jsx)(g,{label:e(m?`conns.cf.testing`:`conns.cf.apply`),ic:`check`,cls:`primary`,onClick:()=>{m||O()}}),i.length?(0,L.jsx)(g,{label:e(`conns.cf.remove`),ic:`x`,cls:`ghost`,onClick:()=>void k()}):null]}),(0,L.jsxs)(`details`,{className:`rl-more`,children:[(0,L.jsx)(`summary`,{children:e(`conns.relay.know`)}),(0,L.jsxs)(`ul`,{className:`rl-notes`,children:[(0,L.jsx)(`li`,{children:e(`conns.relay.know1`)}),(0,L.jsx)(`li`,{children:e(`conns.relay.know2`)}),(0,L.jsx)(`li`,{children:e(`conns.relay.know3`)})]})]})]})}function ee(t,n){let r=y({title:e(`conns.cf.title`),wide:!0,body:(0,L.jsx)(J,{c:t,onSave:n,close:()=>r.close()})})}var te=[`global`,`us-central1`,`us-east5`,`europe-west4`,`europe-west1`,`asia-northeast1`,`asia-southeast1`],Y={name:`conns`,Component:se},X=[`주요`,`클라우드`,`모음 서비스`,`내 컴퓨터`,`기타`,`음성`],Z={주요:`conns.group.main`,클라우드:`conns.group.cloud`,"모음 서비스":`conns.group.aggregator`,"내 컴퓨터":`conns.group.local`,기타:`conns.group.other`,음성:`conns.group.voice`},ne=t=>Z[t]?e(Z[t]):t,re=e=>x.is(e.apiKey)?x.tail(e.id,`apiKey`):String(e.apiKey||``).length>8?String(e.apiKey).slice(-4):``,Q=t=>t?e(`conns.where.server`):s.on?e(`conns.where.encrypted`):e(`conns.where.browser`);function $({c:t,def:n,api:r}){let{Secrets:i,Vault:a}=d,o=(0,P.useRef)(null),s=!!t.apiKey,c=i.is(t.apiKey),l=async()=>{let a=o.current?.value.trim();if(a)try{if(i.on){let r=i.hostsFor(t,n.base||``);if(!r.length)return E(e(`conns.key.needUrl`),`err`);t.apiKey=await i.put(t.id,`apiKey`,a,r,t.name)}else t.apiKey=a;await r.save(),E(e(`conns.key.saved`),`ok`),r.refresh()}catch(e){E(A(e),`err`)}},u=(0,P.useRef)(l);(0,P.useLayoutEffect)(()=>{u.current=l}),(0,P.useEffect)(()=>{let e=o.current,t=()=>void u.current();return e?.addEventListener(`change`,t),()=>e?.removeEventListener(`change`,t)},[]);let f=c?e(`conns.key.whereServer`,{hosts:(i.items[t.id]?.apiKey?.hosts||[]).join(`, `)||e(`conns.key.noHost`)}):i.ok?e(`conns.key.whereMoving`):a.on?e(`conns.key.whereEncrypted`):e(`conns.key.whereBrowser`);return(0,L.jsxs)(`div`,{className:`field key-field`,children:[(0,L.jsx)(`span`,{className:`field-label`,children:n.kind===`vertex`?e(`conns.key.labelVertex`):n.keyless?e(`conns.key.labelOptional`):e(`conns.key.label`)}),s?(0,L.jsxs)(`div`,{className:`key-state`,children:[(0,L.jsx)(D,{name:`lock`,size:15}),(0,L.jsx)(`b`,{children:e(`conns.key.savedBadge`)}),(0,L.jsx)(`code`,{children:`••••••••`+(re(t)||``)}),(0,L.jsx)(`span`,{className:`key-where`,children:Q(c)}),(0,L.jsx)(g,{label:e(`conns.key.clear`),cls:`ghost`,onClick:async()=>{await T(e(`conns.key.clearConfirm`),e(`conns.key.clear`),!0)&&(c&&await i.del(t.id,`apiKey`),t.apiKey=``,await r.save(),r.refresh())}})]}):null,(0,L.jsx)(`input`,{className:`inp`,ref:o,type:`password`,autoComplete:`off`,spellCheck:!1,placeholder:e(s?`conns.key.replacePh`:`conns.key.pastePh`),onKeyDown:e=>{e.key===`Enter`&&(e.preventDefault(),l())}}),(0,L.jsx)(`small`,{className:`hint`,children:e(`conns.key.hint`,{where:f})})]})}function ie({c:t,api:n}){let{Secrets:r,pickFiles:i}=d,a=(0,P.useRef)(null),o=!!t.serviceAccount,s=r.is(t.serviceAccount),c=s?t.saEmail:(()=>{try{return JSON.parse(t.serviceAccount||``).client_email}catch{return o?e(`conns.sa.badFormat`):``}})(),l=async i=>{try{let a=C(i);t.project=a.project_id||t.project||``,t.saEmail=a.client_email||``,t.saProject=a.project_id||``,t.serviceAccount=r.on?await r.put(t.id,`serviceAccount`,JSON.stringify(a),[`googleapis.com`],t.saEmail):JSON.stringify(a),await n.save(),E(e(`conns.sa.saved`,{email:a.client_email}),`ok`),n.refresh()}catch(e){E(A(e),`err`)}},u=(0,P.useRef)(l);return(0,P.useLayoutEffect)(()=>{u.current=l}),(0,P.useEffect)(()=>{let e=a.current,t=()=>{e?.value.trim()&&u.current(e.value)};return e?.addEventListener(`change`,t),()=>e?.removeEventListener(`change`,t)},[]),(0,L.jsxs)(`div`,{className:`col key-field`,children:[o?(0,L.jsxs)(`div`,{className:`key-state`,children:[(0,L.jsx)(D,{name:`lock`,size:15}),(0,L.jsx)(`b`,{children:e(`conns.key.savedBadge`)}),(0,L.jsx)(`code`,{children:c||e(`conns.sa.account`)}),(0,L.jsx)(`span`,{className:`key-where`,children:Q(s)}),(0,L.jsx)(g,{label:e(`conns.sa.clear`),cls:`ghost`,onClick:async()=>{await T(e(`conns.sa.clearConfirm`),e(`conns.key.clear`),!0)&&(s&&await r.del(t.id,`serviceAccount`),t.serviceAccount=``,t.saEmail=``,t.saProject=``,await n.save(),n.refresh())}})]}):null,(0,L.jsx)(`div`,{className:`row wrap`,children:(0,L.jsx)(g,{label:e(o?`conns.sa.replaceFile`:`conns.sa.importFile`),ic:`import`,onClick:async()=>{let[e]=await i({accept:`.json,application/json`});e&&l(await e.text())}})}),(0,L.jsxs)(`label`,{className:`field`,children:[(0,L.jsx)(`span`,{className:`field-label`,children:e(`conns.sa.label`)}),(0,L.jsx)(`textarea`,{className:`inp`,ref:a,rows:3,spellCheck:!1,autoComplete:`off`,placeholder:o?e(`conns.sa.replacePh`):`{ "type": "service_account", "project_id": "…", "private_key": "…", "client_email": "…" }`})]}),(0,L.jsx)(`small`,{className:`hint`,children:e(`conns.sa.hint`)})]})}function ae({c:n,api:r}){let i=p(n),a=i.filter(e=>e.provider===n.provider),o=async()=>{let i=a.length+2,o={...structuredClone(n),id:O(),name:e(`conns.rot.name`,{name:n.name.replace(/ · .*$/,``),n:i}),apiKey:``,serviceAccount:``,project:``,fallback:n.fallback||``};for(let e of[`saEmail`,`saProject`,`sec`,`saved`,`mark`])delete o[e];await t.save(`conns`,o,!0),n.fallback=o.id,await t.save(`conns`,n,!0),E(e(`conns.rot.added`),`ok`),r.reselect(o.id)};return(0,L.jsxs)(`section`,{className:`rc-conn fx-frame`,children:[(0,L.jsx)(`h4`,{className:`fx-head`,children:(0,L.jsx)(`span`,{className:`fx-lbl kr ink`,children:e(`conns.rot.title`)})}),(0,L.jsx)(`p`,{className:`hint`,children:e(`conns.rot.desc`)}),i.length?(0,L.jsxs)(`p`,{className:`hint`,children:[(0,L.jsx)(`b`,{children:e(`conns.rot.line`)}),` `,[n,...i].map(e=>e.name).join(` → `)]}):null,(0,L.jsx)(`div`,{className:`row wrap`,children:(0,L.jsx)(g,{label:e(`conns.rot.add`),ic:`plus`,cls:`ghost`,onClick:()=>void o()})})]})}function oe({c:i,api:s}){let{Secrets:c,uid:l}=d,{PROVIDERS:f,listModels:p,streamChat:h}=m,{TEXT_PROVIDER_KINDS:v,tplList:y,instructName:x}=a,C=S(),w=(0,P.useRef)(!0),O=f[i.provider]||f.custom,[k,j]=(0,P.useState)(null),[M,F]=(0,P.useState)(O.models),[I,R]=(0,P.useState)(i.model||``),[z,B]=(0,P.useState)({text:``,cls:``}),V=n(()=>{s.save(),s.redraw()},300),H=async t=>{try{let n=await p(i);if(!n.length)throw Error(e(`conns.models.empty`));if(!w.current)return;j(n),F([...new Set([...n,...O.models])]),t||E(b(`conns.models.loaded`,n.length),`ok`)}catch(e){t||E(A(e),`err`)}};(0,P.useLayoutEffect)(()=>{!t.settings.activeConn&&O.kind!==`tts`&&(t.set({activeConn:i.id}),C()),i.provider===`vertexai`&&!i.region&&(i.region=`global`),i.instruct&&i.instruct!==`plain`&&i.instruct!==`custom`&&(i.instruct=x(i.instruct))},[]),(0,P.useEffect)(()=>(w.current=!0,O.kind!==`mock`&&O.kind!==`tts`&&(i.apiKey||i.serviceAccount||O.keyless)&&(i.baseUrl||O.base||O.kind===`vertex`)&&H(!0),()=>{w.current=!1}),[]);let U=i.id===t.settings.activeConn,W=v.includes(O.kind),G=e=>y(e).map(e=>[e.name,e.name]),K=async()=>{B({text:e(`conns.test.sending`),cls:``});try{let t=await h(i,{stream:!1,maxTokens:64},[{role:`user`,content:`Say "hello" in one word.`}]);w.current&&B({text:e(`conns.test.reply`,{text:t.text.trim()||e(`conns.test.emptyReply`)}),cls:` ok`})}catch(e){w.current&&B({text:A(e),cls:` err`})}};return(0,L.jsxs)(`div`,{className:`editor`,children:[(0,L.jsxs)(`header`,{className:`editor-head`,children:[(0,L.jsx)(`h2`,{children:i.name}),(0,L.jsxs)(`div`,{className:`row`,children:[O.kind===`tts`?(0,L.jsx)(`em`,{className:`badge`,children:e(`conns.group.voice`)}):U?(0,L.jsx)(`em`,{className:`badge on`,children:e(`conns.inUse`)}):(0,L.jsx)(g,{label:e(`conns.use`),ic:`check`,cls:`primary`,onClick:()=>{t.set({activeConn:i.id}),s.refresh()}}),(0,L.jsx)(_,{ic:`copy`,title:e(`common.duplicate`),onClick:async()=>{await t.save(`conns`,{...structuredClone(i),id:l(),name:i.name+e(`conns.copySuffix`),apiKey:c.is(i.apiKey)?``:i.apiKey,serviceAccount:c.is(i.serviceAccount)?``:i.serviceAccount},!0),(c.is(i.apiKey)||c.is(i.serviceAccount))&&E(e(`conns.copyNoKey`)),s.refresh()}}),(0,L.jsx)(_,{ic:`trash`,title:e(`common.delete`),onClick:async()=>{await T(e(`conns.deleteConfirm`,{name:i.name}),e(`common.delete`),!0)&&(await t.remove(`conns`,i.id),U&&t.set({activeConn:o()[0]?.id||``}),s.refresh())}})]})]}),(0,L.jsxs)(`div`,{className:`form`,children:[(0,L.jsxs)(`label`,{className:`field half`,children:[(0,L.jsx)(`span`,{className:`field-label`,children:e(`common.name`)}),(0,L.jsx)(`input`,{className:`inp`,defaultValue:i.name,onChange:e=>{i.name=e.target.value,V()}})]}),(0,L.jsxs)(`label`,{className:`field half`,children:[(0,L.jsx)(`span`,{className:`field-label`,children:e(`conns.provider`)}),(0,L.jsx)(`select`,{className:`inp`,defaultValue:i.provider,onChange:async t=>{i.provider=t.target.value,i.baseUrl=``,i.model=f[i.provider].kind===`mock`?`echo`:``,(!i.name||i.name===`새 연결`||i.name===e(`core.newConn`)||Object.values(f).some(e=>e.name===i.name))&&(i.name=f[i.provider].name),await s.save(),s.refresh()},children:X.map(e=>(0,L.jsx)(`optgroup`,{label:ne(e),children:Object.entries(f).filter(([,t])=>t.group===e).map(([e,t])=>(0,L.jsx)(`option`,{value:e,children:t.name},e))},e))})]})]}),O.kind===`tts`?(0,L.jsx)(r,{c:i,api:s,keyField:(0,L.jsx)($,{c:i,def:O,api:s})}):(0,L.jsxs)(L.Fragment,{children:[O.note&&(0,L.jsx)(`p`,{className:`hint`,children:O.note}),O.kind!==`mock`&&(0,L.jsx)(u,{obj:i,defs:[{k:`baseUrl`,label:e(`conns.url`),ph:O.base||O.ph||`https://…/v1`,hint:O.base?e(`conns.urlHint`):e(`conns.urlRequired`)}],onChange:V}),(0,L.jsx)($,{c:i,def:O,api:s}),O.kind===`vertex`&&(0,L.jsxs)(`div`,{className:`card sa-box`,children:[(0,L.jsx)(`h3`,{className:`form-sec`,children:e(`conns.sa.section`)}),(0,L.jsx)(`p`,{className:`hint`,children:e(`conns.sa.sectionHint`)}),(0,L.jsx)(ie,{c:i,api:s}),(0,L.jsxs)(`div`,{className:`row cf-row`,children:[(0,L.jsx)(g,{label:/\.(workers\.dev|vercel\.app|supabase\.co)\//i.test(i.baseUrl||``)?e(`conns.cf.openOn`):e(`conns.cf.open`),ic:`sparkle`,cls:`ghost`,onClick:()=>ee(i,V)}),(0,L.jsx)(`small`,{className:`hint`,children:e(`conns.cf.openHint`)})]}),(0,L.jsx)(u,{obj:i,defs:[{k:`region`,label:e(`conns.region`),type:`select`,opts:[`global`,`us-central1`,`us-east5`,`us-east4`,`us-west1`,`europe-west1`,`europe-west4`,`asia-northeast1`,`asia-northeast3`,`asia-southeast1`],half:!0},{k:`project`,label:e(`conns.project`),half:!0,ph:e(`conns.projectPh`)}],onChange:V}),(0,L.jsx)(u,{obj:i,defs:[{k:`regions`,label:e(`conns.regions`),ph:`us-central1, europe-west4, asia-northeast1`,hint:e(`conns.regionsHint`)},{el:(0,L.jsxs)(`div`,{className:`row wrap`,children:[(0,L.jsx)(g,{label:e(`conns.regionsPick`),ic:`plus`,cls:`ghost sm`,onClick:()=>{i.regions=te.filter(e=>e!==(i.region||`global`)).join(`, `),V(),C()}}),i.regions?(0,L.jsx)(g,{label:e(`conns.regionsClear`),cls:`ghost sm`,onClick:()=>{i.regions=``,V(),C()}}):null]})}],onChange:V})]}),(0,L.jsxs)(`div`,{className:`field`,children:[(0,L.jsx)(`span`,{className:`field-label`,children:e(`conns.model`)}),(0,L.jsxs)(`div`,{className:`row`,children:[(0,L.jsx)(`input`,{className:`inp`,list:`models-`+i.id,value:I,placeholder:O.kind===`azure`?e(`conns.deployName`):e(`conns.modelId`),autoComplete:`off`,spellCheck:!1,onChange:e=>{R(e.target.value),i.model=e.target.value.trim(),V()}}),(0,L.jsx)(`datalist`,{id:`models-`+i.id,children:(k||O.models).map(e=>(0,L.jsx)(`option`,{value:e},e))}),(0,L.jsx)(g,{label:e(`conns.models.load`),ic:`refresh`,cls:`ghost`,onClick:()=>void H(!1)})]}),(0,L.jsx)(`div`,{className:`model-chips`,children:M.slice(0,24).map(e=>(0,L.jsx)(`button`,{className:`chip`+(i.model===e?` on`:``),onClick:()=>{i.model=e,R(e),V()},children:e},e))})]}),O.kind!==`mock`&&(0,L.jsxs)(`details`,{className:`adv`,children:[(0,L.jsxs)(`summary`,{children:[(0,L.jsx)(D,{name:`sliders`,size:15}),e(`conns.adv.section`)]}),(0,L.jsx)(u,{obj:i,defs:[{k:`proxy`,label:e(`conns.adv.proxy`),type:`check`,hint:e(`conns.adv.proxyHint`)},{k:`via`,label:e(`conns.adv.via`),ph:`http://127.0.0.1:7890`,hint:e(`conns.adv.viaHint`)},O.kind!==`tts`&&{section:e(`conns.adv.retrySec`)},O.kind!==`tts`&&{k:`retry429`,label:e(`conns.adv.retry429`),type:`num`,min:0,max:5,step:1,half:!0,ph:`0`,nullable:!0,hint:e(`conns.adv.retry429Hint`)},O.kind!==`tts`&&{k:`retryWait`,label:e(`conns.adv.retryWait`),type:`num`,min:.5,max:30,step:.5,half:!0,ph:`2`,nullable:!0,hint:e(`conns.adv.retryWaitHint`)},O.kind!==`tts`&&{el:(0,L.jsxs)(`p`,{className:`hint retry-warn`,children:[(0,L.jsx)(`b`,{children:e(`conns.adv.retryRec`)}),` `,e(`conns.adv.retryWarn`)]})},O.kind===`anthropic`&&{k:`cache`,label:e(`conns.adv.cache`),type:`check`,hint:e(`conns.adv.cacheHint`)},(O.kind===`openai`||O.kind===`azure`)&&{k:`postProcess`,label:e(`conns.adv.postProcess`),type:`select`,opts:[[`none`,e(`common.none`)],[`merge`,e(`conns.adv.ppMerge`)],[`semi`,e(`conns.adv.ppSemi`)],[`strict`,e(`conns.adv.ppStrict`)],[`single`,e(`conns.adv.ppSingle`)]],hint:e(`conns.adv.postProcessHint`)},W&&{k:`instruct`,label:e(`conns.adv.instruct`),type:`select`,half:!0,opts:[[``,e(`conns.adv.followFormat`)],[`plain`,e(`conns.adv.instructPlain`)],[`custom`,e(`conns.adv.instructCustom`)],...G(`instruct`)],hint:e(`conns.adv.instructHint`)},W&&{k:`context`,label:e(`conns.adv.context`),type:`select`,half:!0,opts:[[``,e(`conns.adv.followFormat`)],...G(`context`)],hint:e(`conns.adv.contextHint`)},{k:`extraBody`,label:e(`conns.adv.extraBody`),type:`area`,rows:3,ph:`{ "provider": { "order": ["…"] } }`,hint:e(`conns.adv.extraBodyHint`)},{k:`extraHeaders`,label:e(`conns.adv.extraHeaders`),type:`area`,rows:2,ph:e(`conns.adv.extraHeadersPh`)}],onChange:V})]}),(0,L.jsxs)(`div`,{className:`row`,children:[(0,L.jsx)(g,{label:e(`conns.test.run`),ic:`play`,onClick:()=>void K()}),(0,L.jsx)(`div`,{className:`test-out`+z.cls,children:z.text})]}),(0,L.jsx)(N,{c:i,onSave:V}),(O.kind===`vertex`||O.kind===`google`)&&(0,L.jsx)(ae,{c:i,api:s})]})]})}function se({arg:n}){let{PROVIDERS:r}=m;return k(`reach.css`),(0,L.jsx)(f,{arg:n,title:e(`conns.title`),eyebrow:`connect`,coll:`conns`,ic:`plug`,create:()=>v(),label:e=>e.name,sub:n=>`${r[n.provider]?.name||n.provider}${n.model?` · `+n.model:``}${n.id===t.settings.activeConn?` · `+e(`conns.inUse`):``}`,empty:e(`conns.empty`),thumb:e=>(0,L.jsx)(`span`,{className:`rc-lib-mark`,children:(0,L.jsx)(w,{c:e,size:13})}),actions:[{ic:`folder`,title:e(`conns.profiles`),onclick:()=>i(`flow`,`profiles`)},{ic:`upload`,title:e(`reach.conn.export`),onclick:()=>M()},{ic:`import`,title:e(`reach.conn.import`),onclick:e=>void j(e)}],editor:(e,t)=>(0,L.jsx)(oe,{c:e,api:c(t,`conns`)})})}export{Y as page};