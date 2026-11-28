// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/macros";
export let MacrosParser = R.get(K, 'MacrosParser');
R.live(K, () => { MacrosParser = R.get(K, 'MacrosParser'); });
export function evaluateMacros(...a) { return R.call(K, 'evaluateMacros', a, this); }
export function getLastMessageId(...a) { return R.call(K, 'getLastMessageId', a, this); }
export function initMacros(...a) { return R.call(K, 'initMacros', a, this); }
