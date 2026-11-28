// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/itemized-prompts";
export let itemizedPrompts = R.get(K, 'itemizedPrompts');
R.live(K, () => { itemizedPrompts = R.get(K, 'itemizedPrompts'); });
export function clearItemizedPrompts(...a) { return R.call(K, 'clearItemizedPrompts', a, this); }
export function deleteItemizedPromptForMessage(...a) { return R.call(K, 'deleteItemizedPromptForMessage', a, this); }
export function deleteItemizedPrompts(...a) { return R.call(K, 'deleteItemizedPrompts', a, this); }
export function findItemizedPromptSet(...a) { return R.call(K, 'findItemizedPromptSet', a, this); }
export function initItemizedPrompts(...a) { return R.call(K, 'initItemizedPrompts', a, this); }
export function itemizedParams(...a) { return R.call(K, 'itemizedParams', a, this); }
export function loadItemizedPrompts(...a) { return R.call(K, 'loadItemizedPrompts', a, this); }
export function promptItemize(...a) { return R.call(K, 'promptItemize', a, this); }
export function replaceItemizedPromptText(...a) { return R.call(K, 'replaceItemizedPromptText', a, this); }
export function saveItemizedPrompts(...a) { return R.call(K, 'saveItemizedPrompts', a, this); }
export function swapItemizedPrompts(...a) { return R.call(K, 'swapItemizedPrompts', a, this); }
