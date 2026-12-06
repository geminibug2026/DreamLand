// 장기기억 — 도구 탭의 「묵은 기록」: 이미 쌓인 서고를 훑어 겹친 것과 낡은 것을 고른다
// 찾기만 하고 고치지 않는다. 고른 것만 적용하며, 겹친 기억을 하나로 합치는 것 말고는 되살릴 수 있는 표시(끔 · 물림 · 지나감)만 쓴다.
// 빠른 손질은 모델을 부르지 않는다. 깊은 손질은 창 안의 단추로 — 요약과 최근 기록을 근거로 모델에게 한 묶음씩 묻는다
import { useReducer, useState } from 'react';
import { Btn } from '../../kit';
import { openModal, toast } from '../../ui';
import type { ChatM, Mem } from '../types';
import { SWEEP_BATCH, type SweepFind, type SweepRow } from '../engine/part6';
import type { StOpen } from './parts';
import { Memory } from '../../lib/memory';
import { t, fmtNum } from '../../i18n';

type Asked = SweepRow['row'][];
interface Ctl { picked: Set<string>; all: Map<string, SweepFind>; asked: Asked; ac: AbortController }

function FindRow({ f, ctl, bump }: { f: SweepFind; ctl: Ctl; bump: () => void }) {
  const on = ctl.picked.has(f.key);
  return <label className={`check mm-sw-row${on ? ' on' : ''}`}><input type="checkbox" checked={on} onChange={e => { if (e.target.checked) ctl.picked.add(f.key); else ctl.picked.delete(f.key); bump(); }} /><i />
    <span><b>{f.head}</b>{f.lines.map((l, i) => <small key={i} className={i ? 'was' : ''}>{l}</small>)}</span></label>;
}

function SweepBody({ chat, mem, quick, ctl }: { chat: ChatM; mem: Mem; quick: SweepFind[]; ctl: Ctl }) {
  const M = Memory, [, bump] = useReducer((x: number) => x + 1, 0);
  const [deep] = useState(() => { const rows = M.sweepDeepRows(mem); return { n: rows.length, calls: Math.ceil(rows.length / SWEEP_BATCH), story: !!M.sweepStory(mem) }; });
  const [found, setFound] = useState<SweepFind[] | null>(null), [note, setNote] = useState(''), [going, setGoing] = useState(false);
  const look = async () => {
    if (going) return;
    if (M.busy()) { setNote(t('memoria.sweep.ui.waitRecord')); return; }
    setGoing(true);
    try {
      // 살펴보는 동안 기록 · 다른 도구가 겹쳐 돌지 않게 기록 줄에 세운다
      const got = await M.enqueue(() => M.sweepDeep(chat, mem, { asked: ctl.asked, signal: ctl.ac.signal, onStep: (i, n) => setNote(i < n ? t('memoria.sweep.ui.step', { i: i + 1, n }) : '') }));
      for (const f of got) ctl.all.set(f.key, f);
      setFound(got);
    } catch (e) {
      const err = e as Error; if (err.name === 'AbortError' || ctl.ac.signal.aborted) return;
      console.error('[장기기억] 묵은 기록 손질 실패:', err); setNote(t('memoria.sweep.ui.fail', { error: err.message || '' })); setGoing(false);
    }
  };
  const flipAll = () => { const all = found || [], on = !all.every(f => ctl.picked.has(f.key)); for (const f of all) { if (on) ctl.picked.add(f.key); else ctl.picked.delete(f.key); } bump(); };
  return <div className="mm-sw">
    <p className="hint">{t('memoria.sweep.ui.intro')}</p>
    <section className="mm-sw-sec"><h4 className="mm-sw-h">{t('memoria.sweep.ui.quickHead', { n: fmtNum(quick.length) })}</h4>
      {quick.length ? <div className="mm-sw-list fx-rows">{quick.map(f => <FindRow key={f.key} f={f} ctl={ctl} bump={bump} />)}</div> : <p className="mm-sw-blank">{t('memoria.sweep.ui.quickNone')}</p>}</section>
    {deep.calls && deep.story ? <section className="mm-sw-sec mm-sw-deep"><h4 className="mm-sw-h">{t('memoria.sweep.ui.deepHead')}</h4>
      <p className="hint">{t('memoria.sweep.ui.deepDesc', { n: fmtNum(deep.n) })}</p>
      {found == null ? <div className="mm-sw-go"><Btn label={t('memoria.sweep.ui.deepBtn', { n: fmtNum(deep.calls) })} ic="search" cls={`ghost${going ? ' mm-busy' : ''}`} onClick={() => void look()} />{note ? <span className="mm-progress">{note}</span> : null}</div>
        : found.length ? <><div className="mm-sw-go"><Btn label={t('memoria.sweep.ui.toggleAll')} cls="ghost" onClick={flipAll} /><span className="mm-progress">{t('memoria.sweep.ui.countN', { n: fmtNum(found.length) })}</span></div>
          <div className="mm-sw-list fx-rows">{found.map(f => <FindRow key={f.key} f={f} ctl={ctl} bump={bump} />)}</div></>
          : <p className="mm-sw-blank">{t('memoria.sweep.ui.deepNone')}</p>}
    </section> : null}
  </div>;
}

