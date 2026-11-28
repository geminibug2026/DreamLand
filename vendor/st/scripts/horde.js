// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/horde";
export let MIN_LENGTH = R.get(K, 'MIN_LENGTH'),
  horde_settings = R.get(K, 'horde_settings');
R.live(K, () => { MIN_LENGTH = R.get(K, 'MIN_LENGTH'); horde_settings = R.get(K, 'horde_settings'); });
export function adjustHordeGenerationParams(...a) { return R.call(K, 'adjustHordeGenerationParams', a, this); }
export function checkHordeStatus(...a) { return R.call(K, 'checkHordeStatus', a, this); }
export function generateHorde(...a) { return R.call(K, 'generateHorde', a, this); }
export function getHordeModels(...a) { return R.call(K, 'getHordeModels', a, this); }
export function getStatusHorde(...a) { return R.call(K, 'getStatusHorde', a, this); }
export function initHorde(...a) { return R.call(K, 'initHorde', a, this); }
export function isHordeGenerationNotAllowed(...a) { return R.call(K, 'isHordeGenerationNotAllowed', a, this); }
export function loadHordeSettings(...a) { return R.call(K, 'loadHordeSettings', a, this); }
