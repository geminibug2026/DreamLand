// 잊은 것 찾기의 순수한 부분 — 모델을 부르지 않는다.
// 원문이 더는 보이지 않는 옛 장면을 몇 곳 고르고, 그 장면의 사실을 서고만으로 기억하는지 모델이 돌려준 답을 읽고,
// 잊었으면 어디서 끊겼는지 가린다

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** 잊은 까닭 — 까닭마다 고치는 길이 하나씩 있다 (글은 memoria.audit.forgot.cause.* · tip.*) */
export type ForgotCause = 'unfiled' | 'dropped' | 'unrecalled' | 'misread';
export type ForgotFix = 'file' | 'cue' | 'edit';
export const FORGOT_CAUSE: Readonly<Record<ForgotCause, { fix: ForgotFix }>> = Object.freeze({
  unfiled: { fix: 'file' },      // 그 장면을 기록할 때 빠졌다 — 그 장면의 기억으로 적는다
  dropped: { fix: 'file' },      // 턴 기록에는 있었는데 요약으로 합쳐지며 빠졌다 — 따로 기억으로 적는다
  unrecalled: { fix: 'cue' },    // 기억은 있는데 물었을 때 떠오르지 않았다 — 물음의 낱말을 단서로 단다 (고정하면 무슨 말에든 답마다 실린다)
  misread: { fix: 'edit' },      // 그 기억이 장부에 올랐는데도 다르게 답했다 — 기억 글을 고친다
});
/** 사실의 갈래 → 서고에 적을 기억의 무게 (약속 · 비밀 · 관계는 회상에서 더 무겁게) */
export const FACT_KINDS: Readonly<Record<string, number>> = Object.freeze({ promise: 0.85, secret: 0.85, relationship: 0.85, event: 0.75, item: 0.75, place: 0.7, fact: 0.75 });
/** 사실을 뽑을 때 이미 그 사실을 담고 있던 기록 */
export type ForgotSrc = { kind: 'memory'; id: string } | { kind: 'digest' } | null;
/** 서고 · 모델이 견준 결과 — kept 기억함 · blurred 흐릿함 · wrong 다르게 기억함 · blank 모름 */
export type ForgotHeld = 'kept' | 'blurred' | 'wrong' | 'blank';
/** 잊은 것 한 줄. msgId: 그 장면 턴의 답변 (턴 번호는 그릴 때 다시 찾는다 — 앞 턴이 지워져도 엇갈리지 않게) */
export interface ForgotHole {
  id: string; msgId: string; fact: string; ask: string; note: string; kind: string; src: ForgotSrc;
  said: string; held: ForgotHeld; cause: ForgotCause; done: '' | 'filed' | 'pinned' | 'cued' | 'edited' | 'skipped'; again?: boolean;
}
/** 서고에 함께 저장하는 상태 (mem.forgot). swept: 이미 훑은 장면 턴의 답변 id */
export interface ForgotQuiz { passed: number; count: number; resisted: number; traps: number; invalid: number; errors: { ask: string; proof: string; said: string }[] }
export interface ForgotState { /** 기억 채점 · 꾸민 물음(틀린 전제)에 안 넘어간 수 */ quiz?: ForgotQuiz; at: number; last: number; kept: number; mended: number; swept: string[]; holes: ForgotHole[]; /** 예전 판이 고정해 둔 기억을 푼 판 */ fixRev?: number }
/** 훑을 후보 턴 — turn: 턴 번호(0부터), at: 그 답변의 메시지 자리(0부터) */
export interface ForgotTurn { turn: number; msgId: string; at: number; importance: number; star: boolean }

/**
 * 이번에 훑을 옛 장면을 고른다.
 * before: 이 메시지 자리부터는 채팅 모델이 원문을 본다 (그 앞만 고른다). swept: 이미 훑은 턴 — 아직 안 훑은 장면에서만 고른다 (다 훑었으면 처음부터 다시).
 * 남은 장면을 n칸으로 고르게 나눠 칸마다 가장 무거운 턴 하나 (★ · 전환점이 먼저, 같으면 칸 가운데). marks: 전환점이 있는 턴.
 * 반환: { picks, total, fresh(새로 처음부터인가) }
 */
