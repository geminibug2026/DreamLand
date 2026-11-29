// 변수 갱신 틀(MVU)의 무거운 부분: 변수 채우기(initCheck) · 한 메시지 계산(handleVariablesInMessage) · 오래된 변수 정리 · 되살리기 · 추가 호출 · 장면 패널 단추의 일.
// 변수 갱신 틀을 쓰는 대화에서 처음 쓸 때 받는다 (켤 때 싣지 않게 app.ts 에서 떼어 냈다). 차례(enqueue) · 설정 · 표시 상태는 app.ts 에 있다
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Chat, Msg } from '../lib/types';
import { S, msgText, newMsg } from '../lib/core';
import { activeBooks, applyRegex, buildPrompt, macro, makeCtx, scanLore, streamChat, type PromptList, type PromptMsg, type Structured } from '../lib/engine';
import { setVarsOf, varsOf } from '../chat/msgVars';
import { cur } from '../chat/store';
import { chatApi } from '../chat/actions';
import { t } from '../i18n';
import { toast } from '../ui';
import { runtime, type Obj } from './engine';
import type { MvuData } from './types';
import { EV, HOLDER, KEYS, charsOf, clone, commit, compileRx, dataOf, eff, enqueue, filterBooks, gameLink, hostFor, initBooks, lastValidData, lastValidIndex, mxOf, onInitError, onReceived, primaryBook, pushFrames, queues, setExtraNow, usesMvu, writeChat, writeMsg, type LegacyInfo } from './app';

type R = Awaited<ReturnType<typeof runtime>>;

// ── 원래 틀의 initCheck: 새 대화의 변수 채우기 · 나중에 붙은 로어북의 초기 변수 합치기 ──
export async function initCheck(R: R, chat: Chat, msgs: Msg[]): Promise<boolean> {
  if (!msgs.length) { toast(t('mvu.toast.needGreeting'), 'err'); return false; }
  const variables: MvuData = lastValidData(msgs, msgs.length) ?? R.createEmptyGameData();
  if (!variables.initialized_lorebooks) variables.initialized_lorebooks = {};
  if (Array.isArray(variables.initialized_lorebooks)) variables.initialized_lorebooks = Object.fromEntries((variables.initialized_lorebooks as string[]).map(n => [n, []]));
  if (!variables.stat_data) variables.stat_data = {};
  if (!variables.schema) variables.schema = { extensible: false, properties: {}, type: 'object' };
  const books = initBooks(chat), updated = R.loadInitVarData(variables, books, mxOf(chat), onInitError);
  R.finishInit(variables, updated);
  if (!updated) return false;
  const E = eff(chat), host = hostFor(chat);
  if (E.toChat) Object.assign((chat.vars ||= {}) as unknown as Obj, clone(variables));
  if (msgs.length - 1 === 0) {
    // 첫 메시지만 있는 새 대화: 첫 인사의 후보마다 따로 채운다 (후보의 <initvar> 블록이 있으면 그것이 바탕)
    const m = msgs[0];
    for (let idx = 0; idx < m.swipes.length; idx++) {
      const text = m.swipes[idx].text || '';
      const cur0 = R.lo.correctlyMerge(clone(varsOf(m, idx) || {}), clone(variables)) as MvuData;
      const greet = R.greetingInitVar(text, mxOf(chat));
      if (greet) {
        cur0.stat_data = greet;
        cur0.initialized_lorebooks = { [primaryBook(chat)?.name || 'unknown']: [] };
        R.loadInitVarData(cur0, books, mxOf(chat), onInitError);
      }
      await host.emit(EV.INIT, cur0, idx);
      await R.updateVariables(text, cur0, undefined, host);
      setVarsOf(m, cur0, idx);
    }
  } else setVarsOf(msgs[msgs.length - 1], variables);   // 이어지던 대화: 마지막 메시지에 얹는다
  if (E.notifyInit) toast(t('mvu.toast.init', { books: Object.keys(variables.initialized_lorebooks || {}).join(', ') || '-' }));
  return true;
}

const GAME_OPEN = '\n\n<UpdateVariable>\n', GAME_CLOSE = '\n</UpdateVariable>';

