// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/i18n";
export let getCurrentLocale = R.get(K, 'getCurrentLocale');
R.live(K, () => { getCurrentLocale = R.get(K, 'getCurrentLocale'); });
export function addLocaleData(...a) { return R.call(K, 'addLocaleData', a, this); }
export function applyLocale(...a) { return R.call(K, 'applyLocale', a, this); }
export function initLocales(...a) { return R.call(K, 'initLocales', a, this); }
export function t(...a) { return R.call(K, 't', a, this); }
export function translate(...a) { return R.call(K, 'translate', a, this); }
