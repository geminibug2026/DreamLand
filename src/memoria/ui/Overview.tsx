// 장기기억 — 개요 탭 (옛 f-memoria.js 의 vOverview): 주입 미리보기 · 회상 경로 · 장면 연출 · 서고에 질문 · 사서에게 정정 요청
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Btn, Icon } from '../../kit';
import type { EditorOp, LogLine, RecallRow } from '../types';
import { Ib, Ico, KindBadge, None, Sec, Stats, busyBtn, confirmList, histOf, persistMsgs, review, safe, showSource, turnTag, withCheckpoint, type StOpen } from './parts';
import { revNow } from './parts';
import { S, msgText } from '../../lib/core';
import { Memory } from '../../lib/memory';
import { confirmBox, promptBox, toast } from '../../ui';
import { tokens } from '../../lib/engine';
import * as memMod from '../../lib/memory';
import { t, fmtNum } from '../../i18n';
import type { RecallTest } from '../engine/part6';
import { hostOf } from '../engine/ties';
import type { MemoryApi } from '../engine/api';
import { backfill, recordNow } from './Tools';
import { Today } from './Album';
import { openRewindDialog } from './RewindModal';

// 장부 절 이름(엔진의 영어 이름) → 화면 이름 키
const SEC_KEY: Record<string, string> = { Canon: 'canon', Cast: 'cast', Bonds: 'bonds', 'Notable Items': 'items', 'Turning Points': 'turningPoints', 'Story So Far': 'storySoFar', Pledges: 'pledges', 'Recent Turns': 'recentTurns', 'Recalled Moments': 'recalled', 'Hidden Knowledge': 'hidden', 'No Longer Secret': 'outSecrets', 'Source Excerpts': 'sources', 'Scene Now': 'sceneNow', 'Status Board': 'status', Direction: 'direction', 'People in the Scene Now': 'peopleNow', 'Promises with a Date': 'promises', 'How They Address Each Other': 'address', 'Recalled Scene': 'sceneCard', 'On Their Minds': 'minds', 'Quiet Misreadings': 'misbeliefs', 'Where the Story Is Heading': 'plans', 'Back After a Long Absence': 'returning', 'Between Them Now': 'between', 'Keep Consistent with the Record': 'driftNotes', 'Still Secret': 'stillSecret', 'Archive Updates': 'updates' };
const SEC_GROUP: Record<string, 'summary' | 'world' | 'recall' | 'scene'> = {
  'Story So Far': 'summary', 'Recent Turns': 'summary', 'Recalled Chapter': 'summary',
  Canon: 'world', Cast: 'world', Bonds: 'world', 'Notable Items': 'world', 'Turning Points': 'world', Pledges: 'world', Broken: 'world', 'Where the Story Is Heading': 'world',
  'Recalled Moments': 'recall', 'Hidden Knowledge': 'recall', 'Original Lines': 'recall', 'Recalled Scene': 'recall', 'On Their Minds': 'recall', 'Quiet Misreadings': 'recall', 'Source Excerpts': 'recall',
  'Scene Now': 'scene', 'People in the Scene Now': 'scene', 'Between Them Now': 'scene', 'Status Board': 'scene', 'Promises with a Date': 'scene', 'How They Address Each Other': 'scene', Voices: 'scene', 'Back After a Long Absence': 'scene', 'Keep Consistent with the Record': 'scene', Direction: 'scene', 'Still Secret': 'scene', 'Archive Updates': 'scene',
};
export const secName = (n: string) => SEC_KEY[n] ? t('memoria.overview.sec.' + SEC_KEY[n]) : n;
const PLEDGE_ST: Record<string, string> = { active: 'memoria.overview.pledge.active', resolved: 'memoria.overview.pledge.resolved', dormant: 'memoria.overview.pledge.dormant' };
/** 사서가 제안한 정정 한 건을 사람이 읽는 글로 */
export function opText(o: EditorOp): string {
  const { KINDS, LOCKS, fmtDays } = memMod, k = String(o.kind || '');
  const f: Record<string, () => string> = {
    canon: () => o.scopeName ? t('memoria.overview.op.canonScoped', { scope: o.scopeName, key: o.key, value: o.value }) : t('memoria.overview.op.canon', { key: o.key, value: o.value }), status: () => t('memoria.overview.op.status', { entity: o.entity, slot: o.slot, value: o.value }) + (o.claim === 'belief' ? t('memoria.overview.op.belief', { owner: o.owner || t('memoria.overview.op.someone') }) : ''),
    clock: () => t('memoria.overview.op.clock', { from: o.fromTurn, to: o.toTurn, days: fmtDays(+(o.totalDays || 0) || 0) }), addMemory: () => t('memoria.overview.op.addMemory', { kind: KINDS[k] || o.kind || KINDS.fact, summary: o.summary }), editMemory: () => t('memoria.overview.op.editMemory', { id: o.id, summary: o.summary }), deleteMemory: () => t('memoria.overview.op.deleteMemory', { id: o.id }),
    editSummary: () => t('memoria.overview.op.editSummary', { id: o.id }), deleteSummary: () => t('memoria.overview.op.deleteSummary', { id: o.id }), addPledge: () => t('memoria.overview.op.addPledge', { kind: LOCKS[k] || o.kind || LOCKS.keep_unresolved, summary: o.summary }), editPledge: () => t('memoria.overview.op.editPledge', { id: o.id }) + (o.status ? ` → ${PLEDGE_ST[o.status] ? t(PLEDGE_ST[o.status]) : o.status}` : '') + (o.summary ? ` "${o.summary}"` : ''), deletePledge: () => t('memoria.overview.op.deletePledge', { id: o.id }),
    character: () => t('memoria.overview.op.character', { name: o.name, fields: Object.keys(o.patch || {}).join(', ') }), bond: () => t('memoria.overview.op.bond', { from: o.from, to: o.to, stage: o.stage }),
  };
  return f[o.op]?.() || JSON.stringify(o);
}
const enter = (fn: () => void) => (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); fn(); } };

