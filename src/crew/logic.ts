// 막후의 본체: 설정 · 누가 이번 턴에 일하는지 · 프롬프트 조각 · 제안 검토 · 실행 기록 (묶음 호출 · 결과를 스와이프와 대화에 적기는 ./run)
// 대화 화면에는 X 등록부 · 이벤트 · chatApi 로만 닿는다 (src/chat/actions.tsx 는 고치지 않는다)
import type { Lore, Msg } from '../lib/types';
import type { PromptInfo, PromptPiece } from '../lib/hooks';
import { DB, S, emit, msgText, newEntry, newLore, now, uid } from '../lib/core';
import { chatApi, roomName } from '../chat/actions';
import { inCall } from '../call/logic';
import { toast } from '../ui';
import { t } from '../i18n';
import type { Applied, ChatCrew, CrewCfg, CrewChat, CrewDef, CrewSwipe, LogItem, Mode, Proposal, SeatLine } from './types';
import { BUILTIN, PROPS_TEACH, SCALE_INJECT, SCALE_PUSH, SCALE_PUSH_BARE } from './builtin';
import { asText } from './text';

export const OWNER = 'crew';

// ════════ 설정 ════════
/** 처음 쓰는 금지어: 모델이 버릇처럼 쓰는 상투구 몇 개 (사용자가 고친다) */
export const DEFAULT_WORDS = ['shivers down', 'barely above a whisper', 'a mix of', 'ministrations', 'couldn\'t help but', 'little did'];
export function cfg(): CrewCfg {
  const c = (S.settings.crew ||= {}) as Partial<CrewCfg>;
  c.on ??= false; c.enabled ||= {}; c.every ||= {}; c.custom ||= []; c.prompts ||= {};
  c.seats = { style: 'serial', custom: '', lines: 4, ...(c.seats || {}) };
  c.proof = { words: [...DEFAULT_WORDS], repeat: true, opener: true, speakFor: true, ...(c.proof || {}) };
  return c as CrewCfg;
}
export const save = () => { S.set({ crew: cfg() }); emit('crew:changed'); };
export const defs = (): CrewDef[] => [...BUILTIN, ...cfg().custom];
export const defOf = (id: string) => defs().find(d => d.id === id);
/** 내장 조수의 이름과 설명은 화면 말에서 온다 */
export const nameOf = (d: CrewDef) => d.builtin ? t('crew.b.' + d.id + '.name') : d.name || d.id;
export const descOf = (d: CrewDef) => d.builtin ? t('crew.b.' + d.id + '.desc') : d.desc || '';
export const everyOf = (d: CrewDef) => Math.max(1, Math.round(+(cfg().every[d.id] ?? d.every) || 1));
export const promptOf = (d: CrewDef) => (d.builtin && cfg().prompts[d.id]?.trim()) || d.prompt;
export const st = (chat: CrewChat): ChatCrew => (chat.crew ||= {});
/** 이 대화에서 켜져 있는가: 대화에서 따로 정했으면 그것, 아니면 전체 설정 */
export const isOn = (d: CrewDef, chat?: CrewChat | null) => cfg().on && (chat?.crew?.on?.[d.id] ?? !!cfg().enabled[d.id]);
export const modeNow = (chat: CrewChat): Mode => chat.game?.on ? 'game' : chat.mode === 'talk' && !chat.scene?.on ? 'talk' : 'rp';
/** 턴 = 보이는 답장의 수 */
export const turnOf = (msgs: Msg[]) => msgs.filter(m => m.role === 'assistant' && !m.hidden).length;
export const saveChat = (chat: CrewChat) => S.save('chats', chat, true);
/** 대화별 스위치: true 켬 · false 끔 · null 전체 설정을 따름 */
export async function setChatOn(chat: CrewChat, id: string, v: boolean | null) { const s = st(chat); s.on ||= {}; if (v == null) delete s.on[id]; else s.on[id] = v; await saveChat(chat); emit('crew:changed'); }

// ════════ 누가 이번에 일하나 ════════ 낱말 → 간격 → (낱말이 없어도) 오래 쉬었으면
export const visible = (msgs: Msg[]) => msgs.filter(m => !m.hidden && m.role !== 'system');
export function due(d: CrewDef, chat: CrewChat, msgs: Msg[], turn: number, again = false): boolean {
  if (d.free || !isOn(d, chat) || !d.modes.includes(modeNow(chat))) return false;
  const last = st(chat).last?.[d.id];
  if (again && last === turn) return !d.once;   // 같은 턴을 다시 생성: 답장마다 붙는 조수만 다시 돈다
  const gap = last == null ? Infinity : turn - last, keys = (d.keywords || []).map(k => k.trim().toLowerCase()).filter(Boolean);
  if (keys.length) {
    const tail = visible(msgs).slice(-4).map(m => msgText(m).toLowerCase()).join('\n');
    if (!keys.some(k => tail.includes(k))) return !!d.maxSkip && gap >= Math.max(d.maxSkip, everyOf(d));
  }
  return gap >= everyOf(d);
}

