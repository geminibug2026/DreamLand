// 기기 알림: 화면을 보고 있지 않을 때 온 답장 · 연락 · 전화를 휴대폰 알림으로 (사진 · 이름 · 첫 줄, 누르면 그 대화).
// 안드로이드 크롬은 페이지에서 바로 띄우는 알림(new Notification)을 막아서, 서비스 워커(/sw.js)로 띄운다.
// 서비스 워커는 알림만 맡는다 (파일을 들고 있지 않는다 — 업데이트 · 새로고침과 무관)
import { S, on } from './core';
import { go } from './router';

let reg: Promise<ServiceWorkerRegistration | null> | null = null;
/** 서비스 워커를 건다 (한 번). https · localhost 에서만 — 파일로 연 앱 등은 그냥 넘어간다 */
export function swReady(): Promise<ServiceWorkerRegistration | null> {
  return reg ||= ('serviceWorker' in navigator && isSecureContext)
    ? navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(r => r, e => { console.warn('[알림] 서비스 워커를 걸지 못함', e); return null; })
    : Promise.resolve(null);
}
export const canNotify = () => 'Notification' in window && Notification.permission === 'granted';
/** 알림을 허락받는다 (사용자가 켤 때) */
export async function askNotify(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* 막힘 */ } }
  if (Notification.permission === 'granted') void swReady();
  return Notification.permission === 'granted';
}

export interface NotifyOpts { title: string; body: string; chatId?: string; charId?: string; kind?: 'msg' | 'call'; tag?: string; actions?: { action: string; title: string }[]; requireInteraction?: boolean }
/** 캐릭터 사진 주소 (서버의 자료 폴더에서 — 알림은 페이지의 blob 그림을 읽지 못한다) */
const iconOf = (charId?: string) => charId ? `/thumbnail?type=avatar&file=${encodeURIComponent(charId)}` : undefined;

/** 알림을 띄운다. 허락이 없거나 띄울 수 없으면 아무것도 하지 않는다 */
export async function notify(o: NotifyOpts) {
  if (!canNotify()) return;
  const body = String(o.body || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const opts: NotificationOptions & { renotify?: boolean; vibrate?: number[]; actions?: { action: string; title: string }[] } = {
    body, icon: iconOf(o.charId), tag: o.tag || (o.chatId ? 'dl-' + o.chatId : 'dreamland'), renotify: true,
    data: { chatId: o.chatId || '', kind: o.kind || 'msg' }, vibrate: o.kind === 'call' ? [400, 200, 400, 200, 400] : [120, 60, 120],
    actions: o.actions, requireInteraction: !!o.requireInteraction,
  };
  const r = await swReady();
  if (r) { try { await r.showNotification(o.title, opts); return; } catch (e) { console.warn('[알림]', e); } }
  try { new Notification(o.title, opts); } catch { /* 휴대폰 크롬은 여기로 오지 않는다 */ }
}

/** 알림을 눌러 앱으로 돌아왔을 때: 그 대화를 연다 */
function openFrom(chatId: string) { if (chatId && S.get('chats', chatId)) go('chat', chatId); }
let wired = false;
export function wireNotify() {
  if (wired) return; wired = true;
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { const d = e.data as { type?: string; chatId?: string } | null; if (d?.type === 'dl-notify-open') openFrom(d.chatId || ''); });
  // 창이 없어서 새로 열렸을 때 (/?open=대화)
  const q = new URLSearchParams(location.search), open = q.get('open');
  if (open) { history.replaceState(history.state, '', location.pathname); setTimeout(() => openFrom(open), 0); }
  // 알림을 켜 두었으면 서비스 워커를 미리 건다 (한가할 때)
  const arm = () => { if (S.settings.modes?.notify && canNotify()) void swReady(); };
  setTimeout(arm, 3000); on('settings', arm);
}
