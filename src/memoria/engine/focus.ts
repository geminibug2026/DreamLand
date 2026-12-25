// 회상의 좁은 길 — 첫 만남 · 되돌아간 순간 · 콕 집은 옛 사건을 물었을 때 그 사건 하나를 앞에 두고, 다른 갈래(IF)의 일은 섞지 않는다. 모델 호출 없음
import type { Mem, MemItem, Msg, Turn } from '../types';
import { contentWords, looseStem, toSimp, verbStems, wordsOf } from '../craft';
import { low, list, timelineStart, turnMatches, visibleProse } from './base';
import { BROAD_CUE, COMMON_VERB_STEM, KO_FILLER_RE, LEX_FUNC_LOW, cardNamedIn, lexStats } from './lexicon';
import { INTIMATE_RE, commonVerbForm } from './part3';
import { hasPhrase } from '../craft';
import { tokens } from '../../lib/engine';
import { msgText } from '../../lib/core';

type KeyOf = (e: unknown) => string;
type Lex = ReturnType<typeof lexStats>;

/** 사건을 가르는 동작들 — 장소나 물건도 겹치는 사건끼리만 견준다 (동작 하나로 사건을 불러오지 않는다) */
const EVENT_ACTIONS: RegExp[] = [
  /분실|잃어버|잃은|잃었|\blost\b|紛失|丢失/i,
  /돌려[주준줬]|반납|반환|되돌려|gave back|returned to|返却|归还/i,
  /숨[기긴겨겼]|감[추춘춰췄]|은닉|\b(?:hid|hidden|conceal\w*)\b|隠し|藏起/i,
  /고장|망가[지진졌]|부서[지진졌]|깨[지진졌]|파손|broken|damaged|壊れ|损坏/i,
  /선물|증정|건네[준줬]|건넨|에게\s*준|presented|gifted|贈っ|赠送/i,
  /배신|뒤통수|등을\s*돌[리린렸]|betray|裏切|背叛/i,
  /구조[했하]|구해|구한|살려[주준줬]|rescued|saved|救出|救了/i,
  /도망|달아[나난났]|탈출|escaped|fled|逃走/i,
  /화해|사이[가를]?\s*풀|reconcil|仲直り|和好/i,
  /사과[했하한]|용서를?\s*빌|잘못을?\s*빌|apologi|謝っ|道歉/i,
  /훔[치친쳤]|도둑|도난|절도|stole|盗/i,
  /헤어[지진졌]|결별|이별|갈라[서선섰]|broke up|別れ|分手/i,
];

export interface FocusOpts { skip: (w: string) => boolean; stillSeen: (m: MemItem) => boolean; named: Set<string>; keyOf: KeyOf; before: number; first: boolean }
/** 옛 장면을 다시 짚는 물음 — 요지에 함께 나온 단서를 다시 세어 사건 하나를 고른다. 이름 · 힌트만으로는 올리지 않고, 비슷한 때가 여럿이면 원래 검색에 맡긴다 */
export function episodeFocus(text: string, eligible: MemItem[], { skip, stillSeen, named, keyOf, before, first }: FocusOpts): { m: MemItem; cues: string[] } | null {
  const terms = [...contentWords(toSimp(low(text)))].filter(w => w.length >= 2 && !skip(w) && !/^(?:기억|그날|사건|장면|회귀|직전|직후|때로|날로|돌아|되돌|뭐였|어떻게|무슨|remember|rewind|happened)/i.test(w)).slice(-16);
  if (!terms.length) return null;
  const actions = EVENT_ACTIONS.filter(re => re.test(text)), matches: { m: MemItem; hits: string[]; shared: number }[] = [], counts = new Map<string, number>();
  for (const m of eligible) {
    if (m.visibility !== 'public' || m.retired || m.misbelief || m.trigger || m.pinned || m.turn == null || m.turn < 0 || m.turn >= before || !['event', 'fact', 'promise', 'relationship'].includes(m.kind) || INTIMATE_RE.test(m.summary)) continue;
    const body = toSimp(low(m.summary)); if (!terms.some(w => body.includes(w))) continue;
    const words = contentWords(body), hits = terms.filter(w => words.has(w)); if (!hits.length) continue;
    for (const w of hits) counts.set(w, (counts.get(w) || 0) + 1);
    const people = new Set((m.entities || []).map(keyOf)), shared = [...named].filter(k => people.has(k)).length;
    if (named.size && people.size && shared < Math.min(named.size, 2)) continue;
    matches.push({ m, hits, shared });
  }
  const ranked: { m: MemItem; cues: string[]; weight: number }[] = [];
  for (const { m, hits, shared } of matches) {
    const cues = hits.filter(w => counts.get(w)! <= Math.max(3, eligible.length * 0.12)), sameAction = actions.length === 1 && actions[0].test(m.summary);
    if (cues.length < 2 && !(sameAction && shared && cues.length) && !(cues.length === 1 && counts.get(cues[0]) === 1 && cues[0].length >= 3)) continue;
    // 옛일을 떠올린 기록보다 그 사건 자체가 먼저다
    const retelling = /이전 시간선|기억을? (?:떠올|되찾)|회상했|회상하며|recalled how|earlier timeline/i.test(m.summary);
    ranked.push({ m, cues, weight: cues.reduce((s, w) => s + 1 / Math.sqrt(counts.get(w)!), 0) + Math.min(shared, 2) * 0.3 + (sameAction ? 0.6 : 0) - (retelling ? 0.15 : 0) });
  }
  ranked.sort((a, b) => b.weight - a.weight || a.m.turn! - b.m.turn!);
  const best = ranked[0]; if (!best || stillSeen(best.m)) return null;
  if (!first && ranked.some(r => r.weight === best.weight && r.m.turn !== best.m.turn)) return null;
  return best;
}

