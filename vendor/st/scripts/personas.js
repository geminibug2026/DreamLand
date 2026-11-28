// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/personas";
export let persona_description_positions = R.get(K, 'persona_description_positions'),
  personasFilter = R.get(K, 'personasFilter'),
  user_avatar = R.get(K, 'user_avatar');
R.live(K, () => { persona_description_positions = R.get(K, 'persona_description_positions'); personasFilter = R.get(K, 'personasFilter'); user_avatar = R.get(K, 'user_avatar'); });
export function askForPersonaSelection(...a) { return R.call(K, 'askForPersonaSelection', a, this); }
export function autoSelectPersona(...a) { return R.call(K, 'autoSelectPersona', a, this); }
export function buildPersonaAvatarList(...a) { return R.call(K, 'buildPersonaAvatarList', a, this); }
export function convertCharacterToPersona(...a) { return R.call(K, 'convertCharacterToPersona', a, this); }
export function createPersona(...a) { return R.call(K, 'createPersona', a, this); }
export function getConnectedPersonas(...a) { return R.call(K, 'getConnectedPersonas', a, this); }
export function getCurrentConnectionObj(...a) { return R.call(K, 'getCurrentConnectionObj', a, this); }
export function getOrCreatePersonaDescriptor(...a) { return R.call(K, 'getOrCreatePersonaDescriptor', a, this); }
export function getUserAvatar(...a) { return R.call(K, 'getUserAvatar', a, this); }
export function getUserAvatars(...a) { return R.call(K, 'getUserAvatars', a, this); }
export function initPersona(...a) { return R.call(K, 'initPersona', a, this); }
export function initPersonas(...a) { return R.call(K, 'initPersonas', a, this); }
export function initUserAvatar(...a) { return R.call(K, 'initUserAvatar', a, this); }
export function isPersonaConnectionLocked(...a) { return R.call(K, 'isPersonaConnectionLocked', a, this); }
export function isPersonaLocked(...a) { return R.call(K, 'isPersonaLocked', a, this); }
export function isPersonaPanelOpen(...a) { return R.call(K, 'isPersonaPanelOpen', a, this); }
export function retriggerFirstMessageOnEmptyChat(...a) { return R.call(K, 'retriggerFirstMessageOnEmptyChat', a, this); }
export function setPersonaDescription(...a) { return R.call(K, 'setPersonaDescription', a, this); }
export function setPersonaLockState(...a) { return R.call(K, 'setPersonaLockState', a, this); }
export function setUserAvatar(...a) { return R.call(K, 'setUserAvatar', a, this); }
export function showCharConnections(...a) { return R.call(K, 'showCharConnections', a, this); }
export function togglePersonaLock(...a) { return R.call(K, 'togglePersonaLock', a, this); }
export function updatePersonaConnectionsAvatarList(...a) { return R.call(K, 'updatePersonaConnectionsAvatarList', a, this); }
