// 로어북 세트 — 여러 로어북을 하나의 이름 붙은 세트로 묶어 전역 · 방 단위로 1클릭 일괄 켜기/끄기
import { useState } from 'react';
import { Btn, IconBtn } from '../kit';
import { openModal, promptBox, toast } from '../ui';
import { S, uid } from '../lib/core';
import type { Chat } from '../lib/types';
import { t } from '../i18n';

export interface LoreSet {
  id: string;
  name: string;
  bookIds: string[];
}

export function getLoreSets(): LoreSet[] {
  const s = S.settings as { loreSets?: LoreSet[] };
  if (!Array.isArray(s.loreSets)) s.loreSets = [];
  return s.loreSets;
}

function SetsBody({ chat, onChange }: { chat?: Chat | null; onChange?: () => void }) {
  const [, bump] = useState(0);
  const redraw = () => { bump(n => n + 1); onChange?.(); };
  const [editId, setEditId] = useState('');
  const sets = getLoreSets();

  const createSet = async () => {
    const name = await promptBox(t('loreSets.nameAsk'), '');
    if (!name?.trim()) return;
    const item: LoreSet = { id: uid(), name: name.trim().slice(0, 40), bookIds: [] };
    sets.push(item);
    S.set({});
    setEditId(item.id);
    redraw();
  };

  const toggleBook = (set: LoreSet, bookId: string) => {
    if (set.bookIds.includes(bookId)) set.bookIds = set.bookIds.filter(id => id !== bookId);
    else set.bookIds = [...set.bookIds, bookId];
    S.set({});
    redraw();
  };

  const liveIds = (set: LoreSet) => set.bookIds.filter(id => S.lore.some(b => b.id === id));

  const isAllOn = (set: LoreSet) => {
    const ids = liveIds(set);
    const pool = chat ? (chat.loreIds || []) : (S.settings.activeLore || []);
    return ids.length > 0 && ids.every(id => pool.includes(id));
  };

  const toggleSet = async (set: LoreSet) => {
    const ids = liveIds(set);
    if (!ids.length) { setEditId(set.id); return; }
    const allOn = isAllOn(set);
    if (chat) {
      const cur = new Set(chat.loreIds || []);
      for (const id of ids) { if (allOn) cur.delete(id); else cur.add(id); }
      chat.loreIds = [...cur];
      await S.save('chats', chat, true);
    } else {
      const cur = new Set(S.settings.activeLore || []);
      for (const id of ids) { if (allOn) cur.delete(id); else cur.add(id); }
      S.set({ activeLore: [...cur] });
    }
    toast(t(allOn ? 'loreSets.turnedOff' : 'loreSets.turnedOn', { name: set.name, n: ids.length }), 'ok');
    redraw();
  };

  const editing = sets.find(x => x.id === editId);

  return <div className="col" style={{ gap: 12 }}>
    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <small className="hint">{chat ? t('loreSets.scopeChat') : t('loreSets.scopeGlobal')}</small>
      <Btn label={t('loreSets.new')} ic="plus" cls="primary" onClick={() => void createSet()} />
    </div>

    {sets.length ? <div className="ls-list">
      {sets.map(set => {
        const on = isAllOn(set);
        const active = editId === set.id;
        return <div key={set.id} className={`ls-row${on ? ' on' : ''}${active ? ' editing' : ''}`} onClick={() => setEditId(active ? '' : set.id)}>
          <div className="ls-info">
            <b>{set.name}</b>
            <span className="ls-count">{t('loreSets.count', { n: liveIds(set).length })}</span>
          </div>
          <div className="ls-acts" onClick={e => e.stopPropagation()}>
            <Btn label={on ? t('loreSets.off') : t('loreSets.on')} ic={on ? 'check' : 'play'} cls={on ? 'primary' : 'ghost'} onClick={() => void toggleSet(set)} />
            <IconBtn ic="edit" cls="tiny" title={t('common.edit')} onClick={() => setEditId(active ? '' : set.id)} />
            <IconBtn ic="trash" cls="tiny" title={t('common.delete')} onClick={() => { const idx = sets.indexOf(set); if (idx >= 0) sets.splice(idx, 1); S.set({}); if (editId === set.id) setEditId(''); redraw(); }} />
          </div>
        </div>;
      })}
    </div> : <p className="hint">{t('loreSets.empty')}</p>}

    {editing ? <div className="ls-edit">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <b>{t('loreSets.pickBooks', { name: editing.name })}</b>
        <Btn label={t('common.close')} cls="ghost" onClick={() => setEditId('')} />
      </div>
      <div className="ls-books">
        {S.lore.map(b => <label key={b.id} className="check">
          <input type="checkbox" checked={editing.bookIds.includes(b.id)} onChange={() => toggleBook(editing, b.id)} />
          <i /><span>{b.name}</span>
        </label>)}
        {!S.lore.length ? <small className="hint">{t('lore.page.empty')}</small> : null}
      </div>
    </div> : null}
  </div>;
}

export function openLoreSets(chat?: Chat | null, onChange?: () => void) {
  openModal({ title: t('loreSets.title'), wide: true, body: <SetsBody chat={chat} onChange={onChange} /> });
}
