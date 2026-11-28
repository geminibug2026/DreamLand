// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/authors-note";
export let NOTE_MODULE_NAME = R.get(K, 'NOTE_MODULE_NAME'),
  metadata_keys = R.get(K, 'metadata_keys'),
  shouldWIAddPrompt = R.get(K, 'shouldWIAddPrompt');
R.live(K, () => { NOTE_MODULE_NAME = R.get(K, 'NOTE_MODULE_NAME'); metadata_keys = R.get(K, 'metadata_keys'); shouldWIAddPrompt = R.get(K, 'shouldWIAddPrompt'); });
export function initAuthorsNote(...a) { return R.call(K, 'initAuthorsNote', a, this); }
export function setFloatingPrompt(...a) { return R.call(K, 'setFloatingPrompt', a, this); }
