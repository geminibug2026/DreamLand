// 번역: 설정 · 지시문 채우기 · 번역 한 번 · 메시지 번역 · 번역 기록 지우기 · 명령어 인자
import type { ChatX, Msg, TranslateOpt } from '../addons/types';
import { errMsg, isAbort } from '../addons/parts';
import { DEFAULT_PROMPT, OLD_PROMPTS, SYSTEM, langName } from './lang';
import * as libIllust from '../lib/illust';
import { S, clamp, msgText } from '../lib/core';
import { confirmBox, toast } from '../ui';
import { quickCall } from '../lib/engine';
import { X } from '../lib/hooks';
import { chatApi, shownText } from '../chat/actions';
import { t as tt } from '../i18n';
import { protectMvu, restoreMvu, translateMvuData, warmRenderedHtml } from './mvuTr';
import { varsOf } from '../chat/msgVars';

export interface TrPreset { id: string; name: string; content: string; filter?: boolean }
export interface TrCfg {
  lang?: string; inputLang?: string; auto?: boolean; autoInput?: boolean; context?: number; prompt?: string; maxTokens?: number;
  presets: TrPreset[]; preset: string; btnTranslate?: boolean; btnRe?: boolean; btnEdit?: boolean; btnQuick?: boolean;
}
type LangKey = 'lang' | 'inputLang';
export type { LangKey };
const strip = (t: string) => libIllust.Illust.strip(t);

/** 설정을 꺼내면서 프리셋 자리를 마련한다 (예전의 지시문 한 칸은 프리셋으로 옮긴다) */
export function cfg(): TrCfg {
  const c = S.settings.translate as unknown as TrCfg;
  if (!Array.isArray(c.presets) || !c.presets.length) {
    c.presets = [{ id: 'default', name: '기본', content: DEFAULT_PROMPT, filter: true }];
    if (c.prompt?.trim()) c.presets.push({ id: 'custom', name: '내 지시문', filter: false, content: `${c.prompt.trim()}\n\n{{#if chat}}<context>\n{{context}}\n</context>\n\n{{/if}}<text>\n{{prompt}}\n</text>` });
    c.preset = c.presets[c.presets.length - 1].id;
  }
  if (!c.presets.some(p => p.id === c.preset)) c.preset = c.presets[0].id;
  // 손대지 않은 예전 기본 지시문은 새 기본으로 (고쳐 쓴 것은 그대로 둔다)
  for (const p of c.presets) if (OLD_PROMPTS.includes(p.content)) p.content = DEFAULT_PROMPT;
  return c;
}
export const presetOf = (key?: string) => { const c = cfg(); return (key && c.presets.find(p => p.id === key || p.name === key)) || c.presets.find(p => p.id === c.preset) || c.presets[0]; };
export const save = () => S.set({ translate: cfg(), helpers: S.settings.helpers });

