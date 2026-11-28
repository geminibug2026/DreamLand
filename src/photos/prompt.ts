// 사진: 모델에 주는 글(영어 상수)과 사진 한 장의 그림 프롬프트 짜기.
// 그림 프롬프트는 "그 캐릭터의 휴대폰 카메라로 찍은 사진"처럼 보이게 코드가 짠다 — 셀카는 앞 카메라를 팔 길이에 조금 위에서, 거울 셀카는 거울에 비친 휴대폰까지, 보여 주는 사진은 찍은 사람 없이(손 정도) 그것만.
// 구도(camera)는 이 파일이 정하고 모델은 무엇이 찍혔는지(shows)만 쓴다: 장면 삽화의 카메라 규칙 · 카메라 검사(cameraIssue)는 여기에 끼지 않는다.
import { S } from '../lib/core';
import { Illust, MODELS, type IChat, type IllustCfg } from '../lib/illust';
import { leadingKind } from '../scenebook/tagrules';
import type { PhotoKind } from './types';
import { kindOf, q, readable } from './cmd';
// 예전 자리에서 쓰던 이름도 그대로 (사진 명령 쪽은 ./cmd 로 옮겼다)
export { PHOTO_PROMPT, hideCommands, historyLine, withPhotoLines, kindOf, readable } from './cmd';

// ── 그림 프롬프트 ──
/** 사진 한 장 → 삽화 엔진에 넘길 장면 (장면 삽화와 같은 길로 그린다: 저장된 생김새 · 그림체 프리셋 · 대기열) */
export interface PhotoScene { title: string; camera: string; prompt: string; negative: string; size: string; characters: { name: string; action: string; outfit?: string; x?: number; y?: number }[] }
export function photoScene(chat: IChat | null | undefined, p: { kind: PhotoKind; shows: string; outfit?: string; by?: string; with?: string }, c: IllustCfg = Illust.cfg()): PhotoScene {
  const prose = c.backend === 'openai' || c.backend === 'gemini', fam = c.backend === 'nai' ? MODELS[c.model]?.family || 0 : 0, v5 = fam === 5;
  const who = p.by ? S.get('chars', p.by) as { name?: string } | undefined : undefined, name = who?.name || '';
  const lib = chat ? Illust.library(chat) : [], person = lib.find(x => (p.by && x.id === p.by) || (!!name && x.name === name));
  // 함께 찍힌 사람: 모델이 with 에 쓴 이름을 저장된 인물(나 · 대화 속 캐릭터)과 맞춘다. {{user}} · 나 · me 는 내 페르소나
  const others = p.kind === 'shot' ? [] : String(p.with || '').split(/[,，、&]|\band\b|와 |과 /i).map(x => x.trim()).filter(Boolean)
    .map(n => /^(\{\{user\}\}|user|me|나|저)$/i.test(n) ? lib.find(x => x.player) : lib.find(x => x.name === n || (!!x.name && n.includes(x.name))))
    .filter((x, i, arr): x is NonNullable<typeof x> => !!x && x !== person && arr.indexOf(x) === i);
  const inFrame = p.kind === 'shot' ? [] : [person, ...others].filter((x): x is NonNullable<typeof x> => !!x);
  // 인원수 태그는 저장된 생김새의 girl · boy · other 에서 (글을 보고 짐작하지 않는다). 둘 이상이면 solo 를 빼고 2boys · 1boy, 1girl 처럼
  const tally: Record<string, number> = {}; for (const x of inFrame) { const [k] = leadingKind(x.appearance || ''); if (k) tally[k] = (tally[k] || 0) + 1; }
  const n = inFrame.length || 1, count = Object.keys(tally).length ? Object.entries(tally).map(([k, v]) => `${v}${k}${v > 1 ? 's' : ''}`).join(', ') + (n === 1 ? ', solo' : '') : n === 1 ? 'solo' : '';
  const shows = q(p.shows), outfit = q(p.outfit);
  // 화면 자리: 혼자면 가운데, 여럿이면 찍는 사람부터 왼쪽에서 오른쪽으로 나란히 (같은 자리에 겹쳐 그리지 않게)
  const spot = (i: number) => ({ x: n === 1 ? 0.5 : Math.round((0.3 + 0.4 * i / (n - 1)) * 100) / 100, y: 0.45 });
  const cast = (action: string, rest = 'looking at viewer') => (name ? [{ name, action, ...(outfit ? { outfit } : {}), ...spot(0) }] : []).concat(others.filter(x => x.name).map((x, i) => ({ name: x.name as string, action: rest, ...spot(i + (name ? 1 : 0)) })));
  const scene = (camera: string, prompt: string[], people: PhotoScene['characters'] = [], negative = '') => ({ title: '', camera, prompt: prompt.filter(Boolean).join(', '), negative, size: 'portrait', characters: people });
  // 사진 틀(셀카 · 거울)은 무엇이 찍혔는지(shows)보다 앞에 두고 살짝 무게를 준다 — 장면 묘사에 밀려 보통 그림처럼 나오지 않게
  const lead = (tags: string) => fam >= 4 ? `1.25::${tags}::` : fam === 3 ? `{${tags}}` : c.backend === 'a1111' ? tags.split(', ').map(x => `(${x}:1.2)`).join(', ') : tags;
  const away = 'looking at another, looking away, from side, from behind';   // 셀카에서 서로 보거나 옆 · 뒤 모습이 되지 않게
  if (prose) {
    const also = others.length ? ` together with ${others.map(x => x.name).join(' and ')}, everyone squeezed into the frame` : '';
    if (p.kind === 'selfie') return scene(`casual smartphone selfie${also}, front camera held at arm's length slightly above eye level, faces and shoulders fill the frame, everyone looking into the lens`, [shows, 'natural snapshot lighting'], cast("holding the phone out at arm's length, looking into the lens", 'looking into the lens'));
    if (p.kind === 'mirror') return scene(`mirror selfie${also}, the person photographs their reflection in a mirror with a smartphone, the phone clearly visible in the reflection, full body`, [shows, 'natural snapshot lighting'], cast('holding the smartphone up toward the mirror', 'standing beside them in the reflection'));
    return scene('casual smartphone photo, first-person view of what the photographer is showing, the photographer out of frame except perhaps a hand', [shows, 'natural snapshot lighting']);
  }
  // 태그를 읽는 모델 (NovelAI · Stable Diffusion). V5 는 짧은 문장 하나를 더 읽는다
  if (p.kind === 'selfie') return scene('upper body', [count, lead('selfie, holding phone, reaching towards viewer'), 'foreshortening', others.length ? 'faces close together' : '', shows, 'casual snapshot',
    v5 ? `A casual phone selfie taken at arm's length${others.length ? ', everyone squeezed into the frame' : ''}; ${n > 1 ? 'everyone looks' : 'looking'} straight into the front camera.` : ''], cast('holding phone, outstretched arm, looking at viewer'), away);
  if (p.kind === 'mirror') return scene('straight-on, full body', [count, lead('mirror selfie, reflection, holding phone'), 'mirror, smartphone', shows, 'casual snapshot', v5 ? 'A mirror selfie: the phone is visible in the reflection.' : ''], cast('holding smartphone, looking at phone screen', 'standing close, looking at mirror'), 'looking at another');
  // 아무도 없는 사진(no humans): 사람이 그려지지 않게 (그림체 설정에 인물 태그가 있어도)
  const empty = /\bno humans\b/i.test(p.shows);
  return scene('', [shows, 'casual snapshot', v5 ? 'A casual phone photo of what the photographer wants to show; the photographer stays out of frame.' : ''], [], empty ? 'human, person, people, 1boy, 1girl, 2boys, 2girls, multiple boys, multiple girls, couple, face, hands' : '');
}

