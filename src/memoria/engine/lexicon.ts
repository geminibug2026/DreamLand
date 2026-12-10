// 회상의 낱말 축 · 채팅 말 단서 · 이름 경계 — 모델을 부르지 않는 도구들 (기억 · 서약 · 인물 카드의 모양 그대로 받는다)
import type { Bond, CastCard, Mem, MemItem, Pledge, Summary } from '../types';
import { conceptTags, wordsOf, jaStems, enStems, looseStem, verbStems, wordStem, toSimp, cjkStop, enStop, isStopWord, evalKoCue, groundedIn, setSimpMode, hanCanon, phoneticKey, koCommon } from '../craft';
import { DIM, cleanStr, getStringHash, indexText, low, mainScript, normLockKind, overlap, tokenizeForEmbedding, vec, clearWordCaches } from './base';

/* ------------------------------------------------------------
 * 이름 경계
 * ------------------------------------------------------------ */

/** 이름 뒤에 붙는 조사 · 부름 꼬리 */
export const NAME_TAIL = '(?:은|는|이|가|을|를|의|에|에서|에게서|한테서|도|만|와|과|랑|이랑|하고|에게|한테|께|처럼|보다|까지|부터|로|으로|네|씨|님|군|양|아|야|이야|이가|이는|이를|이의|이와|이도|이하고|이에게|이한테|이처럼|이보다|이네)?';
const nameInRx = new Map<string, RegExp>();
const nameRx = (key: string, make: () => RegExp) => { let rx = nameInRx.get(key); if (!rx) { if (nameInRx.size > 600) nameInRx.clear(); rx = make(); nameInRx.set(key, rx); } return rx; };
const escRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 글(소문자)에 그 이름이 나오는가 — 두 글자 이하 이름은 낱말 경계를 본다 ("보라"가 "보라색 · 바라보라"에, "유리"가 "유리창"에 걸리지 않게. 뒤에 붙는 조사는 허용) */
export function nameIn(hay: string, name: string): boolean {
  if (!hay || !name) return false;
  const esc = escRx(name);
  // 로마자 이름: 넉 자 이상은 그대로, 짧은 것("al · li")은 낱말 경계로 ("finally · like" 속에 걸리지 않게)
  if (/^[a-z0-9 ]+$/.test(name)) return name.length >= 4 ? hay.includes(name) : nameRx(`l:${name}`, () => new RegExp(`(?:^|[^a-z0-9])${esc}(?![a-z0-9])`)).test(hay);
  // 한 글자 한자 이름("蓮 · 葵")은 다른 한자 낱말 속("睡蓮")이 아닐 때만
  if (/^\p{Script=Han}$/u.test(name)) return nameRx(`h:${name}`, () => new RegExp(`(?:^|[^\\p{Script=Han}])${esc}(?:$|[^\\p{Script=Han}])`, 'u')).test(hay);
  // 한자 · 가나 이름은 띄어 쓰지 않는 글에 붙어 나온다 (「美奈は」 · 「李明笑了」) — 낱말 경계를 볼 수 없어 그대로 찾는다
  if ([...name].length >= 3 || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name)) return hay.includes(name);
  // 조사가 둘 겹쳐도 ("보라랑은 · 리아한테도") 그 사람이다
  return nameRx(`k:${name}`, () => new RegExp(`(?:^|[^\\p{L}\\p{N}])${esc}${NAME_TAIL}(?:은|는|도|만|의|요)?(?![\\p{L}\\p{N}])`, 'u')).test(hay);
}
/** 인물 카드의 이름 · 다른 이름이 글에 나오는가 — 두 글자 이하는 낱말 경계로, 한 글자 한글 별명도 ("린"이 "기린"에 걸리지 않게) */
export function cardNamedIn(hay: string, c: Pick<CastCard, 'name' | 'aka'> | null | undefined): boolean {
  return [c?.name, ...(c?.aka || [])].some((n, i) => {
    const x = low(n || '');
    // 한 글자 한자는 카드 본래 이름일 때만 ("蓮") — 다른 이름 한 글자 한자는 너무 흔하게 걸린다
    return !!x && ([...x].length >= 2 || /^[가-힣]$/.test(x) || (i === 0 && /^\p{Script=Han}$/u.test(x))) && nameIn(hay, x);
  });
}
/** 합치기 · 접기로 사라진 사람 — 넣은 글 둘 이상에(또는 기준 글에) 나온 카드 인물이 새 글 어디에도 없으면 (모델 호출 없음) */
export function peopleLost(mem: Pick<Mem, 'cast'> | null | undefined, src: string[], text: string, anchor = ''): string[] {
  const lowText = low(text), lowSrc = src.map(t => low(t)), lowAnchor = low(anchor), out: string[] = [];
  for (const c of mem?.cast || []) {
    if (c.disabled) continue;
    const names = [c.name, ...(c.aka || [])].map(n => low(n)).filter(n => [...n].length >= 2);
    if (!names.length || names.some(n => nameIn(lowText, n))) continue;
    const seen = lowSrc.filter(t => names.some(n => nameIn(t, n))).length;
    if (seen >= 2 || (lowAnchor && names.some(n => nameIn(lowAnchor, n)))) out.push(c.name);
  }
  return out.slice(0, 6);
}
/** 일본어 · 중국어 경칭 — 떼어 낸 이름이 이미 카드에 있을 때만 그 사람으로 본다 ("美奈さん" → 美奈, "李明哥" → 李明) */
export const CJK_HONORIFIC_TAIL = /(?:さん|くん|ちゃん|さま|様|殿|どの|氏|せんぱい|先輩|せんせい|先生|哥哥|姐姐|老师|前辈|师兄|师姐|大人|小姐|哥|姐)$/;
/**
 * 자리 표시({{user}} · {{char}})를 실제 이름으로. 카드 · 페르소나 · 로어북 글에 그대로 남아 사서에게 가면
 * 사서가 "{{user}}"를 한 사람의 이름으로 적었다 (관계선 · 상태 · 기억의 인물이 "{{user}}"로 따로 생긴다)
 */
export function fillMacros(text: unknown, user: string, char: string): string {
  let s = String(text ?? '');
  if (user) s = s.replace(/\{\{\s*user\s*\}\}|<user>/gi, user);
  if (char) s = s.replace(/\{\{\s*char\s*\}\}|<bot>|<char>/gi, char);
  return s;
}
/** 한국어 글 속 인물 이름 + 조사("마르코가 · 보라랑은")를 이름만 남긴다 (두 글자 이상 이름 · 별명). 이름 찾기가 아니라 낱말 맞추기에 쓴다 */
export function bareNamesInText(text: unknown, cast: CastCard[], leads: string[]): string {
  const s = String(text || '');
  if (!/[가-힣]/.test(s)) return s;
  const names = [...leads, ...cast.filter(c => !c.disabled).flatMap(c => [c.name, ...(c.aka || [])])]
    .map(n => low(n).trim()).filter(n => /^[가-힣]{2,}$/.test(n)).sort((a, b) => b.length - a.length);
  if (!names.length) return s;
  const tail = new RegExp(`^${NAME_TAIL}(?:은|는|도|만|의|요)?$`);
  return s.replace(/[가-힣]+/g, (w) => {
    for (const n of names) if (w.length > n.length && w.startsWith(n) && tail.test(w.slice(n.length))) return n;
    return w;
  });
}

/* ------------------------------------------------------------
 * 회상의 낱말 축 — 맞은 낱말 · 글자 조각을 그 채팅에서 얼마나 드문지로 무게 매겨 견준다.
 * "었다 · 에서 · 그녀"처럼 어디에나 있는 것은 무게가 저절로 0에 가깝고, "나침반 · 등대 열쇠"처럼 드문 말은 크게 친다.
 * 목록을 박지 않으니 이야기마다, 말마다 맞는다. 서고 기억에 대화 원문(최근 300개)을 더해 세므로 기억이 몇 개 없는 짧은 채팅도 첫 턴부터 맞다.
 * ------------------------------------------------------------ */

/** 글 하나를 쪼갠 결과 */
export interface LexDoc { words: Set<string>; /** 낱말 하나에서 나온 꼴들의 묶음 — 길이를 잴 때 한 낱말로 센다 */ groups?: string[][]; raw: Set<string>; grams: Set<string>; tris: Set<string>; text?: string; low?: string; src?: string; empty?: boolean }
/** 질문 쪽 — 줄기 · 두 글자 조각 · 낱말 그대로 */
export interface LexQuery { stems: Set<string>; grams: Set<string>; raw: Set<string> }
export interface LexStats { sig: string; n: number; wordDf: Map<string, number>; gramDf: Map<string, number>; triDf: Map<string, number>; docs: Map<string, LexDoc>; norms: Map<string, { wn: number; gn: number }>; idf: (df: number) => number }
const LEX_BACKGROUND = 300;
const lexCache = new WeakMap<Mem, LexStats>();
/** 기억은 id로, 대화는 메시지로 쪼갠 결과를 기억해 두고 글이 바뀐 것만 다시 쪼갠다 */
const lexDocCache = new Map<string, LexDoc>();
let lexMesCache = new WeakMap<object, LexDoc>();
const hintFormsCache = new Map<string, string[][]>();   // 회상 단서 글 → 낱말마다의 꼴 (번체 맞추기 꼴이 바뀌면 비운다)

