// 작중 달력 · 날 세기 · 작가 계획 · 인물별 모아 보기 · 회상 시험 — 화면이 부르는 조회 · 편집 함수들 (서고를 고친 뒤 저장은 부르는 쪽이 한다)
import { S, uid, now } from '../../lib/core';
import type { MemoryApi } from './api';
import type { Bond, CanonRow, CastCard, ChatM, Mem, MemItem, Msg, Pledge, StatusRow, Tracker } from '../types';
import { ekey, low, cleanStr, normLockKind, parseLoose, repliesOf, sameKnowledgeScope, nearText, canonSlot, VOLATILE, STANDING_KINDS, LANG_DIRECTIVES, absorbMemory, relinkMemories, freezes } from './base';
import { dropLexStats } from './lexicon';
import * as MP from '../prompts';
import { parseStoryDate, storyDatesOf, isIsoDate, trackerText, trackerLineOf, veilLeaks } from '../calendar';
import { VEIL_PROMPT, SWEEP_PROMPT } from '../directives';
import { groundedIn, soundsHedged, threadTouched, negated, isEndedValue } from '../craft';
import { t as tr } from '../../i18n';

/** 인물 한 사람에 얽힌 기록을 모은 것 (인물별 화면용) */
export interface PersonView {
  name: string; card: CastCard | null;
  /** 지금 상태 줄 (믿음 포함) */ states: StatusRow[];
  /** 이 사람이 남을 대하는 줄 · 남이 이 사람을 대하는 줄 */ bondsOut: Bond[]; bondsIn: Bond[];
  /** 이 사람이 나오는 공개 기억 */ memories: MemItem[];
  /** 이 사람이 쥔 속마음 · 비밀 */ own: MemItem[];
  /** 남의 비밀 가운데 이 사람이 아는 것 · 짐작만 하는 것 */ knows: MemItem[]; suspects: MemItem[];
  /** 온전히 기억하지 못하는 일 */ dim: MemItem[];
  /** 이 사람이 얽힌 서약 */ pledges: Pledge[];
  /** 이 사람에게 걸린 날 세기와 지금 글 */ trackers: { tracker: Tracker; text: string }[];
}
/** 묵은 기록 손질 거리 하나 — zone 1: 모델 없이 찾은 것, 2: 모델이 살펴 찾은 것. ask: 확실치 않아 체크를 풀어 두고 묻는 것 */
export interface SweepFind {
  key: string; zone: 1 | 2; type: 'twin' | 'record' | 'state' | 'canon' | 'rule-stale' | 'rule-off' | 'memory-stale';
  head: string; lines: string[]; id?: string; keep?: string; drops?: string[]; ask?: boolean;
}
/** 깊은 손질에서 모델에게 묻는 줄 */
export interface SweepRow { tag: string; shelf: 'state' | 'rule' | 'belief' | 'memory'; row: StatusRow | CanonRow | MemItem; line: string }
export interface SweepStats { merged: number; off: number; passed: number; retired: number; states: number }
export interface RecallTestRow { id: string; kind: string; summary: string; hidden: boolean; reason: string; score: number }
export interface RecallTest { rows: RecallTestRow[]; chapter: string; cards: string[]; transcript: string[] }

