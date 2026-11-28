// 일기장 묶음의 화면 아닌 부분 가운데 대화 화면에 꽂는 것: 지시문 · 저장 · 약속 수첩 · 기념품 · 프롬프트 조각 · 답변 뒤 처리
// (옛 diary.js 의 writeDiary 와 f-almanac.js 의 계산 · 호출 부분. 날짜 · 달 계산은 f-keepsake.js 를 다리로 쓴다)
// 일기 · 편지 · 꿈 호출, 글씨체, 책 묶기는 calls.ts — 창 · 책 · 달력을 열 때 받는다 (켤 때 싣지 않게)
import { toast } from '../ui';
import type { PromptInfo, PromptPiece } from './types';
import type { AlmSettings, DChat, Msg, Page, Photo, PromiseRec } from './types';
import { Illust } from '../lib/illust';
import { S } from '../lib/core';
import { chatApi } from '../chat/actions';
import * as core from '../lib/core';
import * as K from '../lib/f-keepsake';
import { t as tr, tn, getLang, fmtDate } from '../i18n';

// ════════ 지시문 (모두 설정에서 고칠 수 있다. 비우면 아래 기본값) ════════
export const WD_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const PROMPTS: Record<string, { label: string; hint: string; text: string }> = {
  letter: { get label() { return tr('diary.prompt.letter.label'); }, get hint() { return tr('diary.prompt.letter.hint'); }, text: `You are {{char}}. The month of {{month}} is coming to a close, and you write {{user}} one letter by hand. You two talked on {{days}} days this month; your diary and memories of the month are given below.
- Build the letter from that material only: two or three specific moments, one thing you never said out loud, and one thing you look forward to next month. Name the moments concretely instead of summing up the month, and do not invent events.
- A real letter addressed to {{user}}, in {{char}}'s own voice and habits of speech: a greeting, the body, a closing line.
- 180 to 320 words, in the same language as the material.
Reply with ONE JSON object and nothing else: {"title":"a short title for the letter","text":"the letter, paragraphs separated by \\n\\n, without a signature","ps":"one line of postscript, or empty"}` },
  dream: { get label() { return tr('diary.prompt.dream.label'); }, get hint() { return tr('diary.prompt.dream.hint'); }, text: `You are {{char}}, asleep. Write the dream {{char}} has tonight.
- Take two or three small fragments from the day's conversation below — an object, a phrase, a place, a gesture — and let dream logic bend them: places melt into each other, a detail comes back in the wrong shape, time skips.
- It is not a retelling. Nothing in it really happened, and it must not state new facts about {{user}} or the story.
- Tonight's moon is a {{moon}}. The mood this moon gives the dream: {{mood}}.
- First person, present tense, in {{char}}'s voice. Stay inside the dream: no waking up, no explaining what it meant. 90 to 160 words, in the same language as the conversation.
Reply with ONE JSON object and nothing else: {"title":"a short, strange title","text":"the dream, paragraphs separated by \\n\\n"}` },
  exchange: { get label() { return tr('diary.prompt.exchange.label'); }, get hint() { return tr('diary.prompt.exchange.hint'); }, text: `You are {{char}}. {{user}} has read your diary entry and written a few lines beside it. Answer in the margin, by hand: one to three sentences in {{char}}'s own voice, answering what {{user}} actually wrote — shy, teasing or sincere, however {{char}} would be when someone has read their diary. Do not retell the entry. No greeting, no signature, same language as the entry. Output only the reply.` },
  extract: { get label() { return tr('diary.prompt.extract.label'); }, get hint() { return tr('diary.prompt.extract.hint'); }, text: `You read a conversation between {{char}} and {{user}} and list the concrete plans they agreed on that have a day attached: meeting, calling, doing something together, a deadline one of them promised. Today is {{today}} ({{weekday}}). Every line of the conversation starts with the real date it was sent; resolve relative days ("tomorrow", "this Saturday") against the date of that line. Leave out vague intentions with no day, things that have already happened, and anything said as a joke.
Reply with ONE JSON object and nothing else: {"promises":[{"date":"YYYY-MM-DD","time":"HH:MM or empty","what":"a short phrase in the language of the conversation"}]} — an empty list if there are none.` },
  promiseOffer: { get label() { return tr('diary.prompt.promiseOffer.label'); }, get hint() { return tr('diary.prompt.promiseOffer.hint'); }, text: `[promise: date="YYYY-MM-DD", what="short phrase"] — when you and {{user}} agree to do something on a specific day (meet, call, watch something together, an anniversary), add this on its own line so it is written down in the promise notebook. Today is {{today}} ({{weekday}}); work the date out from that. You may add time="HH:MM". Only for real plans with a day, never for vague wishes. It is removed before {{user}} sees the message.` },
  promiseToday: { get label() { return tr('diary.prompt.promiseToday.label'); }, get hint() { return tr('diary.prompt.promiseToday.hint'); }, text: `Today is the day of a promise between you and {{user}}: "{{what}}"{{time}}. Bring it up first, naturally, the way {{char}} would.` },
  promiseMissed: { get label() { return tr('diary.prompt.promiseMissed.label'); }, get hint() { return tr('diary.prompt.promiseMissed.hint'); }, text: `A promise passed without being kept: "{{what}}", which was for {{date}} ({{ago}} days ago). {{char}} remembers it and may be a little hurt or sulky about it — let it show once, in character, without nagging.` },
  exchangeNote: { get label() { return tr('diary.prompt.exchangeNote.label'); }, get hint() { return tr('diary.prompt.exchangeNote.hint'); }, text: `{{user}} read {{char}}'s diary entry "{{title}}" and wrote beside it: "{{note}}"{{answer}}
Let this quietly color how {{char}} feels toward {{user}}. Do not quote it or bring up the diary unless {{user}} does.` },
  font: { get label() { return tr('diary.prompt.font.label'); }, get hint() { return tr('diary.prompt.font.hint'); }, text: `You choose the handwriting for {{char}}'s private diary. Read the character below — personality, manner of speech, age and temperament — and pick the ONE font from the list whose hand feels most like how {{char}} would really write.
Candidates (name — impression):
{{fonts}}
Ink colours: {{inks}}.
Reply with ONE JSON object and nothing else: {"font":"the exact name from the list","reason":"one short sentence in Korean saying why this hand suits {{char}}","ink":"one ink key from the list, or empty","size":"small, normal or large — how big {{char}} writes"}` },
};
export const DEFAULTS = { goal: 15, weekStart: 0, keepsakeToast: true, promiseInject: true, promiseSulk: true, promiseTag: 'talk', exchangeInject: true };
export const A = (): AlmSettings & typeof DEFAULTS => ({ ...DEFAULTS, ...(S.settings.almanac || {}) }) as AlmSettings & typeof DEFAULTS;
export const P = (key: string) => { const v = String(S.settings.almanac?.prompts?.[key] ?? '').trim(); return v || PROMPTS[key].text; };
export const fillT = (t: string, map: Record<string, string | number>) => String(t).replace(/\{\{(\w+)\}\}/g, (m, k: string) => k in map ? String(map[k]) : m);
export const str = (v: unknown) => String(v || '');
const errName = (e: unknown) => (e as { name?: string } | null)?.name;
export const errMsg = (e: unknown) => (e as { message?: string } | null)?.message || String(e);
/** 호출 실패를 알린다 (중단한 것은 조용히) */
export const tellErr = (e: unknown) => { if (errName(e) !== 'AbortError') toast(errMsg(e), 'err'); };

