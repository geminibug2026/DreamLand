// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "scripts/slash-commands/SlashCommandParserError";
export let SlashCommandParserError = R.get(K, 'SlashCommandParserError');
R.live(K, () => { SlashCommandParserError = R.get(K, 'SlashCommandParserError'); });