// ── 원래 틀의 handleVariablesInMessage: 한 메시지를 앞 상태에서 계산한다 ──
export async function handle(R: R, chat: Chat, msgs: Msg[], i: number): Promise<void> {
  const m = msgs[i], sw = m?.swipes[m.sw]; if (!m || !sw) return;
  const text = sw.text || '';
  if (m.role === 'assistant' && text.length < 5 && !gameLink.has?.(chat, m)) return;
  const variables = lastValidData(msgs, i === 0 ? 1 : i);
  if (!variables || variables.stat_data === undefined) return;
  const host = hostFor(chat);
  // 게임 모드: 답변의 게임 표시에서 나온 명령을 답변의 명령 뒤에 붙여 한 번에 계산한다 (이벤트 · 규칙 스크립트가 한 번만 돈다). 글에는 남기지 않는다
  let extra = '';
  if (m.role === 'assistant' && gameLink.reply) { try { extra = gameLink.reply(chat, msgs, i, variables.stat_data as Obj, () => R.extractCommands(host.macros(text)).map(c => R.lo.toPath(c.reason === 'json_patch' ? c.args[0] : R.pathFix(R.trimQuotesAndBackslashes(c.args[0]))))); } catch (e) { console.warn('[변수 갱신] 게임', e); } }
  await R.updateVariables(extra ? text + GAME_OPEN + extra + GAME_CLOSE : text, variables, undefined, host);
  if (m.role !== 'user') {
    const now0 = sw.text || '';
    const ctx = { variables, message_content: now0 };
    await host.emit(EV.BEFORE, ctx);
    const data = ctx.variables && typeof ctx.variables === 'object' ? ctx.variables : variables;
    Object.assign(variables, data);
    let nt = ctx.message_content !== now0 && typeof ctx.message_content === 'string' ? ctx.message_content : (sw.text || '');
    if (!nt.includes(HOLDER)) nt += '\n\n' + HOLDER;
    if (nt.includes('<status_current_variable>')) nt = nt.replace(/<(status_current_variable)>(?:(?!<\1>).)*<\/\1?>/gis, '');
    if (nt !== sw.text) { sw.text = nt; delete sw.tr; delete sw.thDataTr; }
  }
  if (eff(chat).toChat) writeChat(chat, variables);
  writeMsg(m, variables);
}

// ── 오래된 메시지의 변수 정리 (원래 틀의 자동 정리) ──
/** [start, end] 안에서 snapEvery 의 배수 자리는 기준점으로 남기고 나머지의 변수 칸을 지운다. 지운 메시지 수 */
export function cleanupRange(msgs: Msg[], start: number, end: number, every: number, keepLorebooks = false): number {
  let n = 0;
  msgs.slice(Math.max(0, start), end + 1).forEach((m, k) => {
    if (!m.swipes.some((_s, i) => varsOf(m, i) !== undefined)) return;
    let counted = false;
    m.swipes.forEach((_s, i) => {
      const v = varsOf(m, i);
      if (v === undefined) { setVarsOf(m, {}, i); S.touchMsgs(m); return; }
      if (v.snapshot === true) return;
      if ((start + k) % every === 0) { v.snapshot = true; S.touchMsgs(m); return; }
      if (!counted) { counted = true; n++; }
      const o = { ...v }; for (const key of KEYS) if (!(keepLorebooks && key === 'initialized_lorebooks')) delete o[key]; setVarsOf(m, o, i); S.touchMsgs(m);
    });
  });
  return n;
}
async function cleanupAfter(chat: Chat, msgs: Msg[], i: number) {
  const E = eff(chat); if (!E.cleanup || msgs.length % 5 !== 0) return;
  const old = i - E.keepRecent;
  if (old > 0) cleanupRange(msgs, Math.max(1, old - 2 - E.keepRecent * 2), old, Math.max(1, E.snapEvery));
}
const restoreWarned = new Set<string>();
/** 메시지를 지운 뒤: 최근 메시지에 변수가 없으면 기준점부터 다시 계산해 되살린다 (원래 틀의 restoreVariables) */
export async function restore(R: R, chat: Chat, msgs: Msg[]): Promise<boolean> {
  const E = eff(chat), last = msgs.length - 1; if (last < 1) return false;
  const lastN = Math.max(1, last - E.restoreRecent);
  // 주사위 · 안내 같은 시스템 메시지는 원래 변수를 갖지 않으므로 '변수가 빠진 메시지'로 치지 않는다
  let missing = -1; for (let i = last; i >= 0; i--) { const m = msgs[i]; if (m.role === 'system' || m.dice) continue; const v = varsOf(m); if (!v || v.stat_data === undefined || v.schema === undefined) { missing = i; break; } }
  if (lastN > missing) return false;
  const keepFrom = Math.max(1, last - E.keepRecent), snap = lastValidIndex(msgs, keepFrom);
  // 되살릴 기준점이 없다는 알림은 한 방에서 한 번만 (지울 때마다 다시 띄우지 않는다)
  if (snap === -1) { if (!restoreWarned.has(chat.id)) { restoreWarned.add(chat.id); toast(t('mvu.toast.restoreNone', { n: keepFrom })); } return false; }
  let variables = clone(dataOf(msgs[snap])!), changed = false;
  for (let i = snap + 1; i <= missing; i++) {
    await R.updateVariables(msgText(msgs[i]), variables, undefined, hostFor(chat));
    if (i >= keepFrom && !dataOf(msgs[i])) { writeMsg(msgs[i], variables); variables = clone(variables); changed = true; }
  }
  return changed;
}

