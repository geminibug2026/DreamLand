// 사진 명령: 답장을 쓰는 모델에게 주는 안내 · 받는 동안 화면에서 가리기 · 기록에 다시 싣기 · 종류 읽기 · 보일 설명
// 대화마다 켤 때부터 쓰는 짧은 것만 모았다. 그림 프롬프트 짜기 · 앨범 · 게시판 글은 ./prompt 에 있다 (켤 때 싣지 않게)
import { KINDS, type PhotoKind, type SentPhoto } from './types';

/** 대화 모드 · 사진 주고받기: 답장을 쓰는 모델에게 (대화 모드 지시문 뒤, 지금 상황 · 명령 안내 앞) */
export const PHOTO_PROMPT = `<photos>
{{char}} can send a photo from their phone, as people do in a messenger. A photo is a command line of its own, placed exactly where it is sent among your messages:
[photo: kind="selfie", shows="...", alt="..."]
- kind: selfie (front camera at arm's length, {{char}} in frame), mirror ({{char}} photographing their reflection, phone visible) or shot (back camera on what {{char}} wants to show; {{char}} out of frame, at most a hand).
- shows: what is in the frame, in short English tags or phrases: expression and pose for a selfie or mirror, the thing itself for a shot, then place, time and light. A shot with nobody in it begins with "no humans". No names.
- alt: the same in a few words, in the language of the chat.
- with (optional, selfie or mirror only): who else is in the photo with {{char}}, by name (e.g. "{{user}}"), only when they really are together right now. Leave it out for a solo photo.
- outfit (optional): English tags, only when {{char}} is dressed differently from usual.
A selfie is what an arm's-length front camera sees: faces and shoulders fill the frame and everyone in it looks into the lens. In shows for a selfie or mirror, write expressions, clothes and the background, not what people do to each other.
Send one only when a person really would: {{user}} asks for a picture or a selfie; {{char}} wants to show something ("look at this"), where they are, what they are eating or just bought; a mirror selfie before going out. Not to illustrate a mood, and not when {{char}} would only talk about it. Most replies have none; at most one per reply unless {{user}} asks for more.
The command line is not a message: the app replaces it with the photo. Do not also narrate taking or sending it in *asterisks*.
</photos>`;

/** 화면에서 사진 명령을 가린다: 저장한 글에는 없지만, 받는 동안(말풍선을 한 줄씩 보이지 않게 해 둔 때) 잠깐 비치지 않게 — 덜 쓴 명령도 */
export const hideCommands = (text: string) => /\[(?:photo|selfie)/i.test(text) ? text.replace(/^[ \t]*\[(?:photo|selfie)\s*:[^\]\n]*(?:\]|$)[ \t]*(?:\n|$)/gim, '').replace(/\[(?:photo|selfie)\s*:[^\]\n]*(?:\]|$)/gi, '') : text;
/** 따옴표 안에 넣을 값 (큰따옴표는 작은따옴표로, 줄바꿈은 빈칸으로) */
export const q = (s: unknown) => String(s ?? '').replace(/["“”]/g, "'").replace(/\s+/g, ' ').trim();
/** 기록에 다시 싣는 보낸 사진: 모델이 썼던 명령 그대로 (다음 답이 방금 보낸 사진을 안다) */
export const historyLine = (p: SentPhoto) => `[photo: kind="${p.kind}"${p.with ? `, with="${q(p.with)}"` : ''}, shows="${q(p.shows)}"${p.alt ? `, alt="${q(p.alt)}"` : ''}${p.outfit ? `, outfit="${q(p.outfit)}"` : ''}]`;
/** 기록 글의 at 번째 줄 뒤마다 그 사진 줄을 넣는다 */
export function withPhotoLines(text: string, photos: SentPhoto[]): string {
  if (!photos.length) return text;
  const lines = text.split('\n').filter(l => l.trim()), out: string[] = [];
  const at = (p: SentPhoto) => Math.max(0, Math.min(lines.length, Math.round(Number(p.at) || 0)));
  for (let i = 0; i <= lines.length; i++) { for (const p of photos) if (at(p) === i) out.push(historyLine(p)); if (i < lines.length) out.push(lines[i]); }
  return out.join('\n');
}

/** 명령의 kind 값 → 사진 종류 (모르는 값은 보여 주는 사진) */
export const kindOf = (v: unknown): PhotoKind => { const k = String(v ?? '').toLowerCase().trim(); return k.startsWith('mirror') ? 'mirror' : k.startsWith('self') ? 'selfie' : KINDS.includes(k as PhotoKind) ? k as PhotoKind : 'shot'; };
/** 사람에게 보일 설명: 그림 엔진용 인원수 태그(no humans 따위)는 빼고 */
export const readable = (s: unknown) => String(s ?? '').split(',').map(x => x.trim()).filter(x => x && !/^(no humans|solo|\d+(girls?|boys?|others?))$/i.test(x)).join(', ');