interface CtxItem { name: string; mes: string; text: string;[k: string]: string }
interface FillVars { language: string; text: string; name: string; user: string; char: string; chat?: CtxItem[] }
/** 지시문 틀 채우기. 채워 넣은 글은 다시 훑지 않는다 */
export function fill(tpl: string, v: FillVars): string {
  const keep: string[] = []; const stash = (s: unknown) => { keep.push(String(s ?? '')); return `\u0000${keep.length - 1}\u0000`; };
  const chat = v.chat || [];
  const simple: Record<string, string> = { korean: /^korean$/i.test(v.language) ? '1' : '', language: v.language, prompt: v.text, text: v.text, name: v.name, user: v.user, char: v.char, context: chat.map(c => `${c.name}: ${c.mes}`).join('\n') };
  const itemVal = (it: CtxItem, i: number, key: string) => {
    key = key.trim(); const add = key.match(/^add\s+@index\s+(-?\d+)$/);
    if (add) return String(i + +add[1]); if (key === '@index') return String(i);
    const k = key.replace(/^this\.?/, ''); return stash(k ? it[k] : it.mes);
  };
  let out = tpl.replace(/\{\{#each\s+(?:\(\s*slice\s+chat\s+(-?\d+)\s*\)|chat)\s*\}\}([\s\S]*?)\{\{\/each\}\}/g, (_, n: string | undefined, body: string) =>
    (n ? chat.slice(+n) : chat).map((it, i) => body.replace(/\{\{\s*(this(?:\.\w+)?|@index|add\s+@index\s+-?\d+)\s*\}\}/g, (_m, k: string) => itemVal(it, i, k))).join('').replace(/^\n/, ''));
  out = out.replace(/\{\{#if\s+(\w+)\s*\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}/g, (_, k: string, yes: string, no = '') => (k === 'chat' ? chat.length : simple[k]) ? yes : no);
  out = out.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => { const n = k.match(/^chat_(\d+)$/); return n ? stash(chat[chat.length - +n[1]]?.mes) : k in simple ? stash(simple[k]) : m; });
  return out.replace(/\u0000(\d+)\u0000/g, (_, i: string) => keep[+i]);
}
const FENCE = /^(?:[^`]*?)\n?```[\s\S]*?\n([\s\S]*?)```(?![^`]*```)/;

/** 번역 한 번. 대화 화면의 번역(⋯ 메뉴 · 자동 번역 · 입력 번역)도 이 함수를 거친다 (X.translate) */
export async function translate(text: string, language?: string, { chat, context = [], signal, name, preset, conn }: TranslateOpt = {}): Promise<string> {
  const c = cfg(), p = presetOf(preset), cur = chatApi.current();
  chat ||= cur.chat;
  const persona = chat ? S.persona(chat) : S.get('personas', S.settings.activePersona as string);
  if (name == null) { const m = chat === cur.chat ? cur.msgs.find(x => strip(msgText(x)) === text) : null; name = m ? (m.role === 'user' ? persona?.name : m.name || S.get('chars', m.charId)?.name) : persona?.name; }
  // MVU 기계 블록(<UpdateVariable>, <JSONPatch>, <Analyze>, <StatusPlaceHolderImpl/> 등)을 불투명 토큰으로 보호해 번역기가 깨뜨리지 않게 한다
  const stash = protectMvu(text);
  const prompt = fill(p.content || DEFAULT_PROMPT, {
    language: langName(language || c.lang), text: stash.text, name: name || '', user: persona?.name || '', char: S.get('chars', chat?.charIds?.[0])?.name || '',
    chat: context.map(x => ({ name: x.name, mes: String(x.text ?? x.mes ?? '').slice(0, 4000), text: String(x.text ?? x.mes ?? '').slice(0, 4000) })),
  });
  let out = await quickCall(SYSTEM, prompt, { maxTokens: clamp(+(c.maxTokens ?? 0) || 20000, 256, 200000), signal, conn: conn || S.helperConn('translate', chat), temp: 0.3, lowThink: true });   // 번역은 낮은 온도로 (대화 프리셋의 높은 온도를 따르면 말투 · 호칭이 흔들린다)
  if (p.filter !== false) {
    const whole = out.trim().match(/^```[^\n]*\n([\s\S]*?)\n?```$/);
    if (whole && !/^\s*```/.test(stash.text)) out = whole[1];
    else if (!stash.text.includes('```')) { const m = out.match(FENCE); if (m) out = m[1]; }
  }
  out = restoreMvu(out.trim(), stash.items).trim();
  if (!out) throw new Error(tt('translate.err.empty'));
  return out;
}

// ════════ 메시지 번역 ════════
export const busy = new Set<string>();   // 번역 중인 메시지 id
export const artOf = (id: string) => document.querySelector<HTMLElement>(`article.msg[data-id="${id}"]`);
const markBusy = (id: string) => artOf(id)?.querySelectorAll('.trx-btn.trx-go, .trx-btn.trx-re').forEach(b => b.classList.toggle('busy', busy.has(id)));
const contextOf = (chat: ChatX, msgs: Msg[], m: Msg) => {
  const n = +(cfg().context ?? 0) || 0, idx = msgs.indexOf(m), user = S.persona(chat)?.name || '';
  return n && idx > 0 ? msgs.slice(Math.max(0, idx - n), idx).filter(x => !x.hidden).map(x => { const sw = x.swipes?.[x.sw] as { tr?: string } | undefined; return { name: x.role === 'user' ? user : (x.name || S.get('chars', x.charId)?.name || 'Narrator'), text: sw?.tr?.trim() ? strip(sw.tr) : strip(msgText(x)) }; }) : [];   // 이미 번역한 앞 메시지는 번역문으로 (말씨 · 이름을 이어 가게)
};
export const persist = async (chat: ChatX, msgs: Msg[]) => { if (chatApi.current().chat === chat) { await chatApi.save(); chatApi.redraw(); } else await S.saveMsgs(chat, msgs); };
/** 메시지 한 건의 번역 표시 · 단추 상태를 화면 흔들림 없이 제자리에서 갱신하고 저장은 비동기로 흘린다 */
function syncTrBtns(m: Msg) {
  const art = artOf(m.id), s = m.swipes?.[m.sw];
  if (!art || !s) return;
  art.classList.toggle('trx-shown', !!(s.tr && s.showTr));
  const go = art.querySelector<HTMLElement>('.trx-btn.trx-go');
  if (go) {
    go.classList.toggle('on', !!(s.tr && s.showTr));
    go.classList.toggle('has', !!(s.tr && !s.showTr));
    go.classList.toggle('busy', busy.has(m.id));
    const title = s.tr ? (s.showTr ? tt('chat.msgMenu.original') : tt('chat.msgMenu.showTr')) : tt('chat.msgMenu.translate');
    go.title = title; go.setAttribute('aria-label', title);
  }
  const ed = art.querySelector<HTMLElement>('.trx-btn.trx-ed');
  if (ed) ed.classList.toggle('idle', !s.tr);
}
function refreshTrMsg(chat: ChatX, msgs: Msg[], m: Msg) {
  if (chatApi.current().chat === chat) {
    if (chatApi.redrawMsg) chatApi.redrawMsg(m); else chatApi.redraw();
    syncTrBtns(m);
    S.touchMsgs(m);
    void chatApi.save();
  } else {
    void S.saveMsgs(chat, msgs);
  }
}

/** 지구본: 번역이 없으면 번역, 있으면 원문 ↔ 번역 전환 (번역문은 지우지 않고 간직한다). again 이면 새로 번역 */
export async function translateMsg(m: Msg | undefined, again = false): Promise<void> {
  const { chat, msgs, busy: generating } = chatApi.current(); const s = m?.swipes?.[m.sw];
  if (!chat || !m || !s) return;
  if (busy.has(m.id)) return toast(tt('translate.msg.busy'));
  const targetLang = cfg().lang || 'Korean';
  if (s.tr && !again) {
    s.showTr = !s.showTr;
    refreshTrMsg(chat, msgs, m);
    // 옛 번역본에 MVU 변수 · HTML 고정 라벨 번역이 아직 없거나 대상 언어가 바뀌었으면 뒤에서 채워 매끄럽게 반영
    const rawVars = varsOf(m);
    const needVars = !!(rawVars && (!s.thDataTr || s.thDataTr.lang !== targetLang));
    const rendered = s.showTr ? shownText(m, { chat: chat as never, msgs }) : '';
    const needHtml = !!(s.showTr && rendered.includes('<'));
    if (s.showTr && (needVars || needHtml)) {
      void Promise.all([
        needVars ? translateMvuData(rawVars, targetLang, { chat }) : Promise.resolve(null),
        needHtml ? warmRenderedHtml(rendered, targetLang, { chat }) : Promise.resolve(),
      ]).then(([trData]) => {
        if (trData) s.thDataTr = { lang: targetLang, data: trData };
        if (s.showTr && chatApi.current().chat === chat) refreshTrMsg(chat, msgs, m);
      });
    }
    return;
  }
  if (generating && msgs[msgs.length - 1] === m) return toast(tt('translate.msg.wait'));
  const src = strip(s.text || '').trim();
  if (!src) return toast(tt('translate.msg.empty'));
  busy.add(m.id); markBusy(m.id);
  try {
    const who = m.role === 'user' ? S.persona(chat)?.name : (m.name || S.get('chars', m.charId)?.name);
    const run = X.translate || translate;
    const rawVars = varsOf(m);
    const rendered = shownText(m, { chat: chat as never, msgs });
    const [tr, trData] = await Promise.all([
      run(src, targetLang, { chat, context: contextOf(chat, msgs, m), name: who || '' }),
      rawVars ? translateMvuData(rawVars, targetLang, { chat }) : Promise.resolve(null),
      rendered.includes('<') ? warmRenderedHtml(rendered, targetLang, { chat }) : Promise.resolve(),
    ]);
    // 기다리는 사이 대화를 다시 열었으면 메시지 객체가 새로 읽혔을 수 있다: 지금 살아 있는 것에 적는다. 메시지가 사라졌거나 원문이 바뀌었으면 버린다
    const now = chatApi.current(), here = now.chat?.id === chat.id;
    const live = !here || now.msgs.includes(m) ? m : now.msgs.find(x => x.id === m.id);
    const t = live === m ? s : live?.swipes?.[m.swipes.indexOf(s)];
    const same = (x?: { text?: string }) => !!x && (strip(x.text || '').trim() === src || (x.text || '').trim() === src);
    if (!t || !same(t) || !same(s)) { busy.delete(m.id); markBusy(m.id); return toast(tt('translate.msg.changed')); }
    if (!here && !S.get('chats', chat.id)) return;   // 그 사이 지워진 대화
    t.tr = tr; t.showTr = true;
    if (trData) t.thDataTr = { lang: targetLang, data: trData };
    busy.delete(m.id);
    refreshTrMsg(here ? now.chat! : chat, here ? now.msgs : msgs, live || m);
  } catch (e) { if (!isAbort(e)) toast(tt('chat.translate.fail', { err: errMsg(e) }), 'err'); }
  finally { busy.delete(m.id); markBusy(m.id); }
}

// ════════ 번역 기록 지우기 ════════
export const translatedCount = (msgs: Msg[]) => msgs.filter(m => m.swipes?.some(s => s.tr)).length;
export async function deleteRange(from: string | null, to: string | null, all: boolean): Promise<true | void> {
  const { chat, msgs } = chatApi.current();
  if (!chat || !msgs.length) return toast(tt('translate.clear.noMsgs'));
  let a = 1, b = msgs.length;
  if (!all) {
    a = parseInt(from ?? '', 10); b = parseInt(to ?? '', 10);
    if (isNaN(a) || isNaN(b)) return toast(tt('translate.clear.needRange'));
    if (a > b) [a, b] = [b, a];
    a = clamp(a, 1, msgs.length); b = clamp(b, 1, msgs.length);
  }
  const hit = msgs.slice(a - 1, b).filter(m => m.swipes?.some(s => s.tr));
  if (!hit.length) return toast(tt('translate.clear.noneInRange'));
  if (!(await confirmBox(all ? tt('translate.clear.confirmAll', { count: hit.length }) : tt('translate.clear.confirmRange', { a, b, count: hit.length }), tt('chat.illust.remove'), true))) return;
  for (const m of hit) for (const s of m.swipes) { delete s.tr; delete s.thDataTr; s.showTr = false; }
  await persist(chat, msgs);
  toast(tt('translate.clear.done', { count: hit.length }), 'ok');
  return true;
}

// ════════ 명령어 ════════
export function parseArgs(arg: string) {
  const named: Record<string, string> = {}; let rest = arg || ''; const re = /^\s*(target|profile|preset)=("([^"]*)"|'([^']*)'|\S+)/i; let m;
  while ((m = rest.match(re))) { named[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[2]; rest = rest.slice(m[0].length); }
  return { named, text: rest.trim() };
}
