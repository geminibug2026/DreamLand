// 사람처럼 (대화 모드 · 기본 꺼짐): 읽고 나서 답하기까지의 틈 · 읽씹했다가 나중에 답하기 · 새벽엔 자고 아침에 답하기.
// 기다리는 답은 방에 적어 두고(chat.held) 시각이 되면 평소의 답 받기(generate)로 받는다 — 프롬프트 · 기억이 평소와 같다.
// 타이머는 가장 이른 것 하나만 건다 (돌며 묻지 않는다). 앱을 닫았다 열면 지난 것은 그 시각으로 받는다
import { S, on } from '../lib/core';
import { mo } from '../lib/live';
import { cur, runs, ui } from './store';
import { charsOf, generate, modeOf, presenceOf, redraw } from './actions';
import type { Msg, Room } from './types';

/** 기다리는 답. read = 읽고 곧 답함 · leave = 읽씹 · sleep = 자느라 못 봄 */
export interface Held { kind: 'read' | 'leave' | 'sleep'; since: number; readAt: number; at: number; charId?: string; more?: number; tries?: number }
const heldOf = (c: Room) => c.held as Held | undefined;
const now = () => Date.now();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** 이 방에서 사람처럼이 도는가 */
export const humanOn = (chat?: Room | null) => !!chat && !!mo('human') && modeOf(chat) === 'talk' && !chat.scene?.on;

/** "3-30" → 분 범위 (밀리초) */
function range(v: unknown, dflt: [number, number]): [number, number] {
  const m = String(v ?? '').match(/(\d+(?:\.\d+)?)\s*(?:[-~–]\s*(\d+(?:\.\d+)?))?/); if (!m) return [dflt[0] * 60000, dflt[1] * 60000];
  const a = +m[1], b = m[2] ? +m[2] : a; return [Math.min(a, b) * 60000, Math.max(a, b) * 60000];
}
/** 지금이 잠든 시간인가 (기기 시각 1시 ~ 7시) → 깨는 시각 */
function wakeAt(d = new Date()): number {
  const h = d.getHours(); if (h < 1 || h >= 7) return 0;
  const w = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 7, 0).getTime();
  return w + rand(0, 100) * 60000;
}
/** 읽는 데 걸리는 시간: 폰을 집는 틈 + 글 길이 */
const readMs = (text: string) => Math.min(7000, rand(700, 2200) + text.length * 30);

/** 이 캐릭터가 지금 읽씹할 확률 (0~1): 설정한 빈도에 수다 정도 · 상태 · 방금 읽씹했는지를 얹는다 */
function leaveChance(chat: Room, msgs: Msg[]): number {
  const base = Math.max(0, Math.min(100, +(mo('humanLeave') as number) || 0)) / 100; if (!base) return 0;
  const cs = charsOf(chat), ch = cs.length === 1 ? cs[0] : null;
  let p = base * (ch ? 1.4 - Math.max(0, Math.min(1, ch.talk ?? 0.5)) * 0.8 : 0.7);   // 말 많은 캐릭터는 덜, 무뚝뚝한 캐릭터는 더 · 그룹은 누군가는 답하기 쉽다
  if (ch) { const st = presenceOf(chat, ch).status; p *= st === 'dnd' ? 1.8 : st === 'idle' ? 1.4 : 1; }
  const prevUser = [...msgs].reverse().filter(m => m.role === 'user')[1];
  if (prevUser && (chat.heldLast as number || 0) >= (prevUser.ts || 0)) p *= 0.4;   // 두 번 내리 읽씹은 드물게
  return Math.min(0.9, p);
}

/** 내가 보냈다. 사람처럼이 답을 맡으면 true (그러면 바로 답 받기를 하지 않는다) */
export async function onSent(chat: Room, msgs: Msg[]): Promise<boolean> {
  if (!humanOn(chat)) return false;
  const last = msgs[msgs.length - 1]; if (last?.role !== 'user') return false;
  const text = msgs.slice().reverse().filter((m, i, a) => m.role === 'user' && a.slice(0, i).every(x => x.role === 'user')).map(m => m.swipes[m.sw]?.text || '').join('\n');
  const h = heldOf(chat), t = now();
  if (h) {   // 기다리는 중에 또 보냈다
    h.more = (h.more || 0) + 1;
    if (h.kind === 'read') { h.readAt = Math.max(h.readAt, t + Math.min(4000, 500 + (last.swipes[last.sw]?.text || '').length * 30)); h.at = h.readAt + rand(900, 2600); }   // 마저 읽고 한꺼번에
    else if (h.kind === 'leave') { const left = h.at - t; if (left > 0) h.at = t + Math.max(15000, left * rand(0.25, 0.5)); }   // 또 오면 조금 더 빨리 본다
    // 자는 중이면 그대로 — 아침에 한꺼번에
  } else {
    const wake = mo('humanNight') !== false ? wakeAt() : 0;
    if (wake && Math.random() < 0.8) chat.held = { kind: 'sleep', since: t, readAt: wake, at: wake + rand(1, 6) * 60000 } satisfies Held;
    else if (Math.random() < leaveChance(chat, msgs)) {
      const [a, b] = range(mo('humanWait'), [3, 30]), r = mo('humanRead') !== false ? readMs(text) : 800;
      chat.held = { kind: 'leave', since: t, readAt: t + r, at: t + r + rand(a, b) } satisfies Held; chat.heldLast = t;
    } else if (mo('humanRead') !== false) { const r = readMs(text); chat.held = { kind: 'read', since: t, readAt: t + r, at: t + r + rand(800, 2600) + Math.min(3000, text.length * 15) } satisfies Held; }
    else return false;
  }
  await S.save('chats', chat, true);
  drawMarks(chat); arm();
  return true;
}