/** 두 글자 조각 (번체 · 간체를 같은 조각으로). 조각은 낱말 안에서만 뜬다 — 띄어 쓴 두 낱말에 걸친 조각("얼마나 가" → 나가)이 엉뚱한 글("유나가")과 맞지 않게 */
export function toCharGrams(text: unknown): Set<string> {
  const g = new Set<string>();
  for (const s of toSimp(low(text)).split(/[^\p{L}\p{N}]+/u)) {
    // 로마자 낱말은 두 글자 조각이 아무 낱말에나 걸린다("hmm" ↔ "summons") — 낱말 축(굴절을 뗀 꼴)에 맡긴다
    if (s.length === 1 || /^[a-z0-9]+$/.test(s)) continue;
    for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2));
  }
  return g;
}
/** 낱말 축의 낱말들 — 낱말 그대로와, 끝의 조사 · '-야 · -이랑'을 뗀 꼴 · 용언 줄기 · 한중일 한자 기준 열쇠(~h:) · 외래어 · 오타 음운 열쇠(~p:)를 함께 넣는다 ("봄에"와 "봄이"가 "봄"에서 만난다) */
export function stemSet(text: unknown, pre: string[] | null = null): Set<string> {
  const out = new Set<string>();
  for (const w of (pre || wordsOf(text))) for (const f of stemForms(w)) out.add(f);
  return out;
}
// 낱말 하나에서 나오는 꼴은 늘 같다 — 기억 · 대화 원문 수천 줄에서 같은 낱말을 거듭 풀지 않게 적어 둔다 (드림랜드: 장부 짓는 시간 줄이기).
// 번체 맞추기 꼴이 바뀌면 syncSimpMode 가 비운다
const formsMemo = new Map<string, string[]>();
function stemForms(w: string): string[] {
  const hit = formsMemo.get(w); if (hit) return hit;
  const out = new Set<string>();
  out.add(w);
  for (const js of jaStems(w)) out.add(js);
  for (const es of enStems(w)) out.add(es);
  const st = looseStem(w); if (st !== w) out.add(st);
  for (const vs of verbStems(w)) out.add(vs);   // 용언 줄기 ("빚졌다" → 빚지 · 빚)
  // 일본 신자체 · 번체 · 간체를 한 열쇠로 (剣=劍=剑, 駅=驛=驿, 长剑 → ~h:剑)
  if (/\p{Script=Han}/u.test(w)) {
    const hc = hanCanon(w); if (hc !== w) out.add(hc);
    const chars = [...hc];
    if (chars.length >= 1 && chars.length <= 3) for (const ch of chars) if (/^\p{Script=Han}$/u.test(ch) && !cjkStop(ch) && !CJK_ONE_CHAR_SKIP.has(ch)) out.add(`~h:${ch}`);
  }
  // 세 글자 넘는 한국어 외래어 · 오타 흔들림의 음운 열쇠 (세바스찬↔세바스챤, 에스더↔에스터, 라벤더↔라벤다)
  if (/^[가-힣]{3,}$/.test(st)) { const pk = phoneticKey(st); if (pk) out.add(`~p:${pk}`); }
  const made = [...out];
  if (formsMemo.size > 60000) formsMemo.clear();
  formsMemo.set(w, made);
  return made;
}
/** 턴 번호 → 그 턴의 장소 (기록이 적은 where) — 기억 요약에 장소가 빠져 있어도 그 장소로 찾게 */
const turnLocMemo = new WeakMap<Mem, { sig: string; map: Map<number, string> }>();
export function turnLocationMap(mem: Mem): Map<number, string> | null {
  const turns = mem?.turns; if (!turns?.length) return null;
  const last = turns[turns.length - 1], sig = `${turns.length}:${last?.msgId || ''}:${last?.where || ''}`;
  const had = turnLocMemo.get(mem); if (had && had.sig === sig) return had.map;
  const map = new Map<number, string>();
  turns.forEach((t, i) => { const loc = String(t?.where || '').trim(); if (loc) map.set(i, loc); });
  turnLocMemo.set(mem, { sig, map });
  return map;
}
/** 낱말 축 · 드문 낱말에 쓰는 기억 글 — 색인 글에 그 턴의 장소를 덧붙인다 (요약에 이미 있으면 그대로) */
export function memIndexText(mem: Mem, m: MemItem): string {
  const text = indexText(m);
  if (m.turn == null || !Number.isFinite(m.turn)) return text;
  const loc = turnLocationMap(mem)?.get(m.turn);
  return loc && !low(m.summary).includes(low(loc)) ? `${text} ${loc}` : text;
}
/** 낱말 안의 세 글자 조각들 (내장 문장 벡터의 조각과 같은 꼴) */
function wordTrigrams(text: unknown, pre: string[] | null = null): Set<string> {
  const out = new Set<string>();
  for (const w of (pre || wordsOf(text))) for (let i = 0; i <= w.length - 3; i++) out.add(w.slice(i, i + 3));
  return out;
}
function lexPieces(text: string): LexDoc {
  const raw = wordsOf(text), words = stemSet(text, raw);   // 한 번 쪼개 세 곳에 나눠 쓴다
  // 낱말 하나에서 나온 꼴들("불렀다 · 불러 · 부르")은 한 묶음 — 길이를 잴 때 활용형이 많은 글이 길게 잡히지 않게
  const groups = [...new Set(raw)].map(w => stemForms(w));   // 읽기만 한다 (적어 둔 꼴을 그대로 나눠 쓴다)
  for (const c of conceptTags(words)) { words.add(c); groups.push([c]); }   // 개념 묶음 ("싸웠다 ↔ 다투었다") — 낱말 축에만
  // (길이를 재는 묶음에는 넣지 않는다 — 넣으면 이름씨가 많은 글일수록 길게 잡혀 점수가 깎인다) 붙여 쓴 말과 띄어 쓴 말을 잇는다 ("생일선물" ↔ "생일 선물") — 이웃한 두 이름씨를 붙인 꼴과, 네 글자 넘는 한 낱말을 같은 조각으로
  const hangul = /^[가-힣]+$/, plain = (w: string) => hangul.test(w) && !koCommon(w) && !LEX_FUNC_LOW.has(w);
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i]; if (!hangul.test(a)) continue;
    const one = looseStem(a), n1 = [...one].length;
    if (n1 >= 4 && n1 <= 6 && plain(one)) { const j = `~j:${one}`; if (!words.has(j)) words.add(j); }
    const b = raw[i + 1];
    if (!b || !hangul.test(b) || looseStem(a) !== a || [...a].length < 2 || [...a].length > 3 || !plain(a)) continue;
    const tail = looseStem(b), n2 = [...tail].length;
    if (n2 < 2 || n2 > 3 || !plain(tail) || verbStems(b).length) continue;
    const j = `~j:${a}${tail}`; if (!words.has(j)) words.add(j);
  }
  return { words, groups, raw: new Set(raw), grams: toCharGrams(text), tris: wordTrigrams(text, raw) };
}
/** 기능어 · 때를 가리키는 말 · 있다 · 없다 같은 줄기 — 그 채팅에서 우연히 드물어도 내용 낱말을 이기지 못하게 무게를 낮춘다 */
export const LEX_FUNC_LOW = new Set(['있', '없', '하', '되', '있다', '있어', '있었', '있었다', '있었어', '있는', '있던', '있고', '있을', '있지', '없다', '없어', '없었', '없었어', '없는', '없던', '없고', '없을', '했다', '한다', '하는', '하고', '됐다', '된다', '지금', '현재', '요즘', '처음', '초반', '예전', '옛날', '최근', '방금', '아까', '직전', '직후', '원래', '어디', '언제', '누구', '누가', '무엇', '무슨', '어떻게', '어떤', '정말', '진짜', '그냥', '다시', '아주', '매우', '너무', '조금', '잠시', '바로', '이제', '아직', '이미', '그래', '알겠어', '잠깐만', 'now', 'currently', 'first', 'originally', 'recently', 'latest', 'where', 'when', 'what', 'who', 'why', 'how']);
/** 개념 묶음 · 한자 열쇠 · 음운 열쇠는 낱말 그대로 맞은 것을 넘지 못하게, 기능어 · 때 말은 내용 낱말을 덮지 못하게 무게를 덜 준다 */
export const lexTermWeight = (t: string) => (t.startsWith('~j:') ? 0.5 : t.startsWith('~c:') ? 0.65 : t.startsWith('~h:') ? 0.65 : t.startsWith('~p:') ? 0.42 : LEX_FUNC_LOW.has(t) || koCommon(t) ? 0.15 : enStop(t) ? 0.08 : 1);
/** 회상의 배경으로 세는 대화 한 줄 (최신부터, 막간 뺌) — obj 는 캐시 열쇠, raw 는 원문, text 는 보이는 이야기 */
export interface BgLine { obj: object; raw: string; text: () => string }

