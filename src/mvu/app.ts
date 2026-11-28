// 변수 갱신 틀(MVU)을 대화에 잇는다: 답변 · 내 메시지마다 갱신 명령을 읽어 메시지 변수(답변 후보마다 swipe.thData)에 적고,
// 카드 스크립트(zod 스키마 · 이벤트 듣는 스크립트)와 상태창 화면이 실리태번에서처럼 같은 이벤트를 같은 차례로 받게 한다.
// 흐름은 MagVarUpdate(MIT, © 2025 MagicalAstrogy & StageDog)의 initCheck · handleVariablesInMessage · onMessageReceived 를 따른다.
// 이 틀을 쓰지 않는 대화(초기 변수 · 변수 자료 · 이 틀을 부르는 카드 스크립트가 없는 대화)에서는 아무 일도 하지 않는다.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Chat, Char, Lore, Msg } from '../lib/types';
import { S, emit } from '../lib/core';
import { macro, makeCtx } from '../lib/engine';
import { setVarsOf, varsOf } from '../chat/msgVars';
import { cur } from '../chat/store';
import { chatApi } from '../chat/actions';
import { invokeFrames } from '../chat/frameEvents';
import { framePost } from '../lib/format';
import * as TH from '../lib/thscripts';
import { t } from '../i18n';
import { toast } from '../ui';
import { isMvu, runtime, type Obj } from './engine';
import type { Host } from './update';
import type { MvuData } from './types';

export const HOLDER = '<StatusPlaceHolderImpl/>';
export const EV = { INIT: 'mag_variable_initialized', BEFORE: 'mag_before_message_update' };
export const KEYS = ['initialized_lorebooks', 'stat_data', 'schema', 'display_data', 'delta_data'] as const;

// ── 설정 ──
export interface MvuCfg {
  /** inline: 답변에 적힌 갱신을 읽는다 · extra: 답이 오면 따로 한 번 더 물어 갱신을 받는다 */
  mode: 'inline' | 'extra'; auto: boolean; minLen: number; trigger: string; history: number; tries: number; maxTokens: number;
  /** 한 번 더 물을 때: 어떻게 부를지 (차례로 다시 · 여러 번 함께 · 한 번 뒤 여러 번 함께) · 프롬프트 꼴 · 답의 꼴 */
  strategy: 'seq' | 'parallel' | 'oneThenParallel'; prompt: 'builtin' | 'preset' | 'other'; otherPreset: string; format: 'chat' | 'tool' | 'json' | 'json_v4';
  white: string; black: string; toChat: boolean; sendas: boolean; notifyErr: boolean; notifyInit: boolean;
  /** 오래된 메시지의 변수 정리 (원래 틀의 자동 정리): 켜기 · 남겨 둘 간격 · 최근 몇 개는 남기기 · 최근 몇 개에 변수가 없으면 되살리기 */
  cleanup: boolean; snapEvery: number; keepRecent: number; restoreRecent: number;
  /** 옛 기능 단추(기준점 · 다시 계산 · 정리)를 보이기 */
  legacy: boolean;
}
export const DEFAULTS: MvuCfg = { mode: 'inline', auto: true, minLen: 0, trigger: '', history: 2, tries: 3, maxTokens: 4096, strategy: 'seq', prompt: 'builtin', otherPreset: '', format: 'chat', white: '', black: '', toChat: false, sendas: false, notifyErr: false, notifyInit: true, cleanup: true, snapEvery: 50, keepRecent: 20, restoreRecent: 10, legacy: false };
export const cfg = (): MvuCfg => ({ ...DEFAULTS, ...(((S.settings as unknown as { mvu?: Partial<MvuCfg> }).mvu) || {}) });
export function setCfg(p: Partial<MvuCfg>) { (S.settings as unknown as { mvu?: Partial<MvuCfg> }).mvu = { ...cfg(), ...p }; S.saveSettings(); emit('mvu:changed'); }

