// 대목 적기 — 채팅의 한 대목(여기부터 ~ 여기까지)을 골라 기억 한 장으로 적는다 (사서 호출 1회, 대사를 그대로 옮겼으면 한 번 더).
// 사건만 적고 대사는 옮기지 않는다. 같은 대목을 다시 적으면 그 기억을 고쳐 쓴다. 대목의 자리는 메시지 id 로 적어 둔다 (앞쪽 메시지가 지워져도 어긋나지 않게)
import { S, uid, now, msgText } from '../../lib/core';
import { t as tr } from '../../i18n';
import type { ChatM, Mem, MemItem, Msg } from '../types';
import { Memory } from './memory';
import { LANG_DIRECTIVES, parseLoose, visibleProse } from './base';
import { track } from './audit';
import { storyOnly } from '../guards';
import { PASSAGE_MAX_MESSAGES, passageRange, passageScript, liftedLines, echoedLines, dropLifted, readPassage, type PassageRange, type PassageRead } from '../passage';

export const PASSAGE_PROMPT = `You are the archivist of a long roleplay. The reader picked one stretch of the story and wants it kept as a single memory.

Write what HAPPENED in that stretch, from its first message to its last, as one compact record: who did what, in order, how it ended, and what is different afterwards (a decision, a debt, a promise, something learned, a change between two people).

Rules:
- Events only. Leave out mood, atmosphere, facial expressions, tone of voice and scenery — the events carry those on their own.
- No quoted speech. Report what was said as an act, in indirect form ("she refused", "he apologised and promised to come back"). Never copy a line of dialogue, and put nothing in quotation marks.
- Call each person by their proper name, never "the user" or "the character". Resolve pronouns.
- Keep the concrete anchors the text gives: names, places, objects, numbers, dates. Add nothing the text does not show.
- Sexual, violent or otherwise explicit passages are recorded exactly as they happened, in plain direct words: what was done, by whom, to whom. Never soften, skip, fade out, or replace an act with a euphemism or a vaguer word — a softened record makes later scenes misremember what took place.
- 2 to 5 sentences, about 450 characters at most.

Reply with ONE minified JSON object and nothing else:
{"title":"a short plain label for this stretch, four words or fewer","record":"the record","people":["names of those involved"],"recall":["up to 5 short words or phrases someone might later use to bring this up, in the language the chat is written in"]}`;

export interface PassageFiled { m: MemItem; redone: boolean; clipped: boolean; lifted: number; echoed: number }
const stale = (chat: ChatM, mem: Mem) => !S.get('chats', chat.id) || (Memory.get(chat.id) || mem) !== mem;
let busy = false;

