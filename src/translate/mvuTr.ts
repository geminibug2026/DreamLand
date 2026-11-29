// MVU · HTML 상태창 완전 번역 (키 · 스키마 · 태그 보존 + 동적 변수 값 + 고정 라벨 캐시 번역)
import { quickCall } from '../lib/engine';
import { S } from '../lib/core';
import { langName } from './lang';

type Obj = Record<string, unknown>;
type TrConnOpt = { chat?: unknown; signal?: AbortSignal; conn?: ReturnType<typeof S.helperConn>; call?: (sys: string, usr: string) => Promise<string> };

// ════════ 1. 본문 속 MVU 기계 블록 보호 ════════
const MVU_BLOCK_RE = /<(UpdateVariable|JSONPatch|Analyze|status_current_variables?|initvar)\b[^>]*>[\s\S]*?<\/\1>|<StatusPlaceHolderImpl\s*\/?>/gi;

export interface MvuStash {
  text: string;
  items: string[];
}

/** 번역 전: MVU 태그 블록을 불투명 토큰(⟦DL_MVU_n⟧)으로 빼내 번역기가 건드리지 못하게 한다 */
export function protectMvu(text: string): MvuStash {
  const items: string[] = [];
  if (!text || !text.includes('<')) return { text, items };
  const out = text.replace(MVU_BLOCK_RE, m => {
    const idx = items.length;
    items.push(m);
    return `⟦DL_MVU_${idx}⟧`;
  });
  return { text: out, items };
}

/** 번역 후: 보호한 MVU 태그를 원문 그대로 되돌린다. 모델이 <StatusPlaceHolderImpl/> 토큰을 떨어뜨렸으면 끝에 복원한다 */
export function restoreMvu(translated: string, items: string[]): string {
  if (!items.length) return translated;
  let out = translated;
  const used = new Set<number>();
  out = out.replace(/⟦\s*DL_MVU_(\d+)\s*⟧|\[\[\s*DL_MVU_(\d+)\s*\]\]/g, (m, a?: string, b?: string) => {
    const idx = Number(a ?? b);
    if (!Number.isInteger(idx) || idx < 0 || idx >= items.length) return m;
    used.add(idx);
    return items[idx];
  });
  // 모델이 보호 토큰을 생략했어도 상태창 · MVU 블록이 사라지지 않게 원문 그대로 끝에 복구한다
  const missed: string[] = [];
  for (let i = 0; i < items.length; i++) {
    if (!used.has(i)) missed.push(items[i]);
  }
  if (missed.length) out = out.trimEnd() + '\n\n' + missed.join('\n');
  return out;
}

// ════════ 2. 번역 필요 문자열 판별 + 일괄 JSON 번역 ════════
const SKIP_KEY_RE = /^[$_]|^(?:id|uid|uuid|key|path|url|src|href|img|image|avatar|icon|color|bg|background|class|className|style|css|html|script|template|regex|type|mode|code|hash|version|schema|timestamp|createdAt|updatedAt)$/i;
const SKIP_VAL_RE = /^(?:https?:\/\/|data:|blob:|\/[a-z0-9_./-]+|#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|var\(--|\d+(?:[.,:/%-]\d+)*\s*(?:px|em|rem|vh|vw|%|ms|s|deg|pt)?$|\{\{[\s\S]*\}\}$|\$\{[\s\S]*\}$|true$|false$|null$|undefined$|NaN$|[-+]?\d+(?:\.\d+)?$)/i;

/** 이미 목표 언어로만 쓰여 있거나 번역할 글자가 없는지 판별 */
export function shouldTranslateString(raw: string, targetLang: string, langLower?: string): boolean {
  const s = raw.trim();
  if (!s || s.length > 1500) return false;
  if (SKIP_VAL_RE.test(s)) return false;
  // 순수 기호 · 숫자 · 공백만 있으면 제외
  if (!/\p{L}/u.test(s)) return false;
  // 목표 언어가 한국어인데 한글이 있고 라틴/한자/가나가 거의 없으면 이미 번역됨
  const lang = langLower ?? langName(targetLang).toLowerCase();
  if (lang.includes('korean')) {
    const hasKo = /[가-힣]/.test(s);
    const hasForeign = /[A-Za-z]{2,}|[\u4e00-\u9fff\u3040-\u30ff]/.test(s);
    if (hasKo && !hasForeign) return false;
  } else if (lang.includes('english')) {
    if (/^[\x20-\x7e\u2000-\u206f]+$/.test(s)) return false;
  } else if (lang.includes('chinese')) {
    const hasZh = /[\u4e00-\u9fff]/.test(s);
    const hasOther = /[A-Za-z]{2,}|[가-힣\u3040-\u30ff]/.test(s);
    if (hasZh && !hasOther) return false;
  } else if (lang.includes('japanese')) {
    const hasJa = /[\u3040-\u30ff]/.test(s);
    const hasOther = /[A-Za-z]{2,}|[가-힣]/.test(s);
    if (hasJa && !hasOther) return false;
  }
  // 아주 짧은 ASCII 코드(예: "HP", "MP", "LV", "S", "A+")는 게임 약어인 경우가 많지만 2글자 이상 일반 단어는 허용
  if (/^[A-Z0-9_+-]{1,2}$/.test(s)) return false;
  return true;
}

function parseJsonMap(raw: string): Record<string, string> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const s = cleaned.indexOf('{'), e = cleaned.lastIndexOf('}');
  if (s < 0 || e <= s) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(s, e + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, string> : null;
  } catch {
    return null;
  }
}

