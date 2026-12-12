// 대화 화면: 왼쪽 대화방 목록 · 옆 프로필 · 메시지와 입력창 · 장면 패널
import { sweepTemp } from '../chat/start';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Btn, Icon } from '../kit';
import { orderHooks } from '../chat/order';
import { bump, cur, runs, ui, useCh } from '../chat/store';
import { resume } from '../chat/human';
import { onChatScroll, releaseView, running, armAuto, assetOwners, catchUp, charsOf, drawDrawer, drawMain, drawSide, fillLate, modeOf, pinBottom, startGrow, truncation } from '../chat/actions';
import { Side, sideRef } from '../chat/Side';
import { Dossier, Top } from '../chat/Top';
import { Hud } from '../chat/Hud';
import { Messages } from '../chat/Messages';
import { Composer } from '../chat/Composer';
import { lazyComp } from '../lib/lazy';
import { beforeGo, go, route } from '../lib/router';
import { tint } from '../lib/tone';
import { S, emit, on } from '../lib/core';
import { toast } from '../ui';
import { Assets } from '../lib/assets';
import { Illust } from '../lib/illust';
import { warmThumbsFor } from '../lib/blobUrl';
import { Memory } from '../lib/memlite';
import { t } from '../i18n';

// 다른 화면에서 대화로 올 때: 그 방의 메시지와 보이는 끝쪽 삽화 · 머리 초상을 짧게 먼저 준비해 둔다 — 이미 다 준비돼 있으면 즉시 넘어간다
beforeGo.fn = (page, arg) => {
  if (page !== 'chat' || route.page === 'chat') return null;
  const chat = S.get('chats', (typeof arg === 'string' && arg) || S.settings.lastChat); if (!chat) return null;
  const have = runs.get(chat.id)?.msgs || S.msgsCached(chat.id);
  const avReady = chat.charIds.every(id => !S.get('chars', id) || !String(S.get('chars', id)!.avatar || '').startsWith('dlav:'));
  const illReady = !!have && Illust.tailIds(have).every(id => Illust.shown(id) || Illust.missing(id));
  if (have && avReady && illReady) return null;
  const work = Promise.all([
    have ? (illReady ? Promise.resolve() : Illust.warm(Illust.tailIds(have))) : S.msgsFast(chat.id).then(list => Illust.warm(Illust.tailIds(list))),
    avReady ? Promise.resolve() : S.holdAvatars(chat.charIds),
    warmThumbsFor(chat.charIds.map(id => S.get('chars', id)?.avatar)),
  ]);
  return have ? Promise.race([work, new Promise(r => setTimeout(r, 140))]) : work;
};

// 오른쪽 서랍은 처음 열 때 코드를 받는다 (켤 때 싣지 않게). 한 번 열면 그 뒤로는 늘 그려 둔다 (닫혀도 안의 상태가 남게)
const Drawer = lazyComp(() => import('../chat/Drawer').then(m => m.Drawer));
let drawerSeen = false;
function DrawerSlot() { useCh('drawer'); useCh('layout'); if (cur.drawer) drawerSeen = true; return drawerSeen ? <Drawer /> : null; }

export const page = { name: 'chat', Component: ChatPage };
// 긴 대화의 조각 일부를 아직 찾지 못했다 (자료 폴더에서 받아 오는 중): 있는 만큼 보여 주고 알린다
on<{ chatId: string; missing: number }>('msgs:partial', d => { if (d?.missing) toast(t('chat.page.partial', { n: d.missing }), 'err'); });

const HudSlot = memo(function HudSlot() { return <div className="hud-slot"><Hud /></div>; });
const Scroll = memo(function Scroll() { return <div className="chat-scroll" ref={el => { ui.scroll = el; }} onScroll={onChatScroll}><Messages /></div>; });
const Foot = memo(function Foot() { return <Composer />; });

