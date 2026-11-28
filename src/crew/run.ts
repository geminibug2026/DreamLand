// 막후 조수의 호출: 답장 전 · 뒤의 묶음 요청, 교정자 다시쓰기, 검토함에 넣을 제안. 막후를 켠 사람만 처음 쓸 때 받는다 (켤 때 싣지 않게 logic.ts 에서 떼어 냈다)
import type { Char, Msg } from '../lib/types';
import { S, emit, msgText, now, uid } from '../lib/core';
import { quickCall, tokens } from '../lib/engine';
import { chatApi } from '../chat/actions';
import { inCall } from '../call/logic';
import { toast } from '../ui';
import { t, getLang } from '../i18n';
import type { CrewChat, CrewDef, CrewSwipe, LogItem, SeatLine } from './types';
import { SEAT_STYLES, seatsOf } from './builtin';
import { runBatch, runRewrite, type Call, type Pass, type Story, type Task } from './batch';
import { asText, checkReply, hash, rewriteOk, type Issue } from './text';
import { stripProps } from './props';
import { addLog, bookOf, cfg, clip, defs, due, everyOf, nameOf, promptOf, saveChat, st, turnOf, visible } from './logic';

const isAbort = (e: unknown) => e instanceof Error && e.name === 'AbortError';
const errMsg = (e: unknown) => e instanceof Error ? e.message : String(e);

// ════════ 모델에 보낼 재료 ════════
const charsOf = (chat: CrewChat) => chat.charIds.map(id => S.get('chars', id)).filter((c): c is Char => !!c);
function story(chat: CrewChat, msgs: Msg[], depth: number, latest?: string): Story {
  const chars = charsOf(chat), p = S.persona(chat), user = p?.name || S.settings.userNameFallback || 'User';
  const vis = visible(msgs), body = latest != null ? vis.slice(0, -1) : vis;
  return {
    cast: chars.map(c => `${c.name}: ${clip([c.description, c.personality].filter(Boolean).join(' '), 700)}`).join('\n') || '(none)',
    player: `${user}${p?.description ? ': ' + clip(p.description, 300) : ''}`,
    recent: body.slice(-depth).map(m => `${m.role === 'user' ? user : m.name || chars.find(c => c.id === m.charId)?.name || 'Character'}${m.direct ? ' (author direction)' : ''}: ${clip(stripProps(msgText(m)), 1400)}`).join('\n\n') || '(the story has not started)',
    ...(latest != null ? { latest: clip(stripProps(latest), 6000) } : {}),
  };
}
/** {{char}} · {{user}} 만 채운다 (조수 프롬프트는 본문 매크로를 다 돌리지 않는다 — 부작용이 있는 매크로가 헛돌지 않게) */
const fill = (s: string, chat: CrewChat, more: Record<string, string> = {}) => {
  const v: Record<string, string> = { char: charsOf(chat)[0]?.name || 'the character', user: S.persona(chat)?.name || S.settings.userNameFallback || 'User', ...more };
  return s.replace(/\{\{(\w+)\}\}/g, (m, k: string) => v[k] ?? m);
};
/** 내장 조수가 저마다 더 받는 자료 */
function extraOf(d: CrewDef, chat: CrewChat): string {
  const s = st(chat);
  if (d.kind === 'seats') return `<audience>\n${seatsOf(chat.id, getLang()).map((a, i) => `${i}. ${a.nick} — ${a.trait}`).join('\n')}\n</audience>`;
  if (d.kind === 'growth') return `<character_sheets>\n${charsOf(chat).map(c => `<sheet name="${c.name}">\n<description>\n${clip(c.description, 3000)}\n</description>\n<personality>\n${clip(c.personality, 1500)}\n</personality>\n<scenario>\n${clip(c.scenario, 1500)}\n</scenario>\n</sheet>`).join('\n')}\n</character_sheets>`;
  if (d.kind === 'keeper') { const b = bookOf(chat); return `<existing_entries>\n${b?.entries.map(e => `- ${e.name || e.keys[0]} [${e.keys.join(', ')}]: ${clip(e.content, 240)}`).join('\n') || '(none yet)'}\n</existing_entries>`; }
  if (d.kind === 'scale') return `<compass>\n${s.scale?.arc ? `arc: ${s.scale.arc}\nnext: ${s.scale.next}` : '(not set yet — this is your first reading)'}\n</compass>`;
  return '';
}
function taskOf(d: CrewDef, chat: CrewChat): Task {
  const c = cfg(), more: Record<string, string> = d.kind === 'seats' ? { lines: `${Math.max(3, Math.min(6, +c.seats.lines || 4))}`, style: c.seats.style === 'custom' ? (c.seats.custom.trim() || SEAT_STYLES.serial) : SEAT_STYLES[c.seats.style] || SEAT_STYLES.serial } : {};
  const shape = d.builtin ? '' : d.out === 'json' ? '\nout: a JSON value as the task describes.' : '\nout: plain text (a JSON string).';
  return { id: d.id, name: d.builtin ? d.id : d.name, prompt: fill(promptOf(d), chat, more) + (/\bout:/.test(promptOf(d)) ? '' : shape), memo: st(chat).memo?.[d.id], extra: extraOf(d, chat) };
}
const caller = (chat: CrewChat, tally: { in: number; out: number }, signal?: AbortSignal): Call => async (system, user, maxTokens) => {
  const conn = S.helperConn('crew', chat); if (!conn) throw new Error(t('crew.err.noConn'));
  tally.in += tokens(system) + tokens(user);
  const out = await quickCall(system, user, { maxTokens, signal, conn, lowThink: true });
  tally.out += tokens(out); return out;
};
const short = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clip(asText(v), 900)]));

