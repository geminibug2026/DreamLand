// 성좌 도감의 셈: 방들을 훑어 숫자판을 만들고, 문턱을 넘은 별을 켠다. 모델은 부르지 않는다
// 켠 뒤 한가할 때(처음 한 번 전부 대 볼 때) · 도감 화면을 열 때 처음 받는다 — 켤 때 싣지 않게. 기록 읽기 · 쓰기와 사건 받기는 logic.ts
import { DB, S, emit } from '../lib/core';
import type { Chat, Msg } from '../lib/types';
import { daysTogether } from '../lib/together';
import { CONS, MILES } from './defs';
import { emptyStat, roomBits, scan, tally, tierOf } from './stat';
import { A, conDone, load, persist, tierNow } from './logic';
import type { Lit, Tally } from './types';

// ── 훑기 ──
const rooms = () => S.chats.filter(c => !c.temp);
const sigOf = (c: Chat) => `${c.updatedAt || 0}|${c.count || 0}`;
const byId = (id: string) => S.get('chats', id);
/** 갈래 방은 원래 방에서 베껴 온 앞부분을 세지 않는다 (원래 방이 남아 있을 때만) */
const skipOf = (c: Chat) => c.parent && byId(c.parent.id) ? c.parent.at || 0 : 0;
const memCount = async (id: string) => { try { return ((await DB.get('mem', id)) as { memories?: unknown[] } | undefined)?.memories?.length || 0; } catch { return 0; } };
/** 방 하나를 다시 센다 (msgs 를 주면 저장소를 읽지 않는다) */
export async function touch(chat: Chat, msgs?: Msg[]) {
  if (chat.temp) return;
  const list = msgs || await S.msgs(chat.id);
  A.rec.scan[chat.id] = { sig: sigOf(chat), s: scan(list, skipOf(chat), await memCount(chat.id)) };
}
/** 바뀐 방만 다시 읽는다. 한 번에 몰아 읽지 않게 방 몇 개마다 숨을 돌린다 */
export async function rescan(force = false) {
  await load(); let n = 0;
  for (const c of rooms()) {
    if (!force && A.rec.scan[c.id]?.sig === sigOf(c)) continue;
    try { await touch(c); } catch (e) { console.warn('[성좌 도감] 훑기', c.id, e); }
    if (++n % 6 === 0) await new Promise(r => setTimeout(r, 0));
  }
  for (const id of Object.keys(A.rec.scan)) if (!byId(id)) delete A.rec.scan[id];
  if (n) persist();
}

// ── 숫자판 ──
const rowsOf = (list: Chat[]) => list.map(c => ({ s: A.rec.scan[c.id]?.s || emptyStat(), b: roomBits(c, byId) }));
/** 한 사람과의 숫자판: 그 사람이 있는 방만 */
export function charTally(charId: string, mine?: Chat[]): Tally {
  const T = tally(rowsOf(mine || rooms().filter(c => c.charIds?.includes(charId))));
  T.days = T.turns ? daysTogether(charId) : 0; return T;
}
/** 전체 숫자판 */
export function worldTally(): Tally {
  const T = tally(rowsOf(rooms())), met = new Set<string>(); let daysMax = 0, circle = 0;
  for (const c of rooms()) if ((A.rec.scan[c.id]?.s.turns || 0) > 0) for (const id of c.charIds || []) met.add(id);
  for (const id of met) { if (!S.get('chars', id)) continue; const d = daysTogether(id); daysMax = Math.max(daysMax, d); if (d >= 30) circle++; }
  return Object.assign(T, { nChars: S.chars.length, personas: S.personas.length, masked: S.personas.filter(p => (p.description || '').trim()).length, lore: S.lore.length, entries: S.lore.reduce((n, l) => n + (l.entries?.length || 0), 0), met: met.size, daysMax, circle });
}

// ── 별 켜기 ──
/**
 * 숫자판을 문턱에 대 보고 새로 넘은 별을 켠다. quiet 면 알리지 않는다 (처음 도감을 만들 때 옛 기록을 한꺼번에 켜는 경우).
 * chat 은 지금 일이 일어난 방 — 그 방 사람들의 별자리만 본다. all 이면 모든 사람을 본다 (앱을 열 때 한 번).
 */
export function evaluate({ quiet = false, chat, all = false }: { quiet?: boolean; chat?: Chat | null; all?: boolean } = {}): Lit[] {
  if (!A.loaded) return [];
  const now = Date.now(), W = worldTally(), lit: Lit[] = [], r = A.rec;
  for (const c of CONS) {
    const was = conDone(c.id); let hit = false;
    for (const s of c.stars) {
      const tier = tierOf(W[s.m] || 0, s.at), have = tierNow(s.id); if (tier <= have) continue;
      r.got[s.id] = [...(r.got[s.id] || []), ...Array(tier - have).fill(now)]; hit = true;
      lit.push({ kind: 'star', id: s.id, tier, con: c.id });
    }
    if (hit && !was && conDone(c.id)) lit[lit.length - 1].done = true;
  }
  const who = chat ? chat.charIds || [] : all ? S.chars.map(c => c.id) : [];
  // 모든 사람을 볼 때는 방을 사람별로 한 번만 나눠 둔다 (사람마다 방 전체를 다시 훑으면 캐릭터 · 방이 많을 때 앱을 연 직후 화면이 멈춘다)
  let roomsBy: Map<string, Chat[]> | null = null;
  if (all && !chat) { roomsBy = new Map(); for (const c of rooms()) for (const id of c.charIds || []) { const l = roomsBy.get(id); if (l) { if (l[l.length - 1] !== c) l.push(c); } else roomsBy.set(id, [c]); } }
  for (const id of who) {
    if (!S.get('chars', id)) continue;
    if (roomsBy && !roomsBy.has(id)) continue;   // 방이 없으면 셀 것이 없다
    const T = charTally(id, roomsBy?.get(id)); if (!T.turns) continue; const mine = r.per[id] ||= {};
    for (const m of MILES) {
      if (mine[m.id] || (T[m.m] || 0) < m.at) continue;
      mine[m.id] = now; lit.push({ kind: 'mile', id: m.id, tier: 1, charId: id });
      if (!quiet && m.fact) r.fresh = [...r.fresh.filter(f => !(f.charId === id && f.mile === m.id)), { charId: id, mile: m.id, at: now }].slice(-12);
    }
  }
  if (lit.length) { persist(); emit('atlas:changed'); if (!quiet) emit('atlas:lit', lit); }
  return lit;
}