/** 기억 하나의 낱말 조각 (글이 그대로면 적어 둔 것) */
function memDoc(mem: Mem, m: MemItem): LexDoc & { text: string } {
  const text = memIndexText(mem, m); let d = lexDocCache.get(m.id);
  if (!d || d.text !== text) {
    d = { text, ...lexPieces(text) };
    // 길이는 요약 · 인물 · 꼬리표로만 잰다 — 단서를 많이 단 기억이 글자 그대로 맞은 낱말에서 손해 보지 않게
    if ((m.hints || []).length || (m.cues || []).length || m.quote) d.groups = lexPieces(`${m.summary} ${(m.entities || []).join(' ')} ${(m.tags || []).join(' ')}`).groups;
    lexDocCache.set(m.id, d);
  }
  return d as LexDoc & { text: string };
}
/** 대화 원문 한 줄의 낱말 조각 (원문이 그대로면 적어 둔 것) */
function lineDoc(c: BgLine): LexDoc & { empty?: boolean } {
  let d = lexMesCache.get(c.obj);
  if (!d || d.src !== c.raw) { const text = c.text(); d = { src: c.raw, empty: !text.trim(), ...lexPieces(text) }; lexMesCache.set(c.obj, d); }
  return d;
}
/** 드림랜드: 한가할 때 미리 — 회상이 처음 돌 때 기억 · 대화 원문 수천 줄을 한꺼번에 푸느라 첫 보내기가 멈추던 것. 회상이 직접 풀 때와 같은 것을 같은 자리에 적어 둔다 */
export const warmLexDoc = (mem: Mem, m: MemItem) => { memDoc(mem, m); };
export const warmLexLine = (c: BgLine) => !lineDoc(c).empty;
export { LEX_BACKGROUND };
const dfState = new WeakMap<Mem, { wordDf: Map<string, number>; gramDf: Map<string, number>; triDf: Map<string, number>; used: Map<LexDoc, number> }>();
/** 서고 기억 + 대화 원문(최신 300개)으로 센 낱말 · 조각의 드문 정도. total: 대화 메시지 수 (다시 셀지 가늠한다) */
export function lexStats(mem: Mem, active: MemItem[], bg: BgLine[], total: number): LexStats {
  // 회상 단서 · 채팅 말 단서 · 인용 · 꼬리표 · 턴 장소가 바뀌어도 다시 센다
  const sig = `${mem.id}|${Math.floor(total / 8)}|${mem.turns?.length || 0}|${active.length}|${active.reduce((n, m) => n + String(m.summary || '').length + (m.entities || []).length + (m.hints || []).length * 7 + (m.cues || []).length * 13 + String(m.quote || '').length + (m.tags || []).length * 3, 0)}`;
  const old = lexCache.get(mem); if (old?.sig === sig) return old;
  const docs = new Map<string, LexDoc>(), used = new Map<LexDoc, number>();
  const count = (d: LexDoc) => { used.set(d, (used.get(d) || 0) + 1); };
  const alive = new Set<string>();
  for (const m of active) { const d = memDoc(mem, m); alive.add(m.id); docs.set(m.id, d); count(d); }
  if (lexDocCache.size > alive.size * 2 + 200) for (const id of lexDocCache.keys()) if (!alive.has(id)) lexDocCache.delete(id);
  let n0 = 0;
  for (const c of bg) {
    if (n0 >= LEX_BACKGROUND) break;
    if (!c.raw) continue;
    const d = lineDoc(c);
    if (d.empty) continue;
    count(d); n0++;
  }
  // 드림랜드: 낱말 · 조각 수를 턴마다 처음부터 다시 세지 않는다 — 지난번에 센 글 가운데 빠진 글은 빼고 새 글만 더한다 (센 수는 처음부터 센 것과 같다.
  // 기억 수천 개를 턴마다 다시 세던 것이 보내기 한 번의 가장 큰 몫이었다)
  let st = dfState.get(mem);
  const bump = (d: LexDoc, k: number) => {
    const add = (df: Map<string, number>, set: Set<string>) => { for (const t of set) { const v = (df.get(t) || 0) + k; if (v > 0) df.set(t, v); else df.delete(t); } };
    add(st!.wordDf, d.words); add(st!.gramDf, d.grams); add(st!.triDf, d.tris);
  };
  if (!st) { st = { wordDf: new Map(), gramDf: new Map(), triDf: new Map(), used: new Map() }; dfState.set(mem, st); }
  for (const [d, k] of st.used) { const k2 = used.get(d) || 0; if (k > k2) bump(d, k2 - k); }
  for (const [d, k] of used) { const k1 = st.used.get(d) || 0; if (k > k1) bump(d, k - k1); }
  st.used = used;
  const { wordDf, gramDf, triDf } = st;
  const n = active.length + n0, idfOf = new Map<number, number>();
  const idf = (df: number) => { let v = idfOf.get(df); if (v === undefined) { v = Math.log((n + 1) / (df + 0.5)); idfOf.set(df, v); } return v; };
  const norm = (set: Set<string>, df: Map<string, number>) => { let s2 = 0; for (const t of set) { const w = idf(df.get(t) || 0) * lexTermWeight(t); s2 += w * w; } return Math.sqrt(s2) || 1; };
  const norms = new Map<string, { wn: number; gn: number }>();
  // 낱말 쪽 길이: 낱말 하나에서 나온 꼴 가운데 가장 무거운 것 하나로 센다
  const wordNorm = (d: LexDoc) => {
    if (!d.groups) return norm(d.words, wordDf);
    let s2 = 0;
    for (const g of d.groups) { let top = 0; for (const t of g) { const w = idf(wordDf.get(t) || 0) * lexTermWeight(t); if (w > top) top = w; } s2 += top * top; }
    return Math.sqrt(s2) || 1;
  };
  for (const [id, d] of docs) norms.set(id, { wn: wordNorm(d), gn: norm(d.grams, gramDf) });
  const out: LexStats = { sig, n, wordDf, gramDf, triDf, docs, norms, idf };
  lexCache.set(mem, out);
  return out;
}
/** 낱말 축 캐시를 버린다 (단서를 새로 채웠을 때) */
export const dropLexStats = (mem: Mem) => { lexCache.delete(mem); };

// 물음 쪽 무게는 기억마다 같다 — 회상 한 번에 한 번만 셈해 둔다
interface PrepSide { terms: string[]; w2: number[]; qq: number; root: number }
interface Prep { L: LexStats; w: PrepSide; g: PrepSide | null; raw: string[]; rawStem: string[]; grams: string[]; rawSize: number; gramSize: number }
const lexPrepCache = new WeakMap<LexQuery, Prep>();
function prepLexSide(L: LexStats, x: LexQuery): Prep {
  const had = lexPrepCache.get(x); if (had && had.L === L) return had;
  const build = (set: Set<string>, df: Map<string, number>): PrepSide => {
    const terms: string[] = [], w2: number[] = []; let qq = 0;
    for (const t of set) { const f = df.get(t) || 0; if (!f) continue; const w = L.idf(f) * lexTermWeight(t); qq += w * w; terms.push(t); w2.push(w * w); }
    return { terms, w2, qq, root: Math.sqrt(qq) };
  };
  const raw = [...x.raw];
  const p: Prep = { L, w: build(x.stems, L.wordDf), g: x.grams.size >= 2 ? build(x.grams, L.gramDf) : null, raw, rawStem: raw.map(wordStem), grams: [...x.grams], rawSize: x.raw.size, gramSize: x.grams.size };
  lexPrepCache.set(x, p);
  return p;
}
/** 무게 매긴 겹침 (0~1). 채팅 어디에도 없는 질문 낱말은 셈에서 뺀다 */
function preparedOverlap(p: PrepSide, docSet: Set<string>, docNorm: number) {
  if (!p.qq) return 0; let num = 0;
  for (let i = 0; i < p.terms.length; i++) if (docSet.has(p.terms[i])) num += p.w2[i];
  return num / (p.root * docNorm);
}
/** 무게 없이 센 예전 겹침 (낱말 일치 · 두 글자 조각 일치) */
function preparedPlain(p: Prep, d: LexDoc) {
  let w = 0, g = 0;
  if (p.rawSize && d.raw.size) { let hit = 0; for (let i = 0; i < p.raw.length; i++) if (d.raw.has(p.raw[i]) || d.words.has(p.rawStem[i])) hit++; w = hit / Math.sqrt(p.rawSize * d.raw.size); }
  if (p.gramSize >= 6 && d.grams.size >= 6) { let hit = 0; for (let i = 0; i < p.grams.length; i++) if (d.grams.has(p.grams[i])) hit++; g = (hit / Math.sqrt(p.gramSize * d.grams.size)) * 0.9; }
  return Math.max(w, g);
}
/**
 * 낱말 축 점수. 드문 말이 맞으면 크게, 흔한 말만 겹치면 예전 셈의 절반까지만 —
 * 다른 단서가 없을 때 주인공 이름 정도로도 후보에는 남는다. q: 질문, t: 짧은 입력일 때 장면 끝 (없으면 null)
 */
export function lexScore(L: LexStats, id: string, q: LexQuery, t: LexQuery | null): number {
  const d = L.docs.get(id), nm = L.norms.get(id); if (!d || !nm) return 0;
  const one = (x: LexQuery) => { const p = prepLexSide(L, x); return Math.max(Math.max(preparedOverlap(p.w, d.words, nm.wn), p.g ? preparedOverlap(p.g, d.grams, nm.gn) * 0.9 : 0), preparedPlain(p, d) * 0.5); };
  return Math.max(one(q), t ? one(t) * 0.8 : 0);
}
/** 단서 글의 낱말마다의 꼴 (두 글자 이상, 또는 활용형에서 뽑은 한 글자 용언 줄기 "줬다" → 주) — 같은 글이면 한 번만 쪼갠다 */
export function hintForms(hl: string): string[][] {
  let f = hintFormsCache.get(hl);
  if (!f) { if (hintFormsCache.size > 6000) hintFormsCache.clear(); f = wordsOf(hl).map(w => [...stemSet(w)].filter(t => [...t].length >= 2 || (t !== w && /^[가-힣]$/.test(t) && !ONE_CHAR_SKIP.has(t)))); hintFormsCache.set(hl, f); }
  return f;
}
/**
 * 질문 쪽 내장 문장 벡터 — vec 와 같은 조각을 쓰되, 낱말 · 세 글자 조각마다 그 채팅에서 드문 정도(0~1)를 곱한다.
 * 모든 기억 · 대사에 흔한 것은 0에 가깝고, 몇 군데에만 나오는 것은 1에 가깝다. 기억 쪽 벡터는 그대로다
 */
export function queryVecOf(text: unknown, L: LexStats | null): Float32Array {
  if (!L || L.n < 4) return vec(text);
  const top = Math.log((L.n + 1) / 0.5);
  // 서고에도 최근 대화에도 없는 낱말은 맞을 기억이 거의 없다 — 아주 옛 대사에만 남은 말일 수 있어 0으로 지우지는 않고 조금만 남긴다
  const rare = (df: number, none = 0.1) => (df ? Math.max(0.05, L.idf(df) / top) : none);
  const v = new Float32Array(DIM);
  for (const [tok, w0] of tokenizeForEmbedding(text)) {
    const kind = tok[0], body = tok.slice(2);
    const w = kind === 'w' || kind === 's' ? w0 * rare(L.wordDf.get(body) || 0) : kind === 't' ? w0 * rare(L.triDf.get(body) || 0, 0.15) : kind === 'c' ? w0 * 0.5 : w0;
    const h1 = getStringHash(tok) >>> 0, h2 = getStringHash(tok, 1337) >>> 0;
    v[h1 % DIM] += ((h2 & 1) ? 1 : -1) * w;
  }
  let nrm = 0; for (let i = 0; i < DIM; i++) nrm += v[i] * v[i]; nrm = Math.sqrt(nrm) || 1;
  for (let i = 0; i < DIM; i++) v[i] /= nrm;
  return v;
}
/**
 * 물음의 내용 낱말이 이 기억에 실제로 들어 있는가.
 * 낱말 축 점수는 서고에 없는 낱말을 셈에서 빼고 매긴다 — 그래서 이야기와 상관없는 물음("포르투갈의 수도가 어디야?")은
 * 남은 흔한 말("어디 · is · the")만으로 높은 점수를 받는다. 실을지 말지는 이쪽으로 가린다
 */
