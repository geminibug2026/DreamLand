// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/extensions/vectors/index";
export let EXTENSION_PROMPT_TAG = R.get(K, 'EXTENSION_PROMPT_TAG'),
  EXTENSION_PROMPT_TAG_DB = R.get(K, 'EXTENSION_PROMPT_TAG_DB');
R.live(K, () => { EXTENSION_PROMPT_TAG = R.get(K, 'EXTENSION_PROMPT_TAG'); EXTENSION_PROMPT_TAG_DB = R.get(K, 'EXTENSION_PROMPT_TAG_DB'); });
export function init(...a) { return R.call(K, 'init', a, this); }
