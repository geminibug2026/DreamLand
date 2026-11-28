// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/extensions";
export let EMPTY_AUTHOR = R.get(K, 'EMPTY_AUTHOR'),
  ModuleWorkerWrapper = R.get(K, 'ModuleWorkerWrapper'),
  UNSET_VALUE = R.get(K, 'UNSET_VALUE'),
  extensionNames = R.get(K, 'extensionNames'),
  extensionTypes = R.get(K, 'extensionTypes'),
  extension_settings = R.get(K, 'extension_settings'),
  getApiUrl = R.get(K, 'getApiUrl'),
  getContext = R.get(K, 'getContext'),
  isOfficialExtension = R.get(K, 'isOfficialExtension'),
  modules = R.get(K, 'modules');
R.live(K, () => { EMPTY_AUTHOR = R.get(K, 'EMPTY_AUTHOR'); ModuleWorkerWrapper = R.get(K, 'ModuleWorkerWrapper'); UNSET_VALUE = R.get(K, 'UNSET_VALUE'); extensionNames = R.get(K, 'extensionNames'); extensionTypes = R.get(K, 'extensionTypes'); extension_settings = R.get(K, 'extension_settings'); getApiUrl = R.get(K, 'getApiUrl'); getContext = R.get(K, 'getContext'); isOfficialExtension = R.get(K, 'isOfficialExtension'); modules = R.get(K, 'modules'); });
export function cancelDebouncedMetadataSave(...a) { return R.call(K, 'cancelDebouncedMetadataSave', a, this); }
export function deleteExtension(...a) { return R.call(K, 'deleteExtension', a, this); }
export function disableExtension(...a) { return R.call(K, 'disableExtension', a, this); }
export function doDailyExtensionUpdatesCheck(...a) { return R.call(K, 'doDailyExtensionUpdatesCheck', a, this); }
export function doExtrasFetch(...a) { return R.call(K, 'doExtrasFetch', a, this); }
export function enableExtension(...a) { return R.call(K, 'enableExtension', a, this); }
export function findExtension(...a) { return R.call(K, 'findExtension', a, this); }
export function getAuthorFromUrl(...a) { return R.call(K, 'getAuthorFromUrl', a, this); }
export function getExtensionManifest(...a) { return R.call(K, 'getExtensionManifest', a, this); }
export function initExtensions(...a) { return R.call(K, 'initExtensions', a, this); }
export function installExtension(...a) { return R.call(K, 'installExtension', a, this); }
export function loadExtensionSettings(...a) { return R.call(K, 'loadExtensionSettings', a, this); }
export function openThirdPartyExtensionMenu(...a) { return R.call(K, 'openThirdPartyExtensionMenu', a, this); }
export function renderExtensionTemplate(...a) { return R.call(K, 'renderExtensionTemplate', a, this); }
export function renderExtensionTemplateAsync(...a) { return R.call(K, 'renderExtensionTemplateAsync', a, this); }
export function runGenerationInterceptors(...a) { return R.call(K, 'runGenerationInterceptors', a, this); }
export function saveMetadataDebounced(...a) { return R.call(K, 'saveMetadataDebounced', a, this); }
export function writeExtensionField(...a) { return R.call(K, 'writeExtensionField', a, this); }
export function writeExtensionFieldBulk(...a) { return R.call(K, 'writeExtensionFieldBulk', a, this); }
