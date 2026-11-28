// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/sysprompt";
export let system_prompts = R.get(K, 'system_prompts');
R.live(K, () => { system_prompts = R.get(K, 'system_prompts'); });
export function checkForSystemPromptInInstructTemplate(...a) { return R.call(K, 'checkForSystemPromptInInstructTemplate', a, this); }
export function initSystemPrompts(...a) { return R.call(K, 'initSystemPrompts', a, this); }
export function loadSystemPrompts(...a) { return R.call(K, 'loadSystemPrompts', a, this); }
