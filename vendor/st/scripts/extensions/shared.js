// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/extensions/shared";
export let ConnectionManagerRequestService = R.get(K, 'ConnectionManagerRequestService');
R.live(K, () => { ConnectionManagerRequestService = R.get(K, 'ConnectionManagerRequestService'); });
export function countWebLlmTokens(...a) { return R.call(K, 'countWebLlmTokens', a, this); }
export function generateWebLlmChatPrompt(...a) { return R.call(K, 'generateWebLlmChatPrompt', a, this); }
export function getMultimodalCaption(...a) { return R.call(K, 'getMultimodalCaption', a, this); }
export function getWebLlmContextSize(...a) { return R.call(K, 'getWebLlmContextSize', a, this); }
export function isWebLlmSupported(...a) { return R.call(K, 'isWebLlmSupported', a, this); }
