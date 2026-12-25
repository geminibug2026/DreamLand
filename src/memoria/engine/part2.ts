// memory.js 865–1335 줄을 그대로 옮긴 것. 본문은 고치지 않고 타입(Part2)만 붙인다
import { bondHints, recordBondNotes, skipRepeatedEvidence, type PairSource } from './pairs';
import { S, uid, now, msgText } from '../../lib/core';
import { activeBooks } from '../../lib/engine';
import type { Char as CharM } from '../../lib/types';
import type { MemoryApi } from './api';
import type { Part1 } from './part1';
import type { Part3 } from './part3';
import type { Turn, Mem, Msg, ChatM, CastCard, Bond, BondStep, MemItem, MemDim, Beat, Pledge, Relation, StatusRow, SaidMark, CanonRow } from '../types';
import { ago, hash, SCOPES, NARRATOR, MEMORY_DEFAULTS, STANDING_KINDS, CHARACTER_LINES_MAX, CHARACTER_GROWTH_MAX, BOND_LOG_MAX, BOND_SETTLE_TURNS, cache, mesHashOf, list, low, cleanStr, clipStr, toSnake, num01, firstSentence, canonSlot, na, visibleProse, ekey, overlap, parseDurationDays, normKind, normLockKind, normVisibility, pledgeId, upsertRow, nearText, timelineStart, clockTotal, fitProfile, REC_ROOM } from './base';
import { THREAD_KINDS, SECRET_KINDS, isEndedRuleValue, mentionsThread, ungroundedFigures, roughTokens, groundedIn, soundsHedged, noteThreadSightings, threadTouched, pickPledgesToCheck, crossScriptPairs, wordsOf, findRepeatedPhrases, negated } from '../craft';
import { ASPECT_SHIFT, CJK_HONORIFIC_TAIL, MEMORY_ASPECTS, assignTurnCues, cueNameList, fillMacros, lockCues, nameIn, summaryScriptWithoutNames, syncSimpMode } from './lexicon';
import { mainScript } from './base';
import { attributeQuote, speechRegistersIn, type AddressPerson } from '../stage';
import { parseStoryDate, syncDaysToDates } from '../calendar';
import { joinWhen, splitPresent } from '../scene';
import * as MP from '../prompts';
import { PLACE_DIRECTIVE, KNOW_DIRECTIVE, LEARN_DIRECTIVE, BEATS_DIRECTIVE, FEELING_DIRECTIVE, WHEN_DIRECTIVE, EVIDENCE_DIRECTIVE, MISBELIEF_DIRECTIVE } from '../directives';
import { roomFor, chunkTurnsOf, repliesOf, startsWithFieldLabel, looksLikeAlias, looksLikeAge, mergeTraits, sameTrait, capTraits, wantsTraits, TRAITS_FIRST_MAX, knownName, withoutNote } from './base';
import { snapUndo, diffUndo, trimUndo, mergeUndo, type Undo } from './undo';
import { t as tr } from '../../i18n';
import { hostOf, stripHost, readTies, applyTies, cutReply, needsFormatHelp, noteFormatSlip, TIE_MARK, type TiesRead } from './ties';
import { tieOf } from '../ties';
import { storyOnly } from '../guards';
import { canonRecord, offFormat } from '../lenient';
import { TIES_DIRECTIVE, formatGuard, formatHelp, CUT_NOTE, CUT_MARK, hostRecordLine, readTag, namesText } from '../tieprompts';

/** 사서가 돌려준 JSON (읽기 전의 날것 — 칸마다 믿을 수 없다) */
export interface RawExtraction {
  digest?: unknown; turn_summary?: unknown; weight?: unknown; importance?: unknown; time_passed?: unknown; rewind?: unknown; clock?: { day?: unknown; now?: unknown; rewind?: unknown } | null; memories?: unknown; settled?: unknown;
  canon?: unknown; world_rules?: unknown; status?: unknown; entity_states?: unknown; pledges?: unknown; locks?: unknown; cast?: unknown; characters?: unknown;
  bonds?: unknown; milestones?: unknown; items?: unknown; outdated?: unknown; moved?: unknown; learned?: unknown; beats?: unknown; place?: unknown; misbeliefs?: unknown; misreadings?: unknown; cue_fill?: unknown; cueFill?: unknown; cuefill?: unknown;
}
/** 정제한 사서의 답 (sanitizeExtraction) */
export interface ExtMemory { n?: number; /** 무거운 사건이 그 사람에게 남긴 의미 한 줄 (원문 근거가 있을 때만) */ meaning?: string; forWhom?: string; basis?: string | null; /** 채팅 말 단서 (요약 언어 ≠ 채팅 언어) · 이 교환 안에서 매듭지어진 일 */ cues?: string[]; closed?: boolean; /** 사람에게 늘 따라붙는 조건 · 정하거나 바꾸는 상태의 갈래 · 이어 가는 옛 기억 꼬리표([m1]) */ lasting?: boolean; aspect?: string | null; follows?: string[]; kind: string; summary: string; excerpt: string | null; importance: number; entities: string[]; tags: string[]; hints?: string[]; visibility: string; owner: string | null; knowers?: string[]; /** 짐작만 하는 사람 */ guessers?: string[]; /** 온전히 기억하지 못하는 사람 */ dim?: MemDim[]; /** 인용한 말을 한 사람 · 들은 사람 (사서가 적은 것 — 규칙으로 다시 가린다) */ by?: string | null; to?: string | null;
  /** 그때의 일 — past(회상) · dream(꿈) · told(전해 들은 이야기). 없으면 지금 일 */ when?: MemWhen | null;
  /** 본문에 모른다고 나온 사람 · 일부러 숨기는 상대 (기록할 때의 근거로만) */ unaware?: string[]; keepFrom?: string[];
  /** 근거 글귀 — 원문에 그대로 있어야 한다 (없으면 확인하지 못한 기록) */ said?: string }
