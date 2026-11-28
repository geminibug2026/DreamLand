// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/tags";
export let TAG_FOLDER_DEFAULT_TYPE = R.get(K, 'TAG_FOLDER_DEFAULT_TYPE'),
  TAG_FOLDER_TYPES = R.get(K, 'TAG_FOLDER_TYPES'),
  tag_filter_type = R.get(K, 'tag_filter_type'),
  tag_import_setting = R.get(K, 'tag_import_setting'),
  tag_map = R.get(K, 'tag_map'),
  tag_sort_mode = R.get(K, 'tag_sort_mode'),
  tags = R.get(K, 'tags');
R.live(K, () => { TAG_FOLDER_DEFAULT_TYPE = R.get(K, 'TAG_FOLDER_DEFAULT_TYPE'); TAG_FOLDER_TYPES = R.get(K, 'TAG_FOLDER_TYPES'); tag_filter_type = R.get(K, 'tag_filter_type'); tag_import_setting = R.get(K, 'tag_import_setting'); tag_map = R.get(K, 'tag_map'); tag_sort_mode = R.get(K, 'tag_sort_mode'); tags = R.get(K, 'tags'); });
export function addTagsToEntity(...a) { return R.call(K, 'addTagsToEntity', a, this); }
export function appendTagToList(...a) { return R.call(K, 'appendTagToList', a, this); }
export function applyCharacterTagsToMessageDivs(...a) { return R.call(K, 'applyCharacterTagsToMessageDivs', a, this); }
export function applyTagsOnCharacterSelect(...a) { return R.call(K, 'applyTagsOnCharacterSelect', a, this); }
export function applyTagsOnGroupSelect(...a) { return R.call(K, 'applyTagsOnGroupSelect', a, this); }
export function chooseBogusFolder(...a) { return R.call(K, 'chooseBogusFolder', a, this); }
export function compareTagsForSort(...a) { return R.call(K, 'compareTagsForSort', a, this); }
export function createTagInput(...a) { return R.call(K, 'createTagInput', a, this); }
export function createTagMapFromList(...a) { return R.call(K, 'createTagMapFromList', a, this); }
export function filterByTagState(...a) { return R.call(K, 'filterByTagState', a, this); }
export function getTagBlock(...a) { return R.call(K, 'getTagBlock', a, this); }
export function getTagKeyForEntity(...a) { return R.call(K, 'getTagKeyForEntity', a, this); }
export function getTagKeyForEntityElement(...a) { return R.call(K, 'getTagKeyForEntityElement', a, this); }
export function getTagsList(...a) { return R.call(K, 'getTagsList', a, this); }
export function importTags(...a) { return R.call(K, 'importTags', a, this); }
export function initTags(...a) { return R.call(K, 'initTags', a, this); }
export function isBogusFolder(...a) { return R.call(K, 'isBogusFolder', a, this); }
export function isBogusFolderOpen(...a) { return R.call(K, 'isBogusFolderOpen', a, this); }
export function loadTagsSettings(...a) { return R.call(K, 'loadTagsSettings', a, this); }
export function printTagFilters(...a) { return R.call(K, 'printTagFilters', a, this); }
export function printTagList(...a) { return R.call(K, 'printTagList', a, this); }
export function removeTagFromEntity(...a) { return R.call(K, 'removeTagFromEntity', a, this); }
export function removeTagFromMap(...a) { return R.call(K, 'removeTagFromMap', a, this); }
export function renameTagKey(...a) { return R.call(K, 'renameTagKey', a, this); }
export function searchCharByName(...a) { return R.call(K, 'searchCharByName', a, this); }
export function sortTags(...a) { return R.call(K, 'sortTags', a, this); }
