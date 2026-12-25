// 장기기억 — 검사 탭: 어긋난 곳 자동 감지 · 요약 손질/채점 · 잊은 것 찾기 (깔끔한 3단계 카드 UX)
import { useState, type MouseEvent, type ReactNode } from 'react';
import { Btn, useEvents } from '../../kit';
import { promptBox, toast } from '../../ui';
import { fmtDate, t } from '../../i18n';
import { Memory } from '../../lib/memory';
import { Auditor, srcLabel } from '../engine/audit';
import { liveFindings, sumSecs, turnRanges, whenOf } from '../engine/auditCore';
import { FORGOT_SCENES, Forgot, forgotCalls, type MendPlan } from '../engine/forgot';
import { visibleProse } from '../engine/base';
import { msgText } from '../../lib/core';
import { FORGOT_CAUSE, type ForgotHole } from '../forgot';
import type { CheckMode, DriftFinding, GradeItem, SumIssue, SumSec } from '../engine/auditCore';
import { None, Sec, busyBtn, ensureCfg, saveCfg, type StOpen } from './parts';
import { onJump } from './viewsShared';

const Jump = ({ n }: { n?: number }) => n ? <button className="mm-st-jump" type="button" data-mes={n}>{`#${n}`}</button> : null;
const Span = ({ from, to }: { from?: number; to?: number }) => from ? <span className="mm-au-span"><Jump n={from} />{to && to > from ? <><i>–</i><Jump n={to} /></> : null}</span> : null;
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const whenText = (at: number) => { const time = fmtDate(at, { hour: '2-digit', minute: '2-digit', hour12: false }); return sameDay(at, Date.now()) ? t('memoria.audit.today', { time }) : `${fmtDate(at, { month: 'numeric', day: 'numeric' })} ${time}`; };
const num = (n: number) => Math.round(n).toLocaleString();
const run = (fn: () => unknown) => (e: MouseEvent<HTMLButtonElement>) => void busyBtn(e.currentTarget, fn);

/** 어긋난 곳 한 건 */
function Finding({ f, off, children }: { f: DriftFinding; off?: string; children?: ReactNode }) {
  return <article className={`mm-card mm-au-card${off ? ' off' : ''}`}>
    <header><Jump n={f.no} /><b>{f.who}</b><em className="mm-tag">{t('memoria.audit.kind.' + f.kind)}</em>{off ? <em className="mm-tag dash">{off}</em> : <em className="mm-tag on">{t('memoria.audit.verified')}</em>}</header>
    <p className="mm-sum">{f.text}</p>
    {f.quote ? <blockquote>{`“${f.quote}”`}</blockquote> : null}
    {f.evidence ? <div className="mm-evid mm-au-evid"><span>{t('memoria.audit.evidence', { text: f.evidence })}</span>{f.src ? <span className="mm-au-src"><small>{srcLabel({ ...f.src, from: 0 })}</small><Span from={f.src.from} to={f.src.to} /></span> : null}</div> : null}
    {children ? <footer className="mm-au-acts">{children}</footer> : null}
  </article>;
}

