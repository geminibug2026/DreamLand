// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/group-chats";
export let DEFAULT_AUTO_MODE_DELAY = R.get(K, 'DEFAULT_AUTO_MODE_DELAY'),
  groupCandidatesFilter = R.get(K, 'groupCandidatesFilter'),
  groupMembersFilter = R.get(K, 'groupMembersFilter'),
  group_activation_strategy = R.get(K, 'group_activation_strategy'),
  group_generation_id = R.get(K, 'group_generation_id'),
  group_generation_mode = R.get(K, 'group_generation_mode'),
  groups = R.get(K, 'groups'),
  hideMutedSprites = R.get(K, 'hideMutedSprites'),
  is_group_automode_enabled = R.get(K, 'is_group_automode_enabled'),
  is_group_generating = R.get(K, 'is_group_generating'),
  openGroupId = R.get(K, 'openGroupId'),
  selected_group = R.get(K, 'selected_group');
R.live(K, () => { DEFAULT_AUTO_MODE_DELAY = R.get(K, 'DEFAULT_AUTO_MODE_DELAY'); groupCandidatesFilter = R.get(K, 'groupCandidatesFilter'); groupMembersFilter = R.get(K, 'groupMembersFilter'); group_activation_strategy = R.get(K, 'group_activation_strategy'); group_generation_id = R.get(K, 'group_generation_id'); group_generation_mode = R.get(K, 'group_generation_mode'); groups = R.get(K, 'groups'); hideMutedSprites = R.get(K, 'hideMutedSprites'); is_group_automode_enabled = R.get(K, 'is_group_automode_enabled'); is_group_generating = R.get(K, 'is_group_generating'); openGroupId = R.get(K, 'openGroupId'); selected_group = R.get(K, 'selected_group'); });
export function createNewGroupChat(...a) { return R.call(K, 'createNewGroupChat', a, this); }
export function deleteGroup(...a) { return R.call(K, 'deleteGroup', a, this); }
export function deleteGroupChat(...a) { return R.call(K, 'deleteGroupChat', a, this); }
export function deleteGroupChatByName(...a) { return R.call(K, 'deleteGroupChatByName', a, this); }
export function editGroup(...a) { return R.call(K, 'editGroup', a, this); }
export function findGroupMemberId(...a) { return R.call(K, 'findGroupMemberId', a, this); }
export function generateGroupWrapper(...a) { return R.call(K, 'generateGroupWrapper', a, this); }
export function getGroupAvatar(...a) { return R.call(K, 'getGroupAvatar', a, this); }
export function getGroupBlock(...a) { return R.call(K, 'getGroupBlock', a, this); }
export function getGroupCharacterCards(...a) { return R.call(K, 'getGroupCharacterCards', a, this); }
export function getGroupCharacterCardsLazy(...a) { return R.call(K, 'getGroupCharacterCardsLazy', a, this); }
export function getGroupChat(...a) { return R.call(K, 'getGroupChat', a, this); }
export function getGroupChatNames(...a) { return R.call(K, 'getGroupChatNames', a, this); }
export function getGroupDepthPrompts(...a) { return R.call(K, 'getGroupDepthPrompts', a, this); }
export function getGroupMembers(...a) { return R.call(K, 'getGroupMembers', a, this); }
export function getGroupNames(...a) { return R.call(K, 'getGroupNames', a, this); }
export function getGroupPastChats(...a) { return R.call(K, 'getGroupPastChats', a, this); }
export function getGroups(...a) { return R.call(K, 'getGroups', a, this); }
export function importGroupChat(...a) { return R.call(K, 'importGroupChat', a, this); }
export function openGroupById(...a) { return R.call(K, 'openGroupById', a, this); }
export function openGroupChat(...a) { return R.call(K, 'openGroupChat', a, this); }
export function regenerateGroup(...a) { return R.call(K, 'regenerateGroup', a, this); }
export function renameGroupChat(...a) { return R.call(K, 'renameGroupChat', a, this); }
export function renameGroupMember(...a) { return R.call(K, 'renameGroupMember', a, this); }
export function resetSelectedGroup(...a) { return R.call(K, 'resetSelectedGroup', a, this); }
export function saveGroupBookmarkChat(...a) { return R.call(K, 'saveGroupBookmarkChat', a, this); }
export function saveGroupChat(...a) { return R.call(K, 'saveGroupChat', a, this); }
export function select_group_chats(...a) { return R.call(K, 'select_group_chats', a, this); }
export function unshallowGroupMembers(...a) { return R.call(K, 'unshallowGroupMembers', a, this); }
