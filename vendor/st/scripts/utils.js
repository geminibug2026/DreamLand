// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/utils";
export let PAGINATION_TEMPLATE = R.get(K, 'PAGINATION_TEMPLATE'),
  RateLimiter = R.get(K, 'RateLimiter'),
  Stopwatch = R.get(K, 'Stopwatch'),
  clamp = R.get(K, 'clamp'),
  localizePagination = R.get(K, 'localizePagination'),
  navigation_option = R.get(K, 'navigation_option'),
  paginationDropdownChangeHandler = R.get(K, 'paginationDropdownChangeHandler'),
  renderPaginationDropdown = R.get(K, 'renderPaginationDropdown'),
  shiftDownByOne = R.get(K, 'shiftDownByOne'),
  shiftUpByOne = R.get(K, 'shiftUpByOne'),
  supportedImageMimeTypes = R.get(K, 'supportedImageMimeTypes');
R.live(K, () => { PAGINATION_TEMPLATE = R.get(K, 'PAGINATION_TEMPLATE'); RateLimiter = R.get(K, 'RateLimiter'); Stopwatch = R.get(K, 'Stopwatch'); clamp = R.get(K, 'clamp'); localizePagination = R.get(K, 'localizePagination'); navigation_option = R.get(K, 'navigation_option'); paginationDropdownChangeHandler = R.get(K, 'paginationDropdownChangeHandler'); renderPaginationDropdown = R.get(K, 'renderPaginationDropdown'); shiftDownByOne = R.get(K, 'shiftDownByOne'); shiftUpByOne = R.get(K, 'shiftUpByOne'); supportedImageMimeTypes = R.get(K, 'supportedImageMimeTypes'); });
export function addLongPressEvent(...a) { return R.call(K, 'addLongPressEvent', a, this); }
export function arraysEqual(...a) { return R.call(K, 'arraysEqual', a, this); }
export function bufferToBase64(...a) { return R.call(K, 'bufferToBase64', a, this); }
export function calculateThumbnailSize(...a) { return R.call(K, 'calculateThumbnailSize', a, this); }
export function canUseNegativeLookbehind(...a) { return R.call(K, 'canUseNegativeLookbehind', a, this); }
export function cancelDebounce(...a) { return R.call(K, 'cancelDebounce', a, this); }
export function checkOverwriteExistingData(...a) { return R.call(K, 'checkOverwriteExistingData', a, this); }
export function clearInfoBlock(...a) { return R.call(K, 'clearInfoBlock', a, this); }
export function collapseSpaces(...a) { return R.call(K, 'collapseSpaces', a, this); }
export function compareIgnoreCaseAndAccents(...a) { return R.call(K, 'compareIgnoreCaseAndAccents', a, this); }
export function convertImageFile(...a) { return R.call(K, 'convertImageFile', a, this); }
export function convertTextToBase64(...a) { return R.call(K, 'convertTextToBase64', a, this); }
export function convertValueType(...a) { return R.call(K, 'convertValueType', a, this); }
export function copyText(...a) { return R.call(K, 'copyText', a, this); }
export function countOccurrences(...a) { return R.call(K, 'countOccurrences', a, this); }
export function createThumbnail(...a) { return R.call(K, 'createThumbnail', a, this); }
export function createTimeout(...a) { return R.call(K, 'createTimeout', a, this); }
export function debounce(...a) { return R.call(K, 'debounce', a, this); }
export function debounceAsync(...a) { return R.call(K, 'debounceAsync', a, this); }
export function debouncedThrottle(...a) { return R.call(K, 'debouncedThrottle', a, this); }
export function deepMerge(...a) { return R.call(K, 'deepMerge', a, this); }
export function delay(...a) { return R.call(K, 'delay', a, this); }
export function deleteValueByPath(...a) { return R.call(K, 'deleteValueByPath', a, this); }
export function download(...a) { return R.call(K, 'download', a, this); }
export function dynamicSelect2DataViaAjax(...a) { return R.call(K, 'dynamicSelect2DataViaAjax', a, this); }
export function ensureImageFormatSupported(...a) { return R.call(K, 'ensureImageFormatSupported', a, this); }
export function ensurePlainObject(...a) { return R.call(K, 'ensurePlainObject', a, this); }
export function equalsIgnoreCaseAndAccents(...a) { return R.call(K, 'equalsIgnoreCaseAndAccents', a, this); }
export function escapeHtml(...a) { return R.call(K, 'escapeHtml', a, this); }
export function escapeRegex(...a) { return R.call(K, 'escapeRegex', a, this); }
export function extractAllWords(...a) { return R.call(K, 'extractAllWords', a, this); }
export function extractDataFromPng(...a) { return R.call(K, 'extractDataFromPng', a, this); }
export function extractTextFromEpub(...a) { return R.call(K, 'extractTextFromEpub', a, this); }
export function extractTextFromHTML(...a) { return R.call(K, 'extractTextFromHTML', a, this); }
export function extractTextFromMarkdown(...a) { return R.call(K, 'extractTextFromMarkdown', a, this); }
export function extractTextFromOffice(...a) { return R.call(K, 'extractTextFromOffice', a, this); }
export function extractTextFromPDF(...a) { return R.call(K, 'extractTextFromPDF', a, this); }
export function fetchFa(...a) { return R.call(K, 'fetchFa', a, this); }
export function fetchFaFile(...a) { return R.call(K, 'fetchFaFile', a, this); }
export function findChar(...a) { return R.call(K, 'findChar', a, this); }
export function findPersona(...a) { return R.call(K, 'findPersona', a, this); }
export function flashHighlight(...a) { return R.call(K, 'flashHighlight', a, this); }
export function formatTime(...a) { return R.call(K, 'formatTime', a, this); }
export function getAudioDurationFromDataURL(...a) { return R.call(K, 'getAudioDurationFromDataURL', a, this); }
export function getBase64Async(...a) { return R.call(K, 'getBase64Async', a, this); }
export function getCharIndex(...a) { return R.call(K, 'getCharIndex', a, this); }
export function getCharaFilename(...a) { return R.call(K, 'getCharaFilename', a, this); }
export function getFileBuffer(...a) { return R.call(K, 'getFileBuffer', a, this); }
export function getFileExtension(...a) { return R.call(K, 'getFileExtension', a, this); }
export function getFileText(...a) { return R.call(K, 'getFileText', a, this); }
export function getFreeName(...a) { return R.call(K, 'getFreeName', a, this); }
export function getImageSizeFromDataURL(...a) { return R.call(K, 'getImageSizeFromDataURL', a, this); }
export function getReadableText(...a) { return R.call(K, 'getReadableText', a, this); }
export function getSanitizedFilename(...a) { return R.call(K, 'getSanitizedFilename', a, this); }
export function getSelect2OptionId(...a) { return R.call(K, 'getSelect2OptionId', a, this); }
export function getSortableDelay(...a) { return R.call(K, 'getSortableDelay', a, this); }
export function getStringHash(...a) { return R.call(K, 'getStringHash', a, this); }
export function getUniqueName(...a) { return R.call(K, 'getUniqueName', a, this); }
export function getVideoDurationFromDataURL(...a) { return R.call(K, 'getVideoDurationFromDataURL', a, this); }
export function getVideoThumbnail(...a) { return R.call(K, 'getVideoThumbnail', a, this); }
export function hasAnimation(...a) { return R.call(K, 'hasAnimation', a, this); }
export function highlightRegex(...a) { return R.call(K, 'highlightRegex', a, this); }
export function humanFileSize(...a) { return R.call(K, 'humanFileSize', a, this); }
export function importFromExternalUrl(...a) { return R.call(K, 'importFromExternalUrl', a, this); }
export function includesIgnoreCaseAndAccents(...a) { return R.call(K, 'includesIgnoreCaseAndAccents', a, this); }
export function incrementString(...a) { return R.call(K, 'incrementString', a, this); }
export function initScrollHeight(...a) { return R.call(K, 'initScrollHeight', a, this); }
export function isDataURL(...a) { return R.call(K, 'isDataURL', a, this); }
export function isDigitsOnly(...a) { return R.call(K, 'isDigitsOnly', a, this); }
export function isElementInViewport(...a) { return R.call(K, 'isElementInViewport', a, this); }
export function isExternalUrl(...a) { return R.call(K, 'isExternalUrl', a, this); }
export function isFalseBoolean(...a) { return R.call(K, 'isFalseBoolean', a, this); }
export function isObject(...a) { return R.call(K, 'isObject', a, this); }
export function isOdd(...a) { return R.call(K, 'isOdd', a, this); }
export function isSameFile(...a) { return R.call(K, 'isSameFile', a, this); }
export function isSelect2ChoiceElement(...a) { return R.call(K, 'isSelect2ChoiceElement', a, this); }
export function isSubsetOf(...a) { return R.call(K, 'isSubsetOf', a, this); }
export function isTrueBoolean(...a) { return R.call(K, 'isTrueBoolean', a, this); }
export function isUuid(...a) { return R.call(K, 'isUuid', a, this); }
export function isValidUrl(...a) { return R.call(K, 'isValidUrl', a, this); }
export function loadFileToDocument(...a) { return R.call(K, 'loadFileToDocument', a, this); }
export function logSlashCommandWarn(...a) { return R.call(K, 'logSlashCommandWarn', a, this); }
export function normalizeArray(...a) { return R.call(K, 'normalizeArray', a, this); }
export function onlyUnique(...a) { return R.call(K, 'onlyUnique', a, this); }
export function onlyUniqueJson(...a) { return R.call(K, 'onlyUniqueJson', a, this); }
export function parseJsonFile(...a) { return R.call(K, 'parseJsonFile', a, this); }
export function parseStringArray(...a) { return R.call(K, 'parseStringArray', a, this); }
export function promptForAvatarFile(...a) { return R.call(K, 'promptForAvatarFile', a, this); }
export function regexFromString(...a) { return R.call(K, 'regexFromString', a, this); }
export function removeFromArray(...a) { return R.call(K, 'removeFromArray', a, this); }
export function resetScrollHeight(...a) { return R.call(K, 'resetScrollHeight', a, this); }
export function resolveAvatarData(...a) { return R.call(K, 'resolveAvatarData', a, this); }
export function restoreCaretPosition(...a) { return R.call(K, 'restoreCaretPosition', a, this); }
export function runAfterAnimation(...a) { return R.call(K, 'runAfterAnimation', a, this); }
export function sanitizeSelector(...a) { return R.call(K, 'sanitizeSelector', a, this); }
export function saveBase64AsFile(...a) { return R.call(K, 'saveBase64AsFile', a, this); }
export function saveCaretPosition(...a) { return R.call(K, 'saveCaretPosition', a, this); }
export function select2ChoiceClickSubscribe(...a) { return R.call(K, 'select2ChoiceClickSubscribe', a, this); }
export function select2ModifyOptions(...a) { return R.call(K, 'select2ModifyOptions', a, this); }
export function setDatasetProperty(...a) { return R.call(K, 'setDatasetProperty', a, this); }
export function setInfoBlock(...a) { return R.call(K, 'setInfoBlock', a, this); }
export function setValueByPath(...a) { return R.call(K, 'setValueByPath', a, this); }
export function setupScrollToTop(...a) { return R.call(K, 'setupScrollToTop', a, this); }
export function shakeElement(...a) { return R.call(K, 'shakeElement', a, this); }
export function showFontAwesomePicker(...a) { return R.call(K, 'showFontAwesomePicker', a, this); }
export function shuffle(...a) { return R.call(K, 'shuffle', a, this); }
export function sortByCssOrder(...a) { return R.call(K, 'sortByCssOrder', a, this); }
export function sortIgnoreCaseAndAccents(...a) { return R.call(K, 'sortIgnoreCaseAndAccents', a, this); }
export function sortMoments(...a) { return R.call(K, 'sortMoments', a, this); }
export function splitRecursive(...a) { return R.call(K, 'splitRecursive', a, this); }
export function stringFormat(...a) { return R.call(K, 'stringFormat', a, this); }
export function stringToRange(...a) { return R.call(K, 'stringToRange', a, this); }
export function textValueMatcher(...a) { return R.call(K, 'textValueMatcher', a, this); }
export function throttle(...a) { return R.call(K, 'throttle', a, this); }
export function timestampToMoment(...a) { return R.call(K, 'timestampToMoment', a, this); }
export function toggleDrawer(...a) { return R.call(K, 'toggleDrawer', a, this); }
export function trimSpaces(...a) { return R.call(K, 'trimSpaces', a, this); }
export function trimToEndSentence(...a) { return R.call(K, 'trimToEndSentence', a, this); }
export function trimToStartSentence(...a) { return R.call(K, 'trimToStartSentence', a, this); }
export function urlContentToDataUri(...a) { return R.call(K, 'urlContentToDataUri', a, this); }
export function uuidv4(...a) { return R.call(K, 'uuidv4', a, this); }
export function versionCompare(...a) { return R.call(K, 'versionCompare', a, this); }
export function waitUntilCondition(...a) { return R.call(K, 'waitUntilCondition', a, this); }
