// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/world-info";
export let DEFAULT_DEPTH = R.get(K, 'DEFAULT_DEPTH'),
  DEFAULT_WEIGHT = R.get(K, 'DEFAULT_WEIGHT'),
  MAX_SCAN_DEPTH = R.get(K, 'MAX_SCAN_DEPTH'),
  METADATA_KEY = R.get(K, 'METADATA_KEY'),
  SORT_ORDER_KEY = R.get(K, 'SORT_ORDER_KEY'),
  newWorldInfoEntryDefinition = R.get(K, 'newWorldInfoEntryDefinition'),
  newWorldInfoEntryTemplate = R.get(K, 'newWorldInfoEntryTemplate'),
  originalWIDataKeyMap = R.get(K, 'originalWIDataKeyMap'),
  scan_state = R.get(K, 'scan_state'),
  selected_world_info = R.get(K, 'selected_world_info'),
  wi_anchor_position = R.get(K, 'wi_anchor_position'),
  worldInfoCache = R.get(K, 'worldInfoCache'),
  worldInfoFilter = R.get(K, 'worldInfoFilter'),
  world_info = R.get(K, 'world_info'),
  world_info_budget = R.get(K, 'world_info_budget'),
  world_info_budget_cap = R.get(K, 'world_info_budget_cap'),
  world_info_case_sensitive = R.get(K, 'world_info_case_sensitive'),
  world_info_character_strategy = R.get(K, 'world_info_character_strategy'),
  world_info_depth = R.get(K, 'world_info_depth'),
  world_info_include_names = R.get(K, 'world_info_include_names'),
  world_info_insertion_strategy = R.get(K, 'world_info_insertion_strategy'),
  world_info_logic = R.get(K, 'world_info_logic'),
  world_info_match_whole_words = R.get(K, 'world_info_match_whole_words'),
  world_info_max_recursion_steps = R.get(K, 'world_info_max_recursion_steps'),
  world_info_min_activations = R.get(K, 'world_info_min_activations'),
  world_info_min_activations_depth_max = R.get(K, 'world_info_min_activations_depth_max'),
  world_info_overflow_alert = R.get(K, 'world_info_overflow_alert'),
  world_info_position = R.get(K, 'world_info_position'),
  world_info_recursive = R.get(K, 'world_info_recursive'),
  world_info_use_group_scoring = R.get(K, 'world_info_use_group_scoring'),
  world_names = R.get(K, 'world_names');
