// 삽화: 늘 실려 있는 쪽(메시지 속 삽화 꾸미기 · 등록)과 처음 쓸 때 받는 쪽(작업실 · 창 · 그리기 요청)이 함께 쓰는 상태
// 여기 따로 두어, 메시지 속 삽화를 그리는 데 창 · 그리기 코드까지 켤 때 싣지 않게 한다
import { chatApi } from '../chat/actions';
import * as C from '../lib/core';
import { cur } from './util';

/** 마지막 처리 결과 (스튜디오 · 장면 패널의 상태 줄) */
export const flow = { note: '' };

/** 대화에 붙은 삽화 칸이 다시 그리게 (큰 그림에서 버전을 넘겼을 때) — 자리 id → 다시 그리기 */
export const figRefresh = new Map<string, Set<() => void>>();
export const refreshFig = (slotId: string) => figRefresh.get(slotId)?.forEach(f => f());
// 버전을 빠르게 넘길 때: 화면은 바로 바꾸고, 저장은 넘기기를 멈춘 뒤 한 번만 한다. 그 사이 다른 대화로 가도 원래 대화에 저장한다
let saveTimer = 0, pendingSave: (() => void) | null = null;
export function saveSoon() {
  const { chat, msgs } = cur(); if (!chat) return;
  clearTimeout(saveTimer);
  pendingSave = () => { pendingSave = null; if (cur().chat === chat) void chatApi.save(); else if (msgs && C.S.get('chats', chat.id)) void C.S.saveMsgs(chat, msgs); };
  saveTimer = window.setTimeout(() => pendingSave?.(), 700);
}
const flushSave = () => { clearTimeout(saveTimer); pendingSave?.(); };
addEventListener('pagehide', flushSave); document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
