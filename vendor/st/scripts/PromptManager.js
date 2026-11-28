// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/PromptManager";
export let INJECTION_POSITION = R.get(K, 'INJECTION_POSITION'),
  Prompt = R.get(K, 'Prompt'),
  PromptCollection = R.get(K, 'PromptCollection'),
  PromptManager = R.get(K, 'PromptManager'),
  chatCompletionDefaultPrompts = R.get(K, 'chatCompletionDefaultPrompts'),
  promptManagerDefaultPromptOrders = R.get(K, 'promptManagerDefaultPromptOrders'),
  registerPromptManagerMigration = R.get(K, 'registerPromptManagerMigration');
R.live(K, () => { INJECTION_POSITION = R.get(K, 'INJECTION_POSITION'); Prompt = R.get(K, 'Prompt'); PromptCollection = R.get(K, 'PromptCollection'); PromptManager = R.get(K, 'PromptManager'); chatCompletionDefaultPrompts = R.get(K, 'chatCompletionDefaultPrompts'); promptManagerDefaultPromptOrders = R.get(K, 'promptManagerDefaultPromptOrders'); registerPromptManagerMigration = R.get(K, 'registerPromptManagerMigration'); });
