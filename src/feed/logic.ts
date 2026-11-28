// 밤의 게시판: 순수 계산 — 묶음 되돌리기 · 글 지우기 · 읽기 도우미 · 대화로 되돌아오기 · 대화 중 [post: …] 떼기
// 여기에는 저장소도 화면도 없다(자료 모양만 들여온다). 그래서 node 로 그대로 돌려 볼 수 있다.
// 새로 고칠 때만 쓰는 것(묶음 읽기 · 걸러 내기 · 묶음 넣기 · 회상 · 글 몫)은 batch.ts 에 — 켤 때 싣지 않게
import { ME, type Account, type BatchLog, type FeedState, type Note } from './types';

// ── 씨앗 있는 난수 ── (시험과 회상 뽑기가 같은 씨앗에서 같은 답을 내게)
export type Rnd = () => number;
export const seedOf = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const rng = (seed: number): Rnd => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
let seq = 0;
export const nid = (p = 'n') => p + Date.now().toString(36) + (seq++ % 1296).toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 6);

// ── 손잡이 이름 ──
/** 이름 → 손잡이 (글자 · 숫자 · 밑줄만, 18자까지). 다 지워지면 'note' */
export const slug = (name: unknown) => String(name ?? '').normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 18) || 'note';
export const uniqueHandle = (base: string, taken: Iterable<string>) => { const used = new Set([...taken].map(h => h.toLowerCase())); let h = slug(base), i = 2; while (used.has(h)) h = slug(base).slice(0, 15) + '_' + i++; return h; };

// ── 사람 · 아는 사이 ──
/** 걸러 낼 때 아는 사람들. 손잡이나 이름으로 찾는다 */
export interface Who { id: string; handle: string; name: string }
/** 캐릭터 사이의 열쇠: id 차례로 */
export const relKey = (a: string, b: string) => a < b ? a + '|' + b : b + '|' + a;
/** 아는 사이인가: 사용자가 정한 것 → 자동(같은 대화방에 함께 있었다) */
export function knowsFrom(rels: Record<string, { known: string }> | undefined, shared: Set<string>) {
  return (a: string, b: string) => { if (a === b || a === ME || b === ME) return true; const r = rels?.[relKey(a, b)]; return r?.known === 'yes' ? true : r?.known === 'no' ? false : shared.has(relKey(a, b)); };
}

// ── 되돌리기 · 지우기 ──
/** 방금 묶음을 통째로 거둔다. 그 뒤에 내가 그 묶음의 글에 단 답글도 함께 사라진다. 지운 글의 그림 id 를 돌려준다 */
export function undoBatch(st: FeedState, log: BatchLog | null = st.last): string[] {
  if (!log) return [];
  const gone = new Set(log.notes), imgs: string[] = [];
  for (const n of st.notes) if (n.root && gone.has(n.root)) gone.add(n.id);
  st.notes = st.notes.filter(n => { if (!gone.has(n.id)) return true; if (n.image) imgs.push(n.image); return false; });
  const byId = new Map(st.notes.map(n => [n.id, n]));
  for (const [id, by] of log.likes) { const n = byId.get(id); if (n) n.likes = n.likes.filter(x => x !== by); }
  for (const [id, by] of log.echoes) { const n = byId.get(id); if (n) n.echoes = n.echoes.filter(x => x !== by); }
  for (const [id, by] of log.votes) { const n = byId.get(id); if (n?.poll) delete n.poll.votes[by]; }
  for (const [a, z] of log.ties) if (st.follows[a]) st.follows[a] = st.follows[a].filter(x => x !== z);
  st.notices = st.notices.filter(q => q.batch !== log.id && byId.has(q.note));
  if (st.last?.id === log.id) st.last = null;
  return imgs;
}
/** 글 하나를 지운다 (매달린 답글도). 지운 그림 id 를 돌려준다 */
export function removeNote(st: FeedState, id: string): string[] {
  const gone = new Set([id]); let grew = true;
  while (grew) { grew = false; for (const n of st.notes) if (!gone.has(n.id) && ((n.root && gone.has(n.root)) || (n.re && gone.has(n.re)))) { gone.add(n.id); grew = true; } }
  const imgs = st.notes.filter(n => gone.has(n.id) && n.image).map(n => n.image!);
  st.notes = st.notes.filter(n => !gone.has(n.id)); st.notices = st.notices.filter(q => !gone.has(q.note));
  if (st.last) st.last.notes = st.last.notes.filter(x => !gone.has(x));
  return imgs;
}
/** 글이 max 개를 넘으면 오래된 글(과 그 답글)부터 덜어 낸다. 지운 그림 id 를 돌려준다 */
export function prune(st: FeedState, max = 500): string[] {
  if (st.notes.length <= max) return [];
  const roots = st.notes.filter(n => !n.root).sort((a, b) => a.ts - b.ts), imgs: string[] = []; let over = st.notes.length - max;
  for (const r of roots) { if (over <= 0) break; const before = st.notes.length; imgs.push(...removeNote(st, r.id)); over -= before - st.notes.length; }
  return imgs;
}

