// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/user";
export let accountsEnabled = R.get(K, 'accountsEnabled'),
  currentUser = R.get(K, 'currentUser');
R.live(K, () => { accountsEnabled = R.get(K, 'accountsEnabled'); currentUser = R.get(K, 'currentUser'); });
export function getCurrentUserHandle(...a) { return R.call(K, 'getCurrentUserHandle', a, this); }
export function isAdmin(...a) { return R.call(K, 'isAdmin', a, this); }
export function setUserControls(...a) { return R.call(K, 'setUserControls', a, this); }