export function legacyInfo(chat: Chat, msgs: Msg[]): LegacyInfo {
  const E = eff(chat), every = Math.max(1, E.snapEvery), end = msgs.length - 1 - E.keepRecent;
  let held = 0, size = 0, drop = 0, names: string[] = [], data: Record<string, unknown> | undefined;
  msgs.forEach((m, i) => {
    let has = false, goes = false;
    m.swipes.forEach((_s, k) => {
      const v = varsOf(m, k); if (!v || v.stat_data === undefined) return;
      has = true; for (const key of KEYS) if (v[key] !== undefined) { try { size += JSON.stringify(v[key]).length; } catch { } }
      if (i >= 1 && i <= end && v.snapshot !== true && i % every !== 0) goes = true;
    });
    if (has) { held++; const d = varsOf(m)?.stat_data; if (d && typeof d === 'object') { data = d as Record<string, unknown>; names = Object.keys(d as object); } }
    if (goes) drop++;
  });
  return { name: charsOf(chat)[0]?.name || chat.name || '', held, total: msgs.length, size, names: names.filter(n => !/^[$_]/.test(n)), drop, recent: E.keepRecent, every, data };
}
/** 옛 대화(오래 이어진 대화)를 처음 열 때 한 번: 정리할지 묻는다 */
export async function legacyCleanup(chat: Chat, msgs: Msg[]): Promise<boolean> {
  const E = eff(chat), v1 = varsOf(msgs[1], 0);
  if (!E.cleanup || msgs.length <= E.keepRecent + 5 || !v1 || v1.stat_data === undefined || v1.ignore_cleanup !== undefined) return false;
  const { askLegacyCleanup } = await import('./Ui');
  const pick = await askLegacyCleanup(legacyInfo(chat, msgs));
  if (pick !== 'clean' && pick !== 'backup') { v1.ignore_cleanup = true; return true; }
  if (pick === 'backup') { const { chatToStJsonl } = await import('../lib/cards'); const { download } = await import('../lib/core'); download(`${chat.name || chat.id}.jsonl`, chatToStJsonl(chat, msgs, S.persona(chat)?.name || 'User', charsOf(chat)[0]?.name || 'Character'), 'application/jsonl'); }
  const n = cleanupRange(msgs, 1, msgs.length - 1 - E.keepRecent, Math.max(1, E.snapEvery));
  if (n > 0) toast(t('mvu.toast.cleaned', { n }));
  return true;
}

