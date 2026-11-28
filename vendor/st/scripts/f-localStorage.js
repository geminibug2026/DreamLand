// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/f-localStorage";
export function CheckLocal(...a) { return R.call(K, 'CheckLocal', a, this); }
export function ClearLocal(...a) { return R.call(K, 'ClearLocal', a, this); }
export function LoadLocal(...a) { return R.call(K, 'LoadLocal', a, this); }
export function LoadLocalBool(...a) { return R.call(K, 'LoadLocalBool', a, this); }
export function SaveLocal(...a) { return R.call(K, 'SaveLocal', a, this); }