// ════════ 대화 한 편 ════════
export const charOf = (chat?: DChat | null) => S.get('chars', chat?.charIds?.[0]);
export const namesOf = (chat?: DChat | null) => (chat?.charIds || []).map(i => S.get('chars', i)?.name).filter(Boolean).join(', ') || tr('diary.deletedChar');
export const roomOf = (chat: DChat) => { try { return chatApi.roomName(chat); } catch { return chat?.name || tr('diary.chatFallback'); } };
export const who = (chat?: DChat | null) => ({ char: charOf(chat)?.name || namesOf(chat), user: S.persona(chat)?.name || '나' });
export const cleanText = (m: Msg) => { const s = K.swipeOf(m); return K.stripPromiseTags(Illust.strip(s.showTr && s.tr ? s.tr : s.text || '')); };
export const save = (chat: DChat) => S.save('chats', chat, true);
export const changed = (chat: DChat | null) => core.emit('almanac:changed', chat);
/** 지금 열려 있는 방이면 그 메시지 배열을, 아니면 저장된 것을 */
export async function loadChat(chat: DChat): Promise<Msg[]> {
  const live = chatApi.current(), msgs = live.chat?.id === chat.id ? live.msgs : await S.msgs(chat.id);
  // 장기기억 엔진은 무거워 쓸 때 받는다 (켤 때 싣지 않게)
  await Promise.all([Illust.load(chat.id), import('../lib/memory').then(m => m.Memory.load(chat.id))]).catch(e => console.warn('[달력]', e));
  return msgs;
}
export const photoSrc = (p?: Photo | null) => p?.src || Illust.data(p?.id as string) || '';

