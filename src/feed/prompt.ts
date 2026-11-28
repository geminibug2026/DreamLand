// 밤의 게시판: 대화 프롬프트에 늘 싣는 것 — [post:] 사용법 · "게시판에서 있었던 일" 블록 — 과 함께 쓰는 도우미(계정 · 토큰 몫 안에 담기).
// 새로 고침 · 답 받기 · 소개 짓기에 보내는 지침과 맥락 짜기는 build.ts 에 — 처음 부를 때 받는다 (켤 때 싣지 않게)
import { S } from '../lib/core';
import { tokens } from '../lib/engine';
import type { Char, Chat } from '../lib/types';
import { ME, type ChatFeed, type FeedCfg, type FeedState } from './types';
import { ago, carryItems } from './logic';

// ── 지침 ──
/** 대화 모드에서 캐릭터에게 알려 주는 [post:] 사용법 */
export const POST_PROMPT = `{{char}} has an account on the Night Board, a small bulletin board where {{char}} and people they know pin short notes; {{user}} reads it. If, and only if, {{char}} would feel like pinning something right now, add one separate line: [post: the note text]. The note is written for the board, not addressed to {{user}}, in {{char}}'s board voice, at most 200 characters. Most replies have no such line; use it rarely.`;

// ── 도우미 ──
export const one = (s: unknown, n: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
/** 줄들을 토큰 몫 안에서 앞에서부터 담는다 */
export const fit = (lines: string[], budget: number) => { const out: string[] = []; let used = 0; for (const l of lines) { const n = tokens(l) + 1; if (used + n > budget) break; out.push(l); used += n; } return out; };
export const chatFeed = (c: Chat | null | undefined): ChatFeed => ((c as (Chat & { feed?: ChatFeed }) | null | undefined)?.feed) || {};
/** 내 계정 (손잡이 · 이름) */
export function meOf(st: FeedState) { const p = S.persona(null), a = st.accounts.find(x => x.id === ME); return { name: p?.name || 'You', handle: a?.handle || 'me', bio: a?.bio || '', desc: p?.description || '' }; }
/** 켜진 캐릭터 계정들 (지워진 캐릭터는 뺀다) */
export function members(st: FeedState): { char: Char; handle: string; bio: string; voice: string }[] {
  return st.accounts.filter(a => a.id !== ME && a.on).map(a => ({ a, char: S.get('chars', a.id) as Char | undefined })).filter((x): x is { a: typeof x.a; char: Char } => !!x.char).map(({ a, char }) => ({ char, handle: a.handle, bio: a.bio, voice: a.voice }));
}

/** 대화에 실을 "게시판에서 있었던 일" 블록 (없으면 '') */
export function carryBlock(st: FeedState, char: Char, cfg: FeedCfg, now = Date.now()): string {
  const items = carryItems(st, char.id, { now, hours: cfg.carryHours, max: cfg.carryMax }); if (!items.length) return '';
  const name = (id?: string) => id === ME ? '{{user}}' : (S.get('chars', id || '')?.name || 'someone');
  const lines = items.map(c => {
    const tail = [c.poll ? `(poll: ${one(c.poll, 100)})` : '', c.iLiked ? '{{user}} left a mark on it.' : '', ...c.myReplies.slice(-2).map(r => `{{user}} replied: "${one(r, 120)}"`)].filter(Boolean).join(' ');
    return c.kind === 'reply' ? `- ${ago(c.ts, now)}, replied to ${name(c.toBy)}${c.toText ? ` ("${one(c.toText, 80)}")` : ''}: "${one(c.text, 200)}"${tail ? ' ' + tail : ''}` : `- ${ago(c.ts, now)}, pinned: "${one(c.text, 240)}"${tail ? ' ' + tail : ''}`;
  });
  const head = `[Night Board — a small bulletin board where ${char.name} and people they know pin short notes; {{user}} reads it too. What ${char.name} did there lately. ${char.name} remembers writing these, and {{user}} may bring them up. Do not recite them unprompted.]`;
  const kept = fit(lines.reverse(), Math.max(60, cfg.carryTokens - tokens(head))).reverse();
  return kept.length ? [head, ...kept].join('\n') : '';
}
