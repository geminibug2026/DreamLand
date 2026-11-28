// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/popup";
export let POPUP_RESULT = R.get(K, 'POPUP_RESULT'),
  POPUP_TYPE = R.get(K, 'POPUP_TYPE'),
  Popup = R.get(K, 'Popup'),
  PopupUtils = R.get(K, 'PopupUtils');
R.live(K, () => { POPUP_RESULT = R.get(K, 'POPUP_RESULT'); POPUP_TYPE = R.get(K, 'POPUP_TYPE'); Popup = R.get(K, 'Popup'); PopupUtils = R.get(K, 'PopupUtils'); });
export function callGenericPopup(...a) { return R.call(K, 'callGenericPopup', a, this); }
export function fixToastrForDialogs(...a) { return R.call(K, 'fixToastrForDialogs', a, this); }
export function getTopmostModalLayer(...a) { return R.call(K, 'getTopmostModalLayer', a, this); }