// ════════ 실행 기록 ════════ kv 의 crewlog:<대화 id> 한 줄. 대화가 지워지면 같이 지운다
const logs = new Map<string, LogItem[]>();
export async function loadLog(chatId: string): Promise<LogItem[]> {
  if (!logs.has(chatId)) logs.set(chatId, ((await DB.get('kv', 'crewlog:' + chatId)) as { list?: LogItem[] } | undefined)?.list || []);
  return logs.get(chatId)!;
}
export async function addLog(chatId: string, it: LogItem) {
  const list = await loadLog(chatId); list.unshift(it); if (list.length > 80) list.length = 80;
  await DB.put('kv', { id: 'crewlog:' + chatId, list }); emit('crew:log', chatId);
}
export async function clearLog(chatId: string) { logs.set(chatId, []); await DB.del('kv', 'crewlog:' + chatId); emit('crew:log', chatId); }
export const dropChat = (chatId: string) => { logs.delete(chatId); void DB.del('kv', 'crewlog:' + chatId); };

export const clip = (s: unknown, n: number) => { const x = String(s ?? '').trim(); return x.length > n ? x.slice(0, n) + ' …' : x; };

// ════════ 모델에 보내는 일 (답장 전 · 뒤) ════════
// 묶음 요청 · 다시쓰기 · 제안 만들기는 ./run — 막후를 켠 사람만 처음 쓸 때 받는다 (켤 때 싣지 않게). 끈 사람은 끝까지 받지 않는다
type Run = typeof import('./run');
const RUN = () => import('./run');
/** 답장 전 조수들 (X.before) */
export async function prepare(...a: Parameters<Run['prepare']>) { if (!cfg().on) return; return (await RUN()).prepare(...a); }
/** 답장 뒤의 일: 다시쓰기(최대 1회) → 나머지 조수 묶음(최대 1회) */
export async function after(...a: Parameters<Run['after']>) { if (!cfg().on) return; return (await RUN()).after(...a); }
/** 조수 하나를 지금 돌린다 (간격과 상관없이) */
export async function runNow(...a: Parameters<Run['runNow']>) { return (await RUN()).runNow(...a); }


// ════════ 본문 프롬프트에 넣는 조각 ════════
/** 답장 뒤 조수가 남긴 "다음 턴에 넣을 글": 가장 최근 답장의 지금 스와이프에서 찾는다 — 스와이프를 넘기거나 지워도 어긋나지 않는다 */
function carried(id: string, msgs: Msg[], skipLast: boolean): string {
  for (let i = msgs.length - 1, first = true; i >= 0; i--) {
    const m = msgs[i]; if (m.role !== 'assistant' || m.hidden) continue;
    if (first && skipLast) { first = false; continue; } first = false;
    const v = (m.swipes[m.sw] as CrewSwipe | undefined)?.crew?.[id]; if (typeof v === 'string' && v) return v;
  }
  return '';
}
export function pieces(info: PromptInfo): PromptPiece[] {
  const chat = info.chat as CrewChat;
  if (!cfg().on || info.type === 'impersonate' || inCall(chat)) return [];
  const s = chat.crew || {}, mode = modeNow(chat), out: PromptPiece[] = [], live = (d: CrewDef) => isOn(d, chat) && d.modes.includes(mode);
  for (const d of defs()) {
    if (!live(d)) continue;
    if (d.kind === 'props') out.push({ where: 'end', src: '막후 · 소품', content: PROPS_TEACH });
    else if (d.kind === 'scale') { if (s.scale?.arc) out.push({ where: 'depth', depth: 1, order: 70, role: 'system', src: '막후 · 저울', content: SCALE_INJECT.replace('{{arc}}', s.scale.arc).replace('{{next}}', s.scale.next).replace('{{cue}}', s.scale.cue) }); }
    else if (d.out === 'inject') {
      const text = d.phase === 'before' ? s.pre?.out?.[d.id] : carried(d.id, info.msgs, info.type === 'regen');
      if (text) out.push({ where: d.where || 'depth', depth: d.depth ?? 1, order: 72, role: 'system', src: '막후 · ' + d.name, content: text });
    }
  }
  if (s.push) out.push({ where: 'depth', depth: 0, order: 210, role: 'system', src: '막후 · 밀어 주기', content: s.scale?.arc && live(defOf('scale')!) ? SCALE_PUSH : SCALE_PUSH_BARE });
  return out;
}
/** 밀어 주기: 다음 답장 한 번만. 답장이 오면 스스로 꺼진다 */
export async function setPush(chat: CrewChat, v: boolean) { st(chat).push = v || undefined; await saveChat(chat); emit('crew:changed'); }