const BATCH_SYS = 'You are a precise UI and game-status translator. Translate every string value in the given JSON object into the requested target language. Keep all JSON keys unchanged (e.g. "0", "1"). Preserve numbers, percentages, symbols, emojis, placeholders like {{...}} or {0}, and concise UI label style. Return ONLY one valid JSON object with the exact same keys and no extra text or code fences.';

/** 문자열 목록을 한 번의 JSON 호출로 일괄 번역한다 (원본 → 번역 맵) */
async function batchTranslateStrings(strings: string[], targetLang: string, opts: TrConnOpt = {}): Promise<Map<string, string>> {
  const uniq = [...new Set(strings.map(s => s.trim()).filter(Boolean))];
  const result = new Map<string, string>();
  if (!uniq.length) return result;
  const lang = langName(targetLang);
  const conn = opts.conn || S.helperConn('translate', opts.chat as never);
  const CHUNK = 55;
  for (let i = 0; i < uniq.length; i += CHUNK) {
    const slice = uniq.slice(i, i + CHUNK);
    const payload: Record<string, string> = {};
    slice.forEach((s, k) => { payload[String(k)] = s; });
    const prompt = `Target language: ${lang}\nTranslate all values in this JSON object (keep keys identical, keep UI labels natural and concise):\n${JSON.stringify(payload)}`;
    try {
      const out = opts.call ? await opts.call(BATCH_SYS, prompt) : await quickCall(BATCH_SYS, prompt, { maxTokens: 4096, signal: opts.signal, conn, temp: 0.2, lowThink: true });
      const map = parseJsonMap(out);
      if (map) {
        slice.forEach((orig, k) => {
          const v = map[String(k)];
          if (typeof v === 'string' && v.trim()) result.set(orig, v.trim());
        });
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e;
      console.warn('[MVU 번역] 일괄 번역 실패', e);
    }
  }
  return result;
}

// ════════ 3. MVU 동적 변수 값 번역 (키 · 스키마 · 구조 100% 보존) ════════
const MVU_DATA_ROOTS = ['stat_data', 'display_data', 'delta_data'] as const;

function collectStrings(node: unknown, targetLang: string, langLower: string, out: Set<string>, parentKey = '', depth = 0) {
  if (depth > 14 || node == null) return;
  if (typeof node === 'string') {
    if (!SKIP_KEY_RE.test(parentKey) && shouldTranslateString(node, targetLang, langLower)) out.add(node.trim());
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectStrings(item, targetLang, langLower, out, parentKey, depth + 1);
    return;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Obj)) {
      if (k.startsWith('$') || k.startsWith('_')) continue;
      collectStrings(v, targetLang, langLower, out, k, depth + 1);
    }
  }
}

function replaceStrings(node: unknown, dict: Map<string, string>, parentKey = '', depth = 0): unknown {
  if (depth > 14 || node == null) return node;
  if (typeof node === 'string') {
    if (SKIP_KEY_RE.test(parentKey)) return node;
    const hit = dict.get(node.trim());
    if (!hit) return node;
    // 앞뒤 공백 유지
    const lead = node.match(/^\s*/)?.[0] || '', tail = node.match(/\s*$/)?.[0] || '';
    return lead + hit + tail;
  }
  if (Array.isArray(node)) return node.map(item => replaceStrings(item, dict, parentKey, depth + 1));
  if (typeof node === 'object') {
    const out: Obj = {};
    for (const [k, v] of Object.entries(node as Obj)) {
      out[k] = (k.startsWith('$') || k.startsWith('_')) ? v : replaceStrings(v, dict, k, depth + 1);
    }
    return out;
  }
  return node;
}

