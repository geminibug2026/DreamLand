// ── Dreamland hooks: 확장 기능이 끼어드는 지점들의 등록부 ── (옛 js/hooks.js 그대로)
// 각 항목은 { owner, ... } 형태. owner 는 확장 id.
import type { Char, Chat, Conn, Lore, LoreEntry, Msg, Persona, Swipe, Theme } from './types';
import type { Ctx } from './engine';

export interface Owned { owner: string }
/** 명령어 · 확장이 받는 대화 화면 조작 (src/chat/actions.tsx 의 chatApi) */
export interface CmdApi {
  current(): { chat: Chat | null; msgs: Msg[]; busy: boolean };
  reveal(id: string): boolean; roomName(c: Chat): string; groupTitle(c: Chat): string;
  generate(type?: string): unknown; send(text: string): unknown; insert(text: string): void;
  addSystemMessage(text: string): unknown; save(): unknown; redraw(): void; redrawMsg?(m: Msg): void; setStatus(t: string): void;
  scrollTo(id: string): void; openDrawer(): void;
  /** 메시지를 덧붙인다 (답을 받지 않는다) */
  push?(m: Msg): Promise<void>;
  /** 생성을 멈춘다 */
  stop?(): void;
  /** 입력창 글 */
  getInput?(): string; setInput?(text: string): void;
}
export interface Command extends Owned { help?: string; args?: string; run(arg: string, api: CmdApi): unknown; [k: string]: unknown }
export interface Macro extends Owned { fn(args: unknown, ctx?: unknown): unknown }
export interface Panel extends Owned { id?: string; title?: string; icon?: string; render(chat: Chat, msgs: Msg[]): Node | null | undefined; [k: string]: unknown }
export interface Action extends Owned { id?: string; label?: string; icon?: string; run(msg: Msg, chat: Chat | null): unknown; [k: string]: unknown }
export interface ExtPage extends Owned { id: string; label?: string; icon?: string; render(root: HTMLElement): unknown; [k: string]: unknown }
export interface FilterInfo { role?: string; msg?: Msg; chat?: Chat | null }
export interface Filter extends Owned { fn(text: string, info?: FilterInfo): unknown }
export interface ThemeReg extends Owned { theme: Theme }
export interface Composer extends Owned { id?: string; label?: string; icon?: string; run(input: unknown): unknown; [k: string]: unknown }
/** where: 'top' = 프롬프트 맨 앞(메인 프롬프트보다 앞) · 'before' = 대화 기록 바로 앞 · 'depth' = 기록 사이 · 'end' = 맨 끝 */
export interface PromptPiece { where: 'top' | 'before' | 'depth' | 'end'; role?: string; content: string; depth?: number; order?: number; src?: string }
/** 프롬프트 조각을 만들 때 받는 것 (engine.buildPrompt 가 넘긴다) */
export interface PromptInfo { chat: Chat; char: Char; chars: Char[]; persona: Persona; history: { role: string; content: string }[]; msgs: Msg[]; type: string; commit?: boolean; ctx: Ctx; /** 지금 통화 중이거나 음성 메시지를 남기는 중: 장면 · 글쓰기 안내는 싣지 않는다 */ call?: boolean; /** 그 가운데 어느 것인가 (call = 통화의 한 차례 · voicemail = 음성 메시지) */ callKind?: 'call' | 'voicemail'; /** 대화 프롬프트를 빌려 쓰는 보조 호출 (변수 갱신 등): 이야기 글의 꼴을 정하는 조각은 싣지 않는다 */ aux?: boolean }
/** 답변 글에 섞인 기계 표시(사람이 볼 것이 아닌 것). strip: 화면에 그리기 전에 지운다 (받는 중인 글의 덜 쓴 표시까지) ·
 *  take: 다 받은 글에서 떼어 내고, 읽은 것은 그 답변(한 장)에 적어 둔다 — 저장되는 글에는 표시가 남지 않는다 */
export interface MarkHook extends Owned { strip(text: string): string; take?(text: string, o: { swipe: Swipe; type: string; chat: Chat }): string }
export interface PromptHook extends Owned { fn(info: PromptInfo): PromptPiece[] | null | undefined | void }
export interface StudioTab extends Owned { title: string; render(): Node; /** 탭 코드를 한가할 때 미리 받아 둔다 (처음 열 때 빈 화면 없이) */ preload?(): Promise<unknown>; [k: string]: unknown }
export interface BeforeHook extends Owned { fn(o: { chat: Chat; msgs: Msg[]; type: string; signal?: AbortSignal; chars?: Char[]; persona?: Persona; /** 이번에 말할 캐릭터 */ speaker?: Char }): Promise<unknown> }

