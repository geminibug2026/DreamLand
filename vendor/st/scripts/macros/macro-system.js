// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/macros/macro-system";
export let MacroCategory = R.get(K, 'MacroCategory'),
  MacroValueType = R.get(K, 'MacroValueType'),
  macros = R.get(K, 'macros');
R.live(K, () => { MacroCategory = R.get(K, 'MacroCategory'); MacroValueType = R.get(K, 'MacroValueType'); macros = R.get(K, 'macros'); });
export function initRegisterMacros(...a) { return R.call(K, 'initRegisterMacros', a, this); }