/** 조수 여럿을 요청 하나로 돌리고 기록을 남긴다. 실패해도 던지지 않는다 (본문 답장을 막지 않게) */
async function batch(list: CrewDef[], chat: CrewChat, msgs: Msg[], phase: LogItem['phase'], turn: number, o: { latest?: string; signal?: AbortSignal } = {}) {
  const t0 = now(), tally = { in: 0, out: 0 }, ids = list.map(d => d.id);
  const depth = Math.max(8, Math.min(24, Math.max(...list.map(d => everyOf(d))) * 2 + 2)), max = Math.min(4000, 250 + list.reduce((a, d) => a + (d.max || 300), 0));
  try {
    const r = await runBatch(caller(chat, tally, o.signal), list.map(d => taskOf(d, chat)), story(chat, msgs, depth, o.latest), max);
    const s = st(chat); s.memo ||= {}; s.last ||= {};
    for (const id of Object.keys(r.out)) { if (r.out[id].memo) s.memo[id] = r.out[id].memo; s.last[id] = turn; }
    await addLog(chat.id, { ts: now(), turn, phase, ids, tokIn: tally.in, tokOut: tally.out, ms: now() - t0, ok: r.ok, note: r.ok ? (r.tries > 1 ? t('crew.log.retried') : '') : t('crew.log.badJson'), out: r.ok ? short(Object.fromEntries(Object.entries(r.out).map(([k, v]) => [k, v.out]))) : { raw: clip(r.raw, 900) } });
    return r.out;
  } catch (e) {
    if (!isAbort(e)) { console.warn('[막후]', e); await addLog(chat.id, { ts: now(), turn, phase, ids, tokIn: tally.in, tokOut: tally.out, ms: now() - t0, ok: false, note: errMsg(e).slice(0, 200) }); }
    return {};
  }
}

