// 모델 답에서 JSON 객체 하나를 읽는 도구 (장기기억 엔진 · 삽화 · 사진 · 일기가 함께 쓴다). 엔진 전체를 싣지 않고 이것만 쓸 수 있게 따로 둔다
import { mendJson, salvageJson } from './lenient';
type Loose = Record<string, unknown>;
/** 모델 답에서 JSON 객체 하나를 읽는다 — 사고 블록 · 코드 펜스 · 스타일/스크립트를 걷고, 여는 중괄호 후보를 앞에서부터 차례로 "뒤에서 줄이기 → 강제 닫기"까지 해 본다 */
export function parseLoose<T = Loose>(text: unknown): T | null { return parseLooseEx<T>(text).value; }
/** 읽지 못한 답의 앞부분 (공백을 하나로, 80자) — 빈 답이면 '' (검열 · 차단 · 출력 한도) */
export function replyHead(text: unknown): string { return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80); }
/** 연결 오류의 메시지 (공백을 하나로, 160자) */
export function errorHead(e: any): string { return String(e?.message || e?.error?.message || e || '').replace(/\s+/g, ' ').trim().slice(0, 160); }
/**
 * parseLoose 의 본체 — 읽은 값과 함께, 답이 끝까지 오지 못했는지(cut) · 형식이 틀려 고쳐 읽었는지(mended)를 알려 준다.
 * 그대로 읽히지 않으면 조금 틀린 JSON(따옴표 없는 키 · 홑따옴표 · 끝 쉼표 · 4/5)을 고쳐 읽고, 출력 한도에서 잘린 답은 끝까지 적힌 항목까지만 살린다 (반쯤 적힌 마지막 항목은 버린다)
 */
export function parseLooseEx<T = Loose>(text: unknown): { value: T | null; cut: boolean; mended: boolean } {
  const none = { value: null, cut: false, mended: false }; if (!text) return none;
  let t = String(text).trim().replace(/<(think|thinking|thought|reasoning|reflection)>[\s\S]*?<\/\1>/gi, '').trim();   // 블록 안의 예시 JSON 을 기록으로 잘못 읽지 않게
  const stray = t.match(/<\/(?:think|thinking|thought|reasoning|reflection)>/gi);   // 여는 태그 없이 닫는 태그만 남은 답(앞이 잘림) — 마지막 닫는 태그 뒤만
  if (stray) { const tag = stray[stray.length - 1]; t = t.slice(t.lastIndexOf(tag) + tag.length).trim(); }
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);   // 코드 펜스가 중간에 있으면 그 안을 먼저 본다 (앞에 설명을 붙이는 모델)
  if (fence && fence[1].includes('{')) t = fence[1].trim(); else t = t.replace(/^```(?:json)?/i, '').replace(/```$/m, '').trim();
  t = t.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');   // 스타일 · 스크립트의 중괄호를 JSON 시작으로 보지 않게
  const starts = []; for (let i = t.indexOf('{'); i >= 0 && starts.length < 12; i = t.indexOf('{', i + 1)) starts.push(i);
  const isObj: (v: unknown) => unknown = v => v && typeof v === 'object' && !Array.isArray(v);
  const whole = (src: string): T | null => { for (let end = src.length; end > 0; end--) { if (src[end - 1] !== '}') continue; try { const v = JSON.parse(src.slice(0, end)); if (isObj(v)) return v; } catch { /* 더 줄인다 */ } } return null; };
  for (const start of starts) {
    const raw = t.slice(start), strict = whole(raw); if (strict) return { value: strict, cut: false, mended: false };
    const mended = mendJson(raw), fixed = mended !== raw ? whole(mended) : null; if (fixed) return { value: fixed, cut: false, mended: true };
    for (const src of mended !== raw ? [raw, mended] : [raw]) for (const saved of salvageJson(src) || []) { try { const v = JSON.parse(saved); if (isObj(v)) return { value: v, cut: true, mended: src !== raw }; } catch { /* 한 항목 더 물러난다 */ } }
    const repaired = repairTruncatedJson(raw) ?? (mended !== raw ? repairTruncatedJson(mended) : null); if (isObj(repaired)) return { value: repaired as T, cut: true, mended: false };
    if (/^\{\s*["'\p{L}_]/u.test(raw.slice(0, 24))) break;   // JSON 처럼 생긴 후보가 끝내 안 읽히면 더 안쪽 조각 객체를 답으로 집지 않는다 (빈 기록이 "성공"으로 처리돼 재시도조차 안 된다)
  }
  return none;
}
/** 끝이 잘린 JSON 을 괄호 순서대로 닫아 읽는다. 끝에서부터 쉼표 자리를 하나씩 물러나며(마지막 항목이 반쯤 쓰인 경우) 여는 괄호 스택을 거꾸로 닫아 본다 */
export function repairTruncatedJson(s: string): unknown {
  const scan: (str: string) => { stack: string[]; inStr: boolean } = str => { const stack: string[] = []; let inStr = false, esc = false; for (const c of str) { if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; } if (c === '"') inStr = true; else if (c === '{') stack.push('}'); else if (c === '[') stack.push(']'); else if (c === '}' || c === ']') stack.pop(); } return { stack, inStr }; };
  const cuts = [s.length]; for (let i = s.length - 1; i > 0 && cuts.length < 25; i--) if (s[i] === ',') cuts.push(i);
  for (const cut of cuts) {
    let head = s.slice(0, cut).replace(/[\s,:]+$/, ''); const { stack, inStr } = scan(head);
    if (!stack.length && !inStr) continue;   // 닫을 게 없으면 앞의 줄이기 단계에서 이미 해 봤다
    if (inStr) head += '"';
    try { return JSON.parse(head + stack.reverse().join('')); } catch { /* 한 칸 더 물러난다 */ }
  }
  return null;
}
