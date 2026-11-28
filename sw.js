// 드림랜드 서비스 워커: 기기 알림만 맡는다 (화면을 보고 있지 않을 때 온 답장 · 연락 · 전화).
// 파일을 들고 있거나(캐시) 요청을 가로채지 않는다 — 앱 업데이트 · 새로고침에는 아무 영향이 없다.
// 알림을 누르면 열린 드림랜드 창을 앞으로 가져와 그 대화를 열고, 창이 없으면 새로 연다
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('notificationclick', e => {
  const n = e.notification, data = n.data || {}, act = e.action || '';
  n.close();
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const msg = { type: 'dl-notify-open', chatId: data.chatId || '', kind: data.kind || '', action: act, callId: data.callId || '' };
    const win = list.find(c => new URL(c.url).origin === self.location.origin);
    if (win) { await win.focus().catch(() => { }); win.postMessage(msg); return; }
    const q = new URLSearchParams({ open: data.chatId || '', kind: data.kind || '', action: act });
    await self.clients.openWindow('/?' + q.toString());
  })());
});

// 서버(자료 폴더)가 보내는 푸시: 브라우저를 닫아 두어도 알림을 띄운다 (보낸 내용 그대로)
self.addEventListener('push', e => {
  let p = {}; try { p = e.data ? e.data.json() : {}; } catch (_) { p = { title: '드림랜드', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(p.title || '드림랜드', { body: p.body || '', icon: p.icon, badge: p.badge, tag: p.tag, renotify: !!p.tag, data: p.data || {}, actions: p.actions || [], vibrate: p.vibrate, requireInteraction: !!p.requireInteraction }));
});