/** 고친 답장을 원문으로 되돌린다 (다시 고치지 않게 표시해 둔다) */
export async function revertFix(m: Msg) {
  const s = m.swipes[m.sw] as CrewSwipe; if (s.crewOrig == null) return;
  s.text = s.crewOrig; delete s.crewOrig; delete s.crewFix; s.crewKept = true; delete s.tr; s.showTr = false;
  await chatApi.save(); chatApi.redraw();
}


// ════════ 검토: 받아들이기 · 거절 · 되돌리기 ════════
export const bookOf = (chat: CrewChat): Lore | undefined => S.get('lore', chat.crew?.loreId || '');
async function ensureBook(chat: CrewChat): Promise<Lore> {
  let b = bookOf(chat);
  if (!b) { b = newLore({ name: t('crew.keeper.book', { name: roomName(chat) }) }); await S.save('lore', b); st(chat).loreId = b.id; if (!chat.loreIds.includes(b.id)) chat.loreIds.push(b.id); await saveChat(chat); }
  return b;
}
const entryOf = (b: Lore | undefined, name?: string) => b?.entries.find(e => (e.name || '').trim().toLowerCase() === String(name || '').trim().toLowerCase());
/** 낡은 제안인가: 제안이 만들어진 뒤 카드가 바뀌어 바꿀 구절이 사라졌다 */
export function isStale(_chat: CrewChat, p: Proposal): boolean {
  if (p.kind !== 'card') return false;
  const ch = S.get('chars', p.charId || ''); if (!ch) return true;
  const cur = String(ch[p.field || ''] || '');
  return (!!p.oldText && !cur.includes(p.oldText)) || cur.includes(p.newText || '\u0000');
}
/** 제안이 바꾸려는 지금 글과 바뀐 뒤의 글 (검토 창의 비교에 쓴다) */
export function sidesOf(chat: CrewChat, p: Proposal): { before: string; after: string } {
  if (p.kind === 'card') return { before: p.oldText || '', after: p.newText || '' };
  return { before: entryOf(bookOf(chat), p.name)?.content || '', after: p.content || '' };
}
export async function accept(chat: CrewChat, p: Proposal): Promise<boolean> {
  const s = st(chat), done: Applied = { ...p, at: now() };
  if (p.kind === 'card') {
    const ch = S.get('chars', p.charId || ''); if (!ch || isStale(chat, p)) { toast(t('crew.review.stale'), 'err'); return false; }
    const f = p.field!, cur = String(ch[f] || ''); done.before = cur;
    (ch as Record<string, unknown>)[f] = p.oldText ? cur.replace(p.oldText, () => p.newText!) : (cur.trimEnd() ? cur.trimEnd() + '\n' : '') + p.newText;
    await S.save('chars', ch);
  } else {
    const b = await ensureBook(chat), e = entryOf(b, p.name);
    if (e) { done.before = e.content; done.entryId = e.id; e.content = p.content!; e.keys = [...new Set([...e.keys, ...(p.keys || [])])]; }
    else { const ne = newEntry({ name: p.name!, keys: p.keys || [p.name!], content: p.content! }); b.entries.push(ne); done.entryId = ne.id; }
    done.loreId = b.id; await S.save('lore', b);
  }
  s.pending = (s.pending || []).filter(x => x.id !== p.id); (s.done ||= []).unshift(done); if (s.done.length > 40) s.done.length = 40;
  await saveChat(chat); emit('crew:changed'); return true;
}
export async function reject(chat: CrewChat, p: Proposal) { const s = st(chat); s.pending = (s.pending || []).filter(x => x.id !== p.id); await saveChat(chat); emit('crew:changed'); }
export async function undo(chat: CrewChat, a: Applied): Promise<boolean> {
  if (a.undone) return false;
  if (a.kind === 'card') {
    const ch = S.get('chars', a.charId || ''), f = a.field!; if (!ch) return false;
    const cur = String(ch[f] || ''); if (!cur.includes(a.newText!)) { toast(t('crew.review.cantUndo'), 'err'); return false; }
    (ch as Record<string, unknown>)[f] = a.oldText ? cur.replace(a.newText!, () => a.oldText!) : cur.replace(a.newText!, '').trimEnd();
    await S.save('chars', ch);
  } else {
    const b = S.get('lore', a.loreId || ''), e = b?.entries.find(x => x.id === a.entryId); if (!b || !e) { toast(t('crew.review.cantUndo'), 'err'); return false; }
    if (a.before == null) b.entries = b.entries.filter(x => x !== e); else e.content = a.before;
    await S.save('lore', b);
  }
  a.undone = true; await saveChat(chat); emit('crew:changed'); return true;
}
/** 검토를 기다리는 제안이 있는 대화들 */
export const waiting = () => (S.chats as CrewChat[]).filter(c => c.crew?.pending?.length);

