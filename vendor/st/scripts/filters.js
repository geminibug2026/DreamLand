// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/filters";
export let DEFAULT_FILTER_STATE = R.get(K, 'DEFAULT_FILTER_STATE'),
  FILTER_STATES = R.get(K, 'FILTER_STATES'),
  FILTER_TYPES = R.get(K, 'FILTER_TYPES'),
  FilterHelper = R.get(K, 'FilterHelper'),
  fuzzySearchCategories = R.get(K, 'fuzzySearchCategories');
R.live(K, () => { DEFAULT_FILTER_STATE = R.get(K, 'DEFAULT_FILTER_STATE'); FILTER_STATES = R.get(K, 'FILTER_STATES'); FILTER_TYPES = R.get(K, 'FILTER_TYPES'); FilterHelper = R.get(K, 'FilterHelper'); fuzzySearchCategories = R.get(K, 'fuzzySearchCategories'); });
export function isFilterState(...a) { return R.call(K, 'isFilterState', a, this); }
