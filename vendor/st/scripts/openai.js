// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/openai";
export let ChatCompletion = R.get(K, 'ChatCompletion'),
  IdentifierNotFoundError = R.get(K, 'IdentifierNotFoundError'),
  MINIMAX_ENDPOINT = R.get(K, 'MINIMAX_ENDPOINT'),
  Message = R.get(K, 'Message'),
  MessageCollection = R.get(K, 'MessageCollection'),
  POLLINATIONS_ENDPOINT = R.get(K, 'POLLINATIONS_ENDPOINT'),
  SILICONFLOW_ENDPOINT = R.get(K, 'SILICONFLOW_ENDPOINT'),
  TokenHandler = R.get(K, 'TokenHandler'),
  ZAI_ENDPOINT = R.get(K, 'ZAI_ENDPOINT'),
  chat_completion_sources = R.get(K, 'chat_completion_sources'),
  custom_prompt_post_processing_types = R.get(K, 'custom_prompt_post_processing_types'),
  model_list = R.get(K, 'model_list'),
  oai_settings = R.get(K, 'oai_settings'),
  openai_messages_count = R.get(K, 'openai_messages_count'),
  openai_setting_names = R.get(K, 'openai_setting_names'),
  openai_settings = R.get(K, 'openai_settings'),
  promptManager = R.get(K, 'promptManager'),
  proxies = R.get(K, 'proxies'),
  reasoning_effort_types = R.get(K, 'reasoning_effort_types'),
  selected_proxy = R.get(K, 'selected_proxy'),
  settingsToUpdate = R.get(K, 'settingsToUpdate'),
  tool_reasoning_modes = R.get(K, 'tool_reasoning_modes'),
  verbosity_levels = R.get(K, 'verbosity_levels');
R.live(K, () => { ChatCompletion = R.get(K, 'ChatCompletion'); IdentifierNotFoundError = R.get(K, 'IdentifierNotFoundError'); MINIMAX_ENDPOINT = R.get(K, 'MINIMAX_ENDPOINT'); Message = R.get(K, 'Message'); MessageCollection = R.get(K, 'MessageCollection'); POLLINATIONS_ENDPOINT = R.get(K, 'POLLINATIONS_ENDPOINT'); SILICONFLOW_ENDPOINT = R.get(K, 'SILICONFLOW_ENDPOINT'); TokenHandler = R.get(K, 'TokenHandler'); ZAI_ENDPOINT = R.get(K, 'ZAI_ENDPOINT'); chat_completion_sources = R.get(K, 'chat_completion_sources'); custom_prompt_post_processing_types = R.get(K, 'custom_prompt_post_processing_types'); model_list = R.get(K, 'model_list'); oai_settings = R.get(K, 'oai_settings'); openai_messages_count = R.get(K, 'openai_messages_count'); openai_setting_names = R.get(K, 'openai_setting_names'); openai_settings = R.get(K, 'openai_settings'); promptManager = R.get(K, 'promptManager'); proxies = R.get(K, 'proxies'); reasoning_effort_types = R.get(K, 'reasoning_effort_types'); selected_proxy = R.get(K, 'selected_proxy'); settingsToUpdate = R.get(K, 'settingsToUpdate'); tool_reasoning_modes = R.get(K, 'tool_reasoning_modes'); verbosity_levels = R.get(K, 'verbosity_levels'); });
export function createGenerationParameters(...a) { return R.call(K, 'createGenerationParameters', a, this); }
export function formatWorldInfo(...a) { return R.call(K, 'formatWorldInfo', a, this); }
export function getChatCompletionModel(...a) { return R.call(K, 'getChatCompletionModel', a, this); }
export function getChatCompletionPreset(...a) { return R.call(K, 'getChatCompletionPreset', a, this); }
export function getPresetApplicationPromise(...a) { return R.call(K, 'getPresetApplicationPromise', a, this); }
export function getPromptPosition(...a) { return R.call(K, 'getPromptPosition', a, this); }
export function getPromptRole(...a) { return R.call(K, 'getPromptRole', a, this); }
export function getStreamingReply(...a) { return R.call(K, 'getStreamingReply', a, this); }
export function initOpenAI(...a) { return R.call(K, 'initOpenAI', a, this); }
export function isAudioInliningSupported(...a) { return R.call(K, 'isAudioInliningSupported', a, this); }
export function isImageInliningSupported(...a) { return R.call(K, 'isImageInliningSupported', a, this); }
export function isReasoningSignatureSupported(...a) { return R.call(K, 'isReasoningSignatureSupported', a, this); }
export function isVideoInliningSupported(...a) { return R.call(K, 'isVideoInliningSupported', a, this); }
export function loadOpenAISettings(...a) { return R.call(K, 'loadOpenAISettings', a, this); }
export function loadProxyPresets(...a) { return R.call(K, 'loadProxyPresets', a, this); }
export function parseExampleIntoIndividual(...a) { return R.call(K, 'parseExampleIntoIndividual', a, this); }
export function prepareOpenAIMessages(...a) { return R.call(K, 'prepareOpenAIMessages', a, this); }
export function sendOpenAIRequest(...a) { return R.call(K, 'sendOpenAIRequest', a, this); }
export function setOpenAIMessageExamples(...a) { return R.call(K, 'setOpenAIMessageExamples', a, this); }
export function setOpenAIMessages(...a) { return R.call(K, 'setOpenAIMessages', a, this); }
export function setupChatCompletionPromptManager(...a) { return R.call(K, 'setupChatCompletionPromptManager', a, this); }
export function tryParseStreamingError(...a) { return R.call(K, 'tryParseStreamingError', a, this); }