// ════════ 답장 전 ════════
/** 다시 생성하면 직전 메시지가 같다 — 그때는 앞서 받은 결과를 그대로 쓴다 (호출을 아낀다) */
const anchorKey = (msgs: Msg[], type: string) => { const v = visible(msgs), a = type === 'regen' ? v[v.length - 2] : v[v.length - 1]; return a ? `${a.id}:${a.sw}:${hash(msgText(a))}` : 'start'; };
export async function prepare({ chat: c0, msgs, type, signal }: { chat: unknown; msgs: Msg[]; type: string; signal?: AbortSignal }, only?: CrewDef) {
  const chat = c0 as CrewChat;
  if (!cfg().on || type === 'impersonate' || type === 'continue' || inCall(chat)) return;
  const s = st(chat), again = type === 'regen', turn = turnOf(msgs) + (again ? 0 : 1), key = anchorKey(msgs, type);
  let list = only ? [only] : defs().filter(d => d.phase === 'before' && due(d, chat, msgs, turn, again));
  if (!s.pre || s.pre.key !== key) s.pre = { key, out: s.pre?.out || {}, ran: [] };
  else if (!only) list = list.filter(d => !s.pre!.ran?.includes(d.id));
  if (!list.length) return;
  if (!only) chatApi.setStatus(t('crew.status.before', { names: list.map(nameOf).join(' · ') }));
  const out = await batch(list, chat, msgs, only ? 'manual' : 'before', turn, { signal });
  for (const d of list) {
    const r = out[d.id]; if (!r) continue;
    (s.pre.ran ||= []).push(d.id);
    if (d.kind === 'scale') { const j = (r.out && typeof r.out === 'object' ? r.out : {}) as Record<string, unknown>; if (typeof j.arc === 'string' && j.arc.trim()) s.scale = { arc: clip(j.arc, 400), next: clip(j.next, 400), cue: clip(j.cue, 500), turn }; }
    else s.pre.out[d.id] = clip(asText(r.out), 2000);
  }
  await saveChat(chat); emit('crew:changed');
}

// ════════ 답장 뒤 ════════
/** 열린 대화면 화면의 메시지를, 아니면 저장된 것을 읽어 그 스와이프를 고치고 저장한다. 그사이 글이 바뀌었으면(다시 생성 · 편집) 손대지 않는다 */
async function commit(chat: CrewChat, msgId: string, sw: number, text: string, fn: (s: CrewSwipe) => void): Promise<boolean> {
  const c = chatApi.current(), open = c.chat?.id === chat.id, list = open ? c.msgs : await S.msgs(chat.id);
  const s = list.find(m => m.id === msgId)?.swipes[sw] as CrewSwipe | undefined;
  if (!s || s.text !== text) return false;
  fn(s);
  if (open) { await chatApi.save(); chatApi.redraw(); } else await S.saveMsgs(chat, list);
  return true;
}
const prevReply = (msgs: Msg[], m: Msg) => { for (let i = msgs.indexOf(m) - 1; i >= 0; i--) if (msgs[i].role === 'assistant' && !msgs[i].hidden) return msgText(msgs[i]); return ''; };
/** 금지어 자동 다시 생성(흐름)이 이 답장을 버릴 참이면 교정자는 물러선다 — 둘이 같은 답장을 붙잡지 않게 */
function autoSwipeWill(text: string) {
  const a = (S.settings.auto as { swipe?: { on?: boolean; minLen?: number; words?: string[]; threshold?: number } } | undefined)?.swipe; if (!a?.on) return false;
  const low = text.toLowerCase(), hits = (a.words || []).filter(w => String(w).trim() && low.includes(String(w).trim().toLowerCase())).length;
  return (+(a.minLen || 0) > 0 && text.trim().length < +(a.minLen || 0)) || hits >= Math.max(1, +(a.threshold || 1));
}
export const issuesOf = (chat: CrewChat, text: string, prev: string): Issue[] => { const p = cfg().proof; return checkReply(stripProps(text), stripProps(prev), { words: p.words, repeat: p.repeat, opener: p.opener, speakFor: p.speakFor, user: S.persona(chat)?.name }); };

