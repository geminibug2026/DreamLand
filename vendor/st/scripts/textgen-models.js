// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/textgen-models";
export let openRouterModels = R.get(K, 'openRouterModels');
R.live(K, () => { openRouterModels = R.get(K, 'openRouterModels'); });
export function getCurrentDreamGenModelTokenizer(...a) { return R.call(K, 'getCurrentDreamGenModelTokenizer', a, this); }
export function getCurrentOpenRouterModelTokenizer(...a) { return R.call(K, 'getCurrentOpenRouterModelTokenizer', a, this); }
export function initTextGenModels(...a) { return R.call(K, 'initTextGenModels', a, this); }
export function loadAphroditeModels(...a) { return R.call(K, 'loadAphroditeModels', a, this); }
export function loadDreamGenModels(...a) { return R.call(K, 'loadDreamGenModels', a, this); }
export function loadFeatherlessModels(...a) { return R.call(K, 'loadFeatherlessModels', a, this); }
export function loadGenericModels(...a) { return R.call(K, 'loadGenericModels', a, this); }
export function loadInfermaticAIModels(...a) { return R.call(K, 'loadInfermaticAIModels', a, this); }
export function loadLlamaCppModels(...a) { return R.call(K, 'loadLlamaCppModels', a, this); }
export function loadMancerModels(...a) { return R.call(K, 'loadMancerModels', a, this); }
export function loadOllamaModels(...a) { return R.call(K, 'loadOllamaModels', a, this); }
export function loadOpenRouterModels(...a) { return R.call(K, 'loadOpenRouterModels', a, this); }
export function loadTabbyModels(...a) { return R.call(K, 'loadTabbyModels', a, this); }
export function loadTogetherAIModels(...a) { return R.call(K, 'loadTogetherAIModels', a, this); }
export function loadVllmModels(...a) { return R.call(K, 'loadVllmModels', a, this); }
export function syncNanoGptProvidersForModel(...a) { return R.call(K, 'syncNanoGptProvidersForModel', a, this); }
export function syncOpenRouterProvidersForModel(...a) { return R.call(K, 'syncOpenRouterProvidersForModel', a, this); }
export function updateNanoGptProvidersWarning(...a) { return R.call(K, 'updateNanoGptProvidersWarning', a, this); }
export function updateOpenRouterProvidersWarning(...a) { return R.call(K, 'updateOpenRouterProvidersWarning', a, this); }
