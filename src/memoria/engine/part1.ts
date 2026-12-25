// memory.js 374–864 줄을 그대로 옮긴 것. 본문은 고치지 않고 타입(Part1)만 붙인다
import { tidyReply } from './lexicon';
import { syncDaysToDates } from '../calendar';
import { S, DB, uid, msgText, emit } from '../../lib/core';
import { quickCall, tokens } from '../../lib/engine';
import type { MemoryApi } from './api';
import type { CommitOpts } from './part2';
import type { Mem, Msg, ChatM, Cfg, MemCheck, Summary, Pledge, CanonRow, StatusRow, RewindPlan, BranchMismatch, RewindResult } from '../types';
import { BATCH_TOKENS, G, PROMPTS, NARRATOR, PUBLIC_ONLY, LANG_DIRECTIVES, MEMORY_DEFAULTS, SHELVES, PROMPT_KEYS, empty, cache, mesHashOf, mesHashLegacySet, turnMatches, recordableProseCache, cleanStr, getStringHash, untouchedPrompt, transformTags, redoTurns, ekey, visibleProse, sanitizeRecord, cleanMultiline, fitSummary, FOSSIL, fossilShape, parseLoose, parseLooseEx, rollbackOrDrop, statusCache, updateTimers, BUNDLE_SKIP, activityLog, CHAT_IDLE_MAX_WAIT_MS, overrides, audits, lasts, freezes, recallRuns, SETTLED_AT_SUMMARY, PACKET_HEADER, PACKET_FOOTER, savedAt, waitFor, oldestWait, auxInflight } from './base';
import { storyOnly } from '../guards';
import * as MP from '../prompts';
import { findStatusBars, statusOneLine, isPauseDirective, isPauseMessage, verifyIssues, applyVerdicts } from '../scene';
import { withDeadline, parsePhraseList, BUNDLE_EXCLUDED, resolveBundleName, switchBundle, noteUsage, looksRefused, looksBlocked } from '../craft';
import { REC_ANY, startsWithFieldLabel, looksLikeAlias, looksLikeAge, mergeTraits, settleSummaryShelves, tidyOldShelves, clockTotal, timelineStart, REC_ROOM, roomFor } from './base';
import { isOocText, looksOocReply, attributeQuote } from '../stage';
import { parseStoryDate } from '../calendar';
import type { Usage } from '../craft';
import { t } from '../../i18n';
import { replyHead, errorHead } from '../loose';
/** 기록이 왜 실패했는지 — 「모델 응답 오류」만으로는 빈 답(검열 · 차단)인지 형식이 깨진 건지 알 길이 없다 */
const failWhyOf = (raw: unknown) => { const head = replyHead(raw); return head ? t('memoria.engine.turn.badJson', { head }) : t('memoria.engine.turn.emptyReply'); };
const connWhyOf = (e: unknown) => t('memoria.engine.turn.connError', { msg: errorHead(e) || t('memoria.engine.turn.noReason') });
import { applyUndo } from './undo';
import { cueFromQuestion } from './forgot';

/** 원본 인물 편집 창의 칸 이름 — 값이 이걸로 시작하면 다른 칸의 줄이 잘못 들어온 것이다 */
const EDIT_LABEL_RE = /^\s*(?:역할|나이|직업|외모|말투|바탕|별칭|특성|관계|달라진 점|남긴 말)\s*[:：]/;
import { cutReply, dropTies, hostOf, hostNoteOf, liftTies, moveTies } from './ties';
import { regroupTypes } from '../ties';
import { on as onEvent } from '../../lib/core';

/** waitForChatIdle 이 받는 일 이름(한국어 id) → 화면 글 키 */
const WAIT_WHAT: Record<string, string> = { '기록': 'record', '연속성 검사': 'check', '턴 기록': 'turn', '장면 연출': 'direct', '요약·서고 정리': 'tidy' };

/** 저장된 설정 (S.settings.memory) — 빠진 칸이 있을 수 있고, 화석화는 예전에 숫자 하나였다 */
export type RawCfg = Partial<Omit<KnownKeys<Cfg>, 'fossil' | 'embed' | 'prompts'>> & { fossil?: Cfg['fossil'] | number; embed?: Partial<Cfg['embed']>; prompts?: Record<string, string>; [k: string]: unknown };
/** 이름이 적힌 칸만 (색인 서명을 뺀다 — Omit 이 이름 있는 칸까지 지우지 않게) */
type KnownKeys<T> = { [K in keyof T as string extends K ? never : number extends K ? never : K]: T[K] };
/**
 * 사서 호출의 작업 묶음 — 'record' 턴 기록(사서) · 'summary' 요약 · 연대기 · 서고 정리 · 'light' 연속성 검사 · 장면 연출 · 서고에 묻기 · 말로 고치기 같은 가벼운 판단.
 * 받아 적기와 가벼운 판단에 같은 값의 모델을 쓸 이유가 없다 — 작업별로 연결을 달리 둘 수 있다 (S.settings.helpers.memorySummary · memoryLight, 비우면 사서 연결)
 */
export type CallTask = 'record' | 'summary' | 'light' | 'check';
/** 'check'(연속성 검사 · 그 재확인)는 따로 고른 연결이 없으면 가벼운 작업용 연결을 따른다 */
const TASK_HELPER: Record<string, string> = { summary: 'memorySummary', light: 'memoryLight', check: 'memoryCheck' };
/** 오늘 쓴 양 — 브라우저에 남겨 새로 고쳐도 이어 센다 (어림값이라 서고 · 설정에는 넣지 않는다) */
const USAGE_KEY = 'dreamland.memoria.usage';
let usageToday: Usage | null | undefined;
const usageDay = () => new Date().toLocaleDateString('sv-SE');   // YYYY-MM-DD (현지 날짜)
const loadUsage = (): Usage | null => {
  if (usageToday === undefined) { try { const u = JSON.parse(globalThis.localStorage?.getItem(USAGE_KEY) || 'null'); usageToday = u && typeof u === 'object' && typeof u.day === 'string' && u.tasks && typeof u.tasks === 'object' ? u as Usage : null; } catch { usageToday = null; } }
  return usageToday ?? null;
};
/** 연속성 검사 옵션 */
export interface CheckOpts { queued?: boolean; signal?: AbortSignal }
/** 사서 일지의 한 줄 */
export type ActivityRow = ReturnType<typeof activityLog.add>;
/** 메시지에서 읽은 상태창 하나 */
export type StatusBar = ReturnType<typeof findStatusBars>[number];
export type StatusHistoryRow = StatusBar & { msgId: string; mesId: number };
/** 장부 재료를 모을 때의 옵션 (archiveQueryOpt) */
export type ArchiveQueryOpt = { query: string; noDirection: boolean } | { msgs: Msg[]; noDirection: boolean; inputs: ReturnType<MemoryApi['recallInputs']> };
/** 요약 글을 고칠 때 보는 칸 (묶음 · 연대기 · 병합 전 묶음 경계) */
type TextRow = { text: string; av?: unknown; avm?: string };
/** 턴 번호를 담는 칸들 (shiftTurns 가 옮긴다) */
type TurnKeys<K extends string> = { [P in K]?: number | null };
/** 본문에서 읽지 않는 매개변수를 타입에서만 짚는다 (본문을 바꾸지 않고 noUnusedParameters 를 지나기 위해) */
type Seen<_T, R> = R;

/** 이 조각이 맡는 Memory 메서드의 서명 */
export interface Part1 {
  load(chatId: string): Promise<Mem>;
  get(chatId: string): Mem | null;
  save(mem: Mem): Promise<void>;
  reset(chatId: string): Promise<Mem>;
  cfg(): Cfg;
  migrateSettings(s?: RawCfg | null): boolean;
  promptDefault(key: string): string;
  promptText(key: string): string;
  promptOutdated(): string[];
  resetPrompt(key: string): void;
  getStringHash: typeof getStringHash;
  conn(chat?: ChatM | null, task?: CallTask): ReturnType<typeof S.helperConn>;
  fallbackConn(used?: { id?: string } | null): ReturnType<typeof S.helperConn> | null;
  refusedReply(text: unknown): boolean;
  recordUsage(task: string, input: string, output: string): void;
  usage(): Usage | null;
  busy(): number;
  languageDirective(): string;
  langLine(): string;
  tok(want: number): number;
  call(chat: ChatM | null | undefined, system: string, user: string, maxTokens?: number, signal?: AbortSignal, task?: CallTask): Promise<string>;
  /** 한 번 부르기 (call 이 기다림을 적어 두고 이것을 부른다) */
  callOnce(chat: ChatM | null | undefined, system: string, user: string, maxTokens?: number, signal?: AbortSignal, task?: CallTask): Promise<string>;
  /** 가장 오래 기다린 사서 호출 — 하는 일과 걸린 시간(ms). 없으면 null */
  waiting(): { task: string; ms: number } | null;
  /** 「그만 기다리기」 — 기다리는 호출을 모두 놓는다. 반환: 놓은 수 */
  stopWaiting(): number;
  callJson(chat: ChatM | null | undefined, system: string, user: string, maxTokens?: number, signal?: AbortSignal, task?: CallTask, note?: { replied?: boolean; cut?: boolean; slip?: boolean; help?: string; why?: string }): Promise<ReturnType<typeof parseLoose>>;
  enqueue<T>(fn: () => T | PromiseLike<T>): Promise<T>;
  perspective(mem?: Mem | null): string;
  isSharedPerspective(v: string | undefined): boolean;
  hasChatPerspective(mem?: Mem | null): boolean;
  resolvePerspective(mem: Mem | null | undefined, shared: string): string;
  effectivePerspective(mem?: Mem | null): string;
  setPerspectivePreference(mem: Mem | null | undefined, value: string, local?: boolean): Promise<void>;
  bundleDefaults(): Record<string, unknown>;
  bundleOwner(chat?: ChatM | null): { key: string; label: string };
  applyBundleForChat(chat?: ChatM | null): boolean;
  reconcile(mem: Mem, msgs?: Msg[] | null): boolean;
  reconcileWithChat(mem: Mem, msgs?: Msg[] | null): boolean;
  repairNarratedSpeakers(mem: Mem, msgs?: Msg[] | null): number;
  repairStatusStamps(mem: Mem, msgs?: Msg[] | null): number;
  cleanCastFields(mem: Mem): number;
  repairChatSync(chat: ChatM, msgs?: Msg[] | null): Promise<{ changed: boolean; before: number; after: number }>;
  dropAffectedSummaries(mem: Mem, deleted: number[]): void;
  repairSummaryRecords(mem: Mem): number;
  mesHashOf(m?: Msg | null): string;
  mesHashLegacySet(m?: Msg | null): Set<string>;
  clearDerived(mem: Mem, msgId: string): void;
  shiftTurns(mem: Mem, at: number, d: number): void;
  dropTurn(mem: Mem, msgId: string): void;
  invalidateTurnByMesId(mem: Mem, msgId: string): void;
  pending(mem: Mem, msgs: Msg[], opt?: { includeHidden?: boolean; from?: number; to?: number }): Msg[];
  coveredByTurns(mem: Mem, msgs: Msg[], onlyParts?: boolean): Set<string>;
  unrecordedCount(chat: ChatM | null | undefined, mem: Mem, msgs: Msg[]): number;
  failedTurnMesIds(mem: Mem, msgs: Msg[]): string[];
  isSideMessage(msg?: Msg | null): boolean;
  messageStatusBars(msg?: Msg | null): StatusBar[];
  statusHistory(msgs?: Msg[] | null, limit?: number): StatusHistoryRow[];
  noteQuietPrompt(text?: unknown): void;
  tagSideMessage(chat: ChatM | null | undefined, msgs: Msg[] | null | undefined, msg: Msg | null | undefined, type?: string): boolean;
  saveMsgMarks(chat: ChatM, marked?: (Msg | null | undefined)[] | null): Promise<number>;
  checkOf(msg?: Msg | null): MemCheck | null;
  setCheck(msg: Msg, h: string, check: MemCheck | null): void;
  hadCheck(msg?: Msg | null): boolean;
  noteTyping(hasText: boolean): void;
  checkReply(chat: ChatM | null | undefined, msgs: Msg[], msg: Msg | null | undefined, opt?: CheckOpts): Promise<MemCheck | null>;
  queueCheck(chat: ChatM | null | undefined, msgs: Msg[], msg: Msg | null | undefined, opt?: CheckOpts): Promise<MemCheck | null>;
  checkReplyNow(chat: ChatM | null | undefined, msgs: Msg[], msg: Msg | null | undefined, signal?: AbortSignal): Promise<MemCheck | null>;
  archiveQueryOpt(mem: Mem, query: string, msgs?: Msg[] | null): ArchiveQueryOpt;
  onMessageUpdated(chat: ChatM | null | undefined, msgs: Msg[] | null | undefined, msg: Msg | null | undefined): void;
  onMessageEdited(chat: ChatM | null | undefined, msgs: Msg[], msg: Msg | null | undefined): Promise<void>;
  waitForChatIdle(what?: string): Promise<void>;
  chatGenerating(): boolean;
  activityLog: typeof activityLog;
  logActivity(kind: string, text: string, extra?: Record<string, unknown> | null): ActivityRow;
  activity(): ActivityRow[];
  clearActivity(): void;
  bannedPhrases(): string[];
  firstUserMesIndex(msgs: Msg[]): number;
  recordDelayTurns(): number;
  requiredStepsFor(msgs: Msg[], i: number): number;
  storyStepsAfter(msgs: Msg[], i: number): number;
  isSettledForRecord(msgs: Msg[], i: number): boolean;
  commitSettledTurns(chat: ChatM, mem: Mem, msgs: Msg[]): Msg[];
  batchSize(chat?: ChatM | null): number;
  hasRecordableProse(m?: Msg | null): boolean;
  recordable(m?: Msg | null): boolean;
  planRewindAfter(mem: Mem, msgs: Msg[], cutMesId: number): RewindPlan;
  detectBranchMismatch(mem: Mem, msgs: Msg[]): BranchMismatch | null;
  executeRewindAfter(chat: ChatM, mem: Mem, msgs: Msg[], cutMesId: number): Promise<RewindResult>;
  batchStart(mem: Mem, msgs: Msg[], i: number): number;
  batchEnds(mem: Mem, msgs: Msg[], i0: number, i1: number, K: number, includeHidden?: boolean): number[];
  commit(chat: ChatM, msgs: Msg[], ai: Msg, opts?: CommitOpts): Promise<Mem>;
  queueCommit(chat: ChatM, msgs: Msg[], ai: Msg, opts?: CommitOpts): Promise<Mem>;
  redoChanged(chat: ChatM, msgs: Msg[]): Promise<number>;
  post(chat: ChatM, msgs: Msg[], signal?: AbortSignal): Promise<void>;
}