// ════════ 장면 기념품 (추가 호출 없음) ════════
export async function syncChat(chat: DChat, msgs: Msg[], { quiet = false } = {}) {
  const r = K.syncKeepsakes(chat.keepsakes || [], msgs);
  if (!r.changed) return r;
  chat.keepsakes = r.list; await save(chat);
  if (r.added.length) { if (!quiet && A().keepsakeToast) toast(tr('diary.toast.keepsake', { title: r.added[r.added.length - 1].title || tr('diary.untitledScene') })); changed(chat); }
  return r;
}
/** 책에 꽂히는 쪽들: 일기 · 꿈 · 기념품 · 편지를 시간 순으로 */
export const pagesOf = (chat: DChat): Page[] => [
  ...(chat.diary || []).map((e): Page => ({ type: 'diary', id: e.id, ts: e.ts, ref: e })), ...(chat.dreams || []).map((e): Page => ({ type: 'dream', id: e.id, ts: e.ts, ref: e })),
  ...(chat.keepsakes || []).filter(e => !e.gone).map((e): Page => ({ type: 'keepsake', id: e.id, ts: e.ts, ref: e })), ...(chat.letters || []).map((e): Page => ({ type: 'letter', id: e.id, ts: e.ts, ref: e })),
].sort((a, b) => (a.ts || 0) - (b.ts || 0));
export const pageCount = (c: DChat) => (c.diary || []).length + (c.dreams || []).length + (c.letters || []).length + (c.keepsakes || []).filter(k => !k.gone).length;
export const lastTs = (c: DChat) => pagesOf(c).reduce((t, p) => Math.max(t, p.ts || 0), 0);
export const TYPE: Record<Page['type'], [string, string]> = { get diary(): [string, string] { return ['DIARY', tr('diary.type.diary')]; }, get dream(): [string, string] { return ['DREAM', tr('diary.type.dream')]; }, get keepsake(): [string, string] { return ['KEEPSAKE', tr('diary.type.keepsake')]; }, get letter(): [string, string] { return ['LETTER', tr('diary.type.letter')]; } };
/** "2025-03" → "3월" · "2025년 3월" (한국어 밖은 Intl) */
export const monthLabel = (mk: string, year = false) => { const [y, m] = mk.split('-').map(Number); return getLang() === 'ko' ? `${year ? y + '년 ' : ''}${m}월` : fmtDate(new Date(y, m - 1, 1, 12), year ? { year: 'numeric', month: 'long' } : { month: 'long' }); };
/** 글씨체 이름: 한국어는 한글 이름, 다른 언어는 글꼴 이름 */
export const fontLabel = (f: { name: string; ko: string }) => getLang() === 'ko' ? f.ko : f.name;
export const titleOf = (p: Page) => p.type === 'diary' ? (p.ref.title || tr('diary.untitledNight')) : p.type === 'dream' ? (p.ref.title || tr('diary.untitledDream')) : p.type === 'keepsake' ? (p.ref.title || tr('diary.untitledScene')) : (p.ref.title || tr('diary.letterOf', { month: monthLabel(p.ref.month) }));

