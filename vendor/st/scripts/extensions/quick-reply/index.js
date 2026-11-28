// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/extensions/quick-reply/index";
export let debounceAsync = R.get(K, 'debounceAsync'),
  debug = R.get(K, 'debug'),
  log = R.get(K, 'log'),
  quickReplyApi = R.get(K, 'quickReplyApi'),
  warn = R.get(K, 'warn');
R.live(K, () => { debounceAsync = R.get(K, 'debounceAsync'); debug = R.get(K, 'debug'); log = R.get(K, 'log'); quickReplyApi = R.get(K, 'quickReplyApi'); warn = R.get(K, 'warn'); });
export function init(...a) { return R.call(K, 'init', a, this); }