/** 1. 어긋난 곳 자동 감지 */
function Drift({ st, redraw }: { st: StOpen; redraw: () => void }) {
  const cfg = ensureCfg(), chat = st.chat, mem = st.mem, msgs = st.msgs, mode = Auditor.mode(), every = Auditor.every(), report = mem.audit?.drift || null;
  const setMode = (m: CheckMode) => { Auditor.setMode(m, every); redraw(); };
  const check = async () => { const r = await Auditor.runDrift(chat, msgs, { manual: true }); if (r) toast(r.findings.some(f => f.ok) ? t('memoria.audit.drift.doneFound', { n: r.findings.filter(f => f.ok).length }) : t('memoria.audit.drift.doneClean', { n: r.checked }), 'ok'); redraw(); };
  const dismiss = (f: DriftFinding, on: boolean) => async () => { await Auditor.dismiss(chat, mem, msgs, f.id, on); redraw(); };
  const live = liveFindings(report, msgs), liveIds = new Set(live.map(f => f.id)), aside = (report?.findings || []).filter(f => !liveIds.has(f.id)), due = Auditor.due(mem, msgs), note = Auditor.noteState(mem, msgs);
  const rest = report ? report.checked - new Set(live.map(f => f.msgId)).size : 0;
  const cadence = mode === 'batch' ? t('memoria.audit.drift.cadence', { n: every }) : mode === 'each' ? t('memoria.audit.drift.cadenceEach') : t('memoria.audit.drift.cadenceOff');
  return <Sec title={t('memoria.audit.drift.title')} desc={t('memoria.audit.drift.desc')}>
    <div className="mm-au-row">
      <div className="mm-seg3 mm-au-seg" role="group" aria-label={t('memoria.audit.mode.label')}>
        {([['off', t('memoria.audit.mode.off')], ['each', t('memoria.audit.mode.each')], ['batch', t('memoria.audit.mode.batch', { n: every })]] as const).map(([id, label]) =>
          <button key={id} type="button" className={mode === id ? 'on' : undefined} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}
      </div>
      {mode === 'batch' ? <label className="mm-au-num">{t('memoria.audit.every.before')}<input className="inp" type="number" inputMode="numeric" min={2} max={30} step={1} defaultValue={every} aria-label={t('memoria.audit.every.aria')} onChange={e => { const n = Math.round(+e.target.value); if (n >= 2 && n <= 30) { Auditor.setMode('batch', n); redraw(); } }} />{t('memoria.audit.every.after')}</label> : null}
      <button className="btn primary" type="button" disabled={!cfg.enabled} title={t('memoria.audit.drift.nowTitle', { n: every })} onClick={run(check)}>{t('memoria.audit.drift.now')}</button>
    </div>
    <p className="mm-au-foot">{mode === 'batch' ? (due.anchored ? (due.need ? t('memoria.audit.drift.next', { n: due.need }) : t('memoria.audit.drift.nextNow')) : t('memoria.audit.drift.nextStart', { n: every })) : mode === 'each' ? t('memoria.audit.mode.eachHint') : t('memoria.audit.mode.offHint')}</p>
    <label className="check mm-opt"><input type="checkbox" defaultChecked={cfg.driftNote !== false} onChange={e => { ensureCfg().driftNote = e.target.checked; saveCfg(); redraw(); }} /><i /><span className="mm-opt-text"><b>{t('memoria.audit.note.label')}</b><small>{t('memoria.audit.note.hint')}</small></span></label>
    {report ? <div className="mm-au-list">
      <p className="mm-au-head">{t('memoria.audit.drift.head', { n: live.length })}<small>{` · ${whenText(report.at)} · #${report.from}–#${report.to} · ${t('memoria.audit.drift.checked', { n: report.checked })}`}</small></p>
      {live.map(f => <Finding key={f.id} f={f}><button className="btn ghost" type="button" title={t('memoria.audit.fineTitle')} onClick={run(dismiss(f, true))}>{t('memoria.audit.fine')}</button></Finding>)}
      <p className="mm-au-foot">{live.length ? (rest > 0 ? t('memoria.audit.drift.rest', { n: rest }) : '') : t('memoria.audit.drift.allClean', { n: report.checked })}</p>
      {aside.length ? <details className="mm-details"><summary>{t('memoria.audit.drift.aside', { n: aside.length })}</summary><p className="hint">{t('memoria.audit.drift.asideHint')}</p>
        {aside.map(f => <Finding key={f.id} f={f} off={f.dismissed ? t('memoria.audit.fine') : !f.ok ? t('memoria.audit.unverified') : t('memoria.audit.changed')}>{f.dismissed ? <button className="btn ghost" type="button" onClick={run(dismiss(f, false))}>{t('memoria.audit.unfine')}</button> : null}</Finding>)}</details> : null}
      {note.lines ? <p className="mm-au-foot">{t('memoria.audit.note.on', { n: note.lines, left: note.left })}</p> : null}
      <p className="mm-au-foot mm-tok">{`${t('memoria.audit.cost', { n: num(report.tokIn + report.tokOut) })} · ${report.manual && mode !== 'batch' ? t('memoria.audit.drift.manual') : cadence}`}</p>
    </div> : <None text={cfg.enabled ? t('memoria.audit.drift.none') : t('memoria.audit.off')} />}
  </Sec>;
}

/** 점검 항목 한 줄의 글 */
function issueText(i: SumIssue): string {
  const v = { from: i.from || 0, to: i.to || 0, cov: i.cov || 0, sec: i.sec || 0, n: i.n || 0, said: i.said || '', real: i.real || '', name: i.name || '' };
  if (i.type === 'tail') return i.sec ? t('memoria.audit.issue.tail', v) : t('memoria.audit.issue.tailNone', v);
  if (i.type === 'dead') return i.what === 'date' ? t('memoria.audit.issue.deadDate', v) : t('memoria.audit.issue.deadTurn', v);
  if (i.type === 'date') return i.what === 'date' ? t('memoria.audit.issue.date', v) : t('memoria.audit.issue.day', v);
  if (i.type === 'rewind') return i.what === 'arc' ? t('memoria.audit.issue.rewindArc', v) : t('memoria.audit.issue.rewind', v);
  return t('memoria.audit.issue.' + i.type, v);
}

/** 2. 요약 손질 · 채점 · 수정 (단계별 카드 UI) */
function Sums({ st, redraw }: { st: StOpen; redraw: () => void }) {
  const cfg = ensureCfg(), chat = st.chat, mem = st.mem, msgs = st.msgs, a = mem.audit || {};
  const { list, skipped, secs, turns } = Auditor.sumIssues(chat, mem, msgs), plan = Auditor.gradePlan(chat, mem, msgs), fixes = Auditor.repairPlan(chat, mem, msgs), grade = a.grade || null;
  const all = sumSecs(mem, msgs), secOf = new Map<string, SumSec>(all.map(x => [x.s.id, x])), restorable = all.filter(x => typeof (x.s.was as { text?: string } | undefined)?.text === 'string');
  const fix = (i: SumIssue) => async () => { const ok = await Auditor.fix(chat, mem, msgs, i); toast(ok ? t('memoria.audit.fix.done') : t('memoria.audit.fix.none'), ok ? 'ok' : ''); st.draw(); };
  const skip = (i: SumIssue) => async () => { await Auditor.skip(mem, i.key); redraw(); };
  const doGrade = (force: boolean) => async () => { const r = await Auditor.grade(chat, mem, msgs, { force }); toast(!r ? t('memoria.audit.grade.nothing') : r.items.length ? t('memoria.audit.grade.doneFound', { n: r.items.length }) : t('memoria.audit.grade.doneClean'), r ? 'ok' : ''); redraw(); };
  const doRepair = async () => { const r = await Auditor.repair(chat, mem, msgs); toast(!r ? t('memoria.audit.repair.nothing') : t('memoria.audit.repair.done', { n: r.fixed.length, kept: r.kept.length }), r?.fixed.length ? 'ok' : ''); st.draw(); };
  const restore = (id: string) => async () => { if (await Auditor.restore(chat, mem, id)) toast(t('memoria.audit.repair.restored'), 'ok'); st.draw(); };
  const setGrade = (mode: string) => { ensureCfg().gradeMode = mode; saveCfg(); redraw(); };
  const gradeMode = cfg.gradeMode || 'manual';

  const item = (g: GradeItem, n: number) => {
    const x = secOf.get(g.sum), done = grade?.fixed?.includes(g.sum);
    return <div key={n} className={`mm-au-item${done ? ' done' : ''}`}>
      <div className="mm-au-item-top">
        <em className="mm-tag">{t('memoria.audit.grade.kind.' + g.kind)}</em>
        {done ? <em className="mm-tag on">{t('memoria.audit.repair.fixedTag')}</em> : null}
        <div className="mm-au-item-refs">
          {x ? <><small>{t('memoria.audit.grade.sec')}</small><Span from={x.from} to={x.to} /></> : null}
          {g.refs.length ? <><small>{t('memoria.audit.grade.refs')}</small>{g.refs.map(r => <Jump key={r} n={r} />)}</> : null}
        </div>
      </div>
      <p className="mm-au-item-body">{g.text}</p>
    </div>;
  };

  return <Sec title={t('memoria.audit.sum.title')} desc={t('memoria.audit.sum.desc')} tools={<Btn label={t('memoria.audit.sum.recheck')} ic="refresh" cls="ghost" title={t('memoria.audit.sum.recheckTitle')} onClick={() => void st.reload()} />}>
    {/* 단계 1: 번호 · 구조 자동 점검 */}
    <div className="mm-au-box">
      <div className="mm-au-box-h">
        <span className="mm-au-step">01</span>
        <b>{list.length ? t('memoria.audit.sum.head', { n: list.length }) : t('memoria.audit.sum.stepCheck')}</b>
        <span className={`mm-au-pill${list.length ? ' warn' : ' ok'}`}>
          {list.length ? t('memoria.audit.sum.issueBadge', { n: list.length }) : t('memoria.audit.sum.okBadge')}
        </span>
      </div>
      {list.length ? <div className="mm-au-cards">{list.map(i => <div key={i.key} className="mm-au-item">
        <p className="mm-au-item-body">{issueText(i)}</p>
        <div className="mm-au-item-foot">
          <div className="mm-au-item-refs">{i.type === 'dead' || i.type === 'order' ? null : <Span from={i.from} to={i.to} />}</div>
          <div className="mm-au-acts">
            {i.queued ? <em className="mm-tag dash">{t('memoria.audit.fix.queued')}</em>
              : i.fix ? <button className="btn primary" type="button" title={t('memoria.audit.fix.title.' + i.fix)} onClick={run(fix(i))}>{t('memoria.audit.fix.' + i.fix)}</button>
                : i.type === 'name' ? <button className="btn" type="button" onClick={() => { st.tab = 'people'; st.draw(); }}>{t('memoria.audit.fix.people')}</button>
                  : <small>{i.type === 'rewind' ? t('memoria.audit.fix.byRebuild') : i.type === 'date' ? t('memoria.audit.fix.byGrade') : t('memoria.audit.fix.byRepair')}</small>}
            <button className="btn ghost" type="button" title={t('memoria.audit.fineTitle')} onClick={run(skip(i))}>{t('memoria.audit.fine')}</button>
          </div>
        </div>
      </div>)}</div>
        : <p className="mm-au-foot">{secs || turns ? t('memoria.audit.sum.clean', { secs, turns }) : t('memoria.audit.sum.empty')}</p>}
      {skipped ? <div className="mm-au-skipbar"><span>{t('memoria.audit.sum.skipped', { n: skipped })}</span><button className="btn ghost" type="button" onClick={run(async () => { await Auditor.unskip(mem); redraw(); })}>{t('memoria.audit.sum.unskip')}</button></div> : null}
    </div>

    {/* 단계 2: AI 요약 채점 */}
    <div className="mm-au-box">
      <div className="mm-au-box-h">
        <span className="mm-au-step">02</span>
        <b>{t('memoria.audit.grade.title')}</b>
        {all.length ? <span className={`mm-au-pill${plan.length ? ' accent' : ''}`}>{plan.length ? t('memoria.audit.grade.todoBadge', { n: plan.length }) : t('memoria.audit.grade.doneBadge')}</span> : null}
      </div>
      <div className="mm-au-toolbar">
        <div className="mm-seg3 mm-au-seg" role="group" aria-label={t('memoria.audit.grade.auto')}>
          {([['manual', t('memoria.audit.grade.mode.manual')], ['flagged', t('memoria.audit.grade.mode.flagged')], ['every', t('memoria.audit.grade.mode.every')]] as const).map(([id, label]) =>
            <button key={id} type="button" className={gradeMode === id ? 'on' : undefined} aria-pressed={gradeMode === id} onClick={() => setGrade(id)}>{label}</button>)}
        </div>
        {gradeMode === 'every' ? <label className="mm-au-num">{t('memoria.audit.grade.everyBefore')}<input className="inp" type="number" inputMode="numeric" min={1} max={20} step={1} defaultValue={cfg.gradeEvery || 3} aria-label={t('memoria.audit.grade.everyAria')} onChange={e => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 20) { ensureCfg().gradeEvery = n; saveCfg(); } }} />{t('memoria.audit.grade.everyAfter')}</label> : null}
        <button className="btn primary" type="button" disabled={!cfg.enabled || !all.length} title={t('memoria.audit.grade.btnTitle')} onClick={run(doGrade(!plan.length))}>{plan.length ? t('memoria.audit.grade.btn') : t('memoria.audit.grade.again')}</button>
      </div>
      <p className="mm-au-foot">{all.length ? (plan.length ? t('memoria.audit.grade.plan', { n: plan.length }) : t('memoria.audit.grade.planNone')) : t('memoria.audit.grade.noSums')}</p>

      {grade ? <div className="mm-au-report">
        <div className="mm-au-report-h">
          <b>{t('memoria.audit.grade.card')}</b>
          <span className="mm-tok">{`${whenText(grade.at)} · ${t('memoria.audit.grade.count', { n: grade.sums.length })} · ${t('memoria.audit.cost', { n: num(grade.tokIn + grade.tokOut) })}`}</span>
        </div>
        {grade.items.length ? <div className="mm-au-cards">{grade.items.map(item)}</div> : <p className="mm-au-foot">{t('memoria.audit.grade.clean')}</p>}
        <p className="mm-au-foot">{t('memoria.audit.grade.hint')}</p>
      </div> : null}
    </div>

    {/* 단계 3: 요약 자동 손질 & 되돌리기 */}
    {fixes.length || restorable.length ? <div className="mm-au-box">
      <div className="mm-au-box-h">
        <span className="mm-au-step">03</span>
        <b>{t('memoria.audit.repair.stepTitle')}</b>
        {fixes.length ? <span className="mm-au-pill accent">{t('memoria.audit.repair.todoBadge', { n: fixes.length })}</span> : null}
      </div>
      {fixes.length ? <div className="mm-au-repairbar">
        <span>{t('memoria.audit.repair.plan', { n: fixes.length })}</span>
        <button className="btn primary" type="button" disabled={!cfg.enabled} title={t('memoria.audit.repair.title')} onClick={run(doRepair)}>{t('memoria.audit.repair.btn')}</button>
      </div> : null}
      {restorable.length ? <div className="mm-au-cards">{restorable.map(x => <div key={x.s.id} className="mm-au-item">
        <div className="mm-au-item-foot">
          <div className="mm-au-item-refs"><b>{t('memoria.audit.repair.row', { name: whenOf(x.s) || t('memoria.audit.src.' + (x.level === 'arc' ? 'arc' : 'summary')) })}</b><Span from={x.from} to={x.to} /></div>
          <button className="btn ghost" type="button" title={t('memoria.audit.repair.restoreTitle')} onClick={run(restore(x.s.id))}>{x.s.fixedAt && (x.s.was as { at?: number }).at === x.s.fixedAt ? t('memoria.audit.repair.restore') : t('memoria.audit.repair.redo')}</button>
        </div>
      </div>)}</div> : null}
    </div> : null}
  </Sec>;
}

