import { normalizeRecordLabels } from '../chapter';
// memory.js 1–372 줄(작은 도구 · 태그 처리 · 내장 검색 · 모듈 상태)을 그대로 옮긴 것. 본문은 고치지 않고 타입만 붙인다
import { uid, msgText, on, emit } from '../../lib/core';
import { tokens } from '../../lib/engine';
import { t as tr } from '../../i18n';
import { propsAsText } from '../../crew/props';
import type { Cfg, Mem, MemItem, Msg, RowHistory, Turn } from '../types';
import type { PrepResult } from './part3';
import type { Freeze, PacketResult, StableOpts } from './part4';
import type { findStatusBars } from '../scene';
import * as MP from '../prompts';
import { createActivityLog, wordsOf, jaStems, enStems, enStop, looseStem, verbStems, wordStem, toSimp, turnedSense, nestedArcSplits } from '../craft';
import type { RecallRun } from '../craft';

/** 옛 모듈의 let 변수들 (다른 파일에서 바꿀 수 있게 한 객체에 모았다) */
export interface EngineState {
  lastQuietPrompt: { text: string; at: number } | null; clockRecalBusy: boolean;
  chatGenerating: boolean; chatGeneratingSince: number; lastGenerationType: string;
  queue: Promise<unknown>; busy: number;
  bannedCache: { raw: string | null; list: string[] }; rebuildRunning: boolean;
  /** 입력 칸에 마지막으로 글을 친 때 · 그때 입력 칸에 글이 있었는가 */
  typingAt: number; typingText: boolean;
}
export const G: EngineState = { lastQuietPrompt: null, clockRecalBusy: false, chatGenerating: false, chatGeneratingSince: 0, lastGenerationType: '', queue: Promise.resolve(), busy: 0, bannedCache: { raw: null, list: [] }, rebuildRunning: false, typingAt: 0, typingText: false };

// ── 이 파일의 캐시 · 상태가 담는 꼴 (조각들이 함께 쓴다) ──
/** 서고에서 목록인 칸 */
export type ShelfKey = 'turns' | 'memories' | 'canon' | 'status' | 'pledges' | 'cast' | 'bonds' | 'chunks' | 'arcs' | 'items' | 'milestones' | 'dossier';
/** 모델 답에서 읽은 JSON 객체 (칸마다 믿을 수 없다) */
export type Loose = Record<string, unknown>;
/** 태그 처리 방식: 대화 원문 | 요약 출력 */
export type TagMode = 'chat' | 'record';
interface TagFrame { tag: string | null; attrs: string; parts: string[] }
export type StatusBars = ReturnType<typeof findStatusBars>;
/** 기억 하나의 내장 벡터 (요약 쪽 · 단서 쪽) */
export interface VecPair { sum: Float32Array; cue: Float32Array | null }
/** 직전에 실린 회상 기억 */
export interface Audit { ids: string[]; at: number }
/** 캐논 · 상태 줄 (upsertRow · rollbackOrDrop 이 다루는 줄) */
export type HistRow = RowHistory & { value: string };
/** 옛 명칭 맞춤 — 모델 출력 · 저장된 값이라 무엇이든 올 수 있다 */
type Norm = (k?: unknown) => string;
/** 본문을 바꾸지 않고 "쓰지 않는 매개변수" 검사를 지나가기 위한 표시 — 반환 타입에 Promise<Unused<typeof x>> 처럼 적는다 */
export type Unused<_T> = void;

export const KINDS: Record<string, string> = { event: '사건', relationship: '관계', fact: '사실', preference: '취향', promise: '약속', goal: '목표', item: '물건', place: '장소', secret: '비밀', impression: '인상' };
export const LOCKS: Record<string, string> = { keep_unresolved: '미해결 유지', keep_secret: '비밀 유지', knowledge_gap: '정보 격차', consent: '동의 경계', world_limit: '세계 제약', loose_end: '열린 떡밥', foreshadow: '복선', feeling: '맺힌 마음', author_plan: '작가 계획' };
export const VIS: Record<string, string> = { public: '공개', private: '개인', secret: '비밀' };
export const SCOPES: string[] = ['session', 'world', 'region', 'location', 'faction', 'system'];
export const LIBRARIAN_PROMPT = MP.DEFAULT_ARCHIVIST_PROMPT;
export const PROMPTS: Record<string, string> = { archivist: MP.DEFAULT_ARCHIVIST_PROMPT, supervisor: MP.DEFAULT_SUPERVISOR_PROMPT, chunk: MP.DEFAULT_CHUNK_PROMPT, arc: MP.DEFAULT_ARC_PROMPT };
export const NARRATOR = '__narrator__', PUBLIC_ONLY = '__public__';
export const LANGS: Record<string, string> = { auto: '자동 (대화 언어)', ko: '한국어', en: '영어', ja: '일본어', zh: '중국어', hybrid: '하이브리드 (영어 서술 + 대사 원문)' };
export const LANG_DIRECTIVES: Record<string, string> = MP.LANG_DIRECTIVES;
/** 설정 기본값 (S.settings.memory 에 없는 키는 여기서 채운다) */
/** 묶음 기록 한 번에 담는 글의 상한(토큰) — 답장 수가 안 찼어도 여기서 끊는다 (긴 RP 답장 여러 개가 너무 큰 기록 요청이 되지 않게) */
export const BATCH_TOKENS = 12000;
/** 이 방의 요약 주기(턴): 대화 모드 방은 따로 정한 값이 있으면 그것 (대화 모드는 한 턴이 짧다) */
export const chunkTurnsOf = (cfg: Pick<Cfg, 'chunkTurns' | 'chunkTurnsTalk'>, chat?: { mode?: string } | null) =>
  Math.max(3, +(chat?.mode === 'talk' && +cfg.chunkTurnsTalk > 0 ? cfg.chunkTurnsTalk : cfg.chunkTurns) || 8);
