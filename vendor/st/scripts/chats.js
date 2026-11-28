// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/chats";
export function addDOMPurifyHooks(...a) { return R.call(K, 'addDOMPurifyHooks', a, this); }
export function appendFileContent(...a) { return R.call(K, 'appendFileContent', a, this); }
export function decodeStyleTags(...a) { return R.call(K, 'decodeStyleTags', a, this); }
export function deleteAttachment(...a) { return R.call(K, 'deleteAttachment', a, this); }
export function deleteFileFromServer(...a) { return R.call(K, 'deleteFileFromServer', a, this); }
export function deleteMediaFromServer(...a) { return R.call(K, 'deleteMediaFromServer', a, this); }
export function encodeStyleTags(...a) { return R.call(K, 'encodeStyleTags', a, this); }
export function formatCreatorNotes(...a) { return R.call(K, 'formatCreatorNotes', a, this); }
export function getCurrentEntityId(...a) { return R.call(K, 'getCurrentEntityId', a, this); }
export function getDataBankAttachments(...a) { return R.call(K, 'getDataBankAttachments', a, this); }
export function getDataBankAttachmentsForSource(...a) { return R.call(K, 'getDataBankAttachmentsForSource', a, this); }
export function getFileAttachment(...a) { return R.call(K, 'getFileAttachment', a, this); }
export function hasPendingFileAttachment(...a) { return R.call(K, 'hasPendingFileAttachment', a, this); }
export function hideChatMessage(...a) { return R.call(K, 'hideChatMessage', a, this); }
export function hideChatMessageRange(...a) { return R.call(K, 'hideChatMessageRange', a, this); }
export function initChatUtilities(...a) { return R.call(K, 'initChatUtilities', a, this); }
export function isExternalMediaAllowed(...a) { return R.call(K, 'isExternalMediaAllowed', a, this); }
export function populateFileAttachment(...a) { return R.call(K, 'populateFileAttachment', a, this); }
export function preserveNeutralChat(...a) { return R.call(K, 'preserveNeutralChat', a, this); }
export function registerFileConverter(...a) { return R.call(K, 'registerFileConverter', a, this); }
export function restoreNeutralChat(...a) { return R.call(K, 'restoreNeutralChat', a, this); }
export function unhideChatMessage(...a) { return R.call(K, 'unhideChatMessage', a, this); }
export function uploadFileAttachment(...a) { return R.call(K, 'uploadFileAttachment', a, this); }
export function uploadFileAttachmentToServer(...a) { return R.call(K, 'uploadFileAttachmentToServer', a, this); }
