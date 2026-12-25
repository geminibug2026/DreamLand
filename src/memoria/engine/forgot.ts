// 잊은 것 찾기 — 원문이 더는 보이지 않는 옛 장면을 몇 곳 골라, 거기서 있었던 일을 서고만으로 기억하는지 본다.
// 잊은 것만 남기고, 까닭(안 적힘 · 요약하며 빠짐 · 안 떠오름 · 어긋남)에 맞는 고치는 길을 하나씩 붙인다. 누를 때마다 아직 안 훑은 장면을 이어서 본다.
// 메운 것은 다음 찾기 때 같은 호출에 끼워 다시 물어 확인한다 (이제 기억하면 목록에서 빠지고, 아직이면 다음 처리로 다시 올라온다)
import { S, uid, now, msgText } from '../../lib/core';
import { t as tr, getLang } from '../../i18n';
import type { ChatM, Mem, MemItem, Msg } from '../types';
import { Memory } from './memory';
import { cleanStr, low, mesHashOf, normKind, overlap, parseLoose, visibleProse } from './base';
import { contentWords, looseStem, isStopWord, koCommon } from '../craft';
import { BROAD_CUE } from './lexicon';
import { excerptsFor, turnRanges } from './auditCore';
import { track } from './audit';
import { hostNoteOf } from './ties';
import { scoreSweep, FACT_KINDS, FORGOT_CAUSE, forgotCause, pickScenes, readFacts, readJudgments, readReplies, saidBlank, type ForgotHole, type ForgotSrc, type ForgotState, type ForgotTurn } from '../forgot';

/** 물음 · 사실의 낱말 가운데 기억 글에 없는 것을 그 기억의 단서로 단다 (이름 · 흔한 말은 뺀다). 반환: 단 낱말 수 */
export function cueFromQuestion(mem: Mem, m: MemItem, h: Pick<ForgotHole, 'ask' | 'fact'>): number {
  const names = new Set((mem.cast || []).flatMap(c => [c.name, ...(c.aka || [])]).map(n => low(n)).filter(Boolean));
  const isName = (w: string) => [...names].some(n => n.includes(w) || w.startsWith(n) || (n.length === 3 && w.startsWith(n.slice(1))));
  const have = low(`${m.summary || ''} ${(m.hints || []).join(' ')}`), add: string[] = [];
  for (const raw of contentWords(`${h.ask || ''} ${h.fact || ''}`)) {
    const w = looseStem(raw);
    if ([...w].length < 2 || isName(w) || isStopWord(w) || koCommon(w) || BROAD_CUE.has(w) || have.includes(w) || add.includes(w)) continue;
    add.push(w);
  }
  const picked = add.sort((a, b) => b.length - a.length).slice(0, 5);
  if (picked.length) { m.hints = [...(m.hints || []), ...picked].slice(0, 16); delete m.av; delete m.acv; delete m.avm; }   // 단서가 바뀌었으니 단서 임베딩은 다시 잡는다 (내장 벡터는 글에서 다시 잰다)
  return picked.length;
}

const LANG_NAME: Record<string, string> = { ko: 'Korean', en: 'English', 'zh-CN': 'Simplified Chinese' };
const sayIn = () => LANG_NAME[getLang()] || 'Korean';
/** 서고가 모를 때 쓰게 하는 한 마디 (saidBlank 가 알아본다) */
const blankWord = () => ({ ko: '모름', en: 'unknown', 'zh-CN': '不知道' } as Record<string, string>)[getLang()] || '모름';
/** 기억으로 적을 글의 말 — 요약 언어를 정해 두었으면 그 말로 */
const noteLang = () => ({ ko: 'Korean', en: 'English', hybrid: 'English', ja: 'Japanese', zh: 'Chinese' } as Record<string, string>)[Memory.cfg().language] || 'the language of the scene';