// ════════ 약속 수첩 ════════
type PromiseFields = { date: string; time?: string; what: string };
export const Promises = {
  make: (f: PromiseFields, by = 'user', more: Partial<PromiseRec> = {}): PromiseRec => ({ id: core.uid(), date: f.date, time: f.time || '', what: String(f.what).trim().slice(0, 120), by, made: core.now(), done: false, ...more }),
  async add(chat: DChat, f: PromiseFields, by = 'user', more: Partial<PromiseRec> = {}) { const p = Promises.make(f, by, more); (chat.promises ||= []).push(p); await save(chat); changed(chat); return p; },
  async remove(chat: DChat, p: PromiseRec) { if (p.later) chat.later = (chat.later || []).filter(l => l.id !== p.id); else chat.promises = (chat.promises || []).filter(x => x.id !== p.id); await save(chat); changed(chat); },
  async toggle(chat: DChat, p: PromiseRec) { p.done = !p.done; p.doneAt = p.done ? core.now() : 0; await save(chat); changed(chat); },
  /** 대화방 하나의 약속 + 연락 약속(chat.later)을 날짜 순으로 */
  of(chat: DChat): PromiseRec[] {
    const k = K, laters = (chat.later || []).filter(l => l?.at).map((l): PromiseRec => ({ id: l.id, date: k.dayKey(l.at), time: `${k.pad(new Date(l.at).getHours())}:${k.pad(new Date(l.at).getMinutes())}`, what: l.about || tr('diary.laterPromise'), by: 'later', later: true, made: l.made || 0 }));
    return [...(chat.promises || []).filter(p => k.validKey(p?.date)), ...laters].sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  },
};
// ════════ 대화 화면과의 연결 (등록은 src/features/diary.tsx) ════════
/** 프롬프트 조각: 약속 수첩 · 약속 태그 안내 · 교환 일기 */
export function promptPieces({ chat, ctx, type, call }: PromptInfo): PromptPiece[] {
  if (!chat || type === 'impersonate') return [];
  const k = K, a = A(), out: PromptPiece[] = [], today = k.dayKey(core.now()), weekday = WD_EN[k.keyDate(today).getDay()], w = { char: ctx?.char || who(chat).char, user: ctx?.user || who(chat).user };
  if (a.promiseInject !== false && (chat.promises || []).length) {
    const dg = k.promiseDigest(chat.promises || [], today), lines: string[] = [];
    for (const p of dg.today.slice(0, 3)) lines.push(fillT(P('promiseToday'), { ...w, what: p.what, time: p.time ? ` at ${p.time}` : '' }) + (p.raised === today ? ' (It was already brought up earlier today — do not repeat it unless it fits.)' : ''));
    if (a.promiseSulk !== false) for (const p of dg.missed.slice(0, 2)) lines.push(fillT(P('promiseMissed'), { ...w, what: p.what, date: p.date, ago: -k.diffDays(today, p.date) }));
    if (dg.soon.length) lines.push(`Coming up (background only — do not bring these up unless it fits): ${dg.soon.slice(0, 5).map(p => `${p.date}${p.time ? ' ' + p.time : ''} "${p.what}"`).join('; ')}`);
    if (lines.length) out.push({ where: 'end', src: '약속 수첩', content: `<promise_notebook>\nToday is ${today} (${weekday}).\n${lines.join('\n')}\n</promise_notebook>` });
  }
  // 약속 태그 안내는 통화 · 음성 메시지에는 싣지 않는다 (통화 글은 꼬리표를 떼어 수첩에 적는 단계를 거치지 않아 화면에 글자로 남는다. 약속 수첩은 그대로 알려 준다)
  if (!call && (a.promiseTag === 'all' || (a.promiseTag === 'talk' && chat.mode === 'talk' && !chat.scene?.on))) out.push({ where: 'end', src: '약속 태그 안내', content: `<promise_command>\n${fillT(P('promiseOffer'), { ...w, today, weekday })}\n</promise_command>` });
  if (a.exchangeInject !== false) {
    const e = [...(chat.diary || [])].reverse().find(x => String(x.note || '').trim());
    if (e && core.now() - (e.noteTs || e.ts || 0) < 7 * 864e5) out.push({ where: 'depth', depth: 4, order: 90, src: '교환 일기', content: `<exchange_diary>\n${fillT(P('exchangeNote'), { ...w, title: e.title || 'untitled', note: String(e.note).trim().slice(0, 500), answer: e.answer ? ` ${w.char} answered in the margin: "${String(e.answer).slice(0, 300)}"` : '' })}\n</exchange_diary>` });
  }
  return out;
}
/** 답변이 끝나면: 약속 태그를 수첩으로 옮기고, 오늘 약속 · 서운함을 한 번 꺼낸 것으로 표시하고, 닫힌 장면을 기념품으로 */
export async function afterReply({ msg, chat }: { msg?: Msg; chat?: DChat }) {
  try {
    if (!chat || !msg) return;
    const k = K, a = A(), today = k.dayKey(core.now()), sw = msg.swipes?.[msg.sw], live = chatApi.current();
    const list = live.chat?.id === chat.id ? live.msgs : await S.msgs(chat.id); let dirty = false;
    if (sw && /\[promise/i.test(sw.text || '')) {
      const ex = k.extractPromises(sw.text || '', core.now());
      if (ex.text) {
        sw.text = ex.text; const stored = list.find(m => m.id === msg.id);
        if (stored && stored !== msg && stored.swipes?.[stored.sw]) stored.swipes[stored.sw].text = ex.text;
        await S.saveMsgs(chat, list);
      }
      if (a.promiseTag !== 'off') {
        const added = k.mergePromises(chat.promises ||= [], ex.found, f => Promises.make(f, 'char', { msgId: msg.id }));
        if (added.length) { dirty = true; toast(added.length > 1 ? tn('diary.toast.promiseAddedMore', added.length - 1, { date: k.showDate(added[0].date, { year: false }), what: added[0].what }) : tr('diary.toast.promiseAdded', { date: k.showDate(added[0].date, { year: false }), what: added[0].what })); }
      }
    }
    if (a.promiseInject !== false && (chat.promises || []).length) {
      const dg = k.promiseDigest(chat.promises || [], today);
      for (const p of dg.today) if (p.raised !== today) { p.raised = today; dirty = true; }
      if (a.promiseSulk !== false) for (const p of dg.missed.slice(0, 2)) { p.aired = today; dirty = true; }
    }
    if (dirty) { await save(chat); changed(chat); }
    await syncChat(chat, list);
  } catch (e) { console.warn('[달력] 답변 뒤 처리', e); }
}
const greeted = new Set<string>();
export async function onChatOpen(chat?: DChat | null) {
  try {
    if (!chat) return;
    await syncChat(chat, await loadChat(chat));
    const today = K.dayKey(core.now()), key = chat.id + today, mine = (chat.promises || []).filter(p => !p.done && p.date === today);
    if (mine.length && !greeted.has(key)) { greeted.add(key); toast(mine.length > 1 ? tn('diary.toast.todayMore', mine.length - 1, { what: mine[0].what }) : tr('diary.toast.today', { what: mine[0].what })); }
  } catch (e) { console.warn('[달력] 대화방 열기', e); }
}
/** 손으로 닫은 장면 · 생성이 끝난 뒤: 지금 열린 방이면 바로 기념품으로 */
export async function syncLive({ chat }: { chat?: DChat } = {}) { try { const live = chatApi.current(); if (chat && live.chat?.id === chat.id) await syncChat(chat, live.msgs); } catch { /* 조용히 */ } }

/** 체크 항목은 저장된 값이 없어도 기본값(켜짐)이 보이도록, 시작할 때 한 번 채워 둔다 */
export const seed = () => { const al = (S.settings.almanac ||= {}) as Record<string, unknown>; for (const [k, v] of Object.entries(DEFAULTS)) if (al[k] == null && k !== 'goal') al[k] = v; return al; };

