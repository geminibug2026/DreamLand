// 캐릭터 확장 프로필: 겉모습(Public Face) · 이름 붙은 프로필 프리셋(Field Alts) · 새 대화 온보딩 질문(Questions)
import { useState } from 'react';
import { Btn, IconBtn } from '../kit';
import { openModal, toast } from '../ui';
import { S, uid } from '../lib/core';
import type { Char, Chat } from '../lib/types';
import { t } from '../i18n';

export interface FieldAlt {
  id: string;
  name: string;
  description?: string;
  personality?: string;
  scenario?: string;
}

export interface CardQuestion {
  key: string;
  label: string;
  placeholder?: string;
  options?: string[];
  default?: string;
}

export type CharWithExtras = Char & {
  publicFace?: string;
  fieldAlts?: FieldAlt[];
  questions?: CardQuestion[];
};

/** 새 대화 시작 시 캐릭터에 정의된 온보딩 질문 모달을 띄우고, 응답을 chat.vars 에 채운다 */
export function askCardQuestions(charName: string, questions: CardQuestion[], chat: Chat): Promise<boolean> {
  if (!questions.length) return Promise.resolve(true);
  return new Promise(resolve => {
    let settled = false;
    const fin = (ok: boolean) => { if (!settled) { settled = true; resolve(ok); } };
    let closeFn: (() => void) | null = null;

    function FormBody() {
      const [vals, setVals] = useState<Record<string, string>>(() =>
        Object.fromEntries(questions.map(q => [q.key, chat.vars?.[q.key] ?? q.default ?? q.options?.[0] ?? '']))
      );
      const apply = () => {
        chat.vars = { ...(chat.vars || {}) };
        for (const q of questions) {
          const v = (vals[q.key] ?? '').trim();
          if (v) chat.vars[q.key] = v;
        }
        fin(true);
        closeFn?.();
      };
      return <div className="col" style={{ gap: 12 }}>
        <p className="hint">{t('cardExtras.qModalHint', { name: charName })}</p>
        {questions.map(q => <label key={q.key} className="field">
          <span className="field-label">{q.label || q.key} <code style={{ fontSize: '.8em' }}>{`{{${q.key}}}`}</code></span>
          {q.options?.length ? <select className="inp" value={vals[q.key] || ''} onChange={e => setVals(v => ({ ...v, [q.key]: e.target.value }))}>
            {q.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
          </select> : <input className="inp" value={vals[q.key] || ''} placeholder={q.placeholder || ''} onChange={e => setVals(v => ({ ...v, [q.key]: e.target.value }))} />}
        </label>)}
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <Btn label={t('common.cancel')} cls="ghost" onClick={() => { fin(false); closeFn?.(); }} />
          <Btn label={t('cardExtras.qStart')} ic="check" cls="primary" onClick={apply} />
        </div>
      </div>;
    }

    const h = openModal({ title: t('cardExtras.qModalTitle', { name: charName }), body: <FormBody />, onClose: () => fin(false) });
    closeFn = h.close;
  });
}

/** 캐릭터 편집기 안의 확장 설정 UI (Public Face · Field Alts · Onboarding Questions) */
export function CardExtrasSection({ c, save }: { c: CharWithExtras; save: () => void }) {
  const [, bump] = useState(0);
  const redraw = () => bump(n => n + 1);
  const alts = c.fieldAlts ||= [];
  const qs = c.questions ||= [];

  const addAlt = () => {
    alts.push({ id: uid(), name: t('cardExtras.altDefaultName', { n: alts.length + 1 }), description: '', personality: '', scenario: '' });
    save(); redraw();
  };
  const addQ = () => {
    qs.push({ key: `var_${qs.length + 1}`, label: '', placeholder: '', options: [], default: '' });
    save(); redraw();
  };

  return <div className="ce-wrap">
    <div className="ce-sec">
      <h4 className="form-sec">{t('cardExtras.pfTitle')}</h4>
      <p className="hint">{t('cardExtras.pfHint')}</p>
      <textarea className="inp" rows={4} defaultValue={c.publicFace || ''} placeholder={t('cardExtras.pfPh')} onChange={e => { c.publicFace = e.target.value; save(); }} />
    </div>

    <div className="ce-sec">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div><h4 className="form-sec">{t('cardExtras.altTitle')}</h4><p className="hint">{t('cardExtras.altHint')}</p></div>
        <Btn label={t('cardExtras.altAdd')} ic="plus" cls="ghost" onClick={addAlt} />
      </div>
      {alts.map((a, i) => <details key={a.id} className="ce-card" open={i === alts.length - 1}>
        <summary>
          <b>{a.name || `#${i + 1}`}</b>
          <IconBtn ic="trash" cls="tiny" title={t('common.delete')} onClick={e => { e.preventDefault(); alts.splice(i, 1); save(); redraw(); }} />
        </summary>
        <div className="col" style={{ gap: 8, paddingTop: 8 }}>
          <input className="inp" defaultValue={a.name} placeholder={t('cardExtras.altNamePh')} onChange={e => { a.name = e.target.value; save(); }} />
          <textarea className="inp" rows={4} defaultValue={a.description || ''} placeholder={t('cardExtras.altDescPh')} onChange={e => { a.description = e.target.value; save(); }} />
          <textarea className="inp" rows={2} defaultValue={a.personality || ''} placeholder={t('cardExtras.altPersPh')} onChange={e => { a.personality = e.target.value; save(); }} />
          <textarea className="inp" rows={2} defaultValue={a.scenario || ''} placeholder={t('cardExtras.altScenPh')} onChange={e => { a.scenario = e.target.value; save(); }} />
        </div>
      </details>)}
    </div>

    <div className="ce-sec">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div><h4 className="form-sec">{t('cardExtras.qTitle')}</h4><p className="hint">{t('cardExtras.qHint')}</p></div>
        <Btn label={t('cardExtras.qAdd')} ic="plus" cls="ghost" onClick={addQ} />
      </div>
      {qs.map((q, i) => <div key={i} className="ce-qrow">
        <div className="row wrap" style={{ gap: 6 }}>
          <input className="inp" style={{ flex: '1 1 110px' }} defaultValue={q.key} placeholder={t('cardExtras.qKeyPh')} onChange={e => { q.key = e.target.value.replace(/[^\w가-힣-]/g, ''); save(); }} />
          <input className="inp" style={{ flex: '2 1 180px' }} defaultValue={q.label} placeholder={t('cardExtras.qLabelPh')} onChange={e => { q.label = e.target.value; save(); }} />
          <IconBtn ic="trash" cls="tiny" title={t('common.delete')} onClick={() => { qs.splice(i, 1); save(); redraw(); }} />
        </div>
        <input className="inp" defaultValue={(q.options || []).join(', ')} placeholder={t('cardExtras.qOptsPh')} onChange={e => { q.options = e.target.value.split(',').map(s => s.trim()).filter(Boolean); save(); }} />
      </div>)}
    </div>
  </div>;
}

/** 채팅방 드로어에서 캐릭터별 Field Alt 를 1클릭으로 바꾼다 */
export function openFieldAltPicker(chat: Chat, onDone: () => void) {
  const chars = chat.charIds.map(id => S.get('chars', id) as CharWithExtras | undefined).filter((c): c is CharWithExtras => !!c && !!c.fieldAlts?.length);
  if (!chars.length) return toast(t('cardExtras.noAlts'));
  const map = ((chat as { fieldAltByChar?: Record<string, string> }).fieldAltByChar ||= {});
  let closeFn: (() => void) | null = null;
  function Body() {
    const [, bump] = useState(0);
    return <div className="col" style={{ gap: 10 }}>
      {chars.map(ch => <label key={ch.id} className="field">
        <span className="field-label">{ch.name}</span>
        <select className="inp" value={map[ch.id] || ''} onChange={async e => {
          const v = e.target.value;
          if (v) map[ch.id] = v; else delete map[ch.id];
          await S.save('chats', chat, true);
          bump(n => n + 1);
          onDone();
          toast(t('cardExtras.altSwitched'), 'ok');
        }}>
          <option value="">{t('cardExtras.altBase')}</option>
          {(ch.fieldAlts || []).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>)}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Btn label={t('common.close')} cls="primary" onClick={() => closeFn?.()} /></div>
    </div>;
  }
  const h = openModal({ title: t('cardExtras.altSwitchTitle'), body: <Body /> });
  closeFn = h.close;
}