/** 카드가 정한 설정 (캐릭터 로어북의 꺼 둔 [config_override] 항목, JSON) */
export interface CardOverride { mode?: 'inline' | 'extra'; auto?: boolean; white?: string; black?: string; toChat?: boolean; sendas?: boolean }
export const charsOf = (chat: Chat) => (chat.charIds || []).map(id => S.get('chars', id) as Char | undefined).filter((c): c is Char => !!c);
const bookOf = (id: string) => S.get('lore', id) as Lore | undefined;
export const primaryBook = (chat: Chat): Lore | undefined => { const c = charsOf(chat)[0]; return c?.loreIds?.length ? bookOf(c.loreIds[0]) : undefined; };
export function overrideOf(chat: Chat | null | undefined): CardOverride {
  if (!chat) return {};
  const e = primaryBook(chat)?.entries?.find(x => x.enabled === false && String(x.name || '').trim().toLowerCase() === '[config_override]');
  if (!e) return {};
  try {
    const j = JSON.parse(String(e.content || '')) as Obj; if (!j || typeof j !== 'object' || Array.isArray(j)) return {};
    const em = j['额外模型解析配置'] as Obj | undefined, cp = j['兼容性'] as Obj | undefined, mode = j['更新方式'];
    const bad = (mode !== undefined && mode !== '随AI输出' && mode !== '额外模型解析') || (em !== undefined && (typeof em !== 'object' || (em.启用自动请求 !== undefined && typeof em.启用自动请求 !== 'boolean') || (em.世界书条目白名单正则 !== undefined && typeof em.世界书条目白名单正则 !== 'string') || (em.世界书条目黑名单正则 !== undefined && typeof em.世界书条目黑名单正则 !== 'string')))
      || (cp !== undefined && (typeof cp !== 'object' || (cp.更新到聊天变量 !== undefined && typeof cp.更新到聊天变量 !== 'boolean') || (cp.sendas不视为user消息 !== undefined && typeof cp.sendas不视为user消息 !== 'boolean')));
    if (bad) return {};   // 원래 틀처럼: 알려진 칸이 틀렸으면 덮어쓰기 전체를 쓰지 않는다
    const o: CardOverride = {};
    if (mode !== undefined) o.mode = mode === '额外模型解析' ? 'extra' : 'inline';
    if (typeof em?.启用自动请求 === 'boolean') o.auto = em.启用自动请求;
    if (typeof em?.世界书条目白名单正则 === 'string' && em.世界书条目白名单正则.trim()) o.white = em.世界书条目白名单正则;
    if (typeof em?.世界书条目黑名单正则 === 'string' && em.世界书条目黑名单正则.trim()) o.black = em.世界书条目黑名单正则;
    if (typeof cp?.更新到聊天变量 === 'boolean') o.toChat = cp.更新到聊天变量;
    if (typeof cp?.sendas不视为user消息 === 'boolean') o.sendas = cp.sendas不视为user消息;
    return o;
  } catch { return {}; }
}
/** 이 대화에서 실제로 쓰는 설정 (카드가 정한 것이 앞선다. 걸러 낼 항목 이름 규칙은 둘 다 쓴다) */
export function eff(chat: Chat | null | undefined): MvuCfg & { cardWhite: string; cardBlack: string; card: CardOverride } {
  const c = cfg(), o = overrideOf(chat);
  return { ...c, mode: o.mode ?? c.mode, auto: o.auto ?? c.auto, toChat: o.toChat ?? c.toChat, sendas: o.sendas ?? c.sendas, cardWhite: o.white || '', cardBlack: o.black || '', card: o };
}

// ── 이 틀을 쓰는 대화인가 ──
const SIGNAL = /\bMvu\b|mag_variable|mag_command_parsed|registerMvuSchema|MagVarUpdate|mvu_zod|variable_zod/;
const uniq = (a: Lore[]) => { const seen = new Set<string>(); return a.filter(b => !!b && !seen.has(b.id) && (seen.add(b.id), true)); };
/** 초기 변수를 읽는 로어북 차례: 전역 → 캐릭터(주 로어북 먼저) → 대화 → 페르소나 */
export function initBooks(chat: Chat): Lore[] {
  const g = (S.settings.activeLore || []).map(bookOf), c = charsOf(chat).flatMap(ch => (ch.loreIds || []).map(bookOf)), ch = (chat.loreIds || []).map(bookOf), p = (S.persona(chat)?.loreIds || []).map(bookOf);
  return uniq([...g, ...c, ...ch, ...p].filter((b): b is Lore => !!b));
}
const hasInitEntry = (chat: Chat) => initBooks(chat).some(b => (b.entries || []).some(e => /\[initvar\]/i.test(String(e.name || ''))));
// 카드에 실린 스크립트가 이 틀을 부르면 그 카드의 대화에서 쓴다. 가져온 스크립트(전체에 켜 둔 것)가 부르면, 실리태번처럼 로어북이 붙은 대화에서만 쓴다
const scriptSignal = (chat: Chat) => charsOf(chat).some(ch => TH.charScripts(ch).some(s => s.enabled && SIGNAL.test(s.content))) || (TH.scripts.some(s => s.enabled && SIGNAL.test(s.content)) && initBooks(chat).length > 0);
export function usesMvu(chat: Chat | null | undefined, msgs?: Msg[]): boolean {
  if (!chat) return false;
  const list = msgs || (cur.chat === chat ? cur.msgs : []);
  return list.some(m => isMvu(varsOf(m))) || hasInitEntry(chat) || scriptSignal(chat);
}