// ── 밤의 게시판: 글에 붙이는 사진 (설정에서 켰을 때만 게시판 지침의 그림 줄을 바꾼다) ──
export const FEED_IMAGE_RULE = '- "image" is optional and rare: a phone photo the member attaches. Leave it out unless a picture truly belongs. A reply may carry one too (for example when someone asks for a picture). Write its kind, what is in the frame in short English phrases, then " | " and the same in a few words in the language of the notes: "selfie: … | …", "mirror: … | …" or "shot: … | …" (a shot shows a thing or a place with the photographer out of frame and begins with no humans when nobody is in it). Only what the photo shows: if they were asked for a picture of a shirt, it is the shirt, not people. Describe the picture only in "image", never inside "text".';
/** 게시판 사진 설명이 그림 모델이 못 읽는 말(한국어 등)로만 적혔을 때, 그리기 전에 한 번 그림용 한 줄로 옮긴다 */
export const PHOTO_FIX_PROMPT = `Rewrite the description of a phone photo posted on a small bulletin board as ONE line for an image model: kind, a colon, then what is in the frame as short English phrases.
kind is one of: selfie (the poster's own face, front camera), mirror (a mirror selfie, the phone visible), shot (the poster shows a thing or a place; the poster is out of frame).
Pick shot unless the description is clearly of the poster themselves. For a shot with nobody in it, begin the phrases with "no humans". Describe only what is in the frame (object, state, place, light), nothing else. No people who are not described.
Output the one line only, e.g. "shot: no humans, white school shirt, yellow stains on collar, crumpled on floor, dim room".`;
export const FEED_PHOTO_RULE = '- "image" is optional: a phone photo the member attaches, when they would really post one (a selfie, a mirror selfie before going out, food, a view, something they made or found). About one note in three may carry one. Write its kind, what is in the frame in short English phrases, then " | " and the same in a few words in the language of the notes: "selfie: … | …", "mirror: … | …" or "shot: … | …" (a shot begins with no humans when nobody is in it). No text overlay.';
/** 게시판 글의 그림 설명 → 사진 종류 · 그림 엔진용 설명 · 보일 설명 ("selfie: … | …" 처럼 종류가 앞에, 보일 설명이 | 뒤에 오면 떼어 낸다. 종류가 없으면 보여 주는 사진) */
export function feedPhoto(text: string): { kind: PhotoKind; shows: string; alt: string } {
  const src = String(text ?? ''), bar = src.indexOf('|'), head = (bar >= 0 ? src.slice(0, bar) : src).trim(), alt = bar >= 0 ? src.slice(bar + 1).trim() : '';
  const m = head.match(/^(selfie|mirror|shot)\s*[:：\-–—]\s*/i), shows = m ? head.slice(m[0].length).trim() : head;
  return { kind: m ? kindOf(m[1]) : 'shot', shows, alt: alt || readable(shows) || shows };
}