/** 손질 거리를 보여 주고 고르게 한다. 깊은 손질은 창 안의 단추로 돌린다. 돌려주는 것: 고른 목록과 모델이 살펴본 줄 (닫으면 null) */
function pickSweep(chat: ChatM, mem: Mem, quick: SweepFind[]): Promise<{ picks: SweepFind[]; asked: Asked } | null> {
  return new Promise(res => {
    let ok = false;
    // ask: 확실치 않아 체크를 풀어 두고 묻는 것
    const ctl: Ctl = { picked: new Set(quick.filter(f => !f.ask).map(f => f.key)), all: new Map(quick.map(f => [f.key, f])), asked: [], ac: new AbortController() };
    openModal({
      title: t('memoria.sweep.ui.title'), wide: true, body: <SweepBody chat={chat} mem={mem} quick={quick} ctl={ctl} />,
      onClose: () => { ctl.ac.abort(); res(ok ? { picks: [...ctl.all.values()].filter(f => ctl.picked.has(f.key)), asked: ctl.asked } : null); },
      actions: [{ label: t('common.close') }, { label: t('memoria.sweep.ui.apply'), cls: 'primary', onclick: () => { ok = true; } }],
    });
  });
}

/** 묵은 기록 손질 — 찾고, 보여 주고, 고른 것만 적용한다. guard: 복구 지점(못 만들면 파일 백업)을 남기는 도구 탭의 것 */
export async function runSweep(st: StOpen, guard: (label: string) => Promise<boolean>) {
  const M = Memory, { chat, mem } = st, turns0 = mem.turns.length;
  if (M.busy()) return toast(t('memoria.sweep.ui.busy'));
  const chosen = await pickSweep(chat, mem, M.sweepQuick(mem)); if (!chosen) return;
  const same = () => (M.get(chat.id) || mem) === mem && mem.turns.length === turns0;
  if (!chosen.picks.length) {
    // 고른 것이 없어도 모델이 살펴본 줄은 살펴본 것으로 적는다 — 다음에 같은 줄을 또 묻지 않게
    if (chosen.asked.length && same()) { for (const row of chosen.asked) row.checkedTurn = mem.turns.length - 1; await M.save(mem); }
    return;
  }
  if (!same() || M.busy()) return toast(t('memoria.sweep.ui.changed'), 'err');
  // 복구 지점 — 서고가 커서 못 만들면 파일 백업을 먼저 받게 한다 (손질이 가장 필요한 것이 그런 긴 채팅이다)
  if (!(await guard('묵은 기록 손질 전'))) return;
  if (!same() || M.busy()) return toast(t('memoria.sweep.ui.changed'), 'err');
  const s = M.applySweep(mem, chosen.picks, chosen.asked);
  await M.save(mem);
  await M.embedMemories(chat, mem).catch(e => console.warn('[장기기억] 임베딩 갱신 실패 (다음 재계산 때 채운다):', e));
  const n = { merged: s.merged, off: s.off, passed: s.passed + s.states, retired: s.retired };
  M.logActivity('update', t('memoria.sweep.log', n));
  M.reinjectNow?.(chat);
  toast(t('memoria.sweep.ui.done', n), 'ok'); st.draw();
}