// ── 메시지 변수 (답변 후보마다) ──
/** 원래 틀의 isMvuData: stat_data 와 schema 가 둘 다 있어야 변수가 있는 메시지로 본다 */
const isMvuData = (v: unknown): v is MvuData => !!v && typeof v === 'object' && (v as Obj).stat_data !== undefined && (v as Obj).schema !== undefined;
export const dataOf = (m: Msg | undefined, sw?: number): MvuData | null => { const v = varsOf(m, sw); return isMvuData(v) ? v : null; };
/** [0, end) 안에서 변수가 있는 마지막 메시지 (원래 틀의 getLastValidMessageId) */
export function lastValidIndex(msgs: Msg[], end = msgs.length): number { for (let i = Math.min(end, msgs.length) - 1; i >= 0; i--) if (dataOf(msgs[i])) return i; return -1; }
export function lastValidData(msgs: Msg[], end: number): MvuData | undefined { const i = lastValidIndex(msgs, end); return i < 0 ? undefined : clone(dataOf(msgs[i])!); }
export const clone = <T,>(v: T): T => v === undefined ? v : JSON.parse(JSON.stringify(v)) as T;
/** 최신 변수 (상태창 패널 · 매크로가 읽는 것) */
export function latestData(chat?: Chat | null): Obj | null {
  if (!chat || cur.chat !== chat) return null;
  const ms = cur.msgs, i = lastValidIndex(ms); return i >= 0 ? varsOf(ms[i]) as Obj : null;
}
/** 실리태번 도우미의 매크로 문맥: 지금 후보의 변수가 객체인 마지막 메시지 (변수 갱신 틀이 아닌 것도) */
export function latestVars(chat?: Chat | null): Obj | null {
  if (!chat || cur.chat !== chat) return null;
  const ms = cur.msgs; for (let i = ms.length - 1; i >= 0; i--) { const v = varsOf(ms[i]); if (v && typeof v === 'object') return v; } return null;
}
const KEYSET = new Set<string>(KEYS);
/** 원래 틀의 updater: 다섯 칸만 바꾸고 다른 칸은 둔다 */
function writeKeys(target: Obj, d: MvuData) {
  target.initialized_lorebooks = d.initialized_lorebooks; target.stat_data = d.stat_data;
  for (const k of ['schema', 'display_data', 'delta_data'] as const) { if (d[k] !== undefined) target[k] = d[k]; else delete target[k]; }
  return target;
}
export const writeMsg = (m: Msg, d: MvuData, sw?: number) => setVarsOf(m, writeKeys({ ...(varsOf(m, sw) || {}) }, d), sw);
export function writeChat(chat: Chat, d: MvuData) { chat.vars ||= {}; writeKeys(chat.vars as unknown as Obj, d); }

// ── 갱신에 넘기는 바깥 ──
const ctxOf = (chat: Chat) => { const chars = charsOf(chat); return makeCtx({ chat, char: chars[0], chars, persona: S.persona(chat), msgs: cur.chat === chat ? cur.msgs : [] }); };
let extraNow = false;
export const isDuringExtra = () => extraNow;
/** 추가 호출 중 표시 (./run 의 askExtra 가 켜고 끈다) */
export const setExtraNow = (v: boolean) => { extraNow = v; };
export function hostFor(chat: Chat): Host {
  return {
    emit: (ev, ...args) => invokeFrames(ev, args),
    macros: text => macro(text, ctxOf(chat)),
    warn: (title, detail) => { if (eff(chat).notifyErr) toast(`${title}\n${detail}`, 'err'); },
    tr: (k, p) => t('mvu.err.' + k, p),
  };
}
export const mxOf = (chat: Chat) => (s: string) => macro(s, ctxOf(chat));
export const onInitError = (book: string, entry: string, err: Error) => toast(t('mvu.toast.initBad', { book, entry, err: String(err.message || err).split('\n')[0] }), 'err');

