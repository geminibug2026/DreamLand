// 일기장 · 달력이 대화 화면 등에 꽂는 것들: 약속 태그 지우기 · 프롬프트 조각 · 패널 · 메시지/입력창 메뉴 · 명령어 · 답변 뒤 처리
// 옛 diary.js · f-almanac.js 는 js/boot.js 의 FEATURES 에서 빠졌다 (등록은 여기 한 곳)
import { mountInto } from '../kit';
import { toast } from '../ui';
import { Promises, afterReply, cleanText, onChatOpen, promptPieces, seed, syncChat, syncLive } from '../diary/logic';
import type { DChat } from '../diary/types';
import { chatApi } from '../chat/actions';
import { go } from '../lib/router';
import * as hooks from '../lib/hooks';
import * as core from '../lib/core';
import * as K from '../lib/f-keepsake';
import { t as tr } from '../i18n';
import { cssHref } from '../lib/cssv';
import { lazyComp } from '../lib/lazy';

// 책 · 창(약속 · 한 권으로 묶기)은 처음 열 때 코드를 받는다 (켤 때 싣지 않게). 대화 화면에 꽂는 약속 · 기념품 처리는 위에서 그대로 싣는다
type Dlg = typeof import('../diary/dialogs');
const openDiary = (...a: Parameters<typeof import('../diary/Book').openDiary>) => import('../diary/Book').then(m => m.openDiary(...a));
const promiseDialog = (...a: Parameters<Dlg['promiseDialog']>) => import('../diary/dialogs').then(m => m.promiseDialog(...a));
const bindDialog = (...a: Parameters<Dlg['bindDialog']>) => import('../diary/dialogs').then(m => m.bindDialog(...a));
// 장면 패널의 칸(이달의 달 · 다가오는 약속)도 처음 열 때 받는다
const Panel = lazyComp(() => import('../diary/Panel').then(m => m.Panel));

const OWNER = 'almanac';
const now = () => core.now();
const toCal = (chatId?: string, day?: string) => go('diary', { tab: 'calendar', chatId, day });

function setup() {
  if (!document.querySelector('link[data-almanac]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(cssHref('almanac.css'), document.baseURI).href; l.dataset.almanac = '1'; document.head.append(l); }
  const { on } = core, { X, dropOwner } = hooks;
  dropOwner(OWNER);   // 옛 모듈이 먼저 꽂아 둔 것이 있으면 걷어 내고 꽂는다
  // 화면에 보이기 직전: 약속 태그를 지운다 (쓰는 도중에도)
  X.filters.push({ owner: OWNER, fn: text => K.stripPromiseTags(text) });
  X.prompt.push({ owner: OWNER, fn: promptPieces });
  on('message:received', afterReply);
  on<DChat | null>('chat:open', c => void onChatOpen(c));
  on<{ chat?: DChat } | undefined>('scene:close', a => void syncLive(a));
  on<{ chat?: DChat } | undefined>('generate:end', a => void syncLive(a));
  on<DChat | { chat?: DChat; at?: string } | null>('diary:open', a => { if (!a) return; if ('chat' in a && a.chat) void openDiary((a as { chat: DChat }).chat, a as { at?: string }); else void openDiary(a as DChat); });

  let panelOff: (() => void) | null = null;
  X.panels.push({ owner: OWNER, id: 'almanac', get title() { return tr('diary.panel.title'); }, icon: 'moon', render: (chat, msgs) => {
    panelOff?.();
    const host = document.createElement('div'); host.className = 'alm-panel';
    panelOff = mountInto(host, <Panel chat={chat} msgs={msgs || []} host={host} />);
    syncChat(chat, msgs || [], { quiet: false }).catch(() => { });
    return host;
  } });
  X.actions.push({ owner: OWNER, id: 'alm-promise', get label() { return tr('diary.act.asPromise'); }, icon: 'note', run: (m, chat) => promiseDialog(chat!, null, { what: cleanText(m).split('\n').map(s => s.trim()).filter(Boolean)[0]?.replace(/^["“]|["”]$/g, '').slice(0, 60) || '', date: K.addDays(K.dayKey(now()), 1), msgId: m.id }) });
  X.actions.push({ owner: OWNER, id: 'alm-day', get label() { return tr('diary.act.dayCal'); }, icon: 'moon', run: (m, chat) => toCal(chat!.id, K.dayKey(K.msgTs(m) || now())) });
  X.composer.push({ owner: OWNER, id: 'alm-add', get label() { return tr('diary.promise.add'); }, icon: 'note', run: () => { const c = chatApi.current().chat; if (c) void promiseDialog(c); } });
  X.composer.push({ owner: OWNER, id: 'alm-open', get label() { return tr('diary.act.openCal'); }, icon: 'moon', run: () => toCal(chatApi.current().chat?.id) });
  X.commands.set('/promise', { owner: OWNER, get help() { return tr('diary.cmd.promise'); }, run: async (arg, api) => {
    const k = K, chat = api.current().chat; if (!chat) return; const tok = String(arg || '').trim().split(/\s+/).filter(Boolean);
    if (!tok.length) return promiseDialog(chat);
    for (let n = Math.min(3, tok.length - 1); n >= 1; n--) { const date = k.resolveDate(tok.slice(0, n).join(' ')); if (!date) continue; let rest = tok.slice(n), time = k.normTime(rest[0]); if (time && rest.length > 1) rest = rest.slice(1); else time = ''; const p = await Promises.add(chat, { date, time, what: rest.join(' ') }); return toast(tr('diary.toast.promiseAdded', { date: k.showDate(p.date, { year: false }), what: p.what })); }
    return promiseDialog(chat, null, { what: tok.join(' ') });
  } });
  X.commands.set('/almanac', { owner: OWNER, get help() { return tr('diary.cmd.almanac'); }, run: (_, api) => toCal(api.current().chat?.id) });
  X.commands.set('/bind', { owner: OWNER, get help() { return tr('diary.cmd.bind'); }, run: (_, api) => { const c = api.current().chat; if (c) return bindDialog(c); } });

  seed();
}

export const feature = { name: 'diary', setup };