// ── 추가 호출 (따로 한 번 더 물어 변수 갱신 받기) ──
const TASK = `<must>
Variable update task:
  description: Stop role-playing right now. Do not continue, retell or rewrite the story. Your only job is to update the variables, following the given rules and format.
  reference: <past_observe> holds the latest part of the story. The variable values given earlier are the values from BEFORE that part happened.
  rule: As a neutral narrator, work out how the variables change after the story in <past_observe>, then output the update commands exactly as the variable update rules describe.
  format: |-
    $(output nothing except the <UpdateVariable> block)
    <UpdateVariable>
    ...$(follow the <UpdateVariable> format the rules already define)
    </UpdateVariable>
</must>`;
const HEAD = 'You keep the tracked variables of an interactive story up to date. You never write story text. Read the story information and the latest part of the story, then output only the variable update block that the rules ask for.';
const USER_INPUT = '遵循<must>指令';

/** 실리태번처럼 깊이로 끼워 넣는다: 0 = 대화 맨 뒤, 1 = 마지막 메시지 앞 … */
function injectAtDepth(list: PromptList, items: { depth: number; msg: PromptMsg }[]): PromptList {
  const out = [...list] as PromptList; const hist = out.map((m, k) => m.src === 'history' ? k : -1).filter(k => k >= 0);
  for (const it of [...items].sort((a, b) => a.depth - b.depth)) {
    const at = hist.length ? (it.depth === 0 ? hist[hist.length - 1] + 1 : hist[Math.max(0, hist.length - it.depth)]) : out.length;
    out.splice(at, 0, it.msg); for (let k = 0; k < hist.length; k++) if (hist[k] >= at) hist[k]++;
  }
  out.tc = list.tc; return out;
}
const strip = (s: string) => s.replaceAll('\n' + HOLDER, '').replaceAll(HOLDER, '');
/** 이번 추가 호출에 보낼 글 (프롬프트 꼴에 따라) */
function extraPrompt(chat: Chat, msgs: Msg[], i: number, task: string, E: ReturnType<typeof eff>): PromptList {
  const chars = charsOf(chat), char = chars[0], persona = S.persona(chat);
  const recent = msgs.slice(Math.max(0, i + 1 - Math.max(1, E.history)), i + 1);
  if (E.prompt === 'preset' || E.prompt === 'other') {
    // 지금(또는 고른) 프리셋의 꼴 그대로: 최근 메시지 몇 개 + "<must> 따르기" 사용자 말, 깊이 2 · 1 에 <past_observe> 표시, 맨 끝에 할 일
    const preset = (E.prompt === 'other' && S.get('presets', E.otherPreset)) || S.presetFor(chat);
    const built = buildPrompt({ chat, char, chars, persona, preset, msgs: [...recent, newMsg('user', USER_INPUT)], type: 'normal', commit: false, aux: true });
    const list = injectAtDepth(built.messages, [{ depth: 0, msg: { role: 'system', content: task } }, { depth: 2, msg: { role: 'system', content: '<past_observe>' } }, { depth: 1, msg: { role: 'system', content: '</past_observe>' } }]);
    for (const m of list) if (typeof m.content === 'string') m.content = strip(m.content);
    return list;
  }
  const ctx = makeCtx({ chat, char, chars, persona, msgs: msgs.slice(0, i + 1) });
  const hist = recent.filter(m => !m.hidden).map((m, k, a) => ({ role: m.role === 'system' ? 'system' : m.role, content: strip(applyRegex(msgText(m), { who: m.role === 'user' ? 'user' : 'ai', target: 'prompt', depth: a.length - 1 - k, charId: m.charId, ctx })), src: 'history' }) as PromptMsg);
  let lore: string[] = [];
  try { lore = scanLore(filterBooks(activeBooks(chat, chars, persona), chat, true), hist, ctx, { commit: false, char, persona }).map(e => strip(e.text)); } catch (e) { console.warn('[변수 갱신] 로어북', e); }
  const sys = (content: string): PromptMsg => ({ role: 'system', content });
  const list: PromptMsg[] = [sys(HEAD), sys('<additional_information>'), ...(persona?.description ? [sys(macro(persona.description, ctx))] : []), ...(char ? [sys(macro(char.description, ctx))] : []), ...lore.map(sys), sys('</additional_information>'), sys('<past_observe>'), ...hist, sys('</past_observe>'), sys(task), { role: 'user', content: USER_INPUT }];
  return list.filter(m => String(m.content || '').trim()) as PromptList;
}
const FORMAT_JSON = '\n You are in formatted-output mode. Do not output <UpdateVariable> tags, markdown, or prose. Return only a JSON object matching the provided json_schema: {"analysis":"...","json_patch":[...]}. Put MVU JsonPatch dialect operations in `json_patch`.';
/** 추가 호출 한 번: 받은 답을 갱신 블록으로. 못 받으면 던진다 */
async function askOnce(R: R, chat: Chat, list: PromptList, E: ReturnType<typeof eff>, signal: AbortSignal, validate?: (b: string) => Promise<string | null>): Promise<string> {
  const conn = S.helperConn('mvu', chat); if (!conn) throw new Error(t('mvu.toast.noConn'));
  const structured: Structured | undefined = E.format === 'tool' ? { tool: R.MVU_TOOL } : E.format === 'json' ? { json: { name: R.MVU_JSON_PATCH_RESPONSE_SCHEMA.name, schema: R.MVU_JSON_PATCH_RESPONSE_SCHEMA.value as Obj } } : E.format === 'json_v4' ? { jsonObject: true } : undefined;
  const P = { ...S.presetFor(chat).params, stream: false, maxTokens: E.maxTokens, prefill: '', stop: [], lowThink: true, ...(structured ? { structured } : {}) };
  const r = await streamChat(conn, P, list, { signal, label: 'mvu' });
  let out = r.text;
  if (E.format === 'tool') out = R.extractFromToolArgs(r.tool) ?? r.text;
  else if (E.format === 'json' || E.format === 'json_v4') out = R.extractFromFormattedOutput(r.text) ?? r.text;
  if (validate) {
    let block = out;
    if (!R.extractCommands(block).length) { try { block = R.parseAndValidateExtraModelResult(out) ?? out; } catch { /* 그대로 검사 */ } }
    const bad = await validate(block); if (bad) throw new Error(bad); return block;
  }
  const block = R.parseAndValidateExtraModelResult(out);
  if (!block) throw new Error(t('mvu.toast.noBlock'));
  return block;
}
/** 추가 호출 (설정한 부르는 법대로 다시 해 보거나 여러 번 함께). 못 받으면 null */
export async function askExtra(chat: Chat, msgs: Msg[], i: number, o: { task?: string; tail?: string; validate?: (block: string) => Promise<string | null> } = {}): Promise<string | null> {
  const R = await runtime(), E = eff(chat);
  if (!S.helperConn('mvu', chat)) { toast(t('mvu.toast.noConn'), 'err'); return null; }
  let task = (o.task || TASK) + (o.tail ? '\n' + o.tail : '');
  if (E.format === 'tool') task += `\n use \`${R.MVU_TOOL_NAME}\` tool to update variables.`;
  else if (E.format === 'json') task += FORMAT_JSON;
  else if (E.format === 'json_v4') task += '\n You are in formatted-output mode. Do not output <UpdateVariable> tags, markdown, or prose. Return only a JSON object: {"analysis":"...","json_patch":[...]}. Put MVU JsonPatch dialect operations in `json_patch`. Return exactly one JSON object that conforms to this schema:' + JSON.stringify(R.MVU_JSON_PATCH_RESPONSE_SCHEMA.value);
  setExtraNow(true); setExtraFlag(chat, true); pushFrames();
  let last: unknown = null;
  try {
    const list = extraPrompt(chat, msgs, i, task, E), n = Math.max(1, E.tries);
    const one = (ac: AbortController) => askOnce(R, chat, list, E, ac.signal, o.validate);
    const together = async (k: number) => { const acs = Array.from({ length: k }, () => new AbortController()); try { return await Promise.any(acs.map(one)); } finally { for (const a of acs) a.abort(); } };
    if (E.strategy === 'parallel') { try { return await together(n); } catch (e) { last = e instanceof AggregateError ? e.errors.at(-1) : e; } }
    else if (E.strategy === 'oneThenParallel') {
      try { return await one(new AbortController()); } catch (e) { last = e; }
      if (n > 1) { try { return await together(n - 1); } catch (e) { last = e instanceof AggregateError ? e.errors.at(-1) : e; } }
    } else for (let k = 0; k < n; k++) { try { return await one(new AbortController()); } catch (e) { last = e; } }
  } finally { setExtraNow(false); setExtraFlag(chat, false); pushFrames(); }
  toast(t('mvu.toast.extraFail', { err: String((last as Error)?.message || last || '').split('\n')[0].slice(0, 200) }), 'err');
  return null;
}
/** 전역 변수 extra_analysis (카드의 템플릿이 추가 호출 중인지 본다) */
function setExtraFlag(chat: Chat, on: boolean) { if (!usesMvu(chat)) return; const g = (S.settings.globalVars ||= {}) as Record<string, unknown>; g.extra_analysis = on; }

