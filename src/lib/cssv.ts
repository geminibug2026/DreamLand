// css/ 파일 주소. 서버가 앱 첫 문서에 파일마다 판 번호(내용 지문)를 적어 주면(<html data-cssv>) 주소 뒤에 ?v= 로 붙인다 —
// 브라우저가 그 파일을 들고 있다가 새로 고칠 때 서버에 다시 묻지 않는다. 번호가 없으면(옛 서버 · 앱 판) 예전처럼 css/파일 그대로
const vers = new Map<string, string>();
if (typeof document !== 'undefined') for (const p of (document.documentElement.dataset.cssv || '').split(',')) { const i = p.lastIndexOf(':'); if (i > 0) vers.set(p.slice(0, i), p.slice(i + 1)); }
/** 'regex.css' → 'css/regex.css?v=…' */
export const cssHref = (file: string) => `css/${file}${vers.has(file) ? '?v=' + vers.get(file) : ''}`;
/** 이미 걸려 있는 그 파일의 link (판 번호가 붙어 있거나 _boot.css 에 묶여 있어도 찾는다) */
export const cssLink = (file: string) =>
  document.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href$="css/${file}"], link[rel="stylesheet"][href*="css/${file}?"]`)
  || document.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][data-bundled~="${file}"]`);