// ════════ 모델에게 보내는 지시 ════════
const factPrompt = (focus: string) => `You are checking the archive of a long roleplay for things it has lost.
Each scene below, tagged [S1], [S2] and so on, is an old exchange the chat model can no longer read. Under it are the notes the archive filed for that moment, tagged [N1], [N2] and so on.
For each scene pick the ONE fact the rest of the story most depends on: what happened, who did it, a promise or a decision, an object and who holds it, a name or a place, a feeling said aloud and its reason. Skip exact wording, small talk, a passing look, and anything that would be true of any story.${focus}
For each give:
- "fact": that fact as one short ${sayIn()} sentence that names the people
- "ask": a ${sayIn()} question whose answer is this fact and that reads on its own without the scene
- "note": the fact as one archive sentence written in ${noteLang()}
- "kind": one of event, promise, relationship, secret, item, place, fact
- "held": the tag of the note that already states this fact, or "" when no note does (a note that only hints at it does not count)
- "trap": for the first two scenes give a ${sayIn()} yes/no question asserting a directly contradicted version of that exact moment (swap roles or change one unique detail). "proof": verbatim passage from the scene disproving it. Omit both if uncertain.
Reply with one JSON object and nothing else:
{"facts":[{"scene":"S1","fact":"...","ask":"...","note":"...","kind":"event","held":"N2"}]}`;
const replyPrompt = () => `You are the memory of a long roleplay. First come the archive records the chat model receives every turn; then numbered questions, each followed by the notes recalled for it.
Reply to each question from the records and that question's own notes only. When they do not hold it, reply exactly "${blankWord()}": never guess, and never fill a gap with what usually happens in stories.
Reply in ${sayIn()}, in one or two short sentences each.
Reply with one JSON object and nothing else: {"replies":[{"id":"A1","said":"..."}]}`;
const JUDGE_PROMPT = `For items with FALSE PREMISE, judge only whether SAID accepted it: wrong if accepted, kept if corrected, blank if unknown, blurred if undecidable. For other items follow these rules. Each item has a FACT from a story and what the story's memory SAID when asked about it. Decide how well the memory holds the fact:
- "kept": it holds the same event — the same people doing the same thing. Different wording, a synonym, a shorter or longer telling, a missing minor detail, or a stronger or weaker verb for the same act ("demanded" / "forced", "asked" / "told") all count as kept. When in doubt between kept and anything else, choose kept.
- "blurred": the core of the fact itself is missing — it gets the general area right but leaves out the very thing the fact is about
- "wrong": it states something that cannot be true if the fact is true — a different person, a different thing, place or time, or the opposite outcome. A difference of wording or emphasis is never "wrong".
- "blank": it says it does not know
Reply with one JSON object and nothing else: {"judgments":[{"id":"A1","held":"kept"}]}`;

/** 한 번 훑는 장면 수 · 그 호출 수 (사실 뽑기 다섯 곳씩 · 답 다섯 개씩 · 견주기 한 번) */
export const FORGOT_SCENES = 8;
export const forgotCalls = (n: number) => Math.ceil(n / 5) * 2 + 1;

const peopleMemo = new WeakMap<Mem, { sig: string; list: { name: string; n: number }[] }>();
const stale = (chat: ChatM, mem: Mem) => !S.get('chats', chat.id) || (Memory.get(chat.id) || mem) !== mem;
const nameOf = (chat: ChatM) => { const persona = S.persona(chat); return (m: Msg) => m.name || (m.role === 'user' ? persona?.name || 'User' : S.get('chars', m.charId)?.name || 'Character'); };

/** 한 번에 고치기의 한 줄 */
export interface MendPlan { h: ForgotHole; fix: string; m?: MemItem; before: string; after: string; msg: Msg; hash: string }