/**
 * 주입 미리보기의 장부 두 벌 (지금 실릴 것 · 자동으로 지은 것). 장부를 짓는 일이 무거워(회상 · 부르는 말 · 이름 맞추기) 개요가 그려질 때마다 두 번씩 지으면 탭이 늦게 뜨고 미리보기에 글자를 칠 때마다 멈췄다.
 * 고정 · 1회 수정본이 없으면 둘은 같은 것이라 한 번만 짓고, 서고 · 대화 · 설정이 그대로인 동안은 지어 둔 것을 다시 쓴다 (미리보기는 엔진에 아무것도 남기지 않는다)
 */
/** 도움말 · 문제 해결 — 증상마다 풀이 줄 수 */
const HELP: [string, number][] = [['starved', 3], ['hide', 2], ['cache', 2], ['fix', 3]];
type Pk = ReturnType<typeof Memory.packet>;
let pkMemo: { rev: number; at: number; chatId: string; mem: unknown; msgs: unknown; n: number; tail: string; once: string; pin: string; cfg: string; p: Pk; auto: Pk } | null = null;
function packets(st: StOpen, hist: ReturnType<typeof histOf>): { p: Pk; auto: Pk } {
  const M = Memory, { chat, mem, msgs } = st, last = msgs[msgs.length - 1], tail = last ? `${last.id}:${last.sw ?? 0}:${msgText(last).length}` : '', once = M.overridden(chat.id) || '', pin = mem.packetPin?.text || '', cfg = JSON.stringify(S.settings.memory || null), k = pkMemo;
  if (k && k.rev === revNow() && Date.now() - k.at < 300000 && k.chatId === chat.id && k.mem === mem && k.msgs === msgs && k.n === msgs.length && k.tail === tail && k.once === once && k.pin === pin && k.cfg === cfg) return k;
  const p = M.packet(chat, hist, { preview: true, msgs, force: true }), auto = once || pin ? M.packet(chat, hist, { preview: true, fresh: true, msgs, force: true }) : p;
  pkMemo = { rev: revNow(), at: Date.now(), chatId: chat.id, mem, msgs, n: msgs.length, tail, once, pin, cfg, p, auto };
  return pkMemo;
}