const TIME_WORD = /^(직전|직후|전날|이튿날|다음날|당일)(?:에|의|에는|에도)?$/u;
/** "출발 직전에 뭘 했지" — 시점과 행동이 한 문장에 함께 나온 사건이 서고에 하나뿐이면 그것 */
export function timedActionRecall(question: string, topics: string[][], active: MemItem[], lexW: Lex, named: Set<string>, keyOf: KeyOf): MemItem | null {
  if (question.length > 180 || !/직전|직후|전날|이튿날|다음날|당일/.test(question)) return null;
  const anchors = wordsOf(question).map(w => w.match(TIME_WORD)?.[1]).filter((x): x is string => !!x); if (anchors.length !== 1) return null;
  const actions = new Set<string>();
  for (const [word] of topics) {
    if (!word || !/^[가-힣]{3,}$/.test(word) || commonVerbForm(word)) continue;
    for (const stem of verbStems(word)) {
      if (stem.length < 2 || COMMON_VERB_STEM.has(stem) || LEX_FUNC_LOW.has(stem) || BROAD_CUE.has(stem) || KO_FILLER_RE.test(stem)) continue;
      const df = lexW.wordDf.get(stem); if (df && df <= Math.max(3, lexW.n * .02)) actions.add(stem);
    }
  }
  if (!actions.size) return null;
  // "출발 직전"은 출발보다 앞선 일을 묻는다 — 시점 뒤에 온 행동만 묶는다
  const near = (text: string, allowed: Set<string>) => new Set(text.split(/[.!?。！？\n]/u).flatMap(s => {
    const words = wordsOf(s), at = words.findIndex(w => w.match(TIME_WORD)?.[1] === anchors[0]);
    return at < 0 ? [] : words.slice(at + 1, at + 7).flatMap(w => verbStems(w)).filter(x => allowed.has(x));
  }));
  const asked = near(question, actions); if (!asked.size) return null;
  let found: MemItem | null = null;
  for (const m of active) {
    if (m.kind !== 'event' || m.visibility !== 'public' || m.retired || m.misbelief || !m.summary?.includes(anchors[0])) continue;
    if (named.size && ![...named].every(k => (m.entities || []).some(e => keyOf(e) === k))) continue;
    if (!near(m.summary, asked).size) continue;
    if (found) return null;
    found = m;
  }
  return found;
}

/** 이름의 일부인 낱말인가 — '지도'의 '지'가 '지윤'에 들어간다고 지도까지 이름으로 빼지 않는다 */
export function namePart(w: string, names: string[], titles: Set<string> = new Set()): boolean {
  const st = looseStem(w), single = /^[가-힣]$/.test(st) && st !== w;
  return titles.has(w) || titles.has(st) || names.some(n => n.includes(w) || (single ? n === st : n.includes(st)));
}

