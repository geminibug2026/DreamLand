// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/nai-settings";
export let nai_settings = R.get(K, 'nai_settings'),
  novelai_setting_names = R.get(K, 'novelai_setting_names'),
  novelai_settings = R.get(K, 'novelai_settings');
R.live(K, () => { nai_settings = R.get(K, 'nai_settings'); novelai_setting_names = R.get(K, 'novelai_setting_names'); novelai_settings = R.get(K, 'novelai_settings'); });
export function adjustNovelInstructionPrompt(...a) { return R.call(K, 'adjustNovelInstructionPrompt', a, this); }
export function convertNovelPreset(...a) { return R.call(K, 'convertNovelPreset', a, this); }
export function generateNovelWithStreaming(...a) { return R.call(K, 'generateNovelWithStreaming', a, this); }
export function getKayraMaxContextTokens(...a) { return R.call(K, 'getKayraMaxContextTokens', a, this); }
export function getNovelAnlas(...a) { return R.call(K, 'getNovelAnlas', a, this); }
export function getNovelGenerationData(...a) { return R.call(K, 'getNovelGenerationData', a, this); }
export function getNovelMaxResponseTokens(...a) { return R.call(K, 'getNovelMaxResponseTokens', a, this); }
export function getNovelTier(...a) { return R.call(K, 'getNovelTier', a, this); }
export function getNovelUnlimitedImageGeneration(...a) { return R.call(K, 'getNovelUnlimitedImageGeneration', a, this); }
export function getStatusNovel(...a) { return R.call(K, 'getStatusNovel', a, this); }
export function initNovelAISettings(...a) { return R.call(K, 'initNovelAISettings', a, this); }
export function loadNovelPreset(...a) { return R.call(K, 'loadNovelPreset', a, this); }
export function loadNovelSettings(...a) { return R.call(K, 'loadNovelSettings', a, this); }
export function loadNovelSubscriptionData(...a) { return R.call(K, 'loadNovelSubscriptionData', a, this); }
export function parseNovelAILogprobs(...a) { return R.call(K, 'parseNovelAILogprobs', a, this); }
export function setNovelData(...a) { return R.call(K, 'setNovelData', a, this); }