/** 가운데 칸: 상단 줄 · 상태창 · 메시지 · 입력창 */
function Main() {
  useCh('main');
  const c = cur.chat!, talk = modeOf(c) === 'talk';
  const cls = ['chat-main', c.bg && 'has-bg', c.charIds.length > 1 && 'is-group', talk ? 'mode-talk' : 'mode-rp', talk && c.scene?.on && 'in-scene'].filter(Boolean).join(' ');
  return <div className={cls} ref={el => { el?.style.setProperty('--chat-bg', c.bg ? `url("${c.bg}")` : 'none'); }}><Top /><HudSlot /><Scroll /><Foot /></div>;
}

function ChatPage({ arg }: { arg?: unknown }) {
  // 메시지가 이미 메모리에 있으면 첫 프레임부터 바로 'ready' 로 그린다 (빈 화면 → useEffect → flushSync 3단 렌더 제거)
  const [init] = useState(() => {
    cur.sideOpen = false; orderHooks();
    const id = (typeof arg === 'string' && arg) || S.settings.lastChat;
    const chat = S.get('chats', id) || [...S.chats].sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
    if (!chat) return { chat: null, list: null as ReturnType<typeof S.msgsCached> | null, sync: true };
    const cached = runs.get(chat.id)?.msgs ?? S.msgsCached(chat.id) ?? null;
    if (cached) {
      cur.chat = chat; cur.msgs = cached; cur.shown = truncation(); cur.lastPrompt = null; cur.openedAt = Date.now(); cur.chimeRun = 0;
      const total = cached.length, from = Math.max(0, total - cur.shown), FIRST = 12;
      let first = 0; for (let i = total - 1, n = 0; i >= from && first < FIRST; i--) { first++; n += (cached[i].swipes[cached[i].sw]?.text || '').length; if (first >= 3 && n > 1500) break; }
      cur.epoch++; cur.from = from; cur.cut = 0; cur.head = total - from > FIRST + 8 ? total - first : from;
      cur.revs.clear(); cur.fresh.clear();
      return { chat, list: cached, sync: true };
    }
    return { chat, list: null, sync: false };
  });
  useCh('layout');
  const [st, setSt] = useState<'wait' | 'none' | 'ready'>(() => !init.chat ? 'none' : init.sync ? 'ready' : 'wait');
  const layout = useRef<HTMLElement>(null), didBottom = useRef(false);
  // 화면 틀의 class 를 React 가 다시 적으면 초상 색 표시가 지워지므로 그릴 때마다 다시 물들인다
  useLayoutEffect(() => {
    ui.layout = layout.current;
    if (st === 'ready' && cur.chat && layout.current) tint(layout.current, charsOf(cur.chat)[0] ?? null);
    if (st === 'ready' && !didBottom.current && ui.scroll) { didBottom.current = true; ui.scroll.scrollTop = ui.scroll.scrollHeight; }
  });
  useEffect(() => {
    let live = true;
    void (async () => {
      const chat = init.chat;
      if (!chat) return;
      let list = init.list;
      if (!list) {
        const [got] = await Promise.all([runs.get(chat.id)?.msgs ?? S.msgsFast(chat.id),
          S.holdAvatars(chat.charIds).catch(e => console.warn(e))]);
        if (!live) return;
        list = got;
        cur.chat = chat; cur.msgs = list; cur.shown = truncation(); cur.lastPrompt = null; cur.openedAt = Date.now(); cur.chimeRun = 0;
        cur.head = list.length; cur.from = 0; cur.revs.clear(); cur.fresh.clear();
      } else if (chat.charIds.some(id => String(S.get('chars', id)?.avatar || '').startsWith('dlav:'))) {
        // 아직 꼬리표로만 있는 초상만 뒤에서 올려 다 올라오면 머리만 갱신한다 (이미 올라온 방은 중복 렌더 없음)
        void S.holdAvatars(chat.charIds).then(() => { if (live && cur.chat === chat) bump('top', 'dossier'); }).catch(e => console.warn(e));
      }
      bump('busy');   // 입력창의 보내기/멈추기를 이 방 기준으로
      if (!S.get('personas', chat.personaId)) {   // 정해 둔 페르소나가 없으면 이 방에서 마지막으로 쓴 이름, 그것도 없으면 지금 기본 페르소나로
        const last = [...list].reverse().find(m => m.role === 'user' && m.name), p = (last && S.personas.find(x => x.name === last.name)) || S.persona(chat);
        if (p) { chat.personaId = p.id; chat.personaAuto = true; S.save('chats', chat, true).catch(e => console.warn(e)); }
      }
      route.arg = chat.id;
      if (S.settings.lastChat !== chat.id) { S.settings.lastChat = chat.id; S.saveSettings(); }
      const owners = assetOwners(), had = { assets: Assets.ready(owners), mem: !!Memory.get(chat.id), illust: true };
      const loading = Promise.all([Assets.load(owners), Memory.load(chat.id)]).catch(e => console.warn(e));
      if (!init.sync) {
        flushSync(() => setSt('ready'));
        drawMain({ lazy: true });
      } else {
        // cur.epoch 을 올리는 drawMsgs 를 다시 부르지 않는다 — 이미 그려진 메시지를 언마운트/재마운트하지 않고 위쪽 나머지(growUp)만 이어 붙인다
        if (cur.head > cur.from) startGrow();
        pinBottom();
      }
      drawSide(); if (cur.drawer) drawDrawer();
      await loading;
      if (!live || cur.chat !== chat) return;
      if (!had.assets || !had.mem || !had.illust) fillLate(had, owners);
      emit('chat:open', chat); if (S.chats.some(c => c.temp && c.id !== chat.id)) void sweepTemp(chat.id).then(() => drawSide());   // 다른 방을 열면 임시 채팅은 지운다
      const awayFor = Date.now() - (chat.seenAt || chat.updatedAt || Date.now()); if (chat.unread) { chat.unread = 0; void S.save('chats', chat, true); drawSide(); }
      if (resume(chat)) armAuto();   // 기다리던 답이 있으면 그것이 먼저다 (사람처럼: src/chat/human.ts)
      else if (!(await catchUp(chat, awayFor))) armAuto();
      // 예전 꼴로 저장된 긴 방: 한가할 때 미리 조각으로 옮겨 둔다 (처음 보낼 때 목록 전체를 다시 쓰느라 멈추지 않게). 답변 중이면 미룬다
      if (S.splitDue(chat.id)) { const go2 = () => { if (!live || cur.chat !== chat || cur.msgs !== list) return; if (running()) { setTimeout(go2, 3000); return; } void S.putMsgs(chat.id, list).catch(e => console.warn('[메시지 저장]', e)); }; setTimeout(go2, 2500); }
    })();
    return () => { live = false; releaseView(); ui.layout = ui.scroll = ui.msgs = ui.side = null; ui.input = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const drawerOn = !!cur.drawer;
  useEffect(() => { document.documentElement.classList.toggle('chat-drawer', drawerOn); }, [drawerOn]);   // 서랍이 열렸는지를 문서 맨 위에도 (다른 곳의 CSS 가 body:has() 없이 보게)
  useEffect(() => () => document.documentElement.classList.remove('chat-drawer'), []);
  return <section className={['chat-layout', cur.drawer && 'with-drawer', cur.sideOpen && 'show-side'].filter(Boolean).join(' ')} ref={layout}>
    <aside className="chat-side" ref={sideRef}><Side /></aside>
    <aside className="dossier">{st === 'ready' ? <Dossier /> : null}</aside>
    {st === 'ready' ? <Main /> : <div className="chat-main">{st === 'none' ? <div className="empty big"><Icon name="moon" size={46} /><p>{t('chat.page.empty')}</p><Btn label={t('chat.page.toChars')} ic="home" cls="primary" onClick={() => go('home')} /></div> : null}</div>}
    <aside className="drawer"><DrawerSlot /></aside>
  </section>;
}
