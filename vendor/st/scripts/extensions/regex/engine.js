// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/extensions/regex/engine";
export let RegexProvider = R.get(K, 'RegexProvider'),
  SCRIPT_TYPES = R.get(K, 'SCRIPT_TYPES'),
  SCRIPT_TYPE_UNKNOWN = R.get(K, 'SCRIPT_TYPE_UNKNOWN'),
  regex_placement = R.get(K, 'regex_placement'),
  substitute_find_regex = R.get(K, 'substitute_find_regex');
R.live(K, () => { RegexProvider = R.get(K, 'RegexProvider'); SCRIPT_TYPES = R.get(K, 'SCRIPT_TYPES'); SCRIPT_TYPE_UNKNOWN = R.get(K, 'SCRIPT_TYPE_UNKNOWN'); regex_placement = R.get(K, 'regex_placement'); substitute_find_regex = R.get(K, 'substitute_find_regex'); });
export function allowPresetScripts(...a) { return R.call(K, 'allowPresetScripts', a, this); }
export function allowScopedScripts(...a) { return R.call(K, 'allowScopedScripts', a, this); }
export function disallowPresetScripts(...a) { return R.call(K, 'disallowPresetScripts', a, this); }
export function disallowScopedScripts(...a) { return R.call(K, 'disallowScopedScripts', a, this); }
export function getCurrentPresetAPI(...a) { return R.call(K, 'getCurrentPresetAPI', a, this); }
export function getCurrentPresetName(...a) { return R.call(K, 'getCurrentPresetName', a, this); }
export function getRegexScripts(...a) { return R.call(K, 'getRegexScripts', a, this); }
export function getRegexedString(...a) { return R.call(K, 'getRegexedString', a, this); }
export function getScriptsByType(...a) { return R.call(K, 'getScriptsByType', a, this); }
export function isPresetScriptsAllowed(...a) { return R.call(K, 'isPresetScriptsAllowed', a, this); }
export function isScopedScriptsAllowed(...a) { return R.call(K, 'isScopedScriptsAllowed', a, this); }
export function runRegexScript(...a) { return R.call(K, 'runRegexScript', a, this); }
export function saveScriptsByType(...a) { return R.call(K, 'saveScriptsByType', a, this); }