export function Overview({ st }: { st: StOpen }) {
  const M = Memory, cfg = M.cfg(), { chat, mem, msgs } = st, hist = histOf(msgs);
  const { p, auto } = packets(st, hist);
  const once = M.overridden(chat.id), pin = mem.packetPin?.text, lastReal = M.last(chat.id), budget = cfg.tokenBudget;
  // 미리보기 글 — 다시 그려도 치던 글 · 커서가 남는다. 초안 · 장부가 바뀌었을 때만 새 값으로 (렌더 중 setState 금지)
  const init = st.draft ?? p?.text ?? '';
  const [text, setText] = useState(init);
  useEffect(() => { setText(init); }, [init]);
  const [undoCpId, setUndoCpId] = useState<string>('');
  const simple = cfg.uiMode !== 'dev';
  const branch = M.detectBranchMismatch ? M.detectBranchMismatch(mem, msgs) : null;
  const failedN = mem.turns.filter(x => x.failed).length;
  const unrecN = M.unrecordedCount ? M.unrecordedCount(chat, mem, msgs) : 0;
  const attnN = failedN + unrecN;
  const hiddenN = msgs.filter(m => m.hidden).length;
  const taRef = useRef<HTMLTextAreaElement>(null), qRef = useRef<HTMLInputElement>(null), eqRef = useRef<HTMLInputElement>(null), askRef = useRef<HTMLButtonElement>(null), sendRef = useRef<HTMLButtonElement>(null), logRef = useRef<HTMLDivElement>(null);
  const [ans, setAns] = useState<string>(st.answer || '');
  // 회상 시험: 이 말을 보내면 무엇이 떠오르는지 (모델을 부르지 않고, 회상 학습 · 쉬어가기에 남지 않는다)
  const pRef = useRef<HTMLInputElement>(null), [probe, setProbe] = useState<RecallTest | null>(null);
  const runProbe = () => { const q = (pRef.current?.value || '').trim(); if (!q) return; try { setProbe(M.recallTest(chat, q, msgs)); } catch (e) { console.warn('[장기기억] 회상 시험', e); } };
  useLayoutEffect(() => { const l = logRef.current; if (l) l.scrollTop = l.scrollHeight; });
  const tk = tokens(text), mark = st.draft != null ? t('memoria.overview.mark.draft') : once ? t('memoria.overview.mark.once') : pin ? t('memoria.overview.mark.pinned') : '';
  const live = p && !p.fixed && st.draft == null;
  const trim = !live ? '' : p.trim === 0 ? t('memoria.overview.trim.full') : p.trim <= 4 ? t('memoria.overview.trim.some', { n: p.trim }) : t('memoria.overview.trim.heavy', { n: p.trim });
  // 고정 장부: 잘 안 바뀌는 부분은 프롬프트 앞쪽에, 매 턴 바뀌는 부분은 최근 대화 옆에 따로 실린다
  const sp = !live ? null : p.diag?.split || (p.stable && p.live ? { stableTokens: tokens(p.stable), nowTokens: tokens(p.live), refreshed: undefined, frozenAtTurn: undefined, delta: undefined } : null);
  const split = sp && <small>{t('memoria.overview.split.front', { mode: cfg.splitInjection ? t('memoria.overview.split.fixed') : t('memoria.overview.split.split'), tokens: (sp.stableTokens || 0).toLocaleString() }) + (sp.refreshed ? t('memoria.overview.split.refresh') : sp.frozenAtTurn != null ? t('memoria.overview.split.frozen', { turn: sp.frozenAtTurn }) : '') + t('memoria.overview.split.now', { delta: sp.delta ? t('memoria.overview.split.delta', { n: sp.delta }) : '', tokens: (sp.nowTokens || 0).toLocaleString() })}</small>;
  const unpin = async () => { await M.pin(chat.id, null); toast(t('memoria.overview.unpinned'), 'ok'); st.draw(); };
  const banner = st.draft != null ? <div className="mm-banner"><Ico name="sparkle" /><span><b>{t('memoria.overview.banner.draftB')}</b>{t('memoria.overview.banner.draftAfter')}</span><button className="mm-link" onClick={() => { st.draft = null; st.draw(); }}>{t('memoria.overview.banner.discard')}</button></div>
    : once ? <div className="mm-banner"><Ico name="edit" /><span><b>{t('memoria.overview.banner.onceB')}</b>{t('memoria.overview.banner.onceAfter')}</span><button className="mm-link" onClick={() => { M.override(chat.id, null); st.draw(); }}>{t('common.cancel')}</button></div>
      : pin ? <div className="mm-banner"><Ico name="pin" /><span><b>{t('memoria.overview.banner.pinB')}</b>{t('memoria.overview.banner.pinAfter', { turn: mem.packetPin?.turn || 0 })}</span><button className="mm-link" onClick={() => void unpin()}>{t('memoria.overview.unpin')}</button></div> : null;
  // 「이 장부부터 이어가기」 — 직접 쓴 요약이나 사서 초안을 바탕으로 두고, 그 뒤에 바뀐 것만 새로 싣는다. 원래 기록은 그대로 남는다
  const base = mem.ledgerBase, baseOn = base ? M.activeLedgerBase(chat, mem) : null;
  const setBase = async (v: string) => {
    const done = await M.setLedgerBase(chat, v, msgs);
    if (done !== 'ok') return toast(t('memoria.overview.base.' + done), 'err');
    st.draft = null; toast(t(v ? 'memoria.overview.base.set' : 'memoria.overview.base.cleared'), 'ok'); st.draw();
  };
  const continueFrom = async () => {
    const n = mem.turns.length, own = st.draft != null || text !== init, from = own ? text.slice(Math.max(0, text.search(/^## /m))) : baseOn?.text || '';
    const v = await promptBox(t('memoria.overview.base.ask'), from, { area: true }); if (!v || !v.trim()) return;
    const size = tokens(v.trim()); if (size > budget * 0.65) return toast(t('memoria.overview.base.big'), 'err');
    if (!(await confirmBox(t('memoria.overview.base.confirm', { n: fmtNum(size) }), t('memoria.overview.base.ok')))) return;
    if (mem.turns.length !== n) return toast(t('memoria.overview.base.moved'), 'err');
    await setBase(v);
  };
  const baseRow = <div className="mm-base"><p className="hint">{t('memoria.overview.base.desc')}{base ? <> <b>{pin ? t('memoria.overview.base.paused') : baseOn ? t('memoria.overview.base.on', { n: base.turn }) : t('memoria.overview.base.off')}</b></> : null}</p>
    <div className="row"><Btn label={t('memoria.overview.base.btn')} onClick={() => void continueFrom()} />{base ? <Btn label={t('memoria.overview.base.clear')} cls="ghost" onClick={async () => { if (await confirmBox(t('memoria.overview.base.clearAsk'), t('memoria.overview.base.clear'))) await setBase(''); }} /> : null}</div></div>;
  const tools = <>
    <Ib name="sparkle" title={t('memoria.overview.rewriteTitle')} onClick={e => busyBtn(e.currentTarget, async () => {
      toast(t('memoria.overview.rewriting'));
      try { st.draft = await M.rewritePacket(chat, hist); } catch (e) { const err = e as Error; if (err.name === 'AbortError') throw err; console.error('[장기기억] 장부 새로 쓰기 실패:', err); return toast(t('memoria.overview.rewriteFail', { error: err.message || '' }), 'err'); }
      st.draw(); const n = tokens(st.draft); toast(t('memoria.overview.draftReady', { tokens: n.toLocaleString() }) + (n > budget ? t('memoria.overview.draftOver', { budget: budget.toLocaleString() }) : '') + t('memoria.overview.draftApply'), 'ok');
    })} />
    <Ib name="pin" title={pin ? t('memoria.overview.pinOffTitle') : t('memoria.overview.pinOnTitle')} cls={pin ? 'on' : ''} onClick={async () => {
      if (pin && st.draft == null) return unpin();
      const v = text.trim(); if (!v) return toast(t('memoria.overview.pinEmpty'));
      if (!(await confirmList(t('memoria.overview.pinConfirm'), [t('memoria.overview.pinConfirm1'), t('memoria.overview.pinConfirm2'), t('memoria.overview.pinConfirm3')], t('memoria.overview.pinOk')))) return;
      await M.pin(chat.id, v); M.override(chat.id, null); st.draft = null; toast(t('memoria.overview.pinned'), 'ok'); st.draw();
    }} />
    <Ib name="edit" title={t('memoria.overview.onceTitle')} onClick={() => { const v = text.trim(); if (!v) return toast(t('memoria.overview.onceEmpty')); M.override(chat.id, v); st.draft = null; toast(t('memoria.overview.onceSet'), 'ok'); st.draw(); }} />
    <Ib name="copy" title={t('memoria.overview.copyTitle')} onClick={() => text.trim() ? navigator.clipboard?.writeText(text).then(() => toast(t('memoria.overview.copied'), 'ok'), () => { taRef.current?.select(); document.execCommand('copy'); toast(t('memoria.overview.copied'), 'ok'); }) : toast(t('memoria.overview.copyEmpty'))} />
  </>;
  // 장부 구성 비중
  const d = auto?.diag, total = d ? d.sections.reduce((n, s) => n + s.tokens, 0) || 1 : 1;
  const shares = d && <div className="mm-shares" aria-label={t('memoria.overview.sharesLabel')}><div className="mm-sharebar">{d.sections.map((s, i) => <i key={i} className={`s${i % 6}`} style={{ width: s.tokens / total * 100 + '%' }} title={t('memoria.overview.secTokens', { name: secName(s.name), tokens: s.tokens.toLocaleString() })} />)}</div>
    <div className="mm-chips">{d.sections.map((s, i) => <span key={i} className="mm-chip"><i className={`mm-dot s${i % 6}`} />{`${secName(s.name)} ${Math.round(s.tokens / total * 100)}%`}<small>{`${s.tokens.toLocaleString()}`}</small></span>)}</div></div>;
  // 회상 경로
  const bars = (r: RecallRow) => r.parts && <div className="mm-score" title={t('memoria.overview.scoreTitle', { cos: r.parts.cos.toFixed(2), lex: r.parts.lex.toFixed(2), imp: r.parts.imp.toFixed(2), rec: r.parts.rec.toFixed(2), bonus: r.parts.bonus.toFixed(2) })}>
    <div className="mm-scorebar"><i className="p-cos" style={{ width: 62 * r.parts.cos + '%' }} /><i className="p-lex" style={{ width: 18 * Math.min(1, r.parts.lex) + '%' }} /><i className="p-imp" style={{ width: 12 * r.parts.imp + '%' }} /><i className="p-rec" style={{ width: 8 * r.parts.rec + '%' }} /><i className="p-bonus" style={{ width: 100 * r.parts.bonus + '%' }} /></div><b>{(r.score || 0).toFixed(2)}</b></div>;
  const rows = d?.rows || [];
  // 이번 회상이 탄 길 — 맨 앞 · 맨 끝 배치(장부와 같게 공개 회상만 세어 넷 이상), 두 다리 연상, 앞뒤 턴, 장소, 때 맞춤
  const incIds = rows.filter(r => r.included && (mem.memories.find(x => x.id === r.id)?.visibility ?? 'public') === 'public').map(r => r.id), bookend = incIds.length >= 4, hasTag = (p: (x: string) => boolean) => rows.some(r => (r.tags || []).some(p));
  const paths = [bookend && 'bookend', hasTag(x => x === 'graph-2hop') && 'graph2', hasTag(x => x === 'episodic') && 'episodic', hasTag(x => x === 'ctx') && 'ctx', hasTag(x => x.startsWith('time-')) && 'time'].filter((x): x is string => !!x);
  const TAG_CHIP: Record<string, string> = { 'graph-2hop': 'graph2', 'graph-1hop': 'graph1', episodic: 'episodic', ctx: 'ctx', 'time-early': 'timeEarly', 'time-now': 'timeNow' };
  const chipsOf = (r: RecallRow) => { const rank = r.included ? incIds.indexOf(r.id) : -1, out = [...(bookend && rank === 0 ? ['front'] : bookend && rank === 1 ? ['end'] : []), ...(r.tags || []).map(x => TAG_CHIP[x]).filter(Boolean)]; return out.length ? <span className="mm-chips mm-paths">{out.map(k => <span key={k} className={`mm-chip mm-path p-${k}`}>{t('memoria.overview.chip.' + k)}</span>)}</span> : null; };
  const stage = (h => h.many ? h.label : '')(hostOf(M as unknown as MemoryApi, chat, mem));   // 무대 카드 — 카드 이름은 무대의 이름일 뿐 (설정 탭의 「이 카드는」)
  const diag = !d ? <p className="hint">{p?.text ? t('memoria.overview.diagManual') : t('memoria.overview.diagEmpty')}</p> : <div className="col">
    {d.fallback ? <p className="mm-warn">{t('memoria.overview.fallback')}</p> : null}
    {d.narrator ? <p className="hint">{t('memoria.overview.narrator')}</p> : null}
    {stage ? <p className="hint">{t('memoria.overview.stage', { name: stage })} <button type="button" className="mm-link" onClick={() => { st.tab = 'config'; st.draw(); }}>{t('memoria.overview.stageGo')}</button></p> : null}
    <p className="hint">{t('memoria.overview.rowCounts', { inc: rows.filter(r => r.included).length, exc: rows.filter(r => !r.included).length, hidden: d.hidden })}</p>{shares}
    {paths.length ? <div className="mm-chips mm-paths" aria-label={t('memoria.overview.pathsLabel')}>{paths.map(k => <span key={k} className={`mm-chip mm-path p-${k}`}>{t('memoria.overview.path.' + k)}</span>)}</div> : null}
    {rows.length ? <div className="mm-legend"><span><i className="p-cos" />{t('memoria.overview.lg.cos')}</span><span><i className="p-lex" />{t('memoria.overview.lg.lex')}</span><span><i className="p-imp" />{t('memoria.overview.lg.imp')}</span><span><i className="p-rec" />{t('memoria.overview.lg.rec')}</span><span><i className="p-bonus" />{t('memoria.overview.lg.bonus')}</span></div> : null}
    {rows.map((r, i) => {
      const m = mem.memories.find(x => x.id === r.id), via = r.via ? mem.memories.find(x => x.id === r.via) : undefined;
      return <div key={i} className={`mm-recall${r.included ? '' : ' off'}`}><em className={`mm-flag${r.included ? ' on' : ''}`}>{r.included ? t('memoria.overview.included') : t('memoria.overview.excluded')}</em>
        <div className="mm-recall-main">{chipsOf(r)}<div><KindBadge k={r.kind} />{' '}{r.summary}</div><small>{`${m ? turnTag(mem, m) : ''} · ${r.reason || t('memoria.overview.related')}${r.excluded ? ` → ${r.excluded}` : ''}`}</small>{via ? <small>{t('memoria.overview.via', { summary: via.summary })}</small> : null}{bars(r)}</div>
        {m ? <Ib name="book" title={t('memoria.overview.source')} onClick={() => showSource(st, m)} /> : null}</div>;
    })}</div>;
  // 장면 연출 (설정에서 켰을 때)
  const dir = mem.direction, plan = dir?.plan, lastAi = [...msgs].reverse().find(m => m.role === 'assistant' && !m.hidden);
  const list = (xs: unknown[]) => <ul>{xs.map((x, i) => <li key={i}>{String(x)}</li>)}</ul>;
  const tension = plan?.tension ? String(plan.tension) : '';
  const direction = cfg.supervisor ? <Sec title={t('memoria.overview.dir.title')} desc={t('memoria.overview.dir.desc')}
    tools={<Btn label={t('memoria.overview.dir.replan')} ic="refresh" cls="ghost" title={t('memoria.overview.dir.replanTitle')} onClick={e => void busyBtn(e.currentTarget, async () => { await M.direct(chat, msgs); st.draw(); })} />}>
    {plan ? <div className="mm-plan">{dir?.afterId !== lastAi?.id ? <p className="hint">{t('memoria.overview.dir.stale')}</p> : null}
      {(plan.remember || []).length ? <div><b>{t('memoria.overview.dir.remember')}</b>{list(plan.remember || [])}</div> : null}{plan.scene_goal ? <div><b>{t('memoria.overview.dir.goal')}</b><p>{String(plan.scene_goal)}</p></div> : null}
      {(plan.ideas || []).length ? <div><b>{t('memoria.overview.dir.ideas')}</b>{list(plan.ideas || [])}</div> : null}{(plan.avoid || []).length ? <div><b>{t('memoria.overview.dir.avoid')}</b>{list(plan.avoid || [])}</div> : null}
      {tension ? <div><b>{t('memoria.overview.dir.tension')}</b><em className={`mm-tension t-${safe(tension)}`}>{['low', 'medium', 'high'].includes(tension) ? t('memoria.overview.dir.t.' + tension) : tension}</em></div> : null}</div> : <None text={t('memoria.overview.dir.none')} />}
  </Sec> : null;
  // 서고에 질문
  const ask = (b: HTMLButtonElement | null) => b && busyBtn(b, async () => {
    const q = (qRef.current?.value || '').trim(); if (!q) return toast(t('memoria.overview.askEmpty'));
    setAns(t('memoria.overview.asking'));
    try { st.answer = await M.ask(chat, q); } catch (e) { const err = e as Error; if (err.name === 'AbortError') throw err; st.answer = t('memoria.overview.askFail', { error: err.message }); }
    setAns(st.answer);
  });
  // 사서에게 정정 요청 (편집 대화)
  const apply = async (l: LogLine) => {
    const draft = M.snapshot(mem); M.applyOps(draft, l.ops || []); const ch = M.diff(mem, draft);
    if (!(await review(ch, t('memoria.overview.reviewTitle')))) return;
    await withCheckpoint(st, '사서 정정 전', async () => {
      const skipped: string[] = [], n = M.applyOps(mem, l.ops || [], skipped); l.applied = true; l.done = n; l.skipped = skipped;
      if (n) toast(t('memoria.overview.applied', { n }), 'ok'); if (skipped.length) toast(t('memoria.overview.skipped', { n: skipped.length }), 'err');
    });
  };
  const log = <div className="mm-log" ref={logRef}>{st.log.map((l, i) => <div key={i} className={`mm-say ${l.role}`}><small className="mm-who">{l.role === 'user' ? t('memoria.overview.me') : t('memoria.overview.librarian')}</small><span>{l.text}</span>
    {l.ops?.length ? <div className="mm-ops"><ul>{l.ops.map((o, j) => <li key={j}>{opText(o)}</li>)}</ul>
      {!l.applied && !l.cancelled ? <div className="row wrap"><Btn label={t('common.apply')} ic="check" cls="primary" title={t('memoria.overview.applyTitle')} onClick={() => void apply(l)} /><Btn label={t('common.cancel')} cls="ghost" onClick={() => { l.cancelled = true; st.draw(); }} /></div> : null}
      {l.applied ? <em className="badge on">{t('memoria.overview.doneBadge', { n: l.done ?? 0 })}</em> : null}{l.cancelled ? <em className="badge">{t('memoria.overview.cancelled')}</em> : null}{(l.skipped || []).map((x, j) => <small key={j} className="err">{'⚠ ' + x}</small>)}</div> : null}</div>)}</div>;
  const send = (b: HTMLButtonElement | null) => b && busyBtn(b, async () => {
    const eq = eqRef.current, v = (eq?.value || '').trim(); if (!v) return toast(t('memoria.overview.reqEmpty')); if (st.sending) return;
    st.sending = true; st.log.push({ role: 'user', text: v }); const wait: LogLine = { role: 'ai', text: t('memoria.overview.checking') }; st.log.push(wait); if (eq) eq.value = ''; st.draw();
    try { const r = await M.propose(chat, v, st.log.slice(0, -2)); Object.assign(wait, { text: r.reply || (r.ops?.length ? t('memoria.overview.willFix') : t('memoria.overview.nothingToFix')), ops: r.ops || [] }); } catch (e) { wait.text = t('memoria.overview.procFail', { error: (e as Error).message }); } finally { st.sending = false; }
    st.draw();
  });
  const btnEl = (label: string, ic: string, cls: string, ref: RefObject<HTMLButtonElement | null>, fn: () => void): ReactNode => <button type="button" ref={ref} className={`btn ${cls}`.trim()} onClick={fn}><Icon name={ic} /><span>{label}</span></button>;
  // 5색 누적 토큰 바 (요약 · 세계 · 회상 · 장면 · 안내 + 남은 예산)
  const gTok = { summary: 0, world: 0, recall: 0, scene: 0, guide: 0 };
  if (d) {
    for (const s of d.sections) gTok[SEC_GROUP[s.name] || 'world'] += s.tokens;
    const sum4 = gTok.summary + gTok.world + gTok.recall + gTok.scene;
    gTok.guide = Math.max(0, tk - sum4);
  } else gTok.guide = tk;
  const barBase = Math.max(budget, tk, 1);
  const fiveBar = <div className="mm-5bar-wrap">
    <div className="mm-5bar" aria-label={t('memoria.overview.fiveBar.aria')}>
      {(['summary', 'world', 'recall', 'scene', 'guide'] as const).map(k => gTok[k] > 0 ? <i key={k} className={`g-${k}`} style={{ width: `${(gTok[k] / barBase) * 100}%` }} title={`${t('memoria.overview.fiveBar.' + k)}: ${fmtNum(gTok[k])}`} /> : null)}
    </div>
    <div className="mm-5leg">
      {(['summary', 'world', 'recall', 'scene', 'guide'] as const).map(k => gTok[k] > 0 ? <span key={k}><i className={`g-${k}`} />{t('memoria.overview.fiveBar.' + k)} <b>{fmtNum(gTok[k])}</b></span> : null)}
      {tk < budget ? <span className="mm-5rem">{t('memoria.overview.fiveBar.left', { n: fmtNum(budget - tk) })}</span> : null}
    </div>
  </div>;
  // 분기 불일치 배너 · 되감기 직후 1클릭 되돌리기 배너
  const undoRewind = async () => {
    if (!undoCpId || M.busy()) return;
    const data = await M.checkpointData(chat.id, undoCpId); if (!data) return;
    st.mem = await M.replace(chat.id, data); await M.save(st.mem); M.override(chat.id, null); st.draft = null;
    setUndoCpId(''); toast(t('memoria.rewind.undone'), 'ok'); st.draw();
  };
  const branchBanner = branch ? <div className="mm-branch-bar">
    <div className="mm-branch-top">
      <Ico name="warn" size={16} />
      <div><b>{t('memoria.branch.title', { n: branch.pastTurns })}</b><small>{t('memoria.branch.desc')}</small></div>
      <div className="mm-branch-btns">
        <Btn label={t('memoria.branch.apply')} ic="refresh" cls="primary" onClick={e => void busyBtn(e.currentTarget, async () => {
          const res = await M.executeRewindAfter!(chat, mem, msgs, branch.cutMesId);
          if (res.unhid) await persistMsgs(chat, msgs);
          st.draft = null; M.override(chat.id, null);
          if (res.cpId) setUndoCpId(res.cpId);
          toast(t('memoria.rewind.done', { n: fmtNum(res.cutTurns) }), 'ok'); st.draw();
        })} />
        <Btn label={t('memoria.branch.dismiss')} cls="ghost" onClick={async () => { mem.branchDismiss = branch.sig; await M.save(mem); st.draw(); }} />
      </div>
    </div>
    <div className="mm-3bar">
      {branch.plan.stayPct > 0 ? <i className="k-stay" style={{ width: `${branch.plan.stayPct}%` }} /> : null}
      {branch.plan.reopenPct > 0 ? <i className="k-reopen" style={{ width: `${branch.plan.reopenPct}%` }} /> : null}
      {branch.plan.cutPct > 0 ? <i className="k-cut" style={{ width: `${branch.plan.cutPct}%` }} /> : null}
    </div>
  </div> : undoCpId ? <div className="mm-banner">
    <Ico name="refresh" /><span>{t('memoria.rewind.undoHint')}</span>
    <button type="button" className="mm-link" onClick={() => void undoRewind()}>{t('memoria.rewind.undoBtn')}</button>
    <button type="button" className="mm-link" onClick={() => setUndoCpId('')}>{t('common.close')}</button>
  </div> : null;
  // 입문자 모드 빠른 작업 카드 4개
  const quickCards = simple ? <div className="mm-qgrid">
    <button type="button" className="mm-qcard" onClick={e => void busyBtn(e.currentTarget, async () => { await recordNow(chat); await st.reload(); })}>
      <span className="mm-qicon"><Ico name="feather" size={17} /></span><b>{t('memoria.quick.record')}</b><small>{t('memoria.quick.recordDesc')}</small>
    </button>
    <button type="button" className="mm-qcard" onClick={e => void busyBtn(e.currentTarget, async () => {
      const made = await (M as unknown as MemoryApi).summarize(chat, mem, { flush: true, msgs });
      await M.save(mem); toast(made ? t('memoria.quick.sumDone', { n: made }) : t('memoria.quick.sumNone'), made ? 'ok' : ''); st.draw();
    })}>
      <span className="mm-qicon"><Ico name="book" size={17} /></span><b>{t('memoria.quick.summarize')}</b><small>{t('memoria.quick.summarizeDesc')}</small>
    </button>
    <button type="button" className={`mm-qcard${attnN ? ' attn' : ''}`} onClick={async () => { await backfill(chat); await st.reload(); }}>
      {attnN ? <em className="mm-qbadge">{attnN}</em> : null}
      <span className="mm-qicon"><Ico name="play" size={17} /></span><b>{t('memoria.quick.index')}</b><small>{attnN ? t('memoria.quick.indexAttn', { n: attnN }) : t('memoria.quick.indexDesc')}</small>
    </button>
    <button type="button" className="mm-qcard" onClick={() => openRewindDialog(st, undefined, cpId => { if (cpId) setUndoCpId(cpId); })}>
      <span className="mm-qicon"><Ico name="refresh" size={17} /></span><b>{t('memoria.quick.rewind')}</b><small>{t('memoria.quick.rewindDesc')}</small>
    </button>
    {hiddenN > 0 ? <button type="button" className="mm-qcard mm-qwide" onClick={async () => {
      if (!(await confirmBox(t('memoria.tools.unhide.ask', { count: hiddenN }), t('memoria.tools.unhide.ok')))) return;
      Memory.unhideAllMessages(chat, msgs, { all: true }); await persistMsgs(chat, msgs); toast(t('memoria.tools.unhide.done'), 'ok'); st.draw();
    }}><span className="mm-qicon"><Ico name="eye" size={15} /></span><span><b>{t('memoria.quick.unhide', { n: hiddenN })}</b> — {t('memoria.quick.unhideDesc')}</span></button> : null}
  </div> : null;

  return <div className="mm-view">{branchBanner}<Today st={st} /><Stats st={st} />{quickCards}
    <Sec title={t('memoria.overview.preview.title')} desc={t('memoria.overview.preview.desc')} tools={tools}>
      {banner}<div className="mm-budget"><span className="mm-tok">{text.trim() ? mark + t('memoria.overview.tokBudget', { tokens: tk.toLocaleString(), budget: budget.toLocaleString() }) : ''}</span><div className={`mm-meter big${tk > budget ? ' over' : ''}`}><i style={{ width: Math.min(100, tk / budget * 100) + '%' }} /></div>{trim ? <small>{trim}</small> : null}{split}</div>
      {fiveBar}
      {simple ? <details className="mm-details"><summary>{t('memoria.overview.preview.fold')}</summary>
        <textarea ref={taRef} className="inp mm-preview" rows={10} spellCheck={false} value={text} placeholder={t('memoria.overview.preview.ph')} onChange={e => setText(e.target.value)} />
      </details> : <textarea ref={taRef} className="inp mm-preview" rows={12} spellCheck={false} value={text} placeholder={t('memoria.overview.preview.ph')} onChange={e => setText(e.target.value)} />}
      {lastReal ? <small className="hint">{t('memoria.overview.lastReal', { tokens: lastReal.tokens.toLocaleString(), extra: lastReal.fixed ? (lastReal.fixed === 'pin' ? t('memoria.overview.lastPinned') : t('memoria.overview.lastOnce')) : t('memoria.overview.lastRecall', { n: lastReal.picked.length }) })}</small> : null}
      <details className="mm-details" open={!!st.openDiag} onToggle={e => { st.openDiag = e.currentTarget.open; }}><summary>{t('memoria.overview.diagSummary')}</summary>{diag}</details>
      {baseRow}
    </Sec>
    {direction}
    {!simple ? <Sec title={t('memoria.overview.probe.title')} desc={t('memoria.overview.probe.desc')}>
      <div className="row"><input ref={pRef} className="inp" placeholder={t('memoria.overview.probe.ph')} onKeyDown={enter(runProbe)} /><Btn label={t('memoria.overview.probe.btn')} ic="search" cls="ghost" onClick={runProbe} /></div>
      {probe ? <div className="mm-rows mm-probe">
        {probe.rows.map(r => <div className="mm-row" key={r.id}><span className="mm-row-text">{r.hidden ? <em className="mm-tag">{t('memoria.overview.sec.hidden')}</em> : null}{r.summary}<small>{` — ${r.reason || t('memoria.engine.why.score')}${r.score ? ` (${r.score.toFixed(2)})` : ''}`}</small></span></div>)}
        {probe.chapter ? <div className="mm-row"><span className="mm-row-text"><em className="mm-tag">{t('memoria.overview.sec.storySoFar')}</em>{probe.chapter.slice(0, 400)}</span></div> : null}
        {probe.cards.map((c, i) => <pre className="mm-pre" key={`c${i}`}>{c}</pre>)}
        {probe.transcript.map((c, i) => <pre className="mm-pre" key={`t${i}`}>{c}</pre>)}
        {!probe.rows.length && !probe.chapter && !probe.cards.length && !probe.transcript.length ? <None text={t('memoria.overview.probe.none')} /> : null}</div> : null}
    </Sec> : null}
    <Sec title={t('memoria.overview.ask.title')} desc={<span>{t('memoria.overview.ask.descBefore')}<code>/memoria-ask</code>{t('memoria.overview.ask.descAfter')}</span>}>
      <div className="row"><input ref={qRef} className="inp" placeholder={t('memoria.overview.ask.ph')} defaultValue={st.question || ''} onChange={e => { st.question = e.target.value; }} onKeyDown={enter(() => void ask(askRef.current))} />{btnEl(t('memoria.overview.ask.btn'), 'search', 'primary', askRef, () => void ask(askRef.current))}</div>
      <div className="mm-answer" hidden={!ans}>{ans}</div>
      <details className="mm-details" open={!!st.openEdit || st.log.length > 0} onToggle={e => { st.openEdit = e.currentTarget.open; }}><summary>{t('memoria.overview.edit.summary')}</summary>
        <p className="hint">{t('memoria.overview.edit.hintBefore')}<b>{t('memoria.overview.edit.hintB')}</b>{t('memoria.overview.edit.hintAfter')}</p>
        {st.log.length ? log : null}<div className="row"><input ref={eqRef} className="inp" placeholder={t('memoria.overview.edit.ph')} onKeyDown={enter(() => void send(sendRef.current))} />{btnEl(t('memoria.overview.edit.send'), 'send', '', sendRef, () => void send(sendRef.current))}</div>
        <div className="row"><Btn label={t('common.reset')} cls="ghost" ic="trash" title={t('memoria.overview.edit.resetTitle')} onClick={() => { st.log = []; st.draw(); toast(t('memoria.overview.edit.resetDone')); }} /></div>
      </details>
    </Sec>
    <Sec title={t('memoria.overview.help.title')} desc={t('memoria.overview.help.desc')}>
      {HELP.map(([k, n]) => <details key={k} className="mm-details"><summary>{t('memoria.overview.help.' + k + '.q')}</summary>
        {Array.from({ length: n }, (_, i) => <p key={i} className="hint">{t('memoria.overview.help.' + k + '.a' + (i + 1))}</p>)}</details>)}
    </Sec>
    <p className="mm-note"><b>{t('memoria.overview.note.howB')}</b>{t('memoria.overview.note.how')}<br />
      <b>{t('memoria.overview.note.swipeB')}</b>{t('memoria.overview.note.swipe')}</p>
  </div>;
}