/** 답을 기다리던 것을 그만둔다 (내가 직접 답 받기를 눌렀거나, 기다리던 내 말을 지웠다) */
export function clearHeld(chat: Room) {
  if (!chat.held) return; delete chat.held; void S.save('chats', chat, true); drawMarks(chat); arm();
}

// ── 읽음 표시: 기다리는 동안 내 말 옆에 1 → 읽음 ──
/** 이 메시지에 붙일 읽음 표시 ('' 없음 · '1' 안 읽음 · 'read' 읽음) */
export function readMark(chat: Room, m: Msg, msgs: Msg[]): '' | '1' | 'read' {
  const h = heldOf(chat); if (!h || m.role !== 'user') return '';
  for (let i = msgs.length - 1; i >= 0; i--) { const x = msgs[i]; if (x === m) return now() < h.readAt ? '1' : 'read'; if (x.role === 'assistant') return ''; }
  return '';
}
/** 끝에 이어진 내 말들을 다시 그린다 (읽음 표시) */
function drawMarks(chat: Room) {
  if (cur.chat !== chat || !ui.msgs) return;
  for (let i = cur.msgs.length - 1; i >= 0; i--) { const x = cur.msgs[i]; if (x.role === 'assistant') break; if (x.role === 'user') redraw(x); }
}

// ── 타이머: 모든 방 가운데 가장 이른 일 하나 ──
let timer = 0;
const firing = new Set<string>();
const drawn = new Set<string>();   // 읽음 표시로 바꿔 그린 방
export function arm() {
  clearTimeout(timer); timer = 0;
  let next = Infinity;
  for (const c of S.chats) {
    const h = heldOf(c); if (!h || firing.has(c.id)) continue;
    if (h.readAt > now()) next = Math.min(next, h.readAt); else if (cur.chat === c && !drawn.has(c.id)) { drawn.add(c.id); drawMarks(c); }
    next = Math.min(next, h.at);
  }
  if (next < Infinity) timer = window.setTimeout(tick, Math.min(Math.max(250, next - now() + 30), 2 ** 31 - 1));
}
function tick() {
  timer = 0;
  for (const c of S.chats) {
    const h = heldOf(c); if (!h || firing.has(c.id)) continue;
    if (h.readAt <= now() && !drawn.has(c.id)) { drawn.add(c.id); drawMarks(c); }
    if (h.at <= now()) void fire(c);
  }
  arm();
}

/** 기다리던 답을 받는다. 앱을 닫아 둔 사이에 지난 것이면 그 시각에 온 것으로 적는다 */
async function fire(chat: Room) {
  const h = heldOf(chat); if (!h || firing.has(chat.id)) return;
  if (runs.get(chat.id)?.busy || runs.get(chat.id)?.prep) { h.at = now() + 3000; return; }   // 받는 중이면 끝나고
  firing.add(chat.id); drawn.delete(chat.id);
  try {
    const msgs = cur.chat === chat ? cur.msgs : (runs.get(chat.id)?.msgs ?? await S.msgsFast(chat.id));
    const last = msgs[msgs.length - 1];
    if (!S.get('chats', chat.id) || last?.role !== 'user') { delete chat.held; await S.save('chats', chat, true); return; }   // 기다리던 내 말이 사라졌다
    delete chat.held; await S.save('chats', chat, true); drawMarks(chat);   // 먼저 지우고 적는다 — 두 번 받지 않게
    const late = now() - h.at > 60000, stamp = late && h.at > (last.ts || 0) ? h.at : undefined;
    const note = h.kind === 'read' ? undefined : { kind: 'held', why: h.kind, mins: Math.max(1, Math.round(((stamp || now()) - h.since) / 60000)), more: h.more || 0 };
    const sp = h.charId ? S.get('chars', h.charId) : undefined;
    await generate('normal', { room: { chat, msgs }, held: note, ...(stamp ? { stamp } : {}), ...(sp ? { speaker: sp } : {}) });
    // 답이 오지 않았으면(연결 오류 · 다른 답이 받는 중) 조금 뒤 한 번 더 — 두 번까지
    const got = msgs[msgs.length - 1]?.role === 'assistant';
    if (!got && !chat.held && S.get('chats', chat.id) && msgs[msgs.length - 1]?.role === 'user' && (h.tries || 0) < 2) { chat.held = { ...h, at: now() + 120000, tries: (h.tries || 0) + 1 }; await S.save('chats', chat, true); }
  } catch (e) { console.warn('[사람처럼]', e); }
  finally { firing.delete(chat.id); arm(); }
}

/** 방을 열었다: 지난 일은 곧 받고, 남은 일은 다시 건다 */
export function resume(chat: Room) { if (heldOf(chat)) { drawn.delete(chat.id); arm(); } return !!heldOf(chat); }

/** 켤 때 한 번: 기다리던 답이 있는 방만 본다 (없으면 아무것도 걸지 않는다) */
export function setupHuman() {
  const start = () => { if (S.chats.some(c => c.held)) arm(); };
  on('ready', start);
  on('message:trashed', p => { const c = (p as { chat?: Room } | null)?.chat; if (c?.held && cur.chat === c && cur.msgs[cur.msgs.length - 1]?.role !== 'user') clearHeld(c); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.chats.some(c => c.held)) arm(); });   // 잠든 사이 타이머가 밀렸으면 다시 잰다
}
