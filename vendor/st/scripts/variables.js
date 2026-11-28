// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/variables";
export function addGlobalVariable(...a) { return R.call(K, 'addGlobalVariable', a, this); }
export function addLocalVariable(...a) { return R.call(K, 'addLocalVariable', a, this); }
export function decrementGlobalVariable(...a) { return R.call(K, 'decrementGlobalVariable', a, this); }
export function decrementLocalVariable(...a) { return R.call(K, 'decrementLocalVariable', a, this); }
export function deleteGlobalVariable(...a) { return R.call(K, 'deleteGlobalVariable', a, this); }
export function deleteLocalVariable(...a) { return R.call(K, 'deleteLocalVariable', a, this); }
export function evalBoolean(...a) { return R.call(K, 'evalBoolean', a, this); }
export function existsGlobalVariable(...a) { return R.call(K, 'existsGlobalVariable', a, this); }
export function existsLocalVariable(...a) { return R.call(K, 'existsLocalVariable', a, this); }
export function getGlobalVariable(...a) { return R.call(K, 'getGlobalVariable', a, this); }
export function getLocalVariable(...a) { return R.call(K, 'getLocalVariable', a, this); }
export function getVariableMacros(...a) { return R.call(K, 'getVariableMacros', a, this); }
export function incrementGlobalVariable(...a) { return R.call(K, 'incrementGlobalVariable', a, this); }
export function incrementLocalVariable(...a) { return R.call(K, 'incrementLocalVariable', a, this); }
export function parseBooleanOperands(...a) { return R.call(K, 'parseBooleanOperands', a, this); }
export function registerVariableCommands(...a) { return R.call(K, 'registerVariableCommands', a, this); }
export function resolveVariable(...a) { return R.call(K, 'resolveVariable', a, this); }
export function setGlobalVariable(...a) { return R.call(K, 'setGlobalVariable', a, this); }
export function setLocalVariable(...a) { return R.call(K, 'setLocalVariable', a, this); }
