// 장기기억 — 환경에 맞추기: 이 대화의 글 길이와 컨텍스트 크기로 기억 예산 · 원문으로 둘 메시지 수를 고른다 (모델 호출 없음 · 값만 계산)
// 기억이 먼저 자리를 잡고, 남는 자리를 최근 원문에 나눈다. 글이 길수록 원문을 줄이고 기억은 줄이지 않는다.
export const FIT_KEYS = ['tokenBudget', 'keepTurns', 'hideUnit', 'preserveRecent'] as const;
export type FitKey = typeof FIT_KEYS[number];
export type FitValues = Record<FitKey, number>;
const FIXED = 10000, MIN_PAIRS = 4, SNUG_PAIRS = 6, MAX_PAIRS = 30;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export function median(xs: number[]): number {
  const v = xs.filter(x => Number.isFinite(x) && x > 0).sort((a, b) => a - b); if (!v.length) return 0;
  const mid = v.length >> 1; return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2);
}
export interface FitInput { maxContext?: number; maxResponse?: number; userTokens?: number; replyTokens?: number; injected?: number; current?: Partial<Record<FitKey, unknown>> }
export interface FitPlan { values: FitValues; pairs: number; level: 'ok' | 'snug' | 'short'; room: number }
export function fitPlan({ maxContext = 0, maxResponse = 0, userTokens = 0, replyTokens = 0, injected = 0, current = {} }: FitInput = {}): FitPlan | null {
  if (!(maxContext >= 4000) || !(replyTokens > 0)) return null;
  const pair = Math.max(1, userTokens) + replyTokens;
  const hi = Math.min(30000, Math.floor(maxContext * 0.3 / 1000) * 1000), lo = Math.min(10000, hi);   // 기억 예산: 컨텍스트의 30% · 3만을 넘지 않게
  const base = injected > 0 ? Math.ceil(injected * 1.3 / 2000) * 2000 : Number(current.tokenBudget) || 20000;
  const tokenBudget = clamp(base, lo, hi);
  const room = maxContext - tokenBudget - Math.max(maxResponse, replyTokens) - FIXED, exact = Math.max(0, room) / pair;
  const pairs = clamp(Math.round(exact), MIN_PAIRS, MAX_PAIRS), keepTurns = pairs * 2;
  const values = { tokenBudget, keepTurns, hideUnit: Math.max(10, Math.round(keepTurns / 2)), preserveRecent: clamp(Math.round(Number(current.preserveRecent) || 6), 1, keepTurns) };
  return { values, pairs, level: exact < MIN_PAIRS - 0.5 ? 'short' : exact < SNUG_PAIRS - 0.5 ? 'snug' : 'ok', room: Math.max(0, room) };
}
/** 바뀌는 값만 */
export function fitChanges(current: Partial<Record<FitKey, unknown>>, values: FitValues): { key: FitKey; from: number; to: number }[] {
  return FIT_KEYS.filter(k => values[k] != null && Number(current[k]) !== values[k]).map(k => ({ key: k, from: Number(current[k]), to: values[k] }));
}
