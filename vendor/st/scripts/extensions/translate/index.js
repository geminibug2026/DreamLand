// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/extensions/translate/index";
export let autoModeOptions = R.get(K, 'autoModeOptions');
R.live(K, () => { autoModeOptions = R.get(K, 'autoModeOptions'); });
export function init(...a) { return R.call(K, 'init', a, this); }
export function translate(...a) { return R.call(K, 'translate', a, this); }