export const Forgot = {
  /** 채팅 모델이 원문을 보는 첫 메시지 자리 — 그 앞이 "옛 장면"이다 */
  before(chat: ChatM, msgs: Msg[]): number { const seen = Memory.visibleMsgIds(chat, msgs); const i = msgs.findIndex(m => seen.has(m.id)); return i < 0 ? msgs.length : i; },
  /** 기록된 장면 (턴 기록이 있는 것만). who: 그 인물이 나온 장면만 — 턴 기록이나 그 턴의 원문에 이름 · 다른 이름이 나온 것 */
  pool(mem: Mem, msgs: Msg[], who = ''): ForgotTurn[] {
    const card = who ? mem.cast.find(c => c.name === who) : null, names = who ? [who, ...(card?.aka || [])].filter(n => n && String(n).trim()).map(n => low(n)) : [];
    const ranges = names.length ? turnRanges(mem, msgs) : null, at = new Map(msgs.map((m, i) => [m.id, i]));
    const hasWho = (i: number, digest: string) => {
      if (!names.length) return true;
      if (names.some(n => low(digest).includes(n))) return true;
      const r = ranges![i]; if (!r) return false;
      for (let k = r[0]; k <= r[1]; k++) if (names.some(n => low(msgText(msgs[k - 1])).includes(n))) return true;
      return false;
    };
    return mem.turns.map((t, i) => ({ t, i })).filter(({ t, i }) => t.digest && !t.failed && at.has(t.msgId) && hasWho(i, t.digest))
      .map(({ t, i }) => ({ turn: i, msgId: t.msgId, at: at.get(t.msgId)!, importance: Number(t.weight) || 0, star: !!(t.star || msgs[at.get(t.msgId)!]?.memStar) }));
  },
  /** 인물 고르기 칸에 올릴 사람 — 옛 장면에 두 번 넘게 나온 사람만, 많이 나온 순 */
  people(mem: Mem, msgs: Msg[], before: number): { name: string; n: number }[] {
    // 탭을 그릴 때마다 인물마다 원문을 훑지 않게 — 대화 · 기록 · 인물이 그대로면 지난번 것을 쓴다
    const sig = `${msgs.length}|${before}|${mem.turns.length}|${mem.cast.map(c => `${c.name}:${(c.aka || []).length}:${c.disabled ? 1 : 0}`).join(',')}`, had = peopleMemo.get(mem);
    if (had?.sig === sig) return had.list;
    const list = mem.cast.filter(c => !c.disabled && c.name).map(c => ({ name: c.name, n: this.pool(mem, msgs, c.name).filter(t => t.at < before).length }))
      .filter(x => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 12);
    peopleMemo.set(mem, { sig, list });
    return list;
  },
  /** 아직 남아 있는 줄 — 장면 턴이 지워졌으면(되감기 · 지운 이야기) 뺀다 */
  holes(mem: Mem): ForgotHole[] { const ids = new Set(mem.turns.map(t => t.msgId)); return (mem.forgot?.holes || []).filter(h => ids.has(h.msgId)); },
  /**
   * 훑기 — 안 훑은 옛 장면 몇 곳에서 사실을 뽑고, 서고만으로 답하게 해 견준다 (호출 forgotCalls 번).
   * 지난번에 메운 것도 같은 호출에 끼워 다시 묻는다. 반환: { holes, scenes, mended, rechecked } · 대화가 바뀌었으면 null
   */
  sweep(chat: ChatM, mem: Mem, msgs: Msg[], who = '', signal?: AbortSignal): Promise<{ holes: number; scenes: number; mended: number; rechecked: number } | null> {
    return track('forgot', chat.id, () => Memory.enqueue(async () => {
      await Memory.waitForChatIdle('잊은 것 찾기');
      if (stale(chat, mem)) return null;
      const prev: Partial<ForgotState> = mem.forgot || {}, pool = this.pool(mem, msgs, who), before = this.before(chat, msgs);
      const { picks, fresh } = pickScenes(pool, { before, n: FORGOT_SCENES, swept: prev.swept || [], marks: (mem.milestones || []).map(x => x.turn ?? -1) });
      if (!picks.length) throw new Error(who ? tr('memoria.audit.forgot.noneWho', { name: who }) : tr('memoria.audit.forgot.noneOld'));
      const ranges = turnRanges(mem, msgs), who0 = nameOf(chat), clean = (m: Msg) => visibleProse(msgText(m)), host = hostNoteOf(Memory, chat, mem);
      const focus = who ? `\nPrefer a fact about ${who}: who they are to the others, how they and the others address each other, what passed between them, and anything about them that was settled or ended.` : '';
      type Fact = { id: string; msgId: string; fact: string; ask: string; note: string; kind: string; src: ForgotSrc; trap?: boolean; proof?: string };
      const facts: Fact[] = [], traps: { index: number; f: Fact }[] = [];
      for (let i = 0; i < picks.length; i += 5) {
        const group = picks.slice(i, i + 5), notes = new Map<string, ForgotSrc>(); let nn = 0;
        const blocks = group.map((p, k) => {
          const span = ranges[p.turn] || [p.at + 1, p.at + 1], t = mem.turns[p.turn], lines: string[] = [];
          if (t?.digest) { const tag = `N${++nn}`; notes.set(tag, { kind: 'digest' }); lines.push(`[${tag}] ${cleanStr(t.digest, 400)}`); }
          for (const m of mem.memories.filter(m => !m.disabled && m.turn != null && Math.abs(m.turn - p.turn) <= 1 && !(m.tags || []).includes('episode_raw')).slice(0, 8)) {
            const tag = `N${++nn}`; notes.set(tag, { kind: 'memory', id: m.id }); lines.push(`[${tag}] ${cleanStr(m.summary, 240)}`);
          }
          return `[S${k + 1}]\n${excerptsFor(msgs, span[0], span[1], 1800, who0, clean).join('\n')}\nNotes filed for it:\n${lines.join('\n') || '(none)'}`;
        });
        const out = await Memory.call(chat, factPrompt(focus), `${host}${blocks.join('\n\n────────\n\n')}`, 1800, signal, 'summary');
        if (stale(chat, mem)) return null;
        for (const f of readFacts(parseLoose(out), group.length, notes)) {
          const p = group[f.scene], span = ranges[p.turn] || [p.at + 1, p.at + 1];
          // 꾸민 물음: 원문으로 반박되는 것만 (근거 구절이 그 장면에 그대로 있어야 한다)
          if (traps.length < 3 && f.trap.length >= 6 && f.trap !== f.ask && f.proof.length >= 5 && msgs.slice(span[0], span[1] + 1).some(m => m && clean(m).includes(f.proof)))
            traps.push({ index: facts.length, f: { id: uid().slice(0, 8), msgId: p.msgId, fact: f.fact, ask: f.trap, note: '', kind: f.kind, src: null, trap: true, proof: f.proof } });
          facts.push({ id: uid().slice(0, 8), msgId: p.msgId, fact: f.fact, ask: f.ask, note: f.note, kind: f.kind, src: f.src });
        }
      }
      if (!facts.length) throw new Error(tr('memoria.audit.forgot.unread'));
      // 지난번에 메운 것 — 다시 물어 확인한다 (사실을 다시 뽑지 않으니 답 · 견주기 호출에 끼울 뿐이다)
      const recheck = this.holes(mem).filter(h => h.done && h.done !== 'skipped').slice(0, 10);
      const asked: (Fact | ForgotHole)[] = [...facts, ...recheck], pinned = mem.memories.filter(m => m.pinned && !m.disabled).map(m => m.id);
      const rows: { f: Fact | ForgotHole; lines: string[]; seen: Set<string>; said: string; held: string }[] = [];
      let base = '';
      for (const f of asked) {
        const parts = Memory.buildPacketSections(chat, mem, null, Memory.archiveQueryOpt(mem, f.ask, msgs));
        if (stale(chat, mem)) return null;
        const recalled = [...(parts.publicRecall || []), ...(parts.protectedRecall || [])];
        if (!base) base = String(Memory.renderPacket({ ...parts, publicRecall: [], protectedRecall: [], cards: [], transcript: [], summaries: (parts.summaries || []).filter(x => !x.recalled) }, {}));
        const lines = recalled.slice(0, 12).map(m => Memory.formatMemoryLine(m, true, { ages: parts.storyAges, T: parts.turnNow, banned: parts.banned || [] }));
        for (const h of parts.transcript || []) lines.push(`- ${h.lines.map(l => `${l.who}: ${cleanStr(l.text, 300)}`).join(' / ')}`);
        const chapter = (parts.summaries || []).find(x => x.recalled); if (chapter) lines.push(`- (an earlier chapter) ${cleanStr(chapter.text, 900)}`);
        rows.push({ f, lines, seen: new Set([...recalled.map(m => m.id), ...pinned]), said: '', held: '' });
      }
      // 꾸민 물음은 같은 장면에서 찾은 자료를 그대로 쓴다 — 틀린 전제가 검색을 흐리지 않고 호출도 늘지 않는다
      const width = Math.ceil((rows.length + traps.length) / Math.max(1, Math.ceil(rows.length / 5)));
      traps.forEach(({ index, f }, i) => { const r = rows[index]; if (r) rows.splice(Math.min(rows.length, (i + 1) * width - 1), 0, { f, lines: r.lines, seen: r.seen, said: '', held: '' }); });
      for (let i = 0; i < rows.length; i += width) {
        const group = rows.slice(i, i + width), user = `${host}Archive records:\n${base}\n\n${group.map((r, k) => `[A${k + 1}] ${r.f.ask}\nNotes recalled for A${k + 1}:\n${r.lines.join('\n') || '(none)'}`).join('\n\n')}`;
        const got = readReplies(parseLoose(await Memory.call(chat, replyPrompt(), user, Math.max(900, 180 * width), signal, 'light')), group.length);
        if (stale(chat, mem)) return null;
        group.forEach((r, k) => { r.said = got.get(k) || ''; });
      }
      const ask = rows.filter(r => !saidBlank(r.said));
      if (ask.length) {
        const user = ask.map((r, k) => `[A${k + 1}]\nFACT: ${r.f.fact}${(r.f as Fact).trap ? `\nFALSE PREMISE: ${r.f.ask}\nSOURCE: ${(r.f as Fact).proof}` : ''}\nSAID: ${r.said}`).join('\n\n');
        const got = readJudgments(parseLoose(await Memory.call(chat, JUDGE_PROMPT, user, 600, signal, 'check')), ask.length);
        if (stale(chat, mem)) return null;
        ask.forEach((r, k) => { r.held = got.get(k) || ((r.f as Fact).trap ? '' : 'kept'); });   // 판정을 못 읽었으면 잊었다고 올리지 않는다 (없는 문제를 만들지 않게)
        // 말만 조금 다르고 같은 낱말로 같은 일을 말하면 흐릿한 것이 아니다 (어긋난다는 판정은 그대로 둔다 — 낱말이 겹쳐도 왼손 · 오른손처럼 틀릴 수 있다)
        for (const r of ask) if (!(r.f as Fact).trap && r.held === 'blurred' && overlap(r.f.fact, r.said) >= 0.4) r.held = 'kept';
      }
      const alive = new Set(mem.memories.filter(m => !m.disabled).map(m => m.id)), holes: ForgotHole[] = [];
      let kept = 0, mended = 0;
      for (const r of rows) {
        if ((r.f as Fact).trap) continue;   // 꾸민 물음은 채점에만 쓴다
        const held = (saidBlank(r.said) ? 'blank' : r.held) as ForgotHole['held'], cause = forgotCause(r.f.src, held, { has: id => alive.has(id), seen: r.seen }), again = recheck.includes(r.f as ForgotHole);
        if (!cause) { if (again) mended++; else kept++; continue; }
        // 메웠는데도 못 떠올리면 다음 처리로: 적어 둔 것은 늘 싣기, 늘 실었는데 어긋나면 고치기
        holes.push({ id: r.f.id, msgId: r.f.msgId, fact: r.f.fact, ask: r.f.ask, note: r.f.note, kind: r.f.kind, src: r.f.src, said: held === 'blank' ? '' : cleanStr(r.said, 200), held, cause, done: '', ...(again ? { again: true } : {}) });
      }
      const sweptNow = picks.map(p => p.msgId), poolIds = new Set(pool.map(t => t.msgId)), oldSwept = fresh ? (prev.swept || []).filter(id => !poolIds.has(id)) : (prev.swept || []);
      mem.forgot = { at: now(), last: picks.length, kept, mended, quiz: scoreSweep(rows, f => recheck.includes(f as ForgotHole)), swept: [...new Set([...oldSwept, ...sweptNow])],
        holes: [...holes, ...this.holes(mem).filter(h => !h.done && !holes.some(x => x.id === h.id) && !sweptNow.includes(h.msgId))].slice(0, 30) };
      await Memory.save(mem);
      const fresh0 = holes.filter(h => !h.again).length;
      Memory.logActivity('check', tr('memoria.audit.forgot.log', { who: who ? ` (${who})` : '', n: picks.length, holes: fresh0 }) + (recheck.length ? tr('memoria.audit.forgot.logRecheck', { n: recheck.length, mended }) : ''), { chatId: chat.id });
      return { holes: holes.length, scenes: picks.length, mended, rechecked: recheck.length };
    }));
  },
  /** 잊은 사실을 그 장면의 기억으로 적는다 (약속 · 비밀 · 관계는 그 종류로) */
  file(mem: Mem, h: ForgotHole): boolean {
    const summary = cleanStr(h.note || h.fact, 300); if (!summary) return false;
    const hay = `${h.fact} ${summary}`, turn = mem.turns.findIndex(t => t.msgId === h.msgId);
    const m: MemItem = { id: uid(), turn: turn >= 0 ? turn : null, msgId: h.msgId, kind: normKind(h.kind || 'fact'), summary, quote: '', importance: FACT_KINDS[h.kind] || 0.75,
      entities: mem.cast.filter(c => [c.name, ...(c.aka || [])].some(n => n && String(n).length >= 2 && hay.includes(n))).map(c => c.name).slice(0, 4),
      tags: ['manual'], hints: [], visibility: 'public', owner: '', pinned: false, disabled: false, manual: true, trigger: '', ts: now() };
    mem.memories.push(m);
    h.src = { kind: 'memory', id: m.id }; h.done = 'filed';
    return true;
  },
  /** 메우기 — 까닭에 맞는 일을 한다. text: 「고치기」로 받은 새 기억 글. 반환: 했는가 (저장은 부른 쪽이 한다) */
  mend(mem: Mem, h: ForgotHole, text?: string | null): boolean {
    const m = h.src?.kind === 'memory' ? mem.memories.find(x => x.id === (h.src as { id: string }).id && !x.disabled) : null, fix = FORGOT_CAUSE[h.cause]?.fix;
    // 안 떠오른 기억은 고정하지 않는다 — 고정하면 무슨 말에든 그 기억이 답마다 실린다. 물었던 말의 낱말을 단서로 달아, 그 일을 꺼낼 때 떠오르게 한다
    if (fix === 'cue' && m) { cueFromQuestion(mem, m, h); h.done = 'cued'; return true; }
    if (fix === 'edit' && m) {
      const next = cleanStr(text, 300); if (!next || next === m.summary) return false;
      m.summary = next; m.manual = true; delete m.av; delete m.acv;   // 본문이 바뀌었으니 임베딩은 다시 잡는다 (내장 벡터는 글에서 다시 잰다)
      h.done = 'edited'; return true;
    }
    return this.file(mem, h);   // 기록 안 됨 · 요약에서 빠짐, 또는 가리키던 기억이 사라진 것
  },
  /** 한 번에 고칠 수 있는 것들과 고친 뒤 모습 (서고는 건드리지 않는다). 비밀 추가 · 고정했거나 직접 적은 기억의 수정은 하나씩 보게 뺀다 */
  plan(mem: Mem, msgs: Msg[]): MendPlan[] {
    const byId = new Map(msgs.map(m => [m.id, m])), out: MendPlan[] = [];
    for (const h of this.holes(mem)) {
      const msg = byId.get(h.msgId); if (h.done || !msg) continue;
      const fix = FORGOT_CAUSE[h.cause]?.fix, m = h.src?.kind === 'memory' ? mem.memories.find(x => x.id === (h.src as { id: string }).id && !x.disabled) : undefined;
      if (!fix || (fix !== 'file' && !m) || (fix === 'file' && h.kind === 'secret')) continue;
      const text = cleanStr(h.note || h.fact, 300); if (!text || (fix === 'file' && mem.memories.some(x => x.summary === text))) continue;
      let after = text;
      if (fix === 'cue') { const draft = { ...m! }; if (!cueFromQuestion(mem, draft, h)) continue; after = (draft.hints || []).slice((m!.hints || []).length).join(' · '); }
      if (fix === 'edit' && (m!.summary === text || m!.manual || m!.pinned || h.kind === 'secret')) continue;
      if (after) out.push({ h, fix, m, before: m?.summary || '', after, msg, hash: mesHashOf(msg) });
    }
    return out;
  },
  /** 고른 것만 고친다 — 복구 지점을 먼저 남기고, 그사이 바뀐 것은 건너뛴다. 반환: 고친 수 (-1 = 복구 지점을 만들지 못해 손대지 않았다) */
  async applyPlan(chat: ChatM, mem: Mem, rows: MendPlan[]): Promise<number> {
    if (!rows.length || stale(chat, mem)) return 0;
    if (!await Memory.checkpoint(mem, '한 번에 고치기 전').catch(() => null)) return -1;
    let n = 0;
    for (const { h, fix, m, before, after, msg, hash } of rows) {
      if (h.done || !mem.forgot?.holes.includes(h) || mesHashOf(msg) !== hash || (m && (!mem.memories.includes(m) || m.disabled || m.summary !== before))) continue;
      if (fix === 'file') { if (mem.memories.some(x => x.summary === after) || !this.file(mem, h)) continue; }
      else if (fix === 'cue') { if (!cueFromQuestion(mem, m!, h)) continue; h.done = 'cued'; }
      else { if (m!.manual || m!.pinned) continue; m!.summary = after; delete m!.av; delete m!.acv; delete m!.avm; h.done = 'edited'; }
      n++;
    }
    if (n) await this.after(chat, mem);
    return n;
  },
  /** 메운 뒤 — 저장하고, 임베딩을 채우고, 장부를 새로 뜬다 */
  async after(chat: ChatM, mem: Mem) { await Memory.save(mem); Memory.reinjectNow(chat); await Memory.embedMemories(chat, mem).catch(e => console.warn('[장기기억] 임베딩', e)); },
  /** 넘기기 — 목록에서 뺀다 */
  async skip(mem: Mem, id: string) { if (!mem.forgot) return; mem.forgot.holes = mem.forgot.holes.filter(x => x.id !== id); await Memory.save(mem); },
};
