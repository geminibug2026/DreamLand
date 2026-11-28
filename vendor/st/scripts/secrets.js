// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/secrets";
export let SECRET_KEYS = R.get(K, 'SECRET_KEYS'),
  secret_state = R.get(K, 'secret_state');
R.live(K, () => { SECRET_KEYS = R.get(K, 'SECRET_KEYS'); secret_state = R.get(K, 'secret_state'); });
export function canViewSecrets(...a) { return R.call(K, 'canViewSecrets', a, this); }
export function checkOpenRouterAuth(...a) { return R.call(K, 'checkOpenRouterAuth', a, this); }
export function deleteSecret(...a) { return R.call(K, 'deleteSecret', a, this); }
export function findSecret(...a) { return R.call(K, 'findSecret', a, this); }
export function getSecretLabelById(...a) { return R.call(K, 'getSecretLabelById', a, this); }
export function initSecrets(...a) { return R.call(K, 'initSecrets', a, this); }
export function readSecretState(...a) { return R.call(K, 'readSecretState', a, this); }
export function renameSecret(...a) { return R.call(K, 'renameSecret', a, this); }
export function resolveSecretKey(...a) { return R.call(K, 'resolveSecretKey', a, this); }
export function rotateSecret(...a) { return R.call(K, 'rotateSecret', a, this); }
export function updateSecretDisplay(...a) { return R.call(K, 'updateSecretDisplay', a, this); }
export function writeSecret(...a) { return R.call(K, 'writeSecret', a, this); }
