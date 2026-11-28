// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/RossAscends-mods";
export let autoFitSendTextAreaDebounced = R.get(K, 'autoFitSendTextAreaDebounced');
R.live(K, () => { autoFitSendTextAreaDebounced = R.get(K, 'autoFitSendTextAreaDebounced'); });
export function RA_CountCharTokens(...a) { return R.call(K, 'RA_CountCharTokens', a, this); }
export function dragElement(...a) { return R.call(K, 'dragElement', a, this); }
export function favsToHotswap(...a) { return R.call(K, 'favsToHotswap', a, this); }
export function getMessageTimeStamp(...a) { return R.call(K, 'getMessageTimeStamp', a, this); }
export function getParsedUA(...a) { return R.call(K, 'getParsedUA', a, this); }
export function humanizeGenTime(...a) { return R.call(K, 'humanizeGenTime', a, this); }
export function humanizedDateTime(...a) { return R.call(K, 'humanizedDateTime', a, this); }
export function initMovingUI(...a) { return R.call(K, 'initMovingUI', a, this); }
export function initRossMods(...a) { return R.call(K, 'initRossMods', a, this); }
export function isMobile(...a) { return R.call(K, 'isMobile', a, this); }
export function shouldSendOnEnter(...a) { return R.call(K, 'shouldSendOnEnter', a, this); }