// 설정 묶음(cfg)은 한 번에 이어지는 일 안에서는 한 번만 짓는다 — 메시지마다 부르는 곳(막간 가리기 · 상태창 읽기)이 있어 긴 대화에서는 한 번 훑는 데 수백 번을 새로 지었다.
// 설정이 저장되거나(S.set 의 'settings') 그 일이 끝나면 버린다. 돌려받은 묶음은 고치지 않는다 (설정을 그 자리에서 고쳤으면 바로 S.set 으로 저장한다)
let cfgMemo: { s: unknown; c: Cfg } | null = null;
onEvent('settings', () => { cfgMemo = null; });

export const part1: Part1 & ThisType<MemoryApi> = {
  async load(chatId) {
    if (!cache.has(chatId)) {
      const saved = await DB.get('mem', chatId), m: Mem = { ...empty(chatId), ...(saved || {}) };
      if (saved && !saved.bondRev) m.bondRev = 0;
      if (saved && typeof m.perspective === 'string' && !m.perspectiveScope) m.perspectiveScope = 'chat';   // 옛 서고: 적용 범위를 적기 전에는 글이 적혀 있으면 이 대화만의 방식이었다
      if (m.chapters && !m.chunks.length) { m.chunks = m.chapters; m.chunked = m.chaptered || 0; }
      for (const k of SHELVES) if (!Array.isArray(m[k])) m[k] = [];
      if ((m.bondRev || 0) < 1) { for (const b of m.bonds) this.compactBondLog(b); m.bondRev = 1; }   // 같은 단계를 말만 바꿔 여러 칸으로 쌓아 둔 관계선을 한 번 접는다
      if (m.bondRev < 3) { for (const b of m.bonds) this.untangleBondLog(b); m.bondRev = 3; }   // 옛 턴을 나중에 기록해 뒤집힌 관계선을 한 번 바로잡는다 (턴 차례는 자리가 곧 차례라 따로 펴지 않는다)
      if (m.bondRev < 4) { regroupTypes(m.bonds); m.bondRev = 4; }   // 서고 v2.31.57: 무리를 옮긴 갈래(경계 → 그 밖)를 적어 둔 관계선에도 한 번 맞춘다
      settleSummaryShelves(m);   // 연대기 사이에 눌러앉은 묶음 요약 · 별칭 칸의 "없음" · 두 번 붙은 시각을 한 번 걷는다
      this.splitNameShelves(m);   // 함께 있던 사람 칸의 괄호 설명 · 한 칸에 여럿 적힌 기억 주인을 한 번 바로잡는다
      tidyOldShelves(m);   // 가려 둔 일을 한 번 더 들고 있던 공개 턴 기록 · 별칭 칸에 남은 특성 낱말 · 사이 구간을 건너뛰어 합쳐진 연대기를 한 번 걷는다
      if ((m.tieRev || 0) < 1 || m.shifts != null) liftTies(m);   // 옛 꼴의 인연(종류) · shifts 를 새 꼴(갈래 · 한마디 · 전환점)으로 — 저장은 다음 저장 때
      cache.set(chatId, m);
    }
    return cache.get(chatId)!;
  },
  get: chatId => cache.get(chatId) || null,
  async save(mem) { cache.set(mem.id, mem); savedAt.set(mem, Date.now()); await DB.put('mem', mem); emit('memory', mem); },
  async reset(chatId) { const m = empty(chatId); await this.save(m); overrides.delete(chatId); audits.delete(chatId); lasts.delete(chatId); freezes.delete(chatId); recallRuns.delete(chatId); return m; },
  cfg() {
    const s: RawCfg = S.settings.memory || {}; if (cfgMemo && cfgMemo.s === s) return cfgMemo.c; this.migrateSettings(s);
    const c: Cfg = { ...MEMORY_DEFAULTS, ...s, embed: { ...MEMORY_DEFAULTS.embed, ...(s.embed || {}) }, prompts: { ...MEMORY_DEFAULTS.prompts, ...(s.prompts || {}) }, fossil: fossilShape(s.fossil) };
    // 빈 문자열 = 기본값. 옛 기본 프롬프트를 그대로 저장해 둔 것도 손대지 않은 것이므로 새 기본값을 쓴다
    if (c.prompt && untouchedPrompt('archivist', c.prompt)) c.prompt = '';
    for (const k of ['supervisor', 'chunk', 'arc']) if (c.prompts[k] && untouchedPrompt(k, c.prompts[k])) c.prompts[k] = '';
    if (S.settings.memory === s) { cfgMemo = { s, c }; queueMicrotask(() => { cfgMemo = null; }); }
    return c;
  },
  /**
   * 설정 개정. 프롬프트 개정: 손대지 않은 프롬프트만 새 기본값으로 바꾸고(빈 문자열로 비운다), 직접 고친 프롬프트는 그대로 두고 "새 기본값이 나왔다"는 표시만 남긴다.
   * 저장은 다음 설정 저장 때 함께 된다 (그전까지는 열 때마다 같은 판정을 다시 한다)
   */
  migrateSettings(s = S.settings.memory) {
    if (!s || typeof s !== 'object' || ((s.promptRev || 1) >= MP.PROMPT_REV && (s.settingsRev || 1) >= 6)) return false;
    if ((s.promptRev || 1) < MP.PROMPT_REV) {
      if (!s.promptOutdated || typeof s.promptOutdated !== 'object') s.promptOutdated = {};
      for (const k of PROMPT_KEYS) {
        const cur = String((k === 'archivist' ? s.prompt : s.prompts?.[k]) ?? '');
        if (untouchedPrompt(k, cur)) { if (cur) { if (k === 'archivist') s.prompt = ''; else s.prompts![k] = ''; } delete s.promptOutdated[k]; }
        else s.promptOutdated[k] = MP.PROMPT_REV;
      }
      s.promptRev = MP.PROMPT_REV;
    }
    if ((s.settingsRev || 1) < 3) { if (s.responseTokens === 6000 || s.responseTokens! <= 2048) s.responseTokens = MEMORY_DEFAULTS.responseTokens; if (s.tokenBudget === 1600 || s.tokenBudget === 4000) s.tokenBudget = MEMORY_DEFAULTS.tokenBudget; if (s.minCosine === 0.05) s.minCosine = MEMORY_DEFAULTS.minCosine; if (s.fossil === 40) s.fossil = { ...FOSSIL }; s.settingsRev = 3; }   // 사서 응답 상한의 옛 기본값을 올린다 (직접 바꾼 값은 둔다)
    // rev 4: 문제를 부르던 옛 기본값을 고친다 (옛 기본값 그대로 저장된 것만 — 직접 바꾼 값은 둔다)
    //  · 기록 지연 0 → 1: 답변을 받자마자 적으면 다시 받을(리롤) 때마다 그 기록을 걷고 다시 적는다 — 내가 다음 말을 보내 그 답변을 받아들인 뒤에 적는다
    //  · 전환점 기록 끔 → 켬: 기록 호출에 함께 받아 호출은 늘지 않는다. 전환점이 없으면 캐릭터 설명의 시작 설정이 뒤집힌 것을 장부가 붙들지 못한다
    //  · 자동 숨김 때 남기는 메시지 6 → 20: 세 번 주고받은 것만 남기면 방금 일의 결이 끊긴다
    if ((s.settingsRev || 1) < 4) { if (s.preserveRecent === 6) s.preserveRecent = 20; s.settingsRev = 4; }
    // rev 5: 옛 기록을 최근 대화 옆에 끌어오는 회상 덧붙이기를 기본으로 끈다 — 켜 두면 모델이 끝난 시절(이야기 첫머리)로 되돌아갔다 (옛 기본값 그대로인 것만 · 직접 바꾼 값은 둔다)
    if ((s.settingsRev || 1) < 5) { if (s.rawRecall === 'auto') s.rawRecall = 'off'; if (s.sceneCards === 1) s.sceneCards = 0; if (s.mindLines === 2) s.mindLines = 0; s.settingsRev = 5; }
    // rev 6: 주입 예산 기본값 8000 → 20000 (옛 기본값 그대로인 것만 · 직접 바꾼 값은 둔다)
    if ((s.settingsRev || 1) < 6) { if (s.tokenBudget === 8000) s.tokenBudget = MEMORY_DEFAULTS.tokenBudget; s.settingsRev = 6; }
    // rev 7: 자동 숨김 때 늘 보이게 둘 답변 40 → 20 (40개면 20개 숨기고 20개 보인다 · 옛 기본값 그대로인 것만)
    if ((s.settingsRev || 1) < 7) { if (s.keepTurns === 40 && (s.hideUnit ?? 20) === 20) s.keepTurns = 20; s.settingsRev = 7; }
    // rev 8: 자동 숨김을 답변 수가 아니라 메시지 수(내 말 · 답 모두)로 센다. 옛 기본값은 새 기본값(30 · 20)으로, 직접 바꾼 값은 두 배로 옮겨 보이는 양이 반토막 나지 않게 한다
    if ((s.settingsRev || 1) < 8) {
      const k = Number(s.keepTurns), u = Number(s.hideUnit) || 20;
      if (s.keepTurns != null) { if ((k === 40 || k === 20) && u === 20) s.keepTurns = 30; else if (Number.isFinite(k) && k > 0) { s.keepTurns = Math.min(1000, Math.round(k * 2)); s.hideUnit = Math.min(500, Math.round(u * 2)); } }
      s.settingsRev = 8;
    }
    return true;
  },
  /** 기본 프롬프트 글 (key: archivist · supervisor · chunk · arc) */
  promptDefault: key => PROMPTS[key as keyof typeof PROMPTS] || '',
  /** 지금 실제로 쓰이는 프롬프트 글 (직접 고친 글, 없으면 기본값) */
  promptText(key) { const c = this.cfg(); return (key === 'archivist' ? c.prompt : c.prompts[key]) || PROMPTS[key as keyof typeof PROMPTS] || ''; },
  /** 직접 고친 탓에 새 기본값으로 바뀌지 않은 프롬프트들 (안내: "새 기본 프롬프트가 나왔습니다 … [기본값]") */
  promptOutdated() { const s: RawCfg = S.settings.memory || {}; this.migrateSettings(s); return Object.keys(s.promptOutdated || {}).filter(k => PROMPT_KEYS.includes(k) && !untouchedPrompt(k, k === 'archivist' ? s.prompt : s.prompts?.[k])); },
  /** 프롬프트를 기본값으로 되돌린다 (안내도 지운다) */
  resetPrompt(key) {
    const s = S.settings.memory as Cfg | undefined; if (!s || !PROMPT_KEYS.includes(key)) return;
    if (key === 'archivist') s.prompt = ''; else s.prompts = { ...(s.prompts || {}), [key]: '' };
    if (s.promptOutdated) delete s.promptOutdated[key];
    S.set({ memory: s });
  },
  getStringHash,
  /** 이 작업에 쓸 연결 — 작업별로 따로 골랐고 그 연결이 아직 있으면 그것, 아니면 사서 연결(→ 보조 연결 → 대화 연결) */
  conn(chat, task) {
    const pick = (t?: string) => { const own = t && TASK_HELPER[t] ? S.settings.helpers?.[TASK_HELPER[t]] : ''; return (own && S.get('conns', own)) || null; };
    return pick(task) || (task === 'check' ? pick('light') : null) || S.helperConn('memory', chat);
  },
  /** 막혔을 때 대신 쓸 연결 (S.settings.helpers.memoryFallback) — 고르지 않았거나, 지워졌거나, 방금 쓴 연결과 같으면 null */
  fallbackConn(used) { const id = S.settings.helpers?.memoryFallback, c = id ? S.get('conns', id) : null; return c && c.id !== used?.id ? c : null; },
  /** 기록 대신 돌아온 거절 · 사과문인가 — JSON 이나 기록 구조(WHEN/PLOT…)가 있으면 기록 안에 그런 말이 든 것이다 */
  refusedReply(text) { const s = String(text ?? ''); return looksRefused(s) && !s.includes('{') && !REC_ANY.test(s); },
  /** 사서 호출 한 번을 오늘 쓴 양에 더한다 (글자 수로 어림 — 실패한 호출도 읽은 만큼은 나갔다) */
  recordUsage(task, input, output) {
    usageToday = noteUsage(loadUsage(), task, input, output, usageDay());
    try { globalThis.localStorage?.setItem(USAGE_KEY, JSON.stringify(usageToday)); } catch { /* 저장 못 해도 세는 데는 지장 없다 */ }
  },
  /** 오늘 쓴 양 { day, tasks: { record · summary · light: { calls, in, out } } } — 오늘 것이 없으면 null */
  usage() { const u = loadUsage(); return u && u.day === usageDay() ? u : null; },
  busy: () => G.busy,
  /** 요약 출력 언어 지시 (프롬프트 뒤에 붙인다) */
  languageDirective() { const l = this.cfg().language || 'auto'; return LANG_DIRECTIVES[l as keyof typeof LANG_DIRECTIVES] || (l && !/^(auto)$/.test(l) ? `LANGUAGE (MANDATORY): Write ALL output in ${l}. Keep quoted dialogue in its original language.` : LANG_DIRECTIVES.auto); },
  langLine() { return '\n\n' + this.languageDirective(); },
  /** 생각하는 모델은 사고에 쓴 토큰도 응답 상한을 먹는다 — 여유분을 얹되 사서 최대 응답 토큰은 넘기지 않는다 */
  tok(want) { const c = this.cfg(), head = Math.max(0, +c.reasoningHeadroom || 0); return Math.max(want, Math.min(+c.responseTokens || want, want + head)); },
  /** 사서 호출. task 로 연결을 고르고(기본 'record'), 생각 적게(lowThink)는 모든 작업에 같은 설정을 쓴다 */
  call(chat, system, user, maxTokens, signal, task = 'record') { 
    const limit = Math.max(0, Math.round(Number(this.cfg().auxTimeoutSec ?? 600)) || 0);
    return waitFor(task, this.callOnce(chat, system, user, maxTokens, signal, task), limit, () => this.logActivity('error', t('memoria.engine.log.waitLimit', { min: Math.round(limit / 6) / 10 }), chat?.id ? { chatId: chat.id } : undefined));
  },
  waiting() { const o = oldestWait(); return o ? { task: o.task, ms: Date.now() - o.since } : null; },
  stopWaiting() { const all = [...auxInflight]; for (const e of all) e.stop(); return all.length; },
  async callOnce(chat, system, user, maxTokens, signal, task = 'record') {
    let reply = ''; const conn = this.conn(chat, task), send = (c: typeof conn) => quickCall(system, user, { maxTokens: this.tok(maxTokens || 1500), signal, conn: c, lowThink: this.cfg().lowThink !== false });
    const count = (out: string) => { try { this.recordUsage(task, `${system}\n${user}`, out); } catch { /* 세지 못해도 호출 결과는 그대로 */ } };
    // 대체 연결: 연결이 내용을 문제 삼아 막았거나, 기록 · 요약 대신 거절문이 돌아왔을 때만 한 번 다른 연결로 다시 보낸다 (고르지 않았으면 아무 일도 없다)
    const fb = this.fallbackConn(conn), swap = (why: string) => { count(reply); this.logActivity('defer', t('memoria.engine.log.fallback', { from: conn?.name || conn?.model || '?', to: fb!.name || fb!.model || '?', why })); return send(fb || undefined); };
    try {
      try { reply = await send(conn); }
      catch (e: any) { if (!fb || signal?.aborted || e?.name === 'AbortError' || !looksBlocked(e)) throw e; reply = await swap(t('memoria.engine.why.blocked')); return tidyReply(reply); }
      if (fb && (task === 'record' || task === 'summary') && this.refusedReply(reply)) { const first = reply; reply = ''; try { reply = await swap(t('memoria.engine.why.refused')); } catch (e: any) { if (e?.name === 'AbortError' || signal?.aborted) throw e; reply = first; } }
      return tidyReply(reply);   // 한글 · 가나 · 한자 앞에 낀 엉뚱한 문자 몇 자를 걷는다
    }
    finally { count(reply); }
  },
  /** note.replied: 모델이 답은 했는가 (연결 오류와 "읽을 수 없는 답"을 가른다) · note.cut: 답이 출력 한도에서 잘려 끝까지 적힌 항목만 읽었다 · note.slip: 형식이 틀려 고쳐 읽었거나 다시 물었다 · note.help: 다시 물을 때 덧붙일 도움말 */
  async callJson(chat, system, user, maxTokens, signal, task = 'record', note) {
    let err = null, unread = false;   // unread: 답은 왔는데 읽지 못한 적이 있다 (연결 오류로 다시 보낸 것과 가른다)
    for (let attempt = 0; attempt < 3; attempt++) {   // 읽지 못한 답 · API 오류(순간 혼잡 · 속도 제한) 모두 간격을 두고 세 번까지
      if (attempt) await new Promise(r => setTimeout(r, attempt * 2500));
      let j = null; try { const raw = await this.call(chat, system + (attempt ? '\n\nFORMAT WARNING: the previous reply could not be parsed. Respond with EXACTLY ONE minified JSON object — no code fences, no commentary, nothing before "{" or after "}".' + (note?.help || '') : ''), user, maxTokens, signal, task), read = parseLooseEx(raw); j = read.value; err = null; if (!j) { unread = true; if (note) note.why = failWhyOf(raw); } if (note) { note.replied = true; if (j) note.cut = read.cut; if (j && (read.mended || unread)) note.slip = true; } } catch (e: any) { if (e.name === 'AbortError' || signal?.aborted || e?.cancelled) throw e; err = e; console.warn(`[장기기억] 사서 호출 실패 (${attempt + 1}/3)`, e); if (note) note.why = connWhyOf(e); }   // 그만 기다리기로 놓은 호출은 다시 보내지 않는다
      if (j) return j;
    }
    if (err) throw err;
    return null;
  },
  enqueue(fn) { G.busy++; emit('memory:busy', G.busy); const p = G.queue.then(fn); G.queue = p.catch(() => { }); return p.finally(() => { G.busy--; emit('memory:busy', G.busy); }); },
  /** 이 대화에 적용되는 기억 · 서술 방식 ('' 자동, PUBLIC_ONLY, NARRATOR, 또는 인물 이름) — 이 대화만 따로 정한 것이 있으면 그것, 없으면 공통 기본값 */
  perspective(mem) { return this.effectivePerspective(mem); },
  /** 모든 대화가 함께 쓸 수 있는 방식인가 (자동 · 공개 기억만 · 소설·풀사칭). 특정 인물 시점은 그 이야기에만 속한다 */
  isSharedPerspective: v => ['', PUBLIC_ONLY, NARRATOR].includes(v as string),
  /** 이 대화만 따로 정한 방식이 있는가. 적용 범위를 적기 전에 고른 인물 시점도 그 이야기의 것으로 본다 */
  hasChatPerspective(mem) {
    if (!mem) return false; if (mem.perspectiveScope === 'chat') return true; if (mem.perspectiveScope === 'default') return false;
    return typeof mem.perspective === 'string' && !this.isSharedPerspective(mem.perspective);
  },
  resolvePerspective(mem, shared) { return this.hasChatPerspective(mem) || !this.isSharedPerspective(shared) ? (typeof mem?.perspective === 'string' ? mem.perspective : '') : shared; },
  effectivePerspective(mem) {
    const s = S.settings.memory; let shared = typeof s?.perspective === 'string' ? s.perspective : '';
    if (!this.isSharedPerspective(shared)) {   // 공통 기본값에는 공통 방식만 둔다 — 처음 연 대화의 선택으로 한 번 채우고, 그 뒤의 대화는 덮어쓰지 못한다
      shared = mem && !this.hasChatPerspective(mem) && this.isSharedPerspective(mem.perspective) ? mem.perspective! : '';
      if (mem && s) { s.perspective = shared; S.set({ memory: s }); }
    }
    return this.resolvePerspective(mem, shared);
  },
  /** 기억 · 서술 방식을 고른다. local: 이 대화만 따로(인물 시점도 고를 수 있다) · 아니면 공통 기본값(자동 · 공개 기억만 · 소설·풀사칭). 고쳐 둔 1회용 장부는 버린다 */
  async setPerspectivePreference(mem, value, local) {
    if (typeof value !== 'string' || (!local && !this.isSharedPerspective(value))) throw new Error(t('memoria.engine.err.perspective'));
    if (local && !mem) throw new Error(t('memoria.engine.err.noChat'));
    this.effectivePerspective(mem);
    if (!local) { const s = S.settings.memory || (S.settings.memory = {} as Cfg); s.perspective = value; S.set({ memory: s }); }
    if (mem) { mem.perspective = value; mem.perspectiveScope = local ? 'chat' : 'default'; overrides.delete(mem.id); await this.save(mem); }
  },

  // ════════ 설정 세트 — 봇 · 대화마다 다른 설정 ════════
  /** 세트에 담을 수 있는 설정의 기본값. 모든 대화 공통이어야 하는 것(켜기/끄기 · 임베딩 · 프롬프트와 개정 번호 · 공통 서술 방식 · 세트 자체)은 뺀다 */
  bundleDefaults() { return Object.fromEntries(Object.entries(MEMORY_DEFAULTS).filter(([k]) => !BUNDLE_SKIP.includes(k) && !BUNDLE_EXCLUDED.includes(k))); },
  /** 세트를 붙일 대상 — 이 대화의 (첫) 캐릭터 */
  bundleOwner(chat) { const c = S.get('chars', chat?.charIds?.[0]); return c ? { key: `char:${c.id}`, label: t('memoria.engine.bundle.ownerNamed', { name: c.name || '' }) } : { key: '', label: t('memoria.engine.bundle.owner') }; },
  /** 지금 대화에 맞는 세트로 설정을 갈아 끼운다 — 먼저 보는 순서: 이 대화에 붙인 것 → 캐릭터에 붙인 것 → 기본 설정. 바뀌었으면 true */
  applyBundleForChat(chat) {
    const s = S.settings.memory || (S.settings.memory = {} as Cfg), defaults = this.bundleDefaults();
    this.migrateSettings(s);
    // 살아 있는 설정에 빠진 칸은 기본값으로 채워 둔다 — 세트를 뗐을 때 세트의 값이 기본 설정에 남지 않게 (맡아 두는 기본 설정에는 있는 칸만 담긴다)
    for (const [k, v] of Object.entries(defaults)) if (s[k] === undefined) s[k] = v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
    const name = chat ? resolveBundleName(s, { chatBundle: String(chat.memBundle || ''), ownerKey: this.bundleOwner(chat).key }) : '';
    if (!switchBundle(s, name, defaults)) return false;
    S.set({ memory: s });
    this.reinjectNow(chat);   // 얼려 둔 장부 · 삼갈 표현 목록은 새 설정으로 다시 짓는다
    this.logActivity('bundle', name ? t('memoria.engine.log.bundleOn', { name }) : t('memoria.engine.log.bundleOff'));
    return true;
  },

  // ════════ 대화와 기록 맞추기 ════════
  /**
   * 대화 메시지와 저장된 턴 기록을 맞춘다. 지워졌거나 글이 바뀐(수정 · 스와이프) 답변, 막간이 된 답변의 턴을 걷어내고 그 턴이 고친 값은 이전 값으로 되돌린다.
   * 턴은 메시지 id 로 묶여 있어, 앞쪽 삭제로 번호가 밀려도 내용으로 자리를 다시 찾을 필요가 없다. 반환: 바뀐 것이 있는지 (저장은 부른 쪽이)
   */
  reconcile(mem, msgs) {
    const byId = new Map((msgs || []).map(m => [m.id, m])), gone = [], inPlace = [], partHit: typeof mem.turns = []; let changed = false;
    // 기록한 뒤에 직접 숨긴 메시지 (설정 forgetHidden) — 자동 숨김(memHidden)과 일부러 색인한 숨긴 메시지(turn.hid)는 숨겨져 있어도 기록이 살아 있어야 한다
    const forget = this.cfg().forgetHidden === true;
    for (const t of mem.turns) {
      const m = byId.get(t.msgId);
      if (!m || m.role === 'user' || this.isSideMessage(m) || (forget && m.hidden && !m.memHidden && !t.hid && !t.failed)) { gone.push(t); continue; }   // 이미 기록된 막간은 그 턴의 기억째 걷어낸다
      const h = mesHashOf(m);
      // 기록에 함께 든 다른 메시지(내 말 · 묶음의 앞 답장)가 고쳐지거나 지워졌으면 이 기록은 옛 내용이다 — 걷어내고 다시 기록한다 (parts 가 없는 옛 기록은 보지 않는다)
      if (t.hash === h) { if (Array.isArray(t.parts) && t.parts.some(([id, ph]) => { const p = byId.get(id); return !p || mesHashOf(p) !== ph; })) { inPlace.push(t); partHit.push(t); } continue; }
      if (mesHashLegacySet(m).has(t.hash!)) { t.hash = h; changed = true; continue; }   // 옛 방식 해시 → 새 해시로 옮긴다
      inPlace.push(t);
    }
    // 안전장치 — 여러 턴이 한꺼번에 "사라졌다"고 나왔는데 그 자리의 메시지가 멀쩡히 남아 있다면, 메시지를 고친 게 아니라 해시 계산 방식이 바뀐 것이다 (기록을 지우지 않고 해시만 새로 잰다)
    let orphans = [...gone, ...inPlace];
    if (inPlace.length >= 3 && inPlace.length >= orphans.length * 0.8) {
      for (const t of inPlace) { t.hash = mesHashOf(byId.get(t.msgId)); if (Array.isArray(t.parts)) t.parts = t.parts.filter(([id]) => byId.has(id)).map(([id]) => [id, mesHashOf(byId.get(id))]); }
      console.warn(`[장기기억] 턴 ${inPlace.length}개의 해시가 맞지 않지만 메시지는 그대로 있어 기록을 유지했습니다 (해시 방식 변경으로 판단)`);
      orphans = gone; changed = true;
    }
    if (orphans.length) {
      for (const t of partHit) if (orphans.includes(t)) { let set = redoTurns.get(mem.id); if (!set) redoTurns.set(mem.id, set = new Set()); set.add(t.msgId); }
      const dead = new Set<string | undefined>(orphans.map(t => t.msgId)), idx = orphans.map(t => mem.turns.indexOf(t)), lost = new Set(idx), alive: (n: number) => boolean = n => Number.isInteger(n) && n >= 0 && n < mem.turns.length && !lost.has(n);
      // 끝자락이 잘려 나간 경우(분기 · 스와이프 · 마지막 답변 삭제)는 턴마다 적어 둔 이전 모습으로 거꾸로 되돌린다 — 미래에 고친 인물 · 상태 · 물건이 남지 않게
      const undone = applyUndo(mem, new Set(orphans));
      if (undone) console.info(`[장기기억] 되돌리기: 사라진 턴 ${undone}개가 고친 인물 · 상태 · 설정 · 물건 · 관계를 그 앞 모습으로 되돌림`);
      // 인물 카드를 낳은 답변 (되돌리기가 카드의 msgId 를 비우기 전에 적어 둔다. 직접 적었거나 이어받은 카드에는 없다)
      const born = new Map(mem.cast.map(c => [c, Object.hasOwn(c, 'firstMsgId') ? c.firstMsgId || '' : (c.first === c.updated ? c.msgId || '' : '')]));
      for (const t of orphans) this.clearDerived(mem, t.msgId);
      this.dropAffectedSummaries(mem, idx);
      // 인물 · 물건은 "생성 턴 또는 마지막 갱신 턴 가운데 하나라도 아직 남아 있으면" 둔다 — 합쳐진 최신 프로필은 지키되, 둘 다 사라졌으면(관련된 턴이 전부 지워졌으면) 정리한다.
      // (턴별로 하나씩 지우면서 판단하면 갱신 이력이 있는 인물은 영영 지워지지 않는다 — 전체 삭제 결과를 놓고 한 번에 본다)
      mem.cast = mem.cast.filter(c => c.manual || c.locked || !dead.has(born.get(c)) || alive(c.updated!));
      mem.items = mem.items.filter(i => i.manual || !dead.has(i.msgId) || alive(i.updated!));
      for (const at of [...idx].sort((a, b) => b - a)) { mem.turns.splice(at, 1); this.shiftTurns(mem, at, -1); }   // 뒤에서부터 걷어내며 번호를 빈틈없이 다시 매긴다
      syncDaysToDates(mem.turns); mem.clockDays = clockTotal(mem.turns);
      changed = true;
    }
    // 끝 메시지가 사라진 대목(분기 · 되감기 · 삭제로 잘림) — 직접 적은 기억이지만 그 일이 없던 일이 됐다
    if (byId.size && mem.memories.some(m => m.span)) {
      const before = mem.memories.length; mem.memories = mem.memories.filter(m => !(m.span && !byId.has(m.span.to)));
      if (mem.memories.length !== before) { changed = true; this.logActivity('update', t('memoria.passage.logDropped', { n: before - mem.memories.length })); }
    }
    // 지워진 답을 읽어 둔 사서의 답은 다시 쓸 일이 없다 (분기 · 되감기 · 삭제로 잘린 뒤)
    if (Array.isArray(mem.recCache) && mem.recCache.length) {
      const kept = mem.recCache.filter(c => c && byId.has(String(c.k).split(':')[0]));
      if (kept.length !== mem.recCache.length) { mem.recCache = kept; changed = true; }
    }
    // 이야기 이어쓰기 · 확장 태그가 섞인 요약을 정리하고, 별칭이 있는데도 다른 표기로 남아 있는 상태 · 기억을 정식 이름으로 접는다 (접을 게 없으면 순회만 하고 끝난다)
    const repaired = this.repairSummaryRecords(mem);
    if (repaired) { console.info(`[장기기억] 요약 복구: 이야기 이어쓰기 · 확장 태그가 섞인 기록 ${repaired}건 정리`); changed = true; }
    const folded = this.foldAliases(mem);
    if (folded.states || folded.memories) { console.info(`[장기기억] 이름 접기: 상태 ${folded.states}건 · 기억 ${folded.memories}건을 정식 이름으로 통합`); changed = true; }
    const restamped = this.repairStatusStamps(mem, msgs);
    if (restamped) { this.logActivity('update', t('memoria.engine.log.restamped', { n: restamped })); changed = true; }
    // 대화마다 한 번: 소설 모드에서 잘못 붙은 "누가 한 말" 다시 가리기 · 인물 카드에 밀려 적힌 칸 걷어 내기
    const oldSpeakerRev = mem.speakerRev;
    const respoken = this.repairNarratedSpeakers(mem, msgs);
    if (mem.speakerRev !== oldSpeakerRev) changed = true;
    if (respoken) { this.logActivity('update', t('memoria.engine.log.respoken', { n: respoken })); changed = true; }
    if ((mem.castRev || 0) < 2) { const cleaned = this.cleanCastFields(mem); mem.castRev = 2; changed = true; if (cleaned) this.logActivity('update', t('memoria.engine.log.castCleaned', { n: cleaned })); }
    // 서고 v2.31.7: 원본(실리태번 확장)의 인물 편집 창에서 빈 칸이 다음 줄을 삼켜 생긴 값("별칭: 특성: 능청스러움, 단호함 …") — 가져온 서고에 남아 있으면 걷는다 (직접 고친 카드에만 생기는 것이라 그런 카드도 본다)
    if ((mem.castRev || 0) < 3) {
      let cleaned = 0;
      for (const c of mem.cast || []) {
        let hit = false;
        for (const f of ['role', 'age', 'occupation', 'appearance', 'voice', 'core'] as const) if (c[f] && EDIT_LABEL_RE.test(String(c[f]))) { delete c[f]; hit = true; }
        const at = (c.aka || []).findIndex(a => EDIT_LABEL_RE.test(String(a)));
        if (at >= 0) { c.aka = c.aka!.slice(0, at); hit = true; }   // 그 뒤의 것도 삼킨 줄을 쉼표로 쪼갠 조각이다
        const tr2 = (c.traits || []).filter(x => !EDIT_LABEL_RE.test(String(x)));
        if (tr2.length !== (c.traits || []).length) { c.traits = tr2; hit = true; }
        if (hit) cleaned++;
      }
      mem.castRev = 3; changed = true;
      if (cleaned) this.logActivity('update', t('memoria.engine.log.castSwallowed', { n: cleaned }));
    }
    // 서고 v2.31.8: 예전 판은 「잊은 것 찾기」에서 안 떠오른 기억을 메울 때 그 기억을 고정했다 (무슨 말에든 답마다 실렸다) — 고정을 풀고 단서로 바꾼다
    if (mem.forgot && (mem.forgot.fixRev || 0) < 1) {
      let undone = 0;
      for (const h of mem.forgot.holes || []) {
        if (h.done !== 'pinned') continue;
        const m = h.src?.kind === 'memory' ? mem.memories.find(x => x.id === (h.src as { id: string }).id) : null;
        if (m && m.pinned) { m.pinned = false; cueFromQuestion(mem, m, h); undone++; }
        h.done = 'cued';
      }
      mem.forgot.fixRev = 1; changed = true;
      if (undone) this.logActivity('update', t('memoria.engine.log.forgotUnpinned', { n: undone }));
    }
    return changed;
  },
  reconcileWithChat(mem, msgs) { return this.reconcile(mem, msgs); },
  /** 기억과 장면에 남은 인용의 화자를 원문으로 한 번 다시 가린다. 직접 편집했거나 불확실하면 보존한다. */
  repairNarratedSpeakers(mem, msgs) {
    if ((mem.speakerRev || 0) >= 2 || !msgs?.length || !mem.turns.length) return 0;
    const chat = S.get('chats', mem.id), narrated = this.perspective(mem) === NARRATOR;
    const host = hostOf(this, chat, mem).many, solo = !!chat && chat.charIds.length <= 1 && !host && !narrated;
    const people = mem.cast.filter(c => !c.disabled).map(c => ({ name: c.name, forms: c.aka || [] }));
    const at = new Map(msgs.map((m, i) => [m.id, i]));
    const name = (m: Msg) => this.canonName(mem, m.name || (m.role === 'user' ? S.persona(chat)?.name : S.get('chars', m.charId)?.name) || '');
    let fixed = 0;
    const fix = (row: { by?: string; to?: string }, quote: string, turn: Mem['turns'][number], id?: string) => {
      const ids = new Set([id, turn.msgId, ...(turn.parts || []).map(([key]) => key).reverse()]);
      for (const key of ids) {
        const i = key && at.get(key);
        if (typeof i !== 'number') continue;
        const m = msgs[i];
        if (m.role === 'system' || this.isSideMessage(m)) continue;
        const user = m.role === 'user';
        const other = user ? msgs[i + 1] : this.findPrecedingUserMessage(msgs, i);
        if (!user && other) ids.add(other.id);
        const author = narrated || (host && !user) ? '' : name(m);
        const partner = solo && other && other.role === (user ? 'assistant' : 'user') ? name(other) : '';
        const r = attributeQuote(visibleProse(msgText(m)), quote, { author, people, partner });
        if (!r.found) continue;
        if (!r.by) return;
        const by = this.canonName(mem, r.by), target = r.to && this.canonName(mem, r.to);
        const to = target && ekey(target) !== ekey(by) ? target : '';
        if (!by || (by === row.by && to === (row.to || ''))) return;
        row.by = by;
        if (to) row.to = to; else delete row.to;
        fixed++;
        return;
      }
    };
    for (const m of mem.memories) {
      if (!m.manual && m.by && m.quote && m.turn != null && mem.turns[m.turn]) fix(m, m.quote, mem.turns[m.turn], m.msgId);
    }
    for (const turn of mem.turns) for (const beat of turn.beats || []) if (beat?.by && beat.q) fix(beat, beat.q, turn);
    mem.speakerRev = 2;
    return fixed;
  },
  /**
   * 상태창이 아닌 줄에서 읽혀 턴에 찍힌 시간 · 장소를 걷어 낸다 (대화마다 한 번).
   * 전에는 화면에서 카드로 그려지는 소품 꼬리표나 문자 · 편지의 내용이 상태창 모양이면 그대로 읽었다.
   * 그 답변을 예전 판정과 지금 판정으로 다시 읽어, 예전 판정으로만 나오던 값이 찍힌 턴만 고친다 (사서가 적은 장면 값 · 직접 정한 모양으로 읽은 값은 그대로). 반환: 고친 턴 수
   */
  repairStatusStamps(mem, msgs) {
    if ((mem.statusRev || 0) >= 1) return 0;
    if (mem.turns.length && !(msgs || []).length) return 0;   // 대화를 아직 못 읽었다 — 다음에 한다
    const byId = new Map((msgs || []).map(m => [m.id, m])), readDates = this.cfg().storyDates !== false; let fixed = 0;
    mem.turns.forEach((tn, at) => {
      const m = byId.get(tn.msgId); if (!tn.when || !m || m.role === 'user') return;
      let was: StatusBar | null = null, now: StatusBar | null = null;
      try { const text = msgText(m); was = findStatusBars(text, { loose: true }).slice(-1)[0] || null; now = findStatusBars(text).slice(-1)[0] || null; } catch { return; }
      if (!was || tn.when !== was.when) return;                             // 사서가 적은 장면이거나 직접 정한 모양으로 읽은 값
      if (now && now.when === was.when && now.place === was.place) return;  // 진짜 상태창
      const bar = this.messageStatusBars(m).slice(-1)[0] || null;
      tn.when = bar?.when || '';
      if ((tn.where || '') === (was.place || '')) tn.where = bar?.place || '';
      if (readDates) { const prevDate = [...mem.turns.slice(0, at)].reverse().find(x => x.date)?.date || '', d = parseStoryDate(tn.when, prevDate); if (d) tn.date = d; else delete tn.date; }
      fixed++;
    });
    mem.statusRev = 1;
    return fixed;
  },
  /** 이미 저장된 인물 카드에서 밀려 적힌 값(다른 이름 · 나이 · 달라진 점)과 겹친 특성을 걷어 낸다 — 잠근 카드와 직접 적은 카드는 건드리지 않는다. 반환: 고친 카드 수 */
  cleanCastFields(mem) {
    let n = 0;
    for (const c of mem.cast || []) {
      if (c.locked || c.manual) continue;
      const names = (c.aka || []).filter(looksLikeAlias), growth = (c.growth || []).filter(g => !startsWithFieldLabel(g?.text)), age = c.age && !looksLikeAge(c.age) ? undefined : c.age;
      const traits = mergeTraits([], c.traits || [], 99), sameTraits = traits.length === (c.traits || []).length && traits.every((x, i) => x === c.traits![i]);   // 겹친 특성 (다혈질 · 불같은 다혈질)
      if (names.length === (c.aka || []).length && growth.length === (c.growth || []).length && age === c.age && sameTraits) continue;
      c.aka = names; c.growth = growth; if (age === undefined) delete c.age; if (!sameTraits) c.traits = traits; n++;
    }
    return n;
  },
  /** 수동 맞추기 — 이미 지워진 기록은 복구하지 않는다. 반환 { changed, before, after }(기록 턴 수) */
  async repairChatSync(chat, msgs) {
    const mem = await this.load(chat.id), before = mem.turns.length, changed = this.reconcile(mem, msgs);
    if (changed) { await this.save(mem); this.reinjectNow(chat); }
    return { changed, before, after: mem.turns.length };
  },
  /** 지워진 턴(0부터 세는 번호들)이 걸친 묶음 · 연대기 요약을 정리한다. 연대기는 병합 전 묶음 경계(src)가 남아 있으면 실제로 안 걸친 묶음은 독립 묶음으로 되살리고, 걸친 것만 버린다 */
  dropAffectedSummaries(mem, deleted) {
    const hits = (from: number, to: number) => deleted.some(i => i >= from && i <= to), revived: Summary[] = []; let minFrom = Infinity, minArcFrom = Infinity;
    mem.chunks = mem.chunks.filter(s => { if (!hits(s.from, s.to)) return true; minFrom = Math.min(minFrom, s.from); return false; });
    mem.arcs = mem.arcs.filter(s => {
      if (s.carried || !hits(s.from, s.to)) return true;
      minArcFrom = Math.min(minArcFrom, s.from);
      if (Array.isArray(s.src) && s.src.length) { for (const c of s.src) { if (hits(c.from, c.to)) minFrom = Math.min(minFrom, c.from); else revived.push({ id: 'c' + uid(), from: c.from, to: c.to, text: c.text }); } }
      else minFrom = Math.min(minFrom, s.from);   // 묶음 경계가 없는(옛) 연대기 — 통째로 버리는 수밖에 없다
      return false;
    });
    if (revived.length) { mem.chunks.push(...revived); mem.chunks.sort((a, b) => a.from - b.from); }
    // 연대기가 실제로 삭제로 사라졌을 때만 되감는다 — 안 그러면 그 자리에 새로 생길 연대기가 낡은 커서 값 때문에 "이미 검토됨"으로 잘못 건너뛰어질 수 있다
    if (minArcFrom < Infinity && (mem.arcCursor || 0) > minArcFrom) mem.arcCursor = minArcFrom;
    // 뒤에 아직 안 지워진 더 최신 요약이 남아 있으면(드문 중간 구간 삭제) 다음 계산(summaryCoveredTurn)이 그쪽을 기준으로 알아서 잡는다 — 여기선 덮어써도 안전하다
    if (minFrom < Infinity) mem.chunked = Math.min(mem.chunked || 0, minFrom);
  },
  /**
   * 이미 저장된 요약 · 턴 기록에서 이야기 이어쓰기와 확장 태그 블록을 걷어낸다.
   * 판정이 애매하면 그대로 두므로 여러 번 돌려도 안전하다. 반환: 고친 수
   */
  repairSummaryRecords(mem) {
    let fixed = 0;
    const fixText = (obj: TextRow, key: 'text', cap: number) => {
      const before = String(obj[key] || ''); if (!before) return;
      const after = fitSummary(sanitizeRecord(before), cap);
      if (after && after !== before) { obj[key] = after; delete obj.av; delete obj.avm; fixed++; }   // 본문이 바뀌었으니 묶음 임베딩은 다음 회상 때 다시 잡는다
    };
    for (const c of mem.chunks || []) fixText(c, 'text', 2000);
    for (const a of mem.arcs || []) { fixText(a, 'text', a.saga ? 2800 : 2400); for (const sc of Array.isArray(a.src) ? a.src : []) fixText(sc, 'text', 2000); }
    // 턴 기록은 구조가 없는 산문이라 태그 블록만 걷어낸다
    for (const t of mem.turns || []) {
      const before = String(t.digest || ''); if (!before || !before.includes('<')) continue;
      const after = cleanStr(transformTags(before.replace(/<!--[\s\S]*?-->/g, ' '), 'record'), 2000);
      if (after && after !== before) { t.digest = after; fixed++; }
    }
    return fixed;
  },
  mesHashOf: m => mesHashOf(m),
  mesHashLegacySet: m => mesHashLegacySet(m),
  /** 한 턴에서 나온 기록만 걷어낸다 (턴 자리는 남긴다). 그 턴이 고친 값은 한 단계 이전 값으로, 재확인만 한 줄은 재확인 이전으로 되돌린다 */
  clearDerived(mem, msgId) {
    const t = mem.turns.find(x => x.msgId === msgId), at = t ? mem.turns.indexOf(t) : -1; if (t && at >= timelineStart(mem.turns)) mem.clockDays = Math.max(0, (mem.clockDays || 0) - (t.days || 0));   // 지난 시간선의 턴은 지금 시계에 들어 있지 않다
    const bySummary = (by: string | undefined, turn: number | null | undefined, l: Pledge) => at >= 0 && !by && !l.manual && turn === at;   // 요약이 닫은 서약 — 답변이 아니라 턴 번호로만 묶여 있다
    mem.memories = mem.memories.filter(m => m.msgId !== msgId || m.manual || m.pinned);
    // 이 턴이 "지나간 일"로 물렸던 기억 · 상태 · 물건은 다시 살아난다 (사서가 기록하며 물린 것은 답변으로, 요약이 물린 것은 턴 번호로 묶여 있다. 직접 물린 것은 그대로)
    for (const m of mem.memories) { const r = m.retired; if (r && !r.manual && (r.msgId ? r.msgId === msgId : at >= 0 && r.turn === at)) delete m.retired; }
    // 이 답변에서 누가 알게 됐다 · 짐작하게 됐다고 적은 것은 답변과 함께 물린다 (그 전에 짐작만 하던 사람은 다시 짐작으로)
    for (const m of mem.memories) {
      const mine = Array.isArray(m.learned) ? m.learned.filter(x => x.msgId === msgId) : []; if (!mine.length) continue;
      for (const x of mine) { const not = (n: string) => ekey(n) !== ekey(x.who); if (x.guess) m.guessers = (m.guessers || []).filter(not); else { m.knowers = (m.knowers || []).filter(not); if (x.wasGuess) m.guessers = [...(m.guessers || []), x.who]; } }
      m.learned = m.learned!.filter(x => x.msgId !== msgId); if (!m.learned.length) delete m.learned; if (m.guessers && !m.guessers.length) delete m.guessers;
    }
    if (at >= 0) { for (const it of mem.items) if (it.dormant === at) delete it.dormant; for (const s of mem.status) if (s.expired === at) delete s.expired; for (const r of mem.canon) if (r.expired === at) delete r.expired;
      // 이 턴의 요약에서 내린 특성은 되돌린다
      for (const c of mem.cast) if ((c.traitsPast || []).some(x => x.turn === at)) { c.traits = [...(c.traits || []), ...c.traitsPast!.filter(x => x.turn === at).map(x => x.text)]; c.traitsPast = c.traitsPast!.filter(x => x.turn !== at); if (!c.traitsPast.length) delete c.traitsPast; } }
    for (const key of ['canon', 'status']) mem[key] = rollbackOrDrop(mem[key] as (CanonRow | StatusRow)[], msgId);
    // 그 턴에 처음 생긴 서약만 지운다 — 옛 서약이 이 턴에 다시 적혀 턴만 옮겨진 경우까지 지우면 오래 지켜 온 서약이 통째로 사라진다
    mem.pledges = mem.pledges.flatMap(l => {
      if (l.msgId === msgId && !l.manual) return [];
      if (l.updMsgId === msgId && !l.reMsgId) {   // 이 턴에서 문구 · 우선순위 · 상태가 다시 적힌 서약 → 그 이전 값으로 (그 앞의 문구가 남아 있으면 한 단계 더 되돌릴 수 있게 이어 둔다)
        if (!l.prev) return [{ ...l, turn: l.createdTurn ?? 0, updMsgId: '' }];
        const hist = Array.isArray(l.hist) ? l.hist : [], older = hist.length ? hist[hist.length - 1] : null;
        const back: Pledge = { ...l, summary: l.prev.summary, status: l.prev.status, priority: l.prev.priority, owner: l.prev.owner || '', turn: l.prevTurn ?? l.createdTurn ?? 0,
          updMsgId: l.prevBy || '', prev: older ? { summary: older.summary, status: older.status, priority: older.priority, owner: older.owner || '' } : null, prevTurn: older ? older.turn ?? null : null, prevBy: older?.by || '', hist: hist.slice(0, -1) };
        delete back.cues; delete back.cueSum;   // 단서는 물린 문구에 맞춘 것이라 버린다 — 다음 기록 때 다시 맞춘다
        if (!back.hist!.length) delete back.hist;
        return [back];
      }
      if (l.reMsgId === msgId) return [{ ...l, turn: l.createdTurn ?? l.turn ?? 0, reMsgId: '' }];   // 재확인만 됐다 — 재확인 이전 시점으로
      return [l];
    });
    for (const l of mem.pledges) {
      if (l.status === 'resolved' && (l.resolvedBy === msgId || (bySummary(l.resolvedBy, l.resolvedTurn, l) && l.resolution === SETTLED_AT_SUMMARY))) { l.status = 'active'; l.resolvedTurn = null; l.resolvedBy = ''; }   // 이 턴에서 "해소됨" 판정을 받은 서약은 다시 활성으로
      if (l.suggestResolved && (l.suggestBy === msgId || (at >= 0 && !l.suggestBy && l.suggestTurn === at))) { l.suggestResolved = false; l.suggestTurn = null; l.suggestBy = ''; l.suggestHow = null; l.suggestOutcome = null; }
      // 이 답변이 붙인 "지금" 한 줄 · 언급 · 깨움 · 기한은 그 답변과 함께 물린다
      while (l.latest && l.latest.msgId === msgId) l.latest = l.latest.was || null;
      if (msgId && l.seenBy === msgId) { l.seenTurn = l.seenPrev ?? null; l.seenPrev = null; l.seenBy = ''; }
      if (msgId && l.wokeBy === msgId) { if (l.status === 'active') { l.status = 'dormant'; l.sleptTurn = l.sleptTurn ?? l.wokeTurn ?? null; } l.wokeTurn = null; l.wokeBy = ''; }
      while (msgId && l.due && l.due.msgId === msgId) l.due = l.due.was || null;
      if (l.resolution && l.status !== 'resolved') l.resolution = null;
      if (l.outcome && l.status !== 'resolved') delete l.outcome;   // 다시 열린 서약은 지켰는지 어겼는지도 함께 물린다
    }
    // 인물 카드를 통째로 지울지는 여기서 보지 않는다(맞추기가 판단한다). 이 턴에 바뀐 칸만 한 단계 이전 값으로 되돌린다
    for (const c of mem.cast) {
      if (msgId && c.msgId === msgId) {
        if (c.prev && c.prevBy === msgId && !c.locked) { for (const k of ['role', 'age', 'occupation', 'appearance', 'voice']) c[k] = c.prev[k] || ''; c.traits = c.prev.traits || []; c.updated = c.prevTurn ?? c.first ?? 0; c.prev = null; c.prevTurn = null; c.prevBy = ''; }
        else c.updated = c.first ?? 0;   // 재확인만 됐던 경우 — 재확인 이전 시점으로만
        c.msgId = '';
      }
      // 이 턴에서 모은 남긴 말 · 달라진 점 · 바탕은 턴과 함께 사라진다 (직접 적은 것은 msgId 가 없어 남는다)
      if (Array.isArray(c.lines)) c.lines = c.lines.filter(l => l.pinned || !l.msgId || l.msgId !== msgId);
      // 갈아 끼운 줄은 앞 줄로 돌아간다. 앞 줄이 이 답의 것이면 그 앞 줄만 뗀다
      if (Array.isArray(c.growth)) c.growth = c.growth.map(g => { if (g.was?.msgId && g.was.msgId === msgId) g.was = null; return !g.msgId || g.msgId !== msgId ? g : (g.was || null); }).filter((g): g is NonNullable<typeof g> => !!g);
      // 「다시 쓰기」로 새로 적힌 바탕이면 다시 쓰기 전 바탕으로 돌아가고, 다음 기록 때 다시 쓴다
      if (c.core && c.coreMsgId && c.coreMsgId === msgId && !c.locked) {
        if (c.redo) { c.rereadAt = c.coreTurn != null ? c.coreTurn + 1 : mem.turns.length; c.core = c.redo.core || ''; c.coreTurn = c.redo.coreTurn ?? null; c.coreMsgId = c.redo.coreMsgId || ''; c.reread = true; }
        else { c.core = ''; c.coreTurn = null; c.coreMsgId = ''; }
      }
    }
    // 관계선: 이 턴에 적힌 단계만 걷어낸다 — 그 앞 단계가 다시 현재가 되고, 남는 단계가 없으면 줄 자체가 사라진다.
    // 이 턴이 같은 계단을 고쳐 쓴 것이었으면 고치기 전 글로, 새 계단을 놓은 것이었으면 그 계단을 걷어낸다
    for (const b of mem.bonds || []) b.log = (b.log || []).flatMap(e => (e.manual || !e.msgId || e.msgId !== msgId ? [e] : e.was ? [e.was] : []));
    if (msgId) for (const b of mem.bonds || []) if (b.said?.length) { b.said = b.said.filter(x => x.msgId !== msgId); if (!b.said.length) delete b.said; }   // 이 답변에서 센 말씨 표본
    mem.bonds = (mem.bonds || []).filter(b => b.log.length);
    dropTies(mem, msgId);   // 이 답변이 붙인 인연 읽기 · 전환점
    mem.items = mem.items.filter(x => x.msgId !== msgId || x.manual || (x.updated ?? x.first ?? x.turn) !== (x.first ?? x.turn));   /* 이 턴에 처음 적힌 물건만 지운다 — 뒤 턴이 고친 물건은 남긴다 (맞추기가 생성 · 갱신 턴이 모두 사라졌는지 본다) */ mem.milestones = mem.milestones.filter(x => x.msgId !== msgId || x.manual);
  },
  /** 턴 번호를 대화 순서대로 다시 맞춘다 (at 자리에서 d 만큼) */
  shiftTurns(mem, at, d) {
    const sh: (v: number) => number = v => (d < 0 ? v > at : v >= at) ? v + d : v, mv = <K extends string>(x: TurnKeys<K>, ...ks: K[]) => { for (const k of ks) if (x[k] != null) x[k] = sh(x[k]); };
    for (const k of ['memories', 'milestones'] as const) mem[k].forEach(x => mv(x, 'turn'));
    for (const m of mem.memories) if (m.retired && !m.retired.manual && m.retired.turn >= 0) mv(m.retired, 'turn');   // 직접 물린 것(-1)은 턴 번호가 아니다
    for (const k of ['canon', 'status'] as const) mem[k].forEach(x => mv(x, 'turn', 'prevTurn', 'createdTurn'));
    mem.status.forEach(x => mv(x, 'expired')); mem.canon.forEach(x => mv(x, 'expired', 'checkedTurn'));
    mem.pledges.forEach(x => mv(x, 'turn', 'prevTurn', 'createdTurn', 'created', 'resolvedTurn', 'suggestTurn', 'sleptTurn', 'seenTurn', 'seenPrev', 'wokeTurn'));
    for (const l of mem.pledges) for (const h of Array.isArray(l.hist) ? l.hist : []) if (h.turn != null) mv(h as { turn: number }, 'turn');   // 앞선 문구들의 턴
    for (const l of mem.pledges) { for (let x = l.latest; x; x = x.was) mv(x, 'turn'); for (let x = l.due; x; x = x.was) if (x.turn >= 0) mv(x, 'turn'); }   // "지금" 줄 · 기한의 턴 (직접 정한 기한 -1 은 턴 번호가 아니다)
    mem.items.forEach(x => mv(x, 'turn', 'first', 'updated', 'dormant'));
    for (const c of mem.cast) { mv(c, 'first', 'updated', 'prevTurn', 'coreTurn', 'lookTurn', 'traitCheckedTurn', 'rereadAt'); if (c.redo) mv(c.redo, 'coreTurn'); for (const x of c.traitsPast || []) mv(x, 'turn'); for (const l of c.lines || []) if (l.msgId) mv(l, 'turn'); for (const g of c.growth || []) { if (g.msgId) mv(g, 'turn'); if (g.was?.msgId) mv(g.was, 'turn'); } }   // 직접 적은 줄(턴 0)은 턴 번호가 아니다
    for (const b of mem.bonds || []) for (const e of b.log || []) { mv(e, 'turn'); if (e.was) mv(e.was, 'turn'); }
    for (const b of mem.bonds || []) for (const x of b.said || []) mv(x, 'turn');
    moveTies(mem, sh);
    const span: (c: { from: number; to: number }) => void = c => { if (d < 0) { if (c.from > at) c.from--; if (c.to >= at) c.to--; } else { if (c.from >= at) c.from++; if (c.to >= at) c.to++; } };
    for (const c of [...mem.chunks, ...mem.arcs]) { if (c.carried) continue; span(c); for (const sc of Array.isArray(c.src) ? c.src : []) span(sc); }   // 이어받은 요약의 범위는 이 대화의 축이 아니다
    mem.chunks = mem.chunks.filter(c => c.to >= c.from); mem.arcs = mem.arcs.filter(c => c.carried || c.to >= c.from);
    if (Array.isArray(mem.audit?.gaps) && mem.audit!.gaps!.length) {
      mem.audit!.gaps = mem.audit!.gaps!.map(([a, b]): [number, number] => { const s = { from: a, to: b }; span(s); return [s.from, s.to]; }).filter(([a, b]) => b >= a);
      if (!mem.audit!.gaps.length) { delete mem.audit!.gaps; delete mem.audit!.gapsAt; }
    }
    for (const k of ['chunked', 'consolidatedAt', 'arcAt', 'arcCursor'] as const) if (at < (mem[k] || 0)) mem[k] = Math.max(0, mem[k]! + d);   // 요약 · 서고 정리 · 연대기 정리 커서
  },
  dropTurn(mem, msgId) {
    const at = mem.turns.findIndex(x => x.msgId === msgId);
    if (at >= 0 && mem.ledgerBase && mem.ledgerBase.turn > at) delete mem.ledgerBase;   // 압축본이 덮는 턴이 바뀌었다
    this.clearDerived(mem, msgId);
    // 그 턴을 걸친 묶음 · 연대기 요약도 걷는다 (안 걸친 묶음은 되살린다) — 옛 글로 쓴 요약이 새로 기록될 턴과 겹쳐 남지 않게. 고정 장부도 새로 뜬다
    if (at >= 0) { this.dropAffectedSummaries(mem, [at]); mem.turns.splice(at, 1); this.shiftTurns(mem, at, -1); freezes.delete(mem.id); }
  },
  /** 한 답변의 턴을 무효로 한다 — 그 턴에서 나온 기록 · 그 턴을 걸친 요약을 걷어내고 번호를 빈틈없이 다시 매긴다 */
  invalidateTurnByMesId(mem, msgId) { return this.dropTurn(mem, msgId); },
  /** 이미 어떤 턴 기록이 덮고 있는 메시지 id 들 (그 턴의 답변 · 함께 묶인 parts · 옛 묶음 span 포함). onlyParts: 다른 턴에 묶여 들어간 앞 메시지만 */
  coveredByTurns(mem, msgs, onlyParts = false) {
    const out = new Set<string>(), order = new Map((msgs || []).map((m, i) => [m.id, i])), roots = new Set(mem.turns.map(t => t.msgId));
    for (const t of mem.turns) {
      if (!onlyParts && t.msgId) out.add(t.msgId);
      if (Array.isArray(t.parts) && t.parts.length) {
        for (const p of t.parts) if (p?.[0]) out.add(p[0]);
      } else if ((t.span || 1) > 1) {
        const idx = order.get(t.msgId);
        if (idx != null) {
          let need = Math.round(Number(t.span) || 1) - 1;
          for (let j = idx - 1; j >= 0 && need > 0; j--) {
            const m = msgs[j]; if (!m) continue;
            if (roots.has(m.id)) break;
            if (m.role === 'assistant' && !this.isSideMessage(m) && msgText(m).trim()) { out.add(m.id); need--; }
          }
        }
      }
    }
    return out;
  },
  /** 아직 기록하지 않았거나 기록에 실패한 답변. 막간은 뺀다. 숨긴 메시지는 기록에 실패한 턴만 다시 시도한다 — includeHidden 이면 가려 둔 초반부도 색인한다. from / to: 메시지 번호(1부터) */
  pending(mem, msgs, { includeHidden = false, from = 0, to = Infinity } = {}) {
    const turnOf = new Map(mem.turns.map(t => [t.msgId, t]));
    // 묶음 기록: 기록 하나가 앞선 기록 뒤의 답장들을 함께 덮는다. 아직 묶음을 못 채운 끝자락 답장은 기다리는 중이지 빠진 게 아니다 —
    // 묶음이 찬 자리 · 이미 기록된 턴 앞의 미기록 구간 · 실패한 기록을 돌려준다
    const K = this.batchSize(S.get('chats', mem.id) as ChatM | undefined);
    if (K > 1) return this.batchEnds(mem, msgs, 0, msgs.length - 1, K, includeHidden).filter(i => i + 1 >= from && i + 1 <= to).map(i => msgs[i]);
    const absorbed = this.coveredByTurns(mem, msgs, true);
    return msgs.filter((m, i) => {
      if (!m || m.role !== 'assistant' || i + 1 < from || i + 1 > to || this.isSideMessage(m) || !msgText(m).trim()) return false;
      const t = turnOf.get(m.id);
      if (!t && absorbed.has(m.id)) return false;
      if (m.hidden && !includeHidden) return !!t?.failed;
      return !(t && !t.failed && turnMatches(t, m));
    });
  },
  /** 자동 기록이 더는 거슬러 올라가 적지 않을 미기록 답변 수 (실패한 턴은 실패 칸이 따로 세므로 뺀다) */
  unrecordedCount(chat, mem, msgs) {
    if (!Array.isArray(msgs) || !msgs.length) return 0;
    const covered = this.coveredByTurns(mem, msgs, false), order = new Map(msgs.map((m, i) => [m.id, i]));
    const lastRecIdx = mem.turns.reduce((a, t) => Math.max(a, order.get(t.msgId) ?? -1), -1);
    const before: number[] = [], after: number[] = [];
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!this.recordable(m) || covered.has(m.id)) continue;
      if (i < lastRecIdx) before.push(i); else after.push(i);
    }
    const K = this.batchSize(chat || (S.get('chats', mem.id) as ChatM | undefined));
    let tailCount = 0;
    if (after.length) {
      if (K > 1) {
        if (this.batchEnds(mem, msgs, lastRecIdx + 1, msgs.length - 1, K).length > 0) tailCount = after.length;
      } else {
        const cfg = this.cfg(), horizon = Math.max(1, this.recordDelayTurns()) + 3;
        const settled = after.filter(i => this.storyStepsAfter(msgs, i) >= this.requiredStepsFor(msgs, i));
        const stale = settled.filter(i => this.storyStepsAfter(msgs, i) > horizon);
        if (!cfg.auto || (lastRecIdx < 0 && settled.length >= 2)) tailCount = settled.length;
        else tailCount = stale.length;
      }
    }
    return before.length + tailCount;
  },
  /** 기록에 실패했던 턴들의 답변 */
  failedTurnMesIds(mem, msgs) { const byId = new Map(msgs.map(m => [m.id, m])); return mem.turns.filter(t => t.failed && byId.get(t.msgId)?.role === 'assistant').map(t => t.msgId); },

  // ════════ 이야기가 아닌 메시지 · 상태창 (기록이 쓰는 최소한) ════════
  /** 이야기가 아닌 메시지인가 — 롤플을 멈추고 뽑은 막간. 기록 · 회상 질의 · 연속성 검사 · 상태창에서 모두 뺀다. 사용자가 정한 값(memSide)이 자동 판정보다 우선한다 */
  isSideMessage(msg) {
    if (!msg) return false;
    const cfg = this.cfg(), mode = cfg.qrMode || 'side';
    if (msg.memSide === true) return true; if (msg.memSide === false) return false;
    // 이야기 밖 대화(OOC): "OOC", "(OOC", "((" 로 시작하는 말과, 그런 질문에 이야기 밖으로 답한 것 — 기록하지 않는다 (설정 skipOoc. 켜고 끌 때마다 다시 본다)
    // 답 쪽은 이야기 밖 메모로 시작해도 그 뒤에 장면이 길게 이어지면 이야기다 ("(OOC: 알겠습니다!)" 한 줄 + 긴 장면을 통째로 빼지 않는다)
    if (cfg.skipOoc !== false && (msg.memOoc === true || (isOocText(msgText(msg)) && (msg.role === 'user' || looksOocReply(msgText(msg)))))) return true;
    if (mode === 'keep') return false;
    if (msg.type === 'comment') return true;
    return mode === 'all' && (msg.type === 'narrator' || msg.viaCommand === true || msg.role === 'system');
  },
  /** 한 메시지의 상태창들 (본문이 바뀌거나 설정이 바뀔 때만 다시 읽는다) */
  messageStatusBars(msg) {
    const cfg = this.cfg(); if (!msg || msg.role === 'user' || cfg.statusMode === 'off' || this.isSideMessage(msg)) return [];
    const key = `${cfg.statusMode}|${cfg.statusPattern}`, text = msgText(msg); let hit = statusCache.get(msg);
    if (!hit || hit.text !== text || hit.key !== key) { let bars: StatusBar[] = []; try { bars = findStatusBars(text, { mode: cfg.statusMode, pattern: cfg.statusPattern }); } catch (e) { console.debug('[장기기억] 상태창 읽기 실패', e); } hit = { text, key, bars }; statusCache.set(msg, hit); }
    return hit.bars;
  },
  /** 상태창이 바뀐 순서대로 — 시간 · 장소 · 날씨가 달라질 때마다 한 줄, 최신이 위. [{ msgId, mesId(메시지 번호, 0부터), when, place, weather, raw }] */
  statusHistory(msgs, limit = 200) {
    const out: StatusHistoryRow[] = []; let last = '';
    for (let i = 0; i < (msgs || []).length; i++) for (const bar of this.messageStatusBars(msgs![i])) { const line = statusOneLine(bar); if (!line || line === last) continue; last = line; out.push({ msgId: msgs![i].id, mesId: i, ...bar }); }
    return out.slice(-limit).reverse();
  },
  /** 명령어가 조용히 생성을 시킬 때 그 지시문을 알려 둔다 — 그 결과가 대화에 들어올 때 막간인지 가린다 (30분 안의 것만 본다) */
  noteQuietPrompt(text) { G.lastQuietPrompt = text ? { text: String(text), at: Date.now() } : null; },
  /**
   * 새로 들어온 메시지를 막간/이야기로 표시한다. 막간이면 true. 이미 정해진 값(memSide)은 건드리지 않는다.
   * 명령어가 만든 메시지(viaCommand)는 직전에 알려 둔 생성 지시문이 "롤플을 멈춰라"였는지로, 그 밖의 답변은 바로 앞 사용자 메시지가 시스템 지시 모양의 멈춤 문구인지로 가린다 (그 사용자 메시지도 함께 막간이 된다)
   */
  tagSideMessage(chat, msgs, msg, type = '') {
    if (!msg || msg.role === 'user') return false;
    if (typeof msg.memSide === 'boolean') return msg.memSide;
    // 이야기 밖 질문(OOC) 바로 뒤의 답이 괄호로 싼 이야기 밖 대답이면 표시해 둔다 (스스로 OOC 로 시작하는 답은 표시 없이도 가려진다)
    if (msg.memOoc === undefined && this.cfg().skipOoc !== false && !isOocText(msgText(msg))) {
      const at = (msgs || []).indexOf(msg);
      for (let i = at - 1; i >= 0 && i >= at - 3; i--) {
        const u = msgs![i]; if (!u || u.role === 'system') continue;
        if (u.role === 'user' && isOocText(msgText(u)) && looksOocReply(msgText(msg))) {
          msg.memOoc = true;
          if (chat) Promise.resolve(this.saveMsgMarks(chat, [msg])).catch(e => console.warn('[장기기억] OOC 표시 저장', e));
          this.logActivity('side', t('memoria.engine.log.ooc', { n: at + 1 }));
          return true;
        }
        break;
      }
    }
    if ((this.cfg().qrMode || 'side') === 'keep') return false;
    const id = (msgs || []).indexOf(msg), marked = [msg]; let side = null;
    if (msg.viaCommand === true || type === 'command') {
      const recent = G.lastQuietPrompt && Date.now() - G.lastQuietPrompt.at < 30 * 60 * 1000 ? G.lastQuietPrompt : null;
      if (recent) side = isPauseDirective(recent.text);
      G.lastQuietPrompt = null;
    } else {
      // "<System>롤플을 멈추고…</System>" 을 보내고 답을 받는 경우: 바로 앞 사용자 메시지가 곧 지시문이다
      for (let i = id - 1; i >= 0 && i >= id - 3; i--) {
        if (msgs![i]?.role !== 'user') continue;
        if (isPauseMessage(msgText(msgs![i]))) { side = true; msgs![i].memSide = true; marked.push(msgs![i]); }
        break;
      }
    }
    if (side === null) return false;
    msg.memSide = side;
    if (chat) Promise.resolve(this.saveMsgMarks(chat, marked)).catch(e => console.warn('[장기기억] 막간 표시 저장', e));
    if (side) this.logActivity('side', t('memoria.engine.log.side', { n: id + 1 }));
    return side;
  },
  /** 메시지에 붙인 표시(memSide · memCheck)만 저장된 대화에 옮겨 적는다 — 그사이 대화 화면이 고친 메시지 목록을 통째로 덮어쓰지 않게. 반환: 옮겨 적은 칸 수 */
  async saveMsgMarks(chat, marked) {
    // 저장된 대화에서 그 메시지들만 고쳐 쓴다 (긴 대화도 목록 전체를 읽고 다시 쓰지 않는다)
    const by = new Map<string, Msg>(); for (const m of marked || []) if (m?.id) by.set(m.id, m);
    if (!by.size) return 0;
    let n = 0;
    await S.patchMsgs(chat.id, [...by.keys()], row => {
      const m = by.get(row.id); if (!m || row === m) return false; let changed = false;
      for (const k of ['memSide', 'memCheck', 'memChecks', 'memOoc', 'memStar']) { if (m[k] === undefined) { if (k in row) { delete row[k]; n++; changed = true; } } else { row[k] = m[k]; n++; changed = true; } }
      return changed;
    });
    return n;
  },

  // ════════ 연속성 검사 — 새 답변이 기록 · 최근 대화와 어긋나는지 ════════
  /** 메시지에 붙은 점검 결과 — 그 글에 대한 것일 때만 (스와이프 · 수정으로 글이 바뀌면 옛 경고는 무효) */
  checkOf(msg) { if (!msg) return null; const h = mesHashOf(msg), c = msg.memCheck; return c && c.h === h ? c : msg.memChecks?.[h] || null; },
  /** 점검 결과를 그 글(해시)의 것으로 붙인다 — 다른 답변으로 넘겼다 돌아와도 그 글의 경고가 남게 글마다 맡아 둔다 (최근 6개). check 가 null 이면 그 글의 결과를 지운다 */
  setCheck(msg, h, check) {
    const all = { ...(msg.memChecks || {}) }; delete all[h];
    if (check) { all[h] = check; msg.memCheck = check; } else if (msg.memCheck?.h === h) delete msg.memCheck;
    const keys = Object.keys(all); for (const k of keys.slice(0, Math.max(0, keys.length - 6))) delete all[k];
    if (Object.keys(all).length) msg.memChecks = all; else delete msg.memChecks;
  },
  /** 이 메시지에 (어느 글에 대해서든) 점검 결과가 붙은 적이 있는가 */
  hadCheck(msg) { return !!msg && (!!msg.memCheck || !!Object.keys(msg.memChecks || {}).length); },
  /**
   * 새 답변 하나를 서고 · 직전 대화와 견주어 어긋난 곳을 찾고, 결과를 메시지에 붙인다: msg.memCheck = { h, issues: [{ quote, evidence, source, problem }], filtered: [{ …, why }] }. 답변을 고쳐 쓰지는 않는다.
   * 점검은 기록과 같은 줄에 세운다 — 보조 모델을 동시에 두 번 부르지 않는다 (opt.queued === false 면 줄 세우지 않고 바로). 설정 replyCheck 가 꺼져 있으면 하지 않는다. 반환: 붙인 결과 또는 null
   */
  checkReply(chat, msgs, msg, opt = {}) { return opt.queued === false ? this.checkReplyNow(chat, msgs, msg, opt.signal) : this.enqueue(() => this.checkReplyNow(chat, msgs, msg, opt.signal)); },
  queueCheck(chat, msgs, msg, opt) { return this.checkReply(chat, msgs, msg, { ...opt, queued: true }); },
  async checkReplyNow(chat, msgs, msg, signal) {
    const cfg = this.cfg(); if (!cfg.enabled || !cfg.replyCheck || !chat || !msg) return null;
    await this.waitForChatIdle('연속성 검사');
    const idx = (msgs || []).indexOf(msg);
    if (idx < 0 || msg.role !== 'assistant' || msg.hidden || this.tagSideMessage(chat, msgs, msg) || this.isSideMessage(msg)) return null;   // 막간은 점검하지 않는다
    const reply = visibleProse(msgText(msg)); if (reply.trim().length < 20) return null;
    const h = mesHashOf(msg), mem = await this.load(chat.id), persona = S.persona(chat), char = S.get('chars', msg.charId) || S.get('chars', chat.charIds?.[0]), no = idx + 1;
    // 아직 요약되지 않은 최근 대화를 가능한 한 많이 보여 준다 — 그 안에서 바뀐 것을 모순으로 잘못 짚지 않게
    const recent = []; let room = 12000;
    for (let i = idx - 1; i >= 0 && recent.length < 24 && room > 0; i--) {
      const m = msgs[i]; if (!m || m.hidden || this.isSideMessage(m)) continue;
      const line = `[#${i + 1}] ${m.role === 'user' ? (m.name || persona?.name || 'User') : (m.name || char?.name || 'Character')}: ${cleanMultiline(visibleProse(msgText(m)), 1600)}`;
      room -= line.length; recent.unshift(line);
    }
    const parts = this.buildPacketSections(chat, mem, null, this.archiveQueryOpt(mem, reply.slice(0, 600), msgs));
    const archive = String(this.renderPacket({ ...parts, voices: [], banned: [], banTell: false }, { excerptLimit: 4 })).split('\n').filter((l: string) => l !== PACKET_HEADER && l !== PACKET_FOOTER).slice(this.packetGuidance(parts).length).join('\n');
    const context = `${hostNoteOf(this, chat, mem)}<archive>\n${archive}\n</archive>\n\n<recent_messages>\n${recent.join('\n\n')}\n</recent_messages>`;
    const userPrompt = `${context}\n\n<new_reply number="#${no}" by="${msg.name || char?.name || 'Character'}">\n${reply.slice(0, roomFor(reply, REC_ROOM.reply))}\n</new_reply>`;
    let result = null;
    try {
      const { value, timedOut } = await withDeadline(this.call(chat, MP.REPLY_CHECK_PROMPT, userPrompt, 1500, signal, 'check'), 120000, null);
      if (timedOut) this.logActivity('error', t('memoria.engine.log.checkTimeout', { n: no })); else result = parseLoose(value);
    } catch (e: any) { if (e?.name === 'AbortError' || signal?.aborted) throw e; this.logActivity('error', t('memoria.engine.log.checkFailed', { n: no, why: e?.message || e })); }
    // 점검하는 사이 다른 답변으로 넘겼거나 고쳤으면 결과를 붙이지 않는다
    if (!result || (this.get(chat.id) || mem) !== mem || !msgs.includes(msg) || mesHashOf(msg) !== h) return null;
    const found = Array.isArray(result) ? result : result.issues; let { kept, filtered } = verifyIssues(found, reply, context), confirmed = false;
    // 재확인: 경고가 나왔을 때만 한 번 더 따진다 — 점검은 옛 요약을 최근 대화보다 믿거나, 최근 대화가 이미 바꿔 놓은 것을 모순으로 짚곤 한다.
    // 근거를 확인한 경고는 재확인이 "아니다"라고 해야 빠지고, 근거를 확인하지 못한 경고는 "맞다"고 해야 살아난다. 재확인이 실패하면 처음 결과 그대로 둔다
    if (cfg.checkConfirm !== false && (kept.length || filtered.length)) {
      const all = [...kept, ...filtered], listed = all.map((x, n) => `${n + 1}. reply: "${x.quote}" — conflicts with: "${x.evidence || '(no evidence quoted)'}"${x.source ? ` (${x.source})` : ''} — ${x.problem}${n >= kept.length ? ' [the quoted evidence was not found in the material]' : ''}`).join('\n');
      try {
        const second = await withDeadline(this.call(chat, MP.CHECK_CONFIRM_PROMPT, `${userPrompt}\n\n<warnings>\n${listed}\n</warnings>`, 900, signal, 'check'), 120000, null), verdicts = second.timedOut ? null : parseLoose<{ verdicts?: unknown }>(second.value);
        if (verdicts && Array.isArray(verdicts.verdicts)) { ({ kept, filtered } = applyVerdicts(kept, filtered, verdicts.verdicts)); confirmed = true; }
      } catch (e: any) { if (e?.name === 'AbortError' || signal?.aborted) throw e; console.debug('[장기기억] 경고 재확인 실패 — 처음 결과를 둡니다', e); }
      if ((this.get(chat.id) || mem) !== mem || !msgs.includes(msg) || mesHashOf(msg) !== h) return null;
    }
    this.setCheck(msg, h, kept.length || filtered.length ? { h, issues: kept, filtered, ...(confirmed ? { confirmed } : {}) } : null);
    await this.saveMsgMarks(chat, [msg]).catch(e => console.warn('[장기기억] 점검 결과 저장', e));
    emit('memory:check', { chatId: chat.id, msgId: msg.id, check: msg.memCheck || null });
    const total = Array.isArray(found) ? found.length : 0;
    this.logActivity('check', total ? t('memoria.engine.log.checkFound', { n: no, total, filtered: filtered.length, kept: kept.length }) + (confirmed ? t('memoria.engine.log.checkConfirmed') : '') : t('memoria.engine.log.checkClean', { n: no }));
    return msg.memCheck || null;
  },
  /** 서고에 묻기 · 말로 고치기 · 연속성 검사가 장부 재료를 모을 때의 옵션 — 질의는 직접 주고, 장면(지금 자리에 있는 인물 · 상태창)은 대화에서 읽는다. 연출은 싣지 않는다 */
  archiveQueryOpt(mem, query, msgs) {
    if (!Array.isArray(msgs)) return { query, noDirection: true };
    return { msgs, noDirection: true, inputs: { ...this.recallInputs(mem, null, { msgs }), query: String(query ?? ''), aux: [] } };
  },

  // ════════ 다른 기능이 고친 메시지 · 직접 고친 메시지 ════════
  /**
   * 답변을 다시 쓰거나 그림 · 번역을 끼워 넣는 기능은 메시지를 고친 뒤 "수정됨"이 아니라 "갱신됨" 신호만 보낸다.
   * 화면만 다시 그린 경우가 훨씬 많으므로, 사서가 읽는 본문의 지문이 실제로 달라졌을 때만 그 턴을 다시 기록한다. 연달아 오는 갱신(그림 여러 장 · 문단별 재작성)은 1.5초 모아 한 번으로
   */
  onMessageUpdated(chat, msgs, msg) {
    const cfg = this.cfg(); if (!cfg.enabled || !cfg.auto || cfg.watchUpdates === false || !chat || !msg?.id) return;
    const key = chat.id + '\u0001' + msg.id; clearTimeout(updateTimers.get(key));
    updateTimers.set(key, setTimeout(async () => {
      updateTimers.delete(key);
      try {
        const i = (msgs || []).indexOf(msg); if (i < 0 || msg.role !== 'assistant' || msg.hidden) return;
        const mem = await this.load(chat.id), turn = mem.turns.find(t => t.msgId === msg.id);
        if (!turn || turn.failed || turnMatches(turn, msg)) return;   // 아직 기록 전이면 기록될 때 새 본문을 읽는다
        this.logActivity('update', t('memoria.engine.log.updated', { n: i + 1 }));
        this.dropTurn(mem, msg.id); await this.save(mem);
        if (this.isSettledForRecord(msgs!, i)) await this.queueCommit(chat, msgs!, msg);
      } catch (e: any) { console.warn('[장기기억]', e); this.logActivity('error', t('memoria.engine.log.eventError', { why: e?.message || e })); }
    }, 1500));
  },
  /** 메시지를 직접 고쳤을 때: 답변이면 그 턴을 걷어내고, 이미 확정된 응답이면 새 내용으로 다시 기록한다 — 아직 확정 전인 응답(기록 지연 · 첫 인사)은 확정되면 그때 기록된다. 답변이 아니면 맞추기만 */
  async onMessageEdited(chat, msgs, msg) {
    const cfg = this.cfg(); if (!cfg.enabled || !chat || !msg) return;
    // 경고가 붙어 있던 답변을 고쳤으면 고친 글을 다시 점검한다 (호출 1회 — 경고가 없던 답변은 다시 보지 않는다). 기록과 같은 줄에 세워 보조 모델을 동시에 두 번 부르지 않는다
    if (cfg.replyCheck && msg.role === 'assistant' && !msg.hidden && this.hadCheck(msg) && !this.checkOf(msg)) Promise.resolve().then(() => this.checkReply(chat, msgs, msg)).catch(e => console.warn('[장기기억] 고친 답변 점검', e));
    const mem = await this.load(chat.id), i = (msgs || []).indexOf(msg);
    if (msg.role === 'assistant' && !msg.hidden && cfg.auto) {
      // 대화 모드 묶음: 기록이 없는 답장이면 그 답장을 덮고 있는 묶음 기록(뒤의 첫 기록)을 새 내용으로 다시 만든다
      if (this.batchSize(chat) > 1 && i >= 0 && !mem.turns.some(t => t.msgId === msg.id)) {
        const rec = new Set(mem.turns.map(t => t.msgId)), j = msgs.findIndex((m, k) => k > i && rec.has(m.id));
        if (j >= 0) { const end = msgs[j]; this.dropTurn(mem, end.id); await this.save(mem); if (this.isSettledForRecord(msgs, j)) await this.queueCommit(chat, msgs, end); }
        return;
      }
      if (mem.turns.some(t => t.msgId === msg.id)) { this.dropTurn(mem, msg.id); await this.save(mem); }
      if (i >= 0 && this.isSettledForRecord(msgs, i)) await this.queueCommit(chat, msgs, msg);
    } else if (this.reconcile(mem, msgs)) { await this.save(mem); if (redoTurns.get(chat.id)?.size) await this.enqueue(() => this.redoChanged(chat, msgs)); }
  },
  /** 답변을 생성하는 중이면 끝날 때까지 기다린다 (설정 yieldToChat). 끝 신호를 놓쳐도 영영 멈추지 않게 3분 상한 */
  async waitForChatIdle(what = '기록') {
    // 입력 칸에 글을 쓰는 중이면 요약 · 서고 정리는 시작하지 않는다 (설정 waitTyping) — 시작하자마자 새 답변과 겹친다. 20초 동안 더 치지 않으면 쓰다 만 것으로 본다
    const typing = () => what === '요약·서고 정리' && this.cfg().waitTyping !== false && G.typingText && Date.now() - G.typingAt < 20000, busy = () => G.chatGenerating && this.cfg().yieldToChat;
    if (!busy() && !typing()) return;
    const began = Date.now(); this.logActivity('defer', t('memoria.engine.log.defer', { what: WAIT_WHAT[what] ? t('memoria.engine.task.' + WAIT_WHAT[what]) : what }));
    while (busy() || typing()) {
      if (Date.now() - G.chatGeneratingSince > CHAT_IDLE_MAX_WAIT_MS) { G.chatGenerating = false; G.chatGeneratingSince = 0; break; }
      if (Date.now() - began > CHAT_IDLE_MAX_WAIT_MS) break;
      await new Promise(r => setTimeout(r, 400));
    }
  },
  chatGenerating: () => G.chatGenerating,
  /** 입력 칸에 글을 쓰고 있다고 알려 둔다 (대화 화면이 부른다). hasText: 입력 칸에 글이 있는가 */
  noteTyping(hasText) { G.typingText = !!hasText; G.typingAt = Date.now(); },
  /** 사서 일지 — 회상 · 기록 · 요약처럼 저절로 일어난 일을 남긴다 */
  activityLog,
  /** extra: 줄에 덧붙일 값 (예: { chatId }) — kind · text · at · count 는 덮지 않는다 */
  logActivity(kind, text, extra) { const row = activityLog.add(kind, text); if (extra && typeof extra === 'object') { const { kind: _k, text: _t, at: _a, count: _c, ...rest } = extra; Object.assign(row, rest); } emit('memory:activity', row); return row; },
  /** 사서 일지의 줄들 — 최신이 위 [{ kind, text, at, count }] */
  activity() { return activityLog.list(); },
  clearActivity() { activityLog.clear(); emit('memory:activity', null); },
  /** 삼갈 표현 · 반복 표현 목록 (설정 글이 바뀔 때만 다시 나눈다) */
  bannedPhrases() { const raw = String(this.cfg().bannedPhrases || ''); if (G.bannedCache.raw !== raw) G.bannedCache = { raw, list: parsePhraseList(raw) }; return G.bannedCache.list; },

  // ════════ 기록 시점 — 응답이 "확정"된 뒤에 기록한다 ════════
  // 응답이 오자마자 기록하면 리롤할 응답 · 잠깐 띄웠다 지울 응답 · 새 대화마다 뜨는 첫 인사에도 사서를 부르게 된다.
  // 기록 지연(recordDelay)을 N 으로 두면 그 응답 뒤에 이야기가 N 걸음 더 나아간 뒤에야 기록한다. 첫 인사는 지연이 0 이어도 첫 답을 기다린다
  /** 첫 사용자 메시지의 위치 (없으면 -1). 그보다 앞의 캐릭터 메시지는 첫 인사다 */
  firstUserMesIndex(msgs) { return msgs.findIndex(m => m?.role === 'user'); },
  recordDelayTurns() { return Math.max(0, Math.min(20, Math.round(Number(this.cfg().recordDelay) || 0))); },
  /** 이 응답을 기록하려면 그 뒤로 이야기가 몇 걸음 더 나아가야 하는가 */
  requiredStepsFor(msgs, i) { const fu = this.firstUserMesIndex(msgs), greeting = fu < 0 || i < fu; return greeting || cutReply(msgs[i]) === 'flag' ? Math.max(1, this.recordDelayTurns()) : this.recordDelayTurns(); },   // 끊기거나 멈춘 답변은 바로 적지 않는다 — 다시 받거나 이어 쓸 수 있으니, 그대로 두고 이야기를 이어 갔을 때 기록한다
  /** 응답 뒤로 이야기가 몇 걸음 나아갔는지 — 사용자 메시지 수와 새 응답 수 중 많은 쪽 (입력 없이 전개 지시 · 풀사칭으로만 진행해도 확정되게) */
  storyStepsAfter(msgs, i) { let users = 0, replies = 0; for (let k = i + 1; k < msgs.length; k++) { const m = msgs[k]; if (!m) continue; if (m.role === 'user') users++; else replies++; } return Math.max(users, replies); },
  isSettledForRecord(msgs, i) { return this.storyStepsAfter(msgs, i) >= this.requiredStepsFor(msgs, i); },
  /** 막 확정된 응답들. 대화 끝에서부터 거슬러 올라가되 기록 조건을 갓 채운 구간(필요 걸음 수 + 여유 3)까지만 본다 — 그보다 오래된 미기록 턴은 색인이 맡는다. 반환: 기록할 답변(대화 순서) */
  /** 답장 몇 개를 모아 한 번에 기록하나 (1 = 답장마다). 대화 모드 · RP 를 따로 정한다 */
  batchSize(chat) {
    if (!chat) return 1;
    const c = this.cfg(), n = Math.round(Number(chat.mode === 'talk' ? c.talkBatch : c.rpBatch));
    return Number.isFinite(n) ? Math.max(1, Math.min(50, n)) : 1;
  },
  /** 상태창 · OOC · 메타 태그만 있는 빈 답장인지 캐시해 빠르게 거른다 (v2.24.6) */
  hasRecordableProse(m) {
    if (!m) return false;
    const raw = msgText(m);
    if (!raw.trim()) return false;
    const skipOoc = this.cfg().skipOoc !== false;
    const hit = recordableProseCache.get(m);
    if (hit && hit.raw === raw && hit.skipOoc === skipOoc) return hit.ok;
    const vp = visibleProse(raw);
    const cleaned = skipOoc ? storyOnly(vp, m.role === 'user') : vp;
    const ok = cleaned.trim().length > 0;
    recordableProseCache.set(m, { raw, skipOoc, ok });
    return ok;
  },
  /** 기록할 만한 답변인가 (숨김 · 막간 · 빈 답변이 아님) */
  recordable(m) { return !!m && m.role === 'assistant' && !m.hidden && !this.isSideMessage(m) && this.hasRecordableProse(m); },
  /** #cutMesId(1부터 세는 메시지 수 — 0이면 전체 되감기)까지만 남기고 뒤 기록을 되감았을 때의 영향 미리보기 (순수 계산) */
  planRewindAfter(mem, msgs, cutMesId) {
    const n = Math.max(0, Math.min(msgs.length, Math.round(Number(cutMesId) || 0)));
    const totalTurns = mem.turns.length;
    if (!totalTurns) return { cutMesId: n, totalTurns: 0, keptTurns: 0, cutTurns: 0, reopenTurns: 0, affectedChunks: 0, affectedArcs: 0, cutMemories: 0, cutCast: 0, cutItems: 0, stayPct: 100, reopenPct: 0, cutPct: 0 };
    const order = new Map(msgs.map((m, i) => [m.id, i]));
    const cutIdx = new Set<number>();
    const cutMsgIds = new Set<string>();
    mem.turns.forEach((t, i) => {
      const pos = order.get(t.msgId);
      if (pos === undefined || pos >= n) { cutIdx.add(i); cutMsgIds.add(t.msgId); }
    });
    const keptTurns = totalTurns - cutIdx.size;
    const cutTurns = cutIdx.size;
    // 걸친 요약(묶음 · 연대기)과 경계에서 다시 열릴 턴 — 걷어 낸 뒤에도 남는 요약(안 걸친 묶음 · 연대기, 걸친 연대기의 안 걸친 묶음)이 덮지 못하게 되는 남은 턴.
    // 걸친 묶음 안의 남은 턴만 세면, 연대기 범위 안인데 그 아래 묶음 사이에 끼어 있던 턴(묶음이 비어 건너뛴 창)을 빠뜨린다 (dropAffectedSummaries 와 같은 셈)
    const hits = (from: number, to: number) => { for (const i of cutIdx) if (i >= from && i <= to) return true; return false; };
    const orig: [number, number][] = [], kept: [number, number][] = [];
    let affectedChunks = 0, affectedArcs = 0;
    for (const c of mem.chunks || []) {
      if (c.carried || !(c.to >= c.from)) continue;
      orig.push([c.from, c.to]);
      if (hits(c.from, c.to)) affectedChunks++; else kept.push([c.from, c.to]);
    }
    for (const x of mem.arcs || []) {
      if (x.carried || !(x.to >= x.from)) continue;
      orig.push([x.from, x.to]);
      if (!hits(x.from, x.to)) { kept.push([x.from, x.to]); continue; }
      affectedArcs++;
      for (const sc of Array.isArray(x.src) ? x.src : []) if (!hits(sc.from, sc.to)) kept.push([sc.from, sc.to]);   // 안 걸친 묶음은 되살아난다
    }
    const inSpans = (spans: [number, number][], i: number) => spans.some(([f, t]) => i >= f && i <= t);
    const reopenedSet = new Set<number>();
    for (let i = 0; i < totalTurns; i++) if (!cutIdx.has(i) && inSpans(orig, i) && !inSpans(kept, i)) reopenedSet.add(i);
    const reopenTurns = reopenedSet.size;
    const cutMemories = mem.memories.filter(m => !m.manual && !m.pinned && !!m.msgId && cutMsgIds.has(m.msgId)).length;
    const alive = (idx: number) => Number.isInteger(idx) && idx >= 0 && idx < totalTurns && !cutIdx.has(idx);
    const cutCast = mem.cast.filter(c => {
      if (c.manual || c.locked) return false;
      const born = Object.hasOwn(c, 'firstMsgId') ? c.firstMsgId || '' : (c.first === c.updated ? c.msgId || '' : '');
      return !!born && cutMsgIds.has(born) && !alive(c.updated!);
    }).length;
    const cutItems = mem.items.filter(it => !it.manual && !!it.msgId && cutMsgIds.has(it.msgId) && !alive(it.updated!)).length;
    const stayOnly = Math.max(0, keptTurns - reopenTurns);
    const stayPct = Math.round((stayOnly / totalTurns) * 100);
    const reopenPct = Math.round((reopenTurns / totalTurns) * 100);
    const cutPct = Math.max(0, 100 - stayPct - reopenPct);
    return { cutMesId: n, totalTurns, keptTurns, cutTurns, reopenTurns, affectedChunks, affectedArcs, cutMemories, cutCast, cutItems, stayPct, reopenPct, cutPct };
  },
  /** 현재 대화보다 미래의 기록(분기 후 복사본 · 메시지 대량 삭제)이 남아 있는지 감지 */
  detectBranchMismatch(mem, msgs) {
    if (!mem?.turns?.length || !Array.isArray(msgs)) return null;
    const byId = new Map(msgs.map(m => [m.id, m]));
    let pastTurns = 0, inSummary = false;
    const mask = this.summarizedTurnMask(mem);
    mem.turns.forEach((t, i) => {
      if (!byId.has(t.msgId)) { pastTurns++; if (mask[i]) inSummary = true; }
    });
    if (pastTurns < 3 && !(pastTurns > 0 && inSummary)) return null;
    const sig = `${msgs.length}:${pastTurns}:${mem.turns[mem.turns.length - 1]?.msgId || ''}`;
    if (mem.branchDismiss === sig) return null;
    const plan = this.planRewindAfter(mem, msgs, msgs.length);
    return { sig, pastTurns, cutMesId: msgs.length, plan };
  },
  /** 정밀 시점 되감기: 체크포인트를 남긴 뒤 #cutMesId 뒤 기록을 걷어내고, 숨김을 바로잡고, 1클릭 되돌리기용 체크포인트 id를 반환한다 */
  async executeRewindAfter(chat, mem, msgs, cutMesId) {
    const n = Math.max(0, Math.min(msgs.length, Math.round(Number(cutMesId) || 0)));
    const cp = await this.checkpoint(mem, `시점 되감기 전 (#${n})`).catch(() => null);
    const cutTurns = this.cutAfter(mem, msgs, n);
    if (mem.packetPin && (mem.packetPin.turn || 0) > mem.turns.length) delete mem.packetPin;
    if (mem.ledgerBase && mem.ledgerBase.turn > mem.turns.length) delete mem.ledgerBase;
    delete mem.branchDismiss;
    let unhid = this.restoreHidden(chat, mem, msgs);
    if (this.cfg().autoHide) unhid += this.autoHide(chat, msgs);
    await this.save(mem);
    this.reinjectNow(chat);
    if (cutTurns) this.logActivity('update', `시점 되감기 (#${n}): 턴 ${cutTurns}개 정리`);
    return { cutTurns, unhid, cpId: cp?.id };
  },
  /** i 번 답변의 묶음이 시작하는 자리 — 바로 앞의 기록된 답변 다음 */
  batchStart(mem, msgs, i) {
    const rec = new Set(mem.turns.map(t => t.msgId));
    for (let j = i - 1; j >= 0; j--) if (msgs[j] && rec.has(msgs[j].id)) return j + 1;
    return 0;
  },
  /**
   * i0 ~ i1 사이에서 묶음이 끝나는 답변들의 자리. 답장이 K 개 모이거나 글이 BATCH_TOKENS 에 이르면 묶음 하나가 찬다 (긴 RP 답장 여러 개가 너무 큰 묶음이 되지 않게).
   * 이미 기록된 답변에서 새로 센다 — 기록에 실패했거나 본문이 바뀐 기록은 다시 기록할 자리로 돌려주고, 이미 기록된 답변 앞에 미기록 답장이 남아 있으면(닫힌 빈칸) K 개 미만이라도 마감해 돌려준다.
   * 맨 끝에서 묶음을 못 채운 끝자락은 돌려주지 않는다 (기다리는 중)
   */
  batchEnds(mem, msgs, i0, i1, K, includeHidden = false) {
    const turnOf = new Map(mem.turns.map(t => [t.msgId, t])), absorbed = this.coveredByTurns(mem, msgs, true), out: number[] = [];
    let n = 0, tok = 0, lastUncovered = -1;
    for (let i = Math.max(0, i0); i <= i1 && i < msgs.length; i++) {
      const m = msgs[i]; if (!m || this.isSideMessage(m) || !msgText(m).trim()) continue;
      if (m.role === 'user') { if (!m.hidden || includeHidden) tok += tokens(msgText(m)); continue; }
      if (m.role !== 'assistant') continue;
      const t = turnOf.get(m.id);
      if (t) {
        if (n > 0 && lastUncovered >= 0) out.push(lastUncovered);
        if (m.hidden && !includeHidden) { if (t.failed) out.push(i); }
        else if (t.failed || !turnMatches(t, m)) out.push(i);
        n = 0; tok = 0; lastUncovered = -1;
        continue;
      }
      if (absorbed.has(m.id)) continue;
      if (m.hidden && !includeHidden) continue;
      n++; tok += tokens(msgText(m)); lastUncovered = i;
      if (n >= K || tok >= BATCH_TOKENS) { out.push(i); n = 0; tok = 0; lastUncovered = -1; }
    }
    return out;
  },
  commitSettledTurns(chat, mem, msgs) {
    const cfg = this.cfg(), due: Seen<typeof chat, Msg[]> = []; if (!cfg.enabled || !cfg.auto) return due;
    const K = this.batchSize(chat);
    if (K > 1) {   // 묶음 기록: 확정된 가장 최근 답변까지 묶음이 찬 자리마다 기록한다 (밀린 것이 많으면 여러 묶음으로 나눠)
      let users = 0, replies = 0;
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i]; if (!m) continue;
        if (this.recordable(m) && Math.max(users, replies) >= this.requiredStepsFor(msgs, i)) {
          const t = mem.turns.find(x => x.msgId === m.id);
          if (t) { if (!turnMatches(t, m)) due.push(m); return due; }   // 이미 기록된 자리: 앞의 답장도 그 기록에 들어 있다
          for (const j of this.batchEnds(mem, msgs, this.batchStart(mem, msgs, i), i, K)) due.push(msgs[j]);
          return due;
        }
        if (m.role === 'user') users++; else replies++;
      }
      return due;
    }
    const horizon = Math.max(1, this.recordDelayTurns()) + 3; let users = 0, replies = 0;
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]; if (!m) continue;
      const steps = Math.max(users, replies);   // 이 메시지보다 뒤에 있는 것만 센다
      if (m.role === 'assistant' && !m.hidden && !this.isSideMessage(m)) {
        const need = this.requiredStepsFor(msgs, i);
        if (steps >= Math.max(1, need)) { const t = mem.turns.find(x => x.msgId === m.id); if (!t || !turnMatches(t, m)) due.unshift(m); }   // 지연 0 이면 응답이 도착할 때 이미 기록됐다. 실패한 턴은 색인이 다시 시도한다
      }
      if (m.role === 'user') users++; else replies++;
      if (Math.max(users, replies) > horizon) break;
    }
    return due;
  },

  // ════════ 기록 ════════
  /** 한 주고받음을 사서에게 맡겨 기록한다. 대화 화면이 답변 직후 부를 때(네 번째 인자 없음)는 기록 지연과 뒷정리까지 맡는다 */
  commit(chat, msgs, ai, opts) {
    return this.enqueue(async () => {
      if (opts) return this.commitOne(chat, msgs, ai, opts);
      const mem = await this.load(chat.id), i = msgs.indexOf(ai);
      this.reconcile(mem, msgs);
      if (i >= 0 && (this.tagSideMessage(chat, msgs, ai) || this.isSideMessage(ai))) return mem;   // 막간은 기록도 뒷정리도 하지 않는다
      if (i >= 0 && this.batchSize(chat) <= 1 && this.requiredStepsFor(msgs, i) === 0) await this.commitOne(chat, msgs, ai, {});   // (묶음 기록은 아래에서 묶음이 찼을 때)   // 지연 0 이면 응답이 도착하자마자
      await this.redoChanged(chat, msgs);
      for (const m of this.commitSettledTurns(chat, mem, msgs)) await this.commitOne(chat, msgs, m, {});   // 이야기가 필요한 만큼 더 나아간 응답 (첫 인사 포함)
      await this.post(chat, msgs);
      return mem;
    });
  },
  queueCommit(chat, msgs, ai, opts = {}) { return this.commit(chat, msgs, ai, opts); },
  /** 맞추기가 걷어낸 턴(기록에 든 내 말 · 묶음 속 답장이 바뀜)을 새 내용으로 다시 기록한다. 아직 확정 전이거나 사라진 답변은 건너뛴다 (그 답변은 평소 흐름이 기록한다) */
  async redoChanged(chat, msgs) {
    const set = redoTurns.get(chat.id); if (!set?.size) return 0;
    redoTurns.delete(chat.id); const cfg = this.cfg(); if (!cfg.enabled || !cfg.auto) return 0;
    let n = 0;
    for (const id of set) {
      const i = msgs.findIndex(m => m?.id === id), m = msgs[i]; if (i < 0 || m.role !== 'assistant' || this.isSideMessage(m) || !msgText(m).trim() || !this.isSettledForRecord(msgs, i)) continue;
      const mem = await this.load(chat.id); if (mem.turns.some(t => t.msgId === id)) continue;
      this.logActivity('update', t('memoria.engine.log.updated', { n: i + 1 }));
      await this.commitOne(chat, msgs, m, { force: !!m.hidden }); n++;   // 요약되어 숨겨진 구간의 기록도 새 내용으로 다시 적는다
    }
    return n;
  },
  /** 답변 뒤 뒷정리: 자동 숨김 · 질의 임베딩 · 장면 연출 (다음 답변을 위해 미리 계산해 둔다) */
  async post(chat, msgs, signal) {
    const cfg = this.cfg();
    if (!cfg.enabled) return;
    if (cfg.autoHide) {
      const before = msgs.filter(m => m?.memHidden).length, n = this.autoHide(chat, msgs), hid = msgs.filter(m => m?.memHidden).length;
      if (n) {
        await S.saveMsgs(chat, msgs); emit('memory:msgs', chat);
        // 이 대화에서 처음 숨겼으면 한 번 알린다 (지운 게 아니라 숨긴 것 · 되돌릴 수 있다)
        const mem = this.get(chat.id); if (hid > before && mem && !mem.hideNoticed) { mem.hideNoticed = true; await this.save(mem); emit('memory:hidden-first', { chat, n: hid }); }
      }
    }
    if (cfg.embed.mode === 'api') await this.embedQuery(chat, msgs, signal).catch(e => console.warn('[장기기억] 질의 임베딩', e));
    if (cfg.supervisor) { await this.waitForChatIdle('장면 연출'); await this.direct(chat, msgs, signal).catch(e => console.warn('[장기기억] 장면 연출', e)); }
  },

};
