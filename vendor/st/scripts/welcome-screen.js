// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/welcome-screen";
export function assignCharacterAsAssistant(...a) { return R.call(K, 'assignCharacterAsAssistant', a, this); }
export function getPermanentAssistantAvatar(...a) { return R.call(K, 'getPermanentAssistantAvatar', a, this); }
export function initWelcomeScreen(...a) { return R.call(K, 'initWelcomeScreen', a, this); }
export function openPermanentAssistantCard(...a) { return R.call(K, 'openPermanentAssistantCard', a, this); }
export function openPermanentAssistantChat(...a) { return R.call(K, 'openPermanentAssistantChat', a, this); }
export function openWelcomeScreen(...a) { return R.call(K, 'openWelcomeScreen', a, this); }