/** 답변을 받은 뒤 저장하기 전에 기다려 주는 일 (변수 갱신 등). 답변 글을 고쳐도 된다 */
export interface ReceivedHook extends Owned { fn(o: { chat: Chat; msgs: Msg[]; msg: Msg; type: string }): Promise<unknown> }
export interface TranslateOpt { chat?: Chat | null; context?: { name: string; text?: string; mes?: string }[]; signal?: AbortSignal; name?: string | null; preset?: string; conn?: Conn | null }
export interface Hooks {
  commands: Map<string, Command>; macros: Map<string, Macro>;
  panels: Panel[]; actions: Action[]; pages: ExtPage[]; filters: Filter[]; themes: ThemeReg[]; composer: Composer[];
  prompt: PromptHook[]; studio: StudioTab[]; before: BeforeHook[]; received: ReceivedHook[];
  /** 답변 글의 기계 표시를 다루는 일 (화면에서 지우기 · 받은 뒤 떼어 내기) */
  marks: MarkHook[];
  /** 프롬프트에 실을 로어북 항목을 고른다 (변수 갱신 틀의 [mvu_update] · [mvu_plot] 같은 표식) */
  loreFilter: ((books: Lore[], o: { chat: Chat; chars: Char[]; persona?: Persona | null }) => Lore[]) | null;
  /** 대화의 메시지 변수 (EJS 의 getvar 가 대화 변수에 없는 이름을 여기서 찾는다) */
  varsOf: ((chat: Chat | null | undefined) => Record<string, unknown> | null) | null;
  /** 매크로보다 먼저 글을 바꾸는 꼴 ({{format_message_variable::…}} 처럼 줄 앞 들여쓰기를 아는 것) */
  macroLike: ((text: string, c: Ctx) => string)[];
  loreVec: ((entryId: string) => boolean) | null;
  translate: ((text: string, language?: string, o?: TranslateOpt) => Promise<string>) | null;
  covered: ((chat: Chat) => number) | null;
  /** 물음(판정문) · 매크로 보강이 엔진에 끼어드는 자리 (src/gate 가 채운다). cond: 조건식의 ask:"…" 를 판정 결과로 바꾼 식 · lore: 로어북 항목의 물음이 참인가 · each: {{#each char}} 블록 펴기 · post: 다 풀린 글의 마무리 */
  gate: { cond(cond: string, c: Ctx): string; lore(e: LoreEntry, c: Ctx): boolean; each(text: string, c: Ctx): string; post(text: string): string } | null;
}

export const X: Hooks = {
  commands: new Map(),   // '/이름' → { owner, help, run(arg, ctx) }
  macros: new Map(),     // 이름 → { owner, fn(args, ctx) }
  panels: [],            // { owner, id, title, icon, render(chat, msgs) → Node }
  actions: [],           // { owner, id, label, icon, run(msg, chat) }
  pages: [],             // { owner, id, label, icon, render(root) }
  filters: [],           // { owner, fn(text, info) → text }   화면 표시 직전 텍스트 변환
  themes: [],            // { owner, theme }
  composer: [],          // { owner, id, label, icon, run(input) }   입력창 + 메뉴 항목
  prompt: [],            // { owner, fn(info) → [{ where: 'before'|'depth'|'end', role, content, depth, order, src }] }  프롬프트에 덧붙일 조각
  studio: [],            // { owner, title, render() → Node }  기능 화면의 탭
  before: [],            // { owner, fn({ chat, msgs, type, signal }) → Promise }  프롬프트를 조립하기 직전에 기다려 주는 준비 (임베딩 왕복 등)
  received: [],          // { owner, fn({ chat, msgs, msg, type }) → Promise }  답변을 받아 저장하기 직전에 기다려 주는 일 (변수 갱신)
  marks: [],             // { owner, strip(text), take(text, { swipe, type, chat }) }  답변 글의 기계 표시: 화면에서 지우고, 받은 뒤 떼어 내 답변에 적는다
  loreFilter: null, varsOf: null, macroLike: [],
  loreVec: null,         // (entryId) → 벡터 검색이 이번 턴에 깨운 로어북 항목인가
  translate: null,       // (text, language, { chat, context, signal }) → 번역문. 번역 기능이 등록한다
  covered: null,         // (chat) → 장기기억이 기록해 둔 턴 수
  gate: null,            // 물음(판정문)과 매크로 보강 — 없으면 ask: 조건은 거짓이다
};
type OwnedList = 'panels' | 'actions' | 'pages' | 'filters' | 'themes' | 'composer' | 'prompt' | 'before' | 'received' | 'marks';
export function dropOwner(owner: string) {
  for (const [k, v] of X.commands) if (v.owner === owner) X.commands.delete(k);
  for (const [k, v] of X.macros) if (v.owner === owner) X.macros.delete(k);
  const bag = X as unknown as Record<OwnedList, Owned[]>;
  for (const key of ['panels', 'actions', 'pages', 'filters', 'themes', 'composer', 'prompt', 'before', 'received', 'marks'] as OwnedList[]) bag[key] = bag[key].filter(v => v.owner !== owner);
}
/** 화면에 그리기 전: 기능이 단 기계 표시를 지운다 */
export function stripMarks(text: string): string {
  for (const m of X.marks) { try { text = m.strip(text); } catch (e) { console.warn('[표시 지우기]', m.owner, e); } }
  return text;
}
/** 다 받은 답변: 기계 표시를 떼어 내고 읽은 것을 답변 한 장에 적는다 */
export function takeMarks(text: string, o: { swipe: Swipe; type: string; chat: Chat }): string {
  for (const m of X.marks) { try { text = m.take ? m.take(text, o) : m.strip(text); } catch (e) { console.warn('[표시 떼기]', m.owner, e); } }
  return text;
}
export function runFilters(text: string, info?: FilterInfo) {
  for (const f of X.filters) { try { const r = f.fn(text, info); if (typeof r === 'string') text = r; } catch (e) { console.warn('[확장 필터]', f.owner, e); } }
  return text;
}