R.live(K, () => { DEFAULT_DEPTH = R.get(K, 'DEFAULT_DEPTH'); DEFAULT_WEIGHT = R.get(K, 'DEFAULT_WEIGHT'); MAX_SCAN_DEPTH = R.get(K, 'MAX_SCAN_DEPTH'); METADATA_KEY = R.get(K, 'METADATA_KEY'); SORT_ORDER_KEY = R.get(K, 'SORT_ORDER_KEY'); newWorldInfoEntryDefinition = R.get(K, 'newWorldInfoEntryDefinition'); newWorldInfoEntryTemplate = R.get(K, 'newWorldInfoEntryTemplate'); originalWIDataKeyMap = R.get(K, 'originalWIDataKeyMap'); scan_state = R.get(K, 'scan_state'); selected_world_info = R.get(K, 'selected_world_info'); wi_anchor_position = R.get(K, 'wi_anchor_position'); worldInfoCache = R.get(K, 'worldInfoCache'); worldInfoFilter = R.get(K, 'worldInfoFilter'); world_info = R.get(K, 'world_info'); world_info_budget = R.get(K, 'world_info_budget'); world_info_budget_cap = R.get(K, 'world_info_budget_cap'); world_info_case_sensitive = R.get(K, 'world_info_case_sensitive'); world_info_character_strategy = R.get(K, 'world_info_character_strategy'); world_info_depth = R.get(K, 'world_info_depth'); world_info_include_names = R.get(K, 'world_info_include_names'); world_info_insertion_strategy = R.get(K, 'world_info_insertion_strategy'); world_info_logic = R.get(K, 'world_info_logic'); world_info_match_whole_words = R.get(K, 'world_info_match_whole_words'); world_info_max_recursion_steps = R.get(K, 'world_info_max_recursion_steps'); world_info_min_activations = R.get(K, 'world_info_min_activations'); world_info_min_activations_depth_max = R.get(K, 'world_info_min_activations_depth_max'); world_info_overflow_alert = R.get(K, 'world_info_overflow_alert'); world_info_position = R.get(K, 'world_info_position'); world_info_recursive = R.get(K, 'world_info_recursive'); world_info_use_group_scoring = R.get(K, 'world_info_use_group_scoring'); world_names = R.get(K, 'world_names'); });
export function assignLorebookToChat(...a) { return R.call(K, 'assignLorebookToChat', a, this); }
export function charSetAuxWorlds(...a) { return R.call(K, 'charSetAuxWorlds', a, this); }
export function charUpdateAddAuxWorld(...a) { return R.call(K, 'charUpdateAddAuxWorld', a, this); }
export function charUpdatePrimaryWorld(...a) { return R.call(K, 'charUpdatePrimaryWorld', a, this); }
export function checkEmbeddedWorld(...a) { return R.call(K, 'checkEmbeddedWorld', a, this); }
export function checkWorldInfo(...a) { return R.call(K, 'checkWorldInfo', a, this); }
export function convertCharacterBook(...a) { return R.call(K, 'convertCharacterBook', a, this); }
export function createNewWorldInfo(...a) { return R.call(K, 'createNewWorldInfo', a, this); }
export function createWorldInfoEntry(...a) { return R.call(K, 'createWorldInfoEntry', a, this); }
export function deleteWIOriginalDataValue(...a) { return R.call(K, 'deleteWIOriginalDataValue', a, this); }
export function deleteWorldInfo(...a) { return R.call(K, 'deleteWorldInfo', a, this); }
export function deleteWorldInfoEntry(...a) { return R.call(K, 'deleteWorldInfoEntry', a, this); }
export function duplicateWorldInfoEntry(...a) { return R.call(K, 'duplicateWorldInfoEntry', a, this); }
export function getFreeWorldEntryUid(...a) { return R.call(K, 'getFreeWorldEntryUid', a, this); }
export function getFreeWorldName(...a) { return R.call(K, 'getFreeWorldName', a, this); }
export function getSortedEntries(...a) { return R.call(K, 'getSortedEntries', a, this); }
export function getWorldEntry(...a) { return R.call(K, 'getWorldEntry', a, this); }
export function getWorldInfoPrompt(...a) { return R.call(K, 'getWorldInfoPrompt', a, this); }
export function getWorldInfoSettings(...a) { return R.call(K, 'getWorldInfoSettings', a, this); }
export function importEmbeddedWorldInfo(...a) { return R.call(K, 'importEmbeddedWorldInfo', a, this); }
export function importWorldInfo(...a) { return R.call(K, 'importWorldInfo', a, this); }
export function initWorldInfo(...a) { return R.call(K, 'initWorldInfo', a, this); }
export function loadWorldInfo(...a) { return R.call(K, 'loadWorldInfo', a, this); }
export function moveWorldInfoEntry(...a) { return R.call(K, 'moveWorldInfoEntry', a, this); }
export function onWorldInfoChange(...a) { return R.call(K, 'onWorldInfoChange', a, this); }
export function openWorldInfoEditor(...a) { return R.call(K, 'openWorldInfoEditor', a, this); }
export function parseRegexFromString(...a) { return R.call(K, 'parseRegexFromString', a, this); }
export function reloadEditor(...a) { return R.call(K, 'reloadEditor', a, this); }
export function saveWorldInfo(...a) { return R.call(K, 'saveWorldInfo', a, this); }
export function setWIOriginalDataValue(...a) { return R.call(K, 'setWIOriginalDataValue', a, this); }
export function setWorldInfoButtonClass(...a) { return R.call(K, 'setWorldInfoButtonClass', a, this); }
export function setWorldInfoSettings(...a) { return R.call(K, 'setWorldInfoSettings', a, this); }
export function showWorldEditor(...a) { return R.call(K, 'showWorldEditor', a, this); }
export function sortWorldInfoEntries(...a) { return R.call(K, 'sortWorldInfoEntries', a, this); }
export function splitKeywordsAndRegexes(...a) { return R.call(K, 'splitKeywordsAndRegexes', a, this); }
export function updateWorldInfoList(...a) { return R.call(K, 'updateWorldInfoList', a, this); }
export function updateWorldInfoSettings(...a) { return R.call(K, 'updateWorldInfoSettings', a, this); }