/** 그때의 일인가 — 지금 일이면 적지 않는다 */
export type MemWhen = 'past' | 'dream' | 'told';
/** 서약이 끝난 까닭 */
export type PledgeOutcome = 'kept' | 'broken' | 'dropped' | 'replaced';
const normOutcome = (v: unknown): PledgeOutcome | null => { const s = String(v ?? '').trim().toLowerCase(); return s === 'kept' || s === 'fulfilled' || s === 'done' || s === 'completed' ? 'kept' : s === 'broken' || s === 'failed' || s === 'betrayed' || s === 'leaked' ? 'broken' : s === 'dropped' || s === 'cancelled' || s === 'canceled' || s === 'withdrawn' || s === 'moot' ? 'dropped' : s === 'replaced' || s === 'superseded' ? 'replaced' : null; };
const normWhen = (v: unknown): MemWhen | null => { const s = String(v ?? '').trim().toLowerCase(); return s === 'past' || s === 'flashback' ? 'past' : s === 'dream' || s === 'vision' ? 'dream' : s === 'told' || s === 'reported' || s === 'hearsay' ? 'told' : null; };
/** 사서가 적은 장면의 한 대목 (정제 전 화자) */
export interface ExtBeat { text: string; major: boolean; with: string[]; quote: string | null; by: string | null; to: string | null }
export interface RuleInput { scope: string; scopeName?: string; key: string; value: string }
export interface StateInput { entity: string; slot: string; value: string; claim?: string; owner?: string; /** 근거 글귀 (원문에 그대로 있어야 한다) */ said?: string }
export interface LockInput { kind: string; summary: string; status: string; priority?: number; owner?: string; manual?: boolean; /** 기한 — 이 교환이 끝난 때부터 작중 며칠 뒤 (0 = 없음) */ dueIn?: number; /** 맺힌 마음(feeling)의 까닭 · 응어리를 풀 실마리 */ cause?: string; needs?: string }
/** upsertCast 가 받는 인물 정보 — 사서의 답 · 화면의 직접 입력 둘 다 */
export interface CastInput {
  name?: string; aka?: string[]; aliases?: string[]; provisional?: boolean; locked?: boolean; traits?: string[]; relationships?: Relation[];
  role?: string | null; age?: string | null; occupation?: string | null; appearance?: string | null; voice?: string | null; core?: string | null; line?: string | null; growth?: string | null;
  [k: string]: unknown;
}
export type ExtCast = {
  name: string; provisional: boolean; aka: string[]; role: string | null; age: string | null; occupation: string | null; appearance: string | null; voice: string | null;
  core: string | null; line: string | null; growth: string | null; traits: string[]; relationships: Relation[]; reversal?: string; supports?: string; proof?: string;
};
export interface BondInput { from: string; to: string; stage: string; basis?: string; calls?: string; unsaid?: string; /** 회상 · 전해 들은 이야기로 처음 드러난 사이 — 처음 관계로만 받는다 */ backstory?: boolean }
export interface MilestoneInput { title: string; summary?: string; participants?: string[]; grade?: string }
export interface ItemInput { name: string; meaning?: string; holder?: string; status?: string }
export interface Extraction {
  turnSummary: string; importance: number; elapsedDays: number; clockDay?: number; clockNow?: string; /** 이야기가 과거로 되돌아갔다 (회귀 · 시간 되감기) */ rewind?: boolean; memories: ExtMemory[]; worldRules: Required<RuleInput>[]; entityStates: Required<StateInput>[];
  locks: (Required<Omit<LockInput, 'manual'>>)[]; characters: ExtCast[]; milestones: Required<MilestoneInput>[]; items: Required<ItemInput>[]; bonds: (Required<Omit<BondInput, 'backstory'>> & Pick<BondInput, 'backstory'>)[];
  settledPledges: string[]; settledHow: Record<string, string>;
  /** 어떻게 끝났는가 — 지킴(kept) · 어김(broken) · 없던 일(dropped) · 다른 약속으로 바뀜(replaced) */
  settledOutcome?: Record<string, PledgeOutcome>;
  /** 회상 · 꿈 · 전해 들은 이야기라서 받지 않은 상태 · 관계 줄 수 */
  offPresent?: number;
  /** 서약이 풀렸다는 근거로 사서가 장면에서 옮긴 글귀 (원문에 있어야 닫는다) */
  settledSaid?: Record<string, string>;
  /** 닫히지 않았지만 이번 교환에서 움직인 떡밥 — 지금 어디까지 왔는지 한 구절, 새로 생긴 기한(작중 일수) */
  movedPledges?: { tag: string; now: string; dueIn: number }[];
  /** 지나간 기억: 프롬프트에 준 [m1] 꼬리표 가운데 이번 교환으로 더는 맞지 않게 된 것과, 지금은 어떤지 · 장면에서 옮긴 근거 글귀 */
  outdated: { tag: string; now: string; said?: string }[];
  /** 이번 교환에서 누가 옛 비밀 · 속사정([k1] 꼬리표)을 알게 됐는가 (guess: 짐작만) · 장면에서 옮긴 근거 글귀 */
  learned?: { tag: string; who: string; guess: boolean; said: string }[];
  /** 장면 카드: 이번 교환에서 있었던 일을 순서대로 */
  beats?: ExtBeat[];
  /** 장소의 생김새 */
  place?: { name: string; look: string[] } | null;
  /** 인물의 오해 · 착각 (misbeliefTracking 이 켜져 있을 때만) */
  misbeliefs?: { who: string; about: string; believes: string; truth: string; said: string }[];
  /** 옛 기억에 붙일 단서 ([c1] 꼬리표별 — 단서 없이 적힌 기억을 기록 호출에 함께 보여 준 것) */
  cueFill?: { tag: string; hints: string[]; lasting: boolean; aspect: string | null }[];
}
/** 사서의 답 속 한 줄 (정제 전) */
type RawRow = { [k: string]: unknown };
/** 사서가 적은 "며칠째" — 1 이상의 정수만 (100년 상한). 아니면 0 */
const clockDayOf = (v: unknown): number => { const n = Math.round(Number(String(v ?? '').replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n >= 1 && n <= 36500 ? n : 0; };
/** 지금까지 적힌 며칠째: 마지막으로 사서가 적은 날에 그 뒤로 센 날을 더한다 (없으면 첫날부터 센 날) */
// 이야기가 과거로 되돌아간 턴(rewind)에서는 날을 다시 센다 — 되돌아간 날이 1일째
export const dayOnFile = (turns: Turn[]): number => { let base = 1, add = 0; for (const t of turns) { if (t.rewind) { base = 1; add = 0; } if (t.day && t.day >= 1) { base = t.day; add = 0; } else add += t.days || 0; } return Math.max(1, Math.floor(base + add)); };

/** 대사 하나의 말씨 — key: 그 대사가 든 답(묶어 기록해도 답마다 표본 하나), by · to: 서고의 이름으로 맞춘 것 */
export interface SpeechRow { key: string; by: string; to: string; reg: 'polite' | 'casual' }
/**
 * 표본에서 지금 말씨를 읽는다 — 셋 이상이고 최근 셋이 한쪽일 때만. 그 앞이 반대쪽이었으면 바뀐 것이다.
 * 반환: { current, shiftedFrom } | null
 */
export function speechBetween(said?: SaidMark[] | null): { current: 'polite' | 'casual'; shiftedFrom: '' | 'polite' | 'casual' } | null {
  const rows = [...(said || [])].sort((a, b) => a.turn - b.turn);
  if (rows.length < 3) return null;
  const tail = rows.slice(-3);
  if (!tail.every(x => x.reg === tail[0].reg)) return null;
  const head = rows.slice(0, -3), other = head.filter(x => x.reg !== tail[0].reg).length;
  return { current: tail[0].reg, shiftedFrom: head.length >= 2 && other / head.length >= 0.75 ? (tail[0].reg === 'polite' ? 'casual' : 'polite') : '' };
}
/** 턴마다 그 턴이 끝났을 때의 "며칠째" (dayOnFile 과 같은 셈 — 날이 바뀌었는지 가리는 데 쓴다) */
export const dayLog = (turns: Turn[]): number[] => { const out: number[] = []; let base = 1, add = 0; for (const t of turns) { if (t.rewind) { base = 1; add = 0; } if (t.day && t.day >= 1) { base = t.day; add = 0; } else add += t.days || 0; out.push(Math.max(1, Math.floor(base + add))); } return out; };

/** 떡밥이 마지막으로 건드려진 뒤 흐른 이야기 속 날수 — 서사 시계가 꺼졌거나(ages 없음) 흐른 날이 없으면 null (턴 수로만 본다). 지워진 턴에 매달린 떡밥은 마지막 턴의 나이로 본다 */
export function threadDaysSince(turns: Turn[], ages: Map<number, number> | null | undefined): ((l: Parameters<typeof threadTouched>[0]) => number) | null {
  if (!ages || !turns.some(t => (t.days || 0) > 0)) return null;
  return l => ages.get(Math.max(0, Math.min(threadTouched(l), turns.length - 1))) ?? 0;
}

/** 로어북 항목의 열쇠가 이 글에 나오는가 — "/…/i" 꼴(또는 정규식으로 표시한 항목)은 정규식으로, 나머지는 대소문자 없이 그대로 찾는다. hay: 소문자로 바꾼 글, src: 원문 */
export function wiKeyHits(keys: unknown[], hay: string, src: string = hay, { rx = false, cs = false }: { /** 항목이 「정규식 열쇠」로 표시됐다 */ rx?: boolean; /** 그 정규식의 대소문자 구분 */ cs?: boolean } = {}): number {
  let hits = 0;
  for (const raw of keys) {
    const k = String(raw ?? '').trim();
    if (k.length < 2) continue;   // 한 글자 열쇠는 아무 글에나 걸린다
    const m = /^\/(.+)\/([a-z]*)$/i.exec(k);
    // 로마자 열쇠는 낱말 단위로 (Ann ≠ announce)
    try { if (m ? new RegExp(m[1], m[2].replace(/[gy]/g, '')).test(src) : rx ? new RegExp(k, cs ? '' : 'i').test(src) : (/^[a-z0-9][a-z0-9 '\-]*$/i.test(k) ? new RegExp(`(?<![a-z0-9])${k.toLowerCase().replace(/[-]/g, '\\-')}(?![a-z0-9])`).test(hay) : hay.includes(k.toLowerCase()))) hits++; } catch { /* 깨진 정규식 */ }
  }
  return hits;
}
/** 로어북 참고의 자리 (글자) — full: 바탕을 처음 적을 때 (넉넉히) / lean: 요약 · 바탕이 선 뒤 (짧게) */
export const WI_ROOM = { full: { each: 3000, total: 24000 }, mid: { each: 1500, total: 10000 }, lean: { each: 800, total: 4000 } };
/** 로어북 항목 하나 (참고 자료용으로 간추린 것) */
export interface LoreRow { keys?: unknown; keys2?: unknown; /** 둘째 열쇠 조건 (0 AND_ANY · 1 NOT_ALL · 2 NOT_ANY · 3 AND_ALL) */ logic?: unknown; /** false 면 둘째 열쇠도 첫째처럼 */ selective?: boolean; content?: string; constant?: boolean; enabled?: boolean; useRegex?: boolean; /** 정규식 열쇠의 대소문자 구분 (항목 · 책 설정) */ cs?: boolean }
/**
 * 로어북 참고 줄 — 앞에서부터 몇 개를 잘라 보내지 않고, 이번 글에 열쇠가 나온 항목 · 상시 항목을 골라 싣는다.
 * 수백 개짜리 로어북에서 앞 스무 개만 가던 탓에 지금 장면의 인물 · 장소 항목이 빠지곤 했다. fill: {{user}} · {{char}} 를 실제 이름으로
 */
/** 아직 근거를 기다리는 인물 반전 주장 (before 번째 턴 앞의 것만 — 지워진 턴의 주장은 함께 사라진다) */
/** 중요 사건(0.8 이상)에 그 사람에게 무엇이 바뀌었는지 한 줄 — 원문 근거가 확인될 때만 남긴다 */
export function eventMeaning(m: ExtMemory): { meaning?: string } {
  if (m.kind !== 'event' || !(m.importance >= 0.8) || !m.meaning || !m.forWhom || !m.basis) return {};
  if (!m.entities?.includes(m.forWhom) || !m.meaning.includes(m.forWhom) || m.meaning === m.summary) return {};
  return { meaning: m.meaning };
}
const TWIST_RE = /(?:전부|모두|지금까지|처음부터).{0,16}(?:연기였|거짓이었|속여 왔)|all (?:just )?an act|pretending all along/i;
export interface Claim { id?: string; name?: string; text?: string; confirms?: string }
export function pendingClaims(mem: Mem, before: number): Claim[] {
  const turns = mem.turns.slice(0, Math.max(0, before)).filter(t => !t.failed && Array.isArray(t.claims)), all = turns.flatMap(t => t.claims as Claim[]);
  const settled = new Set(all.map(x => x.confirms).filter(Boolean));
  return all.filter(x => !x.confirms && x.id && !settled.has(x.id));
}
/** 사서가 적은 인물 카드 한 장을 반전 주장 규칙에 맞춰 거른다 — 근거가 새로 보이면 변화로, 아니면 주장으로만 남긴다 */
export function checkProfile<C extends { name: string; core: string | null; growth: string | null; traits: string[]; reversal?: string; supports?: string; proof?: string }>(turn: Turn, c: C, text: string, pending: Claim[]): C {
  const prior = pending.find(x => x.id === c.supports && ekey(x.name || '') === ekey(c.name));
  if (prior && (c.proof?.length || 0) >= 4 && text.includes(c.proof!) && !String(prior.text || '').includes(c.proof!)) {
    ((turn.claims as Claim[] | undefined) ?? (turn.claims = [] as Claim[]) as Claim[]).push({ confirms: prior.id });
    return { ...c, core: null, growth: prior.text || null };
  }
  const hold = { ...c, core: null, traits: [], growth: null };
  if (prior) return hold;
  // 사서가 반전을 짚지 않았으면, 원문에 그 인물 이름과 반전 고백이 한 문장에 함께 있을 때만 보류한다 — "다 연기였어" 같은 농담 한마디로 카드가 멈추지 않게
  const names = [c.name, ...(((c as { aka?: string[] }).aka) || [])].map(n => String(n || '').trim()).filter(Boolean);
  const told = String(text || '').split(/(?<=[.!?。！？…])\s+|\n+/).some(line => names.some(n => line.includes(n)) && TWIST_RE.test(line));
  const twist = c.reversal || (told && [c.core, c.growth, ...(c.traits || [])].find(x => x && TWIST_RE.test(x)));
  if (!twist) return c;
  ((turn.claims as Claim[] | undefined) ?? (turn.claims = [] as Claim[]) as Claim[]).push({ id: uid(), name: c.name, text: cleanStr(twist, 160) });
  return hold;
}
export function pickLoreLines(rows: LoreRow[] | null | undefined, { lean = false, full = false, hay = '', fill = (t: unknown) => String(t ?? '') }: { lean?: boolean; full?: boolean; hay?: string; fill?: (t: unknown) => string } = {}): string[] {
  const entries = (rows || []).filter(e => e?.content && e.enabled !== false); if (!entries.length) return [];
  const room = WI_ROOM[full ? 'full' : lean ? 'lean' : 'mid'], rawText = String(hay || ''), text = rawText.toLowerCase();
  const priOf = (e: LoreRow) => (Array.isArray(e.keys) ? e.keys : [e.keys]).filter(Boolean), secOf = (e: LoreRow) => (Array.isArray(e.keys2) ? e.keys2 : [e.keys2]).filter(Boolean);
  const keysOf = (e: LoreRow) => [...priOf(e), ...secOf(e)];
  // 둘째 열쇠는 로어북의 선택 조건(AND/NOT)대로 — 첫째 열쇠가 걸려야 하고, 조건이 안 맞으면 고르지 않는다
  const entryHits = (e: LoreRow) => {
    if (!text) return 0;
    const o = { rx: !!e.useRegex, cs: !!e.cs }, priKeys = priOf(e).map(k => fill(String(k))), secKeys = secOf(e).map(k => fill(String(k)));
    const pri = wiKeyHits(priKeys, text, rawText, o);
    if (e.selective === false || !secKeys.length) return pri || (!priKeys.length ? wiKeyHits(secKeys, text, rawText, o) : 0);
    if (!pri) return 0;
    const validSec = secKeys.filter(k => String(k ?? '').trim().length >= 2);
    if (!validSec.length) return pri;
    const sec = wiKeyHits(validSec, text, rawText, o), logic = Number(e.logic ?? 0);
    if (logic === 1) return sec < validSec.length ? pri : 0;            // NOT_ALL
    if (logic === 2) return sec === 0 ? pri : 0;                        // NOT_ANY
    if (logic === 3) return sec >= validSec.length ? pri + sec : 0;     // AND_ALL
    return sec > 0 ? pri + sec : 0;                                     // AND_ANY (0)
  };
  const scored = entries.map((e, i) => ({ e, i, hits: entryHits(e) }));
  const constant = scored.filter(x => x.e.constant), matched = scored.filter(x => !x.e.constant && x.hits).sort((a, b) => b.hits - a.hits || a.i - b.i);
  // 열쇠가 하나도 안 걸리면(글이 없는 호출 · 열쇠 없는 로어북) 예전처럼 앞쪽 항목을 짧게
  const rest = matched.length || constant.length ? [] : scored.slice(0, lean ? 10 : 20);
  const lines: string[] = []; let left = room.total;
  for (const x of [...matched, ...constant, ...rest]) {
    if (left < 150) break;
    const keys = keysOf(x.e).join(', '), each = Math.min(left, rest.length ? (lean ? 200 : 300) : room.each);
    const line = `- ${keys ? `(${cleanStr(fill(keys), 80)}) ` : ''}${fitProfile(fill(x.e.content), each)}`;
    lines.push(line); left -= line.length;
  }
  return lines;
}

export interface CommitOpts { signal?: AbortSignal; force?: boolean; retry?: number; includeHidden?: boolean; deferGapFill?: boolean }
/** 답 하나를 읽은 사서의 답 — 스와이프로 같은 답에 돌아오면 다시 쓴다 (k: 답 id + 읽은 글의 해시, tags: 꼬리표 → 기록 id) */
interface RecKept { k: string; raw: string; tags: Record<string, string>; clock?: { day?: number; now?: string; rewind?: boolean }; at: number }
const REC_KEEP = 6, REC_KEEP_CHARS = 30000;
/** 사서가 적은 상태 갈래 (job · home · relationship · looks · owner · plan) — 그 밖의 말은 버린다 */
const aspectOf = (v: unknown): string | null => { const a = String(v || '').toLowerCase(); return MEMORY_ASPECTS.includes(a) ? a : null; };
/** 턴을 기록할 때 함께 물어보는 옛 기억 수 (단서 없이 적힌 기억에 단서 달기) */
export const CUE_FILL_RIDE = 4;
/** 단서를 달 옛 기억인가 — 걸릴 만한 낱말 단서를 받기 전에 적힌 기억 (원문 발췌 · 오해 기억은 회상 길이 따로라 뺀다) */
export const wantsCues = (m: MemItem) => !m.disabled && !m.cueRev && !m.misbelief && !(m.tags || []).includes('episode_raw') && (m.hints || []).length < 12;

/** 이 조각이 맡는 Memory 메서드의 서명 */
export interface Part2 {
  buildProfileReference(chat: ChatM | null | undefined, lean?: boolean, ai?: Msg | null): string;
  buildWorldInfoReference(chat: ChatM | null | undefined, lean?: boolean, opts?: { full?: boolean; hay?: string }): string;
  reference(chat: ChatM | null | undefined, mem: Mem | null, ai?: Msg | null, lean?: boolean, opts?: { full?: boolean; hay?: string }): Promise<string[]>;
  buildReferenceBlock(chat: ChatM | null | undefined, opts?: { lean?: boolean; ai?: Msg | null; full?: boolean; hay?: string }): Promise<string>;
  archivistTrackingDirective(): string;
  trackingDirective(): string;
  validExcerpt(excerpt: unknown, userText: string, assistantText: string): string | null;
  validLine(line: unknown, userText: string, assistantText: string): string | null;
  sanitizeExtraction(raw: RawExtraction | null | undefined, userText: string, assistantText: string): Extraction;
  findPrecedingUserMessage(msgs: Msg[], idx: number): Msg | null;
  standingMemoriesNear(mem: Mem, text: string, beforeTurn: number, cap?: number): MemItem[];
  nudgeEchoes(chat: ChatM | null | undefined, mem: Mem, msgs?: Msg[] | null): number;
  shiftedStateMemories(mem: Mem, text: string, beforeTurn: number, skip: Set<MemItem>, cap?: number): MemItem[];
  estimateIndexCost(chat: ChatM, mem: Mem, msgs: Msg[], todo: Msg[]): { calls: number; summaries: number; tokens: number };
  commitOne(chat: ChatM, msgs: Msg[], ai: Msg, opts?: CommitOpts): Promise<Mem>;
  commitTurn(chat: ChatM, msgs: Msg[], ai: Msg, opts?: CommitOpts): Promise<Mem>;
  sleepStaleThreads(mem: Mem, after?: number): number;
  /** 아주 오래 아무도 건드리지 않은 비밀 · 정보 격차를 잠재운다. 반환: 잠재운 수 */
  sleepStaleSecrets(mem: Mem, after?: number): number;
  upsertWorldRule(mem: Mem, rule: RuleInput, turn: number, msgId?: string): void;
  upsertEntityState(mem: Mem, state: StateInput, turn: number, msgId?: string): void;
  upsertLock(mem: Mem, lock: LockInput, turn: number, msgId?: string): Pledge;
  upsertMilestone(mem: Mem, e: MilestoneInput, turn: number | null, msgId?: string): void;
  upsertItem(mem: Mem, it: ItemInput, turn: number, msgId?: string): void;
  canonName(mem: Mem, name: string | null | undefined): string;
  /** 한 사람 칸에 여럿을 적은 것("Varian and Koios")을 나눈다 — 나눈 이름 가운데 아는 이름이 있을 때만. 반환: [첫 사람, ...나머지] (나눌 것이 없으면 한 칸) */
  ownersIn(mem: Mem, name: string | null | undefined): string[];
  /** 서고 v2.31.56: 함께 있던 사람 칸의 괄호 설명 · 쉼표로 쪼개진 조각, 한 칸에 여럿 적힌 기억 주인을 한 번 바로잡는다 (호출 없음) */
  splitNameShelves(mem: Mem): void;
  foldAliases(mem: Mem): { states: number; memories: number };
  keepsLinesFor(mem: Mem, card: { name: string; aka?: string[] }): boolean;
  addCharacterLine(card: CastCard, text: string, turn: number, msgId?: string): boolean;
  mergeCast(mem: Mem, keep: CastCard, src: CastCard): { states: number; memories: number };
  upsertCast(mem: Mem, c: CastInput, turn: number, msgId?: string): CastCard | null;
  bondKey(from: string, to: string): string;
  bondNow(b: Bond | null | undefined): BondStep | null;
  upsertBond(mem: Mem, b: BondInput, turn: number, opts?: { manual?: boolean; msgId?: string }): Bond | null;
  sameBondStep(last: BondStep, next: BondStep): boolean;
  compactBondLog(row: Bond): boolean;
  untangleBondLog(row: Bond): boolean;
  formatBondLine(b: Bond, opts?: { path?: boolean }): string;
  /** 사이마다의 말씨 표본을 관계선에 적는다 (turn · msgId: 이 기록의 턴과 답변) */
  noteSpeechBetween(mem: Mem, rows: SpeechRow[], turn: number, msgId?: string): void;
  removeDerivedForTurn(mem: Mem, msgId: string): ReturnType<Part1['clearDerived']>;
  canonEntityName(mem: Mem, name: string | null | undefined): string;
  foldEntityAliases(mem: Mem): { states: number; memories: number };
  upsertCharacter(mem: Mem, c: CastInput, turn: number, msgId?: string): CastCard | null;
  mergeCharacterCards(mem: Mem, keep: CastCard, absorb: CastCard): { states: number; memories: number };
  pruneMemories(mem: Mem): void;
  getSceneSnapshot(mem: Mem): ReturnType<Part3['scene']>;
  prune(mem: Mem): void;
  turnOfMsg(mem: Mem, msgId: string): Turn | null;
  starTurn(mem: Mem, msgId: string, on: boolean): number;
  cutAfter(mem: Mem, msgs: Msg[], keep: number): number;
  housekeeping(chat: ChatM, mem: Mem, signal?: AbortSignal, msgs?: Msg[], opts?: { deferGapFill?: boolean }): Promise<number>;
}

/** 두 주인공 이름 — 내 페르소나와 이 대화의 캐릭터들 */
export const leadNames = (chat: ChatM | null | undefined): string[] => { let me = ''; try { me = chat ? S.persona(chat)?.name || '' : ''; } catch { /* 페르소나가 없어도 된다 */ } return [me, ...(chat?.charIds || []).map(id => S.get('chars', id)?.name || '')].filter(Boolean); };
/** 표기만 다른 같은 이름으로 보인다고 이미 알린 인물 쌍 (새로 고치기 전까지 한 번만) */
const nameHints = new Set<string>();

export const part2: Part2 & ThisType<MemoryApi> = {
  // ── 참고 자료 (캐릭터 카드 · 페르소나 · 로어북) ──
  /** 캐릭터 카드 · 페르소나 요지. lean: 이름만 — 인물의 바탕이 이미 서고에 있으면 카드 본문을 매번 다시 보낼 이유가 없다 */
  buildProfileReference(chat, lean = false, ai = null) {
    const parts: string[] = [], persona = chat ? S.persona(chat) : null;
    // 그룹 채팅은 멤버 카드를 모두 싣는다 (한 사람만 보내면 나머지 멤버의 바탕 · 말투를 쓸 근거가 없다)
    const group = (chat?.charIds || []).length > 1;
    const cards = (group ? chat!.charIds.map(id => S.get('chars', id)) : [S.get('chars', ai?.charId) || S.get('chars', chat?.charIds?.[0])]).filter(Boolean) as CharM[];
    // 카드 · 페르소나 글은 자르지 않고 통째로 보낸다 — 바탕(core) · 말투(voice) · 특성의 근거가 뒤쪽 칸에 있는 시트가 많다. 줄바꿈은 살리고 빈 줄만 줄인다
    // {{user}} · {{char}} 는 실제 이름으로 — 그대로 가면 사서가 "{{user}}"를 한 사람의 이름으로 적었다
    const whole = (text: unknown, char: string) => fillMacros(text, persona?.name || '', char).replace(/\r\n?/g, '\n').replace(/\n(?:[ \t]*\n){3,}/g, '\n\n').trim();
    const label = group ? '[Group member card]' : hostOf(this, chat, chat ? this.get(chat.id) : null).many ? '[Stage card — one card playing a whole cast; its name titles the stage, not a person]' : '[Main character card]';
    for (const ch of cards) { const bits: string[] = []; if (ch.name) bits.push(`Name: ${ch.name}`); if (ch.description && !lean) bits.push(`About: ${whole(ch.description, ch.name || '')}`); if (ch.personality && !lean) bits.push(`Personality: ${whole(ch.personality, ch.name || '')}`); if (bits.length) parts.push(`${label}\n${bits.join('\n')}`); }
    const char0 = (S.get('chars', ai?.charId) || S.get('chars', chat?.charIds?.[0]))?.name || '';
    if (persona?.name || persona?.description) { const bits: string[] = []; if (persona.name) bits.push(`Name: ${persona.name}`); if (persona.description && !lean) bits.push(`About: ${whole(persona.description, char0)}`); parts.push(`[Player persona]\n${bits.join('\n')}`); }
    return parts.join('\n\n');
  },
  /** 지금 켜져 있는 로어북 참고 — 이번 글(hay)에 열쇠가 나온 항목 · 상시 항목을 골라 싣는다. full: 바탕을 처음 적을 때 (넉넉히) / lean: 요약 · 바탕이 선 뒤 (짧게) */
  buildWorldInfoReference(chat, lean = false, { full = false, hay = '' } = {}) {
    try {
      const chars = (chat?.charIds || []).map(id => S.get('chars', id)).filter(Boolean) as CharM[];
      const rows = activeBooks(chat!, chars).flatMap(b => (b.entries || []).map((e): LoreRow => ({ keys: e.keys, keys2: e.keys2, logic: e.logic, content: e.content, constant: !!e.constant, enabled: e.enabled, useRegex: !!e.useRegex, cs: !!(e.caseSensitive ?? b.caseSensitive) })));
      // {{user}} · {{char}} 를 실제 이름으로 ({{char}} 는 캐릭터가 하나인 대화에서만 — 여럿이면 누구인지 모른다)
      const fill = (text: unknown) => fillMacros(text, (chat ? S.persona(chat)?.name : '') || '', chars.length === 1 ? chars[0].name || '' : '');
      const lines = pickLoreLines(rows, { lean, full, hay, fill });
      return lines.length ? `[World Info / Lorebook]\n${lines.join('\n')}` : '';
    } catch (e) { console.debug('[장기기억] 로어북 읽기 실패', e); return ''; }
  },
  /** 참고 자료 조각들 (설정에 따라). 요약 호출도 쓴다 */
  async reference(chat, mem, ai, lean = false, { full = false, hay = '' } = {}) {
    const cfg = this.cfg(), parts: string[] = [] satisfies string[] | typeof mem;   // mem 은 옛 서명에만 남은 매개변수 — 타입에서 가리켜 둔다
    if (cfg.refProfile !== false) { const p = this.buildProfileReference(chat, lean, ai); if (p) parts.push(p); }
    if (cfg.refLore) { const w = this.buildWorldInfoReference(chat, lean, { full, hay }); if (w) parts.push(w); }
    return parts;
  },
  /** 사서 · 요약 호출에 붙일 배경 참고 블록 */
  async buildReferenceBlock(chat, { lean = false, ai = null, full = false, hay = '' } = {}) {
    const parts = await this.reference(chat, null, ai, lean, { full, hay });
    return parts.length ? `Background reference (context only — never file events, memories or summaries from it; it IS the first source for who these people are when writing a card's core, voice and traits):\n${parts.join('\n\n')}\n` : '';
  },
  /** 연표 · 물건 추적이 켜졌을 때 사서 프롬프트에 덧붙일 지시 */
  archivistTrackingDirective() {
    const cfg = this.cfg(), parts: string[] = [];
    if (cfg.milestones) parts.push('EXTRA SHELF — milestones: also include a top-level array "milestones" for true turning points only — a moment the whole story will remember (a confession, a reveal, a death, a vow, an irreversible choice). Never: everyday conversation, meals, walks, recurring routines, minor quarrels, or emotional beats that change nothing permanent. When in doubt, leave it out. Shape: {"title":"...","summary":"one sentence","participants":["Name"],"grade":"major|minor"}. Max 2.');
    if (cfg.items) parts.push('EXTRA SHELF — items: also include a top-level array "items" for objects that matter to the story (gifts with meaning, plot-critical tools, signature belongings). Ignore food, clothing, and one-off props. Shape: {"name":"...","meaning":"why it matters","holder":"Name or null","status":"kept|given|lost|broken|..."}. Max 2.');
    return parts.length ? `\n\n${parts.join('\n')}` : '';
  },
  trackingDirective() { return this.archivistTrackingDirective(); },

  // ── 사서의 답 정제 ──
  /** 인용이 원문의 실제 부분 문자열일 때만 남긴다 (지어낸 증거 차단) — 공백 차이는 허용. 문단 통짜 인용은 받지 않는다 */
  validExcerpt(excerpt, userText, assistantText) {
    const e = String(excerpt || '').trim(); if (!e || e.length < 3 || e.length > 160) return null;
    const squash: (s: string) => string = s => String(s || '').normalize('NFKC').replace(/[“”„‟«»]/g, '"').replace(/[‘’‚‛]/g, "'").replace(/[*_~`]+/g, '').replace(/\s+/g, ' '), en = squash(e);   // 전각 · 반각 문장부호 차이로 진짜 인용을 버리지 않게
    return squash(userText).includes(en) || squash(assistantText).includes(en) ? e : null;
  },
  /** 남긴 말 검증 — 모델이 덧씌운 따옴표를 벗긴 뒤, 원문에 그대로 있는 한 줄만 받는다 */
  validLine(line, userText, assistantText) {
    const bare = String(line ?? '').trim().replace(/^["“”‘’'「『《]+|["“”‘’'」』》]+$/g, '').trim();
    return bare.length >= 4 ? this.validExcerpt(bare, userText, assistantText) : null;
  },
  sanitizeExtraction(raw, userText, assistantText) {
    raw = (canonRecord(raw) as RawExtraction | null) || raw;   // 번역된 칸 이름 · 가벼운 모델이 쓰는 다른 칸 이름 · 5점 만점 중요도 · 글로 적은 목록을 정해 둔 꼴로
    const arr: (v: unknown) => RawRow[] = v => Array.isArray(v) ? v : [];
    const out = { turnSummary: clipStr(raw?.digest ?? raw?.turn_summary, 700), importance: num01(raw?.weight ?? raw?.importance, 0.4), elapsedDays: parseDurationDays(raw?.time_passed), clockDay: clockDayOf(raw?.clock?.day), clockNow: clipStr(raw?.clock?.now, 120), rewind: raw?.rewind === true || raw?.clock?.rewind === true, memories: [], worldRules: [], entityStates: [], locks: [], characters: [], milestones: [], items: [], bonds: [] } as unknown as Extraction;
    for (const m of arr(raw?.memories).slice(0, 12)) {
      const summary = clipStr(m?.summary, 400); if (!summary) continue;
      out.memories.push({
        n: Number(m?.n), kind: normKind(m?.kind), summary, excerpt: this.validExcerpt(m?.quote ?? m?.excerpt, userText, assistantText), importance: num01(m?.importance, 0.5),
        meaning: cleanStr(m?.meaning, 100), forWhom: cleanStr(m?.forWhom, 60), basis: this.validExcerpt(m?.basis, userText, assistantText),
        entities: arr(m?.entities).map(e => cleanStr(e, 60)).filter(Boolean).slice(0, 6), tags: arr(m?.tags).map(toSnake).filter(Boolean).slice(0, 6), hints: arr(m?.recall).map(h => cleanStr(h, 40)).filter(Boolean).slice(0, 12),
        lasting: m?.lasting === true || m?.lasting === 'true', aspect: aspectOf(m?.aspect), follows: arr(m?.follows).map(x => String(x).replace(/[[\]\s]/g, '').toLowerCase()).filter(Boolean).slice(0, 3),
        visibility: normVisibility(m?.visibility), owner: na(cleanStr(m?.owner, 60)) || null,
        guessers: arr(m?.guess_by).map(e => cleanStr(e, 60)).filter(Boolean).slice(0, 4),
        dim: arr(m?.forgets).map(f => ({ who: cleanStr(f?.who, 60), level: (f?.level === 'none' ? 'none' : 'partial') as MemDim['level'], ...(na(cleanStr(f?.kept, 160)) ? { kept: cleanStr(f?.kept, 160) } : {}) })).filter(f => f.who).slice(0, 4),
        by: na(cleanStr(m?.by, 60)) || null, to: na(cleanStr(m?.to, 60)) || null,
        knowers: arr(m?.known_by).map(e => cleanStr(e, 60)).filter(Boolean).slice(0, 6),   // 누가 아는가 — 소유자 말고도 이 비밀 · 속사정을 아는 인물 (공개 기억에는 의미가 없다)
        when: normWhen(m?.when),   // 회상 · 꿈 · 전해 들은 이야기 (없으면 지금 일)
        closed: m?.closed === true || m?.resolved === true || m?.over === true,   // 이 교환 안에서 끝까지 매듭지어진 일 — 지난 일로만 싣는다
        unaware: arr(m?.in_the_dark ?? m?.unaware).map(e => cleanStr(e, 60)).filter(Boolean).slice(0, 6), keepFrom: arr(m?.keep_from).map(e => cleanStr(e, 60)).filter(Boolean).slice(0, 6),
        said: cleanStr(m?.said, 160),
      });
    }
    // 옛 기억에 붙일 단서 — [c1] 꼬리표별로
    out.cueFill = arr(raw?.cue_fill ?? raw?.cueFill ?? raw?.cuefill).map(o => ({ tag: String(o?.tag || '').replace(/[[\]\s]/g, '').toLowerCase(), hints: arr(o?.recall ?? o?.cues ?? o?.hints).map(h => cleanStr(h, 40)).filter(Boolean).slice(0, 8), lasting: o?.lasting === true || o?.lasting === 'true', aspect: aspectOf(o?.aspect) })).filter(o => /^c\d{1,2}$/.test(o.tag) && o.hints.length).slice(0, 12);
    // 서약 자동 해소: 프롬프트에 준 [p1] 꼬리표 목록에서 이번 턴에 해소된 것. "p1" 또는 {"tag":"p1","how":"어떻게 풀렸는지"} — 복선은 어떻게 회수됐는지가 기록의 절반이다
    out.settledHow = {}; out.settledSaid = {}; out.settledOutcome = {};
    out.settledPledges = arr(raw?.settled).map(t => {
      const obj = t && typeof t === 'object', tag = String((obj ? t.tag : t) || '').replace(/[[\]\s]/g, '').toLowerCase(), how = obj ? cleanStr(t.how, 200) : '', said = obj ? cleanStr(t.said, 120) : '', end = obj ? normOutcome(t.outcome) : null;
      if (tag && how) out.settledHow[tag] = how; if (tag && said) out.settledSaid![tag] = said; if (tag && end) out.settledOutcome![tag] = end; return tag;
    }).filter(Boolean).slice(0, 8);
    // 진전: 아직 열려 있지만 이번 교환에서 움직인 떡밥 — "지금은 어디까지 왔는지" 한 구절, 또는 이번에 생긴 기한
    out.movedPledges = arr(raw?.moved).map(t => ({ tag: String(t?.tag || '').replace(/[[\]\s]/g, '').toLowerCase(), now: cleanStr(t?.now, 160), dueIn: parseDurationDays(t?.due) })).filter(t => /^p\d{1,2}$/.test(t.tag) && (t.now || t.dueIn > 0)).slice(0, 6);
    // 지나간 기억: "지금은 어떤지" 한 구절이 없는 항목은 받지 않는다 — 근거 없이 기억을 물리지 않는다
    out.outdated = arr(raw?.outdated).map(o => ({ tag: String(o?.tag || '').replace(/[[\]\s]/g, '').toLowerCase(), now: cleanStr(o?.now, 160), said: cleanStr(o?.said, 120) })).filter(o => /^m\d{1,2}$/.test(o.tag) && o.now).slice(0, 6);
    out.learned = arr(raw?.learned).map(o => ({ tag: String(o?.tag || '').replace(/[[\]\s]/g, '').toLowerCase(), who: cleanStr(o?.who, 60), guess: o?.guess === true, said: cleanStr(o?.said, 120) })).filter(o => /^k\d{1,2}$/.test(o.tag) && o.who).slice(0, 6);
    {   // 장소의 생김새 — 이름과 짧은 구절 몇 개 (없으면 null)
      const p = raw?.place as Record<string, unknown> | null | undefined, none = /^(null|none|n\/a|unknown|없음)$/i;
      const name = p && typeof p === 'object' && !Array.isArray(p) ? cleanStr(p.name ?? p.place ?? p.where, 60) : '';
      const src = p && typeof p === 'object' ? (p.look ?? p.features ?? p.details) : null;
      const look = (Array.isArray(src) ? src : typeof src === 'string' ? [src] : []).map(x => clipStr(x, 60)).filter(x => x && !none.test(x)).slice(0, 4);
      out.place = name && look.length && !none.test(name) ? { name, look } : null;
    }
    out.beats = arr(raw?.beats).slice(0, 8).map(b => ({ text: clipStr(b?.text, 240), major: b?.major === true, with: arr(b?.with).map(e => cleanStr(e, 60)).filter(Boolean).slice(0, 8), quote: this.validExcerpt(b?.quote, userText, assistantText), by: na(cleanStr(b?.by, 60)) || null, to: na(cleanStr(b?.to, 60)) || null })).filter(b => b.text);
    out.misbeliefs = arr(raw?.misbeliefs ?? raw?.misreadings).map(mb => ({ who: cleanStr(mb?.who ?? mb?.owner ?? mb?.holder, 60), about: cleanStr(mb?.about ?? mb?.target ?? mb?.topic, 80), believes: clipStr(mb?.believes ?? mb?.belief ?? mb?.summary ?? mb?.assumption, 240), truth: na(clipStr(mb?.truth, 200)), said: cleanStr(mb?.said, 160) })).filter(mb => mb.who && mb.believes).slice(0, 2);   // 지시문의 머리말(MISREADINGS)을 열쇠로 쓴 답 · 다른 이름의 칸도 받는다. 「null」 사실은 비운다
    for (const r of (Array.isArray(raw?.canon) ? raw.canon : arr(raw?.world_rules)).slice(0, 8)) {
      const key = toSnake(r?.key), value = cleanStr(r?.value, 200); if (!key || !value) continue;
      out.worldRules.push({ scope: SCOPES.includes(r?.scope) ? r.scope : 'session', scopeName: cleanStr(r?.scope_name, 60), key, value });
    }
    for (const s of (Array.isArray(raw?.status) ? raw.status : arr(raw?.entity_states)).slice(0, 10)) {
      const entity = cleanStr(s?.entity, 60), slot = canonSlot(toSnake(s?.slot)), value = cleanStr(s?.value, 200); if (!entity || !slot || !value) continue;
      if (normWhen(s?.when)) { out.offPresent = (out.offPresent || 0) + 1; continue; }   // 회상 · 꿈 · 전해 들은 이야기는 지금 상태를 바꾸지 않는다
      out.entityStates.push({ entity, slot, value, claim: String(s?.claim || '').trim().toLowerCase() === 'belief' ? 'belief' : 'objective', owner: na(cleanStr(s?.owner, 60)), said: cleanStr(s?.said, 160) });
    }
    for (const l of (Array.isArray(raw?.pledges) ? raw.pledges : arr(raw?.locks)).slice(0, 8)) {
      const summary = cleanStr(l?.summary, 200); if (!summary) continue;
      out.locks.push({ kind: normLockKind(l?.kind), summary, status: l?.status === 'resolved' ? 'resolved' : 'active', priority: [1, 2, 3].includes(Number(l?.priority)) ? Number(l.priority) : 2, owner: na(cleanStr(l?.owner, 60)), dueIn: parseDurationDays(l?.due), cause: na(cleanStr(l?.cause, 160)), needs: na(cleanStr(l?.needs, 160)) });
    }
    const naLike: (v: unknown) => string | null = v => na(cleanStr(v, 120)) || null;
    for (const c of (Array.isArray(raw?.cast) ? raw.cast : arr(raw?.characters)).slice(0, 5)) {
      const name = cleanStr(c?.name, 60); if (!name) continue;
      out.characters.push({
        name, provisional: c?.provisional === true, aka: arr(c?.aka).map(a => cleanStr(a, 60)).filter(a => !!a && looksLikeAlias(a)).slice(0, 4),   // "특성: 다정함" · "직업: 대리"처럼 다른 칸의 이름표가 붙어 온 값은 칸이 밀린 것이다 — 이름 · 나이로 받지 않는다
        role: naLike(c?.role), age: looksLikeAge(naLike(c?.age)) ? naLike(c?.age) : null, occupation: naLike(c?.occupation), appearance: naLike(c?.appearance) ? cleanStr(c.appearance, 200) : null, voice: naLike(c?.voice) ? cleanStr(c.voice, 200) : null,
        core: naLike(c?.core) ? cleanStr(c.core, 500) : null,             // 바탕 — 카드가 비어 있을 때 한 번만 받는다 (upsertCast 가 덮어쓰기를 막는다)
        line: this.validLine(c?.line, userText, assistantText),          // 실제로 한 대사 한 줄 — 원문에 그대로 있는 문장만 (지어낸 대사는 버린다)
        growth: naLike(c?.growth) && !startsWithFieldLabel(c.growth) ? cleanStr(c.growth, 200) : null,      // 이야기 속에서 생긴, 원인이 분명하고 오래갈 변화
        traits: mergeTraits([], arr(c?.traits).map(t => cleanStr(t, 40)).filter(Boolean), 8),
        relationships: arr(c?.relationships).map(r => ({ target: cleanStr(r?.target, 60), relation: cleanStr(r?.relation, 80) })).filter(r => r.target && r.relation).slice(0, 8),
        reversal: naLike(c?.reversal) ? cleanStr(c.reversal, 160) : '', supports: cleanStr(c?.supports || '', 60), proof: cleanStr(c?.proof || '', 160),
      });
    }
    // 관계선: 한 사람이 다른 한 사람을 지금 어떻게 대하는가 (방향이 있다 — A→B 와 B→A 는 다른 줄)
    for (const b of arr(raw?.bonds).slice(0, 6)) {
      const from = cleanStr(b?.from, 60), to = cleanStr(b?.to, 60), stage = cleanStr(b?.stage, 120); if (!from || !to || !stage || ekey(from) === ekey(to)) continue;
      // 꿈 속 사이는 버린다. 회상 · 전해 들은 사이는 "지금 사이"를 바꾸지 않지만, 둘 사이가 아직 한 줄도 없으면 그것이 처음 드러난 사이다 (소꿉친구였다 · 옛 스승이었다) — 처음 관계로만 받는다 (upsertBond 가 가린다)
      const when = normWhen(b?.when);
      if (when === 'dream') { out.offPresent = (out.offPresent || 0) + 1; continue; }
      out.bonds.push({ ...(when ? { backstory: true } : {}), from, to, stage, basis: cleanStr(b?.basis, 200), calls: naLike(b?.calls) ? cleanStr(b.calls, 100) : '', unsaid: naLike(b?.unsaid) ? cleanStr(b.unsaid, 160) : '' });
    }
    for (const e of arr(raw?.milestones).slice(0, 4)) { const title = cleanStr(e?.title, 80); if (title) out.milestones.push({ title, summary: cleanStr(e?.summary, 200), participants: arr(e?.participants).map(p => cleanStr(p, 60)).filter(Boolean).slice(0, 6), grade: e?.grade === 'minor' ? 'minor' : 'major' }); }
    for (const it of arr(raw?.items).slice(0, 4)) { const name = cleanStr(it?.name, 60); if (name) out.items.push({ name, meaning: cleanStr(it?.meaning, 160), holder: na(cleanStr(it?.holder, 60)), status: na(cleanStr(it?.status, 60)) }); }
    return out;
  },

  // ── 턴 기록 ──
  /** 바로 앞의 사용자 메시지 — 사이에 다른 답변이 끼어 있으면 짝이 아니다 (숨긴 메시지 · 시스템 메시지는 건너뛴다) */
  findPrecedingUserMessage(msgs, idx) {
    for (let i = idx - 1; i >= 0; i--) { const m = msgs[i]; if (!m) continue; if (m.role === 'user') return m; if (m.role !== 'system' && !m.hidden) return null; }
    return null;
  },
  /**
   * 이 글(방금 끝난 교환)이 다루는 옛 "지금도 그런 것" 기억을 고른다 — 사서의 지나간 기억 점검에 올릴 후보 (beforeTurn: 이 턴 번호보다 앞의 기억만).
   * 글과 실제로 겹치는 것만 올린다: 무관한 기억까지 보여 주면 토큰만 쓰고 오판이 는다
   */
  /**
   * 낱말이 안 겹쳐도 같은 사람의 같은 갈래를 다루는 옛 기억 — "도서관에서 일한다" 다음에 "카페로 옮겼다"가 오면 두 글은 겹치는 말이 없어
   * 낱말로 고르는 후보에는 옛 기억이 오르지 않고, 둘 다 지금 일인 채로 남는다. 글이 그 갈래가 바뀌었다고 말할 때만, 이름이 나온 사람의 것을 올린다.
   * 물릴지는 사서가 원문을 보고 정한다 (흉터와 머리 모양처럼 같은 갈래에 함께 서는 것이 있다)
   */
  shiftedStateMemories(mem, text, beforeTurn, skip, cap = 3) {
    const hay = low(text), hit = ASPECT_SHIFT.filter(([, re]) => re.test(hay)).map(x => x[0]); if (!hit.length) return [];
    // 그 기억의 사람이 이 글에 나오는가 — 카드에 적힌 다른 이름으로 불려도 같은 사람이다
    const named = (m: MemItem) => (m.entities || []).some(e => {
      const card = mem.cast.find(c => ekey(c.name) === ekey(e) || (c.aka || []).some(a => ekey(a) === ekey(e)));
      // 한 글자 한글 이름("온 · 연")도 사람 이름이다 — 장면에 있는 사람을 찾을 때(cardNamedIn)와 같은 잣대
      return [e, ...(card ? [card.name, ...(card.aka || [])] : [])].some(n => (String(n).length >= 2 || /^[가-힣]$/.test(String(n))) && nameIn(hay, low(n)));
    });
    return mem.memories.filter(m => !!m.aspect && hit.includes(m.aspect) && !m.retired && !m.disabled && !m.manual && !m.pinned && m.turn != null && m.turn < beforeTurn && !skip.has(m) && !(m.tags || []).includes('episode_raw') && named(m))
      .sort((a, b) => (b.turn || 0) - (a.turn || 0)).slice(0, cap);
  },
  standingMemoriesNear(mem, text, beforeTurn, cap = 8) {
    const hay = low(text); if (hay.length < 20) return [];
    const gramsOf = (t: string) => { const f = t.replace(/[^\p{L}\p{N}]+/gu, ''), g = new Set<string>(); for (let i = 0; i < f.length - 1; i++) g.add(f.slice(i, i + 2)); return g; };
    const words = new Set(wordsOf(hay).filter(w => [...w].length >= 2)), grams = gramsOf(hay), hayScript = mainScript(hay);
    const cover = (t: unknown) => {
      const l = low(t), w = [...new Set(wordsOf(l).filter(x => [...x].length >= 2))], g = gramsOf(l);
      return Math.max(w.length ? w.filter(x => words.has(x)).length / w.length : 0, g.size >= 8 ? [...g].filter(x => grams.has(x)).length / g.size : 0);
    };
    const chat = S.get('chats', mem.id), ctx0 = { cast: mem.cast, leads: leadNames(chat) };
    // 이 교환에 나온 사람이 품고 있는 오해는 낱말이 안 겹쳐도 올린다 — 오해를 푸는 말은 그 오해의 낱말을 되풀이하지 않는다
    const held = mem.memories.filter(m => m.misbelief && !m.retired && !m.disabled && !m.manual && !m.pinned && m.turn != null && m.turn < beforeTurn && m.owner && String(m.owner).length >= 2 && nameIn(hay, low(m.owner)))
      .sort((a, b) => ((a.checkedTurn ?? -1) - (b.checkedTurn ?? -1)) || ((b.turn || 0) - (a.turn || 0))).slice(0, 4);
    const near = mem.memories.filter(m => (STANDING_KINDS.has(m.kind) || m.misbelief) && !m.retired && !m.disabled && !m.manual && !m.pinned && m.turn != null && m.turn < beforeTurn && !(m.tags || []).includes('episode_raw'))
      // 요약 언어가 채팅과 다른 기억은 채팅 말 단서 · 회상 단서 · 원문 인용으로도 겹침을 본다 (영어 요약은 한국어 장면과 낱말로 닿지 않는다)
      .map(m => ({ m, near: Math.max(cover(m.summary), hayScript && summaryScriptWithoutNames(m.summary, cueNameList(m, ctx0), hayScript) !== hayScript
        ? cover([...(m.cues || []), ...(m.hints || []), ...(m.quote ? [m.quote] : [])].filter(x => mainScript(x) === hayScript).join(' ')) : 0),
        named: (m.entities || []).some(e => String(e).length >= 2 && nameIn(hay, low(e))) }))
      .filter(x => x.near >= (x.named ? 0.34 : 0.5))   // 이름만 같다고 올리지 않는다 — 내용이 닿아야 한다 (이름이 겹치면 문턱을 조금 낮춘다)
      .sort((a, b) => (b.near + (b.m.shown || 0) * 0.02) - (a.near + (a.m.shown || 0) * 0.02)).slice(0, cap).map(x => x.m);
    return [...held, ...near.filter(m => !held.includes(m))].slice(0, cap);
  },
  /**
   * 색인을 시작하기 전에 얼마나 들지 어림한다 — 긴 대화를 처음 색인하면 생각보다 많이 든다. todo: pending() 이 돌려준 답변들(묶음 기록이면 묶음이 끝나는 자리).
   * 반환 { calls(사서 호출 수), summaries(뒤따를 요약 호출 수), tokens(읽을 양 — 글자 수로 어림) }
   */
  estimateIndexCost(chat, mem, msgs, todo) {
    const K = this.batchSize(chat), fixed = roughTokens(this.promptText('archivist')) + 1300, at = new Map(msgs.map((m, i) => [m.id, i]));   // 지시문 + 참고 자료(어림)
    const size = (m?: Msg | null) => m ? roughTokens(visibleProse(msgText(m)).slice(0, m.role === 'user' ? REC_ROOM.batchUser : REC_ROOM.batchReply)) : 0;
    let body = 0, replies = 0, prev = -1;
    for (const ai of todo) {
      const i = at.get(ai.id) ?? -1; if (i < 0) continue;
      if (K > 1) { for (const m of msgs.slice(Math.max(prev + 1, this.batchStart(mem, msgs, i)), i + 1)) { if (!m || this.isSideMessage(m) || (m.role !== 'user' && m.role !== 'assistant')) continue; body += size(m); if (m.role === 'assistant') replies++; } }
      else { body += size(ai) + size(this.findPrecedingUserMessage(msgs, i)); replies++; }
      prev = i;
    }
    return { calls: todo.length, summaries: Math.floor(replies / chunkTurnsOf(this.cfg(), chat)), tokens: todo.length * fixed + body };
  },
  /**
   * 완결된 (사용자, 답변) 턴 하나를 기록한다. 같은 답변의 턴이 이미 있으면(리롤 · 스와이프 · 편집) 그 턴에서 나온 기록을 걷어내고 같은 자리에 다시 기록한다.
   * force: 숨긴 답변 · 이미 기록된 답변도 다시. retry: 사서를 기다리는 동안 본문이 바뀌었을 때 새 내용으로 다시 기록할 횟수
   */
  async commitOne(chat, msgs, ai, { signal, force = false, retry = 1, includeHidden = false, deferGapFill = false } = {}) {
    const cfg = this.cfg();
    await this.waitForChatIdle('턴 기록');   // 답변을 생성하는 중이면 끝날 때까지 기다린다
    const mem = await this.load(chat.id);
    this.reconcile(mem, msgs);
    // 새 기억의 낱말 · 이름 열쇠를 이 채팅의 꼴로 (일본어 채팅이면 번체 → 간체 맞추기를 끈다)
    const recent12: string[] = []; for (let i = msgs.length - 1; i >= 0 && recent12.length < 12; i--) { const m = msgs[i]; if (m && !m.hidden && m.role !== 'system' && msgText(m) && !this.isSideMessage(m)) recent12.push(visibleProse(msgText(m))); }
    syncSimpMode(mem, recent12);
    const idx = msgs.indexOf(ai); if (idx < 0 || ai.role === 'user') return mem;
    if (ai.hidden && !force) return mem;      // 숨긴 메시지는 건너뛰되, 자동 숨김으로 가려진 턴의 재기록(force)은 허용
    if (this.isSideMessage(ai)) return mem;   // 막간은 이야기가 아니다
    const userMes = this.findPrecedingUserMessage(msgs, idx);
    // 묶음 기록: 앞선 기록 뒤의 메시지(내 말 · 답장)를 한 번에 보낸다 (숨김 포함 색인 · 숨겨진 턴 재기록 때는 묶음 속 숨긴 메시지도 함께 읽는다)
    const allowHidden = includeHidden || (force && !!ai.hidden);
    const batch = this.batchSize(chat) > 1 ? msgs.slice(this.batchStart(mem, msgs, idx), idx + 1).filter(m => m && (!m.hidden || allowHidden) && !this.isSideMessage(m) && (m.role === 'user' || m.role === 'assistant') && msgText(m).trim()) : null;
    const persona0 = S.persona(chat), nameOf = (m: Msg) => m.name || (m.role === 'user' ? persona0?.name || 'User' : S.get('chars', m.charId)?.name || 'Assistant');
    // 사서에게는 화면에 보이는 이야기만 보여준다 — 연출 계획 · 상태창 · 그림 프롬프트 · 서식 태그를 걷어 낸다
    // 이야기 밖 대화(OOC)로 본 사용자 말은 사서에게 보내지 않는다 — 기억이 되지 않게 (답장이 그 지시대로 이야기를 이어 갔다면 답장은 기록된다)
    // 메시지 중간의 이야기 밖 메모((OOC: …) · ((…)))와 내 메시지의 진행 지시 줄("전개: …")도 사서에게 보이지 않는다 — 지시는 일어난 일이 아니고, 그대로 이루어졌다면 답변에 적혀 있다
    const seen = (m: Msg) => { const t = visibleProse(msgText(m)); return cfg.skipOoc !== false ? storyOnly(t, m.role === 'user') : t; };
    // 끊긴 답변: 생성이 끊기거나 멈췄다고 적힌 것은 어디에 있든, 글만 보고 짐작하는 것은 RP 의 마지막 답변만 — 끊긴 자리를 표시해 끝 문장이 사실로 적히지 않게 한다
    const cutSet = new Set((batch || [ai]).filter(m => m.role === 'assistant' && (cutReply(m) === 'flag' || (m === ai && chat.mode !== 'talk' && cutReply(m) === 'text'))));
    const userText = batch ? batch.filter(m => m.role === 'user').map(seen).join('\n') : userMes && !this.isSideMessage(userMes) ? seen(userMes) : '';
    const assistantText = batch ? batch.filter(m => m.role === 'assistant').map(seen).join('\n') : seen(ai), h0 = mesHashOf(ai);
    // 이 기록이 읽은 다른 메시지들의 해시 — 나중에 그 가운데 하나가 고쳐지거나 지워지면 맞추기가 이 턴을 걷어내고 다시 기록한다
    const parts0: [string, string][] = (batch ? batch : [userMes]).filter((m): m is Msg => !!m && m !== ai && !this.isSideMessage(m)).map(m => [m.id, mesHashOf(m)]);
    // 묶음은 차례대로 주고받은 그대로 보낸다 (묶음은 BATCH_TOKENS 에서 끊기므로 대개 다 들어간다 — 그래도 넘치면 앞부분부터 덜어 낸다)
    // 같은 호출 안에서도 내 말과 그 뒤의 답장을 한 쌍씩 구분한다. 이전 판의 묶음 기록은 그대로 읽는다.
    const units: { ai: Msg; users: Msg[]; text: string; user: string }[] = [];
    let users: Msg[] = [];
    for (const m of chat.mode === 'talk' ? [] : (batch || [])) {
      if (m.role === 'user') users.push(m);
      else { units.push({ ai: m, users, text: seen(m), user: users.map(seen).join('\n') }); users = []; }
    }
    const numbered = units.length > 1 && units.at(-1)?.ai === ai && units.every(u => u.text.trim()) &&
      units.reduce((n, u) => n + u.text.length + u.user.length, 0) <= 80000;
    let exchange: string[] = [];
    if (numbered) {
      exchange = units.map((u, i) => `<exchange n="${i + 1}">\n${[...u.users, u.ai].map(m => {
        const text = seen(m), max = m.role === 'user' ? REC_ROOM.batchUser : REC_ROOM.batchReply;
        return `<${m.role} name="${nameOf(m).replace(/"/g, "'")}">\n${text.slice(0, roomFor(text, max))}${cutSet.has(m) ? CUT_MARK : ''}\n</${m.role}>`;
      }).join('\n')}\n</exchange>`);
    } else if (batch && batch.length > 1) {
      let room = 80000;
      for (const m of [...batch].reverse()) { const tag = m.role === 'user' ? 'user' : 'assistant', body = (t => t.slice(0, roomFor(t, tag === 'user' ? REC_ROOM.batchUser : REC_ROOM.batchReply)))(seen(m)); if (room - body.length < 0 && exchange.length) break; room -= body.length; exchange.unshift(`<${tag} name="${nameOf(m).replace(/"/g, "'")}">\n${body}${cutSet.has(m) ? CUT_MARK : ''}\n</${tag}>`); }
    }
    if (!assistantText.trim()) return mem;
    const order = new Map(msgs.map((m, i) => [m.id, i]));
    const place = () => { const a = mem.turns.findIndex(t => t.msgId === ai.id); return a >= 0 ? a : mem.turns.filter(t => (order.get(t.msgId) ?? -1) < idx).length; };   // 대화 순서에 맞는 자리
    let at = mem.turns.findIndex(t => t.msgId === ai.id);
    if (at >= 0) { if (!force && !mem.turns[at].failed) return mem; this.clearDerived(mem, ai.id); }   // 이미 같은 내용으로 기록됨
    // 최근 턴 참고 자료 (기록 품질용, 기록 대상 아님)
    const recent = mem.turns.slice(0, place()).map((t, i) => t.digest && `[t${i + 1}] ${t.digest}`).filter(Boolean).slice(-3).join('\n');
    const persona = S.persona(chat), char = S.get('chars', ai.charId) || S.get('chars', chat.charIds?.[0]);
    const userLabel = userMes?.name || persona?.name || 'User', charLabel = ai.name || char?.name || 'Assistant';
    // 활성 서약 목록 — 사서가 이번 턴에 해소된 서약을 판정할 수 있게 꼬리표를 붙여 건넨다
    // 서약이 많으면 이번 교환과 닿은 것 · 방금 움직인 것을 먼저, 남는 자리는 가장 오래 살펴보지 않은 것부터 (차례를 돌린다 — 뒤쪽 서약이 끝내 점검받지 못하는 일이 없게)
    const openPledges = pickPledgesToCheck(mem.pledges, { text: `${userText}\n${assistantText}`, turnNow: place(), cap: 12 }), pledgeTagMap = new Map<string, Pledge>();
    const pledgeLines = openPledges.map((l, i) => { const tag = `p${i + 1}`; pledgeTagMap.set(tag, l); return `[${tag}] (${normLockKind(l.kind)}) ${l.summary}${l.latest?.text ? ` — now: ${l.latest.text}` : ''}`; });
    // 기한: 이야기 시계가 켜져 있어야 셀 수 있다 — 꺼져 있으면 묻지 않는다
    const askDue = cfg.dueDates !== false && cfg.storyClock !== false;
    // 이야기 시계 · 마지막으로 적힌 장면의 때 — 사서가 이번 교환에서 시간이 얼마나 흘렀는지 견줄 기준 (날짜가 뒤로 갔으면 그 차이가 흐른 시간)
    const sceneWas = this.scene(mem), clockSoFar = clockTotal(mem.turns), wentBack = timelineStart(mem.turns) > 0;
    const fileDay = dayOnFile(mem.turns.slice(0, place())), lastNow = [...mem.turns.slice(0, place())].reverse().find(t => t.now)?.now || '';
    const clockLine = cfg.storyClock !== false
      ? `Story time on file — ${[`day ${fileDay} of the story`, lastNow && `"now" as last written: ${lastNow}`, clockSoFar >= 1 && `~${ago(clockSoFar)} have passed since ${wentBack ? 'the story went back in time (the day is counted from that point)' : 'the story began'}`, sceneWas.date && `scene last filed at date: ${sceneWas.date}`, sceneWas.time && `time: ${sceneWas.time}`].filter(Boolean).join(' · ')}. Judge "time_passed" and "clock" against this: a later date, day count or season in the text means that much time went by.\n` : '';
    const pledgeDirective = pledgeLines.length ? `\n\nPLEDGE CHECK: the file below lists open pledges with tags like [p1]. If this exchange clearly settles one ON-SCREEN (the secret is revealed, the promise is kept, the thread is closed), include a top-level array "settled" naming the tag, how it was settled in one clause, "outcome" — "kept" (carried out, paid off, revealed as intended), "broken" (someone failed it or went back on it: a broken promise, a secret leaked against its keeper's will), "dropped" (called off, no longer needed, or a casual offer that simply lapsed — not a betrayal) or "replaced" (a new arrangement took its place) — and "said": a short phrase (a few words) copied character for character from the exchange that shows it, e.g. "settled":[{"tag":"p1","how":"Mina read the letter aloud at dinner","outcome":"kept","said":"she unfolded the letter and began to read"}]. Only what actually happened — never predict, never guess; something about to happen, half done, or only planned is not settled. If a pledge is still open but this exchange clearly moved it (part of it is done, the search narrowed, the plan changed${askDue ? ', a date was set' : ''}), include "moved":[{"tag":"p2","now":"one clause: where it stands now"${askDue ? ',"due":"only if a date was set: story time from the end of this exchange until it, e.g. 3d"' : ''}}] instead. Most exchanges settle and move nothing.` : '';
    const dueDirective = askDue ? '\n\nDEADLINES: when a pledge you file has a deadline or a promised time stated in the text ("by Friday", "in three days", "tomorrow night"), add "due" to it: the story time from the end of this exchange until then, as one compact duration (6h, 1d, 3d, 2w). No stated time, no "due".' : '';
    // 지나간 기억 점검 — 이번 교환과 같은 사람 · 물건을 다루는 옛 기억을 꼬리표와 함께 보여 주고, 이 교환으로 더는 맞지 않게 된 것을 함께 묻는다 (호출을 따로 쓰지 않는다).
    // 잃어버린 물건, 이미 치른 약속, 뒤집힌 사실이 "지금도 그런 것"처럼 계속 회상되는 일을 막는다
    const shelfTagMap = new Map<string, MemItem>();
    const shelfNear = this.standingMemoriesNear(mem, `${userText}\n${assistantText}`, place());
    const shelfLines = [...shelfNear, ...this.shiftedStateMemories(mem, `${userText}\n${assistantText}`, place(), new Set(shelfNear))].map((m, i) => { const tag = `m${i + 1}`; shelfTagMap.set(tag, m); return `[${tag}] (${m.kind}) ${m.summary}`; });
    // 옛 비밀 · 속사정 가운데 이번 교환에 얽힌 것 — 누가 새로 알게 됐는지 함께 묻는다 (손으로 아는 사람을 고친 기억은 올리지 않는다)
    const tieOn = cfg.tieNotes !== false;   // 인연 읽기 · 전환점을 함께 받는다
    const guard = cfg.guardSecrets !== false, hayLower = low(`${userText}\n${assistantText}`), privTagMap = new Map<string, MemItem>();
    const privLines = !guard ? [] : mem.memories.filter(m => m.visibility !== 'public' && !m.disabled && !m.retired && !m.knowLock && m.turn != null && m.turn < place() && [m.owner, ...(m.entities || [])].some(n => n && String(n).length >= 2 && nameIn(hayLower, low(n))))
      .sort((a, b) => (b.importance || 0) - (a.importance || 0)).slice(0, 6)
      .map((m, i) => { const tag = `k${i + 1}`; privTagMap.set(tag, m); return `[${tag}] (${m.visibility}${m.owner ? `, held by ${m.owner}` : ''}${m.knowers?.length ? `; known to ${m.knowers.join(', ')}` : ''}${m.guessers?.length ? `; suspected by ${m.guessers.join(', ')}` : ''}) ${m.summary}`; });
    // 옛 기억에 단서 달기 — 단서 · 표시 없이 적힌 예전 기억을 기록할 때마다 넷씩 함께 보여 주고 단서를 받는다 (호출을 따로 쓰지 않는다). 서고가 몇백 개여도 수십 턴이면 다 채워진다.
    // 여러 답을 묶어 기록할 때는 답이 이미 길다 — 묶은 글이 짧으면 넷, 길면 둘, 아주 길면 얹지 않는다 (작은 모델에서 답이 잘리지 않게).
    // 묶어 기록이 기본이라(RP 4 · 대화 모드 10), 묶을 때 아예 얹지 않으면 옛 기억의 단서는 「단서 달기」 단추를 누르기 전에는 영영 안 붙는다.
    // 두 번 물어도 답에서 빠진 기억은 더 얹지 않는다 — 앞자리를 막고 있으면 뒤의 기억이 차례를 못 받는다 (「단서 달기」 단추로는 다시 묻는다)
    const cueFillMap = new Map<string, MemItem>(), multiReply = (batch || []).filter(m => m.role === 'assistant').length > 1, batchChars = assistantText.length + userText.length;
    const ride = !multiReply ? CUE_FILL_RIDE : batchChars < 6000 ? CUE_FILL_RIDE : batchChars < 14000 ? 2 : 0;
    const cueFillLines = mem.memories.filter(m => wantsCues(m) && (m.cueAsk || 0) < 2).slice(0, ride).map((m, i) => { const tag = `c${i + 1}`; cueFillMap.set(tag, m); return `[${tag}] (${m.kind || 'event'}) ${m.summary}`; });
    const cueFillDirective = cueFillLines.length ? MP.CUE_FILL_DIRECTIVE : '';
    const timeRoles = cfg.timeRoles !== false, evidenceOn = cfg.evidence !== false;   // 회상 · 꿈 표시 · 중요 기록의 근거 글귀
    const extraDirective = `${guard ? KNOW_DIRECTIVE : ''}${privLines.length ? LEARN_DIRECTIVE : ''}${(Number(cfg.sceneCards) || 0) > 0 ? BEATS_DIRECTIVE : ''}${FEELING_DIRECTIVE}${timeRoles ? WHEN_DIRECTIVE : ''}${evidenceOn ? EVIDENCE_DIRECTIVE : ''}${tieOn ? TIES_DIRECTIVE : ''}${cfg.misbeliefTracking === true ? MISBELIEF_DIRECTIVE : ''}${cfg.placeNotes !== false ? PLACE_DIRECTIVE : ''}`;
    const shelfDirective = shelfLines.length ? '\n\nSHELF CHECK: the file below lists earlier memories with tags like [m1] that touch the same people or things. If this exchange shows ON-SCREEN that one no longer holds — the object was used up, lost, handed over or destroyed; the plan was carried out or dropped; the fact was overturned; the taste or the tie changed — include a top-level array "outdated" naming the tag, what is true instead in one clause, and "said": a short phrase copied character for character from the exchange that shows the change, e.g. "outdated":[{"tag":"m2","now":"Mina threw the key into the river","said":"the key sank out of sight"}]. A memory that is merely not mentioned, or still true, is NOT outdated. What happened stays happened: only a standing matter can go out of date. Most exchanges outdate nothing.' : '';
    // 인물 명단 — 누가 아직 카드가 없는지 사서가 추측하지 않게 한다. 명단에 없는 등장인물(주역 포함)은 이번 턴에 바로 카드를 연다.
    // 쓰지 않는 카드도 올린다 — 사용자가 치운 인물을 사서가 새 카드로 되살리지 못하게
    const tracking = cfg.cast !== false;
    // 명단이 40을 넘으면 — 처음 연 차례대로 자르면 최근에 나온 인물이 빠져 같은 사람의 카드가 또 열린다.
    // 이번 교환에 이름이 나온 인물(치운 카드 포함) → 고정 카드 → 최근에 움직인 카드 차례로 40명을 고른다. 보여 주는 차례는 원래대로
    const castNamed = (c: CastCard) => [c.name, ...(c.aka || [])].some(n => n && (String(n).length >= 2 || /[가-힣]/.test(n)) && hayLower.includes(low(n)));
    const castPick = mem.cast.length <= 40 ? mem.cast : (() => {
      const rank = (c: CastCard) => (c.reread ? 4e6 : 0) + (castNamed(c) ? 3e6 : 0) + (c.locked && !c.disabled ? 2e6 : 0) + (c.disabled ? 0 : 1e6) + (c.updated ?? c.first ?? 0);
      const keep = new Set([...mem.cast].sort((x, y) => rank(y) - rank(x)).slice(0, 40)); return mem.cast.filter(c => keep.has(c));
    })();
    const filedCast = tracking ? castPick.map(c => `${c.name}${c.locked ? ' [LOCKED]' : ''}${(!c.core || c.reread) && !c.locked && !c.disabled ? ' [no core yet]' : ''}${wantsTraits(c) ? ' [no traits yet]' : ''}${!c.locked && !c.disabled && c.growth?.length && castNamed(c) ? ` [last change: ${cleanStr(c.growth[c.growth.length - 1].text, 90)}]` : ''}`) : null;
    const lockedNote = tracking && mem.cast.some(c => c.locked) ? ' Cards marked [LOCKED] are fixed by the user: never restate or revise their name, age, role, occupation, looks, core, voice, or traits — for them file relationship changes and a spoken "line" only.' : '';
    // 소설 · 풀사칭 — 이야기꾼이 플레이어 캐릭터도 쓴다. 그 사람의 대사도 남기고, 바탕은 페르소나를 먼저 두되 이야기가 보여 준 것도 근거로 쓴다
    const narrated = this.perspective(mem) === NARRATOR;
    const name1 = persona?.name || '', narratorNote = tracking && narrated && name1
      ? ` In this chat the storyteller writes ${name1} too: file a "line" for ${name1} like anyone else, and their core may also draw on what the story plainly shows of them (the [Player persona] reference still comes first).`
      : '';
    const castLine = !tracking ? '' : filedCast!.length
      ? `Cast already on file: ${filedCast!.join(', ')}. Anyone present in this exchange who is NOT on this list — the leads included — gets a card now, and so does anyone absent but spoken of in a way that sets who they are to the cast (a missing sister, an old master, the rival everyone fears) — a name merely dropped in passing does not; for those already listed, file only meaningful changes. Spell every one of these names EXACTLY as written here (same script, same characters) everywhere you use them this turn: cast names, status "entity" and "owner", and memories "entities". A name respelled (romanized, translated, or abbreviated) opens a second record for the same person, and the two then hold different versions of where they are and how they feel.${lockedNote}\n`
      : 'The cast shelf is empty — no one has a card yet, not even the leads. Anyone characterized in this exchange gets a card now.\n';
    // 무대 카드(카드 하나가 여러 사람을 연기하는 대화): 카드 이름은 무대의 이름일 뿐이다 — 그 이름으로 인물 카드 · 상태 · 기억을 열지 않고, 글에 나온 사람에게 말과 행동을 돌린다
    const hostCard = (h => h.many ? h.label : '')(hostOf(this, chat, mem));   // 대화마다 정해 둔 값이 먼저, 없으면 카드 글 · 인물 명단으로 알아본다
    const hostLine = hostCard ? hostRecordLine(hostCard) : '';
    const crossNames = tracking ? crossScriptPairs(mem.cast.map(c => c.name)).map(([a, b]) => `${mem.cast[a].name}|${mem.cast[b].name}`).filter(k => !nameHints.has(k)) : [];
    for (const k of crossNames) { nameHints.add(k); const [a, b] = k.split('|'); this.logActivity('update', tr('memoria.engine.log.sameName', { a, b })); }   // 표기만 다른 같은 이름으로 보이는 카드 — 저절로 합치지 않고 한 번 알린다 (인물 탭에서 병합)
    // 관계선의 현재 단계 — 사서가 이미 적힌 단계를 되풀이하거나 몇 단계를 건너뛰어 적지 않게
    // 이번 교환에 나온 사람의 줄을 먼저 — 최근에 바뀐 순으로만 자르면 지금 장면의 두 사람 줄이 빠져, 사서가 있는 단계를 다시 적거나 건너뛰어 적었다
    const named = (n: string) => { const c = mem.cast.find(x => ekey(x.name) === ekey(n)); return [n, ...(c?.aka || [])].some(a => a && (String(a).length >= 2 || /[가-힣]/.test(a)) && hayLower.includes(low(a))); };
    const bondHere = (b: Bond) => (named(b.from) ? 1 : 0) + (named(b.to) ? 1 : 0);
    const bondLines = (mem.bonds || []).filter(b => !b.disabled && this.bondNow(b)).map(b => ({ b, here: bondHere(b) })).sort((x, y) => y.here - x.here || (this.bondNow(y.b)!.turn || 0) - (this.bondNow(x.b)!.turn || 0)).slice(0, 12).map(x => x.b)
      .map(b => { const n = this.bondNow(b)!; return `${b.from} → ${b.to}: ${n.stage}${n.calls ? ` (calls them: ${n.calls})` : ''}${tieOn ? readTag(tieOf(b)) : ''}`; });
    // 이미 적힌 세계관 — 사서가 열쇠 이름만 바꿔 같은 설정을 또 적거나, 바뀐 설정을 새 줄로 따로 쌓지 않게
    // 이번 교환에 낱말이 걸리는 줄을 먼저, 그다음 최근에 확인된 줄. 열 줄까지만 (턴마다 붙는 글이라 길어지면 값이 든다)
    const canonHit = (r: CanonRow) => (low(r.value).match(/[\p{L}\p{N}]{2,}/gu) || []).filter(w => hayLower.includes(w)).length + (r.scopeName && hayLower.includes(low(r.scopeName)) ? 2 : 0);
    const canonLines = (mem.canon || []).filter(r => r.expired == null && r.key && r.value)
      .map(r => ({ r, hit: canonHit(r) }))
      .sort((x, y) => y.hit - x.hit || (y.r.turn || 0) - (x.r.turn || 0)).slice(0, 10)
      .map(({ r }) => `(${r.scope || 'session'}${r.scopeName ? `: ${r.scopeName}` : ''}) ${r.key} = ${cleanStr(r.value, 100)}`);
    const canonDirective = canonLines.length ? MP.CANON_ON_FILE_DIRECTIVE : '';
    // 카드 본문은 바탕을 적을 때 필요하다 — 주요 인물의 바탕이 다 적혔으면 이름만 보낸다 (턴마다 수백 토큰 절약)
    // 「다시 쓰기」는 열두 턴 안에 그 인물이 다시 기록되지 않으면 접는다 (매 호출 카드 전문을 계속 보내지 않게 · 지금 바탕은 그대로 남아 있다)
    const T = mem.turns.length;
    for (const c of mem.cast) if (c.reread && T - (c.rereadAt ?? T) > 12) { delete c.reread; delete c.rereadAt; delete c.redo; }
    // 주연(페르소나 · 대화의 캐릭터)의 바탕이 선 뒤에야 카드 전문을 줄인다 — 첫 턴에 조연 둘이 먼저 열려도 플레이어 카드가 페르소나를 못 받고 굳지 않게 (서른 턴 넘게 카드가 안 열리는 주연은 기다리지 않는다)
    // 서른 턴 넘게 바탕이 안 적힌 카드는 더 기다리지 않는다 — 바탕을 안 적던 옛 판부터 이어 온 긴 대화 · 인물 추적을 끈 대화에서 매 호출 카드 본문 · 로어북이 계속 붙던 것 (「다시 쓰기」로 다시 부를 수 있다)
    const overdue = (c: CastCard) => T - (c.first || 0) > 30;
    const leadReady = (n: string) => { if (!n) return true; const k = ekey(n), c = mem.cast.find(x => ekey(x.name) === k || (x.aka || []).some(a => ekey(a) === k)); return c ? !!(c.core || c.locked || c.disabled) || overdue(c) : T > 30; };
    const rereading = mem.cast.some(c => c.reread && !c.disabled && !c.locked);
    const coreSettled = !rereading && (cfg.cast === false || (mem.cast.length >= 2 && mem.cast.filter(c => !c.disabled).slice(0, 4).every(c => c.core || c.locked || overdue(c))
      && leadReady(name1) && (!!hostCard || (chat.charIds || []).every(id => leadReady(S.get('chars', id)?.name || '')))));
    // 로어북을 넉넉히 싣는 것은 처음 열 턴 · 「다시 쓰기」 중에만 (카드 · 페르소나 본문은 바탕이 설 때까지 늘 통째로 보낸다 — 자르지 않는다)
    const fullRef = !coreSettled && (T < 10 || rereading);
    const refBlock = await this.buildReferenceBlock(chat, { lean: coreSettled, ai, full: fullRef, hay: `${userText}\n${assistantText}` });
    const tieContext = tieOn ? bondHints(mem, place()) : '';   // 이미 있는 잔향 · 약속된 말의 열쇠말
    const userPrompt = [
      clockLine,
      refBlock,
      pledgeLines.length ? `Open pledges on file:\n${pledgeLines.join('\n')}\n` : '',
      shelfLines.length ? `Earlier memories on file (for the shelf check — do not refile):\n${shelfLines.join('\n')}\n` : '',
      privLines.length ? `Private matters on file (who knows each — do not refile):\n${privLines.join('\n')}\n` : '',
      cueFillLines.length ? `Older memories needing recall cues (for CUE FILL only):\n${cueFillLines.join('\n')}\n` : '',
      castLine, hostLine, tieContext,
      narrated ? `Use the scene to determine speakers and witnesses. Message labels in this co-written story do not imply presence.${narratorNote}\n` : '',
      bondLines.length ? `Bonds on file (current stage — refile one only if this exchange moved it):\n${bondLines.join('\n')}\n` : '',
      canonLines.length ? `Canon on file ((scope) key = value):\n${canonLines.join('\n')}\n` : '',
      recent ? `Already shelved (do not refile) — recent turn digests:\n${recent}\n` : '',
      cutSet.size ? CUT_NOTE : '',
      ...(exchange.length ? [
        numbered ? `Shelve these ${units.length} numbered exchanges in order.` : `The exchange to shelve — ${exchange.length} messages in the order they were sent. File them together as ONE turn: one digest that covers the whole batch, and every memory, state or bond change that happened anywhere in it.`,
        ...exchange,
      ] : [
        'The exchange to shelve:',
        `<user name="${userLabel}">\n${userText.slice(0, roomFor(userText, REC_ROOM.user))}\n</user>`,
        `<assistant name="${charLabel}">\n${assistantText.slice(0, roomFor(assistantText, REC_ROOM.reply))}${cutSet.size ? CUT_MARK : ''}\n</assistant>`,
      ]),
      // 긴 원문을 읽고 나면 출력 언어 지시가 흐려진다 — 맨 끝에서 한 번 더 짚는다 (자동일 때는 생략)
      cfg.language && cfg.language !== 'auto' ? `\n(${this.languageDirective()})` : '',
    ].filter(Boolean).join('\n');
    let ext: Extraction | null = null, error = '', answered = false, ties: TiesRead | null = null;
    // 답의 꼴 도움말(예시 답 · 자주 하는 실수)은 형식을 틀린 적 있는 모델에게만 처음부터 붙인다 — 잘 지키는 모델에게는 순서와 확인 한 줄만. 이번에 읽지 못하면 다시 물을 때 덧붙인다
    const recConn = this.conn(chat, 'record'), helpMode = String(cfg.formatHelp || 'auto'), fullHelp = helpMode === 'always' || (helpMode !== 'off' && needsFormatHelp(recConn));
    const guardOpts = { ties: tieOn, checks: !!(pledgeLines.length || shelfLines.length || privLines.length), beats: (Number(cfg.sceneCards) || 0) > 0, extras: [...(cfg.milestones ? ['milestones'] : []), ...(cfg.items ? ['items'] : []), ...(cfg.misbeliefTracking === true ? ['misbeliefs'] : []), ...(cueFillLines.length ? ['cue_fill'] : [])], cueFill: cueFillLines.length > 0, full: fullHelp };
    const note: { replied?: boolean; cut?: boolean; slip?: boolean; help?: string; why?: string } = { help: fullHelp || helpMode === 'off' ? '' : formatHelp(guardOpts) };   // note.replied: 모델이 답은 했는가
    const batchGuide = numbered ? `\n\nFor this batch keep the four required fields above, using a short overall digest and total elapsed time. Immediately after "clock" add "digests": [{"n":1,"digest":"what happened in this exchange","weight":0.5,"time_passed":"0"}], one entry per exchange from 1 to ${units.length}. Include the source exchange number "n" on each memory. Use the final scene for status, cast, bonds and pledges. Keep different scenes and their witnesses separate.` : '';
    // 갑작스러운 인물 반전("전부 연기였다")은 그 답의 주장으로만 둔다 — 뒤에 새 장면이 따로 보여 줄 때까지 바탕 · 특성을 고치지 않는다
    const eventRule = '\nFor an event of importance 0.8 or higher only, optionally add "meaning" (one short line naming the person and what changed for them), "forWhom" (one of its entities), and "basis" (exact passage showing that consequence). Omit if inferred, speculative or more private than the event itself.';
    const claimsOpen = pendingClaims(mem, at < 0 ? mem.turns.length : at).slice(-8);
    const profileRule = tracking ? `\nFor cast, put any abrupt contradiction of the original profile in "reversal" as an attributed claim only. Do not rewrite traits or facts from it. Ordinary earned changes remain growth. Only if NEW on-page actions independently establish a listed claim, give "supports" (its id) and "proof" (exact new passage). Repeated assertions do not count. Unverified claims: ${JSON.stringify(claimsOpen)}` : '';
    const sysText = `${this.promptText('archivist')}${eventRule}${profileRule}${this.archivistTrackingDirective()}${dueDirective}${pledgeDirective}${shelfDirective}${cueFillDirective}${extraDirective}${canonDirective}${formatGuard(guardOpts)}${batchGuide}${this.langLine()}`;
    // 같은 답을 다시 만났을 때(스와이프로 앞선 답으로 돌아옴) — 그 답을 읽은 사서의 답을 그대로 다시 쓴다. 모델을 부르지 않는다.
    // 열쇠는 이 답의 자리와 사서가 읽은 글(이번 교환 · 지시문 · 사서 모델)뿐이다. 꼬리표([p1] · [m1] · [k1])는 그때 가리킨 기록으로 되살린다 — 이번에 고른 순서가 달라도 엇갈리지 않게
    const recKey = `${ai.id}:${hash(`${recConn?.model || ''}\u0000${sysText}\u0000${tieContext}\u0000${exchange.length ? exchange.join('\n') : `${userLabel}\u0001${userText}\u0001${charLabel}\u0001${assistantText}`}${cutSet.size ? CUT_MARK : ''}`)}`;
    const recShelf = (Array.isArray(mem.recCache) ? mem.recCache : []) as RecKept[], hit = force ? undefined : recShelf.find(c => c && c.k === recKey);
    if (hit) {
      pledgeTagMap.clear(); shelfTagMap.clear(); privTagMap.clear();
      for (const [tag, id] of Object.entries(hit.tags || {})) {
        if (tag[0] === 'p') { const l = mem.pledges.find(x => x.id === id); if (l) pledgeTagMap.set(tag, l); }
        else { const m = mem.memories.find(x => x.id === id); if (m) (tag[0] === 'k' ? privTagMap : shelfTagMap).set(tag, m); }
      }
      recShelf.splice(recShelf.indexOf(hit), 1); recShelf.unshift(hit);
    }
    let digests: RawRow[] = [];
    let rawParsed: Record<string, unknown> | null = null, clockGot: { day?: number; now?: string; rewind?: boolean } | null = null;
    try {   // 읽지 못한 답 · API 오류(순간 혼잡 · 속도 제한) 모두 간격을 두고 세 번까지 (callJson)
      let parsed: any = null;
      if (hit) { try { parsed = JSON.parse(hit.raw); note.replied = true; } catch { parsed = null; } }
      if (!parsed) parsed = await this.callJson(chat, sysText, userPrompt, cfg.responseTokens || MEMORY_DEFAULTS.responseTokens, signal, 'record', note);
      else this.logActivity('record', tr('memoria.engine.log.reused', { n: idx + 1 }));
      if (parsed && !hit) rawParsed = parsed;
      if (parsed) {
        answered = true;
        const data = canonRecord(parsed);
        ext = this.sanitizeExtraction(parsed, userText, assistantText);
        if (numbered && Array.isArray(data?.digests)) {
          const ordered = [...data.digests].sort((a, b) => Number(a?.n) - Number(b?.n));
          if (ordered.length === units.length && ordered.every((d, i) => Number(d?.n) === i + 1 && typeof d.digest === 'string' && d.digest.trim())) {
            digests = ordered;
            ext.turnSummary = clipStr(digests.at(-1)!.digest, 700);
            ext.importance = num01(digests.at(-1)!.weight, 0.4);
          }
        }
        // 번호가 불완전하면 전체 요약으로 호환하고, 그것도 없으면 기존의 묶음 나누기로 복구한다.
        if (numbered && !digests.length && !ext.turnSummary) { ext = null; note.replied = true; }
        if (tieOn) ties = readTies(data);
        if (hostCard && ext) stripHost(ext, hostCard);
      }
      if (parsed && note.cut) this.logActivity('record', tr('memoria.engine.log.cutAnswer', { n: idx + 1 }));   // 답이 출력 한도에서 잘렸다 — 끝까지 적힌 항목만 기록한다
      if (parsed && !hit && helpMode === 'auto' && !fullHelp && (note.slip || offFormat(parsed)) && noteFormatSlip(recConn)) this.logActivity('record', tr('memoria.engine.log.formatHelp', { model: recConn?.model || '?' }));
    } catch (e: any) { if (e.name === 'AbortError' || signal?.aborted) throw e; error = (!e?.cancelled && note.why) || e.message || String(e); if (e?.cancelled) this.logActivity('error', tr('memoria.engine.log.waitStopped', { n: idx + 1 })); }   // 그만 기다리기 — 이 기록은 실패로 남아 다음 기록 때 다시 적힌다
    if (ext && hit?.clock && !ext.clockDay) { ext.clockDay = hit.clock.day ? clockDayOf(hit.clock.day) : ext.clockDay; if (!ext.clockNow && hit.clock.now) ext.clockNow = hit.clock.now; if (hit.clock.rewind) ext.rewind = true; }
    // 며칠째인지는 꼭 받는다: 사서가 빠뜨렸으면 그것만 다시 묻는다 (짧은 호출 한 번)
    if (ext && cfg.storyClock !== false && !ext.clockDay) {
      try {
        const body = exchange.length ? exchange.join('\n') : `<user name="${userLabel}">\n${userText.slice(0, roomFor(userText, REC_ROOM.user))}\n</user>\n<assistant name="${charLabel}">\n${assistantText.slice(0, roomFor(assistantText, REC_ROOM.reply))}\n</assistant>`;
        const j = await this.callJson(chat, `${MP.CLOCK_ASK_PROMPT}${this.langLine()}`, `${clockLine}\nThe exchange:\n${body}`, 300, signal, 'record') as { day?: unknown; now?: unknown; rewind?: unknown } | null;
        if (j) { ext.clockDay = clockDayOf(j.day); if (!ext.clockNow) ext.clockNow = clipStr(j.now, 120); if (j.rewind === true) ext.rewind = true; clockGot = { ...(ext.clockDay ? { day: ext.clockDay } : {}), ...(ext.clockNow ? { now: ext.clockNow } : {}), ...(j.rewind === true ? { rewind: true } : {}) }; }
      } catch (e: any) { if (e.name === 'AbortError' || signal?.aborted) throw e; }
    }
    // 사서가 적은 며칠째가 장부보다 뒤면 그만큼 시간이 흐른 것이다 (time_passed 를 놓쳤어도 시계가 따라간다). 같은 날이면 하루 안쪽의 흐름만 남긴다
    // 흐른 시간은 몇 분 · 몇 시간이라고 적어 놓고 며칠째만 한 달 넘게 뛴 것은 받지 않는다 — 답에 박힌 날짜 표시의 해가 바뀌었거나 사서가 날을 잘못 센 것이다
    // (잠든 사이에 809일이 흐른 일이 있었다). 건너뛴 것이 맞다면 흐른 시간도 그만큼 적혀 온다
    // 이야기가 과거로 되돌아갔다(회귀 · 시간 되감기) — 이 턴부터 날을 다시 센다: 되돌아간 날이 1일째이고, 앞의 일은 지난 시간선이다
    const wentBackNow = !!ext?.rewind && cfg.storyClock !== false, dayBase = wentBackNow ? 1 : fileDay;
    if (ext && ext.clockDay) { const gap = ext.clockDay - dayBase; if (gap >= 30 && (ext.elapsedDays || 0) < 1) ext.clockDay = 0; else if (gap >= 1) ext.elapsedDays = Math.max(ext.elapsedDays || 0, gap); else { ext.clockDay = dayBase; ext.elapsedDays = Math.min(ext.elapsedDays || 0, 0.99); } }
    // 사서를 기다리는 동안 메시지가 바뀌었으면 낡은 결과를 버린다. 삭제 · 교체면 맞추기가 턴을 정리하므로 조용히 물러나고,
    // 내용만 바뀐 경우(편집 · 번역 같은 후처리)는 실패로 찍지 말고 새 내용으로 다시 기록한다
    if (!S.get('chats', chat.id) || (cache.get(chat.id) && cache.get(chat.id) !== mem)) return mem;
    if (!msgs.includes(ai)) { await this.save(mem); return mem; }
    let stale = false;
    const changed = parts0.some(([id, h]) => {
      const m = msgs[order.get(id)!];
      return !m || m.id !== id || mesHashOf(m) !== h;
    });
    if (mesHashOf(ai) !== h0 || changed) {
      if (retry > 0) { await this.save(mem); return this.commitOne(chat, msgs, ai, { signal, force, retry: retry - 1, includeHidden }); }
      stale = true; ext = null; error = tr('memoria.engine.turn.staleLong');   // 재기록도 어긋나면 색인 재시도 대상으로만 남긴다
    }
    // 묶음에 읽을 수 없는 답만 돌아왔다면(거절 · 잘림 · 형식 깨짐) 대개 그 안의 한 장면 탓이다. 묶음 전체를 실패로 남기지 않고 반으로 나눠 다시 적는다 —
    // 문제 장면이 든 쪽만 실패로 남고 나머지는 기록된다. 연결 자체가 안 될 때(답이 한 번도 오지 않음)는 나눠 봐야 호출만 늘므로 하지 않는다.
    // 앞쪽 절반의 마지막 답장을 먼저 기록하면 그 자리에 기록이 서고, 이 답장의 묶음은 저절로 그 뒤 절반이 된다
    if (!ext && !stale && note.replied && batch) {
      const replies = batch.filter(m => m.role === 'assistant'), mid = replies[Math.ceil(replies.length / 2) - 1];
      if (replies.length > 1 && mid && mid !== ai) {
        this.logActivity('defer', tr('memoria.engine.log.batchSplit', { from: msgs.indexOf(replies[0]) + 1, to: idx + 1 }));
        await this.save(mem);
        await this.commitOne(chat, msgs, mid, { signal, force, retry, includeHidden });
        if ((cache.get(chat.id) || mem) !== mem || !msgs.includes(ai) || !mem.turns.some(t => t.msgId === mid.id)) return mem;   // 앞쪽 절반이 자리를 잡지 못했으면(서고 · 대화가 바뀜) 물러난다 — 같은 묶음을 끝없이 되풀이하지 않게
        return this.commitOne(chat, msgs, ai, { signal, force, retry, includeHidden });
      }
    }
    syncSimpMode(mem, recent12);   // 사서를 기다리는 사이 다른 대화가 꼴을 바꿨을 수 있다 — 이 대화의 꼴로 다시
    const failed = !ext || (!ext.turnSummary && !ext.memories.length);
    if (!ext) this.logActivity('error', tr('memoria.engine.log.turnFailed', { why: stale ? tr('memoria.engine.turn.stale') : note.why || tr('memoria.engine.turn.unreadable') }));
    if (!ext) ext = { turnSummary: '', importance: 0.3, elapsedDays: 0, memories: [], worldRules: [], entityStates: [], locks: [], characters: [], milestones: [], items: [], bonds: [], settledPledges: [], settledHow: {}, settledSaid: {}, movedPledges: [], outdated: [] };   // 사서가 실패해도 원문 발췌 기억은 남긴다
    // 모든 답변의 번호와 요약이 확인될 때만 분리한다. 옛 형식·거절·오류는 기존 묶음 처리로 돌아간다.
    const split = !failed && !stale && numbered && digests.length === units.length;
    const starred = !!ai.memStar || (!split && !!batch?.some(m => m.memStar));   // 중요 장면으로 표시한 답변이 든 기록
    const turn: Turn = { msgId: ai.id, ...(!split && batch && batch.length > 1 ? { span: Math.max(1, batch.filter(m => m.role === 'assistant').length) } : {}), hash: mesHashOf(ai), ...(parts0.length ? { parts: parts0 } : {}), digest: ext.turnSummary, weight: ext.importance, ...(cfg.storyClock !== false && ext.clockDay ? { day: ext.clockDay } : {}), ...(cfg.storyClock !== false && ext.clockNow ? { now: ext.clockNow } : {}), ...(wentBackNow ? { rewind: true } : {}), days: cfg.storyClock !== false ? (ext.elapsedDays || 0) : 0, ...(ai.hidden && !ai.memHidden ? { hid: true } : {}), ...(starred ? { star: true } : {}), when: '', where: '', failed, error: failed ? (error || note.why || (answered ? tr('memoria.engine.turn.nothing') : tr('memoria.engine.turn.noAnswer'))) : '', ts: now() };
    at = mem.turns.findIndex(t => t.msgId === ai.id);   // 기다리는 사이 다른 턴이 지워졌을 수 있다 — 자리를 다시 잡는다
    const prevUndo = at >= 0 ? mem.turns[at].undo as Undo | undefined : undefined;   // 같은 답변을 다시 기록할 때는 처음 기록하기 전 모습을 지킨다
    if (at >= 0) mem.turns[at] = turn; else { at = place(); mem.turns.splice(at, 0, turn); if (at < mem.turns.length - 1) this.shiftTurns(mem, at, 1); }
    if (stale) { await this.save(mem); return mem; }
    const filed = [turn];
    if (split) {
      const partsOf = (unit: typeof units[number]): [string, string][] => unit.users.map(m => [m.id, mesHashOf(m)]);
      turn.parts = partsOf(units.at(-1)!);
      const elapsed = digests.map(d => cfg.storyClock !== false ? parseDurationDays(d.time_passed) : 0);
      const total = elapsed.reduce((sum, n) => sum + n, 0);
      turn.days = elapsed.at(-1)! + Math.max(0, (turn.days || 0) - total);
      const earlier = units.slice(0, -1).map((u, i): Turn => {
        const bar = this.messageStatusBars(u.ai).at(-1);
        return { msgId: u.ai.id, hash: mesHashOf(u.ai), parts: partsOf(u), digest: clipStr(digests[i].digest, 700),
          weight: num01(digests[i].weight, 0.4), when: bar?.when || '', where: bar?.place || '', days: elapsed[i], ts: now(),
          ...(u.ai.hidden && !u.ai.memHidden ? { hid: true } : {}), ...(cutSet.has(u.ai) ? { cut: true } : {}) };
      });
      // 중간 빈 구간을 채울 때도 기존 기록·장부의 인덱스를 같이 옮긴다.
      for (const tr of earlier) {
        mem.turns.splice(at, 0, tr);
        if (at < mem.turns.length - 2) this.shiftTurns(mem, at, 1);
        at++;
      }
      filed.unshift(...earlier);
    }
    // 사서의 답을 이 답 몫으로 간직한다 (같은 답으로 돌아오면 다시 쓴다) — 꼬리표가 가리킨 기록은 적용하기 전에 적어 둔다
    if (rawParsed) {
      const tags: Record<string, string> = {};
      for (const [t, l] of pledgeTagMap) tags[t] = l.id;
      for (const [t, m] of shelfTagMap) tags[t] = m.id;
      for (const [t, m] of privTagMap) tags[t] = m.id;
      let raw = ''; try { raw = JSON.stringify(rawParsed); } catch { raw = ''; }
      if (raw && raw.length <= REC_KEEP_CHARS) { const shelf = recShelf.filter(c => c && c.k !== recKey); shelf.unshift({ k: recKey, raw, tags, ...(clockGot ? { clock: clockGot } : {}), at: now() }); mem.recCache = shelf.slice(0, REC_KEEP); }
    }
    // 증거를 댈 교환들 — 장부가 보여 준 말을 답이 되풀이한 것은 새 기록으로 세지 않는다
    const sources: PairSource[] = split ? units.map((u, i) => ({ msg: u.ai, text: u.text, user: u.user, at: mem.turns.indexOf(filed[i]) })) : [{ msg: ai, text: assistantText, user: userText, at }];
    skipRepeatedEvidence(this, mem, sources, ext, ties);
    // 되돌리기 기록: 이 턴이 고치기 전의 인물 · 상태 · 설정 · 물건 · 관계를 적어 둔다 — 이 답변이 나중에 지워지거나 분기로 잘려 나가면 그 앞 모습 그대로 돌아간다
    const undoBefore = snapUndo(mem);
    // 원문 증거 기억(항상 남긴다) — 사서 없이도 회상할 수 있게. 요약 자리에는 턴 기록(없으면 첫 문장)만 넣고, 원문 발췌는 인용 칸에만 둔다.
    // 사서가 턴 기록에 원문을 그대로 복사해 온 경우(부분 문자열 일치)도 첫 문장으로 바꾼다
    // 원문과 번호가 다르면 직접 확인한 인용을 우선한다. 출처가 불명확한 기억에 목격자를 붙이지 않는다.
    const unitIndex = (m: ExtMemory): number => {
      if (!split) return multiReply ? -1 : 0;
      const n = Number(m.n) - 1, line = m.excerpt || m.said;
      if (line) {
        const matches = units.flatMap((u, i) => u.text.includes(line) || u.user.includes(line) ? [i] : []);
        if (matches.length === 1) return matches[0];
        if (matches.length && !matches.includes(n)) return -1;
      }
      return Number.isInteger(n) && units[n] ? n : -1;
    };
    // 아는 사람은 그 자리에 있었거나 이 교환에 이름이 나온 사람뿐이다 — 자리에 없던 인물을 "안다"고 적으면 그 인물이 모르는 비밀을 아는 것처럼 군다.
    // 장면 인물 목록(직전 장면 + 이번에 적힌 장면) · 이 교환의 화자들 · 원문으로 확인한다 (설정 guardSecrets)
    const exchangeText = `${userText}\n${assistantText}`;
    const sceneRow = mem.status.find(s => low(s.entity) === 'scene' && canonSlot(s.slot) === 'present'), presentNew = ext.entityStates.filter(st => low(st.entity) === 'scene' && canonSlot(st.slot) === 'present').map(st => st.value);
    const presentFresh = presentNew.length > 0 || (!!sceneRow && (sceneRow.turn ?? Infinity) <= at && at - (sceneRow.turn ?? -99) <= 3);
    const speakersNow = narrated ? [] : (split ? [...units.at(-1)!.users.map(nameOf), charLabel] : [userLabel, charLabel, ...(batch || []).map(nameOf)]).filter(n => n && !(hostCard && ekey(n) === ekey(hostCard))).map(n => this.canonName(mem, n));   // 무대 카드의 이름은 그 자리에 있던 사람이 아니다
    const presentNames = [...new Set([...(presentFresh ? (presentNew.length ? presentNew : [sceneRow?.value || '']) : []).flatMap(v => splitPresent(v)).map(n => this.canonName(mem, n)).filter(Boolean), ...speakersNow])];
    if (cfg.guardSecrets !== false && ext.memories.some(m => m.visibility !== 'public' && m.knowers?.length)) {
      const runLower = low(exchangeText);
      const presentKeys = new Set(presentNames.map(ekey));
      if (!narrated) for (const name of splitPresent(this.scene(mem).present || '')) presentKeys.add(ekey(this.canonName(mem, name)));
      const namesOf = (name: string) => { const card = mem.cast.find(c => ekey(c.name) === ekey(name) || (c.aka || []).some(x => ekey(x) === ekey(name))); return [name, ...(card ? [card.name, ...(card.aka || [])] : [])].map(n => low(n)).filter(n => n.length >= 2); };
      const witnessed = (name: string) => presentKeys.has(ekey(this.canonName(mem, name))) || namesOf(name).some(n => runLower.includes(n));
      let unwitnessed = 0;
      for (const m of ext.memories) {
        if (m.visibility === 'public' || !m.knowers?.length) continue;
        const source = unitIndex(m);
        const local = split && source >= 0 ? low(`${units[source].user}\n${units[source].text}`) : runLower;
        const kept = !split ? m.knowers.filter(witnessed) : m.knowers.filter(name =>
          (source === filed.length - 1 && presentKeys.has(ekey(this.canonName(mem, name)))) || namesOf(name).some(n => local.includes(n)));
        unwitnessed += m.knowers.length - kept.length;
        m.knowers = kept;
      }
      if (unwitnessed) this.logActivity('record', tr('memoria.engine.log.unwitnessed', { n: unwitnessed }));
    }
    // 근거 글귀 확인: "지금 사실"을 바꾸는 줄(상태)과 비밀 · 무거운 기억에 사서가 옮겨 적은 글귀가 원문에 없으면 그 줄을 버린다 — 지어낸 근거로 사실이 바뀌지 않게.
    // 글귀를 아예 적지 않은 줄은 확인하지 못한 채 받는다 (지시를 따르지 않는 모델에서 기록이 통째로 비지 않게)
    if (answered && evidenceOn) {
      const made = (said?: string) => !!said && !groundedIn(said, exchangeText), before = ext.entityStates.length + ext.memories.length;
      ext.entityStates = ext.entityStates.filter(st => low(st.entity) === 'scene' || !made(st.said));
      ext.memories = ext.memories.filter(m => !((m.visibility === 'secret' || m.importance >= 0.8) && made(m.said)));
      const dropped = before - ext.entityStates.length - ext.memories.length;
      if (dropped) this.logActivity('record', tr('memoria.engine.log.unproven', { n: dropped }));
    }
    if (answered && ext.offPresent) this.logActivity('record', tr('memoria.engine.log.offPresent', { n: ext.offPresent }));
    // ── 그 자리에 누가 있었나 · 누가 한 말인가 (모델 호출 없음) ──
    // 장면 인물 목록이 방금 적혔거나 몇 턴 안에 적힌 것일 때만 "있었다 · 없었다"를 따진다 — 묵은 목록으로 없던 사람을 만들지 않는다
    const hereKeys = new Set(presentNames.map(ekey)), exLower = low(exchangeText);
    const wasHere = (name: string) => { const c = this.canonName(mem, name); return hereKeys.has(ekey(c)) || (String(name).length >= 2 && exLower.includes(low(name))) || (c.length >= 2 && exLower.includes(low(c))); };
    if (presentFresh && presentNames.length) turn.present = presentNames.slice(0, 16);
    const people: AddressPerson[] = mem.cast.filter(c => !c.disabled).map(c => ({ name: c.name, forms: c.aka || [] }));
    for (const n of speakersNow) if (n && !people.some(p => ekey(p.name) === ekey(n))) people.push({ name: n, forms: [] });
    const coveredMsgs = (batch || [userMes, ai]).filter((m): m is Msg => !!m && !this.isSideMessage(m)), soloChat = (chat.charIds || []).length <= 1 && !hostCard;
    const knownPerson = (n?: string | null) => { if (!n) return ''; const c = this.canonName(mem, n); return people.some(p => ekey(p.name) === ekey(c)) ? c : ''; };
    // 소설 모드에서는 글쓴이가 서술자다 — 글에 누가 말했는지 적히지 않은 대사를 카드 주인의 말로 치지 않는다 (사서가 적은 이름을 쓴다)
    // 인용한 말을 한 사람 · 들은 사람: 원문에서 규칙으로 가린 것이 먼저, 규칙이 못 가리면 사서가 적은 이름(서고에 있는 사람일 때만)
    const whoSaid = (quote: string | null, by0?: string | null, to0?: string | null, messages = coveredMsgs) => {
      if (!quote) return { by: '', to: '' };
      let r = { by: '', to: '', found: false };
      for (const m of messages) { r = attributeQuote(visibleProse(msgText(m)), quote, { author: narrated || (hostCard && m.role !== 'user') ? '' : this.canonName(mem, nameOf(m)), people, partner: soloChat && !narrated ? this.canonName(mem, m.role === 'user' ? charLabel : userLabel) : '' }); if (r.found) break; }
      const by = r.by || knownPerson(by0), to = r.to || knownPerson(to0);
      return { by, to: to && ekey(to) !== ekey(by) ? to : '' };
    };
    if (ext.place) turn.place = ext.place; else delete turn.place;
    if (ext.beats?.length) {
      turn.beats = ext.beats.map(b => { const s = whoSaid(b.quote, b.by, b.to), w = [...new Set(b.with.map(n => this.canonName(mem, n)).filter(Boolean))]; return { text: b.text, ...(b.major ? { major: true } : {}), ...(w.length ? { with: w } : {}), ...(b.quote ? { q: b.quote } : {}), ...(s.by ? { by: s.by } : {}), ...(s.to ? { to: s.to } : {}) } as Beat; });
    }
    // 사서가 이 턴의 줄거리를 공개 기억으로 이미 적었으면(글이 꽤 겹치면) 턴 기록으로 만든 기억을 따로 쌓지 않는다 — 같은 일이 두 겹으로 저장됐다 (턴 기록 자체는 그대로 남는다)
    // 하나하나와만 견주면, 사서가 그 턴을 기억 여럿으로 나눠 적었을 때 어느 것과도 덜 닮아 턴 기록이 한 겹 더 쌓인다 — 공개 기억을 모은 글이 턴 기록의 절반을 덮으면 그것으로 친다
    const cueCtx = this.cueCtx(chat, mem, msgs);
    const rows: { m: ExtMemory; source: number }[] = [];
    const groups = filed.map(() => [] as ExtMemory[]);
    for (const m of ext.memories) {
      const source = unitIndex(m);
      groups[source < 0 ? filed.length - 1 : source].push(m);
      rows.push({ m, source });
    }
    for (const [i, entry] of filed.entries()) {
      const mine = groups[i], reply = split ? units[i].text : assistantText, user = split ? units[i].user : userText;
      for (const [m, cues] of assignTurnCues(mine, { user, reply }, cueCtx)) if (cues.length) m.cues = cues;
      const rawEpisode = cleanStr(reply, 240);
      if (entry.digest && entry.digest.length > 120 && cleanStr(reply, 100000).includes(entry.digest)) entry.digest = firstSentence(reply);
      const summary = entry.digest || firstSentence(reply);
      const publicRows = mine.filter(x => x.visibility === 'public');
      if (publicRows.some(x => nearText(summary, x.summary) >= 0.4) ||
          (publicRows.length >= 2 && nearText(summary, publicRows.map(x => x.summary).join(' ')) >= 0.5) ||
          ext.memories.some(x => x.visibility !== 'public' && x.kind !== 'impression' && nearText(summary, x.summary) >= 0.45)) continue;
      rows.push({ source: i, m: { kind: 'event', summary, excerpt: rawEpisode === summary ? null : rawEpisode,
        importance: Math.max(0.25, (entry.weight ?? 0.4) - 0.1), entities: narrated || hostCard ? [] : [split ? nameOf(units[i].ai) : charLabel],
        tags: ['episode_raw'], visibility: 'public', owner: null } });
    }
    for (const { m, source } of rows) {
      const origin = filed[source] || turn, unit = split && units[source];
      const sourceTurn = source < 0 ? at : at - filed.length + 1 + source;
      const visibility = m.visibility || 'public';
      mem.memories.push({ id: uid(), turn: sourceTurn, msgId: origin.msgId, kind: m.kind, summary: m.summary, quote: m.excerpt || '', importance: m.importance, entities: [...new Set((m.entities || []).map(e => this.canonName(mem, e)).filter(Boolean))], tags: m.tags || [], hints: m.hints || [], cueRev: 1, ...eventMeaning(m), ...(m.lasting ? { lasting: true } : {}), ...(m.aspect ? { aspect: m.aspect } : {}),
        // 사서가 "이 기억을 잇는다"고 짚은 옛 기억들 — 낱말이 안 겹쳐도 함께 떠올리는 데 쓴다
        ...((ids => ids.length ? { links: [...new Set(ids)] } : {})((m.follows || []).map(tag => shelfTagMap.get(tag)?.id).filter((x): x is string => !!x))),
        ...(m.cues?.length ? { cues: m.cues } : {}),
        visibility, owner: (m.owner && this.ownersIn(mem, m.owner)[0]) || m.owner || '', knowers: visibility === 'public' ? [] : [...new Set([...(m.owner ? this.ownersIn(mem, m.owner).slice(1) : []), ...(m.knowers || []).map(e => this.canonName(mem, e))])].slice(0, 6), pinned: false, disabled: false, manual: false, trigger: '', ts: now() });
      // 덧붙는 칸 — 있을 때만 적는다 (옛 기록과 같은 꼴을 지킨다)
      const row = mem.memories[mem.memories.length - 1], said = (m.tags || []).includes('episode_raw') ? { by: '', to: '' } : whoSaid(m.excerpt, m.by, m.to, unit ? [...unit.users, unit.ai] : coveredMsgs);
      if (said.by) row.by = said.by; if (said.to) row.to = said.to;
      if (m.when) row.when = m.when;   // 회상 · 꿈 · 전해 들은 이야기 — 장부에 "그때 일"로 실린다
      if (m.closed && timeRoles && !['promise', 'goal', 'secret', 'preference', 'fact'].includes(row.kind)) row.closed = true;   // 매듭지은 일 — 장부에 "지난 일"로만 실린다
      // 본문에 모른다고 나온 사람 · 일부러 숨기는 상대 — 기록할 때의 근거로만 (장면에 누가 있는지 짐작하지 않는다). 서고에 있거나 이번 원문에 나온 사람만, 아는 사람과 겹치지 않게
      if (visibility !== 'public' && guard && (m.unaware?.length || m.keepFrom?.length)) {
        const known = new Set([row.owner, ...(row.knowers || [])].filter(Boolean).map(n => ekey(n!)));
        const real = (n: string) => !!n && !known.has(ekey(n)) && (mem.cast.some(c => ekey(c.name) === ekey(n)) || wasHere(n));
        const names = (xs?: string[]) => [...new Set((xs || []).map(e => this.canonName(mem, e)).filter(real))];
        const un = names(m.unaware), kf = names(m.keepFrom); if (un.length) row.unaware = un; if (kf.length) row.keepFrom = kf;
      }
      if (visibility !== 'public' && guard) { const known = new Set([row.owner, ...(row.knowers || [])].filter(Boolean).map(n => ekey(n!))), g = [...new Set((m.guessers || []).map(e => this.canonName(mem, e)).filter(n => n && wasHere(n) && !known.has(ekey(n))))]; if (g.length) row.guessers = g; }
      const dim = (m.dim || []).map(d => ({ ...d, who: this.canonName(mem, d.who) })).filter(d => d.who && wasHere(d.who)); if (dim.length) row.dim = dim;
      // 공개된 사건을 본 사람들 — 나중에 그 자리에 없던 사람이 장면에 있으면 이름으로 짚는다
      if (visibility === 'public' && m.kind === 'event' && presentFresh && presentNames.length >= 2 && source === filed.length - 1 && (!multiReply || split)) {
        row.witnesses = narrated ? presentNames.slice(0, 16) : [...new Set([...presentNames, ...(row.entities || [])])].slice(0, 16);
      }
    }
    // 오해 · 착각 기록 (선택 기능 misbeliefTracking): 원문 근거가 맞고, 내 페르소나가 아닌 인물의 분명한 착각만 중복 없이 적는다
    if (answered && cfg.misbeliefTracking === true && ext.misbeliefs?.length) {
      const meKey0 = ekey(this.canonName(mem, persona?.name || userLabel));
      for (const mb of ext.misbeliefs) {
        const holder = this.canonName(mem, mb.who);
        if (!holder || (meKey0 && ekey(holder) === meKey0)) continue;
        if (evidenceOn && mb.said && !groundedIn(mb.said, exchangeText)) continue;
        const dup = mem.memories.some(x => x.misbelief && !x.retired && !x.disabled && ekey(x.owner || '') === ekey(holder) && overlap(x.summary, mb.believes) >= 0.55);
        if (dup) continue;
        const about = mb.about ? this.canonName(mem, mb.about) : '';
        const ents = [...new Set([holder, about].filter(Boolean))];
        mem.memories.push({ id: uid(), turn: at, msgId: ai.id, kind: 'impression', summary: mb.believes, quote: '', importance: 0.72, entities: ents, tags: ['misbelief'], hints: about && ekey(about) !== ekey(holder) ? [about] : [], visibility: 'private', owner: holder, knowers: [], misbelief: true, ...(mb.truth ? { truth: mb.truth } : {}), pinned: false, disabled: false, manual: false, trigger: '', ts: now() });
      }
    }
    // 옛 비밀을 이번에 알게 된 사람 — 원문에서 옮긴 글귀가 있고 그 자리에 있던 사람일 때만 (손으로 고친 기억은 건드리지 않는다)
    let learnedNow = 0;
    for (const o of ext.learned || []) {
      const m = privTagMap.get(o.tag), who = this.canonName(mem, o.who); if (!m || m.knowLock || !who || !mem.memories.includes(m) || !wasHere(who) || !groundedIn(o.said, exchangeText)) continue;
      const has = (xs?: string[]) => (xs || []).some(n => ekey(n) === ekey(who));
      if (ekey(m.owner || '') === ekey(who) || has(m.knowers) || (o.guess && has(m.guessers))) continue;
      const wasGuess = has(m.guessers);
      if (o.guess) m.guessers = [...(m.guessers || []), who];
      else { m.knowers = [...(m.knowers || []), who]; if (wasGuess) m.guessers = (m.guessers || []).filter(n => ekey(n) !== ekey(who)); }
      m.learned = [...(m.learned || []), { who, msgId: ai.id, ...(o.guess ? { guess: true } : {}), ...(wasGuess ? { wasGuess: true } : {}) }]; learnedNow++;
    }
    if (learnedNow) this.logActivity('record', tr('memoria.engine.log.learned', { n: learnedNow }));
    if (answered) for (const l of openPledges) l.checkedTurn = at;
    // 살펴본 오해에도 차례를 적는다 — 적지 않으면 한 사람의 오해가 넷을 넘을 때 늘 같은 넷만 올라가고 나머지는 영영 점검받지 못한다
    if (answered) for (const m of shelfTagMap.values()) if (m.misbelief && !m.retired) m.checkedTurn = at;
    if (split) for (const u of units.slice(0, -1)) if (u.ai.memStar) this.starTurn(mem, u.ai.id, true);
    if (starred) this.starTurn(mem, ai.id, true);
    // 숫자 검수: 상태 · 캐논은 "지금 값"으로 계속 실리는 자리라, 지어낸 숫자가 들어가면 그 뒤로 사실 행세를 한다.
    // 값에 든 숫자(두 자리 이상)가 이번 원문 · 참고 자료 · 그 칸의 이전 값 어디에도 없으면 적지 않는다 (이전 값이 그대로 남는다).
    // 장면의 날짜 · 시각은 예외다 — "12일째"처럼 흐른 시간을 더해 적는 것이 정상이다
    if (answered) {
      const base = `${userText}\n${assistantText}\n${refBlock}\n${recent}`, invented = (value: string, prior?: string) => ungroundedFigures(value, `${base}\n${prior || ''}`).length > 0;
      const before = ext.worldRules.length + ext.entityStates.length;
      ext.worldRules = ext.worldRules.filter(r => !invented(r.value, mem.canon.find(x => x.scope === r.scope && (x.scopeName || '') === (r.scopeName || '') && x.key === r.key)?.value));
      ext.entityStates = ext.entityStates.filter(s => low(s.entity) === 'scene' || !invented(s.value, mem.status.find(x => ekey(x.entity) === ekey(this.canonName(mem, s.entity)) && canonSlot(x.slot) === canonSlot(s.slot))?.value));
      const dropped = before - ext.worldRules.length - ext.entityStates.length;
      if (dropped) this.logActivity('record', tr('memoria.engine.log.figuresDropped', { n: dropped }));
    }
    for (const r of ext.worldRules) this.upsertWorldRule(mem, r, at, ai.id);
    for (const s of ext.entityStates) this.upsertEntityState(mem, s, at, ai.id);
    for (const l of ext.locks) this.upsertLock(mem, askDue ? l : { ...l, dueIn: 0 }, at, ai.id);
    // 이번에 적히거나 고쳐진 서약에도 채팅 말 단서를 단다 (요약 언어가 채팅과 다를 때만) — 장면과 견줄 때 쓴다
    for (const l of mem.pledges) if (l.turn === at && l.cueSum !== l.summary) lockCues(l, { user: userText, reply: assistantText }, cueCtx);
    // 이 턴이 끝난 시점의 작중 시간 · 장소를 턴에 찍어 둔다 — 요약이 "언제 · 어디서"를 지어내지 않고 받아 적게.
    // 답변에 상태창이 있으면 그쪽이 더 정확하다 (모델이 적은 그대로)
    const sceneAt = this.scene(mem), ownBar = this.messageStatusBars(ai).slice(-1)[0];
    turn.when = ownBar?.when || joinWhen([sceneAt.date, sceneAt.time]) || '';
    turn.where = ownBar?.place || sceneAt.location || '';
    // 달력 날짜가 적혀 있으면 턴에 찍어 둔다 — 날 세기 · D-day 가 실제 날짜로 센다 (연도 없는 날짜는 앞 턴의 해를 잇는다)
    if (cfg.storyDates !== false) {
      const prevDate = [...mem.turns.slice(0, at)].reverse().find(t => t.date)?.date || '';
      let d = parseStoryDate(turn.when, prevDate);
      // 한 시간도 안 흘렀는데 날짜만 한 달 넘게 뛰었으면 그 날짜는 찍지 않는다 (답에 박힌 날짜 표시가 흔들린 것 — 날 세기가 그 날짜를 따라가지 않게)
      if (d && prevDate && !turn.rewind && (turn.days || 0) < 1 && Math.abs(Date.parse(d) - Date.parse(prevDate)) >= 30 * 864e5) d = '';
      if (d) turn.date = d;
    }
    // 사서가 해소됐다고 판정한 서약 (스와이프 때 되돌릴 수 있게 턴을 적어 둔다). 직접 적은 서약은 사서가 닫지 못한다 — "해소된 듯" 의견만 붙인다
    // 근거 확인: 장면에서 옮긴 글귀가 원문에 실제로 있고, 판정이 말끝을 흐리지 않을 때만 닫는다. 모자라면 닫지 않고 "해소된 듯" 의견과 경위만 붙인다 — 사용자가 ✔로 확정한다
    let unsure = 0;
    for (const tag of ext.settledPledges || []) {
      const lock = pledgeTagMap.get(tag); if (!lock || lock.status !== 'active') continue;
      const how = ext.settledHow?.[tag] || '', end = ext.settledOutcome?.[tag] || null, grounded = groundedIn(ext.settledSaid?.[tag], exchangeText) && !soundsHedged(how);
      if (lock.manual || !grounded) { lock.suggestResolved = true; lock.suggestTurn = at; lock.suggestBy = ai.id; if (how) lock.suggestHow = how; if (end) lock.suggestOutcome = end; if (!lock.manual) unsure++; }
      else { lock.status = 'resolved'; lock.resolvedTurn = at; lock.resolvedBy = ai.id; lock.resolution = how || null; if (end) lock.outcome = end; else delete lock.outcome; }   // 어떻게 풀렸는지 · 지켰는지 어겼는지 (복선 회수의 기록)
    }
    if (unsure) this.logActivity('record', tr('memoria.engine.log.unsure', { n: unsure }));
    // 진전: 닫히지 않았지만 움직인 떡밥에 "지금" 한 줄을 붙인다 (처음 문구는 그대로 둔다). 이번에 정해진 기한도 여기서 받는다
    for (const mv of ext.movedPledges || []) {
      const lock = pledgeTagMap.get(mv.tag); if (!lock || lock.status !== 'active') continue;
      if (mv.now && lock.latest?.text !== mv.now) lock.latest = { text: mv.now, turn: at, msgId: ai.id, was: lock.latest || null };
      if (askDue && mv.dueIn > 0) lock.due = { turn: at, in: mv.dueIn, msgId: ai.id, was: lock.due || null };
    }
    // 사서가 "더는 맞지 않는다"고 본 옛 기억을 물린다 — 지우지 않는다: 평소 회상에서만 빠지고, 그 일을 직접 꺼내거나 옛일을 되짚을 때는 "지금은 이렇다"는 꼬리표와 함께 다시 나온다
    let retiredNow = 0, heldBack = 0;
    for (const o of ext.outdated || []) {
      const m = shelfTagMap.get(o.tag); if (!m || m.retired || !mem.memories.includes(m)) continue;
      if (!groundedIn(o.said, exchangeText) || soundsHedged(o.now)) { heldBack++; continue; }   // 원문에서 옮긴 글귀가 없거나 말끝을 흐린 판정이면 물리지 않는다
      m.retired = { turn: at, now: o.now, msgId: ai.id }; retiredNow++;
    }
    if (retiredNow) this.logActivity('record', tr('memoria.engine.log.retired', { n: retiredNow }));
    if (heldBack && !hit) this.logActivity('record', tr('memoria.engine.log.heldBack', { n: heldBack }));
    // 옛 기억에 받은 단서를 붙인다. 앞선 답을 다시 쓸 때(스와이프로 돌아옴)는 받지 않는다 — 그 답의 [c1]은 그때 보여 준 다른 기억을 가리킨다
    let cueFilled = 0;
    for (const o of hit ? [] : ext.cueFill || []) {
      const m = cueFillMap.get(o.tag); if (!m || m.cueRev || !mem.memories.includes(m)) continue;
      const names = new Set((m.entities || []).map(e => low(e)));
      m.hints = [...new Set([...(m.hints || []), ...o.hints.filter(h => !names.has(low(h)))])].slice(0, 8);
      if (o.lasting) m.lasting = true; if (o.aspect) m.aspect = o.aspect;
      m.cueRev = 1; delete m.av; delete m.acv; delete m.avm;   // 의미 임베딩은 다음 정리 때 새 글로 다시 잡는다
      cueFilled++;
    }
    if (!hit) for (const m of cueFillMap.values()) if (!m.cueRev) m.cueAsk = (m.cueAsk || 0) + 1;   // 답에서 빠진 기억: 두 번까지만 다시 얹는다
    if (cueFilled) this.logActivity('update', tr('memoria.engine.log.cueFilled', { n: cueFilled, left: mem.memories.filter(wantsCues).length }));
    for (const b of ext.bonds || []) this.upsertBond(mem, b, at, { msgId: ai.id });
    if (ties) applyTies(this, mem, ties, at, ai.id, hostCard);   // 인연 읽기 · 전환점 (같은 호출에 함께 받은 것)
    if (answered && tieOn) turn[TIE_MARK] = true; if (split ? cutSet.has(ai) : cutSet.size) turn.cut = true;
    if (tracking) {
      const namesSig = () => mem.cast.map(c => `${c.id}:${c.name}:${(c.aka || []).join(',')}`).join('|'), namesBefore = namesSig();
      delete turn.claims; const claimsNow = pendingClaims(mem, at);
      for (const c of ext.characters || []) this.upsertCast(mem, checkProfile(turn, c, assistantText, claimsNow), at, ai.id);
      // 이름이 밝혀지거나 별칭이 붙었으면 (사서는 카드를 맨 뒤에 적는다) 이번 턴에 옛 이름으로 적힌 상태 · 기억 · 관계선도 바로 접는다 — 다음 정리 전까지 둘로 갈려 있지 않게
      if (namesSig() !== namesBefore) { try { this.foldAliases(mem); } catch (e) { console.warn('[장기기억] 이름 접기 실패', e); } }
      // 사이마다 말씨 — 사서가 고른 한 줄이 아니라, 이 기록이 덮은 답 하나하나의 대사에서 직접 센다 (내 말은 세지 않는다)
      try {
        const said: SpeechRow[] = [], partner = soloChat && !narrated ? this.canonName(mem, userLabel) : '';
        for (const m of batch ? batch.filter(x => x.role === 'assistant') : [ai]) {
          const text = seen(m); if (!text) continue;
          for (const r of speechRegistersIn(text, { author: narrated || hostCard ? '' : this.canonName(mem, nameOf(m)), people, partner })) said.push({ key: m.id, ...r });
        }
        this.noteSpeechBetween(mem, said, at, ai.id);
      } catch (e) { console.debug('[장기기억] 말씨 세기 실패', e); }
    }
    if (cfg.milestones) for (const e of ext.milestones || []) this.upsertMilestone(mem, e, at, ai.id);
    if (cfg.items) for (const it of ext.items || []) this.upsertItem(mem, it, at, ai.id);
    if (ties?.notes.length && answered) recordBondNotes(this, mem, ties.notes, sources);   // 두 사람 사이에만 남는 것 (물건까지 적은 뒤에 본다)
    // 떡밥 언급 추적: 이번에 적은 턴 기록과 기억을 떡밥과 견주어, 언급된 떡밥은 "마지막으로 본 턴"을 적고 잠든 것은 깨운다 (모델 호출 없음)
    if (answered) {
      const told = [...filed.map(t => t.digest), ...ext.memories.map(m => m.summary)].filter(Boolean).join('\n');
      const { woke } = noteThreadSightings(mem.pledges, told, at, ai.id);
      if (woke) this.logActivity('record', tr('memoria.engine.log.woke', { n: woke }));
    }
    syncDaysToDates(mem.turns); mem.clockDays = clockTotal(mem.turns);
    this.prune(mem);
    const undo = mergeUndo(diffUndo(undoBefore, mem), prevUndo); if (undo) turn.undo = undo; else delete turn.undo;
    trimUndo(mem);
    if (!turn.failed) this.logActivity('record', tr('memoria.engine.log.recorded', { n: at + 1, count: rows.length }));
    await this.save(mem);
    if (!failed) await this.embedMemories(chat, mem, { signal }).catch(e => console.warn('[장기기억] 임베딩', e));
    await this.waitForChatIdle('요약·서고 정리');   // 요약 · 정리는 급하지 않다 — 그사이 새 답변을 생성하기 시작했으면 끝난 뒤에 한다
    await this.housekeeping(chat, mem, signal, msgs, { deferGapFill });
    const slept = this.sleepStaleThreads(mem), hushed = this.sleepStaleSecrets(mem);
    if (slept) this.logActivity('summary', tr('memoria.engine.log.slept', { n: slept }));
    if (hushed) this.logActivity('summary', tr('memoria.engine.log.sleptSecrets', { n: hushed }));
    if (slept || hushed) await this.save(mem);
    return mem;
  },
  commitTurn(chat, msgs, ai, opts) { return this.commitOne(chat, msgs, ai, opts); },
  /** 이 메시지를 담은 기록 턴 — 그 답변의 기록이거나, 묶음 기록이면 그 메시지를 함께 덮은 기록 (없으면 null) */
  turnOfMsg(mem, msgId) { return mem.turns.find(t => t.msgId === msgId) || mem.turns.find(t => Array.isArray(t.parts) && (t.parts as [string, string][]).some(p => p?.[0] === msgId)) || null; },
  /**
   * 중요 장면 표시를 기록에 반영한다 (모델 호출 없음). 켜면 그 턴의 무게를 전환점 수준으로 올려 요약이 빠뜨리지 않게 하고(★ 턴은 요약 검수가 챙긴다),
   * 그 턴에서 나온 기억의 중요도를 올려 정리에서 지킨다. 끄면 표시만 걷는다 (올린 값은 사서가 다시 기록할 때 새로 매겨진다). 반환: 손댄 기억 수
   */
  starTurn(mem, msgId, on) {
    const t = this.turnOfMsg(mem, msgId); if (!t) return 0; let n = 0;
    if (on) { t.star = true; t.weight = Math.max(Number(t.weight) || 0, 0.8); } else delete t.star;
    for (const m of mem.memories) {
      if (m.msgId !== t.msgId || m.manual) continue; n++;
      if (on) { m.star = true; if (!(m.tags || []).includes('episode_raw')) m.importance = Math.max(Number(m.importance) || 0, 0.75); } else delete m.star;
    }
    return n;
  },
  /**
   * #keep 번 메시지까지만 기록을 남긴다 — 그 뒤 답변에서 나온 기록(턴 · 기억 · 요약)을 걷어 내고, 그 답변들이 고친 인물 · 상태 · 설정 · 관계는 그 앞 모습으로 되돌린다.
   * 대화 메시지는 그대로 둔다: 걷어 낸 구간은 "아직 기록 전"이 되어 자동 기록이나 색인이 새로 기록한다 (기록이 잘못 쌓인 구간을 다시 적게 할 때 쓴다). 저장 · 복구 지점은 부른 쪽이. 반환: 걷어 낸 턴 수
   */
  cutAfter(mem, msgs, keep) {
    const n = Math.max(0, Math.min(msgs.length, Math.round(Number(keep) || 0))), before = mem.turns.length, order = new Map(msgs.map((m, i) => [m.id, i]));
    // 잘린 메시지에 걸친 대목 — 직접 적은 기억이지만 그 일이 없던 일이 됐다 (기록된 턴이 없어 아래에서 그냥 돌아갈 때도 걷는다)
    mem.memories = mem.memories.filter(m => !(m.span && (order.get(m.span.to) ?? Infinity) >= n));
    if (!mem.turns.some(t => !order.has(t.msgId) || order.get(t.msgId)! >= n)) return 0;
    this.reconcile(mem, msgs.slice(0, n));
    return before - mem.turns.length;
  },
  /** 오래 손대지 않은 떡밥을 잠재운다 (지우지 않는다 — 서고에 남고, 다시 언급되면 깨어난다). 직접 적은 것과 최우선(P1)은 건드리지 않는다. 반환: 잠재운 수 */
  sleepStaleThreads(this: MemoryApi, mem, after = Number(this.cfg().threadSleepTurns) || 0) {
    if (!(after > 0)) return 0;
    const turnNow = mem.turns.length - 1, daysSince = threadDaysSince(mem.turns, this.cfg().storyClock !== false ? this.storyAges(mem) : null); let slept = 0;
    for (const l of mem.pledges || []) {
      if (l.status !== 'active' || l.manual || !THREAD_KINDS.includes(l.kind)) continue;
      // 이야기 속으로 한 달 반 넘게 아무도 건드리지 않은 떡밥은 턴 수와 상관없이 재운다 (최우선도 — 다시 언급되면 깨어난다). 건너뛴 직후 몇 턴은 기다린다
      const old = !!daysSince && daysSince(l) >= 45 && turnNow - threadTouched(l) >= 6;
      if (!old && ((l.priority ?? 2) <= 1 || turnNow - threadTouched(l) < after)) continue;   // 다시 적힌 때 · 언급된 때 · "지금"이 바뀐 때 가운데 가장 늦은 것부터 센다
      l.status = 'dormant'; l.sleptTurn = turnNow; slept++;
    }
    return slept;
  },
  /**
   * 아주 오래 아무도 건드리지 않은 비밀 · 정보 격차를 잠재운다 (지우지 않는다 — 다시 언급되면 깨어나고, 세계 탭에서 깨울 수 있다).
   * 비밀은 떡밥과 달리 저절로 닫히지 않아, 그 비밀이 걸린 대목이 오래전에 끝났어도 "지켜야 할 것"으로 매 턴 실렸다 — 모델이 끝난 비밀을 지금 일처럼 꺼낸다.
   * 조용히 지켜지는 비밀도 있으므로 떡밥보다 훨씬 오래(2.5배, 적어도 150) 기다린다 — 기록 수가 아니라 그사이 답변 수로 센다 (묶어 기록하면 기록 하나가 답변 여러 개다). 직접 적은 것과 최우선(P1)은 건드리지 않는다.
   * 잠재우기 전에 그사이의 턴 기록 · 기억을 한 번 훑는다 — 이야기에서 계속 오간 비밀이면 "본 턴"만 적고 그대로 둔다 (비밀의 언급을 적어 두지 않던 옛 서고에서도 맞게 가린다). 반환: 잠재운 수
   */
  sleepStaleSecrets(this: MemoryApi, mem, after = Math.max(150, Math.round((Number(this.cfg().threadSleepTurns) || 0) * 2.5))) {
    if (!(Number(this.cfg().threadSleepTurns) > 0) || !(after > 0)) return 0;   // 떡밥 잠재우기를 꺼 두었으면 비밀도 잠재우지 않는다
    const turnNow = mem.turns.length - 1; let slept = 0;
    for (const l of mem.pledges || []) {
      if (l.status !== 'active' || l.manual || !SECRET_KINDS.includes(normLockKind(l.kind)) || (l.priority ?? 2) <= 1) continue;
      const since = threadTouched(l); if (repliesOf(mem.turns, since + 1) < after) continue;
      const text = `${l.summary} ${l.latest?.text || ''}`; let seen = -1;
      for (let i = turnNow; i > since && seen < 0; i--) if (mentionsThread(text, mem.turns[i]?.digest)) seen = i;
      seen = mem.memories.reduce((a, m) => (m.turn != null && m.turn > Math.max(a, since) && m.turn <= turnNow && !m.manual && mentionsThread(text, m.summary) ? m.turn : a), seen);
      if (seen >= 0) { l.seenPrev = l.seenTurn ?? null; l.seenTurn = seen; l.seenBy = ''; if (repliesOf(mem.turns, seen + 1) < after) continue; }
      l.status = 'dormant'; l.sleptTurn = turnNow; slept++;
    }
    return slept;
  },

  // ── 서가별 넣기 ──
  upsertWorldRule(mem, rule, turn, msgId = '') {
    const idx = mem.canon.findIndex(r => r.scope === rule.scope && (r.scopeName || '') === (rule.scopeName || '') && r.key === rule.key);
    if (idx < 0) {
      // 열쇠 이름만 다르게 붙여 같은 설정을 또 적은 것 — 값이 거의 같은 살아 있는 줄이 있으면 그 줄을 다시 확인한 것으로 친다 (같은 설정이 여러 줄로 쌓여 옛 핵심 설정을 밀어내지 않게)
      const val = String(rule.value || '');
      const twin = val.length >= 8 ? mem.canon.find(r => r.expired == null && r.scope === rule.scope && (r.scopeName || '') === (rule.scopeName || '')
        && negated(r.value || '') === negated(val) && nearText(r.value, val) >= 0.8 && Math.min(String(r.value || '').length, val.length) / Math.max(String(r.value || '').length, val.length) >= 0.6) : null;
      if (twin) { if ((twin.turn || 0) <= turn) twin.turn = turn; return; }
      // 세계관이 아니라고 내린 줄과 값이 거의 같은 것 — 열쇠만 바꿔 다시 올라오지 않게
      if (val.length >= 8 && mem.canon.some(r => r.offCanon && r.expired != null && nearText(r.value, val) >= 0.8)) return;
    } else {
      const cur = mem.canon[idx];
      if (cur.offCanon && cur.expired != null && cur.value === rule.value) return;   // 세계관이 아니라고 내린 줄 — 같은 값이 또 적혀도 되살리지 않는다
    }
    upsertRow(mem.canon, idx, { ...rule, scopeName: rule.scopeName || '' }, turn, msgId);
    // 폐기 · 철회된 값으로 적힌 설정은 지나간 설정으로 남긴다 (다시 적혀도 마찬가지)
    const row = idx < 0 ? mem.canon[mem.canon.length - 1] : mem.canon[idx];
    if (row && row.turn === turn && isEndedRuleValue(row.value)) row.expired = turn;
  },
  upsertEntityState(mem, state, turn, msgId = '') {
    // 이름 별칭 병합: 사서가 같은 인물을 원어 · 로마자로 번갈아 적어도 인물 카드의 이름 한 줄로 합친다. 슬롯 별칭도 같은 줄로
    state = { ...state, entity: this.canonName(mem, state.entity), slot: canonSlot(state.slot), claim: state.claim === 'belief' ? 'belief' : 'objective', owner: state.owner ? this.canonName(mem, state.owner) : '' };
    upsertRow(mem.status, mem.status.findIndex(s => ekey(s.entity) === ekey(state.entity) && canonSlot(s.slot) === state.slot && (s.claim || 'objective') === state.claim && ekey(s.owner || '') === ekey(state.owner)), state, turn, msgId);
  },
  upsertLock(mem, input, turn, msgId = '') {
    // 기한은 서약의 문구와 따로 둔다 — 다시 적힐 때 기한이 빠져 있으면 있던 기한을 지킨다 (되돌리기는 답변별 이력 was 로)
    const { dueIn = 0, ...rest } = input, lock = { ...rest, owner: rest.owner || '' };
    const withDue = (row: Pledge) => { if (dueIn > 0 && !(row.due && row.due.in === dueIn && row.due.turn === turn)) row.due = { turn, in: dueIn, msgId, was: row.due || null }; return row; };
    let idx = mem.pledges.findIndex(l => l.kind === lock.kind && l.summary === lock.summary);
    if (idx < 0) idx = mem.pledges.findIndex(l => l.kind === lock.kind && overlap(l.summary, lock.summary) >= 0.55);   // 같은 종류의 사실상 같은 서약(문구만 다른 재발행)은 새 문구로 갱신 — 목록 증식 방지
    if (idx < 0) { const row: Pledge = { id: pledgeId(mem), ...lock, turn, createdTurn: turn, prev: null, prevTurn: null, msgId }; mem.pledges.push(row); return withDue(row); }
    const cur = mem.pledges[idx];
    if (cur.manual && !lock.manual) return cur;   // 직접 적은 서약은 사서의 재발행이 건드리지 못한다
    // 빠졌던 앞 턴을 나중에 기록한 것 — 그 뒤에 고쳐 적힌 문구 · 상태(풀림)를 옛 것으로 덮지 않는다. 처음 생긴 턴만 앞당긴다
    if ((cur.turn || 0) > turn) { cur.createdTurn = Math.min(cur.createdTurn ?? cur.created ?? cur.turn ?? turn, turn); return cur; }
    const createdTurn = cur.createdTurn ?? cur.created ?? cur.turn;   // 다시 적혀도 "처음 생긴 턴"은 지킨다
    if (cur.summary === lock.summary && cur.status === lock.status && cur.priority === lock.priority && (cur.owner || '') === lock.owner) {   // 내용은 그대로, 재확인만 — 이전 값 이력은 건드리지 않는다
      cur.turn = turn; cur.createdTurn = createdTurn; if (msgId && cur.msgId !== msgId && cur.updMsgId !== msgId) cur.reMsgId = msgId;
      return withDue(cur);
    }
    // 내용이 실제로 바뀐 재발행 — 이전 값을 남겨 둬야 이 턴이 지워질 때 되돌릴 수 있다
    const kept = { latest: cur.latest ?? null, seenTurn: cur.seenTurn ?? null, seenPrev: cur.seenPrev ?? null, seenBy: cur.seenBy || '', wokeTurn: cur.wokeTurn ?? null, wokeBy: cur.wokeBy || '', due: cur.due ?? null };   // "지금" 줄 · 언급 · 기한은 문구가 다시 적혀도 이어진다
    return mem.pledges[idx] = withDue({ id: cur.id, ...kept, ...lock, turn, manual: cur.manual || lock.manual || false, createdTurn, msgId: cur.msgId || '', updMsgId: msgId, reMsgId: '', prev: { summary: cur.summary, status: cur.status, priority: cur.priority, owner: cur.owner || '' }, prevTurn: cur.turn, prevBy: cur.updMsgId || '',
      // 그보다 앞선 문구들 — 여러 턴에 걸쳐 고쳐 쓴 서약도 분기 · 되감기 때 그 시점의 문구로 돌아가게 (여덟까지 · by: 그 문구를 적은 답변, 처음 문구면 빈칸)
      hist: [...(cur.hist || []), ...(cur.prev ? [{ ...cur.prev, turn: cur.prevTurn ?? null, by: cur.prevBy || '' }] : [])].slice(-8) });
  },
  /** 연표: 같은 제목 또는 사실상 같은 사건이면 건너뛴다 */
  upsertMilestone(mem, e, turn, msgId = '') {
    const incoming = `${e.title || ''} ${e.summary || ''}`;
    if (mem.milestones.some(x => low(x.title) === low(e.title) || overlap(`${x.title || ''} ${x.summary || ''}`, incoming) >= 0.7)) return;
    mem.milestones.push({ id: uid(), ...e, turn, msgId, manual: false });
  },
  /** 물건: 이름 기준 병합 — 의미는 새 정보만 채우고 가진 이 · 상태는 최신값으로 */
  upsertItem(mem, it, turn, msgId = '') {
    // 소유자 붙임말("윤시온의 · 시온의")만 다르게 적힌 같은 물건은 한 줄로 합친다. 꾸밈말이 다른 것은 합치지 않는다 —
    // 끝 낱말이 같다고 합치면 "첫 번째 편지 / 두 번째 편지", "토끼 꼬리 플러그 / 여우 꼬리 플러그"가 하나가 된다. 한쪽에 주인이 없을 때("도겸의 반지 / 반지")도 합치지 않는다
    const owners = (mem.cast || []).flatMap(c => [c.name, ...(c.aka || [])]).map(n => low(n).trim()).filter(n => n.length >= 2).sort((a, b) => b.length - a.length);
    const parse = (raw: string) => {
      let s = low(raw).trim().replace(/\s+/g, ' '), owner = '';
      for (const nm of owners) { const pref = [`${nm}의 `, `${nm} `, `${nm}'s `].find(x => s.startsWith(x)); if (pref) { owner = ekey(this.canonName(mem, nm)); s = s.slice(pref.length).trim(); break; } }
      if (!owner) { const pm = s.match(/^([가-힣]{2,4})의\s+(.+)$/); if (pm) { owner = pm[1]; s = pm[2].trim(); } }
      return { owner, core: s };
    };
    const sameOwner = (a: string, b: string) => !!a && !!b && (a === b || (a.length >= 2 && b.length >= 2 && (a.endsWith(b) || b.endsWith(a))));
    const inc = parse(it.name);
    const old = mem.items.find(x => low(x.name) === low(it.name)) || mem.items.find(x => { const cur = parse(x.name); return !!inc.core && inc.core === cur.core && sameOwner(inc.owner, cur.owner); });
    if (!old) { mem.items.push({ id: uid(), ...it, turn, first: turn, updated: turn, msgId, disabled: false, manual: false }); return; }
    if (it.meaning && !old.meaning) old.meaning = it.meaning; if (it.holder) old.holder = it.holder; if (it.status) old.status = it.status; old.updated = turn;
    delete old.dormant;   // 다시 등장한 물건은 깨운다
  },

  // ── 이름 정규화 — 한 사람이 두 이름으로 갈라지는 것을 막는다 ──
  /** 별칭으로 적힌 이름을 인물 카드의 이름으로 */
  canonName(mem, name) {
    let raw = String(name || '').trim();
    // 자리 표시({{user}} · {{char}})로 적힌 이름은 실제 이름으로 — 이미 그렇게 적힌 기록도 맞추기 때 합쳐진다
    if (/\{\{\s*(?:user|char)\s*\}\}|<(?:user|char|bot)>/i.test(raw)) { const chat = S.get('chats', mem.id); let me = ''; try { me = chat ? S.persona(chat)?.name || '' : ''; } catch { /* 페르소나가 없어도 된다 */ } raw = fillMacros(raw, me, (chat?.charIds || []).length === 1 ? S.get('chars', chat!.charIds[0])?.name || '' : '').trim(); }
    if (raw) raw = withoutNote(mem, raw);   // "이름 (설명)" — 딸려 온 괄호 설명은 뗀다
    if (!ekey(raw)) return raw;
    const on = (n: string) => { const k = ekey(n); return mem.cast.find(x => ekey(x.name) === k || (x.aka || []).some(a => ekey(a) === k)); };
    // 일본어 · 중국어 경칭 — 떼어 낸 이름이 이미 카드에 있을 때만 그 사람으로 본다 ("美奈さん" → 美奈, "李明哥" → 李明)
    const plain = raw.replace(CJK_HONORIFIC_TAIL, ''), c = on(raw) || (plain && plain !== raw ? on(plain) : undefined);
    return c ? c.name : raw;
  },
  splitNameShelves(mem) {
    if ((mem.sumRev || 0) >= 2) return;
    try {
      for (const t of mem.turns) if (Array.isArray(t.present) && t.present.some(x => /[()（）\[\]&]|\sand\s/i.test(String(x)))) t.present = splitPresent(t.present.join(', ')).slice(0, 12);
      for (const m of mem.memories) {
        if (!m.owner || m.manual || knownName(mem, m.owner)) continue;
        const who = this.ownersIn(mem, m.owner);
        if (who[0] === m.owner && who.length === 1) continue;
        m.owner = who[0];
        if ((m.visibility || 'public') !== 'public' && who.length > 1) m.knowers = [...new Set([...(m.knowers || []), ...who.slice(1)])].slice(0, 6);
      }
    } catch (e) { console.warn('[장기기억] 이름 칸 정리 실패', e); }
    mem.sumRev = 2;
  },
  ownersIn(mem, name) {
    const whole = this.canonName(mem, name);
    if (!whole || knownName(mem, whole)) return whole ? [whole] : [];
    const parts = splitPresent(name).map(x => this.canonName(mem, x)).filter(Boolean);
    return parts.length > 1 && parts.some(x => knownName(mem, x)) ? [...new Set(parts)] : [whole];
  },
  /** 상태 보드 · 기억 · 약속 · 관계 · 관계선에 적힌 이름을 인물 카드의 이름으로 접고, 그 결과 같아진 줄을 합친다 (카드를 합치거나 다른 이름을 고쳤을 때). 반환: 바뀐 수 { states, memories } */
  foldAliases(mem) {
    let states = 0, memories = 0; const by = new Map<string, StatusRow>(), kept: StatusRow[] = [];
    for (const s of mem.status) {
      const c = this.canonName(mem, s.entity); if (c !== s.entity) { s.entity = c; states++; }
      if (s.owner) s.owner = this.canonName(mem, s.owner);
      const k = `${ekey(s.entity)}|${canonSlot(s.slot)}|${s.claim || ''}|${ekey(s.owner)}`, p = by.get(k);
      if (!p) { by.set(k, s); kept.push(s); continue; }
      const win = (s.turn || 0) >= (p.turn || 0) ? s : p, lose = win === s ? p : s;   // 같은 줄이 둘이면 최신 턴을 남기고, 처음 생긴 턴은 더 이른 쪽을 물려받는다
      win.createdTurn = Math.min(win.createdTurn ?? win.turn ?? 0, lose.createdTurn ?? lose.turn ?? 0);
      if (win !== p) { by.set(k, win); kept[kept.indexOf(p)] = win; } states++;
    }
    mem.status = kept;
    for (const m of mem.memories) {
      if (m.owner) m.owner = this.canonName(mem, m.owner);
      if (m.knowers?.length) m.knowers = [...new Set(m.knowers.map(k => this.canonName(mem, k)))];
      if (m.guessers?.length) m.guessers = [...new Set(m.guessers.map(k => this.canonName(mem, k)))];
      if (m.witnesses?.length) m.witnesses = [...new Set(m.witnesses.map(k => this.canonName(mem, k)))];
      if (!m.entities?.length) continue;
      const f: string[] = []; let touched = false;
      for (const e of m.entities) { const c = this.canonName(mem, e); if (c !== e) touched = true; if (!f.some(x => ekey(x) === ekey(c))) f.push(c); }
      if (touched || f.length !== m.entities.length) { m.entities = f; delete m.av; delete m.acv; memories++; }   // 인물 이름은 색인 글에 들어가므로 벡터를 다시 잡는다
    }
    for (const l of mem.pledges) if (l.owner) l.owner = this.canonName(mem, l.owner);
    for (const c of mem.cast) for (const r of c.relationships || []) r.target = this.canonName(mem, r.target);
    // 관계선 — 이름을 접은 뒤 같은 방향의 줄이 둘이 되면 지나온 길을 시간순으로 합친다
    const bondBy = new Map<string, Bond>();
    for (const b of mem.bonds || []) {
      b.from = this.canonName(mem, b.from); b.to = this.canonName(mem, b.to);
      const k = this.bondKey(b.from, b.to), p = bondBy.get(k);
      if (!p) { bondBy.set(k, b); continue; }
      if (b.tieEvidence?.length) p.tieEvidence = [...(p.tieEvidence || []), ...b.tieEvidence];
      p.log = [...p.log, ...b.log].sort((a, z) => (a.turn || 0) - (z.turn || 0)).slice(-BOND_LOG_MAX); p.manual = p.manual || b.manual; b.log = [];
    }
    if (mem.bonds) mem.bonds = mem.bonds.filter(b => b.log?.length && ekey(b.from) !== ekey(b.to));
    return { states, memories };
  },

  // ── 인물 카드 ──
  /** 이 인물의 남긴 말을 모을 것인가. 사용자의 캐릭터는 사용자가 직접 쓰므로 모델에게 말투 표본을 보여줄 이유가 없다 — 소설 · 풀사칭 방식에서만 모은다 */
  keepsLinesFor(mem, card) {
    const chat = mem?.id ? S.get('chats', mem.id) : null; let me = ''; try { me = chat ? S.persona(chat)?.name || '' : ''; } catch { }
    const mine = [card.name, ...(card.aka || [])].some(n => ekey(n) === ekey(me));
    return !mine || this.perspective(mem) === NARRATOR;
  },
  /** 남긴 말 추가 — 같은 말은 한 번만, 넘치면 고정하지 않은 가장 오래된 것부터 밀어낸다 */
  addCharacterLine(card, text, turn, msgId = '') {
    const lines = Array.isArray(card.lines) ? card.lines : (card.lines = []), clean = cleanStr(text, 160);
    if (!clean || lines.some(l => l.text === clean)) return false;
    lines.push(msgId ? { text: clean, turn, msgId } : { text: clean, turn });
    while (lines.length > CHARACTER_LINES_MAX) { const idx = lines.findIndex(l => !l.pinned); if (idx < 0) { lines.pop(); break; } lines.splice(idx, 1); }
    return true;
  },
  /** 인물 카드 합치기: src 를 keep 으로 접는다 (이름은 다른 이름으로 남긴다) */
  mergeCast(mem, keep, src) {
    keep.aka = [...new Set([...(keep.aka || []), src.name, ...(src.aka || [])])].filter(a => a && low(a) !== low(keep.name)).slice(0, 8);
    for (const k of ['role', 'age', 'occupation', 'appearance', 'voice']) if (!keep[k] && src[k]) keep[k] = src[k];
    keep.traits = capTraits(mergeTraits(keep.traits, src.traits || [], 99));
    if (!keep.core && src.core) { keep.core = src.core; keep.coreTurn = src.coreTurn ?? null; keep.coreMsgId = src.coreMsgId || ''; }
    for (const l of src.lines || []) this.addCharacterLine(keep, l.text, l.turn || 0, l.msgId || '');
    keep.growth = [...(keep.growth || []), ...(src.growth || [])].sort((a, b) => (a.turn || 0) - (b.turn || 0)).slice(-CHARACTER_GROWTH_MAX);
    for (const r of src.relationships || []) if (!(keep.relationships ||= []).some(x => low(x.target) === low(r.target))) keep.relationships.push(r);
    keep.relationships = (keep.relationships || []).slice(0, 10);
    keep.first = Math.min(keep.first ?? Infinity, src.first ?? Infinity); if (!isFinite(keep.first)) delete keep.first;
    keep.updated = Math.max(keep.updated || 0, src.updated || 0); keep.provisional = keep.provisional === true && src.provisional === true;
    if (src.manual) keep.manual = true; if (src.locked) keep.locked = true;   // 접힌 쪽이 고정돼 있었다면 보호를 물려받는다
    mem.cast = mem.cast.filter(c => c !== src);
    return this.foldAliases(mem);   // 카드만 합치고 끝내면 상태 보드에는 접힌 이름의 줄이 그대로 남는다 — 기록까지 같은 이름으로 접는다
  },
  /**
   * 인물 카드: 새 정보만 채우고, 관계는 대상별 최신값으로. 이름 또는 다른 이름이 겹치면 같은 인물 — 이름 없는 인물의 호칭 카드가 본명 카드로 접힌다.
   * 고정된 카드는 프로필 칸(이름 · 다른 이름 · 역할 · 나이 · 직업 · 외모 · 말투 · 특성 · 바탕 · 달라진 점)이 얼고 관계와 남긴 말만 갱신된다.
   * c: { name, aka, provisional, role, age, occupation, appearance, voice, core, line, growth(글 한 줄), traits, relationships, locked }
   */
  upsertCast(mem, c, turn, msgId = '') {
    const name = cleanStr(c?.name, 60); if (!name) return null;
    const aka = list(c.aka ?? c.aliases).map(a => cleanStr(a, 60)).filter(Boolean), findCard: (n: string) => CastCard | undefined = n => mem.cast.find(x => ekey(x.name) === ekey(n) || (x.aka || []).some(a => ekey(a) === ekey(n)));   // 다른 칸들과 같은 이름 맞추기 — 전각 · 반각, 띄어쓰기만 다른 이름이 카드를 둘 열지 않게
    const val: (k: string) => string = k => typeof c[k] === 'string' ? na(c[k]) : '', line = val('line'), growthRaw = val('growth'), carries = /^\s*=/.test(growthRaw), growth = growthRaw.replace(/^\s*=+\s*/, '').trim(), core = val('core'), traits = list(c.traits).map(t => cleanStr(t, 40)).filter(Boolean);
    const rels = list(c.relationships).map(r => ({ target: cleanStr(r?.target, 60), relation: cleanStr(r?.relation, 80) })).filter(r => r.target && r.relation);
    let card = findCard(name);
    // 정체 공개: 새 카드가 aka 로 기존 카드(옛 호칭)를 가리키면 그 카드를 본명으로 올린다. 고정된 카드는 이름도 사용자가 정한 그대로
    if (!card && aka.length) for (const handle of aka) {
      const old = findCard(handle); if (!old) continue;
      card = old;
      if (!card.locked) { card.aka = [...new Set([...(card.aka || []), card.name, ...aka])].filter(a => low(a) !== low(name)).slice(0, 6); card.name = name; card.provisional = false; }
      break;
    }
    if (!card) {
      card = { id: uid(), name, provisional: c.provisional === true, core, coreTurn: core ? turn : null, coreMsgId: core ? msgId : '', lines: [], growth: growth ? [msgId ? { text: growth, turn, msgId } : { text: growth, turn }] : [], traits: mergeTraits([], traits, 10), relationships: rels.slice(0, 10),
        aka: aka.filter(a => low(a) !== low(name)).slice(0, 6), first: turn, updated: turn, disabled: false, manual: false, locked: c.locked === true, prev: null, prevTurn: null, msgId, firstMsgId: msgId };
      for (const k of ['role', 'age', 'occupation', 'appearance', 'voice']) if (val(k)) card[k] = val(k);
      if (val('appearance')) card.lookTurn = turn;
      if (line && this.keepsLinesFor(mem, card)) this.addCharacterLine(card, line, turn, msgId);
      mem.cast.push(card);
      return card;
    }
    if (card.disabled) return card;   // 쓰지 않는 카드는 기록도 얼린다 — 사용자가 치운 인물을 사서가 계속 되살리지 못하게
    if (!card.locked) {
      if (aka.length) card.aka = [...new Set([...(card.aka || []), ...aka])].filter(a => low(a) !== low(card.name)).slice(0, 6);
      if (card.provisional && c.provisional !== true) card.provisional = false;
      // 실제로 내용이 바뀌는지 먼저 본다 — 재확인(변화 없음)이면 이전 값 이력을 건드리지 않는다
      const scalarChanged = ['role', 'age', 'occupation', 'appearance', 'voice'].some(k => val(k) && val(k) !== card[k]), 
        // 특성은 카드를 채울 때 한 번만 받는다 — 이미 선 카드에 장면마다 덧붙이면 같은 성격의 다른 말만 쌓여 인물이 굳는다. 새로 드러난 면은 「달라진 점」으로 간다
        // 「다시 쓰기」를 누른 카드는 새로 받은 특성으로 통째로 갈아 끼운다 (내렸던 특성도 다시 받을 수 있다)
        redoing = !!card.reread && traits.length > 0,
        incoming = redoing ? [...traits] : wantsTraits(card) ? traits.filter(t => !(card.traits || []).some(x => sameTrait(x, t)) && !(card.traitsPast || []).some(x => sameTrait(x.text, t))) : [];
      if (scalarChanged || incoming.length) {   // 이 턴이 지워지면 되돌릴 수 있게, 바뀌기 직전 값을 한 단계만 남겨 둔다
        card.prev = { role: card.role, age: card.age, occupation: card.occupation, appearance: card.appearance, voice: card.voice, traits: card.traits ? [...card.traits] : [] };
        card.prevTurn = card.updated; card.prevBy = msgId;
      }
      if (val('appearance') && val('appearance') !== card.appearance) card.lookTurn = turn;
      for (const k of ['role', 'age', 'occupation', 'appearance', 'voice']) if (val(k)) card[k] = val(k);
      if (incoming.length) { card.traits = capTraits(mergeTraits(redoing ? [] : card.traits, incoming, 99)).slice(0, TRAITS_FIRST_MAX); if (redoing) delete card.traitsPast; }
      // 바탕은 한 번 적히면 사서가 다시 쓰지 못한다 — 장면 하나가 사람을 새로 규정하지 못하게.
      // 바꾸는 길은 사용자의 직접 수정뿐이고, 달라진 점은 growth 에 원인과 함께 따로 쌓인다
      if (core && (!card.core || card.reread)) { card.core = core; card.coreTurn = turn; card.coreMsgId = msgId; delete card.reread; delete card.rereadAt; }
      if (growth) {
        const notes = Array.isArray(card.growth) ? card.growth : (card.growth = []);
        // "=" 로 시작하면 마지막 줄과 같은 변화가 더 나아간 것 — 옆에 쌓지 않고 그 줄을 갈아 끼운다 (그 답을 지우면 옛 줄로 돌아간다). 직접 적은 줄(턴 0)은 갈아 끼우지 않는다
        const last = notes[notes.length - 1], fresh = msgId ? { text: growth, turn, msgId } : { text: growth, turn };
        if (notes.some(g => overlap(g.text, growth) >= 0.7)) { /* 이미 적힌 말 */ }
        else if (last && last.turn !== 0 && (carries || overlap(last.text, growth) >= 0.45)) {
          const same = msgId ? last.msgId === msgId : last.turn === turn;
          notes[notes.length - 1] = { ...fresh, was: same ? (last.was || null) : { text: last.text, turn: last.turn, ...(last.msgId ? { msgId: last.msgId } : {}), was: null } };
        } else notes.push(fresh);
        card.growth = notes.slice(-CHARACTER_GROWTH_MAX);
      }
      if (c.locked === true) card.locked = true;
    }
    // 남긴 말은 고정된 카드에도 모은다 — 프로필이 아니라 "실제로 한 말"의 표본이라 설정을 바꾸지 않는다
    if (line && this.keepsLinesFor(mem, card)) this.addCharacterLine(card, line, turn, msgId);
    for (const rel of rels) { const arr = card.relationships || (card.relationships = []), i = arr.findIndex(r => ekey(r.target) === ekey(rel.target)); if (i >= 0) arr[i] = rel; else arr.push(rel); card.relationships = arr.slice(0, 10); }
    card.updated = turn; if (msgId) card.msgId = msgId;
    return card;
  },

  // ── 관계선 — 감정선의 현재 단계와 지나온 길 ──
  // 인물 카드의 relationships 는 "소꿉친구" · "상사"처럼 변하지 않는 사이를 적는 칸이고, 기억의 relationship 종류는 회상 경쟁에서 밀리면 보이지 않는다.
  // 그래서 관계가 지금 어디까지 와 있는지는 늘 실리는 줄로 따로 둔다: 단계, 그 근거가 된 장면, 서로를 부르는 말, 아직 말하지 못한 것.
  // 단계가 바뀔 때마다 이전 단계를 남겨 감정선이 지나온 길을 보여준다 — 모델이 갑자기 몇 단계를 건너뛰거나 처음으로 되돌아가지 않게
  bondKey(from, to) { return `${ekey(from)}\u0001${ekey(to)}`; },
  bondNow(b) { return b?.log?.[b.log.length - 1] || null; },
  /** b: { from, to, stage, basis, calls, unsaid }. opts: { manual, msgId }. 반환: 관계선 줄 (받지 않았으면 null) */
  upsertBond(mem, b, turn, { manual = false, msgId = '' } = {}) {
    const from = this.canonName(mem, b.from), to = this.canonName(mem, b.to);
    if (!from || !to || ekey(from) === ekey(to)) return null;
    if (!Array.isArray(mem.bonds)) mem.bonds = [];
    let row = mem.bonds.find(x => this.bondKey(x.from, x.to) === this.bondKey(from, to));
    if (row?.disabled && !manual) return null;   // 사용자가 치운 줄은 사서가 되살리지 않는다
    if (b.backstory && row) {
      // 회상 속 사이는 이미 있는 지금 사이를 바꾸지 않는다 — 처음 드러날 때만 받는다. 다만 비어 있던 부르는 말이 처음 드러났으면 그것만 채운다
      const last = this.bondNow(row); if (last && !last.manual && !last.calls && b.calls) last.calls = b.calls;
      return row;
    }
    const entry: BondStep = { turn, stage: b.stage, basis: b.basis || '', calls: b.calls || '', unsaid: b.unsaid || '' };
    if (manual) entry.manual = true; else if (msgId) entry.msgId = msgId;
    if (b.backstory) entry.backstory = true;   // 회상으로 연 첫 계단 — 뒤에 오는 지금 사이가 이 칸을 고쳐 쓰지 않게 표시해 둔다
    if (!row) { row = { id: uid(), from, to, log: [entry], manual, disabled: false }; mem.bonds.push(row); return row; }
    // 빠졌던 앞 턴을 나중에 기록한 것 — 지금 사이는 건드리지 않고, 지나온 길의 제자리에 끼운다.
    // 맨 끝에 놓으면 옛 턴의 사이가 "지금"이 되고 최신 사이가 그 밑에 묻힌다
    if (!manual && row.log.some(e => (e.turn || 0) > turn)) {
      const at = row.log.findIndex(e => (e.turn || 0) > turn), before = row.log[at - 1];
      const same = (e: BondStep | undefined) => !!e && (e.stage === entry.stage || e.turn === turn);
      if (!same(before) && !same(row.log[at])) {
        if (!entry.calls) entry.calls = before?.calls || '';
        row.log.splice(at, 0, entry);
        if (row.log.length > BOND_LOG_MAX) row.log = row.log.slice(-BOND_LOG_MAX);
      }
      return row;
    }
    const last = this.bondNow(row);
    if (last && !manual) { if (!entry.calls) entry.calls = last.calls || ''; if (!entry.basis) entry.basis = last.basis || ''; }   // 사서가 비워 보낸 칸은 "변화 없음"이다 — 부르는 말이 한 번 빠졌다고 지워지지 않게 이어받는다
    if (last && last.stage === entry.stage && (last.calls || '') === entry.calls && (last.unsaid || '') === entry.unsaid) return row;   // 재확인일 뿐
    if (last && (msgId ? last.msgId === msgId : last.turn === turn) && !last.manual && !manual) row.log[row.log.length - 1] = last.was ? { ...entry, was: last.was } : entry;   // 같은 턴의 재기록
    else if (last && !manual && !last.manual && !last.backstory && this.sameBondStep(last, entry)) {
      // 같은 단계를 다듬어 적은 것 — 계단을 새로 놓지 않고 그 칸의 글만 고친다. 고치기 전 글은 was 에 맡아 뒀다가, 이 턴이 지워지면 되돌린다
      // 여러 턴에 걸쳐 거듭 다듬었으면 그 앞 글들도 줄줄이 맡아 둔다 (여섯까지) — 분기 · 되감기가 어느 턴으로 가도 그때의 글이 남게
      const before: BondStep = { ...last }; let depth = 1;
      for (let w: BondStep = before; w.was; w = w.was) { w.was = { ...w.was }; if (++depth >= 6) { delete w.was.was; break; } }
      row.log[row.log.length - 1] = { ...entry, was: before };
    } else row.log.push(entry);
    if (row.log.length > BOND_LOG_MAX) row.log = row.log.slice(-BOND_LOG_MAX);
    return row;
  },
  /**
   * 새로 온 단계가 직전 단계와 "같은 계단"인가. 사서는 관계가 움직이지 않았는데도 같은 단계를 말만 바꿔 다시 적곤 한다.
   * 직전 단계가 적힌 지 몇 턴 안 됐거나 문구가 크게 겹치면 새 계단이 아니라 같은 계단을 고쳐 쓴 것으로 본다 — 감정선은 그렇게 빨리 여러 칸을 오르지 않는다
   */
  sameBondStep(last, next) { const gap = (next.turn || 0) - (last.turn || 0); if (gap >= 0 && gap <= BOND_SETTLE_TURNS) return true; return overlap(last.stage, next.stage) >= 0.45; },
  /** 이미 쌓인 계단 가운데 같은 계단을 되풀이한 것을 하나로 접는다 (마지막 문구를 남긴다). 반환: 접힌 것이 있었는지 */
  compactBondLog(row) {
    const out: BondStep[] = [];
    for (const e of row.log || []) { const prev = out[out.length - 1]; if (prev && !prev.manual && !e.manual && this.sameBondStep(prev, e)) out[out.length - 1] = { ...e, turn: e.turn }; else out.push(e); }
    const changed = out.length !== (row.log || []).length; row.log = out;
    return changed;
  },
  /**
   * 뒤집힌 관계선 바로잡기 — 옛 턴을 나중에 기록하면서 최신 사이가 옛 사이 밑(was)에 묻힌 줄을 턴 차례로 다시 편다.
   * 칸보다 나중 턴이거나 같은 계단이 아닌 was 는 다듬기 전 글이 아니라 밀려난 계단이므로 꺼내어 제자리에 놓는다. 반환: 고친 것이 있었는지
   */
  untangleBondLog(row) {
    const out: BondStep[] = [];
    let changed = false;
    const lift = (e: BondStep) => {
      let w = e.was, keep: BondStep = e;
      while (w) {
        if ((w.turn || 0) > (e.turn || 0) || !this.sameBondStep(w, e)) { const { was, ...step } = w; out.push(step); changed = true; if (was) keep.was = was; else delete keep.was; w = was; }
        else { keep = w; w = w.was; }
      }
      if (e.was == null) delete e.was;
      out.push(e);
    };
    for (const e of row.log || []) lift({ ...e });
    const sorted = out.map((e, i) => ({ e, i })).sort((a, b) => (a.e.turn || 0) - (b.e.turn || 0) || a.i - b.i).map(x => x.e);
    if (!changed && sorted.every((e, i) => e === out[i])) return false;
    row.log = sorted.filter((e, i) => i === 0 || !(sorted[i - 1].stage === e.stage && (sorted[i - 1].calls || '') === (e.calls || '')));
    return true;
  },
  /**
   * 사이마다의 말씨 표본. 기록한 답마다 대사를 훑어, 누가 누구에게 한 말인지 가려지는 것만 센다 (모델 호출 없음).
   * 답 하나에 한 사이마다 표본 하나 (그 답에 더 많았던 쪽 · 같으면 세지 않는다). 관계선(말한 사람 → 들은 사람)에 최근 12개까지 둔다.
   * 묶어 기록해도 답마다 표본을 하나씩 둔다 — 묶음을 한 턴으로 적는 드림랜드에서 턴마다 하나만 세면 말씨를 읽는 데 답 열두 개가 든다
   */
  noteSpeechBetween(mem, rows, turn, msgId = '') {
    const tally = new Map<string, { from: string; to: string; polite: number; casual: number }>();
    for (const r of rows) {
      const from = ekey(this.canonName(mem, r.by)), to = ekey(this.canonName(mem, r.to));
      if (!from || !to || from === to) continue;
      const k = `${r.key}|${from}|${to}`, t = tally.get(k) || { from, to, polite: 0, casual: 0 };
      t[r.reg]++; tally.set(k, t);
    }
    if (msgId) for (const b of mem.bonds || []) if (b.said?.some(x => x.msgId === msgId)) b.said = b.said.filter(x => x.msgId !== msgId);   // 같은 답변을 다시 기록할 때
    for (const t of tally.values()) {
      if (t.polite === t.casual) continue;
      const b = (mem.bonds || []).find(x => !x.disabled && ekey(this.canonName(mem, x.from)) === t.from && ekey(this.canonName(mem, x.to)) === t.to);
      if (!b) continue;
      b.said = [...(b.said || []), { turn, reg: t.polite > t.casual ? 'polite' as const : 'casual' as const, ...(msgId ? { msgId } : {}) }].sort((a, c) => a.turn - c.turn).slice(-12);
    }
  },
  /** 관계선 한 줄 — 현재 단계와 근거, 부르는 말, 말하지 못한 것, 지나온 길 */
  formatBondLine(b, { path = true } = {}) {
    const n = this.bondNow(b); if (!n) return '';
    const bits = [n.stage]; if (n.basis) bits.push(`shown by: ${n.basis}`); if (n.calls && this.cfg().addressTerms !== false) bits.push(`calls them: ${n.calls}`);   // 「서로 부르는 말」을 끄면 싣지 않는다
    const sp = speechBetween(b.said); if (sp) bits.push(sp.shiftedFrom ? `speaks to them: ${sp.shiftedFrom} → ${sp.current} speech now` : `speaks to them: ${sp.current} speech`);
    if (n.unsaid) bits.push(`unsaid: ${n.unsaid}`);
    const earlier: string[] = []; for (const e of b.log.slice(0, -1)) if (e.stage !== n.stage && earlier[earlier.length - 1] !== e.stage) earlier.push(e.stage);
    const r = tieOf(b), read = [namesText(r.types), r.word ? `"${r.word}"` : ''].filter(Boolean).join(', ');   // 인연 읽기 (갈래 · 한마디)
    return `- ${b.from} → ${b.to}${read ? ` [${read}]` : ''}: ${bits.join(' | ')}${path && earlier.length ? ` | path: ${earlier.slice(-2).join(' → ')} → now` : ''}`;
  },

  // ── 다른 이름으로도 부를 수 있게 ──
  removeDerivedForTurn(mem, msgId) { return this.clearDerived(mem, msgId); },
  canonEntityName(mem, name) { return this.canonName(mem, name); },
  foldEntityAliases(mem) { return this.foldAliases(mem); },
  upsertCharacter(mem, c, turn, msgId) { return this.upsertCast(mem, c, turn, msgId); },
  mergeCharacterCards(mem, keep, absorb) { return this.mergeCast(mem, keep, absorb); },
  pruneMemories(mem) { return this.prune(mem); },
  getSceneSnapshot(mem) { return this.scene(mem); },

  /** 기억이 너무 많으면 요약으로 이미 보존된 옛 기억부터, 덜 중요한 순으로 정리한다 */
  prune(mem) {
    const max = Math.max(50, this.cfg().maxMemories || 400); if (mem.memories.length <= max) return;
    // 정리 순서 — 낮을수록 먼저. 턴 원문 기억(episode_raw)은 요약 · 사서의 기억과 겹치므로, 물린 기억은 이미 지나간 일이므로 먼저
    // 오래가는 기억(lasting) · 혼자만 아는 기억은 조금 더 오래 지킨다
    const need = mem.memories.length - max, key: (m: MemItem) => number = m => (m.importance ?? 0.5) + ((m.tags || []).includes('episode_raw') ? -0.45 : 0) + (m.retired ? -0.3 : 0)
      + (!m.retired && m.lasting ? 0.2 : 0) + (!m.retired && m.visibility && m.visibility !== 'public' ? 0.15 : 0) + (m.turn || 0) / 10000;
    const covered = this.summarizedTurnMask(mem);
    let pool = mem.memories.filter(m => !m.pinned && !m.manual && !m.star && m.turn != null && !!covered[m.turn]).sort((a, b) => key(a) - key(b));   // 실제로 요약이 덮은 턴의 기억부터 정리한다 (빈 요약 구간의 기억은 지킨다)
    if (pool.length < need) pool = mem.memories.filter(m => !m.pinned && !m.manual && !m.star).sort((a, b) => key(a) - key(b));
    const gone = new Set(pool.slice(0, need).map(m => m.id));
    mem.memories = mem.memories.filter(m => !gone.has(m.id));
    for (const m of mem.memories) if (Array.isArray(m.links) && m.links.length) m.links = m.links.filter(id => !gone.has(id));   // 정리된 기억을 가리키던 고리도 걷는다
  },

  // ════════ 요약 · 연대기 · 서고 정리 ════════
  /** 턴이 쌓이면: 묶음 요약(WHEN/PLOT/SHIFTS/OPEN) → 서고 정리 + 묶음을 사건별로 다시 묶기 → 연대기 정리 → 옛 이야기 접기. 반환: 새로 만든 묶음 수 */
  /**
   * 요약이 새로 적힐 때, 최근 답변 여러 개에 되풀이된 표현이 새로 보이면 사서 일지에 한 번 적는다 — 모델을 부르지 않고 센다 (알림은 띄우지 않는다: 답을 읽는 중에 뜨면 거슬린다).
   * 적은 표현은 다시 적지 않는다. 삼갈 표현에 넣을지는 설정의 「되풀이 표현 찾기」에서 직접 고른다 (인물의 말투일 수 있어 알아서 넣지 않는다)
   */
  nudgeEchoes(chat, mem, msgs) {
    const replies: string[] = [], all = msgs || [];
    for (let i = all.length - 1; i >= 0 && replies.length < 16; i--) { const m = all[i]; if (!m || m.role !== 'assistant' || m.hidden) continue; const text = visibleProse(msgText(m) || ''); if (text.trim()) replies.push(text); }
    if (replies.length < 8) return 0;
    let me = ''; try { me = chat ? S.persona(chat)?.name || '' : ''; } catch { /* 페르소나가 없어도 된다 */ }
    const names = [me, ...(chat?.charIds || []).map(id => S.get('chars', id)?.name || ''), ...mem.cast.flatMap(c => [c.name, ...(c.aka || [])])].filter(Boolean);
    const skip = new Set([...this.bannedPhrases(), ...(mem.echoSeen || [])].map(p => low(p)));
    const found = findRepeatedPhrases(replies, { names, minShare: 0.35, minReplies: 5, max: 6 }).filter(f => !skip.has(low(f.phrase)));
    if (!found.length) return 0;
    mem.echoSeen = [...(mem.echoSeen || []), ...found.map(f => f.phrase)].slice(-80);
    const shown = found.slice(0, 3).map(f => `「${cleanStr(f.phrase, 24)}」`).join(' ');
    this.logActivity('summary', tr('memoria.engine.log.echoes', { n: found.length, list: shown }));
    return found.length;
  },
  async housekeeping(chat, mem, signal, msgs, { deferGapFill = false } = {}) {
    const before = mem.chunks.length + mem.arcs.length;
    const made = await this.maybeSummarizeChunk(chat, mem, { signal, msgs, deferGapFill });
    await this.maybeConsolidate(chat, mem, signal);
    await this.untangleNestedArcs(mem);
    await this.maybeConsolidateArcs(chat, mem, signal);
    await this.maybeFoldEras(chat, mem, signal);
    await this.maybeSweepPledges(chat, mem, signal);
    if (mem.chunks.length + mem.arcs.length !== before) {
      this.logActivity('summary', tr('memoria.engine.log.summaryUpdated'));
      try { this.nudgeEchoes(chat, mem, msgs); } catch (e) { console.warn('[memoria] 되풀이 알림', e); }
    }
    await this.save(mem);
    return made;
  },
};