const isSendas = (chat: Chat, m: Msg) => m.role === 'assistant' && !!m.charId && !(chat.charIds || []).includes(m.charId);

export async function received(chat: Chat, msgs: Msg[], msg: Msg, force: boolean): Promise<void> {
  const i = msgs.indexOf(msg); if (i < 0) return;
  const E = eff(chat), sw = msg.swipes[msg.sw], text = sw?.text || '';
  if (!E.sendas && isSendas(chat, msg)) return;
  if (text.length < 5 && !gameLink.has?.(chat, msg)) return;
  const R = await runtime();
  if (E.mode === 'extra') {
    if (msgs.length <= 1) return;
    if (!force) {
      const trig = compileRx(E.trigger);
      if (!E.auto) return;
      if (E.minLen > 0 && Array.from(text.trim()).length < E.minLen) { toast(t('mvu.toast.short')); return; }
      if (trig && !trig.test(text)) { toast(t('mvu.toast.noTrigger')); return; }
    }
    await (queues.get(chat.id) || Promise.resolve());
    const live0 = cur.chat === chat; if (live0) chatApi.setStatus(t('mvu.status.extra'));
    try { const block = await askExtra(chat, msgs, i); if (block && sw) sw.text = (sw.text || '').trimEnd() + '\n\n' + block; }
    finally { if (live0) chatApi.setStatus(''); }
  }
  if (cur.chat !== chat) return;
  await enqueue(chat, async () => { try { await handle(R, chat, msgs, i); await cleanupAfter(chat, msgs, i); } catch (e) { console.error('[변수 갱신]', e); } pushFrames(); });
}

