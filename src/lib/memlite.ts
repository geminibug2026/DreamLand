// 대화 화면 · 답변 처리가 쓰는 장기기억 입구. 엔진(src/memoria/engine, 수백 KB)은 처음 쓸 때 받는다 — 켤 때 첫 화면을 막지 않게.
// get 은 엔진이 아직 없으면 undefined (엔진이 서고를 읽기 전과 같다). 대화를 열 때 load 가 엔진과 서고를 함께 받는다
import type { Mem } from '../memoria/types';
type Eng = typeof import('../memoria/engine');
let eng: Eng | null = null, wait: Promise<Eng> | null = null;
/** 엔진을 받아 둔다 (한 번) */
export const memEngine = (): Promise<Eng> => wait ||= import('../memoria/engine').then(m => (eng = m), e => { wait = null; throw e; });
/** 이미 받아 둔 엔진 (없으면 null) */
export const memNow = () => eng;
export const Memory = {
  get: (id: string): Mem | undefined => eng?.Memory.get(id) ?? undefined,
  load: async (id: string) => (await memEngine()).Memory.load(id),
  add: async (...a: Parameters<Eng['Memory']['add']>) => (await memEngine()).Memory.add(...a),
};
export const Auditor = {
  recordSoon: async (...a: Parameters<Eng['Auditor']['recordSoon']>) => (await memEngine()).Auditor.recordSoon(...a),
};
