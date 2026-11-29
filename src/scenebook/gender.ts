// 남자 인물은 남자로 그린다: AI 가 멋대로 붙인 여성화 태그(like female · feminine · androgynous …)는 뺀다.
// 사용자가 직접 적은 것(인물 탭의 외형 · 복장, 메인 프롬프트 · 시각 지시)은 의도한 것으로 보고 남긴다. 마르거나 곱상한 남자는 그대로, 여장 · 여자 인물은 건드리지 않는다
import { splitTags } from './framing';

const FEMINIZING = /^(?:like (?:a )?(?:female|woman|girl)|feminine(?: (?:male|man|boy|face|body|features|eyes|figure))?|girly|girlish|androgynous|effeminate|trap|otoko no ko|otokonoko|femboy|feminization)$/i;
/** 강조 문법(1.2::tag:: · {tag} · (tag))을 걷은 태그 */
const bare = (tag: unknown) => String(tag).toLowerCase().replace(/^\s*-?[\d.]+::\s*|\s*::\s*$/g, '').replace(/^[\s{[(]+|[\s}\])]+$/g, '').trim();
export const isFeminizing = (tag: unknown) => FEMINIZING.test(bare(tag));
/** 사용자가 직접 적은 글 속의 여성화 태그 */
export const wantedTags = (...texts: unknown[]) => new Set(texts.flatMap(x => splitTags(x)).filter(isFeminizing).map(bare));
/** 여성화 태그를 뺀 글 (keep 에 든 것은 남긴다). 뺄 것이 없으면 글 그대로 */
export function unfeminize(text: unknown, keep: Set<string> = new Set()): string {
  const tags = splitTags(text), kept = tags.filter(x => !isFeminizing(x) || keep.has(bare(x)));
  return kept.length === tags.length ? String(text ?? '') : kept.join(', ');
}
export const isMale = (prompt: unknown) => /^\s*(?:\d*\s*)?boys?\b/i.test(String(prompt ?? ''));
/** 남자가 있는 장면의 공통 프롬프트: 여기 태그는 그림 속 모두에게 닿으니 메인 프롬프트 · 시각 지시에 적었을 때만 남긴다 */
export function unfeminizeScene(prompt: unknown, characters: { prompt?: string }[] | undefined, own: unknown[]): string {
  if (!(characters || []).some(c => isMale(c.prompt))) return String(prompt ?? '');
  return unfeminize(prompt, wantedTags(...own));
}
/** 카드가 여자 같은 외모 · 여장을 분명히 말한다 */
export const cardSaysFeminine = (text: unknown) => /여자\s*(?:같|처럼)|여성스러|여장|중성적|계집애\s*같|feminine|girlish|androgynous|cross-?dress|looks like a (?:girl|woman)/i.test(String(text ?? ''));
