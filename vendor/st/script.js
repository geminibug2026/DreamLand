// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "script";
export let ANIMATION_DURATION_DEFAULT = R.get(K, 'ANIMATION_DURATION_DEFAULT'),
  CLIENT_VERSION = R.get(K, 'CLIENT_VERSION'),
  CONNECT_API_MAP = R.get(K, 'CONNECT_API_MAP'),
  DEFAULT_PRINT_TIMEOUT = R.get(K, 'DEFAULT_PRINT_TIMEOUT'),
  DEFAULT_SAVE_EDIT_TIMEOUT = R.get(K, 'DEFAULT_SAVE_EDIT_TIMEOUT'),
  MAX_INJECTION_DEPTH = R.get(K, 'MAX_INJECTION_DEPTH'),
  UNIQUE_APIS = R.get(K, 'UNIQUE_APIS'),
  abortStatusCheck = R.get(K, 'abortStatusCheck'),
  active_character = R.get(K, 'active_character'),
  active_group = R.get(K, 'active_group'),
  amount_gen = R.get(K, 'amount_gen'),
  animation_duration = R.get(K, 'animation_duration'),
  animation_easing = R.get(K, 'animation_easing'),
  charDragDropHandler = R.get(K, 'charDragDropHandler'),
  characterGroupOverlay = R.get(K, 'characterGroupOverlay'),
  characters = R.get(K, 'characters'),
  chat = R.get(K, 'chat'),
  chatDragDropHandler = R.get(K, 'chatDragDropHandler'),
  chatElement = R.get(K, 'chatElement'),
  chat_metadata = R.get(K, 'chat_metadata'),
  clearItemizedPrompts = R.get(K, 'clearItemizedPrompts'),
  comment_avatar = R.get(K, 'comment_avatar'),
  converter = R.get(K, 'converter'),
  countOccurrences = R.get(K, 'countOccurrences'),
  create_save = R.get(K, 'create_save'),
  default_avatar = R.get(K, 'default_avatar'),
  default_user_avatar = R.get(K, 'default_user_avatar'),
  deleteItemizedPrompts = R.get(K, 'deleteItemizedPrompts'),
  depth_prompt_depth_default = R.get(K, 'depth_prompt_depth_default'),
  depth_prompt_role_default = R.get(K, 'depth_prompt_role_default'),
  displayVersion = R.get(K, 'displayVersion'),
  entitiesFilter = R.get(K, 'entitiesFilter'),
  eventSource = R.get(K, 'eventSource'),
  event_types = R.get(K, 'event_types'),
  extension_prompt_roles = R.get(K, 'extension_prompt_roles'),
  extension_prompt_types = R.get(K, 'extension_prompt_types'),
  extension_prompts = R.get(K, 'extension_prompts'),
  findItemizedPromptSet = R.get(K, 'findItemizedPromptSet'),
  getSystemMessageByType = R.get(K, 'getSystemMessageByType'),
  getUserAvatar = R.get(K, 'getUserAvatar'),
  getUserAvatars = R.get(K, 'getUserAvatars'),
  isChatSaving = R.get(K, 'isChatSaving'),
  isGenerating = R.get(K, 'isGenerating'),
  isOdd = R.get(K, 'isOdd'),
  is_send_press = R.get(K, 'is_send_press'),
  itemizedParams = R.get(K, 'itemizedParams'),
  itemizedPrompts = R.get(K, 'itemizedPrompts'),
  koboldai_setting_names = R.get(K, 'koboldai_setting_names'),
  koboldai_settings = R.get(K, 'koboldai_settings'),
  lastSwipeInfo = R.get(K, 'lastSwipeInfo'),
  loadItemizedPrompts = R.get(K, 'loadItemizedPrompts'),
  main_api = R.get(K, 'main_api'),
  max_context = R.get(K, 'max_context'),
  menu_type = R.get(K, 'menu_type'),
  mesForShowdownParse = R.get(K, 'mesForShowdownParse'),
  nai_settings = R.get(K, 'nai_settings'),
  name1 = R.get(K, 'name1'),
  name2 = R.get(K, 'name2'),
  neutralCharacterName = R.get(K, 'neutralCharacterName'),
  novelai_setting_names = R.get(K, 'novelai_setting_names'),
  novelai_settings = R.get(K, 'novelai_settings'),
  online_status = R.get(K, 'online_status'),
  printCharactersDebounced = R.get(K, 'printCharactersDebounced'),
  promptItemize = R.get(K, 'promptItemize'),
  recentSwipes = R.get(K, 'recentSwipes'),
  reloadChatMutex = R.get(K, 'reloadChatMutex'),
  reloadCurrentChat = R.get(K, 'reloadCurrentChat'),
  renderTemplate = R.get(K, 'renderTemplate'),
  replaceItemizedPromptText = R.get(K, 'replaceItemizedPromptText'),
  saveCharacterDebounced = R.get(K, 'saveCharacterDebounced'),
  saveItemizedPrompts = R.get(K, 'saveItemizedPrompts'),
  saveSettingsDebounced = R.get(K, 'saveSettingsDebounced'),
  selected_button = R.get(K, 'selected_button'),
  sendSystemMessage = R.get(K, 'sendSystemMessage'),
  setUserAvatar = R.get(K, 'setUserAvatar'),
  settings = R.get(K, 'settings'),
  settingsReady = R.get(K, 'settingsReady'),
  streamingProcessor = R.get(K, 'streamingProcessor'),
  swipeState = R.get(K, 'swipeState'),
  swipesHidden = R.get(K, 'swipesHidden'),
  systemUserName = R.get(K, 'systemUserName'),
  system_avatar = R.get(K, 'system_avatar'),
  system_message_types = R.get(K, 'system_message_types'),
  system_messages = R.get(K, 'system_messages'),
  talkativeness_default = R.get(K, 'talkativeness_default'),
  this_chid = R.get(K, 'this_chid'),
  token = R.get(K, 'token'),
  user_avatar = R.get(K, 'user_avatar');
