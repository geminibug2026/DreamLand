// 장기기억 — 대목 적기 창: 메시지 번호로 범위를 정해, 그 사이에 있었던 일을 기억 한 장으로 적는다 (사서 호출 1회)
import { useState } from 'react';
import { Btn } from '../../kit';
import { openModal, toast } from '../../ui';
import type { ChatM, Mem, Msg } from '../types';
import { Passage } from '../engine/passage';
import { Memory } from '../../lib/memory';
import { t, fmtNum } from '../../i18n';

export interface PassageDialogOpts { chat: ChatM; mem: Mem; msgs: Msg[]; /** 처음 채워 둘 범위 (메시지 자리, 0부터) */ from?: number; to?: number; onDone?: () => void }

/** 대목 적기 창을 연다. 화면의 번호는 #1부터 */
export function openPassageDialog({ chat, mem, msgs, from, to, onDone }: PassageDialogOpts) {
  if (!msgs.length) return toast(t('memoria.passage.noChat'));
  const last = msgs.length, clamp = (n: number) => Math.max(1, Math.min(last, Math.round(n) || 1));
  const a0 = clamp((from ?? Math.max(0, last - 20)) + 1), b0 = clamp((to ?? last - 1) + 1);
  let closeFn: (() => void) | null = null;

  function Body() {
    const [a, setA] = useState(String(Math.min(a0, b0))), [b, setB] = useState(String(Math.max(a0, b0))), [busy, setBusy] = useState(false);
    const num = (v: string) => { const n = Math.round(Number(v)); return v.trim() && Number.isFinite(n) ? n : NaN; }, na = num(a), nb = num(b);
    const range = Number.isFinite(na) && Number.isFinite(nb) ? Passage.range(msgs, na - 1, nb - 1) : null;
    const over = !!range && range.ids.length > Passage.MAX, old = range && !over ? Passage.existing(mem, msgs, range) : null;
    const peek = (n: number) => { const p = Number.isFinite(n) ? Passage.peek(chat, msgs, n - 1) : null; return p ? <><b>{`#${n} ${p.name}`}</b>{p.text || t('memoria.passage.noText')}</> : t('memoria.passage.noSuch'); };
    const note = !range ? t('memoria.passage.none') : over ? t('memoria.passage.tooMany', { n: fmtNum(range.ids.length), max: Passage.MAX }) : t('memoria.passage.willFile', { n: fmtNum(range.ids.length) }) + (old ? t('memoria.passage.redo') : '');
    const run = async () => {
      if (busy || !range || over) return;
      setBusy(true);
      try {
        const r = await Passage.file(chat, await Memory.load(chat.id), msgs, range);   // 창을 연 뒤 서고가 다시 읽혔어도 지금 서고에 적는다
        if (!r) return closeFn?.();   // 그사이 대화가 바뀌었다
        toast(t('memoria.passage.done', { label: r.m.label ? ` — ${r.m.label}` : '' }) + (r.echoed ? t('memoria.passage.doneEchoed') : ''), 'ok');
        closeFn?.(); onDone?.();
      } catch (e) {
        toast(t('memoria.passage.fail', { error: (e as Error).message || String(e) }), 'err');
      } finally { setBusy(false); }
    };
    return <div className="mm-dlg mm-psg">
      <p className="hint">{t('memoria.passage.desc', { last: fmtNum(last) })}</p>
      <label className="field"><span className="field-label">{t('memoria.passage.from')}</span>
        <input className="inp" type="number" inputMode="numeric" min={1} max={last} step={1} value={a} onChange={e => setA(e.target.value)} /></label>
      <p className="mm-psg-peek">{peek(na)}</p>
      <label className="field"><span className="field-label">{t('memoria.passage.to')}</span>
        <input className="inp" type="number" inputMode="numeric" min={1} max={last} step={1} value={b} onChange={e => setB(e.target.value)} /></label>
      <p className="mm-psg-peek">{peek(nb)}</p>
      <p className={`mm-psg-note${!range || over ? ' warn' : ''}`}>{note}</p>
      <small className="hint">{t('memoria.passage.rule')}</small>
      <div className="mm-psg-foot">
        <Btn label={t('common.cancel')} cls="ghost" onClick={() => closeFn?.()} />
        <button type="button" className="btn primary" disabled={busy || !range || over} onClick={() => void run()}>{busy ? t('memoria.passage.filing') : t('memoria.passage.file')}</button>
      </div>
    </div>;
  }

  const m = openModal({ title: t('memoria.passage.title'), body: <Body />, wide: false });
  closeFn = m.close;
}
