// 대사 자막: 게임 CG 처럼 그림 아래쪽에 그 장면의 대사 한 줄을 얹는다. 화면에만 보이고 그림 파일 · 프롬프트는 그대로
import { placeAt } from './place';

const QUOTE = /["“「『]([^"”」』\n]{2,90})["”」』]/g;
/** 글 속의 대사들 (차례대로) — 숨은 주석 · 문장부호뿐인 줄은 뺀다 */
export const dialogueLines = (text: string): string[] => [...String(text ?? '').replace(/<!--[\s\S]*?-->/g, '').matchAll(QUOTE)].map(m => m[1].trim().replace(/[,，、]+$/, '')).filter(l => l && !/^[\s.…!?~\-—]+$/.test(l));
/**
 * 그림 한 장의 자막: 직접 쓴(또는 지운) 것 → 그림이 놓인 문단의 마지막 대사 → 답변의 대사를 그림 차례대로 나눠서
 * blocks: 답변의 문단들 · order / total: 자막을 얹는 그림 가운데 몇째인지
 */
export function captionFor(it: { caption?: unknown; anchor?: string; at?: number }, blocks: string[], order = 0, total = 1): string {
  if (typeof it.caption === 'string') return it.caption;
  if (it.anchor || it.at) { const i = placeAt(it, blocks); if (i >= 0) { const own = dialogueLines(blocks[i]); if (own.length) return own[own.length - 1]; } }
  const all = dialogueLines(blocks.join('\n\n')); if (!all.length) return '';
  return all[Math.min(all.length - 1, Math.max(0, Math.round((order + 1) / Math.max(1, total) * all.length) - 1))];
}