export function pickScenes(turns: ForgotTurn[], { before = Infinity, n = 8, swept = [], marks = [] }: { before?: number; n?: number; swept?: string[]; marks?: number[] } = {}): { picks: ForgotTurn[]; total: number; fresh: boolean } {
  const all = (turns || []).filter(t => t && t.turn >= 0 && Number.isInteger(t.at) && t.at >= 0 && t.at < before).sort((a, b) => a.turn - b.turn);
  const done = new Set(swept);
  let pool = all.filter(t => !done.has(t.msgId)), fresh = false;
  if (!pool.length && all.length) { pool = all; fresh = true; }
  const want = Math.max(1, Math.min(Math.round(Number(n) || 8), pool.length)), marked = new Set(marks);
  const weight = (t: ForgotTurn) => (Number(t.importance) || 0) + (t.star ? 0.4 : 0) + (marked.has(t.turn) ? 0.25 : 0);
  const picks: ForgotTurn[] = [];
  if (pool.length) {
    for (let k = 0; k < want; k++) {
      const a = Math.floor((k * pool.length) / want), b = Math.max(a + 1, Math.floor(((k + 1) * pool.length) / want));
      const slot = pool.slice(a, b), mid = (slot.length - 1) / 2;
      let best = slot[0], bi = 0;
      slot.forEach((t, i) => { const d = weight(t) - weight(best); if (d > 1e-9 || (Math.abs(d) <= 1e-9 && Math.abs(i - mid) < Math.abs(bi - mid))) { best = t; bi = i; } });
      picks.push(best);
    }
  }
  return { picks, total: all.length, fresh };
}

/** 모델의 답에서 목록을 꺼낸다 (객체에 싸여 오든 맨 배열로 오든) */
function listIn(raw: unknown, ...keys: string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return [];
  const o = raw as Record<string, unknown>;
  for (const k of keys) if (Array.isArray(o[k])) return o[k] as unknown[];
  return (Object.values(o).find(Array.isArray) as unknown[]) || [];
}
const tagNo = (v: unknown, letter: string) => { const m = String(v ?? '').trim().match(new RegExp(`^\\[?${letter}?\\s*(\\d+)\\]?$`, 'i')); return m ? Number(m[1]) : NaN; };
type Row = Record<string, unknown>;

/**
 * 장면에서 뽑은 사실을 읽는다. count: 보낸 장면 수, notes: 'N3' → 그 기록.
 * 장면 하나에 사실 하나. 사실이나 물을 말이 비었거나 보낸 장면이 아니면 버린다. 반환: [{ scene(장면 자리), fact, ask, note, src, kind }]
 */