/** swipe.thData 의 인간가독 문자열 값만 번역한 사본을 만든다. 원본 키 · 스키마 · 숫자는 건드리지 않는다 */
export async function translateMvuData(thData: Obj | undefined | null, targetLang: string, opts: TrConnOpt = {}): Promise<Obj | null> {
  if (!thData || typeof thData !== 'object') return null;
  const collected = new Set<string>();
  const langLower = langName(targetLang).toLowerCase();
  for (const root of MVU_DATA_ROOTS) {
    if (thData[root] !== undefined) collectStrings(thData[root], targetLang, langLower, collected, root, 0);
  }
  if (!collected.size) return null;
  const dict = await batchTranslateStrings([...collected], targetLang, opts);
  if (!dict.size) return null;
  const out: Obj = { ...thData };
  for (const root of MVU_DATA_ROOTS) {
    if (thData[root] !== undefined) out[root] = replaceStrings(thData[root], dict, root, 0);
  }
  return out;
}

// ════════ 4. HTML / 상태창 고정 라벨 번역 + 템플릿 해시 영구 캐시 ════════
const HTML_CACHE_KEY = 'dreamland.mvu.htmlTr.v1';
const HTML_CACHE_MAX = 80;
const APPLIED_CACHE_MAX = 120;
const htmlMemCache = new Map<string, Record<string, string>>();
const appliedCache = new Map<string, string>();
let htmlCacheLoaded = false;
let htmlCacheVer = 0;

function loadHtmlCache() {
  if (htmlCacheLoaded) return;
  htmlCacheLoaded = true;
  try {
    const raw = globalThis.localStorage?.getItem(HTML_CACHE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw) as Record<string, Record<string, string>>;
    if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) if (v && typeof v === 'object') htmlMemCache.set(k, v);
    }
  } catch { /* ignore */ }
}

function saveHtmlCache() {
  htmlCacheVer++;
  appliedCache.clear();
  try {
    while (htmlMemCache.size > HTML_CACHE_MAX) {
      const first = htmlMemCache.keys().next().value;
      if (first !== undefined) htmlMemCache.delete(first); else break;
    }
    globalThis.localStorage?.setItem(HTML_CACHE_KEY, JSON.stringify(Object.fromEntries(htmlMemCache)));
  } catch { /* ignore */ }
}

const shortHash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + '_' + s.length.toString(36);
};