export interface Part6 {
  /** 턴마다의 작중 날짜 ('' = 모름) · 지금 날짜 */
  storyDates(mem: Mem): string[];
  storyToday(mem: Mem): string;
  /** 턴의 "언제" 글에서 달력 날짜를 다시 읽어 적는다. 반환: 바뀐 턴 수 */
  restampDates(mem: Mem): number;
  /** 작중 날짜 직접 고침: 그 메시지(번호 0부터)를 덮는 턴부터 그 날짜로 잇는다. date 가 비면 고침을 지운다. 반환: 고친 턴의 답변 id ('' = 그 메시지를 덮는 기록이 없다) */
  setDateFix(mem: Mem, msgs: Msg[], msgIndex: number, date: string | null): string;
  addTracker(mem: Mem, input: Partial<Tracker>): Tracker | null;
  updateTracker(mem: Mem, id: string, patch: Partial<Tracker>): Tracker | null;
  removeTracker(mem: Mem, id: string): boolean;
  /** 날 세기마다 지금 글 (날짜를 모르면 text 는 '') */
  trackerRows(mem: Mem): { tracker: Tracker; text: string }[];
  /** 장부에 싣는 한 줄 — present: 지금 장면에 있는 사람 이름들 (없으면 '늘 싣기'와 사람이 정해지지 않은 것만) */
  trackerLine(mem: Mem, present?: string[]): string;
  /** 작가 계획의 가린 줄을 직접 정한다. 답을 흘리는 줄이면 적지 않고 leak: true */
  setVeil(mem: Mem, id: string, veil: string): { ok: boolean; leak: boolean };
  /** 가린 줄이 없는 작가 계획에 가린 줄을 받아 적는다 (모델 호출 1번 · 답을 흘리는 줄은 버린다) */
  veilPlans(chat: ChatM, mem: Mem, signal?: AbortSignal): Promise<{ made: number; rejected: number }>;
  /** 아는 사람 · 짐작하는 사람을 손으로 정한다 — 그 뒤로 사서가 덮어쓰지 않는다 */
  setKnowers(mem: Mem, id: string, who: { knowers?: string[]; guessers?: string[] } | null): boolean;
  personView(mem: Mem, name: string): PersonView;
  /** 서약 훑기 — 오래된 서약을 지금까지의 요약과 견주어 끝난 것에 "풀린 듯" 의견을 붙인다 (모델 호출 1번 · 닫거나 지우지 않는다). 반환 { checked(본 서약 수), flagged(의견을 붙인 수) } */
  sweepPledges(chat: ChatM, mem: Mem, signal?: AbortSignal): Promise<{ checked: number; flagged: number }>;
  /** 대화마다 한 번, 그 뒤로는 답변이 정해 둔 수(pledgeSweepTurns)만큼 쌓일 때마다 서약을 훑는다. 실패해도 다음 주기까지 기다린다 */
  maybeSweepPledges(chat: ChatM, mem: Mem, signal?: AbortSignal): Promise<void>;
  /** "이 말을 보내면 무엇이 떠오르나" — 장부를 짓지 않고 회상만 해 본다 (학습 · 쉬어가기 기록에 남지 않는다) */
  recallTest(chat: ChatM, text: string, msgs?: Msg[] | null): RecallTest;
  /** 묵은 기록 빠른 손질 — 모델 없이 찾는다: 같은 턴에 겹쳐 적힌 기억 · 사서의 기억이 이미 덮은 턴 기록 · 지난 장면의 상태 · 열쇠만 다른 같은 세계관 */
  sweepQuick(mem: Mem): SweepFind[];
  /** 깊은 손질에서 물을 것 — 오래가는 상태 · 살아 있는 세계관 · 풀리지 않은 오해 · 오래 살펴보지 않은 오래가는 기억 */
  sweepDeepRows(mem: Mem): SweepRow[];
  /** 깊은 손질의 근거 — 요약(옛 것부터)과 아직 요약되지 않은 최근 턴 기록 */
  sweepStory(mem: Mem): string;
  /** 깊은 손질 — 묶음마다 모델을 한 번 부른다. onStep(done, total). 살펴본 줄은 asked 에 담는다 */
  sweepDeep(chat: ChatM, mem: Mem, opts?: { onStep?: ((done: number, total: number) => void) | null; asked?: SweepRow['row'][]; signal?: AbortSignal }): Promise<SweepFind[]>;
  /** 고른 손질 거리를 서고에 적용한다 (저장은 부르는 쪽이) */
  applySweep(mem: Mem, picks: SweepFind[], asked?: SweepRow['row'][]): SweepStats;
}

const TRACKER_MAX = 30;
/** 깊은 손질이 한 번 부를 때 묻는 줄 수 */
export const SWEEP_BATCH = 25;
/** 서약 훑기가 한 번에 보는 서약 수 · 요약에 싣는 글자 수 */
const SWEEP_MAX = 20, SWEEP_STORY = 30000;
function cleanTracker(input: Partial<Tracker>, base?: Tracker): Tracker | null {
  const t = { ...(base || {}), ...input } as Tracker, type = (['count', 'until', 'cycle'] as const).find(x => x === t.type) || 'count', label = cleanStr(t.label, 40);
  if (!label) return null;
  const out: Tracker = { id: base?.id || 'k' + uid(), label, type, people: [...new Set((t.people || []).map(p => cleanStr(p, 60)).filter(Boolean))].slice(0, 2), inject: t.inject === 'always' || t.inject === 'never' ? t.inject : 'present', created: base?.created || now(), updated: now() };
  if (t.disabled) out.disabled = true;
  if (type === 'count') { if (!isIsoDate(t.start)) return null; out.start = t.start; out.firstDay = t.firstDay === 0 ? 0 : 1; }
  if (type === 'until') { if (!isIsoDate(t.target)) return null; out.target = t.target; }
  if (type === 'cycle') { const every = Math.round(Number(t.every) || 0); if (!(every >= 1 && every <= 3660)) return null; out.every = every; out.length = Math.max(1, Math.min(every, Math.round(Number(t.length) || 1))); out.starts = [...new Set((t.starts || []).filter(isIsoDate))].sort().slice(-12); }
  return out;
}