export const Passage = {
  MAX: PASSAGE_MAX_MESSAGES,
  /** 적는 중인가 (겹쳐 누르기 막기) */
  busy: () => busy,
  /** 대목에 실을 수 있는 메시지인가 — 본문이 있고, 막간 · 이야기 밖 대답이 아닌 것 (숨겨 둔 옛 메시지도 이야기다) */
  usable(msgs: Msg[], i: number): boolean { const m = msgs[i]; return !!m && (m.role === 'user' || m.role === 'assistant') && !Memory.isSideMessage(m) && Memory.hasRecordableProse(m); },
  /** 고른 두 끝(메시지 자리, 0부터 · 어느 쪽이 앞이어도 된다)을 실을 수 있는 메시지로 다듬는다. 없으면 null */
  range(msgs: Msg[], a: number, b: number): PassageRange | null { return msgs[a] && msgs[b] ? passageRange(a, b, i => this.usable(msgs, i)) : null; },
  /** 메시지 한 줄 미리보기 — 번호로 고를 때 그 메시지가 무엇이었는지 (없는 번호면 null) */
  peek(chat: ChatM, msgs: Msg[], i: number): { name: string; text: string } | null {
    const m = msgs[i]; if (!Number.isInteger(i) || i < 0 || !m) return null;
    const text = visibleProse(msgText(m)).replace(/\s+/g, ' ').trim();
    return { name: nameOf(chat, m), text: text.length > 110 ? `${text.slice(0, 110)}…` : text };
  },
  /** 같은 대목을 이미 적은 기억 (있으면 그 자리에 고쳐 쓴다) */
  existing(mem: Mem, msgs: Msg[], range: PassageRange): MemItem | null { const a = msgs[range.from]?.id, b = msgs[range.to]?.id; return (a && b && mem.memories.find(m => m.span && m.span.from === a && m.span.to === b)) || null; },
  /**
   * 고른 대목을 기억 한 장으로 적는다 (기록과 같은 줄에 선다 — 보조 모델을 동시에 두 번 부르지 않는다).
   * 반환: { m, redone(같은 대목을 고쳐 썼다), clipped(길어서 메시지마다 줄여 읽었다), lifted(걷어 낸 대사 수), echoed(남은 겹침 수) } · 대화가 바뀌었으면 null
   */
  file(chat: ChatM, mem: Mem, msgs: Msg[], range: PassageRange, signal?: AbortSignal): Promise<PassageFiled | null> {
    if (busy) return Promise.reject(new Error(tr('memoria.passage.busy')));
    busy = true;
    return track('passage', chat.id, () => Memory.enqueue(async () => {
      await Memory.waitForChatIdle('대목 적기');
      if (stale(chat, mem)) return null;
      const cfg = Memory.cfg(), skipOoc = cfg.skipOoc !== false, rows = range.ids.map(i => msgs[i]).filter(Boolean);
      const fromId = msgs[range.from]?.id, toId = msgs[range.to]?.id; if (!rows.length || !fromId || !toId) throw new Error(tr('memoria.passage.empty'));
      // 번호는 화면에 보이는 것(#1부터)으로 보낸다
      const { script, clipped } = passageScript(range.ids.map(i => { const m = msgs[i], t = visibleProse(msgText(m)); return { id: i + 1, name: nameOf(chat, m), text: skipOoc ? storyOnly(t, false) : t }; }));
      const names = [...new Set(rows.map(m => nameOf(chat, m)).filter(Boolean))], lang = cfg.language;
      // 긴 원문을 읽고 나면 출력 언어 지시가 흐려진다 — 맨 끝에서 한 번 더 짚는다 (자동일 때는 생략)
      const tail = lang && lang !== 'auto' && LANG_DIRECTIVES[lang] ? `\n\n(${LANG_DIRECTIVES[lang]} This holds even where the material above is in another language: translate it, never copy sentences over — except the verbatim fields named above, the "recall" cues, and proper names.)` : '';
      const user = `People speaking in this stretch: ${names.join(', ') || '(unnamed)'}\n\n<stretch>\n${script}\n</stretch>${tail}`, sys = `${PASSAGE_PROMPT}\n\n${Memory.languageDirective()}`;
      const ask = async (extra = ''): Promise<PassageRead | null> => {
        const raw = await Memory.call(chat, sys, user + extra, 900, signal, 'summary');
        if (Memory.refusedReply(String(raw ?? ''))) return null;
        return readPassage(parseLoose(raw));
      };
      let got = await ask();
      if (stale(chat, mem)) return null;
      if (!got) throw new Error(tr('memoria.passage.unread'));
      // 대사를 그대로 옮겼으면 한 번 다시 쓰게 하고, 그래도 남으면 그 대사만 걷어 낸다 — 옮긴 대사는 나중 장면에서 그대로 되풀이된다
      let lifted = liftedLines(got.text, script), echoed = echoedLines(got.text, script);
      if (lifted.length || echoed.length) {
        const shown = [...lifted, ...echoed.map(x => `"${x}"`)].slice(0, 4).join(' / ');
        const again = await ask(`\n\n(Your previous record copied dialogue word for word: ${shown}. Write it again with no quoted speech and none of those wordings — say what each person did by speaking, in indirect form and in your own words.)`);
        if (stale(chat, mem)) return null;
        if (again) { const l2 = liftedLines(again.text, script), e2 = echoedLines(again.text, script); if (l2.length + e2.length < lifted.length + echoed.length) { got = again; lifted = l2; echoed = e2; } }
        if (lifted.length) got.text = dropLifted(got.text, lifted);
        echoed = echoedLines(got.text, script);
      }
      if (got.text.length < 12) throw new Error(tr('memoria.passage.nothing'));
      // 그 대목의 끝까지 기록된 마지막 턴에 매단다 (아직 기록 전이면 지금)
      const order = new Map(msgs.map((m, i) => [m.id, i])); let last = -1;
      mem.turns.forEach((t, k) => { const at = order.get(t.msgId); if (at != null && at <= range.to) last = k; });
      const hay = `${got.people.join(' ')} ${got.text}`, old = this.existing(mem, msgs, range), m: MemItem = old || { id: uid(), kind: 'event', summary: '', importance: 0.8 };
      Object.assign(m, {
        turn: last >= 0 ? last : mem.turns.length, msgId: toId,
        kind: 'event', summary: got.title ? `${got.title} — ${got.text}` : got.text, quote: '', importance: 0.8,
        entities: mem.cast.filter(c => [c.name, ...(c.aka || [])].some(n => n && String(n).length >= 2 && hay.includes(n))).map(c => c.name).slice(0, 6),
        tags: ['manual', 'passage'], hints: got.cues, visibility: 'public', owner: '',
        pinned: !!old?.pinned, disabled: false, manual: true, trigger: '',
        span: { from: fromId, to: toId }, label: got.title, ts: now(),
      });
      delete m.av; delete m.acv; delete m.avm;   // 본문이 바뀌었으니 임베딩은 다시 잡는다
      if (!old) mem.memories.push(m);
      await Memory.save(mem);
      Memory.logActivity('record', tr('memoria.passage.log', { from: range.from + 1, to: range.to + 1 }) + (clipped ? tr('memoria.passage.logClipped') : '') + (lifted.length ? tr('memoria.passage.logLifted') : '') + (echoed.length ? tr('memoria.passage.logEchoed') : ''), { chatId: chat.id });
      Memory.reinjectNow(chat);
      await Memory.embedMemories(chat, mem, { signal }).catch(e => console.warn('[장기기억] 임베딩', e));
      return { m, redone: !!old, clipped, lifted: lifted.length, echoed: echoed.length };
    })).finally(() => { busy = false; });
  },
};
/** 메시지를 쓴 사람의 이름 (내 메시지 = 페르소나, 답변 = 그 캐릭터) */
function nameOf(chat: ChatM, m: Msg): string { let me = ''; try { me = S.persona(chat)?.name || ''; } catch { /* 페르소나가 없어도 된다 */ } return m.name || (m.role === 'user' ? me || 'User' : S.get('chars', m.charId)?.name || 'Character'); }
