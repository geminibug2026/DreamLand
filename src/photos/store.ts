// 사진: 자료와 움직임 — 설정 · 답장에 실려 온 [photo:] 받기 · 기록에 다시 싣기 · 대기열로 그리기 · 저장 · 앨범 채우기(호출 1번)
// 모델 호출은 늘지 않는다: 사진 명령은 보통 답장에 실려 오고, 그림은 삽화의 자동 처리(바로 그리기 · 초안만)를 따른다. 앨범 채우기만 누를 때 호출 1번.
// 켤 때부터 쓰는 것(설정 · 자료 · 상태 · 답장 받기 · 프롬프트 조각)만 여기에. 그리기 · 목록 · 앨범 채우기는 ./draw 에 두고 처음 쓸 때 받는다 (켤 때 싣지 않게)
import { S, emit, msgText, now, uid } from '../lib/core';
import { Illust } from '../lib/illust';
import { TALK_SELFIE_LINE, type TalkCmd } from '../lib/engine';
import type { PromptInfo, PromptPiece } from '../lib/hooks';
import type { Chat, IllustItem, Msg, Swipe } from '../lib/types';
import { inCall } from '../call/logic';
import { schedule } from '../scenebook/decorate';
import { PHOTO_DEFAULTS, type AlbumPhoto, type PhotoCfg, type PhotoState, type SentPhoto } from './types';
import { PHOTO_PROMPT, kindOf, withPhotoLines } from './cmd';
import { failed, tracked } from './queue';

/** 그리기 · 목록 · 앨범 채우기 (./draw): 처음 쓸 때 받는다 */
export const drawing = () => import('./draw');

type Bag = Record<string, unknown>;
type LiveChat = Chat & { sceneLive?: boolean; photoAlbum?: AlbumPhoto[] };

// ── 설정 ──
export const cfg = (): PhotoCfg => { const s = S.settings as unknown as { photos?: Partial<PhotoCfg> }, c = (s.photos ||= {}) as Bag; for (const [k, v] of Object.entries(PHOTO_DEFAULTS)) if (c[k] === undefined) c[k] = v; return c as unknown as PhotoCfg; };
export function setCfg(patch: Partial<PhotoCfg>) { Object.assign(cfg(), patch); S.set({}); changed(); }
/** 알림: 사진 목록 · 상태가 바뀌었다 (대화의 사진 말풍선도 다시 놓는다) */
export function changed() { emit('photos:changed'); schedule(); }

/** 지금 이 대화가 사진 주고받기로 문자하는 중인가: 설정이 켜져 있고, 대화 모드이고, 마주 보는 장면이 열려 있지 않고, 통화(음성 메시지 포함) 중이 아니다 */
export const photoTalk = (chat: Chat | null | undefined, call = false): boolean => !!chat && (cfg().talk === 'photo' || cfg().talk === 'both') && chat.mode === 'talk' && !(chat as LiveChat).sceneLive && !chat.scene?.on && !call && !inCall(chat);

// ── 자료 ──
export const photosOf = (sw: Swipe | undefined): SentPhoto[] => (sw?.photos as SentPhoto[] | undefined) || [];
export const albumOf = (chat: Chat): AlbumPhoto[] => ((chat as LiveChat).photoAlbum ||= []);
/** 그 사진을 그린 삽화 자리 (없으면 아직 글로만 있다) */
export const slotOf = (sw: Swipe | undefined, p: SentPhoto): IllustItem | undefined => (sw?.illust || []).find(it => (!!p.slot && it.slotId === p.slot) || it.photo === p.id);
export const sentKey = (chatId: string, msgId: string, id: string) => `s|${chatId}|${msgId}|${id}`;
export const albumKey = (chatId: string, id: string) => `a|${chatId}|${id}`;
export const feedKey = (noteId: string) => `f|${noteId}`;
/** 그 사진의 지금 상태 (그림이 있으면 done) */
export function stateOf(key: string, drawn: boolean): { state: PhotoState; error?: string } {
  if (drawn) return { state: 'done' };
  const j = tracked.get(key); if (j && (j.state === 'waiting' || j.state === 'running')) return { state: j.state === 'running' ? 'drawing' : 'queued' };
  const e = failed.get(key); return e ? { state: 'failed', error: e } : { state: 'text' };
}

