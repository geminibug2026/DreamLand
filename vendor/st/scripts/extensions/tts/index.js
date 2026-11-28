// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/extensions/tts/index";
export function getCharacters(...a) { return R.call(K, 'getCharacters', a, this); }
export function getPreviewString(...a) { return R.call(K, 'getPreviewString', a, this); }
export function init(...a) { return R.call(K, 'init', a, this); }
export function initVoiceMap(...a) { return R.call(K, 'initVoiceMap', a, this); }
export function registerTtsProvider(...a) { return R.call(K, 'registerTtsProvider', a, this); }
export function sanitizeId(...a) { return R.call(K, 'sanitizeId', a, this); }
export function saveTtsProviderSettings(...a) { return R.call(K, 'saveTtsProviderSettings', a, this); }