/** 어느 기억에나 나오는 사람의 이름 낱말 · 글자 조각 — 내용이 닿았는지 볼 때 빼고 센다 */
export interface CommonNames { words: Set<string>; grams: Set<string>; has(t: string): boolean }
/** skip: 빼고 셀 흔한 이름. min: 서로 다른 낱말이 몇 개 닿아야 하나 — 같은 낱말의 다른 꼴("식탁 · 식탁에서")은 하나로 센다 */
export function lexContentHit(L: LexStats, id: string, q: LexQuery, skip: CommonNames | null = null, min = 1): boolean {
  const d = L.docs.get(id); if (!d) return false;
  const seen = new Set<string>();
  for (const t of q.stems) {
    if (t.startsWith('~p:') || t.startsWith('~j:') || !d.words.has(t) || lexTermWeight(t) < 0.4 || skip?.has(t)) continue;
    const n = [...t].length;
    if (!(t.startsWith('~') || (/^[a-z0-9]+$/.test(t) ? n >= 3 : /\p{Script=Han}/u.test(t) ? true : /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(t) ? n >= 3 : n >= 2))) continue;
    seen.add(t.startsWith('~') ? t : /^[a-z0-9]+$/.test(t) ? t.slice(0, 4) : [...t].slice(0, 2).join(''));   // 영어는 앞 네 글자로 묶는다
    if (seen.size >= min) return true;
  }
  if (min > 1) return false;
  let shared = 0;
  // 흔한 이름을 뺄 때는 글자 조각 둘로는 모자라다 — 이름에 붙은 조사("온의 · 겸이")와 어미("했다")만 겹쳐도 둘은 채운다
  for (const g of q.grams) if (d.grams.has(g) && !skip?.grams.has(g) && ++shared >= (skip?.grams.size ? 5 : 2)) return true;
  return false;
}
/** 두 기억의 낱말 겹침 (자카드) — 틀만 같은 기억을 가린다 */
export function tokenSim(L: LexStats, a: string, b: string): number {
  const x = L.docs.get(a)?.words, y = L.docs.get(b)?.words; if (!x?.size || !y?.size) return 0;
  let hit = 0; for (const w of x) if (y.has(w)) hit++;
  return hit / (x.size + y.size - hit);
}

/** 한 글자 이름씨로 겹낱말 끝을 맞출 때 쓰지 않는 말 (대명사 · 의존명사 · 부사 · 맞장구) */
export const ONE_CHAR_SKIP = new Set(['그', '이', '저', '것', '거', '걸', '게', '건', '수', '때', '데', '줄', '중', '말', '일', '한', '두', '세', '네', '더', '다', '안', '못', '왜', '뭐', '뭘', '날', '널', '난', '넌', '내', '너', '나', '또', '좀', '잘', '곧', '늘', '참', '꽤', '막', '딱', '응', '어', '아', '야', '음', '흠', '예', '채', '척', '듯', '뿐', '쯤', '셈', '바', '곳', '등', '분', '번', '개', '명', '살', '년', '월', '시', '대', '권', '잔', '장', '벌', '층', '호', '쪽', '편', '측', '앞', '뒤', '위', '밑', '옆', '속', '밖', '들']);
/** 한 글자 한자로 겹낱말 끝을 맞출 때 쓰지 않는 말 (때 · 사람 · 크기 · 방향처럼 어디에나 붙는 글자) */
export const CJK_ONE_CHAR_SKIP = new Set(['日', '月', '年', '天', '夜', '时', '時', '人', '事', '手', '心', '目', '口', '家', '门', '門', '话', '話', '声', '聲', '色', '气', '氣', '力', '次', '回', '番', '点', '點', '面', '边', '邊', '方', '处', '處', '样', '樣', '种', '種', '大', '小', '老', '新', '旧', '舊', '好', '长', '長', '短', '高', '低', '多', '少', '早', '晚', '快', '慢', '冷', '热', '熱', '中', '前', '后', '後', '今', '本', '分', '物', '者', '子']);
/** 물음이라도 이것만 있으면 무엇을 콕 집은 물음이 아니다 (맞장구 · 이음말 · 의문사) */
export const ASK_FILLER = new Set(['그래서', '그럼', '그러면', '근데', '그런데', '진짜', '정말', '아니', '그래', '뭐야', '뭔데', '뭐해', '뭐라고', '거야', '건데', '어째서', '왜요', '어떻게', '어디', '언제', '누구', '누가', '무엇', '무슨', '얼마',
  'really', 'well', 'then', 'okay', 'right', 'what', 'where', 'when', 'who', 'why', 'how', 'that', 'this', 'there',
  'そう', 'うん', 'ええ', 'まあ', 'ちょっと', '本当', 'ほんと', 'それで', 'だから', 'じゃあ', '嗯', '哦', '好', '好的', '真的', '然后', '所以', '但是', '干嘛', '怎么了', '是吗', '对吗']);
/** 여러 낱말 회상 단서를 줄기로 견줄 때 내용 낱말로 치지 않는 말 */
export const HINT_FILLER = new Set(['어디', '어디서', '어디로', '언제', '누구', '누가', '무엇', '무슨', '뭐라', '뭐라고', '어떻게', '어떤', '얼마', '그때', '그거', '그건', '이거', '저거', '지금', '아직', '우리', '그날', '그게', '있어', '있지', '했지', '했어', '갔지', '였지', '이었지', 'what', 'where', 'when', 'who', 'how', 'that', 'this', 'did', 'was']);
// 한 글자 용언 줄기에 어미가 붙은 꼴 ("파는 · 오던 · 가면") — 조사를 뗀 한 글자 이름씨("파")로 읽지 않는다
// (‘-ㄹ래’는 받침이 붙은 한 글자로 쓰인다 — 「갈래 · 볼래」. 낱자 ㄹ을 이어 적은 꼴은 실제 글에 나오지 않아 따로 적는다)
export const ONE_SYL_VERB_FORM = /^(?:(?:가|오|파|사|보|주|타|쓰|크|치|내|세|매|두|누|지|되|하|서|자)(?:는|던|니|면|고|며|자|요|서|지|네|라|렴|줘)|(?:갈|올|팔|살|볼|줄|탈|쓸|클|칠|낼|셀|맬|둘|눌|질|될|할|설|잘)래|(?:먹|잡|받|찾|앉|읽|입|벗|씻|닫|묻|믿|죽|웃|놓|넣|낳|심|숨|걷|듣|싣|줍|굽|돕|눕|덮|깎|닦|볶|꺾|섞|찢|쫓|뱉|맡|짓|젓|긋|빗|뽑|씹|접|감|참|품|삼|담|남|넘)(?:은|는|던|고|며|을|니|지))$/;
// 겹낱말 끝에 뜻 없이 흔히 붙는 글자 — "물"은 "식물 · 건물 · 선물"과, "법"은 "맞춤법"과 같은 말이 아니다. 이런 글자는 세 글자 넘는 겹낱말("수돗물")에서만 끝 글자로 견준다
export const ONE_CHAR_TAILISH = new Set(['물', '법', '일', '말', '길', '집', '방', '문', '점', '선', '장', '원', '자', '기', '도', '지', '사', '수', '실', '인', '관', '부', '비']);
// 한 글자로 줄어든 용언 꼴 ("뭐 해" · "이리 와") — 겹낱말 끝("화해 · 평화")과 견주지 않는다
export const ONE_CHAR_VERB = new Set(['법', '같', '오', '헐', '엥', '에', '해', '돼', '봐', '줘', '와', '가', '써', '서', '자', '펴', '켜', '져', '쳐', '된', '껴', '쥔', '타', '치', '둔', '핀', '낀', '쓴', '큰', '딴', '싼', '짠', '낸', '댄', '없', '있']);
// 기억이 무엇의 상태를 정하거나 바꾸는가 (사서가 적는 갈래)
export const MEMORY_ASPECTS = ['job', 'home', 'relationship', 'looks', 'owner', 'plan'];
// 또렷이 맞은 기억이 있으면, 그 몇 배에 못 미치는 기억은 자리가 남아도 싣지 않는다
export const RECALL_KEEP_RATIO = 0.5;
/** 어느 글에나 나오는 풀이말 줄기 — 이것이 맞았다고 내용이 맞은 것은 아니다 */
export const COMMON_VERB_STEM = new Set(['하', '되', '있', '없', '이', '아니', '가', '오', '보', '주', '받', '같', '말하', '알', '모르', '싶', '않', '못하', '나', '내', '두', '놓', '지', '들', '만들', '생기', '나오', '들어가', '나가', '보이', '대하', '위하', '그러', '이러', '어떻', '그렇', '좋', '싫', '크', '작', '많', '적']);
// 어느 장면에서나 흔히 나오는 넓은 범주·일상 낱말 — 인물 일치 없이 혼자서는 기억을 콕 집는 신호(ownCue · rareWords)로 치지 않는다
export const BROAD_CUE = new Set([
  '음식', '식사', '음료', '간식', '날씨', '기분', '얼굴', '머리', '모습', '사이', '관계', '시간', '아침', '점심', '저녁', '오후', '일상', '건강', '대화', '이야기', '생각', '마음', '사람', '외출', '휴식', '가게', '거리', '집', '방', '옷', '몸', '손', '눈', '일', '직장', '돈', '물', '밤', '오늘', '어제', '내일', '요즘', '처음', '예전', '고마워', '미안해', '안녕',
  'food', 'drink', 'meal', 'weather', 'mood', 'face', 'hair', 'work', 'job', 'money', 'time', 'home', 'house', 'room', 'clothes', 'health', 'family', 'travel', 'music', 'morning', 'evening', 'night', 'hand', 'eyes', 'body', 'talk', 'life', 'day', 'place', 'thing', 'thanks', 'thank', 'sorry', 'hello', 'please', 'water', 'level', 'world', 'point',
  '食べ物', '食事', '天気', '気分', '顔', '髪', '仕事', 'お金', '時間', '家', '部屋', '服', '朝', '夜', '話', '方法', '今日', '明日',
  '食物', '天气', '心情', '脸', '头发', '工作', '钱', '时间', '家', '房间', '衣服', '早上', '晚上', '说话', '方法', '今天', '明天',
]);
// 무엇의 상태를 묻는가 — 일 · 집 · 사이 · 겉모습 · 물건 주인 · 약속.
// 일상 표현("머리 아프네", "얼굴 빨개졌어", "그 사이에", "어디서 우산 샀더라")에 오탐되지 않도록 상태를 묻는 결만 잡는다
export const ASPECT_ASK: [string, RegExp][] = [
  ['owner', /누가\s*[^?.!]{0,12}(?:가지|갖|간직|지니|들고|보관|맡)|주인이?\s*누구|누구\s*(?:거|것|손)|who (?:has|holds|owns|keeps|is holding|is keeping)|whose|誰が[^?？。]{0,10}(?:持|預)|持ち主|谁[^?？。]{0,8}(?:拿|保管|收)|在谁/],
  ['plan', /(?:언제|몇\s*시|어디서)[^?.!]{0,16}(?:만나|하기로|보기로|모이|열리|약속|출발|예정|가기로|오기로)|약속[^?.!]{0,8}(?:언제|어디|몇\s*시)|when (?:and where |are we |is the |do we )|what time|where are we (?:meeting|supposed)|いつ[^?？。]{0,12}(?:会|集|や)|何時|什么时候|几点/],
  ['job', /무슨\s*일|어떤\s*일|직업|직장|어디서\s*일|일하(?:는|던|고\s*있|였|니|냐|지|나)|맡(?:고\s*있|은\s*(?:일|역할|자리|직책))|근무|벼슬|직책|부서|무슨\s*팀|어느\s*(?:쪽|팀|부서)|for a living|(?:what|where)[^?]{0,20}(?:job|work|working|works|post|duty|assigned)|(?:his|her|their|your)\s+(?:job|occupation|work|post|duty)|どんな仕事|何の仕事|仕事(?:は|って|し)|どこで働|働いて|バイト|勤め|什么工作|在哪儿?工作|上班|职位/],
  ['home', /어디(?:서|에)?\s*(?:살|지내|머물|묵)|사는\s*(?:곳|데|집)|거처|숙소|이사(?:했|갔|온|한|하)|where (?:do|does|did|am|is|are)[^?]{0,20}(?:live|living|stay|staying|sleep|sleeping)|(?:live|living|stay|staying|sleeping) (?:now|these days|nowadays|at first)|住ん|暮らし|泊ま|通って|住在|住哪/],
  ['relationship', /(?:둘|두\s*사람|서로|하고|이랑|랑|와|과)[^?.!]{0,12}(?:사이|관계)|(?:무슨|어떤)\s*(?:사이|관계)|사이(?:가|는|였|야|니|지|인지)|관계(?:가|는|였|야|니)|사귀|연인|약혼|혼사|혼인|결혼|연애|getting along|get along|relationship|between (?:you|them|us|me)|dating|engaged|seeing (?:anyone|someone)|仲(?:が|は|良|悪|直)|関係|付き合|距離感|关系|交往/],
  ['looks', /머리\s*(?:모양|스타일|색|길이|어떻|어땠|어때|길었|짧았|잘랐)|외모|생김새|옷차림|차림새|겉모습|어떻게\s*생겼|(?:얼굴|모습|생김)[^?.!]{0,10}(?:어떻|어땠|어때|생겼|생긴|닮|기억|바뀌|변했)|수염|안경|look(?:s|ing)?\s+like|(?:what\s+(?:does|did|is|was)[^?]{0,20}(?:hair|face|look|appearance|wearing))|髪(?:型|の色|の長さ)|見た目|格好|どんな顔|长什么样|长相|发型|打扮/],
];
/* 이 글이 사람의 "지금 상태"를 바꾸는 말을 담고 있는가 — 갈래마다. 묻는 말(ASPECT_ASK)이 아니라 바뀌었다는 말을 본다 */
export const ASPECT_SHIFT: [string, RegExp][] = [
  ['job', /취직|이직|퇴사|퇴직|사직|사표|해고|잘렸|그만뒀|그만두|승진|발령|입사|첫\s*출근|새\s*(?:직장|일자리|가게)|일하(?:게|기로)|(?:로|으로)\s*옮겼|옮기(?:게|기로)|\b(?:hired|fired|quit|resign(?:ed|s)?|promoted|transferred|laid off|new job|started work(?:ing)?)\b/],
  ['home', /이사|이삿짐|입주|자취|하숙|들어와\s*살|같이\s*살|함께\s*살|나가\s*살|얹혀\s*살|머물(?:게|기로)|지내(?:게|기로)|\b(?:mov(?:ed|es|ing) (?:in|out|into|to)|new (?:place|apartment|house|flat)|lives? with|staying (?:at|with))\b/],
  ['looks', /머리(?:를|카락을?)?[^.!?\n]{0,14}(?:잘랐|자르|잘라|깎|염색|길렀|밀었)|숏컷|단발|삭발|염색|수염|흉터|문신|피어싱|\b(?:cut (?:his|her|their|my|your) hair|haircut|dyed|shaved|scar|tattoo|pierc)/],
  ['owner', /건네|넘겨|돌려\s*(?:주|줬|받)|빼앗|압수|잃어버|훔쳤|훔치|선물|맡겼|맡기|\b(?:gave|handed|returned|took|stole|lost|confiscated)\b/],
];
// 일상 인사·날씨·안부·식사 잡담 — 사람 이름만 겹치고 내용이 안 맞은 기억을 억지로 끌고 오지 않게 거른다
export const CASUAL_SMALLTALK_RE = /(?:잘\s*잤|잘\s*자|안녕|좋은\s*(?:아침|하루|저녁|밤)|날씨\s*(?:좋|춥|덥|흐리|맑|시원)|배고프|배고파|배고픈|뭐\s*먹을|밥\s*먹었|점심\s*뭐|저녁\s*뭐|기분\s*(?:좋|나쁘|어때)|좋아\s*보이|피곤하|피곤해|괜찮아\?|별일\s*없|수고했|고마워|고맙|미안해|^\s*(?:thanks|thank you|thx|hello|hi|hey|ok|okay|sure|yep|yeah)\s*[.!~?]*$|good\s+(?:morning|night|evening)|how\s+are\s+you|nice\s+weather|what\s+should\s+we\s+eat|are\s+you\s+hungry|おはよう|おやすみ|元気|いい天気|お腹すい|ありがとう|早上好|晚安|天气真好|吃什么|谢谢)/i;