// ── 누구와 가까운가 ──
/** 같은 그룹 대화에 있던 사이 → [a, b, 함께한 방 수] (많은 순). 답글이 오가기 쉬운 짝으로 프롬프트에 적는다 */
export function pairsFrom(chats: { charIds?: string[] }[], ids: string[]): [string, string, number][] {
  const on = new Set(ids), tally = new Map<string, number>();
  for (const c of chats) { const g = [...new Set((c.charIds || []).filter(x => on.has(x)))].sort(); for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) tally.set(g[i] + '|' + g[j], (tally.get(g[i] + '|' + g[j]) || 0) + 1); }
  return [...tally].map(([k, n]): [string, string, number] => { const [a, b] = k.split('|'); return [a, b, n]; }).sort((x, y) => y[2] - x[2]);
}

// ── 읽기 도우미 ──
export const visible = (n: Note) => !n.hidden && !n.off;
/** 글에 매달린 답글을 레일 차례로: 위 답글 바로 밑에 그 답글의 답글이 온다. depth 는 0(글에 바로) 또는 1 */
export function threadOf(notes: Note[], rootId: string): { n: Note; depth: number }[] {
  const all = notes.filter(n => n.root === rootId && visible(n)).sort((a, b) => a.ts - b.ts), ids = new Set(all.map(n => n.id)), out: { n: Note; depth: number }[] = [];
  const kids = (id: string | undefined, depth: number) => { for (const n of all) if ((n.re && ids.has(n.re) ? n.re : undefined) === id) { out.push({ n, depth: Math.min(1, depth) }); kids(n.id, depth + 1); } };
  kids(undefined, 0); return out;
}
/** 내가 쓴 글 · 답글 가운데 아직 아무 캐릭터도 답하지 않은 것 (다음 새로 고침이 챙길 것들) */
export function waiting(st: FeedState, now: number, hours = 72): Note[] {
  const answered = new Set<string>();
  for (const n of st.notes) if (n.by !== ME && n.root) { answered.add(n.re || n.root); }
  return st.notes.filter(n => n.by === ME && visible(n) && now - n.ts < hours * 3600e3 && !answered.has(n.id) && !(n.root && st.notes.some(x => x.root === n.root && x.by !== ME && x.ts > n.ts))).slice(-6);
}
export const unseen = (st: FeedState) => st.notices.filter(q => q.ts > st.seenAt).length;
/** 프롬프트에 쓰는 "얼마 전" (영어) */
export const ago = (ts: number, now: number) => { const m = Math.max(0, Math.round((now - ts) / 60e3)); return m < 2 ? 'just now' : m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };

// ── 대화로 되돌아오기 ──
export interface CarryItem { ts: number; kind: 'note' | 'reply'; text: string; poll?: string; /** 답글이면 누구의 어떤 글에 */ toBy?: string; toText?: string; marks: number; iLiked: boolean; /** 내가 그 글에 단 답글들 */ myReplies: string[] }
/** 그 캐릭터가 창(hours) 안에 게시판에서 한 일을 새것부터 max 개. 내가 반응한 것이 먼저 남는다 */
export function carryItems(st: FeedState, charId: string, { now, hours, max }: { now: number; hours: number; max: number }): CarryItem[] {
  const byId = new Map(st.notes.map(n => [n.id, n])), from = now - hours * 3600e3;
  const items = st.notes.filter(n => n.by === charId && visible(n) && n.ts >= from && n.ts <= now).map((n): CarryItem => {
    const to = n.root ? byId.get(n.re || n.root) || byId.get(n.root) : undefined;
    return { ts: n.ts, kind: n.root ? 'reply' : 'note', text: n.text, poll: n.poll ? `${n.poll.q ? n.poll.q + ' — ' : ''}${n.poll.opts.join(' / ')}` : undefined, toBy: to?.by, toText: to?.text, marks: n.likes.length + n.echoes.length, iLiked: n.likes.includes(ME),
      myReplies: n.root ? [] : st.notes.filter(x => x.root === n.id && x.by === ME && visible(x)).map(x => x.text) };
  });
  const score = (c: CarryItem) => (c.iLiked ? 1 : 0) + c.myReplies.length * 2 + (c.toBy === ME ? 2 : 0);
  return items.sort((a, b) => score(b) - score(a) || b.ts - a.ts).slice(0, Math.max(0, max)).sort((a, b) => a.ts - b.ts);
}

// ── 대화 중 [post: …] ──
const POST_RE = /^[ \t]*\[post\s*[:：]\s*([^\]\n]{1,600})\][ \t]*\n?/gim;
/** 답장에서 [post: …] 줄을 떼어 낸다 → 남은 글과 올릴 글들 (한 답장에 둘까지) */
export function takePosts(text: string): { text: string; posts: string[] } {
  const posts: string[] = [];
  const rest = String(text ?? '').replace(POST_RE, (_m, p: string) => { const s = p.trim().replace(/^["“'「]+|["”'」]+$/g, '').trim(); if (s && posts.length < 2) posts.push(s); return ''; });
  return { text: posts.length || rest !== text ? rest.replace(/\n{3,}/g, '\n\n').trim() : text, posts };
}
/** 화면에서 가린다 (쓰는 중이라 아직 닫히지 않은 꼬리도) */
export const hidePosts = (text: string) => /\[post/i.test(text) ? text.replace(POST_RE, '').replace(/(^|\n)[ \t]*\[post\s*[:：]?[^\]\n]*$/i, '$1').replace(/\n{3,}/g, '\n\n') : text;

/** 계정 찾기 */
export const acct = (st: FeedState, id: string): Account | undefined => st.accounts.find(a => a.id === id);