/** 그 턴 뒤로(from 번째 기록부터) 기록된 답변 수 — 묶음 기록은 기록 하나가 답변 여러 개를 덮으므로(span) 기록 수가 아니라 덮은 답변 수로 센다 */
export const repliesOf = (turns: Pick<Turn, 'span'>[], from = 0) => { let n = 0; for (let i = Math.max(0, from); i < turns.length; i++) n += Math.max(1, Math.round(Number(turns[i]?.span) || 1)); return n; };
export const MEMORY_DEFAULTS: Cfg = {
  enabled: false, auto: true, recordDelay: 0, tokenBudget: 20000, topK: 10, minScore: 0.12, minCosine: 0.08, mmrLambda: 0.74, maxPerKind: 3, maxPerTurn: 2, multiQueryRecent: 3,
  chunkTurns: 30, chunkTurnsTalk: 0, talkBatch: 10, rpBatch: 4, arcMergeAt: 6, consolidateEvery: 30, arcConsolidateEvery: 100, maxMemories: 400, responseTokens: 24000, summaryContextCount: 3, fossil: { settling: 12, fossilized: 40, deep: 120 }, language: 'auto',
  cast: true, lockEdited: true, items: false, milestones: false, storyClock: true, refProfile: true, refLore: false,
  placeNotes: true, timeRoles: true, evidence: true, recallTune: true, embedCenter: true,   // 회상 · 꿈 · 들은 이야기는 지금 상태를 바꾸지 않는다 · 상태 변화 · 비밀 · 무거운 기억은 원문 근거 글귀가 맞아야 받는다
  trim: false, keepRecent: 20, autoHide: true, preserveRecent: 20, keepTurns: 30, hideUnit: 20, hideAtOnce: false, chapterRecall: false,   // 자동 숨김: 최근 메시지 30개(내 말 · 답 모두)는 늘 원문, 그 앞은 20개씩 묶어 숨긴다 · 옛 묶음 떠올리기는 기본 끔
    // 요약된 옛 메시지는 기본으로 AI 에게서 숨긴다 (요약이 대신한다 — 긴 대화의 프롬프트가 일정하게 유지된다)
  supervisor: false, associative: true, authorizePrivate: true, perspective: '', audit: true, reasoningHeadroom: 8000, auxTimeoutSec: 600,
  position: 'split', depth: 1, prompt: '',
  embed: { mode: 'off', connId: '', model: 'text-embedding-3-small', floor: 0.35 },
  prompts: { supervisor: '', chunk: '', arc: '' },
  // ── v2 에서 생긴 설정 ──
  recallWaitSec: 5,         // 답변 전 회상(임베딩 왕복) 최대 대기 초 — 넘으면 내장 검색만으로 바로 생성 (0 = 제한 없음)
  yieldToChat: true,        // 답변을 생성하는 동안에는 사서 · 요약 호출을 시작하지 않고 기다린다
  watchUpdates: true,       // 다른 기능이 고친 메시지도 본문이 실제로 바뀌었으면 다시 기록
  splitInjection: true,     // 고정 장부 (기본 켬)
  lowThink: true,           // 기억 정리 호출은 생각(추론)을 적게 — 생각 토큰도 출력 요금이다 — 안정 구간을 얼려 따로 주입하고 매 턴 바뀌는 것만 최근 대화 옆에 (프롬프트 캐시)
  stableRefreshTurns: 24,   // 고정 장부를 이 턴 수마다 새로 뜬다 (0 = 달라진 줄이 넘칠 때만)
  styleGuard: true,         // "기록은 사실만 — 문체는 지금 대화를 따른다" 지시
  skipOoc: true,            // OOC 로 시작하는 내 말과 그에 대한 AI 의 이야기 밖 대답은 기록하지 않는다 (모델 호출 없음)
  dueDates: true,           // 약속 · 기한을 작중 시간으로 센다 ("D-2", "3일 지남") — 사서 지시에 한 줄이 붙을 뿐 호출은 늘지 않는다
  presentNow: true,         // 장면에 있는 인물의 위치 · 옷차림 · 다친 곳 · 가진 것 · 기분을 사람마다 한 줄로 (모델 호출 없음)
  addressTerms: true,       // 관계선마다 누가 누구를 뭐라고 부르는지 (사서가 적은 것) 싣는다 (모델 호출 없음)
  sceneCards: 0,            // (기본 끔: 옛 장면을 펼쳐 최근 대화 옆에 실으면 모델이 그 시절로 되돌아간다) 떠올린 옛 묶음을 장면 카드(순서대로의 일 · 원문 대사)로 펼치는 수 — 묶음 요약 호출에 함께 받아 두므로 호출은 늘지 않는다 (0 = 끔)
  mindLines: 0,             // (기본 끔: 오래된 속마음이 지금 마음처럼 실린다) 장면 속 인물마다 그 인물이 마음에 둔 것(속마음 기억)을 이 줄 수까지 따로 싣는다 (0 = 끔 · 모델 호출 없음)
  recallVoice: 'natural',   // 지난 일을 꺼내는 정도: quiet 조용히 | natural 자연스럽게 | active 적극적으로
  storyPace: 'normal',      // 이야기 전개 속도: slow 천천히 | normal 보통 | fast 빠르게
  misbeliefTracking: false, // 오해 · 착각 추적 (선택 기능 — 기본 끔)
  uiMode: 'simple',         // 서고 화면 모드: simple 입문자 | dev 전문가
  storyDates: true,         // 상태창의 달력 날짜를 턴에 적어 "며칠째 · D-3"을 실제 날짜로 센다 (모델 호출 없음)
  guardSecrets: true,       // 비밀을 아는 사람은 그 자리에 있던 사람만 · 장면에 있지만 모르는 사람을 이름으로 짚는다 (모델 호출 없음)
  rawRecall: 'off',        // (기본 끔: 옛 원문을 통째로 최근 대화 옆에 실으면 모델이 그 시절로 되돌아간다) 원문 회상 — 옛일을 되짚는 말일 때만 숨긴 옛 대화에서 그 대목을 한 곳 찾아 「지금」 쪽에 싣는다 (모델 호출 없음. 'off' = 끔)
  checkConfirm: true,       // 연속성 검사가 경고를 냈을 때만 한 번 더 따져 확실한 것만 남긴다 (경고가 없으면 호출 없음, 있으면 1회)
  forgetHidden: false,      // 기록한 뒤에 직접 숨긴 메시지의 기록을 걷어 낸다 (자동 숨김 · 일부러 색인한 숨긴 메시지는 그대로)
  waitTyping: true,         // 입력 칸에 글을 쓰는 중이면 요약 · 서고 정리를 시작하지 않고 기다린다 (곧 올 답변과 겹치지 않게)
  recallCooldown: true,     // 회상 쉬어가기 — 앞선 답변들에 연달아 실린 기억은 순서를 미룬다 (직접 꺼내면 그대로 나온다)
  recallQuotes: true,       // 회상에 옛 원문 대사 인용을 싣는다 (옛 말투가 돌아오면 끈다)
  ledgerOff: [] as string[], // 장부에 싣지 않을 갈래 (LEDGER_SHELVES 의 key)
  skipCardPeople: false,    // 카드가 프롬프트에 실린 사람의 성격 · 말투 · 특성은 장부에서 뺀다
  voiceSamples: 2,          // 장면 속 인물마다 실을 실제 남긴 말 수 (0 = 싣지 않음)
  bannedPhrases: '',        // 삼갈 표현 · 반복 표현 (줄바꿈 · 쉼표 구분) — 장부에서 걷어낸다
  banInChat: false,         // AI 에게 보내는 최근 대화에서도 삼갈 표현을 뺀다 (저장된 대화는 그대로)
  banTell: false,           // 삼갈 표현 목록을 모델에게 직접 알려준다 (모델에 따라 역효과)
  threadSleepTurns: 60,     // 이 턴 수 동안 진전 없는 떡밥은 잠재운다 (서고에는 남고, 다시 언급되면 깨어남. 0 = 끔)
  eraKeep: 8,               // 연대기를 이 개수까지만 따로 두고, 넘치면 가장 오래된 것부터 하나의 '옛 이야기'로 접는다
  pledgeSweepTurns: 150,    // 서약 훑기 — 대화마다 한 번, 그 뒤로 답변이 이만큼 쌓일 때마다 오래된 서약을 지금까지의 요약과 견주어 끝난 것에 "풀린 듯" 의견을 붙인다 (호출 1회. 0 = 끔)
  tieNotes: true,           // 인연 읽기(갈래 · 한마디)와 전환점(가까워짐 · 멀어짐 · 뒤집힘 · 마음 · 처지 · 자람)을 턴 기록과 함께 받는다 — 사서 지시에 몇 줄이 붙을 뿐 호출은 늘지 않는다
  formatHelp: 'auto',       // 답의 꼴 도움말(꾸며 낸 한 턴의 기록 · 읽지 못하는 꼴)을 기록 지시에 붙일 때: 'auto' 형식을 틀린 적 있는 모델에게만 | 'always' 늘 | 'off' 붙이지 않음
  feelingLines: 3,          // 장면에 함께 있는 사람들의 지금 사이(인연 읽기 · 가장 늦은 전환점)를 「지금」 쪽에 이 줄 수까지 싣는다 (0 = 끔 · 모델 호출 없음)
  statusMode: 'auto',       // 상태창 읽기: 'auto' 자동으로 찾기 | 'custom' 직접 정한 모양 | 'off'
  statusPattern: '',        // 직접 정한 모양(정규식) — 괄호로 묶은 부분을 상태창 내용으로 읽는다
  statusInject: true,       // 가장 최근 상태창을 AI 에게 알려 시간 · 날짜 · 장소를 잇는다
  qrMode: 'side',           // 명령으로 만든 메시지: 'side' 코멘트와 막간만 빼기 | 'all' 전부 빼기 | 'keep' 빼지 않기
  replyCheck: false,        // 연속성 검사 — 새 답변이 기록 · 최근 대화와 어긋나면 ⚠ (답변마다 호출 1회)
  checkMode: '',            // 어긋난 곳 검사 방식 — '' 옛 설정(replyCheck) 그대로 | 'off' | 'each' 답변마다 | 'batch' 답 N개마다 한 번 (그때만 호출 1회)
  checkEvery: 5,            // 답 몇 개마다 한 번 검사하나 (checkMode 'batch')
  driftNote: true,          // 검사에서 근거를 확인한 어긋남을 다음 답 3개 동안 「지금」 쪽에 짧은 메모로 싣는다 (모델 호출 없음 · 보고서가 없으면 아무것도 싣지 않는다)
  gradeMode: 'manual',      // 요약 채점 — 'manual' 단추로만 | 'flagged' 번호 · 날짜 점검에 걸렸을 때만 | 'every' 새 요약 gradeEvery 개마다 (호출 1회)
  gradeEvery: 3,            // 새 요약 몇 개마다 채점하나 (gradeMode 'every')
  bundles: {},              // 설정 세트 { 이름: 값들 }
  bundleByOwner: {},        // 캐릭터 · 그룹에 붙인 세트
  activeBundle: '',         // 지금 적용 중인 세트 ('' = 기본 설정)
  bundleBase: null,         // 세트가 적용된 동안 맡아 둔 기본 설정
  noticed: {},              // 한 번만 띄우는 안내를 이미 봤는지
  promptRev: MP.PROMPT_REV, settingsRev: 3, promptOutdated: {},
};
export const SHELVES: ShelfKey[] = ['turns', 'memories', 'canon', 'status', 'pledges', 'cast', 'bonds', 'chunks', 'arcs', 'items', 'milestones', 'dossier'];
export const SHELF_LABELS: Record<string, string> = { turns: '턴 기록', memories: '기억', canon: '캐논', status: '상태', pledges: '서약', chunks: '요약', arcs: '연대기', cast: '인물', bonds: '관계선', milestones: '연표', items: '물건', dossier: '자료실', archive: '서고 설정' };
export const SLOT_ALIASES: Record<string, string> = {
  physical_state: 'condition', physical_condition: 'condition', body_state: 'condition', body_condition: 'condition', health: 'condition', health_state: 'condition', state: 'condition', current_state: 'condition',
  injuries: 'injury', wound: 'injury', wounds: 'injury',
  outfit_state: 'outfit', clothing: 'outfit', clothes: 'outfit', attire: 'outfit', clothing_state: 'outfit', dress: 'outfit',
  emotion: 'mood', emotions: 'mood', feeling: 'mood', feelings: 'mood', emotional_state: 'mood', mood_state: 'mood', mental_state: 'mood',
  posture: 'activity', position: 'activity', pose: 'activity', stance: 'activity', body_position: 'activity',
  held_items: 'holding', held_item: 'holding', carrying: 'holding', in_hand: 'holding', items_held: 'holding',
  place: 'location', current_location: 'location', whereabouts_now: 'location',
  action: 'activity', current_action: 'activity', ongoing_action: 'activity', doing: 'activity', task: 'activity',
};
/** 기록에 이만큼 안 나온 것은 한참 전 일로 본다 · 지어낸 칸은 사람마다 이만큼만 살려 둔다 */
export const AWAY_TURNS = 40, LOOSE_SLOT_KEEP = 8;
/** 지어낸 칸이라도 오래가는 것 (암호 · 주소 · 가진 것 · 직함 · 능력 · 맹세 …) — 여덟 줄 상한으로 지나가게 두지 않는다 */
export const LASTING_SLOT_RX = /pass|code|password|pin\b|address|phone|number|account|key|owns?\b|owned|ownership|possess|property|title|rank|identity|alias|debt|contract|vow|oath|curse|ability|power|skill|job|occupation|home|residence|allegiance|membership/i;
/** 사서에게 쓰라고 일러 둔 칸 (과 장면 칸). 이 밖의 이름은 사서가 그때그때 지어낸 칸이다 */
export const STANDARD_SLOTS = new Set(['location', 'whereabouts', 'outfit', 'condition', 'injury', 'mood', 'holding', 'activity', 'goal', 'expression',
  'present', 'date', 'time', 'time_of_day', 'weather', 'relationship', 'appearance']);
