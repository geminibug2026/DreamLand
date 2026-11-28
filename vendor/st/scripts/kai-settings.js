// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/kai-settings";
export let kai_flags = R.get(K, 'kai_flags'),
  kai_settings = R.get(K, 'kai_settings'),
  koboldai_setting_names = R.get(K, 'koboldai_setting_names'),
  koboldai_settings = R.get(K, 'koboldai_settings');
R.live(K, () => { kai_flags = R.get(K, 'kai_flags'); kai_settings = R.get(K, 'kai_settings'); koboldai_setting_names = R.get(K, 'koboldai_setting_names'); koboldai_settings = R.get(K, 'koboldai_settings'); });
export function formatKoboldUrl(...a) { return R.call(K, 'formatKoboldUrl', a, this); }
export function generateKoboldWithStreaming(...a) { return R.call(K, 'generateKoboldWithStreaming', a, this); }
export function getKoboldGenerationData(...a) { return R.call(K, 'getKoboldGenerationData', a, this); }
export function getStatusKobold(...a) { return R.call(K, 'getStatusKobold', a, this); }
export function initKoboldSettings(...a) { return R.call(K, 'initKoboldSettings', a, this); }
export function loadKoboldSettings(...a) { return R.call(K, 'loadKoboldSettings', a, this); }
export function setKoboldFlags(...a) { return R.call(K, 'setKoboldFlags', a, this); }
