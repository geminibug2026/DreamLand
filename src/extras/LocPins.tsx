// 장소 배경 자동 전환 핀 (Location Pins) — 장면 · 상태에 장소 키워드가 나오면 채팅 배경을 부드럽게 자동 전환한다
import { useState } from 'react';
import { Btn, IconBtn } from '../kit';
import { openModal, toast } from '../ui';
import { S, msgText, pickFiles, readDataURL, shrinkImage, uid } from '../lib/core';
import type { Chat, Msg } from '../lib/types';
import { t } from '../i18n';

export interface LocPin {
  id: string;
  label: string;
  keywords: string;   // 쉼표 구분 (예: 카페, cafe, 커피숍)
  bg: string;         // dataURL or URL
}

export type ChatWithPins = Chat & { locPins?: LocPin[]; locPinAuto?: boolean };

/** 텍스트(최신 메시지 · 트래커 장소)에 일치하는 장소 핀을 찾아 배경을 자동 전환한다 */
export function matchLocPin(chat: ChatWithPins, msg?: Msg): LocPin | null {
  const pins = chat.locPins;
  if (!pins?.length || chat.locPinAuto === false) return null;
  const hay = [
    chat.tracker?.location, chat.tracker?.place, chat.tracker?.장소, chat.tracker?.위치,
    msg ? msgText(msg).slice(-1400) : '',
  ].filter(Boolean).join('\n').toLowerCase();
  if (!hay.trim()) return null;
  for (const p of pins) {
    if (!p.bg) continue;
    const kws = String(p.keywords || p.label || '').split(/[,，\n]+/).map(k => k.trim().toLowerCase()).filter(k => k.length >= 2);
    if (kws.some(kw => hay.includes(kw))) return p;
  }
  return null;
}

function PinsBody({ chat, onApply }: { chat: ChatWithPins; onApply: () => void }) {
  const [, bump] = useState(0);
  const redraw = () => bump(n => n + 1);
  const pins = chat.locPins ||= [];
  const auto = chat.locPinAuto !== false;

  const addPin = async () => {
    const [f] = await pickFiles({ accept: 'image/*' });
    if (!f) return;
    const bg = await shrinkImage(await readDataURL(f), 1920, 'image/jpeg', 0.84);
    pins.push({ id: uid(), label: f.name.replace(/\.[^.]+$/, '').slice(0, 24), keywords: '', bg });
    await S.save('chats', chat, true);
    redraw();
  };

  const applyNow = async (p: LocPin) => {
    chat.bg = p.bg;
    await S.save('chats', chat, true);
    onApply();
    toast(t('locPins.switched', { name: p.label || p.keywords }), 'ok');
  };

  return <div className="col" style={{ gap: 12 }}>
    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <label className="check">
        <input type="checkbox" checked={auto} onChange={async e => { chat.locPinAuto = e.target.checked; await S.save('chats', chat, true); redraw(); }} />
        <i /><span>{t('locPins.autoToggle')}</span>
      </label>
      <Btn label={t('locPins.add')} ic="upload" cls="primary" onClick={() => void addPin()} />
    </div>
    <p className="hint">{t('locPins.hint')}</p>
    {pins.length ? <div className="lp-grid">
      {pins.map((p, i) => <div key={p.id} className={`lp-card${chat.bg === p.bg ? ' on' : ''}`}>
        <div className="lp-thumb" style={{ backgroundImage: `url("${p.bg}")` }} onClick={() => void applyNow(p)} />
        <div className="lp-fields">
          <input className="inp" defaultValue={p.label} placeholder={t('locPins.labelPh')} onChange={e => { p.label = e.target.value; void S.save('chats', chat, true); }} />
          <input className="inp" defaultValue={p.keywords} placeholder={t('locPins.kwPh')} onChange={e => { p.keywords = e.target.value; void S.save('chats', chat, true); }} />
          <div className="lp-acts">
            <Btn label={t('locPins.useNow')} ic="image" cls="ghost" onClick={() => void applyNow(p)} />
            <IconBtn ic="trash" cls="tiny" title={t('common.delete')} onClick={async () => { pins.splice(i, 1); await S.save('chats', chat, true); redraw(); }} />
          </div>
        </div>
      </div>)}
    </div> : <p className="hint">{t('locPins.empty')}</p>}
  </div>;
}

export function openLocPins(chat: Chat, onApply: () => void) {
  openModal({ title: t('locPins.title'), wide: true, body: <PinsBody chat={chat as ChatWithPins} onApply={onApply} /> });
}