// ════════ 맞춤 조수: 만들기 · 가져오기 · 내보내기 ════════
export const blank = (): CrewDef => ({ id: 'c' + uid().slice(-7), name: t('crew.edit.newName'), desc: '', phase: 'after', out: 'aside', every: 1, keywords: [], maxSkip: 0, modes: ['rp'], prompt: '', where: 'depth', depth: 1, max: 300 });
/** 밖에서 온 조수 자료를 믿을 수 있는 꼴로 다듬는다. id 는 새로 준다 (내장 조수를 덮어쓰지 못하게) */
export function tidy(o: unknown): CrewDef | null {
  const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>; if (typeof x.prompt !== 'string' || !x.prompt.trim()) return null;
  const one = <T extends string>(v: unknown, ok: readonly T[], d: T): T => ok.includes(v as T) ? v as T : d;
  const modes = (Array.isArray(x.modes) ? x.modes : []).filter((m): m is Mode => ['rp', 'talk', 'game'].includes(m as string));
  return { id: 'c' + uid().slice(-7), name: clip(x.name || 'Helper', 60), desc: clip(x.desc, 200), phase: one(x.phase, ['before', 'after'] as const, 'after'), out: one(x.out, ['inject', 'rewrite', 'aside', 'json'] as const, 'aside'),
    every: Math.max(1, Math.min(99, Math.round(+(x.every as number) || 1))), keywords: (Array.isArray(x.keywords) ? x.keywords : []).map(String).filter(Boolean).slice(0, 20), maxSkip: Math.max(0, Math.round(+(x.maxSkip as number) || 0)),
    modes: modes.length ? modes : ['rp'], prompt: String(x.prompt).slice(0, 8000), where: one(x.where, ['top', 'before', 'depth', 'end'] as const, 'depth'), depth: Math.max(0, Math.min(20, Math.round(+(x.depth as number) || 0))), max: Math.max(60, Math.min(2000, Math.round(+(x.max as number) || 300))) };
}
export const exportDefs = (list: CrewDef[]) => JSON.stringify({ app: 'dreamland', kind: 'crew', version: 1, helpers: list.map(d => { const { id: _id, builtin: _b, kind: _k, ...rest } = d; return rest; }) }, null, 2);
export function importDefs(text: string): CrewDef[] {
  const j = JSON.parse(text) as { helpers?: unknown[] } | unknown[];
  return (Array.isArray(j) ? j : Array.isArray(j.helpers) ? j.helpers : [j]).map(tidy).filter((d): d is CrewDef => !!d);
}
/** 답장 전 단계의 다시쓰기는 없다 — 편집기가 고르지 못하게 하고, 저장할 때도 한 번 더 맞춘다 */
export const fixDef = (d: CrewDef) => { if (d.out === 'rewrite') d.phase = 'after'; d.every = Math.max(1, Math.round(+d.every || 1)); return d; };
/** 지금 켜진 조수로 한 턴에 더 부를 수 있는 가장 많은 횟수 */
export function budget(chat?: CrewChat | null): { before: number; after: number; rewrite: number } {
  const on = defs().filter(d => !d.free && isOn(d, chat) && (!chat || d.modes.includes(modeNow(chat))));
  return { before: on.some(d => d.phase === 'before') ? 1 : 0, after: on.some(d => d.phase === 'after' && d.out !== 'rewrite') ? 1 : 0, rewrite: on.some(d => d.out === 'rewrite') ? 1 : 0 };
}
/** 가장 최근 결과 (서랍과 매크로가 쓴다) */
export function latestOf(chat: CrewChat, d: CrewDef, msgs: Msg[]): string {
  if (d.kind === 'scale') return chat.crew?.scale?.arc || '';
  if (d.phase === 'before') return chat.crew?.pre?.out?.[d.id] || '';
  for (let i = msgs.length - 1; i >= 0; i--) { const v = (msgs[i].swipes[msgs[i].sw] as CrewSwipe | undefined)?.crew?.[d.kind === 'seats' ? 'seats' : d.id]; if (v != null) return d.kind === 'seats' ? (v as SeatLine[]).map(l => l.text).join(' / ') : asText(v); }
  return '';
}