/** 긴 원문은 앞뒤만 */
const excerpt = (text: string) => { const c = Array.from(text); return c.length <= 600 ? text : `${c.slice(0, 300).join('')}\n… ${t('memoria.audit.forgot.cutMiddle')} …\n${c.slice(-300).join('')}`; };
/** 한 번에 고치기 — 원문과 바뀔 내용을 보고 고른다. 내용 수정은 꺼진 채로 시작한다 */
function MendReview({ plan, noOf, apply, close }: { plan: MendPlan[]; noOf: (h: ForgotHole) => number | undefined; apply: (rows: MendPlan[]) => Promise<void>; close: () => void }) {
  const [on, setOn] = useState(() => new Set(plan.filter(p => p.fix !== 'edit').map(p => p.h.id)));
  const flip = (id: string) => setOn(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  return <div className="mm-au-box mm-au-review">
    <b>{t('memoria.audit.forgot.mendAll')}</b><p className="mm-au-foot">{t('memoria.audit.forgot.reviewHint')}</p>
    <div className="mm-au-cards">{plan.map(p => <div key={p.h.id} className="mm-au-item">
      <label className="check mm-opt"><input type="checkbox" checked={on.has(p.h.id)} onChange={() => flip(p.h.id)} /><i /><span className="mm-opt-text"><b>{`${noOf(p.h) ? `#${noOf(p.h)} · ` : ''}${t('memoria.audit.forgot.do.' + p.fix)}`}</b></span></label>
      {p.before ? <p className="mm-au-foot">{t('memoria.audit.forgot.beforeText', { text: p.before })}</p> : null}
      <p className="mm-au-item-body">{p.after}</p>
      <details className="mm-details"><summary>{t('memoria.audit.forgot.source')}</summary><p className="mm-au-source">{excerpt(visibleProse(msgText(p.msg)))}</p></details>
    </div>)}</div>
    <div className="mm-au-acts"><button className="btn primary" type="button" disabled={!on.size} onClick={run(() => apply(plan.filter(p => on.has(p.h.id))))}>{t('memoria.audit.forgot.applyPicked', { n: on.size })}</button><button className="btn ghost" type="button" onClick={close}>{t('common.cancel')}</button></div>
  </div>;
}

/** 3. 잊은 것 찾기 — 진행률 바 + 깔끔한 원인별 빈틈 카드 */
function Lost({ st, redraw }: { st: StOpen; redraw: () => void }) {
  const cfg = ensureCfg(), chat = st.chat, mem = st.mem, msgs = st.msgs, f = mem.forgot || null;
  const before = Forgot.before(chat, msgs), people = Forgot.people(mem, msgs, before);
  const who = people.some(p => p.name === st.fgWho) ? String(st.fgWho) : '';
  const pool = Forgot.pool(mem, msgs, who).filter(x => x.at < before), total = pool.length, swept = f ? pool.filter(x => f.swept.includes(x.msgId)).length : 0;
  const pct = total ? Math.min(100, Math.round((swept / total) * 100)) : 0;
  const holes = Forgot.holes(mem), open = holes.filter(h => !h.done), [review, setReview] = useState<MendPlan[] | null>(null);
  const ranges = turnRanges(mem, msgs), turnAt = new Map(mem.turns.map((x, i) => [x.msgId, i])), fromOf = (h: ForgotHole) => ranges[turnAt.get(h.msgId) ?? -1]?.[0];
  const label = (h: ForgotHole) => t('memoria.audit.forgot.cause.' + h.cause);
  const sweep = async () => {
    try {
      const r = await Forgot.sweep(chat, mem, msgs, who);
      toast(!r ? t('memoria.audit.forgot.stopped') : [r.holes ? t('memoria.audit.forgot.found', { n: r.holes }) : t('memoria.audit.forgot.allKept', { n: r.scenes }), r.rechecked ? t('memoria.audit.forgot.rechecked', { n: r.rechecked, mended: r.mended }) : ''].filter(Boolean).join(' · '), r && !r.holes ? 'ok' : '');
    } catch (e) { toast(t('memoria.audit.forgot.failed', { why: (e as Error)?.message || String(e) }), 'err'); }
    redraw();
  };
  const mend = (h: ForgotHole) => async () => {
    let text: string | null = null;
    if (FORGOT_CAUSE[h.cause]?.fix === 'edit') {
      const m = mem.memories.find(x => h.src?.kind === 'memory' && x.id === h.src.id && !x.disabled);
      if (m) { text = await promptBox(t('memoria.audit.forgot.editTitle', { fact: h.fact }), m.summary, { area: true }); if (text == null) return; }
    }
    if (Forgot.mend(mem, h, text)) await Forgot.after(chat, mem);
    redraw();
  };
  const openReview = () => { const plan = Forgot.plan(mem, msgs); if (plan.length) setReview(plan); else toast(t('memoria.audit.forgot.noBulk')); };
  const applyReview = async (rows: MendPlan[]) => {
    const n = await Forgot.applyPlan(chat, mem, rows); setReview(null);
    toast(n < 0 ? t('memoria.audit.forgot.noCheckpoint') : t('memoria.audit.forgot.mendedPicked', { n, total: rows.length }), n > 0 ? 'ok' : ''); redraw();
  };
  const line = !total ? (who ? t('memoria.audit.forgot.lineNoneWho') : t('memoria.audit.forgot.lineNone')) : !f ? t('memoria.audit.forgot.lineStart', { total, n: FORGOT_SCENES })
    : `${t('memoria.audit.forgot.swept', { n: swept, total })} · ${open.length ? t('memoria.audit.forgot.open', { n: open.length }) : t('memoria.audit.forgot.openNone')}`;

  return <Sec title={t('memoria.audit.forgot.title')} desc={t('memoria.audit.forgot.desc')}>
    {/* 진행률 요약 + 컨트롤 바 */}
    <div className="mm-au-box">
      <div className="mm-au-prog-top">
        <span>{line}</span>
        {total ? <span className={`mm-au-pill${open.length ? ' warn' : swept ? ' ok' : ''}`}>{`${pct}%`}</span> : null}
      </div>
      {total ? <div className="mm-au-pbar"><i style={{ width: `${pct}%` }} /></div> : null}
      <div className="mm-au-toolbar">
        {people.length ? <select className="inp mm-au-who" aria-label={t('memoria.audit.forgot.whoAria')} value={who} onChange={e => { st.fgWho = e.target.value; redraw(); }}>
          <option value="">{t('memoria.audit.forgot.all')}</option>
          {people.map(p => <option key={p.name} value={p.name}>{t('memoria.audit.forgot.who', { name: p.name })}</option>)}
        </select> : null}
        <button className="btn primary" type="button" disabled={!cfg.enabled || !total} title={t('memoria.audit.forgot.btnTitle', { n: FORGOT_SCENES, calls: forgotCalls(FORGOT_SCENES) })} onClick={run(sweep)}>{t('memoria.audit.forgot.btn')}</button>
        {open.length && !review ? <button className="btn ghost" type="button" title={t('memoria.audit.forgot.allTitle')} onClick={openReview}>{t('memoria.audit.forgot.mendAll')}</button> : null}
      </div>
    </div>

    {review ? <MendReview plan={review} noOf={fromOf} apply={applyReview} close={() => setReview(null)} /> : null}
    {f?.quiz ? <div className="mm-au-box"><b>{t('memoria.audit.forgot.quiz', { passed: f.quiz.passed, count: f.quiz.count })} · {f.quiz.traps ? t('memoria.audit.forgot.quizTraps', { resisted: f.quiz.resisted, traps: f.quiz.traps }) : t('memoria.audit.forgot.quizNoTraps')}</b>{f.quiz.invalid ? ` · ${t('memoria.audit.forgot.quizInvalid', { n: f.quiz.invalid })}` : ''}
      {f.quiz.errors.map((x, i) => <div key={i} className="mm-au-item"><b>{t('memoria.audit.forgot.quizFell')}</b><p className="mm-au-item-body">{x.ask}</p><blockquote className="mm-au-quote">{t('memoria.audit.forgot.said', { text: x.said })}</blockquote><p className="dim">{t('memoria.audit.forgot.quizProof', { text: x.proof })}</p></div>)}</div> : null}
    {/* 발견된 빈틈 목록 */}
    {holes.length ? <div className="mm-au-cards">{[...open, ...holes.filter(h => h.done)].map(h => <div key={h.id} className={`mm-au-item${h.done ? ' done' : ''}`}>
      <div className="mm-au-item-top">
        <div className="mm-au-item-refs">
          <Jump n={fromOf(h)} />
          <em className="mm-tag">{h.again ? t('memoria.audit.forgot.again', { label: label(h) }) : label(h)}</em>
          {h.done ? <em className="mm-tag on">{t('memoria.audit.forgot.done')}</em> : null}
        </div>
        {!h.done ? <div className="mm-au-acts">
          <button className="btn primary" type="button" title={t('memoria.audit.forgot.tip.' + h.cause)} onClick={run(mend(h))}>{t('memoria.audit.forgot.mend')}</button>
          <button className="btn ghost" type="button" onClick={run(async () => { await Forgot.skip(mem, h.id); redraw(); })}>{t('memoria.audit.forgot.skip')}</button>
        </div> : null}
      </div>
      <p className="mm-au-item-body">{h.fact}</p>
      {h.said && h.held !== 'blank' ? <blockquote className="mm-au-quote">{t('memoria.audit.forgot.said', { text: h.said.length > 90 ? `${h.said.slice(0, 90)}…` : h.said })}</blockquote> : null}
    </div>)}</div>
      : f ? <p className="mm-au-foot">{t('memoria.audit.forgot.clean', { n: f.last })}</p> : null}
  </Sec>;
}

export function Audit({ st }: { st: StOpen }) {
  const redraw = useEvents('memory:job', 'memory:check', 'memory');
  st.mem = Memory.get(st.chat.id) || st.mem;
  const job = Auditor.status(), owed = Auditor.owedCount(), busy = Memory.busy();
  return <div className="mm-view mm-au" data-chat={st.chat.id} onClick={onJump(st)}>
    <p className="mm-au-status" role="status"><i className={`mm-lamp${job || busy ? ' busy' : ''}`} /><span>{job ? job.text : busy ? t('memoria.archive.state.busy') : t('memoria.audit.job.idle')}{owed && !job ? t('memoria.audit.job.owed', { n: owed }) : ''}</span></p>
    <Drift st={st} redraw={redraw} /><Sums st={st} redraw={redraw} /><Lost st={st} redraw={redraw} /></div>;
}
