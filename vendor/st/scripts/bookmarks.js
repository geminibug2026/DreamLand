// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/bookmarks";
export function branchChat(...a) { return R.call(K, 'branchChat', a, this); }
export function convertSoloToGroupChat(...a) { return R.call(K, 'convertSoloToGroupChat', a, this); }
export function createBranch(...a) { return R.call(K, 'createBranch', a, this); }
export function createNewBookmark(...a) { return R.call(K, 'createNewBookmark', a, this); }
export function initBookmarks(...a) { return R.call(K, 'initBookmarks', a, this); }
export function showBookmarksButtons(...a) { return R.call(K, 'showBookmarksButtons', a, this); }
export function updateBookmarkDisplay(...a) { return R.call(K, 'updateBookmarkDisplay', a, this); }
