// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/autocomplete/AutoComplete";
export let AUTOCOMPLETE_SELECT_KEY = R.get(K, 'AUTOCOMPLETE_SELECT_KEY'),
  AUTOCOMPLETE_STATE = R.get(K, 'AUTOCOMPLETE_STATE'),
  AUTOCOMPLETE_WIDTH = R.get(K, 'AUTOCOMPLETE_WIDTH'),
  AutoComplete = R.get(K, 'AutoComplete');
R.live(K, () => { AUTOCOMPLETE_SELECT_KEY = R.get(K, 'AUTOCOMPLETE_SELECT_KEY'); AUTOCOMPLETE_STATE = R.get(K, 'AUTOCOMPLETE_STATE'); AUTOCOMPLETE_WIDTH = R.get(K, 'AUTOCOMPLETE_WIDTH'); AutoComplete = R.get(K, 'AutoComplete'); });
