// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/reasoning";
export let DEFAULT_REASONING_TEMPLATE = R.get(K, 'DEFAULT_REASONING_TEMPLATE'),
  PromptReasoning = R.get(K, 'PromptReasoning'),
  ReasoningHandler = R.get(K, 'ReasoningHandler'),
  ReasoningState = R.get(K, 'ReasoningState'),
  ReasoningType = R.get(K, 'ReasoningType'),
  reasoning_templates = R.get(K, 'reasoning_templates');
R.live(K, () => { DEFAULT_REASONING_TEMPLATE = R.get(K, 'DEFAULT_REASONING_TEMPLATE'); PromptReasoning = R.get(K, 'PromptReasoning'); ReasoningHandler = R.get(K, 'ReasoningHandler'); ReasoningState = R.get(K, 'ReasoningState'); ReasoningType = R.get(K, 'ReasoningType'); reasoning_templates = R.get(K, 'reasoning_templates'); });
export function extractReasoningFromData(...a) { return R.call(K, 'extractReasoningFromData', a, this); }
export function extractReasoningSignatureFromData(...a) { return R.call(K, 'extractReasoningSignatureFromData', a, this); }
export function formatReasoning(...a) { return R.call(K, 'formatReasoning', a, this); }
export function getReasoningTemplateByName(...a) { return R.call(K, 'getReasoningTemplateByName', a, this); }
export function initReasoning(...a) { return R.call(K, 'initReasoning', a, this); }
export function isHiddenReasoningModel(...a) { return R.call(K, 'isHiddenReasoningModel', a, this); }
export function loadReasoningTemplates(...a) { return R.call(K, 'loadReasoningTemplates', a, this); }
export function parseReasoningFromString(...a) { return R.call(K, 'parseReasoningFromString', a, this); }
export function parseReasoningInSwipes(...a) { return R.call(K, 'parseReasoningInSwipes', a, this); }
export function removeReasoningFromString(...a) { return R.call(K, 'removeReasoningFromString', a, this); }
export function updateReasoningUI(...a) { return R.call(K, 'updateReasoningUI', a, this); }
