// 삽화(씬북)가 쓰는 자료 꼴. 저장 꼴은 옛 것 그대로다
import type { Char, Chat, IllustPerson as Person, IllustScene as Scene, IllustGenConfig as GenConfig, IllustVersion as Version, IllustItem as Slot, IllustReview as Review, Msg, Swipe } from '../lib/types';
export type { IllustBox as Box, IllustEffect as Effect, IllustLetters as Letters, IllustPerson as Person, IllustScene as Scene, IllustRefUse as RefUse, IllustGenConfig as GenConfig, IllustReview as Review, IllustVersion as Version, IllustItem as Slot, IllustPlanRecord as PlanRecord, Msg, Swipe } from '../lib/types';

export interface Preset { name: string; config: GenConfig; /** 프리셋 폴더 이름 */ folder?: string; fav?: boolean }
export interface PresetFolder { name: string; fav?: boolean }
/** 저장한 지시문 (수동 분석 · 삽화 지시문 하나씩) */
export interface SavedPrompt { id: string; kind: 'analysis' | 'plan'; name: string; prompt: string; rules: string }
/** 지시문 세트: 수동 분석 + 삽화 지시문 (각 출력 규칙 포함) */
export interface PromptSet { name: string; analysisPrompt: string; analysisRulesText: string; planPrompt: string; planRulesText: string }
export interface HistoryEntry { time: number; reason: string; settings: IllustCfg }
export interface Profile { id: string; name?: string; condition?: string; appearance?: string; outfit?: string }
export interface LibPerson { id: string; name: string; appearance?: string; outfit?: string; negative?: string; player?: boolean; profiles?: Profile[]; /** 인물 폴더 이름 */ folder?: string }
export interface Visual { world?: string; direction?: string; playerMode?: string; library?: LibPerson[] }
export interface IllustCfg extends GenConfig {
  naiKey?: string; automatic: 'off' | 'review' | 'generate'; auto: boolean; mode: string; every: number; maxScenes: number;
  contextMessages: number; analysisMode: string; placement: string; displayWidth: number; compact: boolean;
  autoSize?: boolean; look?: string; leanPrompt?: boolean; frame: string; frameWide: string; frameInk: string;
  analysisPrompt?: string; planPrompt?: string; presets: Preset[]; history: HistoryEntry[]; characterVisuals: Record<string, Visual>;
  /** 갤러리에서만 뺀 그림 id */ galleryHide?: string[]; /** 장면 쓰기(분석) 답 길이: 0 = 자동 */ analysisTokens?: number;
  /** 그림 형식: single · cuts · manga · comic · webtoon */ pageFormat?: string; /** 페이지 칸 수 (0 = 자동) */ panelCount?: number; speechBubbles?: boolean;
  /** 말풍선 대사를 씬북이 직접 써넣기 (기본 true) */ bubbleLettering?: boolean; /** 말풍선 글꼴 id */ bubbleFont?: string; /** 직접 입력한 말풍선 글꼴 이름 */ bubbleFontName?: string;
  /** 웹툰 컷 놓는 자리: story · stack */ cutLayout?: string; /** 터치 화면의 그림 위 도구: tap · always */ imageTools?: string;
  /** 그림에 대사 자막 (화면에만) */ captions?: boolean; /** 갤러리 즐겨찾기 (그림 id) */ galleryFav?: string[];
  presetFolders?: PresetFolder[]; /** 마지막으로 적용한 프리셋 이름 (설정이 달라지면 반영할지 묻는다) */ appliedPreset?: string;
  /** 고쳐 쓴 출력 규칙 ('' = 기본 규칙) */ planRulesText?: string; analysisRulesText?: string; savedPrompts?: SavedPrompt[]; promptSets?: PromptSet[];
}
/** 그림 손보기: img2img(그림 전체) · infill(마스크의 흰 곳만). image · mask 는 그림 크기의 PNG (base64) */
export interface Edit { mode: 'img2img' | 'infill'; source: string; image: string; mask?: string; strength: number; noise: number }
export interface Job {
  id: string; chat: Chat; msg: Msg; sw: Swipe; scene: Scene; slot: string | null; config: GenConfig; automatic: boolean;
  label: string; state: 'waiting' | 'running' | 'done' | 'failed' | 'uncertain' | 'cancelled'; phase?: string; error?: string; seen?: boolean; ts: number; preset?: string;
  /** 그림 손보기 */ edit?: Edit; /** 그림이 도착했지만 대화 화면에는 아직 안 그려졌다 */ landed?: boolean;
}
/** 보관함(assets)의 그림 기록 */
export interface Asset {
  id: string; owner: string; kind: string; name?: string; data: string; ts?: number; title?: string; prompt?: string;
  scene?: Scene; config?: GenConfig | null; seed?: number | null; review?: Review; width?: number; height?: number; /** 그릴 때 쓴 그림체 프리셋 */ preset?: string;
}
export interface FrameRec { id: string; owner: string; kind: string; name: string; data: string; width: number; height: number; window: number[]; mask: string; ts?: number }
export interface Conn { id: string; name: string; model?: string }
export interface Persona { id: string; name: string; visual?: { appearance?: string; outfit?: string; negative?: string } }
export type Card = (Char | Persona) & { visual?: { appearance?: string; outfit?: string; negative?: string } };
export interface Composed { base: string; full: string; negative: string; coords: boolean; looks: { name: string; caption: string; negative: string; x: number; y: number }[]; scene: Scene; source: Scene; config?: Partial<GenConfig> }
export interface PlanRead { found: boolean; scenes: Scene[]; raw: string; error?: string; repairs?: string[]; warnings?: string[]; asked?: boolean }
export interface RefSupport { vibe: boolean; precise: number; total: number; outfit: boolean; fidelity: boolean; strengthMax: number; bucket: boolean }
export interface ModelInfo { label: string; family: number; characters: number; references: RefSupport; quality: string }
export type { Char, Chat };