const OPENING = /첫\s*(?:만남|대면|방문|장면)|처음\s*(?:만났|만나던|만나기|마주친|마주쳤)|\b(?:first (?:met|meeting|visit|scene)|when we met)\b|初対面|初めて会|初次见面|初次見面/i;
const REWINDING = /회귀|시간을?\s*되감|(?:직전|날|때|시점)(?:으로|로)\s*(?:되)?돌아|\b(?:rewind|time loop|went back in time)\b|時間を戻|回到过去/i;
export interface SceneAsk { query: string; ql: string; question: string; continuing: boolean; pastQ: boolean; beforeQ: boolean; afterQ: boolean; latestRaw: boolean; onStage: Set<string>; eligible: MemItem[]; keyOf: KeyOf; stillSeen: (m: MemItem) => boolean; skip: (w: string) => boolean; topK: number }
/** 첫 만남 · 되돌아간 순간 · 콕 집은 사건 — 맨 앞에 둘 기억들. 되돌아간 뒤에는 이전 시간선의 뒷일을 다시 틀지 않게 rewind 로 알린다 */
export function sceneFocus(mem: Mem, a: SceneAsk): { ms: MemItem[]; mode: 'opening' | 'episode'; cues: string[]; rewind: boolean } | null {
  if (a.topK <= 0) return null;
  const T = mem.turns.length, recentReset = (ok: (t: Turn) => boolean) => mem.turns.find((t, i) => !!t.rewind && !t.failed && !!t.digest && T - 1 - i <= 1 && ok(t));
  const who = (text: string) => new Set(mem.cast.filter(c => !c.disabled && cardNamedIn(low(text), c)).map(c => a.keyOf(c.name)));
  const openReset = recentReset(t => OPENING.test(t.digest || ''));
  const arrival = /(?:회귀|되감|돌아갔|돌아가|돌아왔|시간을 거슬러)/.test(a.query) && /(?:들이닥치|들어오|찾아오|방문하)기\s*(?:바로\s*)?(?:직전|전으로)/.test(a.query);
  const follow = a.continuing || /^(?:그\s*뒤는|그다음|그래서|계속|응|continue|then)[?.!… ]*$/i.test(a.ql);
  const request = OPENING.test(a.query) || arrival ? a.query : follow && openReset ? (openReset.digest || '').split(OPENING)[0] : '';
  if (request) {
    const names = who(request), pair = names.size < 2 ? new Set([...names, ...a.onStage]) : names;
    const events = a.eligible.filter(m => m.turn != null && m.turn >= 0 && (m.turn <= 2 || OPENING.test(m.summary)) && m.kind === 'event' && m.visibility === 'public' && !m.retired && !m.misbelief && !m.trigger && !m.pinned && !a.stillSeen(m) && !INTIMATE_RE.test(m.summary)
      && !(m.tags || []).includes('episode_raw') && pair.size === 2 && [...pair].every(k => (m.entities || []).some(e => a.keyOf(e) === k))).sort((x, y) => x.turn! - y.turn!);
    const place = arrival ? a.query.match(/([가-힣]{2,})(?:에|으로|의 문을)\s*(?:문을? 밀고\s*)?(?:들이닥치|들어오|찾아오)/)?.[1] : '';
    const explicit = events.find(m => OPENING.test(m.summary) && !/회상|회귀|기억을 떠올|되돌아/.test(m.summary));
    if (explicit && !arrival && events[0]?.turn !== 0) events.splice(0, events.indexOf(explicit));
    if (events[0] && (events[0].turn === 0 || events[0] === explicit) && (!arrival || (place && events[0].summary.includes(place)))) {
      const next = !openReset && !arrival && a.topK > 1 && !/회귀|직전|되감|돌아가|돌아왔|rewind/i.test(request) ? events.find(m => m.turn! > events[0].turn! && m.turn! <= events[0].turn! + 2) : undefined;
      return { ms: next ? [events[0], next] : [events[0]], mode: 'opening', cues: [], rewind: false };
    }
  }
  const now = REWINDING.test(a.ql), revisit = a.pastQ || a.beforeQ || a.afterQ || now || /더라|였지|했지|했던\s*(?:일|날)|remember|what happened|覚えて|记得/i.test(a.question);
  const reset = follow && (!now || a.continuing) ? recentReset(() => true) : undefined;
  if (a.latestRaw || ((a.beforeQ || a.afterQ) && !now && !reset) || !(revisit || reset)) return null;   // 직전 · 직후 자체를 물으면 앞뒤 사건을 고르는 원래 순서를 지킨다
  const told = low(reset?.digest || ''), text = reset ? told.split(REWINDING)[0].trim() || told : a.ql;
  const hit = episodeFocus(text, a.eligible, { skip: a.skip, stillSeen: a.stillSeen, named: who(text), keyOf: a.keyOf, before: reset ? mem.turns.indexOf(reset) : Infinity, first: /처음|최초|\bfirst\b|初めて|第一次/.test(text) });
  return hit ? { ms: [hit.m], mode: 'episode', cues: hit.cues, rewind: !!reset || now } : null;
}