export const part6: Part6 & ThisType<MemoryApi> = {
  storyDates(mem) { return storyDatesOf(mem.turns, mem.dateFix); },
  storyToday(mem) { const d = this.storyDates(mem); return d[d.length - 1] || ''; },
  restampDates(mem) {
    let n = 0, base = '';
    for (const t of mem.turns) { const d = parseStoryDate(t.when, base); if (d) base = d; if ((t.date || '') !== d) { if (d) t.date = d; else delete t.date; n++; } }
    return n;
  },
  setDateFix(mem, msgs, msgIndex, date) {
    const order = new Map(msgs.map((m, i) => [m.id, i])), turn = mem.turns.find(t => (order.get(t.msgId) ?? -1) >= msgIndex); if (!turn) return '';
    const rest = (mem.dateFix || []).filter(f => f.msgId !== turn.msgId);
    mem.dateFix = date && isIsoDate(date) ? [...rest, { msgId: turn.msgId, date }].slice(-40) : rest;
    if (!mem.dateFix.length) delete mem.dateFix;
    return turn.msgId;
  },
  addTracker(mem, input) { const t = cleanTracker(input); if (!t || (mem.trackers || []).length >= TRACKER_MAX) return null; t.people = (t.people || []).map(p => this.canonName(mem, p)); mem.trackers = [...(mem.trackers || []), t]; return t; },
  updateTracker(mem, id, patch) { const i = (mem.trackers || []).findIndex(t => t.id === id); if (i < 0) return null; const t = cleanTracker(patch, mem.trackers![i]); if (!t) return null; t.people = (t.people || []).map(p => this.canonName(mem, p)); mem.trackers![i] = t; return t; },
  removeTracker(mem, id) { const n = (mem.trackers || []).length; mem.trackers = (mem.trackers || []).filter(t => t.id !== id); if (!mem.trackers.length) delete mem.trackers; return (mem.trackers || []).length < n; },
  trackerRows(mem) { const today = this.storyToday(mem); return (mem.trackers || []).map(tracker => ({ tracker, text: trackerText(tracker, today) })); },
  trackerLine(mem, present = []) { return trackerLineOf(mem.trackers, this.storyToday(mem), new Set(present.map(n => ekey(this.canonName(mem, n)))), n => ekey(this.canonName(mem, n))); },
  setVeil(mem, id, veil) {
    const p = mem.pledges.find(x => x.id === id); if (!p) return { ok: false, leak: false };
    const v = cleanStr(veil, 200); if (!v) { delete p.veil; return { ok: true, leak: false }; }
    if (veilLeaks(v, p.summary, mem.cast.flatMap(c => [c.name, ...(c.aka || [])]))) return { ok: false, leak: true };
    p.veil = v; return { ok: true, leak: false };
  },
  async veilPlans(chat, mem, signal) {
    const plans = mem.pledges.filter(p => normLockKind(p.kind) === 'author_plan' && p.status === 'active' && !p.veil).slice(0, 8), tags = new Map(plans.map((p, i) => [`a${i + 1}`, p]));
    if (!plans.length) return { made: 0, rejected: 0 };
    const names = mem.cast.flatMap(c => [c.name, ...(c.aka || [])]);
    const parsed = await this.callJson(chat, VEIL_PROMPT, [...tags].map(([tag, p]) => `[${tag}] ${p.summary}`).join('\n'), 1200, signal, 'light') as { veils?: { tag?: unknown; veil?: unknown }[] } | null;
    let made = 0, rejected = 0;
    for (const v of Array.isArray(parsed?.veils) ? parsed!.veils! : []) {
      const p = tags.get(String(v?.tag || '').trim().toLowerCase()), veil = cleanStr(v?.veil, 200); if (!p || !veil || p.veil) continue;
      if (veilLeaks(veil, p.summary, names)) { rejected++; continue; }
      p.veil = veil; made++;
    }
    return { made, rejected };
  },
  setKnowers(mem, id, who) {
    const m = mem.memories.find(x => x.id === id); if (!m) return false;
    if (!who) { delete m.knowLock; return true; }
    const names = (xs?: string[]) => [...new Set((xs || []).map(n => this.canonName(mem, cleanStr(n, 60))).filter(Boolean))];
    if (who.knowers) m.knowers = names(who.knowers).filter(n => ekey(n) !== ekey(m.owner || ''));
    if (who.guessers) { const known = new Set([m.owner || '', ...(m.knowers || [])].map(ekey)); const g = names(who.guessers).filter(n => !known.has(ekey(n))); if (g.length) m.guessers = g; else delete m.guessers; }
    m.knowLock = true; delete m.learned;
    return true;
  },
  personView(mem, name) {
    const canon = this.canonName(mem, name), card = mem.cast.find(c => ekey(c.name) === ekey(canon)) || null, keys = new Set([canon, ...(card?.aka || [])].map(ekey));
    const is = (n?: string | null) => !!n && keys.has(ekey(n)), any = (xs?: string[]) => (xs || []).some(is), live = (m: MemItem) => !m.disabled;
    const hay = [canon, ...(card?.aka || [])].map(low).filter(n => n.length >= 2), today = this.storyToday(mem);
    return {
      name: canon, card,
      states: mem.status.filter(s => is(s.entity) && s.expired == null),
      bondsOut: (mem.bonds || []).filter(b => !b.disabled && is(b.from)), bondsIn: (mem.bonds || []).filter(b => !b.disabled && is(b.to)),
      memories: mem.memories.filter(m => live(m) && m.visibility === 'public' && !(m.tags || []).includes('episode_raw') && any(m.entities)),
      own: mem.memories.filter(m => live(m) && m.visibility !== 'public' && is(m.owner)),
      knows: mem.memories.filter(m => live(m) && m.visibility !== 'public' && !is(m.owner) && any(m.knowers)),
      suspects: mem.memories.filter(m => live(m) && any(m.guessers)),
      dim: mem.memories.filter(m => live(m) && (m.dim || []).some(d => is(d.who))),
      pledges: mem.pledges.filter(p => p.status !== 'resolved' && (is(p.owner) || hay.some(n => low(`${p.summary} ${p.latest?.text || ''}`).includes(n)))),
      trackers: (mem.trackers || []).filter(t => any(t.people)).map(tracker => ({ tracker, text: trackerText(tracker, today) })),
    };
  },
  /**
   * 서약 훑기. 묶음 요약의 떡밥 점검은 그 구간에서 풀린 것만 본다 — 풀린 대목이 요약된 뒤에 적힌 서약, 드러난 적 없이 그 대목 자체가 끝나 버린 비밀은 끝내 닫히지 않고 "지켜야 할 것"으로 남는다.
   * 그래서 요약이 다룬 구간보다 앞서 적힌 서약을 지금까지의 요약 전체와 한 번 견준다 (가장 오래 살펴보지 않은 것부터 SWEEP_MAX 개).
   * 요약에서 글자 그대로 옮긴 근거 글귀가 있고 말끝을 흐리지 않은 판정에만 "풀린 듯" 의견을 붙인다 — 닫거나 지우지 않는다 (의견이 붙은 서약을 실을지는 장부가 가린다: 직접 적은 것 · 최우선은 그대로 실린다).
   * 볼 서약이나 요약이 없으면 모델을 부르지 않는다
   */
  async sweepPledges(chat, mem, signal) {
    const covered = this.summaryCoveredTurn(mem), done = () => { mem.pledgeSweepAt = repliesOf(mem.turns); };
    const story = [...mem.arcs.filter(a => a.carried), ...[...mem.arcs.filter(a => !a.carried), ...mem.chunks].sort((a, b) => a.from - b.from)].map(s => String(s.text || '').trim()).filter(Boolean).join('\n\n').slice(-SWEEP_STORY);
    const rows = mem.pledges.filter(l => l.status === 'active' && !l.suggestResolved && !l.upheld && normLockKind(l.kind) !== 'author_plan' && threadTouched(l) < covered)
      .sort((a, b) => (a.checkedTurn ?? -1) - (b.checkedTurn ?? -1) || threadTouched(a) - threadTouched(b)).slice(0, SWEEP_MAX), tags = new Map(rows.map((l, i) => [`p${i + 1}`, l]));
    if (!rows.length || !story) { done(); return { checked: 0, flagged: 0 }; }
    const parsed = parseLoose(await this.call(chat, `${SWEEP_PROMPT}${this.langLine()}`, `The story so far:\n${story}\n\nPledges on file:\n${[...tags].map(([tag, l]) => `[${tag}] (${normLockKind(l.kind)}) ${l.summary}${l.latest?.text ? ` — now: ${l.latest.text}` : ''}`).join('\n')}`, 1500, signal, 'summary')) as { done?: { tag?: unknown; how?: unknown; said?: unknown }[] } | null;
    if ((this.get(mem.id) || mem) !== mem) return { checked: 0, flagged: 0 };   // 기다리는 사이 서고가 바뀌었다 (되돌리기 · 불러오기) — 낡은 판정은 버린다
    let flagged = 0; done();
    for (const d of Array.isArray(parsed?.done) ? parsed!.done! : []) {
      const l = tags.get(String(d?.tag || '').trim().toLowerCase().replace(/[\[\]]/g, '')), how = cleanStr(d?.how, 200);
      if (!l || l.status !== 'active' || l.suggestResolved || !groundedIn(d?.said, `${story}\n${l.summary || ''}`) || soundsHedged(how)) continue;
      l.suggestResolved = true; l.suggestTurn = null; l.suggestBy = ''; l.suggestHow = how || null; flagged++;   // 요약 전체를 보고 붙인 의견이라 어느 한 턴에 묶지 않는다 (그 턴의 답변을 다시 받았다고 의견이 사라지지 않게)
    }
    for (const l of rows) l.checkedTurn = Math.max(l.checkedTurn ?? -1, mem.turns.length - 1);
    return { checked: rows.length, flagged };
  },
  async maybeSweepPledges(chat, mem, signal) {
    const every = Math.round(Number(this.cfg().pledgeSweepTurns) || 0), R = repliesOf(mem.turns); if (every < 1) return;
    if (mem.pledgeSweepAt != null && mem.pledgeSweepAt > R) mem.pledgeSweepAt = R;   // 기록이 걷혀 답변 수가 줄었으면 그때부터 다시 센다
    if (mem.pledgeSweepAt != null ? R - mem.pledgeSweepAt < every : !(mem.chunks.length + mem.arcs.length)) return;   // 첫 훑기는 요약이 하나라도 생긴 뒤에
    try { const r = await this.sweepPledges(chat, mem, signal); if (r.flagged) this.logActivity('summary', tr('memoria.engine.log.pledgeSweep', { n: r.flagged })); }
    catch (e: any) { if (e?.name === 'AbortError' || signal?.aborted) throw e; mem.pledgeSweepAt = R; console.warn('[장기기억] 서약 훑기 실패 (다음 주기에 재시도)', e); }
  },
  sweepQuick(mem) {
    const out: SweepFind[] = [];
    const isRecord = (m: MemItem) => (m.tags || []).includes('episode_raw');
    const free = (m: MemItem) => !m.pinned && !m.manual && !m.knowLock && !m.disabled && !m.retired;
    const EVENTISH = new Set(['event', 'relationship', 'item', 'place', 'fact']);
    const twin = (k: MemItem, m: MemItem) => sameKnowledgeScope(k, m) && (k.when || '') === (m.when || '')
      && (k.kind === m.kind || (EVENTISH.has(k.kind) && EVENTISH.has(m.kind) && !k.lasting && !m.lasting))
      && Boolean(k.closed) === Boolean(m.closed)
      && negated(k.summary || '') === negated(m.summary || '') && nearText(k.summary, m.summary) >= 0.65;
    const byTurn = new Map<number, MemItem[]>();
    for (const m of mem.memories) {
      if (m.turn == null || !Number.isFinite(m.turn)) continue;
      if (!byTurn.has(m.turn)) byTurn.set(m.turn, []);
      byTurn.get(m.turn)!.push(m);
    }
    for (const [turn, rows] of [...byTurn].sort((a, b) => a[0] - b[0])) {
      const groups: MemItem[][] = [];
      for (const m of rows) {
        if (!free(m) || isRecord(m) || m.misbelief) continue;
        const g = groups.find(g => g.some(k => twin(k, m)));
        if (g) g.push(m); else groups.push([m]);
      }
      const going = new Set<string>();
      for (const g of groups) {
        if (g.length < 2) continue;
        const keep = g.slice().sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0) || String(b.summary || '').length - String(a.summary || '').length)[0];
        const drops = g.filter(m => m !== keep);
        for (const d of drops) going.add(d.id);
        out.push({ key: `t:${keep.id}`, zone: 1, type: 'twin', head: tr('memoria.sweep.head.twin', { t: turn + 1 }), keep: keep.id, drops: drops.map(m => m.id),
          lines: [tr('memoria.sweep.line.keep', { text: keep.summary }), ...drops.map(m => tr('memoria.sweep.line.merge', { text: m.summary }))] });
      }
      // 턴 기록 — 사서가 그 턴을 기억으로 이미 적었으면 같은 일이 두 번 실린다 (그 전에 쌓인 것을 끈다)
      // 닮았다는 것만으로 끄지 않는다 — 턴 기록이 더 길면 기억에 없는 대목(까닭 · 뒷일)을 혼자 들고 있다. 기억 하나가 거의 다 덮을 때만 끈다
      const open = rows.filter(m => !isRecord(m) && !m.disabled && !going.has(m.id) && (m.visibility || 'public') === 'public');
      for (const r of rows.filter(m => isRecord(m) && free(m))) {
        const by = open.slice().sort((a, b) => nearText(r.summary, b.summary) - nearText(r.summary, a.summary))[0];
        // 가려 둔 일을 공개로 한 번 더 적은 턴 기록 — 같은 턴의 비공개 · 비밀 기억과 겹치면 길이와 상관없이 끈다
        const veiled = rows.filter(m => !isRecord(m) && !m.disabled && (m.visibility || 'public') !== 'public' && m.kind !== 'impression').sort((a, b) => nearText(r.summary, b.summary) - nearText(r.summary, a.summary))[0];
        if (veiled && nearText(r.summary, veiled.summary) >= 0.45) {
          out.push({ key: `e:${r.id}`, zone: 1, type: 'record', head: tr('memoria.sweep.head.recordVeiled', { t: turn + 1 }), id: r.id, lines: [tr('memoria.sweep.line.off', { text: r.summary }), veiled.visibility === 'secret' ? tr('memoria.sweep.line.secret', { text: veiled.summary }) : tr('memoria.sweep.line.private', { text: veiled.summary })] });
          continue;
        }
        if (!by || nearText(r.summary, by.summary) < 0.5 || String(r.summary || '').length > String(by.summary || '').length * 1.3) continue;
        out.push({ key: `e:${r.id}`, zone: 1, type: 'record', head: tr('memoria.sweep.head.record', { t: turn + 1 }), id: r.id, lines: [tr('memoria.sweep.line.off', { text: r.summary }), tr('memoria.sweep.line.same', { text: by.summary })] });
      }
    }
    // 상태 — 그 순간의 것(하던 일 · 든 것 · 기분 · 있던 자리)이 장면과 날이 바뀐 뒤에도 살아 있는 줄. 장부는 이미 걸러 싣지만 상태 목록과 점검 차례를 차지한다
    const past = this.pastStatus(mem), nowTurn = mem.turns.length - 1;
    for (const st of mem.status) {
      if (st.expired != null || st.manual || low(st.entity) === 'scene') continue;
      const slot = canonSlot(st.slot), age = nowTurn - (st.turn || 0);
      const momentary = VOLATILE.has(slot) || slot === 'location';
      // 믿음으로 적힌 순간 상태는 지난 장면 가르기에 들지 않는다 — 오래됐으면 같이 올린다
      if (!momentary || age < 8 || !(past(st) || st.claim === 'belief')) continue;
      const what = `${st.entity}.${st.slot} = ${st.value}${st.claim === 'belief' ? tr('memoria.sweep.line.beliefOf', { who: st.owner || st.entity }) : ''}`;
      out.push({ key: `s:${st.id}`, zone: 1, type: 'state', head: tr('memoria.sweep.head.state', { t: (st.turn || 0) + 1 }), id: st.id, lines: [tr('memoria.sweep.line.passed', { text: what })] });
    }
    // 세계관 — 열쇠 이름만 다르고 값이 거의 같은 줄. 나중에 확인된 줄을 남기고 다른 줄은 지나간 것으로 둔다
    const live = mem.canon.filter(r => r.expired == null && !r.manual && String(r.value || '').length >= 8);
    const passed = new Set<string>();
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j];
        if (passed.has(a.id) || passed.has(b.id)) continue;
        if (a.scope !== b.scope || (a.scopeName || '') !== (b.scopeName || '') || negated(a.value) !== negated(b.value)) continue;
        const la = String(a.value).length, lb = String(b.value).length;
        if (nearText(a.value, b.value) < 0.8 || Math.min(la, lb) / Math.max(la, lb) < 0.6) continue;
        const keep = (b.turn || 0) > (a.turn || 0) || ((b.turn || 0) === (a.turn || 0) && lb > la) ? b : a, drop = keep === a ? b : a;
        passed.add(drop.id);
        out.push({ key: `c:${drop.id}`, zone: 1, type: 'canon', head: tr('memoria.sweep.head.canon'), id: drop.id, lines: [tr('memoria.sweep.line.keep', { text: `${keep.key} = ${keep.value}` }), tr('memoria.sweep.line.passed', { text: `${drop.key} = ${drop.value}` })] });
      }
    }
    // 같은 것을 다른 칸(범위)이나 다른 열쇠 이름으로 한 번 더 적은 줄 — 열쇠 낱말이 절반 넘게 같고 값도 절반은 겹칠 때.
    // 한쪽에만 있는 내용이 있을 수 있어 체크를 풀어 두고 묻는다 (긴 줄을 남긴다)
    const keyWords = (r: CanonRow) => new Set(low(r.key || '').split(/[^\p{L}\p{N}]+/u).filter(w => [...w].length >= 2));
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j];
        if (passed.has(a.id) || passed.has(b.id) || negated(a.value) !== negated(b.value)) continue;
        const ka = keyWords(a), kb = keyWords(b), shared = [...ka].filter(w => kb.has(w)).length;
        if (!shared || shared / Math.min(ka.size, kb.size) < 0.5 || nearText(a.value, b.value) < 0.5) continue;
        const la = String(a.value).length, lb = String(b.value).length;
        const keep = lb > la * 1.15 || (la <= lb * 1.15 && (b.turn || 0) > (a.turn || 0)) ? b : a, drop = keep === a ? b : a;
        passed.add(drop.id);
        out.push({ key: `c:${drop.id}`, zone: 1, type: 'canon', ask: true, head: tr('memoria.sweep.head.canonAsk'), id: drop.id,
          lines: [tr('memoria.sweep.line.keep', { text: `(${keep.scopeName || keep.scope || 'world'}) ${keep.key} = ${keep.value}` }), tr('memoria.sweep.line.passed', { text: `(${drop.scopeName || drop.scope || 'world'}) ${drop.key} = ${drop.value}` })] });
      }
    }
    return out;
  },
  sweepDeepRows(mem) {
    const now = mem.turns.length - 1;
    const wait = (a: { checkedTurn?: number; turn?: number | null }, b: { checkedTurn?: number; turn?: number | null }) => ((a.checkedTurn ?? -1) - (b.checkedTurn ?? -1)) || ((a.turn || 0) - (b.turn || 0));
    const rules = mem.canon.filter(r => r.expired == null && !r.manual && r.key && r.value).sort(wait).slice(0, 40);
    const beliefs = mem.memories.filter(m => m.misbelief && !m.retired && !m.disabled && !m.pinned).sort(wait).slice(0, 20);
    const standing = mem.memories.filter(m => STANDING_KINDS.has(m.kind) && !m.misbelief && !m.retired && !m.disabled && !m.manual && !m.pinned
      && m.turn != null && now - m.turn >= 6).sort(wait).slice(0, 40);
    // 오래가는 상태(다친 곳 · 행방 · 처지) — 순간 상태는 빠른 손질이 맡는다
    const states = mem.status.filter(s => s.expired == null && !s.manual && low(s.entity) !== 'scene'
      && !VOLATILE.has(canonSlot(s.slot)) && canonSlot(s.slot) !== 'location' && !isEndedValue(s.value) && now - (s.turn || 0) >= 6).sort(wait).slice(0, 30);
    return [
      ...states.map((row, i): SweepRow => ({ tag: `t${i + 1}`, shelf: 'state', row, line: `(status, t${(row.turn || 0) + 1}) ${row.entity}.${row.slot} = ${row.value}${row.claim === 'belief' ? ` (belief of ${row.owner || row.entity})` : ''}` })),
      ...rules.map((row, i): SweepRow => ({ tag: `r${i + 1}`, shelf: 'rule', row, line: `(${row.scope || 'session'}, filed t${(row.createdTurn ?? row.turn ?? 0) + 1}) ${row.key} = ${row.value}` })),
      ...beliefs.map((row, i): SweepRow => ({ tag: `m${i + 1}`, shelf: 'belief', row, line: `(t${(row.turn ?? 0) + 1}) ${row.owner || 'someone'} believes: ${row.summary}${row.truth ? ` (in truth: ${row.truth})` : ''}` })),
      ...standing.map((row, i): SweepRow => ({ tag: `s${i + 1}`, shelf: 'memory', row, line: `(${row.kind}, t${(row.turn ?? 0) + 1}) ${row.summary}` })),
    ];
  },
  sweepStory(mem) {
    const sums = [...mem.arcs, ...mem.chunks].filter(s => String(s.text || '').trim()).sort((a, b) => (a.from || 0) - (b.from || 0) || (b.to || 0) - (a.to || 0));
    // 연대기가 덮은 구간의 잔 요약은 뺀다 — 같은 구간을 두 번 읽히지 않게. 길면 앞쪽(옛 일)을 줄인다
    const arcs = mem.arcs.filter(a => !a.carried);
    const rows = sums.filter(s => mem.arcs.includes(s) || !arcs.some(a => a.from <= s.from && a.to >= s.to))
      .map(s => `[${s.carried ? 'earlier chat' : `t${s.from + 1}–t${s.to + 1}`}] ${String(s.text).trim()}`);
    const covered = Math.max(-1, ...sums.filter(s => !s.carried).map(s => s.to ?? -1));
    const tail = mem.turns.map((t, i) => ({ t, i })).filter(x => x.i > covered && x.t.digest && !x.t.failed).slice(-30).map(x => `[t${x.i + 1}] ${x.t.digest}`);
    let text = rows.join('\n');
    if (text.length > 14000) text = `…${text.slice(-14000)}`;
    return [text, tail.length ? `Latest turns:\n${tail.join('\n')}` : ''].filter(Boolean).join('\n\n');
  },
  async sweepDeep(chat, mem, { onStep = null, asked = [], signal } = {}) {
    const rows = this.sweepDeepRows(mem), story = this.sweepStory(mem);
    const out: SweepFind[] = [];
    if (!rows.length || !story) return out;
    // 긴 글을 읽고 나면 출력 언어 지시가 흐려진다 — 맨 끝에서 한 번 더 짚는다 (자동일 때는 생략)
    const lang = this.cfg().language, tail = lang && lang !== 'auto' && LANG_DIRECTIVES[lang] ? `\n\n(${LANG_DIRECTIVES[lang]} This holds even where the material above is in another language: translate it, never copy sentences over — except the verbatim fields named above, the "recall" cues, and proper names.)` : '';
    const tagOf = (v: unknown) => String(v ?? '').replace(/[[\]\s]/g, '').toLowerCase();
    const total = Math.ceil(rows.length / SWEEP_BATCH);
    for (let i = 0; i < total; i++) {
      onStep?.(i, total);
      const part = rows.slice(i * SWEEP_BATCH, (i + 1) * SWEEP_BATCH), at = new Map(part.map(x => [x.tag, x]));
      const reply = await this.call(chat, MP.SHELF_SWEEP_PROMPT, `STORY SO FAR:\n${story}\n\nENTRIES:\n${part.map(x => `[${x.tag}] ${x.line}`).join('\n')}${tail}`, 3000, signal, 'summary');
      const plan = parseLoose(reply) as { verdicts?: unknown } | unknown[] | null;
      const list: unknown[] | null = Array.isArray(plan) ? plan : Array.isArray(plan?.verdicts) ? plan.verdicts : null;
      if (!list) throw new Error(cleanStr(reply, 40) ? tr('memoria.sweep.err.unread') : tr('memoria.sweep.err.empty'));
      asked.push(...part.map(x => x.row));
      for (const v0 of list) {
        const v = (v0 || {}) as { tag?: unknown; verdict?: unknown; why?: unknown };
        const x = at.get(tagOf(v.tag)), verdict = String(v.verdict || '').toLowerCase().replace(/[^a-z]/g, '');
        if (!x || !['stale', 'offcanon'].includes(verdict) || (verdict === 'offcanon' && x.shelf !== 'rule')) continue;
        at.delete(x.tag);
        const why = cleanStr(v.why, 160), whyLine = why ? [tr('memoria.sweep.line.why', { text: why })] : [];
        if (x.shelf === 'state') { const r = x.row as StatusRow; out.push({ key: `s:${r.id}`, zone: 2, type: 'state', head: tr('memoria.sweep.head.stateDeep', { t: (r.turn || 0) + 1 }), id: r.id, lines: [`${r.entity}.${r.slot} = ${r.value}`, ...whyLine] }); }
        else if (x.shelf === 'rule') { const r = x.row as CanonRow; out.push({ key: `r:${r.id}`, zone: 2, type: verdict === 'stale' ? 'rule-stale' : 'rule-off', head: verdict === 'stale' ? tr('memoria.sweep.head.ruleStale') : tr('memoria.sweep.head.ruleOff'), id: r.id, lines: [`${r.key} = ${r.value}`, ...whyLine] }); }
        else { const r = x.row as MemItem; out.push({ key: `m:${r.id}`, zone: 2, type: 'memory-stale', head: x.shelf === 'belief' ? tr('memoria.sweep.head.belief', { t: (r.turn ?? 0) + 1 }) : tr('memoria.sweep.head.memory', { t: (r.turn ?? 0) + 1 }), id: r.id, lines: [r.summary, ...whyLine] }); }
      }
    }
    onStep?.(total, total);
    return out;
  },
  applySweep(mem, picks, asked = []) {
    const stats: SweepStats = { merged: 0, off: 0, passed: 0, retired: 0, states: 0 };
    const byId = new Map(mem.memories.map(m => [m.id, m])), rule = new Map(mem.canon.map(r => [r.id, r])), state = new Map(mem.status.map(x => [x.id, x]));
    const gone = new Map<string, string>();
    for (const f of picks) {
      if (f.type === 'twin') {
        const keep = byId.get(f.keep || ''), drops = (f.drops || []).map(id => byId.get(id)).filter((m): m is MemItem => !!m && !gone.has(m.id));
        if (!keep || gone.has(keep.id) || !drops.length) continue;
        for (const a of drops) { absorbMemory(keep, a); gone.set(a.id, keep.id); }
        delete keep.av; delete keep.acv;   // 임베딩은 다음 계산 때 다시
        stats.merged += drops.length;
      } else if (f.type === 'record') {
        const m = byId.get(f.id || '');
        if (m && !m.disabled) { m.disabled = true; stats.off++; }
      } else if (f.type === 'canon' || f.type === 'rule-stale' || f.type === 'rule-off') {
        const r = rule.get(f.id || '');
        if (!r || r.expired != null) continue;
        r.expired = r.turn ?? 0;
        if (f.type === 'rule-off') r.offCanon = true;   // 세계관이 아니라고 내린 줄 — 같은 값이 또 적혀도 되살리지 않는다 (세계 탭에서 눌러 되살릴 수 있다)
        stats.passed++;
      } else if (f.type === 'state') {
        const x = state.get(f.id || '');
        if (x && x.expired == null) { x.expired = x.turn ?? 0; stats.states++; }   // 다시 적히면 살아난다. 세계 탭에서 눌러 되살릴 수도 있다
      } else if (f.type === 'memory-stale') {
        const m = byId.get(f.id || '');
        if (m && !m.retired) { m.retired = { turn: -1, now: '', manual: true }; stats.retired++; }
      }
    }
    if (gone.size) {
      mem.memories = mem.memories.filter(m => !gone.has(m.id));
      relinkMemories(mem, gone);
    }
    for (const row of asked) row.checkedTurn = mem.turns.length - 1;   // 이번에 살펴본 줄 — 다음에는 다른 줄 차례
    dropLexStats(mem);
    freezes.delete(mem.id);   // 고정해 둔 장부에 사라진 줄이 남지 않게 다음 턴에 새로 짓는다
    return stats;
  },
  recallTest(chat, text, msgs) {
    const mem = this.get(chat.id), q = String(text || '').trim(); if (!mem || !q) return { rows: [], chapter: '', cards: [], transcript: [] };
    const list = Array.isArray(msgs) ? msgs : undefined, P = this.buildPacketSections(chat, mem, [], { query: q, ...(list ? { msgs: list } : {}), noDirection: true, rawRecall: true });
    const row = (m: MemItem, hidden: boolean): RecallTestRow => { const tr = P.trace.get(m.id); return { id: m.id, kind: m.kind, summary: m.summary, hidden, reason: tr?.reason || '', score: tr?.score || 0 }; };
    return {
      rows: [...P.publicRecall.map(m => row(m, false)), ...P.protectedRecall.map(m => row(m, true))],
      chapter: P.summaries.find(s => s.recalled)?.text || '',
      cards: (P.cards || []).map(c => [c.head, ...c.lines].join('\n')),
      transcript: (P.transcript || []).map(h => h.lines.map(l => `${l.who}: ${l.text}`).join('\n')).filter(Boolean),
    };
  },
};
// 지금 열린 방의 페르소나 이름 (없으면 '')
export const personaNameOf = (chat: ChatM | null | undefined) => { try { return chat ? S.persona(chat)?.name || '' : ''; } catch { return ''; } };
