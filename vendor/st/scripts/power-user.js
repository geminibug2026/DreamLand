// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/power-user";
export let MAX_CONTEXT_DEFAULT = R.get(K, 'MAX_CONTEXT_DEFAULT'),
  MAX_RESPONSE_DEFAULT = R.get(K, 'MAX_RESPONSE_DEFAULT'),
  chat_styles = R.get(K, 'chat_styles'),
  context_presets = R.get(K, 'context_presets'),
  persona_description_positions = R.get(K, 'persona_description_positions'),
  power_user = R.get(K, 'power_user'),
  send_on_enter_options = R.get(K, 'send_on_enter_options'),
  toastPositionClasses = R.get(K, 'toastPositionClasses');
R.live(K, () => { MAX_CONTEXT_DEFAULT = R.get(K, 'MAX_CONTEXT_DEFAULT'); MAX_RESPONSE_DEFAULT = R.get(K, 'MAX_RESPONSE_DEFAULT'); chat_styles = R.get(K, 'chat_styles'); context_presets = R.get(K, 'context_presets'); persona_description_positions = R.get(K, 'persona_description_positions'); power_user = R.get(K, 'power_user'); send_on_enter_options = R.get(K, 'send_on_enter_options'); toastPositionClasses = R.get(K, 'toastPositionClasses'); });
export function addEphemeralStoppingString(...a) { return R.call(K, 'addEphemeralStoppingString', a, this); }
export function applyPowerUserSettings(...a) { return R.call(K, 'applyPowerUserSettings', a, this); }
export function applyStylePins(...a) { return R.call(K, 'applyStylePins', a, this); }
export function collapseNewlines(...a) { return R.call(K, 'collapseNewlines', a, this); }
export function fixMarkdown(...a) { return R.call(K, 'fixMarkdown', a, this); }
export function flushEphemeralStoppingStrings(...a) { return R.call(K, 'flushEphemeralStoppingStrings', a, this); }
export function forceCharacterEditorTokenize(...a) { return R.call(K, 'forceCharacterEditorTokenize', a, this); }
export function fuzzySearchCharacters(...a) { return R.call(K, 'fuzzySearchCharacters', a, this); }
export function fuzzySearchGroups(...a) { return R.call(K, 'fuzzySearchGroups', a, this); }
export function fuzzySearchPersonas(...a) { return R.call(K, 'fuzzySearchPersonas', a, this); }
export function fuzzySearchTags(...a) { return R.call(K, 'fuzzySearchTags', a, this); }
export function fuzzySearchWorldInfo(...a) { return R.call(K, 'fuzzySearchWorldInfo', a, this); }
export function generatedTextFiltered(...a) { return R.call(K, 'generatedTextFiltered', a, this); }
export function getContextSettings(...a) { return R.call(K, 'getContextSettings', a, this); }
export function getCustomStoppingStrings(...a) { return R.call(K, 'getCustomStoppingStrings', a, this); }
export function getThemeObject(...a) { return R.call(K, 'getThemeObject', a, this); }
export function loadMovingUIState(...a) { return R.call(K, 'loadMovingUIState', a, this); }
export function loadPowerUserSettings(...a) { return R.call(K, 'loadPowerUserSettings', a, this); }
export function performFuzzySearch(...a) { return R.call(K, 'performFuzzySearch', a, this); }
export function playMessageSound(...a) { return R.call(K, 'playMessageSound', a, this); }
export function registerDebugFunction(...a) { return R.call(K, 'registerDebugFunction', a, this); }
export function renderStoryString(...a) { return R.call(K, 'renderStoryString', a, this); }
export function resetMovableStyles(...a) { return R.call(K, 'resetMovableStyles', a, this); }
export function sortEntitiesList(...a) { return R.call(K, 'sortEntitiesList', a, this); }