/** 지금 이야기가 딴 갈래(IF · 외전)라면 그 갈래가 시작된 턴 (0 = 본편). 마지막 묶음의 시간 표지만 본다 — 대사 속 가정문 · 건너뛴 구간 · 이어받은 요약은 경계가 아니다 */
export function storyBranchStart(mem: Mem, every: number): number {
  const T = mem.turns.length, chapters = mem.chunks.filter(s => !s.carried && s.to < T).sort((a, b) => b.to - a.to), last = chapters[0];
  if (!last || T - 1 - last.to > every) return 0;
  let start = -1;
  for (const c of chapters) {
    if (start >= 0 && c.to !== start - 1) break;
    if (!/^WHEN:[ \t]*(?:(?:과거|미래|가상)[ \t]*)?(?:IF[ \t]*(?:시점|외전|세계선|분기)|alternate timeline\b|what-if timeline\b)/im.test(c.text)) break;
    start = c.from;
  }
  return start <= 0 || timelineStart(mem.turns) > start || mem.turns.slice(start).some(t => /(?:본편|본래 시간선)(?:으로|에)?\s*복귀|back to the main timeline/i.test(t.now || '')) ? 0 : start;
}

/** 마지막으로 읽을 수 있는 답과 그대로 맞는 턴 기록 — 기록이 밀렸거나 답이 바뀌었으면 null */
export function lastSceneTurn(mem: Mem, msgs: Msg[], end: number, side: (m: Msg) => boolean): Turn | null {
  for (let i = end - 1; i >= 0; i--) {
    const m = msgs[i]; if (!m || m.role !== 'assistant' || m.hidden || side(m) || !visibleProse(msgText(m)).trim()) continue;
    const t = mem.turns.find(x => x.msgId === m.id && !x.failed); return t && turnMatches(t, m) ? t : null;
  }
  return null;
}
/** 회상을 막아 둔 말이 든 글인가 */
export const mutedText = (mem: Mem, text: string): boolean => { const s = low(text); return list<string>(mem.recallMute).some(w => !!low(w) && s.includes(low(w))); };

/** 마지막으로 보낸 프롬프트의 크기 (장부를 뺀 토큰 · 대화별) — 글 말고 다른 것이 실렸으면 적지 않는다 */
export const promptSizes = new Map<string, number>();
/** 콕 집은 옛 사건의 원문을 넓혀 실을 자리 — 한도나 지난 요청의 크기를 모르면 0 */
export function passageRoom(maxContext: number, maxReply: number, budget: number, previous: number, visible: number): number {
  if (!(maxContext > 0) || !Number.isFinite(previous)) return 0;
  const spare = maxContext - Math.max(maxReply || 0, 2048) - budget - Math.max(previous, visible) - Math.max(4096, maxContext * 0.15);
  return spare > 1200 ? Math.min(600, Math.floor(spare / 4)) : 0;
}
/** 그 기억의 인용이 든 원문 한 토막 — 지금도 원문에 한 번만 그대로 있고, 화면 밖으로 내려간 공개된 말일 때만 */
export function exactPassage(mem: Mem, m: MemItem, msgs: Msg[], onScreen: Set<number>, room: number, banned: string[], side: (m: Msg) => boolean, widen = true): string {
  if (!room || m.visibility !== 'public' || m.misbelief || m.disabled || m.retired || !m.quote || m.manual || (m.tags || []).includes('episode_raw') || m.turn == null || onScreen.has(m.turn)) return '';
  const msg = msgs.find(x => x.id === m.msgId), t = mem.turns[m.turn];
  if (!msg || msg.role !== 'assistant' || side(msg) || (msg.hidden && !msg.memHidden) || !t || t.failed || t.msgId !== msg.id || !turnMatches(t, msg)) return '';
  const prose = visibleProse(msgText(msg)), quote = String(m.quote).trim(), pos = prose.indexOf(quote);
  if (pos < 0 || quote.length < 8 || quote.length > 600 || prose.lastIndexOf(quote) !== pos) return '';
  let passage = quote;
  // 같은 턴에 가려 둔 일이 있으면 앞뒤를 넓히지 않는다
  if (widen && !mem.memories.some(x => x.turn === m.turn && x.id !== m.id && (x.visibility !== 'public' || x.disabled || x.misbelief))) {
    const start = Math.max(prose.lastIndexOf('\n', pos - 1) + 1, pos - 140), end = prose.indexOf('\n', pos + quote.length);
    passage = prose.slice(start, Math.min(end < 0 ? prose.length : end, pos + quote.length + 140)).trim();
  }
  if (tokens(passage) > room) passage = quote;
  return tokens(passage) > room || /[<>]|\{\{|\[OOC/i.test(passage) || INTIMATE_RE.test(passage) || (banned.length && hasPhrase(passage, banned)) || mutedText(mem, passage) ? '' : passage;
}
