// 성좌 도감의 살림: kv 의 'atlas' 한 줄을 읽고 쓰고, 사건이 오면 그 방을 다시 세게 하고, 켜진 별을 센다 (방을 훑어 숫자판을 만들고 별을 켜는 셈은 sweep.ts). 모델은 부르지 않는다
// 한 번 켜진 별은 꺼지지 않는다 — 답을 넘기거나 방을 지워도 그날 있었던 일은 남는다 (훑어 둔 숫자만 버린다)
import { DB, S, emit, on } from '../lib/core';
import type { Chat, Msg } from '../lib/types';
import { CONS, MILES, STARS } from './defs';
import type { AtlasCfg, AtlasRec, Fresh, Lit, MsgStat } from './types';

// 방을 훑고 세는 코드(sweep.ts)는 처음 대 볼 때 받는다 (켤 때 싣지 않게)
const sweep = () => import('./sweep');

const KEY = 'atlas';
const blank = (): AtlasRec => ({ id: KEY, v: 1, got: {}, per: {}, fresh: [], scan: {}, born: 0 });
export const A: { rec: AtlasRec; loaded: boolean; busy: boolean; /** 앱을 열고 한 번 전부 대 봤다 — 그 전의 사건은 흘려보낸다 (일부만 훑은 숫자로 별을 켜고 알리지 않게) */ booted: boolean } = { rec: blank(), loaded: false, busy: false, booted: false };
/** 설정 (S.settings.atlas). 카드와 소리는 켜짐, 캐릭터에게 알리기는 꺼짐이 기본 */
export const cfg = (): AtlasCfg => { const st = S.settings as unknown as { atlas?: Partial<AtlasCfg> }; return (st.atlas = { card: true, sound: true, tell: false, ...(st.atlas || {}) }) as AtlasCfg; };

let ready: Promise<void> | null = null;
export const load = () => ready ||= (async () => {
  try { const r = await DB.get('kv', KEY) as Partial<AtlasRec> | undefined; if (r) A.rec = { ...blank(), ...r, id: KEY, v: 1 }; } catch (e) { console.warn('[성좌 도감] 읽기', e); }
  A.loaded = true;
})();
let saveT = 0;
/** 기록을 조금 모아서 저장한다 */
export const persist = () => { clearTimeout(saveT); saveT = window.setTimeout(() => void DB.put('kv', A.rec).catch(e => console.warn('[성좌 도감] 저장', e)), 400); };

// ── 별 켜기 ──
export const tierNow = (id: string) => A.rec.got[id]?.length || 0;
export const conDone = (conId: string) => !!CONS.find(c => c.id === conId)?.stars.every(s => tierNow(s.id) > 0);
export const litCount = () => STARS.filter(s => tierNow(s.id) > 0).length;
export const doneCount = () => CONS.filter(c => conDone(c.id)).length;
/** 최근에 켜진 별 (가장 최근 단계가 켜진 때 순) */
export const recent = (n = 3) => STARS.map(s => ({ s, at: A.rec.got[s.id]?.[tierNow(s.id) - 1] || 0, tier: tierNow(s.id) })).filter(x => x.at).sort((a, b) => b.at - a.at).slice(0, n);

// ── 캐릭터에게 알리기 ──
/** 이 방의 그 사람에게 아직 말하지 않은 별 하나 (1:1 방에서만. 열흘 넘게 묵은 것은 버린다) */
export function freshFor(chat: Chat | null | undefined): Fresh | null {
  if (!chat || chat.charIds?.length !== 1) return null;
  return A.rec.fresh.find(f => f.charId === chat.charIds[0] && Date.now() - f.at < 10 * 86400000) || null;
}
export const factOf = (f: Fresh) => MILES.find(m => m.id === f.mile)?.fact || '';
/** 한 번 실어 보냈으면 지운다 */
export function spend(f: Fresh) { A.rec.fresh = A.rec.fresh.filter(x => x !== f && !(x.charId === f.charId && x.mile === f.mile)); persist(); }

// ── 시작과 사건 ──
let t = 0, pending: Chat | null = null;
/** 일이 생기면 조금 뒤(여러 사건을 한 번으로 모아) 그 방을 다시 세고 별을 본다 */
export function poke(chat?: Chat | null, msgs?: Msg[]) {
  if (chat) pending = chat; clearTimeout(t);
  t = window.setTimeout(async () => {
    const c = pending; pending = null; if (!A.loaded || !A.booted) return;
    try { const { evaluate, touch } = await sweep(); if (c && S.get('chats', c.id)) await touch(c, msgs); persist(); evaluate({ chat: c }); } catch (e) { console.warn('[성좌 도감]', e); }
  }, 700);
}
/** 앱을 열었을 때 한 번: 바뀐 방을 훑고 전부 대 본다. 도감을 처음 만드는 날에는 옛 기록의 별을 조용히 켜고 몇 개인지만 알린다 */
export async function boot() {
  if (A.busy) return; A.busy = true;
  try {
    const { evaluate, rescan } = await sweep();
    await load(); const first = !A.rec.born; await rescan();
    const lit = evaluate({ quiet: first, all: true });
    if (first) { A.rec.born = Date.now(); persist(); const n = lit.filter(l => l.kind === 'star').length; if (n) emit('atlas:lit', [{ kind: 'many', id: '', tier: 0, n }] as Lit[]); }
  } finally { A.busy = false; A.booted = true; emit('atlas:changed'); }
}
/** 방이 지워지면 훑어 둔 숫자를 버린다 (켜진 별은 남는다) */
export function wire() {
  on<string>('chat:deleted', id => { if (A.rec.scan[id]) { delete A.rec.scan[id]; persist(); } });
  on('data:imported', () => { ready = null; A.loaded = false; void boot(); });
}
/** 도감을 비운다 (다시 훑으면 지금 기록으로 켜질 것은 다시 켜진다) */
export async function reset() { const { evaluate, rescan } = await sweep(); A.rec = { ...blank(), born: Date.now() }; await DB.put('kv', A.rec); await rescan(true); evaluate({ quiet: true, all: true }); emit('atlas:changed'); }
export type { MsgStat };
