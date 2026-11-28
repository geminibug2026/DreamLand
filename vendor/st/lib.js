// 드림랜드가 만든 실리태번 대역 모듈 — scripts/st-shims.mjs 가 만든다 (손으로 고치지 말 것). 실제 동작은 src/stext 에 있다
const R = globalThis.__dlST, K = "lib";
export let Bowser = R.get(K, 'Bowser'),
  DOMPurify = R.get(K, 'DOMPurify'),
  DiffMatchPatch = R.get(K, 'DiffMatchPatch'),
  Fuse = R.get(K, 'Fuse'),
  Handlebars = R.get(K, 'Handlebars'),
  Popper = R.get(K, 'Popper'),
  Readability = R.get(K, 'Readability'),
  SVGInject = R.get(K, 'SVGInject'),
  chalk = R.get(K, 'chalk'),
  chevrotain = R.get(K, 'chevrotain'),
  css = R.get(K, 'css'),
  droll = R.get(K, 'droll'),
  gzip = R.get(K, 'gzip'),
  gzipSync = R.get(K, 'gzipSync'),
  hljs = R.get(K, 'hljs'),
  isProbablyReaderable = R.get(K, 'isProbablyReaderable'),
  localforage = R.get(K, 'localforage'),
  lodash = R.get(K, 'lodash'),
  moment = R.get(K, 'moment'),
  morphdom = R.get(K, 'morphdom'),
  seedrandom = R.get(K, 'seedrandom'),
  sha256 = R.get(K, 'sha256'),
  showdown = R.get(K, 'showdown'),
  slideToggle = R.get(K, 'slideToggle'),
  yaml = R.get(K, 'yaml');
R.live(K, () => { Bowser = R.get(K, 'Bowser'); DOMPurify = R.get(K, 'DOMPurify'); DiffMatchPatch = R.get(K, 'DiffMatchPatch'); Fuse = R.get(K, 'Fuse'); Handlebars = R.get(K, 'Handlebars'); Popper = R.get(K, 'Popper'); Readability = R.get(K, 'Readability'); SVGInject = R.get(K, 'SVGInject'); chalk = R.get(K, 'chalk'); chevrotain = R.get(K, 'chevrotain'); css = R.get(K, 'css'); droll = R.get(K, 'droll'); gzip = R.get(K, 'gzip'); gzipSync = R.get(K, 'gzipSync'); hljs = R.get(K, 'hljs'); isProbablyReaderable = R.get(K, 'isProbablyReaderable'); localforage = R.get(K, 'localforage'); lodash = R.get(K, 'lodash'); moment = R.get(K, 'moment'); morphdom = R.get(K, 'morphdom'); seedrandom = R.get(K, 'seedrandom'); sha256 = R.get(K, 'sha256'); showdown = R.get(K, 'showdown'); slideToggle = R.get(K, 'slideToggle'); yaml = R.get(K, 'yaml'); });
export function initLibraryShims(...a) { return R.call(K, 'initLibraryShims', a, this); }
export default R.get(K, 'default');