R.live(K, () => { ANIMATION_DURATION_DEFAULT = R.get(K, 'ANIMATION_DURATION_DEFAULT'); CLIENT_VERSION = R.get(K, 'CLIENT_VERSION'); CONNECT_API_MAP = R.get(K, 'CONNECT_API_MAP'); DEFAULT_PRINT_TIMEOUT = R.get(K, 'DEFAULT_PRINT_TIMEOUT'); DEFAULT_SAVE_EDIT_TIMEOUT = R.get(K, 'DEFAULT_SAVE_EDIT_TIMEOUT'); MAX_INJECTION_DEPTH = R.get(K, 'MAX_INJECTION_DEPTH'); UNIQUE_APIS = R.get(K, 'UNIQUE_APIS'); abortStatusCheck = R.get(K, 'abortStatusCheck'); active_character = R.get(K, 'active_character'); active_group = R.get(K, 'active_group'); amount_gen = R.get(K, 'amount_gen'); animation_duration = R.get(K, 'animation_duration'); animation_easing = R.get(K, 'animation_easing'); charDragDropHandler = R.get(K, 'charDragDropHandler'); characterGroupOverlay = R.get(K, 'characterGroupOverlay'); characters = R.get(K, 'characters'); chat = R.get(K, 'chat'); chatDragDropHandler = R.get(K, 'chatDragDropHandler'); chatElement = R.get(K, 'chatElement'); chat_metadata = R.get(K, 'chat_metadata'); clearItemizedPrompts = R.get(K, 'clearItemizedPrompts'); comment_avatar = R.get(K, 'comment_avatar'); converter = R.get(K, 'converter'); countOccurrences = R.get(K, 'countOccurrences'); create_save = R.get(K, 'create_save'); default_avatar = R.get(K, 'default_avatar'); default_user_avatar = R.get(K, 'default_user_avatar'); deleteItemizedPrompts = R.get(K, 'deleteItemizedPrompts'); depth_prompt_depth_default = R.get(K, 'depth_prompt_depth_default'); depth_prompt_role_default = R.get(K, 'depth_prompt_role_default'); displayVersion = R.get(K, 'displayVersion'); entitiesFilter = R.get(K, 'entitiesFilter'); eventSource = R.get(K, 'eventSource'); event_types = R.get(K, 'event_types'); extension_prompt_roles = R.get(K, 'extension_prompt_roles'); extension_prompt_types = R.get(K, 'extension_prompt_types'); extension_prompts = R.get(K, 'extension_prompts'); findItemizedPromptSet = R.get(K, 'findItemizedPromptSet'); getSystemMessageByType = R.get(K, 'getSystemMessageByType'); getUserAvatar = R.get(K, 'getUserAvatar'); getUserAvatars = R.get(K, 'getUserAvatars'); isChatSaving = R.get(K, 'isChatSaving'); isGenerating = R.get(K, 'isGenerating'); isOdd = R.get(K, 'isOdd'); is_send_press = R.get(K, 'is_send_press'); itemizedParams = R.get(K, 'itemizedParams'); itemizedPrompts = R.get(K, 'itemizedPrompts'); koboldai_setting_names = R.get(K, 'koboldai_setting_names'); koboldai_settings = R.get(K, 'koboldai_settings'); lastSwipeInfo = R.get(K, 'lastSwipeInfo'); loadItemizedPrompts = R.get(K, 'loadItemizedPrompts'); main_api = R.get(K, 'main_api'); max_context = R.get(K, 'max_context'); menu_type = R.get(K, 'menu_type'); mesForShowdownParse = R.get(K, 'mesForShowdownParse'); nai_settings = R.get(K, 'nai_settings'); name1 = R.get(K, 'name1'); name2 = R.get(K, 'name2'); neutralCharacterName = R.get(K, 'neutralCharacterName'); novelai_setting_names = R.get(K, 'novelai_setting_names'); novelai_settings = R.get(K, 'novelai_settings'); online_status = R.get(K, 'online_status'); printCharactersDebounced = R.get(K, 'printCharactersDebounced'); promptItemize = R.get(K, 'promptItemize'); recentSwipes = R.get(K, 'recentSwipes'); reloadChatMutex = R.get(K, 'reloadChatMutex'); reloadCurrentChat = R.get(K, 'reloadCurrentChat'); renderTemplate = R.get(K, 'renderTemplate'); replaceItemizedPromptText = R.get(K, 'replaceItemizedPromptText'); saveCharacterDebounced = R.get(K, 'saveCharacterDebounced'); saveItemizedPrompts = R.get(K, 'saveItemizedPrompts'); saveSettingsDebounced = R.get(K, 'saveSettingsDebounced'); selected_button = R.get(K, 'selected_button'); sendSystemMessage = R.get(K, 'sendSystemMessage'); setUserAvatar = R.get(K, 'setUserAvatar'); settings = R.get(K, 'settings'); settingsReady = R.get(K, 'settingsReady'); streamingProcessor = R.get(K, 'streamingProcessor'); swipeState = R.get(K, 'swipeState'); swipesHidden = R.get(K, 'swipesHidden'); systemUserName = R.get(K, 'systemUserName'); system_avatar = R.get(K, 'system_avatar'); system_message_types = R.get(K, 'system_message_types'); system_messages = R.get(K, 'system_messages'); talkativeness_default = R.get(K, 'talkativeness_default'); this_chid = R.get(K, 'this_chid'); token = R.get(K, 'token'); user_avatar = R.get(K, 'user_avatar'); });
export function Generate(...a) { return R.call(K, 'Generate', a, this); }
export function activateSendButtons(...a) { return R.call(K, 'activateSendButtons', a, this); }
export function addCopyToCodeBlocks(...a) { return R.call(K, 'addCopyToCodeBlocks', a, this); }
export function addOneMessage(...a) { return R.call(K, 'addOneMessage', a, this); }
export function appendImageToMessage(...a) { return R.call(K, 'appendImageToMessage', a, this); }
export function appendMediaToMessage(...a) { return R.call(K, 'appendMediaToMessage', a, this); }
export function baseChatReplace(...a) { return R.call(K, 'baseChatReplace', a, this); }
export function buildAvatarList(...a) { return R.call(K, 'buildAvatarList', a, this); }
export function callPopup(...a) { return R.call(K, 'callPopup', a, this); }
export function cancelDebouncedChatSave(...a) { return R.call(K, 'cancelDebouncedChatSave', a, this); }
export function cancelStatusCheck(...a) { return R.call(K, 'cancelStatusCheck', a, this); }
export function cancelTtsPlay(...a) { return R.call(K, 'cancelTtsPlay', a, this); }
export function changeMainAPI(...a) { return R.call(K, 'changeMainAPI', a, this); }
export function characterToEntity(...a) { return R.call(K, 'characterToEntity', a, this); }
export function cleanUpMessage(...a) { return R.call(K, 'cleanUpMessage', a, this); }
export function clearChat(...a) { return R.call(K, 'clearChat', a, this); }
export function closeCurrentChat(...a) { return R.call(K, 'closeCurrentChat', a, this); }
export function closeMessageEditor(...a) { return R.call(K, 'closeMessageEditor', a, this); }
export function createLazyFields(...a) { return R.call(K, 'createLazyFields', a, this); }
export function createModelIcon(...a) { return R.call(K, 'createModelIcon', a, this); }
export function createOrEditCharacter(...a) { return R.call(K, 'createOrEditCharacter', a, this); }
export function createRawPrompt(...a) { return R.call(K, 'createRawPrompt', a, this); }
export function deactivateSendButtons(...a) { return R.call(K, 'deactivateSendButtons', a, this); }
export function deleteCharacter(...a) { return R.call(K, 'deleteCharacter', a, this); }
export function deleteCharacterChatByName(...a) { return R.call(K, 'deleteCharacterChatByName', a, this); }
export function deleteLastMessage(...a) { return R.call(K, 'deleteLastMessage', a, this); }
export function deleteMessage(...a) { return R.call(K, 'deleteMessage', a, this); }
export function deleteSwipe(...a) { return R.call(K, 'deleteSwipe', a, this); }
export function displayOnlineStatus(...a) { return R.call(K, 'displayOnlineStatus', a, this); }
export function displayPastChats(...a) { return R.call(K, 'displayPastChats', a, this); }
export function doNavbarIconClick(...a) { return R.call(K, 'doNavbarIconClick', a, this); }
export function doNewChat(...a) { return R.call(K, 'doNewChat', a, this); }
export function duplicateCharacter(...a) { return R.call(K, 'duplicateCharacter', a, this); }
export function ensureMessageMediaIsArray(...a) { return R.call(K, 'ensureMessageMediaIsArray', a, this); }
export function ensureSwipes(...a) { return R.call(K, 'ensureSwipes', a, this); }
export function extractJsonFromData(...a) { return R.call(K, 'extractJsonFromData', a, this); }
export function extractMessageBias(...a) { return R.call(K, 'extractMessageBias', a, this); }
export function extractMessageFromData(...a) { return R.call(K, 'extractMessageFromData', a, this); }
export function formatCharacterAvatar(...a) { return R.call(K, 'formatCharacterAvatar', a, this); }
export function generateQuietPrompt(...a) { return R.call(K, 'generateQuietPrompt', a, this); }
export function generateRaw(...a) { return R.call(K, 'generateRaw', a, this); }
export function generateRawData(...a) { return R.call(K, 'generateRawData', a, this); }
export function getBiasStrings(...a) { return R.call(K, 'getBiasStrings', a, this); }
export function getCharacterAvatar(...a) { return R.call(K, 'getCharacterAvatar', a, this); }
export function getCharacterCardFields(...a) { return R.call(K, 'getCharacterCardFields', a, this); }
export function getCharacterCardFieldsLazy(...a) { return R.call(K, 'getCharacterCardFieldsLazy', a, this); }
export function getCharacterSource(...a) { return R.call(K, 'getCharacterSource', a, this); }
export function getCharacters(...a) { return R.call(K, 'getCharacters', a, this); }
export function getChat(...a) { return R.call(K, 'getChat', a, this); }
export function getChatsFromFiles(...a) { return R.call(K, 'getChatsFromFiles', a, this); }
export function getCurrentChatDetails(...a) { return R.call(K, 'getCurrentChatDetails', a, this); }
export function getCurrentChatId(...a) { return R.call(K, 'getCurrentChatId', a, this); }
export function getEntitiesList(...a) { return R.call(K, 'getEntitiesList', a, this); }
export function getExtensionPrompt(...a) { return R.call(K, 'getExtensionPrompt', a, this); }
export function getExtensionPromptByName(...a) { return R.call(K, 'getExtensionPromptByName', a, this); }
export function getExtensionPromptMaxDepth(...a) { return R.call(K, 'getExtensionPromptMaxDepth', a, this); }
export function getExtensionPromptRoleByName(...a) { return R.call(K, 'getExtensionPromptRoleByName', a, this); }
export function getFirstDisplayedMessageId(...a) { return R.call(K, 'getFirstDisplayedMessageId', a, this); }
export function getGenerateUrl(...a) { return R.call(K, 'getGenerateUrl', a, this); }
export function getGeneratingApi(...a) { return R.call(K, 'getGeneratingApi', a, this); }
export function getGeneratingModel(...a) { return R.call(K, 'getGeneratingModel', a, this); }
export function getMaxContextSize(...a) { return R.call(K, 'getMaxContextSize', a, this); }
export function getMaxContextTokens(...a) { return R.call(K, 'getMaxContextTokens', a, this); }
export function getMaxPromptTokens(...a) { return R.call(K, 'getMaxPromptTokens', a, this); }
export function getMaxResponseTokens(...a) { return R.call(K, 'getMaxResponseTokens', a, this); }
export function getMediaDisplay(...a) { return R.call(K, 'getMediaDisplay', a, this); }
export function getMediaIndex(...a) { return R.call(K, 'getMediaIndex', a, this); }
export function getNextMessageId(...a) { return R.call(K, 'getNextMessageId', a, this); }
export function getOneCharacter(...a) { return R.call(K, 'getOneCharacter', a, this); }
export function getOverswipeBehavior(...a) { return R.call(K, 'getOverswipeBehavior', a, this); }
export function getPastCharacterChats(...a) { return R.call(K, 'getPastCharacterChats', a, this); }
export function getRequestHeaders(...a) { return R.call(K, 'getRequestHeaders', a, this); }
export function getSettings(...a) { return R.call(K, 'getSettings', a, this); }
export function getSlideToggleOptions(...a) { return R.call(K, 'getSlideToggleOptions', a, this); }
export function getStoppingStrings(...a) { return R.call(K, 'getStoppingStrings', a, this); }
export function getThumbnailUrl(...a) { return R.call(K, 'getThumbnailUrl', a, this); }
export function groupToEntity(...a) { return R.call(K, 'groupToEntity', a, this); }
export function handleDeleteCharacter(...a) { return R.call(K, 'handleDeleteCharacter', a, this); }
export function hideSwipeButtons(...a) { return R.call(K, 'hideSwipeButtons', a, this); }
export function importCharacterChat(...a) { return R.call(K, 'importCharacterChat', a, this); }
export function isMessageSwipeable(...a) { return R.call(K, 'isMessageSwipeable', a, this); }
export function isStreamingEnabled(...a) { return R.call(K, 'isStreamingEnabled', a, this); }
export function isSwipingAllowed(...a) { return R.call(K, 'isSwipingAllowed', a, this); }
export function messageEdit(...a) { return R.call(K, 'messageEdit', a, this); }
export function messageFormatting(...a) { return R.call(K, 'messageFormatting', a, this); }
export function newAssistantChat(...a) { return R.call(K, 'newAssistantChat', a, this); }
export function openCharacterChat(...a) { return R.call(K, 'openCharacterChat', a, this); }
export function parseMesExamples(...a) { return R.call(K, 'parseMesExamples', a, this); }
export function pingServer(...a) { return R.call(K, 'pingServer', a, this); }
export function printCharacters(...a) { return R.call(K, 'printCharacters', a, this); }
export function printMessages(...a) { return R.call(K, 'printMessages', a, this); }
export function processCommands(...a) { return R.call(K, 'processCommands', a, this); }
export function processDroppedFiles(...a) { return R.call(K, 'processDroppedFiles', a, this); }
export function redisplayChat(...a) { return R.call(K, 'redisplayChat', a, this); }
export function refreshSwipeButtons(...a) { return R.call(K, 'refreshSwipeButtons', a, this); }
export function reloadCurrentChatUnsafe(...a) { return R.call(K, 'reloadCurrentChatUnsafe', a, this); }
export function reloadMarkdownProcessor(...a) { return R.call(K, 'reloadMarkdownProcessor', a, this); }
export function removeDepthPrompts(...a) { return R.call(K, 'removeDepthPrompts', a, this); }
export function removeMacros(...a) { return R.call(K, 'removeMacros', a, this); }
export function renameCharacter(...a) { return R.call(K, 'renameCharacter', a, this); }
export function renameChat(...a) { return R.call(K, 'renameChat', a, this); }
export function renameGroupOrCharacterChat(...a) { return R.call(K, 'renameGroupOrCharacterChat', a, this); }
export function replaceCurrentChat(...a) { return R.call(K, 'replaceCurrentChat', a, this); }
export function resetChatState(...a) { return R.call(K, 'resetChatState', a, this); }
export function resultCheckStatus(...a) { return R.call(K, 'resultCheckStatus', a, this); }
export function saveChat(...a) { return R.call(K, 'saveChat', a, this); }
export function saveChatConditional(...a) { return R.call(K, 'saveChatConditional', a, this); }
export function saveChatDebounced(...a) { return R.call(K, 'saveChatDebounced', a, this); }
export function saveMetadata(...a) { return R.call(K, 'saveMetadata', a, this); }
export function saveReply(...a) { return R.call(K, 'saveReply', a, this); }
export function saveSettings(...a) { return R.call(K, 'saveSettings', a, this); }
export function scrollChatToBottom(...a) { return R.call(K, 'scrollChatToBottom', a, this); }
export function scrollOnMediaLoad(...a) { return R.call(K, 'scrollOnMediaLoad', a, this); }
export function selectCharacterById(...a) { return R.call(K, 'selectCharacterById', a, this); }
export function selectRightMenuWithAnimation(...a) { return R.call(K, 'selectRightMenuWithAnimation', a, this); }
export function select_rm_info(...a) { return R.call(K, 'select_rm_info', a, this); }
export function select_selected_character(...a) { return R.call(K, 'select_selected_character', a, this); }
export function sendGenerationRequest(...a) { return R.call(K, 'sendGenerationRequest', a, this); }
export function sendMessageAsUser(...a) { return R.call(K, 'sendMessageAsUser', a, this); }
export function sendStreamingRequest(...a) { return R.call(K, 'sendStreamingRequest', a, this); }
export function sendTextareaMessage(...a) { return R.call(K, 'sendTextareaMessage', a, this); }
export function setActiveCharacter(...a) { return R.call(K, 'setActiveCharacter', a, this); }
export function setActiveGroup(...a) { return R.call(K, 'setActiveGroup', a, this); }
export function setAnimationDuration(...a) { return R.call(K, 'setAnimationDuration', a, this); }
export function setCharacterId(...a) { return R.call(K, 'setCharacterId', a, this); }
export function setCharacterName(...a) { return R.call(K, 'setCharacterName', a, this); }
export function setCharacterSettingsOverrides(...a) { return R.call(K, 'setCharacterSettingsOverrides', a, this); }
export function setEditedMessageId(...a) { return R.call(K, 'setEditedMessageId', a, this); }
export function setExtensionPrompt(...a) { return R.call(K, 'setExtensionPrompt', a, this); }
export function setExternalAbortController(...a) { return R.call(K, 'setExternalAbortController', a, this); }
export function setGenerationParamsFromPreset(...a) { return R.call(K, 'setGenerationParamsFromPreset', a, this); }
export function setGenerationProgress(...a) { return R.call(K, 'setGenerationProgress', a, this); }
export function setMenuType(...a) { return R.call(K, 'setMenuType', a, this); }
export function setOnlineStatus(...a) { return R.call(K, 'setOnlineStatus', a, this); }
export function setScenarioOverride(...a) { return R.call(K, 'setScenarioOverride', a, this); }
export function setSendButtonState(...a) { return R.call(K, 'setSendButtonState', a, this); }
export function setUserName(...a) { return R.call(K, 'setUserName', a, this); }
export function shouldAutoContinue(...a) { return R.call(K, 'shouldAutoContinue', a, this); }
export function showMoreMessages(...a) { return R.call(K, 'showMoreMessages', a, this); }
export function showSwipeButtons(...a) { return R.call(K, 'showSwipeButtons', a, this); }
export function startStatusLoading(...a) { return R.call(K, 'startStatusLoading', a, this); }
export function stopGeneration(...a) { return R.call(K, 'stopGeneration', a, this); }
export function stopStatusLoading(...a) { return R.call(K, 'stopStatusLoading', a, this); }
export function substituteParams(...a) { return R.call(K, 'substituteParams', a, this); }
export function substituteParamsExtended(...a) { return R.call(K, 'substituteParamsExtended', a, this); }
export function substituteParamsLegacy(...a) { return R.call(K, 'substituteParamsLegacy', a, this); }
export function swipe(...a) { return R.call(K, 'swipe', a, this); }
export function swipe_left(...a) { return R.call(K, 'swipe_left', a, this); }
export function swipe_right(...a) { return R.call(K, 'swipe_right', a, this); }
export function syncMesToSwipe(...a) { return R.call(K, 'syncMesToSwipe', a, this); }
export function syncSwipeToMes(...a) { return R.call(K, 'syncSwipeToMes', a, this); }
export function tagToEntity(...a) { return R.call(K, 'tagToEntity', a, this); }
export function triggerAutoContinue(...a) { return R.call(K, 'triggerAutoContinue', a, this); }
export function unshallowCharacter(...a) { return R.call(K, 'unshallowCharacter', a, this); }
export function updateChatMetadata(...a) { return R.call(K, 'updateChatMetadata', a, this); }
export function updateEditArrowClasses(...a) { return R.call(K, 'updateEditArrowClasses', a, this); }
export function updateMessageBlock(...a) { return R.call(K, 'updateMessageBlock', a, this); }
export function updateMessageElement(...a) { return R.call(K, 'updateMessageElement', a, this); }
export function updateRemoteChatName(...a) { return R.call(K, 'updateRemoteChatName', a, this); }
export function updateSwipeCounter(...a) { return R.call(K, 'updateSwipeCounter', a, this); }
export function updateViewMessageIds(...a) { return R.call(K, 'updateViewMessageIds', a, this); }
