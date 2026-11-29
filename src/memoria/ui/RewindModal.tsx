// 장기기억 — 정밀 시점 되감기 창 (3색 미리보기 · 프리셋 · 체크포인트 1클릭 되돌리기)
import { useState } from 'react';
import { Btn } from '../../kit';
import { openModal, toast } from '../../ui';
import { Memory } from '../../lib/memory';
import { persistMsgs, type StOpen } from './parts';
import { t, fmtNum } from '../../i18n';

/** 정밀 시점 되감기 모달을 연다. 완료 시 onDone(cpId) 콜백 호출 */
export function openRewindDialog(st: StOpen, initialCut?: number, onDone?: (cpId?: string) => void) {
  const { chat, mem, msgs } = st, M = Memory;
  if (!M.planRewindAfter || !M.executeRewindAfter) return;
  const maxMes = msgs.length;
  const defCut = initialCut != null ? Math.max(0, Math.min(maxMes, initialCut)) : Math.max(0, maxMes - 5);
  let closeFn: (() => void) | null = null;

  function Body() {
    const [cut, setCut] = useState(defCut);
    const [busy, setBusy] = useState(false);
    const plan = M.planRewindAfter!(mem, msgs, cut);
    const presets: [string, number][] = [
      [t('memoria.rewind.preset5'), Math.max(0, maxMes - 5)],
      [t('memoria.rewind.preset10'), Math.max(0, maxMes - 10)],
      [t('memoria.rewind.presetMid'), Math.floor(maxMes / 2)],
    ];
    const run = async () => {
      if (busy || M.busy()) return toast(t('memoria.tools.reset.busy'), 'err');
      setBusy(true);
      try {
        const res = await M.executeRewindAfter!(chat, mem, msgs, cut);
        if (res.unhid) await persistMsgs(chat, msgs);
        st.draft = null;
        M.override(chat.id, null);
        toast(t('memoria.rewind.done', { n: fmtNum(res.cutTurns) }), 'ok');
        closeFn?.();
        onDone?.(res.cpId);
        st.draw();
      } catch (e) {
        toast((e as Error).message || String(e), 'err');
      } finally {
        setBusy(false);
      }
    };
    return <div className="mm-dlg mm-rewind-dlg">
      <p className="hint">{t('memoria.rewind.desc')}</p>
      <div className="mm-rewind-ctrl">
        <label className="field">
          <span className="field-label">{t('memoria.rewind.keepLabel', { max: maxMes })}</span>
          <input className="inp" type="number" min={0} max={maxMes} value={cut} onChange={e => setCut(Math.max(0, Math.min(maxMes, Math.round(Number(e.target.value) || 0))))} />
        </label>
        <div className="mm-rewind-presets">
          {presets.map(([lbl, v]) => <button key={lbl} type="button" className={`btn ghost${cut === v ? ' on' : ''}`} onClick={() => setCut(v)}>{lbl}</button>)}
        </div>
      </div>
      <div className="mm-3bar" aria-label={t('memoria.rewind.barLabel')}>
        {plan.stayPct > 0 ? <i className="k-stay" style={{ width: `${plan.stayPct}%` }} title={t('memoria.rewind.legStay', { n: plan.keptTurns - plan.reopenTurns })} /> : null}
        {plan.reopenPct > 0 ? <i className="k-reopen" style={{ width: `${plan.reopenPct}%` }} title={t('memoria.rewind.legReopen', { n: plan.reopenTurns })} /> : null}
        {plan.cutPct > 0 ? <i className="k-cut" style={{ width: `${plan.cutPct}%` }} title={t('memoria.rewind.legCut', { n: plan.cutTurns })} /> : null}
      </div>
      <div className="mm-3leg">
        <span><i className="k-stay" />{t('memoria.rewind.legStay', { n: Math.max(0, plan.keptTurns - plan.reopenTurns) })}</span>
        <span><i className="k-reopen" />{t('memoria.rewind.legReopen', { n: plan.reopenTurns })}</span>
        <span><i className="k-cut" />{t('memoria.rewind.legCut', { n: plan.cutTurns })}</span>
      </div>
      <div className="mm-rewind-stats">
        <span>{t('memoria.rewind.impact', { chunks: plan.affectedChunks, arcs: plan.affectedArcs, memories: plan.cutMemories, cast: plan.cutCast, items: plan.cutItems })}</span>
        <small className="hint">{t('memoria.rewind.safeNote')}</small>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <Btn label={t('common.cancel')} cls="ghost" onClick={() => closeFn?.()} />
        <button type="button" className="btn primary" disabled={busy} onClick={() => void run()}>{t('memoria.rewind.apply')}</button>
      </div>
    </div>;
  }

  const m = openModal({ title: t('memoria.rewind.title'), body: <Body />, wide: false });
  closeFn = m.close;
}
