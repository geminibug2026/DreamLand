// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/system-messages";
export let SAFETY_CHAT = R.get(K, 'SAFETY_CHAT'),
  system_message_types = R.get(K, 'system_message_types'),
  system_messages = R.get(K, 'system_messages');
R.live(K, () => { SAFETY_CHAT = R.get(K, 'SAFETY_CHAT'); system_message_types = R.get(K, 'system_message_types'); system_messages = R.get(K, 'system_messages'); });
export function getSystemMessageByType(...a) { return R.call(K, 'getSystemMessageByType', a, this); }
export function initSystemMessages(...a) { return R.call(K, 'initSystemMessages', a, this); }
export function sendSystemMessage(...a) { return R.call(K, 'sendSystemMessage', a, this); }
