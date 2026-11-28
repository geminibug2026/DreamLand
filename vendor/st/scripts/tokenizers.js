// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/tokenizers";
export let BYTES_PER_TOKEN = R.get(K, 'BYTES_PER_TOKEN'),
  CHARACTERS_PER_TOKEN_RATIO = R.get(K, 'CHARACTERS_PER_TOKEN_RATIO'),
  ENCODE_TOKENIZERS = R.get(K, 'ENCODE_TOKENIZERS'),
  TEXTGEN_TOKENIZERS = R.get(K, 'TEXTGEN_TOKENIZERS'),
  TOKENIZER_SUPPORTED_KEY = R.get(K, 'TOKENIZER_SUPPORTED_KEY'),
  TOKENIZER_WARNING_KEY = R.get(K, 'TOKENIZER_WARNING_KEY'),
  tokenizers = R.get(K, 'tokenizers');
R.live(K, () => { BYTES_PER_TOKEN = R.get(K, 'BYTES_PER_TOKEN'); CHARACTERS_PER_TOKEN_RATIO = R.get(K, 'CHARACTERS_PER_TOKEN_RATIO'); ENCODE_TOKENIZERS = R.get(K, 'ENCODE_TOKENIZERS'); TEXTGEN_TOKENIZERS = R.get(K, 'TEXTGEN_TOKENIZERS'); TOKENIZER_SUPPORTED_KEY = R.get(K, 'TOKENIZER_SUPPORTED_KEY'); TOKENIZER_WARNING_KEY = R.get(K, 'TOKENIZER_WARNING_KEY'); tokenizers = R.get(K, 'tokenizers'); });
export function countTokensOpenAI(...a) { return R.call(K, 'countTokensOpenAI', a, this); }
export function countTokensOpenAIAsync(...a) { return R.call(K, 'countTokensOpenAIAsync', a, this); }
export function decodeTextTokens(...a) { return R.call(K, 'decodeTextTokens', a, this); }
export function getAvailableTokenizers(...a) { return R.call(K, 'getAvailableTokenizers', a, this); }
export function getFriendlyTokenizerName(...a) { return R.call(K, 'getFriendlyTokenizerName', a, this); }
export function getTextTokens(...a) { return R.call(K, 'getTextTokens', a, this); }
export function getTokenCount(...a) { return R.call(K, 'getTokenCount', a, this); }
export function getTokenCountAsync(...a) { return R.call(K, 'getTokenCountAsync', a, this); }
export function getTokenizerBestMatch(...a) { return R.call(K, 'getTokenizerBestMatch', a, this); }
export function getTokenizerModel(...a) { return R.call(K, 'getTokenizerModel', a, this); }
export function guesstimate(...a) { return R.call(K, 'guesstimate', a, this); }
export function initTokenizers(...a) { return R.call(K, 'initTokenizers', a, this); }
export function saveTokenCache(...a) { return R.call(K, 'saveTokenCache', a, this); }
export function selectTokenizer(...a) { return R.call(K, 'selectTokenizer', a, this); }