export const FIRST_PERSON_RE = /(?:^|[^가-힣])(?:나|내|내가|나는|난|나를|날|나한테|나랑|나도|저|제|제가|저는|전|저를|저한테|우리)(?![가-힣])|\b(?:i|i'm|i've|i'd|me|my|mine|myself)\b|俺|僕|私|わたし|あたし|我/i;
// 사람 자체를 묻는 말
export const ABOUT_PERSON_RE = /어떤\s*(?:사람|애|분|녀석|놈|아이)|누구(?:야|지|니|냐|였|예요|인지)|에\s*대해|what kind of (?:person|man|woman|guy|girl)|who (?:is|was|are)\b|tell me about|what do (?:you|we) know about|どんな(?:人|奴|子)|誰(?:だ|な|です)|について|什么样的人|是谁|关于/;
export const KO_FILLER_RE = /^(?:하하|히히|호호|흐흐|아하|오호|우와|아이고|어머|진짜|정말|그냥|잠깐|잠깐만|잠시|잠시만|덕분|고마워|고맙|미안|죄송|안녕|알겠|그래|그럼|글쎄|아니|맞아|좋아|싫어|괜찮)/;
export const EN_CHATTER = new Set(['good', 'nice', 'great', 'okay', 'thanks', 'thank', 'haha', 'really', 'well', 'slow', 'hold', 'second', 'morning', 'night', 'today', 'funny', 'sure', 'right', 'yeah', 'sorry', 'please', 'wait', 'just', 'take', 'saved', 'sleep', 'slept']);
export function askedAspects(queryLower: string): string[] {
  const out: string[] = [];
  for (const [name, re] of ASPECT_ASK) if (re.test(queryLower)) out.push(name);
  return out;
}

/* ------------------------------------------------------------
 * 번체 → 간체 맞추기 — 채팅 단위로 정한다 (일본어 채팅에서는 끈다)
 * ------------------------------------------------------------ */

/**
 * 일본어 채팅인가 — 최근 대화 열두 개(texts), 대화가 없으면 서고 글 · 인물 이름으로 잰다.
 * 가나가 한자의 4분의 1 이상이고 한글이 가나의 세 배를 넘지 않으면 일본어. 가나가 없거나 아주 적으면 아니다. 그 사이는 지난번 판정을 따른다
 */
export function japaneseChat(mem: Mem | null | undefined, texts: string[]): boolean {
  const parts = texts.slice(0, 12);
  if (!parts.length && mem) {
    for (const m of (mem.memories || []).slice(-20)) parts.push(`${m.summary || ''} ${m.quote || ''} ${(m.hints || []).join(' ')} ${(m.cues || []).join(' ')}`);
    for (const c of (mem.cast || [])) parts.push(`${c.name || ''} ${(c.aka || []).join(' ')}`);
  }
  const t = parts.join(' ');
  const kana = (t.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []).length, han = (t.match(/\p{Script=Han}/gu) || []).length, hangul = (t.match(/[가-힣]/g) || []).length;
  if (!kana || hangul > kana * 3 || kana * 8 < han) return false;
  if (kana >= 3 && kana * 4 >= han) return true;
  return mem?.simpMode === 'ja';
}
/** 이 채팅의 번체 맞추기 판정을 적용한다. 꼴이 바뀌면 낱말 · 벡터 캐시를 비운다 (모델 호출 없음). 반환: 서고에 적힌 판정이 바뀌었는가 (부른 쪽이 저장한다) */
export function syncSimpMode(mem: Mem, texts: string[]): boolean {
  const ja = japaneseChat(mem, texts);
  if (setSimpMode(!ja)) { clearWordCaches(); lexDocCache.clear(); hintFormsCache.clear(); formsMemo.clear(); lexMesCache = new WeakMap(); lexCache.delete(mem); }
  if ((mem.simpMode === 'ja') === ja) return false;
  if (ja) mem.simpMode = 'ja'; else delete mem.simpMode;
  lexCache.delete(mem);
  return true;
}

/* ------------------------------------------------------------
 * 채팅 말 단서 — 요약 언어가 채팅 언어와 다를 때(한국어 채팅 · 영어 요약) 기억 · 서약에 채팅 말로 된 찾기 낱말을 남긴다 (모델 호출 없음)
 * ------------------------------------------------------------ */

// 한 글자 한자 뒤에 와도 이름씨로 보는 말 — 조사와 だ · です 같은 맺음 ("駅|の · 鍵|だ · 鈴|です · 剣|しか")
const JA_FOLLOW_PARTICLE = new Set(['の', 'を', 'に', 'で', 'は', 'が', 'と', 'へ', 'も', 'や', 'か', 'から', 'まで', 'より', 'だけ', 'など', 'って', 'だ', 'です', 'でし', 'じゃ', 'なら', 'しか', 'こそ', 'さえ', 'くらい', 'ぐらい', 'ばかり']);
// 한 글자 한자 뒤에 '한자 + い · え단 히라가나'가 붙으면 겹친 동사의 앞뿌리다 ("煮|詰め · 取|り戻"). "駅|近く"는 아니다
const JA_COMP_VERB_TAIL = /^\p{Script=Han}[いきしちにひみりぎじびぴえけせてねへめれげぜでべぺっ]/u;
// 조사와 모양이 같은 오쿠리가나 (広が · 向か · 変わ) 와, 그 다음에 오는 활용 끝
const JA_OKURI_PARTICLE = new Set(['が', 'か', 'わ']);
const JA_OKURI_END = /^(?:っ|った|って|る|り|れ|ろ|ら|ん|ない|なかっ)$/u;
export const KO_SOFT_END = /(?:고|면|며|서|게|히|도록|지만|는데|려고)$/;
// '-로'로 끝나 조사가 붙은 이름씨처럼 보이는 어찌씨와, 홀로 쓰이지 않는 매인 이름씨 · 묻는 말 — 찾기 낱말로 쓸모가 없다
const KO_CUE_ADVERB = new Set(['그대로', '제대로', '스스로', '따로', '함부로', '저절로', '홀로', '억지로', '새로', '바로', '별로', '주로', '정말로', '진짜로', '마음대로', '멋대로', '그대', '때문', '동안', '정도', '대신', '덕분', '만큼', '그동안', '사이', '어떻게', '얼마나', '어째서', '무슨', '어느', '어디', '언제', '누가', '뭐', '왜', '몰래', '임시']);
export const CUE_SKIP = new Set(['그', '그녀', '그는', '그들', '우리', '나', '너', '당신', '자신', '여기', '거기', '저기', '지금', '그때', '이제', '오늘', '정말', '진짜', '조금', '다시', '모두', '서로', '무엇', '누구', 'she', 'her', 'his', 'him', 'they', 'them', 'here', 'there']);

/** 단서를 고를 때 보는 채팅 — 최근 대화 200개의 보이는 글(소문자)과, 조사와 함께 쓰인 적 있는 한국어 낱말(이름씨라는 증거) */
export interface ChatSense { low: string[]; noun(): Set<string> }
let senseMemo: { key: string; sense: ChatSense } | null = null;
/** key: 대화 id · 메시지 수 (대화가 늘 때만 다시 읽는다). texts: 최근 보이는 글 (최신부터) */
export function chatSense(key: string, texts: () => string[]): ChatSense {
  if (senseMemo?.key === key) return senseMemo.sense;
  const lowTexts = texts().slice(0, 200).map(t => low(t));
  let set: Set<string> | null = null;
  const sense: ChatSense = {
    low: lowTexts,
    noun() {
      if (set) return set;
      set = new Set();
      for (const t of lowTexts) for (const w of wordsOf(t)) { if (w.length < 3 || !/^[가-힣]+$/.test(w)) continue; const r = evalKoCue(w); if (r?.score === 2) set.add(r.key); }
      return set;
    },
  };
  senseMemo = { key, sense };
  return sense;
}
/** 단서를 고를 때 함께 넘기는 것 — 인물 카드 · 두 주인공 이름 · 채팅 */
export interface CueCtx { cast: CastCard[]; leads: string[]; sense: ChatSense }
/** 단서를 고를 기억의 모양 (사서의 답이든 저장된 기억이든) */
export interface CueMem { summary: string; entities?: string[]; hints?: string[]; said?: string | null; excerpt?: string | null }
/** 이름 목록 (소문자, 긴 것부터) — 단서에서 빼고 요약 언어를 잴 때 지운다 */
export function cueNameList(m: Pick<CueMem, 'entities'> | null, ctx: Pick<CueCtx, 'cast' | 'leads'>): string[] {
  return [...new Set([...ctx.leads, ...(m?.entities || []), ...(ctx.cast || []).flatMap(c => [c.name, ...(c.aka || [])])]
    .map(n => low(n).trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
}
/** 요약 속 채팅 말 이름을 지운 뒤의 주된 글자 — "서윤 and 하은 argued"는 영어 요약이다. 로마자 이름은 낱말 경계로만 지운다 ("al"이 "wall"을 찢지 않게) */
export function summaryScriptWithoutNames(summary: unknown, names: string[], src: string): string {
  let s = low(summary);
  for (const n of names) {
    if (mainScript(n) !== src) continue;
    if (/^[a-z0-9 ]+$/.test(n)) s = s.replace(new RegExp(`(?:^|[^a-z0-9])${escRx(n)}(?![a-z0-9])`, 'g'), ' ');
    else s = s.split(n).join(' ');
  }
  return mainScript(s);
}
/**
 * 기억 하나의 채팅 말 단서. 사서가 회상 단서를 채팅 말로 둘 이상 적었으면 그것으로 충분하다. 아니면 근거 글귀(said) · 인용, 그 턴의 답, 사용자 말에서
 * 이름씨 같은 낱말을 골라 앞에서 여섯을 쓴다. 점수 = 나온 곳의 수(세 곳 가운데) + 꼴 점수(조사가 붙어 나온 적 있음 +2,
 * 연결 어미 같은 끝 −1, 한자 · 가타카나 두 글자 이상 +2 — 가장 좋은 꼴로). 같은 말로 쓰인 채팅에서는 아무것도 남기지 않는다
 */
export function crossLangCues(m: CueMem, source: { user?: string; reply?: string } | string, ctx: CueCtx): string[] {
  const user = typeof source === 'object' && source ? String(source.user || '') : '';
  const reply = typeof source === 'object' && source ? String(source.reply || '') : String(source || '');
  const src = mainScript(`${user}\n${reply}`); if (!src) return [];
  const nameList = cueNameList(m, ctx);
  if (src === summaryScriptWithoutNames(m.summary, nameList, src)) return [];
  const names = new Set(nameList.flatMap(n => [n, toSimp(n)]));
  const nameTail = new RegExp(`^${NAME_TAIL}(?:은|는|도|만|의|요)?$`);
  // 이름이거나 이름 + 조사("보라는 · 아리아가")일 때만 뺀다 — "등대지기"가 "등대"를, "보라"가 "보라색"을 지우지 않게
  const isName = (w: string) => {
    if (names.has(w)) return true;
    if (!/^[가-힣]+$/.test(w)) return false;
    for (const n of names) if (n.length >= 2 && /^[가-힣]+$/.test(n) && w.length > n.length && w.startsWith(n) && nameTail.test(w.slice(n.length))) return true;
    return false;
  };
  const inSrc = (w: string) => mainScript(w) === src && !isName(low(w));
  if ((m.hints || []).filter(inSrc).length >= 2) return [];
  const japanese = src === 'cjk' && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(`${user}${reply}`);
  // 한자 · 가나 이름("花音 · 林雪")은 분할기가 쪼개 다른 낱말("花")까지 지우지 않게, 쪼개기 전에 이름 자리만 가린다
  const cjkNames = src === 'cjk' ? nameList.filter(n => /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2,}$/u.test(n)) : [];
  const mask = (text: unknown) => { let t = String(text || ''); for (const n of cjkNames) t = t.split(n).join(' '); return t; };
  // 낱말 하나의 이름씨다움 — null이면 쓰지 않는다
  const shape = (w: string, next?: string, next2?: string): { key: string; score: number } | null => {
    if (mainScript(w) !== src) return null;
    if (src === 'hangul') {
      const r = evalKoCue(w, next, { skipSet: CUE_SKIP, softEnd: KO_SOFT_END });
      if (!r || KO_CUE_ADVERB.has(w) || KO_CUE_ADVERB.has(r.key)) return null;
      // 어미처럼 끝나는 두 글자 말("치면 · 두고" / "창고 · 장면")은 글이 가려 준다: 뒤 낱말에 조사가 붙어 있으면 겹이름씨("창고 열쇠는"),
      // 채팅 어디선가 조사와 함께 쓰였으면 이름씨("장면을") — 둘 다 아니면 용언으로 보고 뺀다
      if (r.score === -1) return evalKoCue(next || '')?.score === 2 || ctx.sense.noun().has(r.key) ? { key: r.key, score: 0 } : null;
      // 용언 꾸밈꼴과 모양이 같은 두 글자("깨진 · 꺾인 · 주워 · 피가")는 늘 이름씨 앞에 오므로 뒤 낱말로는 가리지 못한다 — 채팅의 쓰임으로만
      if (r.score === -2) return ctx.sense.noun().has(r.key) ? { key: r.key, score: 0 } : null;
      return r;
    }
    if (src === 'cjk') {
      if (cjkStop(w)) return null;
      // 한자 · 가타카나 낱말, 또는 한자로 시작해 한자로 끝나는 말("押し葉")만 — 히라가나 조각("たか")과 활용형("渡し · 古い")은 뺀다
      if (!/^[\p{Script=Han}\p{Script=Katakana}ー]+$/u.test(w) && !/^\p{Script=Han}[\p{Script=Han}\p{Script=Hiragana}]*\p{Script=Han}$/u.test(w)) return null;
      const len = [...w].length;
      if (len === 1) {
        if (!/\p{Script=Han}/u.test(w) || CJK_ONE_CHAR_SKIP.has(w)) return null;
        // 한 글자 한자 뒤에 조사가 아닌 히라가나가 오면 동사 · 형용사의 뿌리다 ("渡|した · 残|し"). 조사 · 맺음이 오면 이름씨 ("駅|の · 鍵|だ")
        if (japanese && next && /^\p{Script=Hiragana}/u.test(next) && !JA_FOLLOW_PARTICLE.has(next)) return null;
        if (japanese && next && JA_COMP_VERB_TAIL.test(next)) return null;
        // 조사와 모양이 같은 오쿠리가나 뒤에 활용 끝이 이어지면 동사다 ("広|が|っ|た · 向|か|っ|た") — "光|が|広"는 아니다
        if (japanese && next && next2 && JA_OKURI_PARTICLE.has(next) && JA_OKURI_END.test(next2)) return null;
      }
      return { key: w, score: len >= 2 ? 2 : 0 };
    }
    if (!/^[a-z]{3,}$/.test(w) || enStop(w) || isStopWord(w) || CUE_SKIP.has(w)) return null;
    return { key: w, score: w.length >= 5 ? 1 : 0 };
  };
  const hits = new Map<string, number>(), form = new Map<string, number>(), firstSeen = new Map<string, number>();
  // 세 곳(근거 글귀 · 인용 / 답 / 사용자 말) — 한 곳에 나올 때마다 1점. 꼴 점수는 나온 꼴 가운데 가장 좋은 것
  for (const group of [[m.said, m.excerpt], [reply], [user]]) {
    const seen = new Set<string>();
    for (const part of group) {
      const words = wordsOf(mask(part));
      words.forEach((w, i) => {
        const sh = shape(w, words[i + 1], words[i + 2]);
        if (!sh || isName(sh.key)) return;
        form.set(sh.key, Math.max(form.has(sh.key) ? form.get(sh.key)! : -Infinity, sh.score));
        if (seen.has(sh.key)) return;
        seen.add(sh.key);
        if (!firstSeen.has(sh.key)) firstSeen.set(sh.key, firstSeen.size);
        hits.set(sh.key, (hits.get(sh.key) || 0) + 1);
      });
    }
  }
  const total = (k: string) => hits.get(k)! + form.get(k)!;
  return [...hits.keys()].sort((a, b) => (total(b) - total(a)) || (firstSeen.get(a)! - firstSeen.get(b)!)).slice(0, 6);
}
/** 답을 문장으로 — 마침표 · 물음표 · 느낌표 · 줄바꿈에서 끊고, 닫는 따옴표는 앞 문장에 붙인다. 네 글자 이하 조각은 앞 문장에 붙인다 */
export function splitTurnSentences(text: unknown): string[] {
  const out: string[] = [];
  for (const mt of String(text || '').matchAll(/[^.\n!?。！？…]+(?:[.!?。！？…]+["”’」』)]*|$)/g)) {
    const t = mt[0].trim(); if (!t) continue;
    if (out.length && [...t].length <= 4) out[out.length - 1] += ` ${t}`; else out.push(t);
  }
  return out;
}
/**
 * 한 턴(같은 답)에서 나온 기억 여럿에 그 턴의 문장을 나눠 주고, 저마다의 문장에서 채팅 말 단서를 고른다 (모델 호출 없음).
 * 문장마다 가장 가까운 기억에 준다: 근거 글귀 · 인용이 든 문장(가장 강함), 그 기억에만 있는 인물이 나온 문장, 같은 뜻 묶음이 겹치는 문장,
 * 같은 숫자 — 아무 신호도 없으면 차례. 문장을 하나도 못 받은 기억은 가장 가까운 문장을 함께 쓴다.
 * 사용자 말은 그것과 닿는 기억에만 준다. 기억이 하나이거나 문장이 하나면 턴 전체를 쓴다. 반환: Map(기억 → 단서)
 */
export function assignTurnCues<T extends CueMem>(mems: T[], source: { user?: string; reply?: string } | string, ctx: CueCtx, { keep = null }: { keep?: Set<T> | null } = {}): Map<T, string[]> {
  const out = new Map<T, string[]>(), want = (m: T) => !keep || keep.has(m);
  const user = typeof source === 'object' && source ? String(source.user || '') : '';
  const reply = typeof source === 'object' && source ? String(source.reply || '') : String(source || '');
  const sents = mems.length >= 2 ? splitTurnSentences(reply) : [];
  if (mems.length < 2 || sents.length < 2) { for (const m of mems) if (want(m)) out.set(m, crossLangCues(m, { user, reply }, ctx)); return out; }
  const M = mems.length, S = sents.length, lowS = sents.map(t => low(t));
  const sentConcepts = sents.map(t => conceptTags(stemSet(t))), sentNums = sents.map(t => new Set(t.match(/\d+/g) || []));
  // 턴의 모든 기억에 나오는 사람(주인공)은 가르는 데 쓸모가 없다 — 그 기억에만 있는 사람만 본다
  const entSets = mems.map(m => new Set((m.entities || []).map(e => low(e)).filter(e => e.length >= 1)));
  const entCount = new Map<string, number>();
  for (const es of entSets) for (const e of es) entCount.set(e, (entCount.get(e) || 0) + 1);
  const own = entSets.map(es => [...es].filter(e => entCount.get(e)! < M));
  const aff = mems.map((m, i) => {
    const text = `${m.summary || ''} ${(m.hints || []).join(' ')}`, concepts = conceptTags(stemSet(text)), nums = new Set(text.match(/\d+/g) || []);
    const others = new Set(own.flatMap((o, k) => (k === i ? [] : o)).filter(e => !entSets[i].has(e)));
    return sents.map((t, j) => {
      let sc = 0;
      if ((m.said && groundedIn(m.said, t)) || (m.excerpt && groundedIn(m.excerpt, t))) sc += 10;
      for (const e of own[i]) if (nameIn(lowS[j], e)) sc += 3.5;
      for (const e of others) if (nameIn(lowS[j], e)) sc -= 1.5;
      for (const c of concepts) if (sentConcepts[j].has(c)) sc += 2.5;
      for (const n of nums) if (sentNums[j].has(n)) sc += 2;
      sc += 0.5 * (1 - Math.abs((M > 1 ? i / (M - 1) : 0) - (S > 1 ? j / (S - 1) : 0)));
      return sc;
    });
  });
  // 인용 문장(따옴표로 시작)이 어느 기억에 강하게 붙으면, 그 말을 한 앞 문장도 그 기억 쪽으로 조금 당긴다
  for (let i = 0; i < M; i++) for (let j = 1; j < S; j++) if (aff[i][j] >= 10 && /^["“「『]/.test(sents[j])) aff[i][j - 1] += 4;
  const mine: number[][] = mems.map(() => []);
  for (let j = 0; j < S; j++) { let best = 0; for (let i = 1; i < M; i++) if (aff[i][j] > aff[best][j]) best = i; mine[best].push(j); }
  for (let i = 0; i < M; i++) { if (mine[i].length) continue; let bj = 0; for (let j = 1; j < S; j++) if (aff[i][j] > aff[i][bj]) bj = j; mine[i].push(bj); }
  // 사용자 말은 닿는 기억 하나에만 (인물 · 같은 뜻 · 숫자). 아무 데도 안 닿으면 쓰지 않는다
  let userTo = -1;
  if (user.trim()) {
    const uLow = low(user), uConcepts = conceptTags(stemSet(user)), uNums = new Set(user.match(/\d+/g) || []);
    let bestSc = 0;
    mems.forEach((m, i) => {
      const text = `${m.summary || ''} ${(m.hints || []).join(' ')}`; let sc = 0;
      for (const e of own[i]) if (nameIn(uLow, e)) sc += 3.5;
      for (const c of conceptTags(stemSet(text))) if (uConcepts.has(c)) sc += 2.5;
      for (const n of (text.match(/\d+/g) || [])) if (uNums.has(n)) sc += 2;
      if (sc > bestSc) { bestSc = sc; userTo = i; }
    });
  }
  const got = new Map<T, string[]>(), df = new Map<string, number>();
  mems.forEach((m, i) => {
    if (!want(m)) return;
    const cues = crossLangCues(m, { user: i === userTo ? user : '', reply: mine[i].sort((a, b) => a - b).map(j => sents[j]).join(' ') }, ctx);
    got.set(m, cues);
    for (const c of cues) df.set(c, (df.get(c) || 0) + 1);
  });
  // 그래도 여러 기억에 겹친 낱말은, 저만의 단서가 둘 이상 있으면 뒤로 민다
  for (const [m, cues] of got) { const uniq = cues.filter(c => df.get(c) === 1), shared = cues.filter(c => df.get(c)! > 1); out.set(m, uniq.length >= 2 ? [...uniq, ...shared] : cues); }
  return out;
}
/**
 * 서약의 채팅 말 단서 — 서약 글은 요약 언어로 적혀, 한국어 장면에 다시 나온 떡밥을 알아보지 못했다.
 * 그 턴의 문장 가운데 서약과 닿는 것(같은 뜻 묶음 · 그 사람의 이름 · 같은 숫자)에서 고르고, 닿는 문장이 없으면 턴 전체에서. 작가 계획 · 직접 쓴 서약은 두지 않는다
 */
export function lockCues(l: Pledge, source: { user?: string; reply?: string }, ctx: CueCtx): void {
  if (l.manual || normLockKind(l.kind) === 'author_plan') return;
  const reply = String(source.reply || ''), sents = splitTurnSentences(reply);
  let pick = reply;
  if (sents.length >= 2) {
    const concepts = conceptTags(stemSet(l.summary || '')), nums = new Set(String(l.summary || '').match(/\d+/g) || []);
    const who = [l.owner, ...cueNameList({ entities: [] }, ctx).filter(n => low(l.summary).includes(n))].filter(Boolean).map(n => low(n));
    const near = sents.filter(t => { const lt = low(t); return [...conceptTags(stemSet(t))].some(c => concepts.has(c)) || who.some(n => nameIn(lt, n)) || (t.match(/\d+/g) || []).some(n => nums.has(n)); });
    if (near.length) pick = near.join(' ');
  }
  // 서약은 장면과 단서 글자로만 견준다 — 최근 대화의 열에 하나 넘게 나오는 흔한 말("사람 · 이름 · 바람")은 아무 장면에나 닿으므로 뺀다
  const recent = ctx.sense.low;
  const common = (c: string) => { if (recent.length < 10) return false; let n = 0; const lc = low(c); for (const t of recent) if (t.includes(lc)) n++; return n >= 3 && n / recent.length > 0.1; };
  const cues = crossLangCues({ summary: l.summary, entities: l.owner ? [l.owner] : [], hints: [] }, { user: source.user || '', reply: pick }, ctx).filter(c => !common(c));
  if (cues.length) l.cues = cues; else delete l.cues;
  l.cueSum = l.summary;
}
/** 용언 꾸밈꼴과 모양이 같은 두 글자("깨진 · 꿰매 · 주워 · 옮겨 · 피가")로 고른 옛 단서 — 채팅에서 조사와 함께 쓰인 말("사진 · 범인")은 남긴다 */
export function badKoCue(c: string, sense: ChatSense): boolean {
  if (!/^[가-힣]{2}$/.test(c) || sense.noun().has(c)) return false;
  const r = evalKoCue(c, '', { skipSet: CUE_SKIP, softEnd: KO_SOFT_END });
  return !r || r.score === -2;
}

/* ------------------------------------------------------------
 * 요약 · 연대기 · 장부
 * ------------------------------------------------------------ */

/** 연대기 · 옛 이야기를 쓸 때 덧붙이는 말 — 사람 사이의 처음과 부르는 말은 끝까지 남긴다 */
export const ARC_ANCHOR = '\n\nWhatever else is shortened, SHIFTS keeps, for each pair of central characters, how they met and what they call each other, whenever the records say so — later scenes lean on exactly that.';
/** 연대기를 WHEN · SHIFTS 줄만 남겨 줄인다 (그런 줄이 없는 옛 글 · 자유 글은 앞부분만) — 장부 예산이 빠듯할 때 */
export function compactChronicle(text: unknown): string {
  const keep: string[] = []; let on = false;
  for (const raw of String(text || '').split('\n')) {
    const l = raw.trim();
    if (/^(WHEN|SHIFTS)\s*:/i.test(l)) { on = true; keep.push(l); continue; }
    if (/^[A-Z]{3,}\s*:/.test(l)) { on = false; continue; }   // PLOT · OPEN 같은 다른 칸이 시작되면 멈춘다
    if (on && l) keep.push(l);   // "SHIFTS:" 아래 줄바꿈 불릿으로 쓴 것도 남긴다
  }
  return keep.length ? keep.join('\n') : cleanStr(text, 240);
}
/**
 * 요약을 limit 개로 줄인다 — 이야기의 처음(옛 이야기 saga · 다른 채팅에서 이어받은 carried)은 끝까지 두고,
 * 가운데의 연대기(arc)부터 오래된 것을 빼고, 그래도 넘치면 오래된 묶음 요약을 뺀다. 차례는 그대로
 * (그냥 뒤에서 자르면 맨 앞의 처음 이야기가 가장 먼저 잘려, 이야기가 시작 설정으로 돌아가곤 했다)
 */
export function keepRootsAndRecent<S extends Pick<Summary, 'saga' | 'carried'> & { level?: string }>(arr: S[], limit: number): S[] {
  if (!Number.isFinite(limit) || arr.length <= limit) return arr;
  if (limit <= 0) return [];
  const isRoot = (s: S) => !!(s.saga || s.carried), rest = arr.filter(s => !isRoot(s));
  // 뿌리는 둘까지 — 다만 자리가 둘 이하면 가장 최근 요약 한 자리는 남긴다 (지금 흐름이 끊기지 않게)
  const rootCap = rest.length && limit <= 2 ? limit - 1 : Math.min(2, limit);
  const keep = new Set(rootCap > 0 ? arr.filter(isRoot).slice(-rootCap) : []);
  // 최근 묶음부터 채우고, 남는 자리에 최근 연대기를
  const chunks = rest.filter(s => s.level !== 'arc'), arcs = rest.filter(s => s.level === 'arc'), room = limit - keep.size;
  if (room > 0) for (const s of chunks.slice(-room)) keep.add(s);
  let left = limit - keep.size;
  for (const s of arcs.slice().reverse()) { if (left <= 0) break; keep.add(s); left--; }
  return arr.filter(s => keep.has(s));
}
/** 이 구간(from~to, 0부터)에 새로 정해진 부르는 말 — 두 글자 이상의 진짜 호칭만 ("반말 · 존댓말 · casual"은 말씨다) */
const CALL_SKIP = new Set(['너', '당신', '자네', '그대', '니', '네', 'you', '이름', '반말', '존댓말', 'name', 'casual', 'formal', 'あなた', 'きみ', '君', 'お前', 'あんた', '敬語', 'タメ口', '你', '您', '名字', '全名', '本名', '尊称', '昵称']);
export function newCallsIn(bonds: Bond[] | null | undefined, from: number, to: number): { from: string; to: string; term: string }[] {
  return (bonds || []).filter(b => !b.disabled).flatMap(b => {
    const e = (b.log || []).filter(x => (x.turn ?? -1) >= from && (x.turn ?? -1) <= to && x.calls).pop();
    const before = (b.log || []).filter(x => (x.turn ?? 0) < from && x.calls).pop();
    if (!e || e.calls === before?.calls) return [];
    const term = String(e.calls).replace(/\([^)]*\)|（[^）]*）/g, ' ').split(/[/,，·;]|\s또는\s|\sor\s/)
      .map(x => x.replace(/["'“”‘’]/g, '').trim()).find(x => [...x].length >= 2 && !CALL_SKIP.has(low(x)));
    return term ? [{ from: b.from, to: b.to, term }] : [];
  }).slice(0, 4);
}
/**
 * 묶음 요약에 함께 넘기는 "이 구간에서 이미 무겁게 적어 둔 것" — 무거운 기억 · 처음 나온 인물 · 새로 정해진 부르는 말.
 * 턴 한 줄 요약에는 이런 것이 자주 빠져, 요약을 거듭할수록 "누가 누구를 뭐라 부르는지", "그 약속"이 사라졌다. 턴 요약에 이미 거의 그대로 있는 것은 뺀다
 */
export function keyFactsBlock(mem: Mem, from: number, to: number, digests: string): string {
  const inSpan = (t?: number | null) => (t ?? -1) >= from && (t ?? -1) <= to;
  const lines = [
    ...mem.memories.filter(m => !m.disabled && !m.retired && inSpan(m.turn) && (m.importance ?? 0) >= 0.75 && !(m.tags || []).includes('episode_raw') && overlap(m.summary, digests) < 0.6)
      .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0)).slice(0, 6).map(m => `- ${cleanStr(m.summary, 200)}`),
    ...(mem.cast || []).filter(c => !c.disabled && inSpan(c.first)).slice(0, 4).map(c => `- ${c.name} first appears${c.role ? ` (${cleanStr(c.role, 60)})` : ''}`),
    ...(mem.bonds || []).filter(b => !b.disabled).flatMap(b => {
      const e = (b.log || []).filter(x => inSpan(x.turn) && x.calls).pop(), before = (b.log || []).filter(x => (x.turn ?? 0) < from && x.calls).pop();
      return e && e.calls !== before?.calls ? [`- ${b.from} now calls ${b.to} ${e.calls}`] : [];
    }).slice(0, 4),
  ];
  return lines.length ? `Key facts already filed from these turns — each must survive in the record (PLOT or SHIFTS), in the record's own words:\n${lines.join('\n')}\n` : '';
}

/**
 * 몇몇 모델이 한글 · 가나 · 한자 바로 앞에 엉뚱한 문자(데바나가리 · 벵골 · 타이 등) 몇 자를 흘린다.
 * 그대로 두면 요약 · 기억 첫머리에 남아 장부에 실리고 회상 글자 조각까지 흐린다 — 줄 · 낱말 첫머리의 그런 몇 자만 걷는다
 */
export function tidyReply<T>(text: T): T {
  if (typeof text !== 'string') return text;
  return text.replace(/(^|[\s"“'‘(\[])[ऀ-෿฀-๿]{1,8}(?=[가-힯぀-ヿ一-鿿])/g, '$1') as T;
}

/* ------------------------------------------------------------
 * 요약 속 낱말로 기억 잇기 — 꼬리표 · 단서가 없어도 이어지게
 * ------------------------------------------------------------ */

// 요약에 나온 내용 낱말과 이웃한 두 낱말 묶음("노란 깃털", "깃털 펜")을 고리로 쓴다. 흔한 말은 잇는 쪽에서 걸러진다 (여러 기억에 두루 나오는 고리는 다리로 치지 않는다)
const summaryLinkMemo = new WeakMap<MemItem, { s: string; v: string[]; sig: string }>();
const subjectSig = new WeakMap<Set<string>, string>();
let subjectMemo: { key: MemItem[] | null; n: number; set: Set<string> } = { key: null, n: -1, set: new Set() };
/** 요약의 맨 앞에서 조사를 달고 나온 두 글자 낱말 — 그 기억의 주어다 ("보람은 다음 달 떠난다") */
export function subjectWords(rows: MemItem[]): Set<string> {
  if (subjectMemo.key === rows && subjectMemo.n === rows.length) return subjectMemo.set;
  const set = new Set<string>();
  for (const m of rows) {
    const first = wordsOf(m.summary || '')[0]; if (!first) continue;
    const st = looseStem(first);
    if (st !== first && [...st].length === 2) set.add(st);
  }
  subjectSig.set(set, [...set].sort().join('|'));
  subjectMemo = { key: rows, n: rows.length, set };
  return set;
}
/** 이 기억의 요약 속 고리들. subjects: 다른 기억의 주어로 나온 두 글자 낱말 (조연 이름) — 두 글자 낱말은 이것만 고리로 쓴다 */
export function summaryLinks(m: MemItem, subjects: Set<string> | null = null): string[] {
  // 주어 목록이 바뀌면 다시 센다 (개수만 보면 같은 수의 다른 목록에 낡은 고리를 돌려준다)
  const sig = subjects ? subjectSig.get(subjects) ?? [...subjects].sort().join('|') : '';
  const had = summaryLinkMemo.get(m);
  if (had && had.s === m.summary && had.sig === sig) return had.v;
  const names = new Set((m.entities || []).map(e => low(e)));
  const raws = wordsOf(m.summary || ''), words = raws.map(w => { const st = looseStem(w); return [...st].length >= 2 ? st : w; });
  // 조사를 떼면 한 글자가 남는 이름씨("펜을 · 펜은" → 펜)는 두 낱말 고리의 뒷말로 쓴다 · 꾸미는 꼴("노란 · 깨진")은 움직씨로 풀려도 앞말로 남긴다
  const lone = raws.map(w => { const st = looseStem(w); return st !== w && /^[가-힣]$/.test(st) ? st : ''; });
  const adnominal = (w: string) => /^[가-힣]{2,}$/.test(w) && ((w.charCodeAt(w.length - 1) - 0xAC00) % 28) === 4;
  const keep = words.map(w => [...w].length >= 2 && (!names.has(w) || subjects?.has(w)) && !LEX_FUNC_LOW.has(w) && !enStop(w) && !cjkStop(w) && (!verbStems(w).length || adnominal(w)) && !(/^[a-z]+$/.test(w) && w.length < 4));
  const v: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (!keep[i]) continue;
    // 두 글자 낱말은 다른 기억의 주어로 나온 것만 (조연 이름 "보람" · "석진") — 아무 두 글자 낱말이나 고리로 쓰면 엉뚱한 기억이 딸려 온다
    if (([...words[i]].length >= 3 || subjects?.has(words[i])) && !(adnominal(words[i]) && verbStems(words[i]).length)) v.push(words[i]);
    if (keep[i + 1]) v.push(`${words[i]} ${words[i + 1]}`); else if (lone[i + 1]) v.push(`${words[i]} ${lone[i + 1]}`);
  }
  // 성 한 글자에 부르는 말이 붙은 이름 ("맹 노인" · "홍 대감") — 꾸미는 말 · 가리키는 말("그 편지 · 한 사람 · 내 방")은 성이 아니다
  for (let i = 0; i + 1 < words.length; i++) {
    if (/^[가-힣]$/.test(words[i]) && keep[i + 1] && !/^(?:그|이|저|한|두|세|네|내|제|안|못|다|더|덜|또|잘|좀|막|딱|꼭|왜|뭐|늘|곧)$/.test(words[i])) v.push(`${words[i]} ${words[i + 1]}`);
  }
  summaryLinkMemo.set(m, { s: m.summary, v, sig });
  return v;
}