// ── 답장에 실려 온 사진 ── (src/chat/actions 의 photoHook.take)
/** [photo: …] · [selfie: …] 를 받아 그 답장에 사진으로 붙인다. 사진 주고받기가 아니면 false (예전처럼 셀카 장면을 그린다) */
export function takeCommand(chat: Chat, _msgs: Msg[], target: Msg, c: TalkCmd): boolean {
  if (!photoTalk(chat) || target.scene) return false;
  const sw = target.swipes[target.sw]; if (!sw) return false;
  const list = ((sw.photos as SentPhoto[] | undefined) ||= []);
  if (list.length >= 4) return true;   // 한 답장에 넷까지 (넘치는 것은 버린다)
  const a = c.args, kind = c.name === 'selfie' ? 'selfie' : kindOf(a.kind), alt = (a.alt || a.caption || '').trim(), outfit = (a.outfit || '').trim(), also = kind === 'shot' ? '' : (a.with || '').trim();
  const shows = (a.shows || a.context || a.prompt || '').trim() || alt || (kind === 'shot' ? 'scenery' : 'smile');
  const lines = msgText(target).split('\n').filter(l => l.trim()).length;
  const p: SentPhoto = { id: uid(), kind, shows: shows.slice(0, 600), ...(alt ? { alt: alt.slice(0, 200) } : {}), ...(outfit ? { outfit: outfit.slice(0, 200) } : {}), ...(also ? { with: also.slice(0, 120) } : {}), at: Math.min(lines, c.at ?? lines), ...(c.after ? { after: c.after.slice(0, 200) } : {}), by: target.charId, ts: now() };
  list.push(p);
  if (Illust.cfg().automatic === 'generate') void drawing().then(d => d.drawSent(chat, target, p, true));   // 바로 그리기: 지금 그린다. 초안만 · 끄기: 사진 카드로 두고 누를 때 그린다
  changed(); return true;
}
/** 이 답장에 장면 삽화를 따로 그리지 않는다: 사진만 주고받는 문자 답장 (사진과 함께 · 마주 보는 장면의 답장은 그대로) */
export const noScene = (chat: Chat, m: Msg) => cfg().talk === 'photo' && chat.mode === 'talk' && !m.scene;
/** 명령 안내의 사진 줄: 사진 주고받기면 따로 싣는 <photos> 안내가 맡고, 장면처럼이면 예전 셀카 줄. 통화 · 음성 메시지에는 없다 */
export const photoLine = (chat: Chat) => inCall(chat) ? '' : photoTalk(chat) ? '' : TALK_SELFIE_LINE;
/** 기록에 다시 싣는 보낸 사진 (사진 주고받기에서만) */
export function historyText(m: Msg, text: string, chat: Chat): string { const list = photosOf(m.swipes?.[m.sw]); return list.length && photoTalk(chat) ? withPhotoLines(text, list) : text; }
/** 프롬프트 조각: 사진 주고받기 안내 (대화 모드에서 문자할 때만 — RP · 마주 보는 장면 · 통화 · 음성 메시지 · 대신 쓰기에는 싣지 않는다) */
export function promptPieces(info: PromptInfo): PromptPiece[] {
  if (info.type === 'impersonate' || !photoTalk(info.chat, !!info.call)) return [];
  void drawing();   // 이 답장에 사진이 실려 오면 바로 그릴 수 있게, 답을 기다리는 동안 그리기 코드를 받아 둔다
  return [{ where: 'end', content: PHOTO_PROMPT, src: '사진 주고받기' }];
}