// ── 손으로 하는 일 (장면 패널의 단추) ──
const lastIdx = () => cur.msgs.length - 1;
/** 마지막 메시지의 변수를 지우고 다시 계산 (원래 틀의 "重新处理变量") */
export async function reprocessLast() {
  const chat = cur.chat; if (!chat || lastIdx() < 1) return;
  const msgs = cur.msgs, m = msgs[lastIdx()];
  await enqueue(chat, async () => {
    const R = await runtime(), v = { ...(varsOf(m) || {}) }; for (const k of ['stat_data', 'delta_data', 'display_data', 'schema']) delete v[k]; setVarsOf(m, v);
    await handle(R, chat, msgs, msgs.indexOf(m)); await commit(chat, msgs);
  });
  toast(t('mvu.toast.redone'));
}
/** 로어북의 초기 변수를 다시 읽어 마지막 메시지의 변수에 합친다 (설명 글도 새것으로) */
export async function reloadInit() {
  const chat = cur.chat; if (!chat) return;
  const ms = cur.msgs, li = lastValidIndex(ms, ms.length); if (li < 0) return toast(t('mvu.toast.noData'), 'err');
  await enqueue(chat, async () => {
    const R = await runtime(), base = R.createEmptyGameData();
    if (!R.loadInitVarData(base, initBooks(chat), mxOf(chat), onInitError)) { toast(t('mvu.toast.noInit'), 'err'); return; }
    R.reconcileAndApplySchema(base); R.cleanUpMetadata(base.stat_data);
    const old = dataOf(ms[li])!, merged: MvuData = { stat_data: R.lo.merge({}, base.stat_data, old.stat_data), schema: R.lo.merge({}, old.schema, base.schema), initialized_lorebooks: R.lo.merge({}, base.initialized_lorebooks, old.initialized_lorebooks), delta_data: old.delta_data };
    merged.display_data = R.lo.clone(merged.stat_data);
    R.updateDescriptions('', base.stat_data, old.stat_data, merged.stat_data);
    R.reconcileAndApplySchema(merged); R.cleanUpMetadata(merged.stat_data);
    setVarsOf(ms[ms.length - 1], merged);
    if (eff(chat).toChat) setChatAll(chat, merged);
    await commit(chat, ms);
    toast(t('mvu.toast.reloaded'));
  });
}
function setChatAll(chat: Chat, d: MvuData) { chat.vars = clone(d) as never; }
/** 추가 호출을 다시: 마지막 갱신 블록을 떼고 앞 상태로 돌린 뒤 다시 물어본다 */
export async function retryExtra() {
  const chat = cur.chat; if (!chat) return;
  if (eff(chat).mode !== 'extra') return toast(t('mvu.toast.notExtra'));
  const ms = cur.msgs, m = ms[lastIdx()]; if (!m) return;
  const sw = m.swipes[m.sw], s = sw.text || '', b = s.lastIndexOf('<UpdateVariable>');
  if (b >= 0) {
    const e = s.lastIndexOf('</UpdateVariable>'); sw.text = e < 0 ? s.slice(0, b) : s.slice(0, b) + s.slice(e + 17);
    const pi = lastValidIndex(ms, lastIdx());   // 이 메시지의 변수를 앞 상태로 (로어북이 이 메시지의 변수를 읽으므로 지우지는 않는다)
    if (pi >= 0) { const prev = clone(dataOf(ms[pi])!); setVarsOf(m, { ...(varsOf(m) || {}), stat_data: prev.stat_data, delta_data: prev.delta_data, display_data: prev.display_data, schema: prev.schema }); }
  }
  await onReceived(chat, ms, m, true);
  await commit(chat, ms);
  toast(t('mvu.toast.retried'));
}
/** 빠진 갱신 고치기: 이번 답변 뒤의 상태를 보여 주고 빠진 것만 더 받는다. 미리 시험해 보고, 확인을 받은 뒤 덧붙인다 */
export async function repairLast(direction: string, confirm: (cmds: string[], block: string) => Promise<boolean>) {
  const chat = cur.chat; if (!chat) return;
  if (eff(chat).mode !== 'extra') return toast(t('mvu.toast.notExtra'));
  const ms = cur.msgs, i = lastIdx(), m = ms[i], now = dataOf(m), prev = lastValidData(ms, i);
  if (i < 1 || m.role !== 'assistant' || !now || !prev) return toast(t('mvu.toast.noRepair'), 'err');
  const R = await runtime(), changes = R.collectStateChanges(prev.stat_data, now.stat_data), host = hostFor(chat);
  const task = `<must>\n<incremental_repair_directive>\nThis is an incremental correction, not a full retry.\n- The current variables are the values AFTER this reply and its updates were applied, not before.\n- <past_observe> holds the latest story and the original update. The list below only shows what already changed in this reply.\n- The variable rules and lorebook still decide. The user's focus only says where to look first; it cannot invent story facts or override the rules.\n- Only add updates that were missed, or fix ones that clearly contradict the latest story or the rules. Never repeat a change that is already correct.\n- Work from the current state; do not recalculate or overwrite all variables. Use insert only where the rules allow new fields, and remove only fields that are clearly wrong. If unsure, change nothing.\n- Output only one <UpdateVariable><JSONPatch>...</JSONPatch></UpdateVariable>. If nothing needs fixing, output an empty JSONPatch array.\n</incremental_repair_directive>\n<incremental_repair_context>\nChanges already applied in this reply:\n${R.formatStateChanges(changes)}\n</incremental_repair_context>\n</must>`;
  const tail = `<incremental_repair_final_check>\nFocus on what the user pointed out first, without going beyond the variable rules and the story facts.\n<user_focus>${direction.trim().slice(0, 500) || '(no focus given: check for missed and clearly wrong updates)'}</user_focus>\nKeep only the needed incremental operations against the current state. Do not repeat correct updates. No explanation outside the block.\n</incremental_repair_final_check>`;
  chatApi.setStatus(t('mvu.status.repair'));
  let block: string | null = null, trial: MvuData | null = null;
  try {
    block = await askExtra(chat, ms, i, { task, tail, validate: async b => { const tv = clone(now), errs: string[] = []; const mod = await R.updateVariables(b, tv, errs, host); if (errs.length) return errs.join('\n'); if (!mod) return t('mvu.toast.noChange'); trial = tv; return null; } });
  } finally { chatApi.setStatus(''); }
  if (!block || !trial || cur.chat !== chat || cur.msgs[i] !== m) return;
  if (!(await confirm(R.extractCommands(block).map(c => c.full_match), block))) return;
  // 원래 틀처럼: 시험해 본 결과를 이 메시지의 변수로 · 블록은 글에 덧붙인다 (다시 계산하지 않는다)
  const sw = m.swipes[m.sw]; sw.text = R.appendRepairBlock(sw.text || '', block);
  writeMsg(m, trial); if (eff(chat).toChat) writeChat(chat, trial);
  await commit(chat, ms);
  toast(t('mvu.toast.repaired'));
}

