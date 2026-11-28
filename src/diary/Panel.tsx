// 일기장이 장면 패널에 꽂는 칸: 이달의 달 · 다가오는 약속 (features/diary.tsx 가 그 자리에 단다). 패널을 처음 열 때 받는다
import { useEffect, useReducer } from 'react';
import { Btn } from '../kit';
import { A, Promises } from './logic';
import { Glyph, MoonMini } from './parts';
import type { DChat, Msg } from './types';
import { chatApi } from '../chat/actions';
import { go } from '../lib/router';
import * as core from '../lib/core';
import * as K from '../lib/f-keepsake';
import { t as tr, tn, getLang, fmtDate } from '../i18n';

// 창(약속 · 한 권으로 묶기)은 누를 때 받는다
type Dlg = typeof import('./dialogs');
const promiseDialog = (...a: Parameters<Dlg['promiseDialog']>) => import('./dialogs').then(m => m.promiseDialog(...a));
const bindDialog = (...a: Parameters<Dlg['bindDialog']>) => import('./dialogs').then(m => m.bindDialog(...a));
const now = () => core.now();
const toCal = (chatId?: string, day?: string) => go('diary', { tab: 'calendar', chatId, day });

/** 대화 화면 옆 패널: 이달의 달 · 다가오는 약속 */
export function Panel({ chat, msgs: first, host }: { chat: DChat; msgs: Msg[]; host: HTMLElement }) {
  const [msgs, setMsgs] = useReducer((_: Msg[], m: Msg[]) => [...m], first);
  useEffect(() => core.on<DChat | null>('almanac:changed', c => { if (c && host.isConnected && c.id === chat.id) setMsgs(chatApi.current().msgs || []); }), [chat, host]);
  const k = K, today = k.dayKey(now()), mk = k.monthKey(now()), st = k.monthStats(k.collectDays(chat, msgs), mk, A().goal, today), list = Promises.of(chat).filter(p => !p.done && k.diffDays(today, p.date) >= -7).slice(0, 5);
  return <>
    <button className="alm-pmoon" title={tr('diary.panel.open')} onClick={() => toCal(chat.id)}><MoonMini fill={st.fill} size={34} /><div><b>{tr('diary.panel.month', { month: getLang() === 'ko' ? `${+mk.slice(5)}월` : fmtDate(new Date(+mk.slice(0, 4), +mk.slice(5) - 1, 1), { month: 'long' }), active: st.active, target: st.target })}</b><small>{st.full ? tr('diary.panel.full') : tn('diary.panel.left', st.left, { phase: k.phaseLabel(k.fillToPhase(st.fill)) })}</small></div></button>
    {list.length ? <div className="alm-plist">{list.map(p => { const s = k.promiseState(p, today); return <button key={p.id} className={`alm-pmini ${s}`} onClick={() => toCal(chat.id, p.date)}><Glyph name={s === 'upcoming' ? 'open' : s} /><span>{p.what}</span><small>{p.date === today ? tr('diary.today') : getLang() === 'ko' ? `${+p.date.slice(5, 7)}.${+p.date.slice(8)}` : fmtDate(K.keyDate(p.date), { month: 'numeric', day: 'numeric' })}</small></button>; })}</div> : <p className="dim">{tr('diary.panel.noPromise')}</p>}
    <div className="row wrap"><Btn label={tr('diary.promise.add')} ic="plus" cls="ghost" onClick={() => void promiseDialog(chat)} /><Btn label={tr('diary.tab.promises')} ic="note" cls="ghost" onClick={() => go('diary', { tab: 'promises', chatId: chat.id })} /><Btn label={tr('diary.bind.title')} ic="book" cls="ghost" onClick={() => void bindDialog(chat)} /></div>
  </>;
}