/** 다시쓰기 한 번: 교정자(코드 검사에 걸렸을 때만)와 다시쓰기 맞춤 조수를 한 요청에 차례로 싣는다. 고친 글을 돌려준다 (안 고쳤으면 '') */
async function rewrite(list: CrewDef[], chat: CrewChat, msgs: Msg[], m: Msg, sw: number, turn: number, manual = false): Promise<string> {
  const s0 = m.swipes[sw] as CrewSwipe, text = s0.text, prev = prevReply(msgs, m), passes: Pass[] = [], ids: string[] = [];
  for (const d of list) {
    if (d.kind === 'proof') {
      if (s0.crewKept && !manual) continue;
      const is = issuesOf(chat, text, prev); if (!is.length) { if (manual) toast(t('crew.proof.clean'), 'ok'); continue; }
      passes.push({ name: 'line edit', prompt: fill(promptOf(d), chat), flags: is.map(i => `- ${i.kind}: ${i.detail}`).join('\n') }); ids.push(d.id);
    } else { passes.push({ name: d.name, prompt: fill(d.prompt, chat) }); ids.push(d.id); }
  }
  if (!passes.length) return '';
  const t0 = now(), tally = { in: 0, out: 0 }, log = (ok: boolean, note: string, out?: Record<string, string>) => addLog(chat.id, { ts: now(), turn, phase: manual ? 'manual' : 'rewrite', ids, tokIn: tally.in, tokOut: tally.out, ms: now() - t0, ok, note, out });
  chatApi.setStatus(t('crew.status.rewrite'));
  try {
    const r = await runRewrite(caller(chat, tally), passes, text, clip(prev, 3000), Math.min(8000, Math.round(tokens(text) * 1.6) + 400));
    const s = st(chat); s.last ||= {}; for (const id of ids) s.last[id] = turn;
    if (!r.ok) { await log(false, t('crew.log.badJson'), { raw: clip(r.raw, 600) }); return ''; }
    if (!r.editNeeded) { await log(true, t('crew.log.noEdit')); if (manual) toast(t('crew.log.noEdit')); return ''; }
    if (!rewriteOk(text, r.text)) { await log(false, t('crew.log.rejected', { a: text.length, b: r.text.trim().length }), { text: clip(r.text, 600) }); if (manual) toast(t('crew.log.rejected', { a: text.length, b: r.text.trim().length }), 'err'); return ''; }
    const next = r.text.trim(), done = await commit(chat, m.id, sw, text, x => { x.crewOrig ??= text; x.text = next; x.crewFix = r.changes.length ? r.changes : [t('crew.proof.fixed')]; delete x.tr; x.showTr = false; });
    await log(done, done ? r.changes.join(' · ') : t('crew.log.moved'), { text: clip(next, 900) });
    return done ? next : '';
  } catch (e) { if (!isAbort(e)) { console.warn('[막후 · 다시쓰기]', e); await log(false, errMsg(e).slice(0, 200)); } return ''; } finally { chatApi.setStatus(''); }
}

