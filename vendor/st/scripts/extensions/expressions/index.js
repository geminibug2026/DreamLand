// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/extensions/expressions/index";
export let MODULE_NAME = R.get(K, 'MODULE_NAME'),
  lastExpression = R.get(K, 'lastExpression');
R.live(K, () => { MODULE_NAME = R.get(K, 'MODULE_NAME'); lastExpression = R.get(K, 'lastExpression'); });
export function getExpressionLabel(...a) { return R.call(K, 'getExpressionLabel', a, this); }
export function getExpressionsList(...a) { return R.call(K, 'getExpressionsList', a, this); }
export function init(...a) { return R.call(K, 'init', a, this); }
export function sendExpressionCall(...a) { return R.call(K, 'sendExpressionCall', a, this); }
export function visualNovelUpdateLayers(...a) { return R.call(K, 'visualNovelUpdateLayers', a, this); }