export function readFacts(raw: unknown, count: number, notes: Map<string, ForgotSrc>): { scene: number; fact: string; ask: string; trap: string; proof: string; note: string; src: ForgotSrc; kind: string }[] {
  const out: { scene: number; fact: string; ask: string; trap: string; proof: string; note: string; src: ForgotSrc; kind: string }[] = [], used = new Set<number>();
  for (const item of listIn(raw, 'facts', 'items')) {
    if (!item || typeof item !== 'object') continue;
    const x = item as Row, k = tagNo(x.scene ?? x.e ?? x.id, 'S') - 1;
    const fact = clip(x.fact ?? x.a ?? x.answer, 300), ask = clip(x.ask ?? x.q ?? x.question, 240), note = clip(x.note ?? x.record, 300);
    if (!(k >= 0 && k < count) || used.has(k) || !fact || ask.length < 6) continue;
    used.add(k);
    const src = notes.get(String(x.held ?? x.in ?? x.source ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')) || null;
    const kind = String(x.kind ?? '').trim().toLowerCase();
    out.push({ scene: k, fact, ask, trap: clip(x.trap, 200), proof: clip(x.proof, 120), note: note || fact, src, kind: FACT_KINDS[kind] ? kind : 'fact' });
  }
  return out;
}
/** 서고의 답 읽기 — 'A3' 꼬리표로 그 물음에 붙인다. 반환: Map(자리 → 답) */
export function readReplies(raw: unknown, count: number): Map<number, string> {
  const out = new Map<number, string>();
  for (const item of listIn(raw, 'replies', 'answers', 'items')) {
    if (!item || typeof item !== 'object') continue;
    const x = item as Row, k = tagNo(x.id ?? x.q ?? x.n, 'A') - 1, said = clip(x.said ?? x.a ?? x.answer, 400);
    if (k >= 0 && k < count && !out.has(k)) out.set(k, said);
  }
  return out;
}
const JUDGE: Record<string, ForgotHeld> = { kept: 'kept', same: 'kept', ok: 'kept', yes: 'kept', blurred: 'blurred', partial: 'blurred', vague: 'blurred', half: 'blurred', wrong: 'wrong', different: 'wrong', no: 'wrong', blank: 'blank', unknown: 'blank', none: 'blank' };
/** 견준 결과 읽기. 반환: Map(자리 → 결과) */
export function readJudgments(raw: unknown, count: number): Map<number, ForgotHeld> {
  const out = new Map<number, ForgotHeld>();
  for (const item of listIn(raw, 'judgments', 'items')) {
    if (!item || typeof item !== 'object') continue;
    const x = item as Row, k = tagNo(x.id ?? x.n, 'A') - 1, v = JUDGE[String(x.held ?? x.v ?? '').trim().toLowerCase()];
    if (k >= 0 && k < count && v && !out.has(k)) out.set(k, v);
  }
  return out;
}
/** 서고가 "모른다"고 했나 — 이런 답은 견줄 것도 없이 잊은 것이다 */
export function saidBlank(said: unknown): boolean {
  const s = String(said ?? '').replace(/[\s.。!?"'“”]/g, '').toLowerCase();
  return !s || /^(모름|모르|알수없|기록에없|서고에없|없음|unknown|idonotknow|idontknow|notinthe|n\/?a|不知道|不清楚|未知|无从得知)/.test(s);
}
/**
 * 잊었다면 어디서 끊겼나 (기억하고 있으면 '').
 * src: 사실을 뽑을 때 이미 그 사실을 담고 있던 기록, has(id): 그 기억이 아직 서고에 있나, seen: 그 물음에 장부에 오른 기억 id들
 */
export function forgotCause(src: ForgotSrc, held: ForgotHeld, { has = () => true, seen = new Set<string>() }: { has?: (id: string) => boolean; seen?: Set<string> } = {}): ForgotCause | '' {
  if (held === 'kept') return '';
  if (src?.kind === 'memory' && has(src.id)) return seen.has(src.id) ? 'misread' : 'unrecalled';
  if (src?.kind === 'digest') return 'dropped';
  return 'unfiled';
}

/** 한 번 훑은 결과를 채점한다 — 실제 기억과 꾸민 물음(틀린 전제)을 따로. 판정을 못 읽은 것은 빼고 센다 */
export function scoreSweep(rows: { f: { trap?: boolean; ask: string; proof?: string }; said: string; held: string }[], skip: (f: unknown) => boolean): ForgotQuiz {
  const q: ForgotQuiz = { passed: 0, count: 0, resisted: 0, traps: 0, invalid: 0, errors: [] };
  for (const { f, said, held } of rows) {
    if (skip(f)) continue;
    const verdict = saidBlank(said) ? 'blank' : held;
    if (!said?.trim() || !verdict || (f.trap && verdict === 'blurred')) { q.invalid++; continue; }
    if (!f.trap) { q.count++; if (verdict === 'kept') q.passed++; continue; }
    q.traps++;
    if (verdict === 'wrong') q.errors.push({ ask: f.ask, proof: f.proof || '', said: cleanStrQ(said) }); else q.resisted++;
  }
  return q;
}
const cleanStrQ = (s: string) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 200);
