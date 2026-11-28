// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/cfg-scale";
export let cfgType = R.get(K, 'cfgType'),
  metadataKeys = R.get(K, 'metadataKeys');
R.live(K, () => { cfgType = R.get(K, 'cfgType'); metadataKeys = R.get(K, 'metadataKeys'); });
export function getCfgPrompt(...a) { return R.call(K, 'getCfgPrompt', a, this); }
export function getGuidanceScale(...a) { return R.call(K, 'getGuidanceScale', a, this); }
export function initCfg(...a) { return R.call(K, 'initCfg', a, this); }
