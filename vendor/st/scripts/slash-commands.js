// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/slash-commands";
export let COMMENT_NAME_DEFAULT = R.get(K, 'COMMENT_NAME_DEFAULT'),
  CONNECT_API_MAP = R.get(K, 'CONNECT_API_MAP'),
  UNIQUE_APIS = R.get(K, 'UNIQUE_APIS'),
  commandsFromChatInputAbortController = R.get(K, 'commandsFromChatInputAbortController'),
  getSlashCommandsHelp = R.get(K, 'getSlashCommandsHelp'),
  isExecutingCommandsFromChatInput = R.get(K, 'isExecutingCommandsFromChatInput'),
  parser = R.get(K, 'parser'),
  registerSlashCommand = R.get(K, 'registerSlashCommand');
R.live(K, () => { COMMENT_NAME_DEFAULT = R.get(K, 'COMMENT_NAME_DEFAULT'); CONNECT_API_MAP = R.get(K, 'CONNECT_API_MAP'); UNIQUE_APIS = R.get(K, 'UNIQUE_APIS'); commandsFromChatInputAbortController = R.get(K, 'commandsFromChatInputAbortController'); getSlashCommandsHelp = R.get(K, 'getSlashCommandsHelp'); isExecutingCommandsFromChatInput = R.get(K, 'isExecutingCommandsFromChatInput'); parser = R.get(K, 'parser'); registerSlashCommand = R.get(K, 'registerSlashCommand'); });
export function activateScriptButtons(...a) { return R.call(K, 'activateScriptButtons', a, this); }
export function deactivateScriptButtons(...a) { return R.call(K, 'deactivateScriptButtons', a, this); }
export function executeSlashCommands(...a) { return R.call(K, 'executeSlashCommands', a, this); }
export function executeSlashCommandsOnChatInput(...a) { return R.call(K, 'executeSlashCommandsOnChatInput', a, this); }
export function executeSlashCommandsWithOptions(...a) { return R.call(K, 'executeSlashCommandsWithOptions', a, this); }
export function generateSystemMessage(...a) { return R.call(K, 'generateSystemMessage', a, this); }
export function getNameAndAvatarForMessage(...a) { return R.call(K, 'getNameAndAvatarForMessage', a, this); }
export function initDefaultSlashCommands(...a) { return R.call(K, 'initDefaultSlashCommands', a, this); }
export function initSlashCommandAutoComplete(...a) { return R.call(K, 'initSlashCommandAutoComplete', a, this); }
export function pauseScriptExecution(...a) { return R.call(K, 'pauseScriptExecution', a, this); }
export function processChatSlashCommands(...a) { return R.call(K, 'processChatSlashCommands', a, this); }
export function promptQuietForLoudResponse(...a) { return R.call(K, 'promptQuietForLoudResponse', a, this); }
export function sendMessageAs(...a) { return R.call(K, 'sendMessageAs', a, this); }
export function sendNarratorMessage(...a) { return R.call(K, 'sendNarratorMessage', a, this); }
export function setSlashCommandAutoComplete(...a) { return R.call(K, 'setSlashCommandAutoComplete', a, this); }
export function stopScriptExecution(...a) { return R.call(K, 'stopScriptExecution', a, this); }
export function validateArrayArg(...a) { return R.call(K, 'validateArrayArg', a, this); }
export function validateArrayArgString(...a) { return R.call(K, 'validateArrayArgString', a, this); }