/** 객석이 낸 줄을 다듬는다: 자리 번호가 맞고 글이 있는 것만, 여섯 줄까지 */
export function cleanSeats(v: unknown, n: number): SeatLine[] {
  const a = Array.isArray(v) ? v : Array.isArray((v as { lines?: unknown })?.lines) ? (v as { lines: unknown[] }).lines : [];
  return a.map(x => x as { who?: unknown; text?: unknown }).filter(x => x && typeof x.text === 'string' && x.text.trim()).map(x => ({ who: Math.abs(Math.round(+(x.who as number) || 0)) % n, text: String(x.text).trim().slice(0, 280) })).slice(0, 6);
}
const FIELDS = ['description', 'personality', 'scenario'];
/** 제안을 검토함에 넣는다 (같은 제안은 다시 넣지 않는다) */
function propose(chat: CrewChat, kind: string, out: unknown, turn: number): number {
  const s = st(chat), pend = (s.pending ||= []), j = (out && typeof out === 'object' ? out : {}) as Record<string, unknown>; let n = 0;
  if (kind === 'growth') for (const e of (Array.isArray(j.edits) ? j.edits : []) as Record<string, unknown>[]) {
    const ch = charsOf(chat).find(c => c.name.trim().toLowerCase() === String(e.char || '').trim().toLowerCase()) || (charsOf(chat).length === 1 ? charsOf(chat)[0] : null), field = String(e.field || ''), oldText = String(e.oldText || ''), newText = String(e.newText || '').trim();
    if (!ch || !FIELDS.includes(field) || !newText || newText === oldText.trim() || String(ch[field] || '').includes(newText)) continue;
    if (pend.some(p => p.kind === 'card' && p.charId === ch.id && p.field === field && p.newText === newText)) continue;
    pend.push({ id: uid(), kind: 'card', turn, ts: now(), charId: ch.id, field, oldText, newText, reason: clip(e.reason, 300) }); n++;
  }
  if (kind === 'keeper') for (const e of (Array.isArray(j.entries) ? j.entries : []) as Record<string, unknown>[]) {
    const name = String(e.name || '').trim(), content = String(e.content || '').trim(), keys = (Array.isArray(e.keys) ? e.keys : []).map(k => String(k).trim()).filter(Boolean).slice(0, 6);
    if (!name || !content || pend.some(p => p.kind === 'lore' && p.name?.toLowerCase() === name.toLowerCase() && p.content === content)) continue;
    pend.push({ id: uid(), kind: 'lore', turn, ts: now(), action: e.action === 'update' ? 'update' : 'add', name, keys: keys.length ? keys : [name], content }); n++;
  }
  return n;
}
/** 답장 뒤의 일: 다시쓰기(최대 1회) → 나머지 조수 묶음(최대 1회) */
export async function after(chat: CrewChat, m: Msg, type: string, only?: CrewDef) {
  if (!cfg().on || type === 'impersonate' || m.role !== 'assistant' || inCall(chat)) return;
  const c = chatApi.current(), msgs = c.chat?.id === chat.id ? c.msgs : await S.msgs(chat.id), sw = m.sw, again = type !== 'normal', turn = turnOf(msgs);
  let text = m.swipes[sw]?.text || ''; if (!text.trim()) return;
  const list = only ? [only] : defs().filter(d => d.phase === 'after' && due(d, chat, msgs, turn, again));
  const rw = list.filter(d => d.out === 'rewrite'), rest = list.filter(d => d.out !== 'rewrite');
  if (rw.length && (only || !autoSwipeWill(text))) text = (await rewrite(rw, chat, msgs, m, sw, turn, !!only)) || text;
  if (rest.length) {
    if (only) chatApi.setStatus(t('crew.status.after', { names: rest.map(nameOf).join(' · ') }));
    try {
      const out = await batch(rest, chat, msgs, only ? 'manual' : 'after', turn, { latest: text }); let found = 0;
      const keep: Record<string, unknown> = {};
      for (const d of rest) {
        const r = out[d.id]; if (!r) continue;
        if (d.kind === 'seats') { const lines = cleanSeats(r.out, seatsOf(chat.id, getLang()).length); if (lines.length) keep.seats = lines; }
        else if (d.kind === 'growth' || d.kind === 'keeper') found += propose(chat, d.kind, r.out, turn);
        else keep[d.id] = d.out === 'json' ? r.out : clip(asText(r.out), 2000);
      }
      if (Object.keys(keep).length) await commit(chat, m.id, sw, text, s => { s.crew = { ...(s.crew || {}), ...keep }; });
      await saveChat(chat);
      if (found) toast(t('crew.review.arrived', { n: found }));
      if (keep.seats) emit('crew:seats', { chatId: chat.id, msgId: m.id });
    } finally { if (only) chatApi.setStatus(''); }
  }
  emit('crew:changed');
}
/** 조수 하나를 지금 돌린다 (간격과 상관없이). 답장 전 조수의 결과는 다음 답장에 쓰인다 */
export async function runNow(chat: CrewChat, d: CrewDef) {
  const { msgs, busy } = chatApi.current(); if (busy) return toast(t('crew.err.busy'));
  if (!cfg().on) return toast(t('crew.err.off'));
  if (d.free) return toast(t('crew.err.free'));
  if (d.phase === 'before') { chatApi.setStatus(t('crew.status.before', { names: nameOf(d) })); try { await prepare({ chat, msgs, type: 'normal' }, d); } finally { chatApi.setStatus(''); } }
  else { const m = [...msgs].reverse().find(x => x.role === 'assistant' && !x.hidden); if (!m) return toast(t('crew.err.noReply')); await after(chat, m, 'regen', d); }
  toast(t('crew.ran', { name: nameOf(d) }), 'ok');
}