// HTML 속성과 <script> 안의 안전한 UI 라벨만 겨냥한다 (식별자 · 키 · 선택자는 절대 건드리지 않는다)
const ATTR_RE = /\b(title|placeholder|aria-label|data-tooltip|data-label|data-title|alt)\s*=\s*(["'])([^"'\n<>]{1,200})\2/gi;
const SCRIPT_TAG_TEXT_RE = /(>)([^<>{}$`\\]{1,120})(<\/(?:span|div|th|td|label|p|h[1-6]|b|strong|small|button|dt|summary|option|li)>)/gi;
const SCRIPT_UI_PROP_RE = /\b(label|title|header|heading|caption|placeholder|tooltip|emptyText|subtitle|unit|prefix|suffix|desc|description)\s*:\s*(['"])([^'"\\{}\n$]{1,120})\2/g;
const HTML_TEXT_RE = /(>)([^<]+)(<)/g;

/** HTML 문자열에서 번역할 고정 UI 라벨 목록을 추출한다 (<style> 제외, JS 로직/키 보존) */
export function extractHtmlLabels(html: string, targetLang: string): string[] {
  if (!html || !html.includes('<')) return [];
  const langLower = langName(targetLang).toLowerCase();
  const found = new Set<string>();
  const add = (raw: string) => {
    const t = raw.replace(/\s+/g, ' ').trim();
    if (t && !t.includes('{{') && !t.includes('<%') && !t.includes('${') && shouldTranslateString(t, targetLang, langLower)) found.add(t);
  };
  const scripts: string[] = [];
  // <style> 은 통째로 제외, <script> 는 안전 스캔용으로 분리
  const markup = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (_, body: string) => { scripts.push(body); return ''; });
  for (const m of markup.matchAll(HTML_TEXT_RE)) add(m[2]);
  for (const m of markup.matchAll(ATTR_RE)) add(m[3]);
  for (const js of scripts) {
    for (const m of js.matchAll(SCRIPT_TAG_TEXT_RE)) add(m[2]);
    for (const m of js.matchAll(SCRIPT_UI_PROP_RE)) add(m[3]);
  }
  return [...found];
}

function htmlCacheKey(labels: string[], targetLang: string): string {
  const norm = [...new Set(labels)].sort().join('\u0001');
  return `${langName(targetLang).toLowerCase()}:${shortHash(norm)}`;
}

/** 주어진 HTML 블록(상태창 등)의 고정 라벨 번역을 캐시에 미리 채운다 (이미 캐시에 있으면 0ms, API 호출 0회) */
export async function warmHtmlLabels(html: string, targetLang: string, opts: TrConnOpt = {}): Promise<Record<string, string> | null> {
  loadHtmlCache();
  const labels = extractHtmlLabels(html, targetLang);
  if (!labels.length) return null;
  const key = htmlCacheKey(labels, targetLang);
  const hit = htmlMemCache.get(key);
  if (hit) return hit;
  const dict = await batchTranslateStrings(labels, targetLang, opts);
  if (!dict.size) return null;
  const obj = Object.fromEntries(dict);
  htmlMemCache.set(key, obj);
  saveHtmlCache();
  return obj;
}

/** 캐시에 저장된 고정 라벨 사전을 HTML 에 동기 적용한다 (CSS · JS 키 · 구조 100% 보존) */
export function applyHtmlLabelsSync(html: string, targetLang: string): string {
  if (!html || !html.includes('<')) return html;
  loadHtmlCache();
  if (!htmlMemCache.size) return html;
  const memoKey = `${htmlCacheVer}:${targetLang}:${shortHash(html)}`;
  const cached = appliedCache.get(memoKey);
  if (cached !== undefined) return cached;
  const labels = extractHtmlLabels(html, targetLang);
  if (!labels.length) { appliedCache.set(memoKey, html); return html; }
  const key = htmlCacheKey(labels, targetLang);
  const dict = htmlMemCache.get(key);
  if (!dict) { appliedCache.set(memoKey, html); return html; }

  const swap = (raw: string): string => {
    const norm = raw.replace(/\s+/g, ' ').trim();
    const hit = dict[norm];
    if (!hit) return raw;
    const lead = raw.match(/^\s*/)?.[0] || '', tail = raw.match(/\s*$/)?.[0] || '';
    return lead + hit + tail;
  };
  const escAttr = (v: string, q: string) => q === '"' ? v.replace(/"/g, '&quot;') : v.replace(/'/g, '&#39;');
  const escJs = (v: string, q: string) => v.replace(/\\/g, '\\\\').replace(new RegExp(q, 'g'), '\\' + q).replace(/\n/g, '\\n');

  const stashed: string[] = [];
  const stash = (s: string) => { stashed.push(s); return `\u0001ST${stashed.length - 1}\u0001`; };

  // 1) <style> 보호 · <script> 는 안전 UI 리터럴만 치환 후 보호
  let work = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, m => stash(m))
    .replace(/<!--[\s\S]*?-->/g, m => stash(m))
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (_, attrs: string, body: string) => {
      let js = body.replace(SCRIPT_TAG_TEXT_RE, (full, a: string, txt: string, b: string) => {
        const rep = swap(txt);
        return rep === txt ? full : `${a}${rep}${b}`;
      });
      js = js.replace(SCRIPT_UI_PROP_RE, (full, k: string, q: string, txt: string) => {
        const hit = dict[txt.replace(/\s+/g, ' ').trim()];
        return hit ? `${k}: ${q}${escJs(hit, q)}${q}` : full;
      });
      return stash(`<script${attrs}>${js}</script>`);
    });

  // 2) 마크업 가시 텍스트 노드 치환
  work = work.replace(HTML_TEXT_RE, (full, a: string, txt: string, b: string) => {
    const rep = swap(txt);
    return rep === txt ? full : `${a}${rep}${b}`;
  });

  // 3) 번역 가능한 HTML 속성 치환
  work = work.replace(ATTR_RE, (full, attr: string, q: string, val: string) => {
    const hit = dict[val.replace(/\s+/g, ' ').trim()];
    return hit ? `${attr}=${q}${escAttr(hit, q)}${q}` : full;
  });

  // 4) 보호했던 <style>/<script> 복원 + 결과 LRU 캐싱
  // eslint-disable-next-line no-control-regex
  const final = work.replace(/\u0001ST(\d+)\u0001/g, (_, i: string) => stashed[+i]);
  if (appliedCache.size >= APPLIED_CACHE_MAX) {
    const first = appliedCache.keys().next().value;
    if (first !== undefined) appliedCache.delete(first);
  }
  appliedCache.set(memoKey, final);
  return final;
}

/** 메시지 화면 글(정규식 적용 후) 속 코드블럭 HTML 및 인라인 HTML 의 고정 라벨을 미리 번역해 캐시에 채운다 */
const FENCE_HTML_RE = /```(?:html?|xml)?\s*\n([\s\S]*?)```/gi;
export async function warmRenderedHtml(renderedText: string, targetLang: string, opts: TrConnOpt = {}): Promise<void> {
  if (!renderedText || !renderedText.includes('<')) return;
  const blocks: string[] = [];
  for (const m of renderedText.matchAll(FENCE_HTML_RE)) {
    if (m[1] && m[1].includes('<')) blocks.push(m[1]);
  }
  const outside = renderedText.replace(FENCE_HTML_RE, '');
  if (/<(div|table|section|details|article|span|th|td|header)\b/i.test(outside)) blocks.push(outside);
  await Promise.all(blocks.map(b => warmHtmlLabels(b, targetLang, opts)));
}