/** 이 대화의 초기 자료 (로어북의 [InitVar] 항목들) — 점검 도구용 */
export async function initOf(chat: Chat): Promise<{ data: MvuData; updated: boolean }> {
  const R = await runtime(), data = R.createEmptyGameData();
  const updated = R.loadInitVarData(data, initBooks(chat), mxOf(chat), onInitError);
  R.finishInit(data, updated);
  return { data, updated };
}

// ── 차례로 돌리기 (한 대화의 일은 하나씩) ──
export const queues = new Map<string, Promise<unknown>>();
export function enqueue<T>(chat: Chat, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(chat.id) || Promise.resolve();
  const p = prev.then(fn, fn); queues.set(chat.id, p.catch(() => undefined)); return p;
}
const inflight = new Map<string, Set<Promise<unknown>>>();
function track<T>(chat: Chat, p: Promise<T>): Promise<T> {
  const set = inflight.get(chat.id) || new Set(); inflight.set(chat.id, set); set.add(p);
  void p.finally(() => set.delete(p)).catch(() => undefined); return p;
}
/** 이 대화에서 돌고 있는 변수 갱신(추가 호출 포함)이 다 끝날 때 */
export async function pending(chat?: Chat | null): Promise<void> {
  if (!chat) return;
  for (let n = 0; n < 5; n++) {
    const all = [queues.get(chat.id) || Promise.resolve(), ...(inflight.get(chat.id) || [])];
    await Promise.all(all.map(p => p.catch(() => undefined)));
    if (!(inflight.get(chat.id)?.size)) return;
  }
}
export const live = (chat: Chat, msgs: Msg[]) => cur.chat === chat && cur.msgs === msgs;
/** 화면들에 바뀐 메시지 변수를 알린다 */
export function pushFrames() { framePost({ dlState: { mvuExtra: extraNow } }); emit('mvu:updated'); }
export async function commit(chat: Chat, msgs: Msg[]) { if (live(chat, msgs)) { await chatApi.save(); chatApi.redraw?.(); } pushFrames(); }


// ── 게임 모드와 잇기 (game/vars.ts · features/game 이 채운다. 비어 있으면 아무 일도 없다) ──
/** reply: 진행자의 답변 하나를 계산할 때, 그 답변의 게임 표시를 이어 둔 변수의 갱신 명령으로 바꿔 준다.
 *  touched 는 답변 자신의 갱신 명령이 건드린 경로들 — 겹침 규칙(같은 값을 둘 다 바꾸면 변수 명령만 쓴다)은 게임 쪽이 이것으로 지킨다.
 *  has: 이 답변에 게임 쪽 일이 있는가 (글이 짧아도 계산하게) */
export const gameLink: { reply?: (chat: Chat, msgs: Msg[], i: number, stat: Obj, touched: () => string[][]) => string; has?: (chat: Chat, msg: Msg) => boolean } = {};

// 무거운 부분(변수 채우기 · 한 메시지 계산 · 정리 · 되살리기 · 추가 호출 · 패널 단추의 일)은 ./run — 변수 갱신 틀을 쓰는 대화에서 처음 쓸 때 받는다 (켤 때 싣지 않게).
// 차례(enqueue)는 여기서 그대로 잡고, 차례가 온 뒤에 코드를 기다린다 (일의 순서가 바뀌지 않게)
const RUN = () => import('./run');


