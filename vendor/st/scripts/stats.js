// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/stats";
export let charStats = R.get(K, 'charStats');
R.live(K, () => { charStats = R.get(K, 'charStats'); });
export function characterStatsHandler(...a) { return R.call(K, 'characterStatsHandler', a, this); }
export function getStats(...a) { return R.call(K, 'getStats', a, this); }
export function initStats(...a) { return R.call(K, 'initStats', a, this); }
export function statMesProcess(...a) { return R.call(K, 'statMesProcess', a, this); }
export function userStatsHandler(...a) { return R.call(K, 'userStatsHandler', a, this); }
