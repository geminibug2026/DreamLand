// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/textgen-settings";
export let APHRODITE_DEFAULT_ORDER = R.get(K, 'APHRODITE_DEFAULT_ORDER'),
  DREAMGEN_SERVER = R.get(K, 'DREAMGEN_SERVER'),
  FEATHERLESS_SERVER = R.get(K, 'FEATHERLESS_SERVER'),
  INFERMATICAI_SERVER = R.get(K, 'INFERMATICAI_SERVER'),
  MANCER_SERVER = R.get(K, 'MANCER_SERVER'),
  OPENROUTER_SERVER = R.get(K, 'OPENROUTER_SERVER'),
  SERVER_INPUTS = R.get(K, 'SERVER_INPUTS'),
  TOGETHERAI_SERVER = R.get(K, 'TOGETHERAI_SERVER'),
  setting_names = R.get(K, 'setting_names'),
  textgen_types = R.get(K, 'textgen_types'),
  textgenerationwebui_banned_in_macros = R.get(K, 'textgenerationwebui_banned_in_macros'),
  textgenerationwebui_preset_names = R.get(K, 'textgenerationwebui_preset_names'),
  textgenerationwebui_presets = R.get(K, 'textgenerationwebui_presets'),
  textgenerationwebui_settings = R.get(K, 'textgenerationwebui_settings');
R.live(K, () => { APHRODITE_DEFAULT_ORDER = R.get(K, 'APHRODITE_DEFAULT_ORDER'); DREAMGEN_SERVER = R.get(K, 'DREAMGEN_SERVER'); FEATHERLESS_SERVER = R.get(K, 'FEATHERLESS_SERVER'); INFERMATICAI_SERVER = R.get(K, 'INFERMATICAI_SERVER'); MANCER_SERVER = R.get(K, 'MANCER_SERVER'); OPENROUTER_SERVER = R.get(K, 'OPENROUTER_SERVER'); SERVER_INPUTS = R.get(K, 'SERVER_INPUTS'); TOGETHERAI_SERVER = R.get(K, 'TOGETHERAI_SERVER'); setting_names = R.get(K, 'setting_names'); textgen_types = R.get(K, 'textgen_types'); textgenerationwebui_banned_in_macros = R.get(K, 'textgenerationwebui_banned_in_macros'); textgenerationwebui_preset_names = R.get(K, 'textgenerationwebui_preset_names'); textgenerationwebui_presets = R.get(K, 'textgenerationwebui_presets'); textgenerationwebui_settings = R.get(K, 'textgenerationwebui_settings'); });
export function createTextGenGenerationData(...a) { return R.call(K, 'createTextGenGenerationData', a, this); }
export function formatTextGenURL(...a) { return R.call(K, 'formatTextGenURL', a, this); }
export function generateTextGenWithStreaming(...a) { return R.call(K, 'generateTextGenWithStreaming', a, this); }
export function getLogprobsNumber(...a) { return R.call(K, 'getLogprobsNumber', a, this); }
export function getTextGenGenerationData(...a) { return R.call(K, 'getTextGenGenerationData', a, this); }
export function getTextGenModel(...a) { return R.call(K, 'getTextGenModel', a, this); }
export function getTextGenServer(...a) { return R.call(K, 'getTextGenServer', a, this); }
export function initTextGenSettings(...a) { return R.call(K, 'initTextGenSettings', a, this); }
export function isJsonSchemaSupported(...a) { return R.call(K, 'isJsonSchemaSupported', a, this); }
export function loadTextGenSettings(...a) { return R.call(K, 'loadTextGenSettings', a, this); }
export function parseTabbyLogprobs(...a) { return R.call(K, 'parseTabbyLogprobs', a, this); }
export function parseTextgenLogprobs(...a) { return R.call(K, 'parseTextgenLogprobs', a, this); }
export function replaceMacrosInList(...a) { return R.call(K, 'replaceMacrosInList', a, this); }
export function showTGSamplerControls(...a) { return R.call(K, 'showTGSamplerControls', a, this); }
export function validateTextGenUrl(...a) { return R.call(K, 'validateTextGenUrl', a, this); }