// ── 삽화 엔진(src/lib/illust.ts 의 Illust)을 이 묶음이 보는 꼴 ──
export interface EnqueueOpts { manual?: boolean; config?: GenConfig | null; slot?: string | null; exact?: boolean; edit?: Edit }
export interface AnalyzeOpts { existing?: Scene[] | null; direction?: string; scope?: string; manual?: boolean; /** 이 답변만 다른 그림 형식으로 */ format?: string }
export interface IllustApi {
  cfg(): IllustCfg;
  saveCfg(patch: Partial<IllustCfg>, o?: { reason?: string; force?: boolean }): IllustCfg;
  data(id: string): string;
  url(id: string): string;
  /** 막 그려 도착한 그림인가 (파일이 풀릴 때까지 그리는 중 모습을 둔다) */
  fresh(id: string): boolean;
  /** 목록용 작은 그림 주소 (없으면 '' 를 주고 만들러 간다 — onPic 으로 알린다) */
  thumb(id: string): string;
  thumbHold(id: string): () => void;
  /** 그림이 읽히면 부른다 → 끊는 함수 */
  onPic(f: () => void): () => void;
  dataOf(id: string): Promise<string>;
  remember(rec: { id: string; data: string }): void;
  markFresh(id: string): void;
  load(chatId: string): Promise<void>;
  validate<T extends GenConfig>(c: T): T;
  genConfig(over?: Partial<GenConfig> | null): GenConfig;
  enqueue(chat: Chat, msg: Msg, scene: Scene, onDone: (err?: Error | null) => unknown, opts?: EnqueueOpts): void;
  planning(sw: object): boolean; planStart(sw: object): void; planEnd(sw: object): void;
  queue(): Job[]; queuePaused(): boolean; queueRunning(): boolean; usage(): number; cooldown(): number;
  toggleQueue(): void; cancelWaiting(pred?: (j: Job) => boolean | undefined): number;
  slot(it: Slot): Slot & { versions: Version[]; sel: number }; select(it: Slot, n: number): Slot; insert(sw: Swipe, rec: Asset): Slot; remove(id: string): Promise<void>;
  analyze(chat: Chat, msgs: Msg[], msg: Msg, signal: AbortSignal | null, o?: AnalyzeOpts): Promise<Scene[]>;
  compileScene(chat: Chat, scene: Scene): Scene;
  compileCharacter(x: { name?: string; id?: string }, lib: LibPerson[], mode?: string): Person | null;
  compose(chat: Chat, scene: Scene, cfg?: GenConfig): Composed;
  readPlan(text: string): PlanRead; takePlan(): PlanRead | null;
  blocks(text: string): { index: number; content: string }[]; strip(text: string): string;
  review(id: string, scene: Scene | undefined, chat?: Chat | null): Promise<Review>;
  library(chat?: Chat | null): LibPerson[];
  /** AI 가 카드를 읽어 외형 태그 · 기본 복장을 쓴다 (AI 요청 1회) */
  cardLooks(id: string, chat?: Chat | null): Promise<{ appearance: string; outfit: string }>;
  visualKey(chat?: Chat | null): string | null; hasVisual(chat: Chat | null | undefined, where: string): boolean; visualScope(chat?: Chat | null): string;
  visual(chat?: Chat | null, where?: string | null): Visual;
  saveVisual(chat: Chat | null | undefined, where: string, value: Visual): Promise<void>;
  resetVisual(chat: Chat | null | undefined, where: string): Promise<void>;
  account(): Promise<{ active: boolean; tier?: number | null; anlas: number | null }>;
  analysisRules(): string; outputRules(): string;
  /** 이 설정과 그림체가 같은 저장 프리셋 · 지금 적용 중인 프리셋 · 그림 설정에 프리셋 그림체만 얹기 */
  analysisTokens(c?: Partial<IllustCfg>): number;
  presetOf(config?: Partial<GenConfig> | null): Preset | null; activePreset(): Preset | null; withPreset<T extends GenConfig>(config: T, preset: Preset): T;
}