export const VOLATILE = new Set(['mood', 'outfit', 'holding', 'activity', 'expression', 'condition']);
export const PAST_QUERY_RE = /(처음|예전|옛날|그때|그 때|지난번|언제였|언제 였|기억나|기억 나|기억해|기억하|첫날|첫 만남|만났을 때|했었|였었|하던 때|remember when|back then|first met|first time|\bused to\b|at first|way back|as a child|昔|最初|あの時|あのとき|あの頃|あのころ|あの日|前回|幼い頃|小さい頃|覚えて|曾经|当年|当初|那时|那时候|那次|那天|上次|第一次|还记得|记得吗|小时候|从小)/i;
/** 지금 형편을 묻는 말 — 최근 기억에 조금 더 무게를 둔다 (지난 일을 묻는 말이 먼저다) */
export const NOW_QUERY_RE = /(지금|현재|요즘|오늘|방금|아직도|어디야|어디 있|뭐 ?하고 있|뭐 ?해\?|right now|currently|at the moment|these days|nowadays|today|现在|目前|最近|いま|今は|今どこ|如今|眼下|此刻|刚才|在哪儿|在哪里|在干嘛|在做什么|現在|さっき|どこにいる|何してる)/i;
/** 자세한 사실을 묻는 말 — 이름 · 수 · 한 말 같은 낱말 일치와 원문 인용에 무게를 둔다 */
export const DETAIL_QUERY_RE = /(정확히|자세히|구체적|몇 ?(?:개|명|살|번|시|일|년|월|층|호|마리|권|잔)|얼마(?:나|였|야|지)|이름이 뭐|이름이 뭐였|뭐라고 ?(?:했|말했|그랬)|무슨 말을|누가 ?(?:그랬|했|줬)|어디서 ?(?:샀|났|봤|만났|받)|exactly|precisely|in detail|how many|how much|how old|what was (?:the|her|his|their) name|what did .{1,24} say|which one|具体|到底|几个|多少|叫什么|正確に|詳しく|何人|いくつ|何て言|what(?:'s| is) (?:the|her|his|their) name|名字|多少钱|准确|详细|说了什么|名前|何という|何て名前)/i;
export const DOSSIER_CHUNK = 700;
export const DOSSIER_MAX = 400000;
/** 장부에 싣는 것 — 갈래마다 켜고 끈다. 끈 갈래는 기록은 그대로 쌓이고 답변에 실리지만 않는다 (설정 화면이 이 목록을 그대로 그린다) */
export const LEDGER_SHELVES = ['story', 'recall', 'cast', 'bonds', 'status', 'pledges', 'voices'] as const;
/** 최근 이만큼의 메시지에 그 사람의 대사가 보이면 목소리 견본을 쉰다 */
export const VOICE_HEARD_SPAN = 6;
/** 숨소리 · 신음이 섞인 말 — 그 장면의 소리지 평소 말씨가 아니다 */
export const BREATHY_LINE_RX = /[아으흐하응]{1,3}[앗읏흣윽응][!….~♡]|[읏흣][!….~♡,]|♡|(?:^|[\s"“])(?:a+h+|m+h+m*|n+g+h+|ha+h+)[!~….]/i;
export const CHARACTER_LINES_MAX = 6, CHARACTER_GROWTH_MAX = 5, BOND_LOG_MAX = 8, BOND_SETTLE_TURNS = 4;
export const PROMPT_KEYS: string[] = ['archivist', 'supervisor', 'chunk', 'arc'];

export const empty: (id: string) => Mem = id => ({ id, turns: [], memories: [], canon: [], status: [], pledges: [], cast: [], chunks: [], arcs: [], items: [], milestones: [], dossier: [], bonds: [], chunked: 0, consolidatedAt: 0, arcAt: 0, clockDays: 0, bondRev: 4 });
export const cache = new Map<string, Mem>();
/*
 * 지금 기다리는 사서 호출. 느린 모델은 정상으로도 몇 분 걸리므로 시간이 지났다고 끊지 않는다 —
 * 걸린 시간을 상태 줄에 보이고, 오래 걸리면 「그만 기다리기」를 내어 사용자가 고를 때만 놓는다.
 * 놓은 기록은 '기록 실패'로 남아 다음 기록 때(또는 도구 탭 색인으로) 다시 적힌다. 늦게 온 답은 버린다
 */
export interface AuxWait { since: number; task: string; stop: () => void }
export const auxInflight = new Set<AuxWait>();
/** 「그만 기다리기」를 내는 때 · 상태 줄에 걸린 시간을 붙이는 때 (ms) */
export const WAIT_OFFER_MS = 120000, WAIT_SHOW_MS = 15000;
let waitTicker: ReturnType<typeof setTimeout> | null = null;
/** 기다리는 동안 5초마다 상태 줄을 다시 그리게 알린다 */
const tickWait = () => { if (waitTicker) return; waitTicker = setTimeout(() => { waitTicker = null; emit('memory:wait'); if (auxInflight.size) tickWait(); }, 5000); };
/** 호출 하나를 기다린다 — 「그만 기다리기」를 누르면 cancelled 오류로 끝난다 (호출 자체는 뒤에서 마저 끝나고 그 답은 버린다) */
export function waitFor<T>(task: string, run: Promise<T>, limitSec = 0, onLimit?: () => void): Promise<T> {
  let stop: () => void = () => { };
  const cancelled = new Promise<never>((_, reject) => { stop = () => reject(Object.assign(new Error(tr('memoria.engine.wait.stopped')), { cancelled: true })); });
  cancelled.catch(() => { }); run.catch(() => { });
  const entry: AuxWait = { since: Date.now(), task, stop };
  auxInflight.add(entry); tickWait(); emit('memory:wait');
  // 「응답 기다리기 상한」을 넘기면 저절로 놓는다
  const timer = limitSec > 0 ? setTimeout(() => { onLimit?.(); stop(); }, limitSec * 1000) : null;
  return Promise.race([run, cancelled]).finally(() => { if (timer) clearTimeout(timer); auxInflight.delete(entry); if (!auxInflight.size && waitTicker) { clearTimeout(waitTicker); waitTicker = null; } emit('memory:wait'); });
}
/** 가장 오래 기다린 호출 (없으면 null) */
export const oldestWait = (): AuxWait | null => { let o: AuxWait | null = null; for (const e of auxInflight) if (!o || e.since < o.since) o = e; return o; };
/** 서고를 마지막으로 저장한 때 — 답을 받은 직후의 저장을 뒤따르는 기록 저장에 싣는다 */
export const savedAt = new WeakMap<Mem, number>();
export const hash: (s: string) => string = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
/** 턴 동일성 판별 — 사서가 보는 본문(visibleProse) 기준이어야 편집 · 숨은 태그와 맞추기가 어긋나지 않는다 */
export const hashCache = new WeakMap<Msg, { text: string; h: string }>();   // 메시지 → { text, h } (맞추기가 답변마다 되풀이해 재지 않게 — 본문이 바뀌면 다시 잰다)
/** 메시지별 기록 가능한 본문 여부 캐시 (v2.24.6: 상태창 · OOC만 있는 답장을 매번 다시 파싱하지 않는다) */
export const recordableProseCache = new WeakMap<Msg, { raw: string; skipOoc: boolean; ok: boolean }>();
export const mesHashOf: (m?: Msg | null) => string = m => { if (!m || typeof m !== 'object') return hash(''); const text = msgText(m), hit = hashCache.get(m); if (hit && hit.text === text) return hit.h; const h = hash(visibleProse(text)); hashCache.set(m, { text, h }); return h; };
/** 옛 방식으로 계산했을 해시들 — 저장된 턴이 어느 판에서 기록됐든 같은 메시지로 알아본다. 맞추기는 여기서 맞는 게 있으면 새 해시로 옮기고, 없을 때만 바뀐 턴으로 본다 */
export const mesHashLegacySet: (m?: Msg | null) => Set<string> = m => new Set([hash(m ? msgText(m) : '')]);   // 원문 그대로 재던 때
export const turnMatches = (t: Pick<Turn, 'hash'>, m?: Msg | null) => t.hash === mesHashOf(m) || mesHashLegacySet(m).has(t.hash!);
export const clamp01 = (x: unknown, d = 0.5) => { const n = Number(x); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d; };   // 0~1 로 자르기
export const str: (v: unknown) => string = v => (v == null || v === 'null' ? '' : String(v).trim());
export const list: <T = unknown>(v?: T[] | {} | null) => T[] = v => Array.isArray(v) ? v : [];
export const snake: (s: unknown) => string = s => str(s).toLowerCase().replace(/[\s-]+/g, '_');
export const clip = <S,>(s: S | string, n: number) => { s = str(s); return s.length > n ? s.slice(0, n) + '…' : s; };
export const low: (s: unknown) => string = s => String(s ?? '').toLowerCase();
/** 공백을 한 칸으로 접고 max 자에서 자른다 */
/**
 * 글자 수 상한을 글의 문자에 맞춘다 — 라틴 · 키릴 문자 글은 같은 뜻에 글자가 두 배쯤 든다 (토큰은 오히려 적다).
 * 한글 기준 상한을 그대로 대면 영어 기록이 죄다 단어 중간에서 잘린다 (묶음 요약이 2000자에서 끊겨 끝의 OPEN 줄까지 잃는다). 이름 · 꼬리표 같은 짧은 칸(100자 미만)은 그대로
 */
export const roomFor = (t: string, max: number) => {
  if (!(max >= 100) || max === Infinity) return max;
  const head = t.slice(0, 1200), wide = (head.match(/[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/g) || []).length, thin = (head.match(/[A-Za-z\u00C0-\u024F\u0400-\u04FF]/g) || []).length;
  return thin > wide * 2 && thin > head.length * 0.4 ? Math.round(max * 1.8) : max;
};
/** 상한에서 자르되 낱말 한가운데는 가르지 않는다 (띄어 쓰는 글에서만 · 버리는 양이 3할을 넘으면 그냥 자른다) */
export const cutWhole = (t: string, max: number) => {
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  if (!/\s/.test(t[max]) && !/\s/.test(head[head.length - 1])) { const at = Math.max(head.lastIndexOf(' '), head.lastIndexOf('\n')); if (at > max * 0.7) return head.slice(0, at).trimEnd(); }
  return head.trimEnd();
};
/** 사서가 읽는 원문 상한 (글자 · 한글 기준, 영어는 roomFor 가 1.8배) — 한 번에 9천 토큰씩 쓰는 장문 답도 끝까지 읽게. 이 글이 기록의 대상이라 잘리면 장면 끝의 일이 빠진다 */
export const REC_ROOM = { user: 12000, reply: 30000, batchUser: 8000, batchReply: 20000 };
/** 성격 · 말투를 적은 칸의 머리 — 글이 길어 다 못 실을 때 먼저 싣는다 */
const PROFILE_FIRST_RX = /personality|character(?:istic)?s?\b|traits?|temperament|speech|speaking|voice|tone|manner|habits?|quirks?|mannerism|dialogue|성격|성향|말투|말버릇|어투|화법|말씨|특징|특성|태도|버릇|습관|性格|口調|口癖|話し方|語氣|语气|说话|說話|个性|個性/i;
/** 칸 머리 줄 — "## 성격", "[Personality]", "【말투】", "■ 성격", 값 없이 끝나는 "personality:" */
const PROFILE_HEAD_RX = /^(?:\s*#{1,6}\s+\S|\s*[\[【<《〈「『■□◆◇▶►※★☆]|[^\s:：\-*•・·]{1,24}(?:\s[^\s:：]{1,24}){0,2}\s*[:：]\s*$)/;
/** 머리 줄이 없는 시트에서만 칸으로 치는 "이름: 값" 줄 (들여쓰기 · 불릿 줄은 늘 위 칸에 붙는다) */
const PROFILE_FIELD_RX = /^[^\s:：\-*•・·\d][^:：]{0,30}[:：]\s*\S/;
/**
 * 시트 꼴의 글을 상한에 맞춘다. 넘치면 앞에서 자르지 않고 칸(머리 줄로 나뉜 덩어리)을 골라 싣는다 — 성격 · 말투 칸을 먼저, 남는 자리에 나머지를 원래 차례대로.
 * 들여쓴 줄 · 불릿 줄("- 표면: …", "  tone: …")은 칸 머리가 아니라 그 칸의 내용이다.
 * 로어북 항목에만 쓴다 — 캐릭터 카드 · 페르소나 글은 자르지 않고 통째로 보낸다
 */
export function fitProfile(text: unknown, max: number): string {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim(), room = roomFor(flat, max);
  if (flat.length <= room) return flat;
  // 줄바꿈 없이 한 줄로 이어 쓴 시트는 [칸] · 【칸】 · "## 칸" 앞에서 끊어 본다
  const lines = String(text).split(/\r?\n/);
  const rows = (lines.filter(l => l.trim()).length > 1 ? lines : String(text).split(/(?=\[[^\]\n]{1,30}\])|(?=【)|(?=#{1,6}\s)/)).filter(l => l.trim());
  const headed = rows.some(l => PROFILE_HEAD_RX.test(l)), isHead = (l: string) => headed ? PROFILE_HEAD_RX.test(l) : PROFILE_FIELD_RX.test(l);
  const blocks: { head: string; text: string; i: number; first: boolean }[] = [];
  for (const line of rows) { if (!blocks.length || isHead(line)) blocks.push({ head: line.trim(), text: line.trim(), i: 0, first: false }); else blocks[blocks.length - 1].text += ' ' + line.trim(); }
  if (blocks.length < 2) return cutWhole(flat, room);
  blocks.forEach((b, i) => { b.i = i; b.text = b.text.replace(/\s+/g, ' '); b.first = PROFILE_FIRST_RX.test(b.head.slice(0, 40)); });
  const order = [...blocks.filter(b => b.first), ...blocks.filter(b => !b.first)], picked: { i: number; t: string }[] = [];
  let left = room, firsts = order.filter(b => b.first).length, rest = order.length - firsts;
  for (const b of order) {
    if (left < 80) break;
    // 성격 · 말투 칸끼리 먼저 나눠 갖고, 나머지 칸은 남은 자리를 고루 나눠 갖는다 (긴 칸 하나가 다른 칸을 다 밀어내지 않게)
    const cap = b.first ? Math.min(left, Math.max(300, Math.round(left / firsts--))) : Math.min(left, Math.max(200, Math.round(left / rest--)));
    const t = b.text.length <= cap ? b.text : cutWhole(b.text, cap) + '…';
    picked.push({ i: b.i, t }); left -= t.length + 3;
  }
  picked.sort((a, b) => a.i - b.i);
  return picked.map((x, k) => (k && x.i !== picked[k - 1].i + 1 ? '… ' : '') + x.t).join(' / ');
}
export const cleanStr = (s: unknown, max = 400) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return cutWhole(t, roomFor(t, max)); };
/** 자동 기록용 자르기 — 문장 · 단어 경계에서 끊어 단어 중간에서 잘리지 않게 한다 */
export const clipStr = (s: unknown, max: number) => {
  max = roomFor(String(s ?? ''), max);
  const t = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max * 2); if (t.length <= max) return t;
  const head = t.slice(0, max), sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '), head.lastIndexOf('｡'), head.lastIndexOf('。'), head.lastIndexOf('！'), head.lastIndexOf('？'));
  if (sentence > max * 0.6) return head.slice(0, sentence + 1).trim();
  const space = head.lastIndexOf(' ');
  return (space > max * 0.6 ? head.slice(0, space) : head).trim() + '…';
};
export const toSnake: (s: unknown) => string = s => String(s || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 64);
export const num01 = (x: unknown, d = 0.5) => { const n = Number(x); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d; };
/** 원문의 첫 문장만 (사서가 실패했을 때 사건 요약 대신 — 통째 복사 방지) */
export const firstSentence = (s: unknown, max = 160) => { const t = cleanStr(s, 600), m = t.match(/^.*?(?:[.!?](?=\s|$)|[。！？…])/); return cleanStr(m ? m[0] : t, max); };   // 일본어 · 중국어 마침표(。！？) 뒤에는 띄어쓰기가 없다
/** 문자열 해시 — 저장된 프롬프트가 옛 기본값 그대로인지 가릴 때 쓴다 */
export function getStringHash(str: unknown, seed = 0): number {
  if (typeof str !== 'string') return 0;
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
export const pastCache = new Map<string, boolean>();
/** 손대지 않은 프롬프트인가 — 비었거나, 지금 기본값이거나, 역대 기본 프롬프트 가운데 하나 */
export const untouchedPrompt = (key: string, text: unknown): boolean => {
  const cur = String(text ?? ''); if (!cur.trim() || cur === PROMPTS[key]) return true;
  const k = key + '\u0001' + cur; if (!pastCache.has(k)) { if (pastCache.size > 40) pastCache.clear(); pastCache.set(k, (MP.PAST_DEFAULT_PROMPT_HASHES[key as keyof typeof MP.PAST_DEFAULT_PROMPT_HASHES] || []).includes(getStringHash(cur))); }
  return pastCache.get(k)!;
};
export const canonSlot: (s: unknown) => string = s => {
  const k = snake(s); if (SLOT_ALIASES[k]) return SLOT_ALIASES[k];
  // "current_outfit" · "present_mood" — 앞에 붙인 "지금"을 떼면 정해 둔 칸 이름이다
  const bare = k.replace(/^(?:current|present|now)_/, '');
  return SLOT_ALIASES[bare] || (STANDARD_SLOTS.has(bare) ? bare : k);
};
export const na: (v: unknown) => string = v => { const t = str(v); return !t || /^(n\/?a|null|unknown|불명|없음|-)$/i.test(t) ? '' : t; };
export const copy: <T>(o: T) => T = o => JSON.parse(JSON.stringify(o, (k, v) => k === 'av' || k === 'acv' ? undefined : v));   // 임베딩 벡터는 본문에서 다시 계산할 수 있으므로 복사·백업에서 뺀다
export const cleanRecord: (t: unknown) => string = t => String(t || '').replace(/<(think|thinking|thought|reasoning|reflection)>[\s\S]*?<\/\1>/gi, '').replace(/^```[a-z]*\s*/i, '').replace(/\s*```\s*$/, '').trim();

// ── 태그 처리: 대화 원문에서 이야기만 남기고(visibleProse), 요약 출력에서 기록만 남긴다(sanitizeRecord).
//    메시지에는 이야기 말고도 연출 계획 · 상태창 · 그림 프롬프트 · 본문 서식이 섞여 온다. 태그를 스택으로 짝지어 안쪽부터 풀면서 종류별로 다르게 다룬다 ──
export const setOf: (s: string) => Set<string> = s => new Set(s.split(' '));
export const PROSE_TAGS = setOf('b i em strong u s strike del ins mark small big sub sup span p div br hr a q cite abbr blockquote pre code font center ul ol li dl dt dd h1 h2 h3 h4 h5 h6 section article table thead tbody tfoot tr td th caption details summary figure figcaption ruby rt rp kbd var time');   // 껍데기만 벗긴다
export const BREAK_TAGS = setOf('p div br hr li tr blockquote pre section article details summary h1 h2 h3 h4 h5 h6 ul ol table figure figcaption dt dd');
export const VOID_TAGS = setOf('br hr img input meta link wbr source col area embed track param');
export const STORY_TAGS = setOf('prose story narrative narration roleplay response reply content novel');   // 이런 블록이 있으면 그 안만 이야기다
export const VOICE_TAGS = setOf('true_thoughts inner_thoughts inner_monologue private_thoughts');   // 속마음 — 살리되 표시를 붙인다
export const META_TAGS = setOf('scene_plan scene_reasoning plan planning analysis director_state writing_thoughts think thinking thought thoughts reasoning reflection ooc status status_window statusbar status_bar tracker threads story_threads psychological_states momentum momentum_route conflict cyoa choices options sheet stats infobox info_box hud autopic apchar uc image_prompt img_prompt sd_prompt nai_prompt imagine pic style script svg canvas iframe audio video template noscript object');   // 내용째로 버린다
export const S_OPEN = '\u0001', S_CLOSE = '\u0002', S_SEG = /\u0001([^\u0001\u0002]*)\u0002/g, S_MARK = /[\u0001\u0002]/g;
export const REC_ANY = /(?:^|\n)\s*(?:WHEN|PLOT|SHIFTS|OPEN)\s*[:：]/i, REC_RULE = /^\s*(?:[*\-_=~—]\s*){3,}$/, REC_LABEL = /^\s*(?:WHEN|PLOT|SHIFTS|OPEN)\s*[:：]/i, REC_BULLET = /^\s*(?:[-•·]|\*(?!\*))\s+\S/, REC_TALK = /^\s*["“「『'‘(]/;
/** 블록 안쪽이 문장이 아니라 데이터(태그 나열 · 키:값 목록 · CSS)처럼 보이는가 */
export function looksLikeData(inner: unknown): boolean {
  const raw = String(inner || '').replace(S_MARK, ' '), t = raw.replace(/\s+/g, ' ').trim();
  if (!t) return true;
  if (/[{}]/.test(t) && /:/.test(t) && /;|,/.test(t) && !/[.!?。！？…]\s/.test(t)) return true;
  if (/[.!?。！？…](?=\s|$|["'”’」』)])/.test(t) || /[다요죠네까니](?=\s|$|["'”’」』)])/.test(t)) return false;
  const parts = t.split(/[,，、]/).map(x => x.trim()).filter(Boolean);
  if (parts.length >= 3 && parts.reduce((a, x) => a + x.length, 0) / parts.length <= 24) return true;
  const lines = raw.split('\n').map(x => x.trim()).filter(Boolean);
  return lines.length >= 2 && lines.every(l => /^[-*•·]?\s*[^:：|]{1,30}\s*[:：|]/.test(l));
}
export function voiceLine(attrs: unknown, inner: unknown): string {
  const who = (String(attrs).match(/\b(?:character|char|name|who)\s*=\s*["“']([^"”']+)["”']/i) || [])[1], body = String(inner).replace(S_MARK, ' ').replace(/\s+/g, ' ').trim();
  return body ? `\n(inner thoughts${who ? ` — ${who.trim()}` : ''}: ${body})\n` : ' ';
}
export function tagClosed(tag: string, attrs: string, inner: string, mode: TagMode): string {
  const brk = BREAK_TAGS.has(tag) ? '\n' : ' ';
  if (PROSE_TAGS.has(tag)) return brk + inner + brk;
  if (STORY_TAGS.has(tag)) return mode === 'chat' ? `${S_OPEN}${inner.replace(S_MARK, '')}${S_CLOSE}` : `\n${inner}\n`;
  if (mode === 'record') return REC_ANY.test(inner) ? `\n${inner}\n` : ' ';
  if (META_TAGS.has(tag)) return '\n';
  if (VOICE_TAGS.has(tag)) return voiceLine(attrs, inner);
  return looksLikeData(inner) ? ' ' : brk + inner + brk;
}
/** 닫히지 않은 블록 — 답변이 잘렸거나 닫는 태그가 빠진 경우 */
export function tagOpen(tag: string, attrs: string, inner: string, mode: TagMode): string {
  if (STORY_TAGS.has(tag)) return tagClosed(tag, attrs, inner, mode);
  if (VOICE_TAGS.has(tag) && mode === 'chat') return voiceLine(attrs, inner);
  if (mode === 'chat' && META_TAGS.has(tag)) { const segs = [...inner.matchAll(S_SEG)].map(m => S_OPEN + m[1] + S_CLOSE); return segs.length ? segs.join('\n') : looksLikeData(inner) ? '\n' : `\n${inner}\n`; }   // 이야기를 날리는 것보다 상태창 몇 줄이 새는 편이 낫다
  if (mode === 'record' && !PROSE_TAGS.has(tag) && !REC_ANY.test(inner)) return ' ';
  return ` ${inner} `;
}
export function transformTags(text: unknown, mode: TagMode): string {
  const src = String(text || ''); if (!src.includes('<')) return src;
  const re = /<\/?([a-zA-Z][\w:.-]*)\b([^<>]*)>/g, stack: TagFrame[] = [{ tag: null, attrs: '', parts: [] }], top = () => stack[stack.length - 1]; let last = 0, m;
  while ((m = re.exec(src))) {
    top().parts.push(src.slice(last, m.index)); last = re.lastIndex;
    const tag = m[1].toLowerCase(), attrs = m[2] || '';
    if (m[0][1] === '/') {
      let idx = -1; for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === tag) { idx = i; break; }
      if (idx < 0) { top().parts.push(' '); continue; }
      while (stack.length - 1 > idx) { const f = stack.pop()!; top().parts.push(tagOpen(f.tag!, f.attrs, f.parts.join(''), mode)); }
      const f = stack.pop()!; top().parts.push(tagClosed(f.tag!, f.attrs, f.parts.join(''), mode));
    } else if (VOID_TAGS.has(tag) || /\/\s*$/.test(attrs)) top().parts.push(BREAK_TAGS.has(tag) ? '\n' : ' ');
    else stack.push({ tag, attrs, parts: [] });
  }
  top().parts.push(src.slice(last));
  while (stack.length > 1) { const f = stack.pop()!; top().parts.push(tagOpen(f.tag!, f.attrs, f.parts.join(''), mode)); }
  return stack[0].parts.join('');
}
/** 대화 원문에서 "눈에 보이는 이야기"만 남긴다 (사서에게 보내는 글 · 인용 대조 · 출처 보기에 쓴다. 턴 해시도 이 글로 잰다) */
export function visibleProse(s: unknown): string {
  let t = String(s ?? ''); if (!t) return '';
  t = propsAsText(t, k => tr('crew.prop.' + k));   // 소품 꼬리표([[prop:sms|…]])는 이야기 속 글로: "(문자) 차유원 선배: …"
  t = transformTags(t.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(think|thinking|thought|reasoning|reflection|UpdateVariable|JSONPatch|Analyze|status_current_variables?|initvar)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<StatusPlaceHolderImpl\s*\/?>/gi, ' ').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' '), 'chat');
  if (t.includes(S_OPEN)) { const story = [...t.matchAll(S_SEG)].map(x => x[1]).filter(x => x.trim()).join('\n\n'); t = story.replace(/\s/g, '').length >= 20 ? story : t; }
  return t.replace(S_MARK, ' ').replace(/[​-‍﻿]/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
export const prose: (m: Msg) => string = m => { const raw = msgText(m); return visibleProse(raw) || raw.trim(); };
/** 요약 출력에서 WHEN / PLOT / SHIFTS / OPEN 기록만 남긴다 (기록 뒤에 선을 긋고 이야기를 이어 쓰거나 다른 지시의 태그 블록을 덧붙이는 경우를 걸러 낸다) */
export function sanitizeRecord(raw: unknown): string {
  const cleaned = transformTags(cleanRecord(raw).replace(/<!--[\s\S]*?-->/g, ' '), 'record').replace(/\r/g, ''), lines = normalizeRecordLabels(cleaned).split('\n'), start = lines.findIndex(l => REC_LABEL.test(l));
  if (start < 0) return cleaned.trim();   // 구조가 없는 답이면 태그만 걷어 내고 둔다
  const kept = []; let lastLine = '';
  for (let i = start; i < lines.length; i++) {
    const line = lines[i], t = line.trim();
    if (REC_RULE.test(line)) break;
    if (!t) { kept.push(line); continue; }
    if (REC_LABEL.test(line) || REC_BULLET.test(line)) { kept.push(line); lastLine = t; continue; }
    if (!(lastLine && !REC_TALK.test(line) && (REC_LABEL.test(lastLine) || REC_BULLET.test(lastLine)))) break;   // 대사로 시작하면 이야기가 다시 시작된 것
    kept.push(line); lastLine = '';   // 이어짐은 한 줄까지
  }
  const out = kept.join('\n').trim();
  return out.replace(/^[ \t]*(?:PLOT|SHIFTS|OPEN)[ \t]*[:：][ \t]*$/gim, '').replace(/^[ \t]*WHEN[ \t]*[:：].*$/gim, '').replace(/\s/g, '').length >= 2 ? out : cleaned.trim();
}
// 같은 이름을 회상 한 번에 수만 번 되짚는다 (canonName 이 인물 카드마다 부른다) — 글자에서 글자로만 가는 계산이라 결과를 기억해 둔다
const ekeys = new Map<string, string>();
// 전각 · 반각, 번체 · 간체를 한 이름으로 (ｱﾘｱ = アリア, 陳遠 = 陈远)
export const ekey: (s: unknown) => string = s => { const raw = String(s || ''); let k = ekeys.get(raw); if (k === undefined) { if (ekeys.size > 4000) ekeys.clear(); ekeys.set(raw, k = toSimp(raw.normalize('NFKC').toLowerCase()).replace(/[\s._\-'"`・·]+/g, '').trim()); } return k; };
/** 번체 맞추기 꼴이 바뀌었을 때 이름 열쇠 · 내장 벡터 캐시를 비운다 (모델 호출 없음) */
export const clearWordCaches = () => { ekeys.clear(); vcache.clear(); dcache.clear(); quoteScriptMemo = new WeakMap(); };

// ── 내장 검색: 해시 임베딩 (외부 API 불필요 · 언어 무관 · 결정적) + 어휘 겹침 —
//    단어(1.0) · 단어 안 3글자 조각(0.32) · 글 전체 3글자 조각(0.08)을 128칸에 부호를 붙여 해시한다 ──
export const DIM = 128;
export function tokenizeForEmbedding(text: unknown): [string, number][] {
  const out: [string, number][] = [], lower = String(text || '').toLowerCase();
  for (const w of wordsOf(lower)) {
    out.push([`w:${w}`, 1.0]);
    for (const js of jaStems(w)) out.push([`s:${js}`, 0.6]);   // 일본어 활용 차이 ("隠し" · "隠す" → 隠)
    for (const es of enStems(w)) out.push([`s:${es}`, 0.7]);   // 영어 굴절 ("rings" → ring, "lent" → lend)
    // 조사 · 어미를 뗀 줄기도 한 조각 더 — "그림은"과 "그림을"이 여기서 만난다. 용언 줄기 — "빚졌다"가 "빚이"와 같은 조각을 갖게
    const st = looseStem(w); if (st !== w) out.push([`s:${st}`, 0.7]);
    for (const vs of verbStems(w)) if (vs !== st) out.push([`s:${vs}`, [...vs].length >= 2 ? 0.6 : 0.4]);
    if (w.length >= 3) for (let i = 0; i <= w.length - 3; i++) out.push([`t:${w.slice(i, i + 3)}`, 0.32]);
  }
  const compact = lower.replace(/\s+/g, ' ');
  for (let i = 0; i <= compact.length - 3; i += 2) out.push([`c:${compact.slice(i, i + 3)}`, 0.08]);
  return out;
}
export function vec(text: unknown): Float32Array {
  const v = new Float32Array(DIM);
  for (const [tok, w] of tokenizeForEmbedding(text)) { const h1 = getStringHash(tok) >>> 0, h2 = getStringHash(tok, 1337) >>> 0; v[h1 % DIM] += ((h2 & 1) ? 1 : -1) * w; }
  let n = 0; for (let i = 0; i < DIM; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1; for (let i = 0; i < DIM; i++) v[i] /= n;
  return v;
}
export const cos = (a?: ArrayLike<number> | null, b?: ArrayLike<number> | null): number => { if (!a || !b || a.length !== b.length) return 0; let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
export const vcache = new Map<string, VecPair>();
/** 회상 단서 글 — 원문 인용 · 떠올릴 단서 · 인물 이름만. 요약은 사서의 문체지만 인용 · 단서는 장면의 말 그대로라 따로 잰다 */
export const cueText: (m: Pick<MemItem, 'quote' | 'hints' | 'entities' | 'cues'>) => string = m => `${m.quote || ''} ${(m.hints || []).join(' ')} ${(m.cues || []).join(' ')} ${(m.entities || []).join(' ')}`.trim();
/** 글의 주된 글자 — 한글 · 로마자 · 한자/가나 (요약 언어가 채팅과 다른지 가늠할 때) */
export function mainScript(text: unknown): string {
  const s = String(text || ''), n = (rx: RegExp) => (s.match(rx) || []).length;
  const counts: [string, number][] = [['hangul', n(/[가-힣]/g)], ['latin', n(/[a-z]/gi) / 3], ['cjk', n(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)]];
  return counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts[0][0] : '';
}
let quoteScriptMemo = new WeakMap<object, { s: string; e: string; d: boolean }>();
/**
 * 기억을 찾을 때 임베딩 · 어휘 매칭에 쓰는 글. 요약 언어가 채팅 언어와 다르면(영어 요약 · 한국어 채팅) 원문 대사와 채팅 말 단서도 넣는다 — 채팅 말로 물어도 찾게.
 * 같은 말로 쓰인 채팅에서는 예전과 똑같다. 글자 세기는 요약 · 인용이 바뀔 때만 다시 한다
 */
export const indexText: (m: Pick<MemItem, 'summary' | 'entities' | 'tags' | 'hints' | 'cues' | 'quote'>) => string = m => {
  const cues = Array.isArray(m.cues) && m.cues.length ? ` ${m.cues.join(' ')}` : '';
  let differs = false;
  if (m.quote && !(m.tags || []).includes('episode_raw')) {
    const memo = quoteScriptMemo.get(m);
    if (memo && memo.s === m.summary && memo.e === m.quote) differs = memo.d;
    else { differs = mainScript(m.quote) !== mainScript(m.summary); quoteScriptMemo.set(m, { s: m.summary, e: m.quote, d: differs }); }
  }
  return `${m.summary} ${(m.entities || []).join(' ')} ${(m.tags || []).join(' ')} ${(m.hints || []).join(' ')}${cues}${differs ? ` ${m.quote}` : ''}`;
};
export const vecOf: (m: Pick<MemItem, 'id' | 'summary' | 'quote' | 'entities' | 'tags' | 'hints' | 'cues'>) => VecPair = m => { const it = indexText(m), c = cueText(m), k = m.id + ':' + hash(it + '|' + c); if (!vcache.has(k)) { if (vcache.size > 6000) vcache.clear(); vcache.set(k, { sum: vec(it), cue: c.length >= 4 ? vec(c) : null }); } return vcache.get(k)!; };
/** 장소 이름을 견주는 꼴 — 띄어쓰기 · 문장부호 · 대소문자를 뺀다 */
export const placeKey = (s: unknown) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s.,!?'"“”‘’·~\-_()[\]:;/]/g, '');
/**
 * 지금 장소의 생김새 — 턴 기록에 붙여 둔 구절을 장소 이름으로 모은다 (턴이 걷히면 함께 걷히고, 따로 맞춰 둘 장부가 없다).
 * 이름이 같거나 한쪽이 다른 쪽을 품을 때만 같은 곳으로 본다. 여럿이 맞으면 이름이 꼭 같은 것, 그다음 긴 이름
 */
export function placeLookFor(mem: Pick<Mem, 'turns'>, where: unknown): { name: string; look: string[] } | null {
  const key = placeKey(where); if (key.length < 2) return null;
  const hit = new Map<string, { name: string; look: string[] }>();
  for (const t of mem.turns || []) {
    const p = t.place; if (t.failed || !p?.name || !Array.isArray(p.look) || !p.look.length) continue;
    const k = placeKey(p.name); if (k.length < 2 || !(k === key || key.includes(k) || k.includes(key))) continue;
    const row = hit.get(k) || { name: p.name, look: [] };
    for (const l of p.look) { const lk = placeKey(l), at = row.look.findIndex(x => placeKey(x) === lk); if (at >= 0) row.look.splice(at, 1); row.look.push(l); }
    hit.set(k, row);
  }
  if (!hit.size) return null;
  const best = [...hit.entries()].sort((a, b) => (Number(b[0] === key) - Number(a[0] === key)) || b[0].length - a[0].length)[0][1];
  return { name: best.name, look: best.look.slice(-6) };
}
export const cleanMultiline = (s: unknown, max = 2000) => { const t = String(s ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); return cutWhole(t, roomFor(t, max)); };
/**
 * 요약 글을 상한에 맞춘다 — 넘치면 꼬리부터 자르지 않고 PLOT 줄을 덜어 낸다.
 * 꼬리의 SHIFTS(지금도 이어지는 변화) · OPEN(안 풀린 일)이 다음 요약과 장부가 기대는 줄이라, 통째로 잘려 나가면 그 구간의 결과가 사라진다.
 * 구조 줄이 없는 글(옛 글 · 자유 글)은 전처럼 앞부분을 남긴다
 */
export function fitSummary(s: unknown, max = 2000): string {
  const t = String(s ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const cap = roomFor(t, max);
  if (t.length <= cap) return t;
  type Block = { label: string; lines: string[] };
  const blocks: Block[] = [];
  for (const line of t.split('\n')) {
    const m = line.match(/^\s*(WHEN|PLOT|SHIFTS|OPEN)\s*[:：]/i);
    if (m) blocks.push({ label: m[1].toUpperCase(), lines: [line] });
    else if (blocks.length) blocks[blocks.length - 1].lines.push(line);
    else blocks.push({ label: '', lines: [line] });
  }
  const tails = blocks.filter(b => b.label === 'SHIFTS' || b.label === 'OPEN');
  if (!tails.length || !blocks.some(b => b.label === 'PLOT' || b.label === '')) return cutWhole(t, cap);
  const body = (b: Block) => b.lines.join('\n').trim();
  // 꼬리 줄은 상한의 4할까지 — 넘치면 항목( · ) 경계에서 줄인다
  const tailRoom = Math.floor(cap * 0.4 / tails.length);
  const itemCut = (text: string, room: number) => {
    if (text.length <= room) return text;
    const head = text.slice(0, room);
    const at = Math.max(head.lastIndexOf(' · '), head.lastIndexOf('\n'));
    return at > room * 0.5 ? head.slice(0, at).trimEnd() : cutWhole(text, room);
  };
  const kept = new Map<Block, string>();
  for (const b of tails) kept.set(b, itemCut(body(b), tailRoom));
  for (const b of blocks) if (b.label === 'WHEN') kept.set(b, cutWhole(body(b), Math.floor(cap * 0.15)));
  let room = cap - [...kept.values()].reduce((n, x) => n + x.length + 1, 0);
  // 나머지 자리는 줄거리 — 줄 단위로 앞에서부터 채운다
  for (const b of blocks) {
    if (kept.has(b)) continue;
    const lines: string[] = [];
    for (const line of b.lines) {
      if (line.length + 1 <= room) { lines.push(line); room -= line.length + 1; continue; }
      // 다 안 들어가는 줄은 남은 자리가 넉넉하면 (몇 번째 줄이든) 낱말 경계까지 싣는다 — 짧은 첫 줄 뒤의 긴 줄 때문에 자리를 통째로 버리지 않게
      if (room > 200) { const part = cutWhole(line, room - 1); lines.push(part); room -= part.length + 1; }
      room = 0;
      break;
    }
    const text = lines.join('\n').trim();
    kept.set(b, /^(?:PLOT\s*[:：])?\s*$/i.test(text) ? '' : text);   // 머리만 남은 "PLOT:"은 싣지 않는다
  }
  return blocks.map(b => kept.get(b)).filter(Boolean).join('\n');
}
/** 같은 등급 · 같은 소유자의 기억인가 — 서고 정리와 연상 회상은 이 경계를 넘지 않는다 */
export const normScope: (v: unknown) => string = v => String(v ?? '').normalize('NFKC').trim().toLowerCase();
export const sameKnowledgeScope = (a: Pick<MemItem, 'visibility' | 'owner'>, b: Pick<MemItem, 'visibility' | 'owner'>) => (a.visibility || 'public') === (b.visibility || 'public') && normScope(a.owner) === normScope(b.owner);
/** 화석화 설정의 모양 맞춤. 지금은 { settling, fossilized, deep }, 예전에는 숫자 하나였다 — 저장된 숫자는 예전 계산식(×0.3 · ×1 · ×3) 그대로 읽는다 */
export const FOSSIL = { settling: 12, fossilized: 40, deep: 120 };
export function fossilShape(f?: Partial<Cfg['fossil']> | number | null): Cfg['fossil'] {
  if (f && typeof f === 'object') { const n: (k: keyof typeof FOSSIL) => number = k => Number.isFinite(+f[k]!) && +f[k]! > 0 ? +f[k]! : FOSSIL[k]; return { settling: n('settling'), fossilized: n('fossilized'), deep: n('deep') }; }
  const n = Number(f); if (!Number.isFinite(n) || n <= 0 || n === 40) return { ...FOSSIL };
  return { settling: n * 0.3, fossilized: n, deep: n * 3 };
}
export const storyFossilWeight: (d: number) => number = d => d < 2 ? 1 : d < 30 ? 0.7 : d < 365 ? 0.35 : 0.12;
export const words: (t: unknown) => Set<string> = t => new Set(wordsOf(t));
/** 두 글자 조각 — 번체 · 간체를 같은 조각으로 */
export const grams: (t: unknown) => Set<string> = t => { const s = toSimp(low(t)).replace(/[^\p{L}\p{N}]+/gu, ''), g = new Set<string>(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
/** 낱말 겹침 — 조사만 다른 같은 낱말도 맞힌다 ("반지를"과 "반지가") */
export const lexical = (q: Set<string>, text: unknown) => { if (!q.size) return 0; const w = words(text); if (!w.size) return 0; const stems = new Set([...w].map(wordStem)); let hit = 0; for (const t of q) if (w.has(t) || stems.has(wordStem(t))) hit++; return hit / Math.sqrt(q.size * w.size); };
export const gramOverlap = (q: Set<string>, text: unknown) => { if (q.size < 6) return 0; const g = grams(text); if (g.size < 6) return 0; let hit = 0; for (const x of q) if (g.has(x)) hit++; return hit / Math.sqrt(q.size * g.size); };
/** 두 글의 겹침 비율 (짧은 쪽 기준, 단어 · 2글자 조각 중 높은 쪽) */
export function overlap(a: unknown, b: unknown): number {
  const min = (sa: Set<string>, sb: Set<string>) => { if (!sa.size || !sb.size) return 0; let hit = 0; for (const w of sa) if (sb.has(w)) hit++; return hit / Math.min(sa.size, sb.size); };
  const w: (t: unknown) => Set<string> = t => new Set(toSimp(low(t)).match(/[\p{L}\p{N}]{2,}/gu) || []);   // 번체 · 간체를 같은 글로
  // 로마자로 적힌 글(영어 기록)은 두 글자 조각으로 견주지 않는다 — 글자가 스물여섯뿐이라 상관없는 두 문장도 조각의 4할이 겹친다 (nd · ed · er …).
  // 뜻 없는 낱말(and · the · of)을 빼고 낱말의 줄기로 견준다. 한글 · 가나 · 한자 글은 그대로다
  const lat = (t: unknown): { on: false } | { on: true; bag: Set<string> } => {
    const k = String(t || ''), letters = k.match(/\p{L}/gu) || [], roman = k.match(/[a-z]/gi) || [];
    if (letters.length < 8 || roman.length / letters.length < 0.5) return { on: false };
    const bag = new Set<string>();
    for (const x of w(k)) { if (/^[a-z]+$/.test(x)) { if (!enStop(x)) bag.add(enStems(x)[0] || x); } else bag.add(x); }
    return { on: true, bag };
  };
  const la = lat(a), lb = lat(b);
  if (la.on && lb.on) return la.bag.size >= 2 && lb.bag.size >= 2 ? min(la.bag, lb.bag) : min(w(a), w(b));
  const ga = grams(a), gb = grams(b);
  return Math.max(min(w(a), w(b)), ga.size >= 8 && gb.size >= 8 ? min(ga, gb) : 0);
}
/** 낱말 줄기로 견준 겹침 — 조사 · 어미만 다른 같은 말("잡고 · 잡은", "도겸이 · 도겸은")을 같은 말로 센다 (짧은 쪽 기준) */
export function stemOverlap(a: unknown, b: unknown): number {
  const bag = (t: unknown) => new Set(wordsOf(t).map(x => verbStems(x)[0] || enStems(x)[0] || looseStem(x)).filter(x => [...x].length >= 2 || /\p{Script=Han}/u.test(x)));
  const A = bag(a), B = bag(b);
  if (A.size < 3 || B.size < 3) return 0;
  let hit = 0;
  for (const x of A) if (B.has(x)) hit++;
  return hit / Math.min(A.size, B.size);
}
/** 글 겹침 · 줄기 겹침 중 높은 쪽 */
export const nearText = (a: unknown, b: unknown) => Math.max(overlap(a || '', b || ''), stemOverlap(a || '', b || ''));
export const calibrate = (c: number, floor: number) => c <= floor ? 0 : (c - floor) * (0.55 / (1 - floor));

export { parseLoose, parseLooseEx, repairTruncatedJson } from '../loose';   // 가벼운 곳(삽화 · 사진 · 일기)에서도 엔진 없이 쓰게 따로 뺐다
/** "6h", "2d", "3개월" 같은 압축 기간 표기를 일수로. 읽지 못하거나 0 이면 0 (100년 상한) */
const DUR_WORDS: [RegExp, string][] = [
  [/하루/g, '1일'], [/이틀/g, '2일'], [/사흘/g, '3일'], [/나흘/g, '4일'], [/닷새/g, '5일'], [/엿새/g, '6일'], [/이레/g, '7일'], [/여드레/g, '8일'], [/아흐레/g, '9일'], [/열흘/g, '10일'], [/보름/g, '15일'],
  [/반나절/g, '6시간'], [/한나절/g, '12시간'], [/반\s*년/g, '6개월'], [/반\s*달/g, '15일'],
  [/(^|[^가-힣])(한|두|세|석|네|넉|다섯|여섯|일곱|여덟|아홉|열)\s*(달|주|해|시간)/g, ''],
  [/\b(an?|one)\b/g, '1'], [/\b(two|couple of|a couple)\b/g, '2'], [/\b(three|a few|few|several)\b/g, '3'], [/\bfour\b/g, '4'], [/\bfive\b/g, '5'], [/\bsix\b/g, '6'], [/\bseven\b/g, '7'], [/\beight\b/g, '8'], [/\bnine\b/g, '9'], [/\bten\b/g, '10'], [/\bhalf\b/g, '0.5'],
];
const KO_NUM: Record<string, number> = { 한: 1, 두: 2, 세: 3, 석: 3, 네: 4, 넉: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const DUR_UNIT: [string, number][] = [['years|year|yrs|yr|y|년|해', 365], ['months|month|mos|mo|개월|달', 30], ['weeks|week|wks|wk|w|주일|주', 7], ['days|day|d|일', 1], ['hours|hour|hrs|hr|h|시간', 1 / 24], ['minutes|minute|mins|min|m|분', 1 / 1440], ['seconds|second|secs|sec|s|초', 1 / 86400]];
const DUR_RX = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT.map(u => u[0]).join('|')})(?![a-z])`, 'gi');
/** "6h", "2d", "3개월", "2 months", "1d 12h", "두 달", "a week" 같은 기간 표기를 일수로 (여러 마디는 더한다). 읽지 못하거나 0 이면 0 (100년 상한) */
export function parseDurationDays(raw: unknown): number {
  let t = String(raw ?? '').trim().toLowerCase(); if (!t || /^(0|null|none|no|n\/a|없음)$/.test(t)) return 0;
  for (const [rx, to] of DUR_WORDS) t = to ? t.replace(rx, to) : t.replace(rx, (_m, pre: string, n: string, u: string) => `${pre}${KO_NUM[n]}${u}`);
  let days = 0; DUR_RX.lastIndex = 0;
  for (const m of t.matchAll(DUR_RX)) { const n = parseFloat(m[1]), u = DUR_UNIT.find(x => x[0].split('|').includes(m[2].toLowerCase())); if (u && Number.isFinite(n) && n > 0) days += n * u[1]; }
  return Math.min(days, 36500);
}
export const toDays = parseDurationDays;
export const fmtDays: (d: number) => string = d => d >= 365 ? `${(d / 365).toFixed(1)}년` : d >= 30 ? `${Math.round(d / 30)}개월` : d >= 1 ? `${Math.round(d)}일` : d > 0 ? `${Math.max(1, Math.round(d * 24))}시간` : '0';
export const ago: (d: number) => string = d => d < 1 ? `${Math.max(1, Math.round(d * 24))}h` : d < 14 ? `${Math.round(d)}d` : d < 60 ? `${Math.round(d / 7)}w` : d < 730 ? `${Math.round(d / 30)}mo` : `${Math.round(d / 365)}y`;
/** 문서를 문단 경계 기준 ~700자 대목으로 나눈다 */
export function chunkDossier(text: unknown): string[] {
  const out = []; let buf = '';
  for (const p of String(text || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean)) {
    if (buf && buf.length + p.length > DOSSIER_CHUNK) { out.push(buf); buf = p; } else buf = buf ? `${buf}\n${p}` : p;
    while (buf.length > DOSSIER_CHUNK * 2) { out.push(buf.slice(0, DOSSIER_CHUNK * 2)); buf = buf.slice(DOSSIER_CHUNK * 2); }
  }
  if (buf) out.push(buf);
  return out.slice(0, 600);
}
export const dcache = new Map<string, Float32Array>();
export const dvec = (id: string, i: number, text: string): Float32Array => { const k = `${id}:${i}:${text.length}`; if (!dcache.has(k)) { if (dcache.size > 4000) dcache.clear(); dcache.set(k, vec(text)); } return dcache.get(k)!; };
/** 장부 글을 구역별로 나눠 토큰 수를 센다 */
export function packetSections(text: unknown): { name: string; tokens: number }[] {
  const out = []; let cur = { name: tr('memoria.overview.sec.intro'), text: '' };
  for (const line of String(text).split('\n')) {
    if (/^<\/?memoria_/.test(line)) continue;
    if (line.startsWith('## ')) { out.push(cur); cur = { name: line.slice(3).split(' (')[0].split(' —')[0], text: '' }; }
    cur.text += line + '\n';
  }
  out.push(cur);
  return out.filter(s => s.text.trim()).map(s => ({ name: s.name, tokens: tokens(s.text) }));
}

// 옛 명칭(저장된 서고 · 모델 출력)을 지금 명칭으로
export const LEGACY_KIND_MAP: Record<string, string> = { condition: 'goal', item_state: 'item', location: 'place', subjective: 'impression', subjective_memory: 'impression' };
export const LEGACY_LOCK_MAP: Record<string, string> = { do_not_resolve: 'keep_unresolved', secret_boundary: 'keep_secret', speaker_boundary: 'knowledge_gap', consent_boundary: 'consent', world_constraint: 'world_limit', open_thread: 'loose_end' };
export const LEGACY_VIS_MAP: Record<string, string> = { owner_private: 'private' };
export const normKind: Norm = k => Object.hasOwn(KINDS, k as string ?? '') ? k as string : (LEGACY_KIND_MAP[k as string] || 'fact'), normLockKind: Norm = k => Object.hasOwn(LOCKS, k as string ?? '') ? k as string : (LEGACY_LOCK_MAP[k as string] || 'loose_end'), normVisibility: Norm = v => Object.hasOwn(VIS, v as string ?? '') ? v as string : (LEGACY_VIS_MAP[v as string] || 'public');
export const pledgeId: (mem: Pick<Mem, 'pledges'>) => string = mem => 'p' + (mem.pledges.reduce((a, x) => Math.max(a, +String(x.id).replace(/\D/g, '') || 0), 0) + 1);
/**
 * 설정 · 상태 한 줄 넣기. 같은 값이면 재확인(턴만 옮기고 이전 값 이력은 둔다), 값이 바뀌면 바뀌기 직전 값을 한 단계 남긴다.
 * msgId = 이 값을 적은 답변, reMsgId = 그 뒤 같은 값을 재확인만 한 답변, createdTurn = 처음 생긴 턴 (스와이프 한 번에 오래 지켜 온 줄이 사라지지 않게)
 */
export function upsertRow<V extends { value: string }>(rows: HistRow[], idx: number, rec: V, turn: number, msgId?: string): void {
  if (idx < 0) { rows.push({ id: uid(), ...rec, turn, createdTurn: turn, vt: turn, prev: null, prevTurn: null, msgId }); return; }
  const cur = rows[idx], createdTurn = cur.createdTurn ?? cur.turn;
  if ((cur.turn || 0) > turn) return;   // 최신성 보호: 옛 턴 재기록이 새 사실을 덮지 못한다
  if (cur.value === rec.value) { cur.turn = turn; cur.createdTurn = createdTurn; if (msgId && cur.msgId !== msgId) cur.reMsgId = msgId; delete (cur as HistRow & { expired?: number | null }).expired; return; }   // 다시 적혔다는 것은 아직 살아 있는 상태라는 뜻 — "지나간 상태" 표시를 걷는다
  if (msgId ? cur.msgId === msgId : (cur.turn || 0) === turn) { rows[idx] = { id: cur.id, ...rec, turn, createdTurn, vt: turn, prev: cur.prev ?? null, prevTurn: cur.prevTurn ?? null, prevMsgId: cur.prevMsgId || '', msgId }; return; }   // 같은 턴 안의 중복 — 값만 갱신
  rows[idx] = { id: cur.id, ...rec, turn, createdTurn, vt: turn, prev: cur.value, prevTurn: cur.turn, prevMsgId: cur.reMsgId || cur.msgId || '', msgId };
}
/** 이 답변이 적은 줄을 지우되, 이전 값이 있으면 그 값으로 되돌린다. 재확인만 한 줄은 재확인 이전으로 (직접 적은 줄은 건드리지 않는다) */
export const rollbackOrDrop = <R extends HistRow>(rows: R[], msgId?: string): R[] => rows.flatMap<R>(r => {
  if (r.manual || !msgId) return [r];
  if (r.reMsgId === msgId) return [{ ...r, turn: r.createdTurn ?? r.turn, reMsgId: '' }];
  if (r.msgId !== msgId) return [r];
  if (r.reMsgId) return [{ ...r, msgId: r.reMsgId, reMsgId: '' }];   // 뒤 턴이 같은 값을 다시 확인했다 — 그 턴의 기록으로 남는다
  if (r.prev != null) return [{ ...r, value: r.prev, turn: r.prevTurn ?? 0, msgId: r.prevMsgId || '', prev: null, prevTurn: null, prevMsgId: '' }];
  return [];
});
export const statusCache = new WeakMap<Msg, { text: string; key: string; bars: StatusBars }>();
export const updateTimers = new Map<string, ReturnType<typeof setTimeout>>();   // 다른 기능이 고친 메시지 — 연달아 오는 갱신을 한 번으로 모으는 타이머
export const BUNDLE_SKIP: string[] = ['embed', 'prompt', 'perspective'];   // 설정 세트에 담지 않는 것 가운데 여기서 이름이 바뀐 키
export const activityLog = createActivityLog(120);
// 답변 생성 중에는 사서 · 요약 호출을 시작하지 않는다 (설정 yieldToChat)
export const CHAT_IDLE_MAX_WAIT_MS = 180000;
on<{ quietPrompt?: unknown; type?: unknown } | undefined>('generate:start', x => { if (x?.quietPrompt) G.lastQuietPrompt = { text: String(x.quietPrompt), at: Date.now() }; if (x?.type === 'impersonate' || x?.type === 'quiet') return; G.chatGenerating = true; G.chatGeneratingSince = Date.now(); G.lastGenerationType = String(x?.type || ''); });
on('generate:end', () => { G.chatGenerating = false; G.chatGeneratingSince = 0; });

export const overrides = new Map<string, string>();   // chatId → 다음 답변 한 번에만 실을 장부
export const audits = new Map<string, Audit>();      // chatId → 직전에 실린 회상 기억 (답변에 반영됐는지 채점)
/** 최근 답변들에 실린 회상 이력 — 대화별, 메모리에만 둔다 (새로 고치면 처음부터: 깎임은 며칠 가는 사실이 아니다) */
export const recallRuns = new Map<string, RecallRun[]>();
/** chatId → 다시 기록할 답변 id (기록에 든 내 말 · 묶음 속 답장이 고쳐지거나 지워져 걷어낸 턴 — 다음 기록 때 새 내용으로 다시 적는다) */
export const redoTurns = new Map<string, Set<string>>();
/** 이야기가 흘러가면 더는 맞지 않게 될 수 있는 종류 — 일어난 일(event) · 속마음(impression)은 지나가도 사실이다 */
/** 지금 시간선이 시작된 턴 자리 — 이야기가 과거로 되돌아간 마지막 턴 (없으면 0). before: 그 자리보다 앞의 되감기만 본다 (다시 기록하는 턴 자신은 빼고) */
export function timelineStart(turns: { rewind?: boolean }[] | null | undefined, before = Infinity): number {
  let m = 0; (turns || []).forEach((t, i) => { if (t?.rewind && i < before && i > m) m = i; }); return m;
}
/** 지금 시간선에서 흐른 날 — 마지막으로 되돌아간 턴부터 센다 (되돌아간 적이 없으면 처음부터) */
export function clockTotal(turns: { rewind?: boolean; days?: number }[] | null | undefined): number {
  const from = timelineStart(turns); return (turns || []).reduce((a, t, i) => a + (i >= from ? (Number(t?.days) || 0) : 0), 0);
}
/**
 * 사서가 쓴 "지금이 언제" 한 줄 속 날짜를 서고가 센 날짜에 맞춘다 ("late night of day 1" → "late night of day 8").
 * 사서가 날을 잘못 세거나, 빠진 앞 턴을 나중에 기록해 날이 밀리면 장부에 두 날짜가 함께 실린다. 날짜 말이 없으면 그대로 둔다
 */
export function alignNowDay(note: string | null | undefined, day: number): string {
  if (!note || !(day >= 1)) return note || '';
  return String(note)
    .replace(/\b(day\s*)(\d{1,5})\b/gi, (m, w, n) => (Number(n) === day ? m : `${w}${day}`))
    .replace(/(\d{1,5})(\s*(?:일째|일차|日目))/g, (m, n, w) => (Number(n) === day ? m : `${day}${w}`))
    .replace(/(第)(\d{1,5})(\s*[天日])/g, (m, a, n, w) => (Number(n) === day ? m : `${a}${day}${w}`));
}
export const STANDING_KINDS = new Set(['fact', 'preference', 'promise', 'goal', 'item', 'place', 'relationship']);
/** 합쳐져 사라진 기억을 가리키던 고리를 남은 기억으로 옮긴다. gone: 사라진 id → 남은 id */
export function relinkMemories(mem: Pick<Mem, 'memories'>, gone: Map<string, string>): void {
  if (!gone.size) return;
  for (const m of mem.memories) {
    if (!m.links?.length || !m.links.some(id => gone.has(id))) continue;
    m.links = [...new Set(m.links.map(id => gone.get(id) || id))].filter(id => id !== m.id);
    if (!m.links.length) delete m.links;
  }
}
/** 한 기억(a)이 들고 있던 것을 남는 기억(keep)에 잇는다 — 낱말 · 고리 · 아는 사람 · 인용 (출처는 답변 id 하나라 잇지 않는다) */
export function absorbMemory(keep: MemItem, a: MemItem): void {
  keep.entities = [...new Set([...(keep.entities || []), ...(a.entities || [])])].slice(0, 8);
  keep.tags = [...new Set([...(keep.tags || []), ...(a.tags || [])])].slice(0, 8);
  keep.hints = [...new Set([...(keep.hints || []), ...(a.hints || [])])].slice(0, 12);
  keep.importance = Math.max(keep.importance ?? 0, a.importance ?? 0);
  const uni = (x: string[] | undefined, y: string[] | undefined, n: number) => { const v = [...new Set([...(x || []), ...(y || [])])].slice(0, n); return v.length ? v : undefined; };
  for (const [k, n] of [['cues', 12], ['links', 8], ['knowers', 6], ['unaware', 6], ['keepFrom', 6], ['guessers', 4]] as const) { const v = uni(keep[k], a[k], n); if (v) keep[k] = v; }
  if (keep.links) keep.links = keep.links.filter(id => id !== keep.id && id !== a.id);
  if (a.lasting) keep.lasting = true;
  if (a.star) keep.star = true;
  if (!keep.aspect && a.aspect) keep.aspect = a.aspect;
  if (!keep.quote && a.quote) keep.quote = a.quote;
}
/**
 * 연대기보다 앞 구간에 묶음 요약으로 남은 것을 연대기 칸으로 옮긴다 (모델을 부르지 않는다 · 글은 그대로).
 * 뒤 구간이 먼저 연대기가 되면 그 앞의 묶음은 묶음 칸에 눌러앉아 개수 상한만 채우고, 정리 때마다 다시 물어보게 된다.
 * 옮긴 것끼리 같은 사건이면 연대기 정리 · 옛 이야기 접기가 나중에 합친다. 반환: 옮긴 개수
 */
export function settleStrandedChunks(mem: Pick<Mem, 'chunks' | 'arcs'>): number {
  const chunks = mem.chunks || [], local = (mem.arcs || []).filter(a => !a.carried);
  if (!chunks.length || !local.length) return 0;
  const arcEnd = local.reduce((mx, a) => Math.max(mx, a.to ?? 0), 0);
  const moving = chunks.filter(c => (c.to ?? 0) < arcEnd && String(c.text || '').trim());
  if (!moving.length) return 0;
  for (const c of moving) mem.arcs.push({ id: c.id || 'a' + uid(), from: c.from, to: c.to, text: c.text, ...(c.av ? { av: c.av, ...(c.avm ? { avm: c.avm } : {}) } : {}), src: [{ from: c.from, to: c.to, text: c.text }] });
  mem.chunks = chunks.filter(c => !moving.includes(c));
  // 이어받은 이야기는 맨 앞 그대로, 나머지는 턴 차례로
  mem.arcs.sort((a, b) => (b.carried ? 1 : 0) - (a.carried ? 1 : 0) || (a.carried ? 0 : (a.from || 0) - (b.from || 0)));
  return moving.length;
}
/** 인물 카드에 그 이름(또는 별칭)이 있는가 */
export function knownName(mem: Pick<Mem, 'cast'> | null | undefined, name: unknown): boolean {
  const k = ekey(name);
  return !!k && (mem?.cast || []).some(c => ekey(c.name) === k || (c.aka || []).some(a => ekey(a) === k));
}
/**
 * 이름 칸 끝에 딸려 온 괄호 설명을 뗀다 — "Suiren (unconscious)" → "Suiren".
 * 그 표기 그대로 카드에 있으면 두고, 괄호 앞이 아는 이름이거나 괄호 안이 풀어 쓴 말(띄어쓰기)일 때만 뗀다 ("X (clone)" 같은 딴 개체는 그대로)
 */
/** 괄호가 같은 이름의 딴 개체를 가리키는 말 — "X (clone)", "X (과거)", "X (환영)"은 X가 아니다 */
const OTHER_SELF_RX = /clone|copy|double|doppel|past|younger|older|child|kid|future|illusion|phantom|ghost|spirit|fake|impostor|imposter|reflection|shadow|avatar|puppet|dream|vision|memory|robot|android|replica|version|alt\b|other self|복제|클론|분신|본체|과거|미래|어린|어릴|젊은|늙은|환영|환상|환각|유령|혼령|가짜|그림자|꿈|기억 속|인형|아바타|복제체|过去|幼年|分身|幻影|幽灵|過去|分身|幻/i;
export function withoutNote(mem: Pick<Mem, 'cast'> | null | undefined, name: string): string {
  const m = /^(.*?\S)\s*[(（\[]([^()（）\[\]]*)[)）\]]?\s*$/.exec(name);
  if (!m || !/[(（\[]/.test(name) || knownName(mem, name) || OTHER_SELF_RX.test(m[2])) return name;
  return knownName(mem, m[1]) || /\s/.test(m[2].trim()) ? m[1] : name;
}
/**
 * 서고 v2.31.53: 연대기 사이에 끼어 묶음 칸에 눌러앉은 요약을 연대기 칸으로 (호출 없음 · 한 번).
 * 별칭 칸의 "-" · "없음", 같은 말이 두 번 붙은 시각("정오 직후 정오 직후")도 같이 걷는다
 */
export function settleSummaryShelves(mem: Mem): void {
  if ((mem.sumRev || 0) >= 1) return;
  try {
    settleStrandedChunks(mem);
    for (const c of mem.cast || []) for (const k of ['aka', 'aliases'] as const) { const v = c[k]; if (Array.isArray(v) && v.some(a => !looksLikeAlias(a))) c[k] = v.filter(looksLikeAlias); }
    for (const t of mem.turns || []) if (t.when && / /.test(t.when)) t.when = String(t.when).replace(/(?<![^\s])((?=\S*[^\d\s])\S{2,}(?: \S+){0,3}) \1(?![^\s])/g, '$1');
  } catch (e) { console.warn('[장기기억] 요약 칸 정리 실패', e); }
  mem.sumRev = 1;
}
/**
 * 서고 v2.31.63 · v2.31.64: 옛 기록 손질 (호출 없음 · 한 번씩).
 * - 비공개 · 비밀로 적힌 일을 공개 턴 기록(episode_raw)이 한 번 더 들고 있던 것을 끈다 (새 기록은 처음부터 안 만든다 — 그 전에 쌓인 것. 가려 둔 일이 회상으로 새던 것)
 * - 옛 편집창이 「특성:」 줄을 삼켜 별칭 칸에 남은 특성("laid-back, sharp …")을 걷는다 — 본문에 "sharp"만 나와도 그 인물이 장면에 있는 것으로 읽혔다
 * - 다른 요약을 사이에 품은 채 합쳐진 연대기를 열 때 바로 푼다 (예전엔 다음 기록 뒤에야 풀려, 그때까지 장부의 차례가 뒤집혀 있었다)
 */
export function tidyOldShelves(mem: Mem): void {
  if ((mem.sumRev || 0) < 3 && Array.isArray(mem.memories)) {
    try {
      const byTurn = new Map<unknown, MemItem[]>();
      for (const m of mem.memories) if (!m.disabled) { const arr = byTurn.get(m.turn) || []; arr.push(m); byTurn.set(m.turn, arr); }
      let off = 0;
      for (const rows of byTurn.values()) {
        const veiled = rows.filter(m => (m.visibility || 'public') !== 'public' && m.kind !== 'impression' && !(m.tags || []).includes('episode_raw'));
        if (!veiled.length) continue;
        for (const r of rows) {
          if (!(r.tags || []).includes('episode_raw') || (r.visibility || 'public') !== 'public' || r.pinned || r.manual) continue;
          if (veiled.some(v => nearText(r.summary || '', v.summary || '') >= 0.45)) { r.disabled = true; off++; }
        }
      }
      if (off) console.info(`[장기기억] 가려 둔 일이 든 턴 기록 ${off}개를 껐어요`);
    } catch (e) { console.warn('[장기기억] 턴 기록 정리 실패', e); }
    mem.sumRev = 3;
  }
  if ((mem.sumRev || 0) < 4) {
    try {
      for (const c of mem.cast || []) for (const k of ['aka', 'aliases'] as const) {
        const v = c[k] as unknown; if (!Array.isArray(v) || !Array.isArray(c.traits) || !v.length) continue;
        const tr = new Set(c.traits.map(t => String(t).trim().toLowerCase())), hit = (v as string[]).filter(a => tr.has(String(a).trim().toLowerCase()));
        const drop = hit.length >= 2 ? hit : hit.filter(a => /^[a-z][a-z \-]*$/.test(String(a).trim()));
        if (drop.length) (c as Record<string, unknown>)[k] = (v as string[]).filter(a => !drop.includes(a));
      }
      if (Array.isArray(mem.arcs)) {
        let splitAny = false;
        for (const { arc, pieces } of nestedArcSplits(mem.arcs, mem.chunks || [])) {
          mem.arcs = [...mem.arcs.filter(a => a !== arc), ...pieces.map(x => ({ id: 'a' + uid(), ...x, src: [{ ...x }] }))];
          if ((mem.arcCursor || 0) >= arc.from) mem.arcCursor = Math.max(0, arc.from - 1);
          splitAny = true;
        }
        // 푼 조각은 뒤에 붙으니 턴 차례로 다시 세운다 (이어받은 이야기는 맨 앞 그대로)
        if (splitAny) mem.arcs.sort((a, b) => (b.carried ? 1 : 0) - (a.carried ? 1 : 0) || (a.carried ? 0 : (a.from || 0) - (b.from || 0)));
      }
    } catch (e) { console.warn('[장기기억] 별칭 · 연대기 정리 실패', e); }
    mem.sumRev = 4;
  }
}
/** 요약이 닫은 서약의 풀린 경위 자리에 적는 글 (저장된 값이라 바꾸지 않는다) */
export const SETTLED_AT_SUMMARY = '요약 때 정리됨';
/* 같은 뜻의 특성 — "유약함"·"유약한", "체념"·"체념적", "다혈질"·"불같은 다혈질"처럼 끝만 다르거나 한쪽이 다른 쪽을 꾸민 것은 한 칸이다 (매 턴 장부에 실리므로 겹친 칸은 토큰만 먹는다).
   "관심"과 "무관심"처럼 낱말 중간에 걸린 것은 같은 것으로 보지 않는다 — 낱말 단위로만 견준다 */
const TRAIT_END = /(?:스러움|스러운|스럽다|스럽게|적인|하다|하고|있음|함|한|적|임)$/;
const traitWords = (t: unknown) => String(t ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => /[가-힣]$/.test(w) ? (w.length >= 3 ? w.replace(TRAIT_END, '') : w) : w.length > 4 ? w.replace(/(?:ness|s)$/, '') : w);
/** 두 특성이 같은 칸인가: 낱말 줄기가 같거나, 짧은 쪽의 낱말이 긴 쪽에 그대로 이어서 들어 있다 (짧은 쪽이 두 글자 이상일 때만) */
export function sameTrait(a: unknown, b: unknown): boolean {
  const x = traitWords(a), y = traitWords(b); if (!x.length || !y.length) return false;
  if (x.join(' ') === y.join(' ')) return true;
  if (turnedSense(a) !== turnedSense(b)) return false;   // "완전한 신뢰" ≠ "완전한 신뢰 붕괴"
  const [s, l, sRaw] = x.length <= y.length ? [x, y, a] : [y, x, b]; if (s.length === l.length || s.join('').length < 2) return false;
  // "강함" · "단호함" 같은 서술어 한 낱말은 남의 말을 꾸미는 쪽이라 긴 말 속에 들어 있어도 같은 칸이 아니다 ("강함" ≠ "자존심 강함")
  if (s.length === 1 && /(?:함|한|있음|없음|임|하다)$/.test(String(sRaw ?? '').trim())) return false;
  for (let i = 0; i + s.length <= l.length; i++) if (s.every((w, j) => l[i + j] === w)) return true;
  return false;
}
/** 특성 목록을 합친다: 겹치는 것은 한 칸으로 (꾸민 말이 붙은 쪽이 더 많은 것을 말하므로 그쪽을 남긴다 · 자리는 먼저 있던 곳). 앞에서부터 max 개 */
export function mergeTraits(base: readonly string[] | null | undefined, add: readonly string[] = [], max = 10): string[] {
  const out: string[] = [];
  for (const t of [...(base || []), ...add]) {
    const v = String(t ?? '').trim(); if (!v) continue;
    const i = out.findIndex(o => sameTrait(o, v));
    if (i < 0) out.push(v); else if (traitWords(v).length > traitWords(out[i]).length) out[i] = v;
  }
  return out.slice(0, max);
}
/** 특성 칸이 넘치면 처음 적힌 셋(바탕)과 가장 최근 것들을 남긴다 — 앞에서부터 자르면 초반 특성만 남아, 이야기가 드러낸 새 면이 들어올 자리가 없다 */
/** 특성을 아직 받을 카드인가 — 셋이 차기 전까지만 (다시 쓰기를 누른 카드는 새로 받는다). 잠근 · 치운 카드는 받지 않는다 */
export const TRAITS_SETTLED = 3, TRAITS_FIRST_MAX = 5;
export const wantsTraits = (card: { locked?: boolean; disabled?: boolean; reread?: boolean; traits?: string[] }): boolean => !card.locked && !card.disabled && (!!card.reread || (card.traits || []).length < TRAITS_SETTLED);
export function capTraits(list: string[], max = 10): string[] {
  return list.length <= max ? list : [...list.slice(0, 3), ...list.slice(-(max - 3))];
}
/* 사서가 인물 칸을 밀려 적을 때가 있다 (다른 이름 칸에 "특성: …", 나이 칸에 "직업: …", 달라진 점에 "남긴 말: …") — 그런 값은 받지 않는다 */
export const startsWithFieldLabel = (v: unknown) => /^\s*[^\s:：]{1,6}(?:\s[^\s:：]{1,4})?\s*[:：]/.test(String(v ?? ''));
/** 별칭 칸에 "없다"는 뜻으로 적힌 것 — 줄표 · 없음 · none · n/a · unknown */
const NO_ALIAS_RX = /^(?:[-–—―ー~.·?/\\\s]+|없음|없다|無し?|なし|无|無|none|n\/?a|null|nil|unknown|미상|불명)$/i;
export const looksLikeAlias = (v: unknown) => { const t = String(v ?? '').trim(); return !!t && t.length <= 30 && !/[:：]/.test(t) && !NO_ALIAS_RX.test(t); };
export const looksLikeAge = (v: unknown) => { const t = String(v ?? '').trim(); return !!t && t.length <= 24 && !/[:：]/.test(t); };
export const lasts = new Map<string, PacketResult>();       // chatId → 직전에 실제로 실린 장부
export const pendingEmbeds = new Map<string, Promise<boolean>>();     // 떠나 있는 질의 임베딩 호출 (같은 글을 두 번 부르지 않게)
export const queryEmbedCache = new Map<string, Float32Array>();   // 임베딩 모델 + 질의 글 → 벡터 (같은 입력으로 장부를 여러 번 지을 때 다시 부르지 않게. 늦게 도착한 것은 다음 턴에 쓰인다)
export const freezes = new Map<string, Freeze>();     // chatId → 얼려 둔 장부의 안정 구간 { chatId, key, level, opts, turn, entries, text, tokens }
export const preps = new Map<string, PrepResult>();       // chatId → 답변 전 준비(임베딩 왕복)에 걸린 시간 · 대기 상한에 걸렸는지
export const PACKET_HEADER = '<memoria_ledger>', PACKET_FOOTER = '</memoria_ledger>', NOW_HEADER = '<memoria_now>', NOW_FOOTER = '</memoria_now>';
export const STABLE_OPT_KEYS: (keyof StableOpts)[] = ['summaryLimit', 'ruleLimit', 'charLimit', 'extraLimit', 'compactArcs'];   // 가운데 연대기를 줄여 뜬 장부는 줄인 꼴 그대로 견준다