// ── 옛 기능 단추 (원래 틀의 "快照楼层" · "重演楼层" · "清除旧楼层变量") ──
/** n 번째 메시지(0 부터)를 기준점으로 남긴다 (자동 정리가 지우지 않는다) */
export async function snapshotAt(n: number) {
  const chat = cur.chat, m = cur.msgs[n]; if (!chat || !m) return toast(t('mvu.toast.badFloor', { n }), 'err');
  m.swipes.forEach((_s, i) => { const v = varsOf(m, i); if (v) v.snapshot = true; });
  await commit(chat, cur.msgs); toast(t('mvu.toast.snapshot', { n }));
}
/** from 번째 메시지의 변수에서 시작해 (from, to] 의 글을 차례로 다시 읽고 결과를 to 번째에 적는다 */
export async function replay(from: number, to: number) {
  const chat = cur.chat, ms = cur.msgs; if (!chat) return;
  const start = dataOf(ms[from]); if (!start) return toast(t('mvu.toast.replayNoData', { n: from }), 'err');
  await enqueue(chat, async () => {
    const R = await runtime(); let v = clone(start), k = 0;
    for (let i = from + 1; i <= to && i < ms.length; i++) { await R.updateVariables(msgText(ms[i]), v, undefined, hostFor(chat)); if (++k % 50 === 0) toast(t('mvu.toast.replaying', { k, n: to - from })); }
    writeMsg(ms[to], v); v = clone(v);
    await commit(chat, ms); toast(t('mvu.toast.replayed', { n: to, k }));
  });
}
/** 마지막 depth 개를 뺀 앞 메시지들의 변수를 지운다 (기준점 간격 자리는 남긴다) */
export async function cleanupOld(depth: number) {
  const chat = cur.chat, ms = cur.msgs; if (!chat) return;
  const E = eff(chat), every = Math.max(1, E.snapEvery);
  ms.slice(1, -depth - 1).forEach((m, k) => {
    if (!m.swipes.some((_s, i) => varsOf(m, i) !== undefined)) return;
    m.swipes.forEach((_s, i) => {
      const v = varsOf(m, i); if (v === undefined) { setVarsOf(m, {}, i); return; }
      if (v.snapshot === true) return;
      if ((k + 1) % every === 0) { v.snapshot = true; return; }
      const o = { ...v }; for (const key of ['stat_data', 'display_data', 'delta_data', 'schema']) delete o[key]; setVarsOf(m, o, i);
    });
  });
  await commit(chat, ms); toast(t('mvu.toast.cleanedDepth', { n: depth }));
}
