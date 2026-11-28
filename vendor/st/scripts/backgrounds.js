// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/backgrounds";
export let background_settings = R.get(K, 'background_settings');
R.live(K, () => { background_settings = R.get(K, 'background_settings'); });
export function getActiveBackgroundTab(...a) { return R.call(K, 'getActiveBackgroundTab', a, this); }
export function getBackgroundPath(...a) { return R.call(K, 'getBackgroundPath', a, this); }
export function getBackgrounds(...a) { return R.call(K, 'getBackgrounds', a, this); }
export function initBackgrounds(...a) { return R.call(K, 'initBackgrounds', a, this); }
export function isCustomBackgroundUrl(...a) { return R.call(K, 'isCustomBackgroundUrl', a, this); }
export function loadBackgroundSettings(...a) { return R.call(K, 'loadBackgroundSettings', a, this); }