// ── 대화를 열 때 · 생성 전 · 보낸 뒤 ──
/** 대화를 열 때: 대화 변수 정리 · 옛 대화 정리 묻기 · 변수 채우기 (카드 스크립트가 다 실린 뒤) */
export function opened(chat: Chat | null | undefined): Promise<void> {
  if (!chat || cur.chat !== chat || !usesMvu(chat)) return Promise.resolve();
  const msgs = cur.msgs;
  return enqueue(chat, async () => {
    await TH.scriptsReady();
    if (!live(chat, msgs)) return;
    const [R, X] = await Promise.all([runtime(), RUN()]), E = eff(chat);
    let changed = false;
    if (!E.toChat && chat.vars) { const v = chat.vars as unknown as Obj; for (const k of KEYS) if (k in v) { delete v[k]; changed = true; } }
    if (await X.legacyCleanup(chat, msgs)) changed = true;
    if (await X.initCheck(R, chat, msgs)) changed = true;
    if (await X.restore(R, chat, msgs)) changed = true;   // 드림랜드 덧붙임: 정리된 옛 메시지에서 이어 가는 대화(가지치기 등)도 최근 변수를 되살린다
    if (changed) await commit(chat, msgs);
  });
}
/** 생성 전 (원래 틀은 GENERATION_STARTED 에서 initCheck) */
export function beforeGenerate(chat: Chat | null | undefined): Promise<void> {
  if (!chat || cur.chat !== chat || !usesMvu(chat)) return Promise.resolve();
  const msgs = cur.msgs;
  return enqueue(chat, async () => { const [R, X] = await Promise.all([runtime(), RUN()]); if (live(chat, msgs) && await X.initCheck(R, chat, msgs)) await commit(chat, msgs); });
}
/** 내가 보낸 메시지 (원래 틀은 MESSAGE_SENT 에서 initCheck 다음 handleVariablesInMessage) */
export function sent(chat: Chat | null | undefined, msg: Msg | undefined): Promise<void> {
  if (!chat || cur.chat !== chat || !msg || !usesMvu(chat)) return Promise.resolve();
  const msgs = cur.msgs;
  return enqueue(chat, async () => {
    const [R, X] = await Promise.all([runtime(), RUN()]); if (!live(chat, msgs)) return;
    await X.initCheck(R, chat, msgs);
    const i = msgs.indexOf(msg); if (i >= 0) await X.handle(R, chat, msgs, i);
    await commit(chat, msgs);
  });
}

let restoreTimer = 0;
/** 지운 뒤 2초 기다렸다가 (원래 틀처럼) 되살리기 */
export function deleted(chat: Chat | null | undefined) {
  if (!chat || cur.chat !== chat || !usesMvu(chat)) return;
  clearTimeout(restoreTimer);
  restoreTimer = window.setTimeout(() => { const msgs = cur.msgs; if (cur.chat !== chat) return; void enqueue(chat, async () => { const [R, X] = await Promise.all([runtime(), RUN()]); if (live(chat, msgs) && await X.restore(R, chat, msgs)) await commit(chat, msgs); }); }, 2000);
}
/** 정리 창에 보여 줄 것: 변수가 적힌 메시지 수 · 차지하는 글자 수 · 어떤 값인지 · 정리하면 몇 개가 지워지는지 (아무것도 바꾸지 않는다) */
export interface LegacyInfo { name: string; held: number; total: number; size: number; names: string[]; drop: number; recent: number; every: number; /** 마지막으로 적힌 값 (자세히 보기용 — 읽기만 한다) */ data?: Record<string, unknown> }

