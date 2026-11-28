// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/instruct-mode";
export let force_output_sequence = R.get(K, 'force_output_sequence'),
  instruct_presets = R.get(K, 'instruct_presets'),
  names_behavior_types = R.get(K, 'names_behavior_types');
R.live(K, () => { force_output_sequence = R.get(K, 'force_output_sequence'); instruct_presets = R.get(K, 'instruct_presets'); names_behavior_types = R.get(K, 'names_behavior_types'); });
export function autoSelectInstructPreset(...a) { return R.call(K, 'autoSelectInstructPreset', a, this); }
export function formatInstructModeChat(...a) { return R.call(K, 'formatInstructModeChat', a, this); }
export function formatInstructModeExamples(...a) { return R.call(K, 'formatInstructModeExamples', a, this); }
export function formatInstructModePrompt(...a) { return R.call(K, 'formatInstructModePrompt', a, this); }
export function formatInstructModeStoryString(...a) { return R.call(K, 'formatInstructModeStoryString', a, this); }
export function formatInstructModeSystemPrompt(...a) { return R.call(K, 'formatInstructModeSystemPrompt', a, this); }
export function getInstructMacros(...a) { return R.call(K, 'getInstructMacros', a, this); }
export function getInstructStoppingSequences(...a) { return R.call(K, 'getInstructStoppingSequences', a, this); }
export function loadInstructMode(...a) { return R.call(K, 'loadInstructMode', a, this); }
export function selectContextPreset(...a) { return R.call(K, 'selectContextPreset', a, this); }
export function selectInstructPreset(...a) { return R.call(K, 'selectInstructPreset', a, this); }
export function updateBindModelTemplatesState(...a) { return R.call(K, 'updateBindModelTemplatesState', a, this); }