export const compileRx = (v: string): RegExp | undefined => { const s = String(v || '').trim(); if (!s) return; try { if (s.startsWith('/')) { const end = s.lastIndexOf('/'); if (end > 0) return new RegExp(s.slice(1, end), s.slice(end + 1)); } return new RegExp(s); } catch { toast(t('mvu.toast.badRegex', { rx: s }), 'err'); return; } };
const UPD = /\[mvu_update\]/i, PLOT = /\[mvu_plot\]/i;
/** [mvu_update] · [mvu_plot] 표식과 이름 규칙으로 로어북 항목을 거른다 (원래 틀의 filterEntries). extra: 추가 호출의 프롬프트인가 */
export function filterBooks(books: Lore[], chat: Chat, extra: boolean): Lore[] {
  const E = eff(chat); if (E.mode !== 'extra') return books;
  const charIds = new Set(charsOf(chat).flatMap(c => c.loreIds || [])), primary = primaryBook(chat);
  const supported = new Set<string>(), tagged = (b: Lore) => (b.entries || []).some(e => UPD.test(String(e.name || '')) || PLOT.test(String(e.name || '')));
  const drop = (name: string) => { const u = UPD.test(name), p = PLOT.test(name); return extra ? p && !u : !p && u; };
  const supportedOn = !!primary && tagged(primary);
  const white = [compileRx(E.white), compileRx(E.cardWhite)].filter((x): x is RegExp => !!x), black = [compileRx(E.black), compileRx(E.cardBlack)].filter((x): x is RegExp => !!x);
  const test = (rx: RegExp, s: string) => { rx.lastIndex = 0; return rx.test(s); };
  const out: Lore[] = [];
  for (const b of books) { if (tagged(b)) supported.add(b.id); }
  for (const b of books) {
    const isChar = charIds.has(b.id);
    if (!isChar && !supportedOn) { out.push(b); continue; }   // 캐릭터 로어북이 표식을 쓰지 않으면 다른 로어북은 그대로
    if (!isChar && extra && !supported.has(b.id)) continue;   // 추가 호출에는 표식을 쓰는 로어북만
    let entries = (b.entries || []).filter(e => !drop(String(e.name || '')));
    if (extra && supportedOn && (white.length || black.length)) entries = entries.filter(e => { const n = String(e.name || ''); if (UPD.test(n)) return true; if (white.length && !white.some(r => test(r, n))) return false; return !black.some(r => test(r, n)); });
    out.push(entries.length === (b.entries || []).length ? b : { ...b, entries });
  }
  return out;
}


/** 로어북 거르기가 지금 추가 호출 중인가 (프리셋 꼴로 프롬프트를 만들 때) */
export const extraPhase = () => extraNow;

// ── 답을 받은 뒤 (원래 틀의 onMessageReceived · 자동 정리) ──
export function onReceived(chat: Chat, msgs: Msg[], msg: Msg, force = false): Promise<void> {
  if (!usesMvu(chat, msgs)) return Promise.resolve();
  return track(chat, RUN().then(X => X.received(chat, msgs, msg, force)));
}

// ── 게임 모드가 만든 일 (전투 · 판정 기록, 시트에서 손으로 고친 값) ──
/** msg 의 변수를 make 가 준 명령으로 계산해 적는다: 앞 상태에서 (onTop 이면 그 메시지의 지금 변수 위에). 명령이 비어도 앞 상태를 그 메시지에 적는다.
 *  변수 갱신 틀의 같은 길(updateVariables)로 들어가므로 규칙 스크립트 · 이벤트 · 상태창이 그대로 따라온다. 변수가 없으면 false */
export function applyTo(chat: Chat | null | undefined, msg: Msg, make: (stat: Obj) => string, onTop = false): Promise<boolean> {
  if (!chat || cur.chat !== chat || !usesMvu(chat)) return Promise.resolve(false);
  const msgs = cur.msgs;
  return enqueue(chat, async () => {
    const i = msgs.indexOf(msg); if (!live(chat, msgs) || i < 0) return false;
    const own = onTop ? dataOf(msg) : null, base = own ? clone(own) : lastValidData(msgs, i); if (!base || base.stat_data === undefined) return false;
    const R = await runtime(), text = make(base.stat_data as Obj);
    if (text) await R.updateVariables(text, base, undefined, hostFor(chat));
    if (eff(chat).toChat) writeChat(chat, base);
    writeMsg(msg, base); await commit(chat, msgs); return true;
  });
}
/** 메시지 하나를 앞 상태에서 다시 계산한다 (운명 점으로 판정을 뒤집어 그 답변의 갈래가 바뀌었을 때) */
export function recalc(chat: Chat | null | undefined, msg: Msg): Promise<void> {
  if (!chat || cur.chat !== chat || !usesMvu(chat)) return Promise.resolve();
  const msgs = cur.msgs;
  return enqueue(chat, async () => { const i = msgs.indexOf(msg); if (!live(chat, msgs) || i < 0) return; const [R, X] = await Promise.all([runtime(), RUN()]); await X.handle(R, chat, msgs, i); await commit(chat, msgs); });
}
/** 이 대화(지금 연 대화)에 메시지 변수가 있는가 */
export const hasData = (chat: Chat | null | undefined) => !!chat && cur.chat === chat && lastValidIndex(cur.msgs) >= 0;

void KEYSET;
