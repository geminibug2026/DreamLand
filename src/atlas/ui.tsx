// 성좌 도감의 화면 조각: 도감 화면(밤하늘 · 사람별) · 대화 서랍의 "이 사람과의 별자리". 처음 열 때 받는다 (홈의 작은 요약과 구석 카드는 mini.tsx)
import { useEffect, useMemo, useRef, useState } from 'react';
import { S } from '../lib/core';
import type { Chat, Char } from '../lib/types';
import { go } from '../lib/router';
import { Avatar, Icon, useEvents } from '../kit';
import { Switch } from '../studio/parts';
import { t } from '../i18n';
import { CONS, MILES, STARS, conOf } from './defs';
import { A, cfg, conDone, doneCount, litCount, recent, tierNow } from './logic';
import { charTally, worldTally } from './sweep';
import { ConArt, EmptyArt, PersonArt, VB, gradeOf } from './art';
import { Sky } from './sky';
import { Meter, One, ROMAN, conLine, conName, day, frac, mileCond, mileLit, mileName, p2, starCond, starName } from './mini';
import type { ConDef, StarDef, Tally } from './types';

/** 도판의 크기를 재서, 좁은 도판인지와 상자 한 칸이 화면 몇 픽셀인지 돌려준다 — 도판이 커져도 선 굵기와 글자 크기가 그대로이게 */
function useUnit(): { ref: React.RefObject<HTMLDivElement | null>; u: number; tight: boolean } {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(() => matchMedia('(max-width: 560px)').matches ? 350 : 640);
  useEffect(() => { const el = ref.current; if (!el) return; const fit = () => { const x = el.clientWidth - 10; if (x > 40) setW(x); }; fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect(); }, []);
  const tight = w < 520; return { ref, tight, u: +(w / VB[tight ? 'tight' : 'plate'][2]).toFixed(2) };
}

// ── 별자리 상세 ──
function StarRow({ s, i, W, hot, onHot, gold }: { s: StarDef; i: number; W: Tally; hot: boolean; onHot: (id: string | null) => void; gold: boolean }) {
  const tier = tierNow(s.id), max = s.at.length, v = W[s.m] || 0, next = s.at[tier], at = A.rec.got[s.id]?.[tier - 1];
  return <li className={'at-row' + (tier ? ' lit' : '') + (hot ? ' hot' : '')} onMouseEnter={() => onHot(s.id)} onMouseLeave={() => onHot(null)}>
    <span className="at-rno fx-num">{p2(i + 1)}</span><One grade={gradeOf(tier, max)} hidden={s.hidden} gold={gold} />
    <div className="at-rtx"><b>{tier || !s.hidden ? starName(s) : t('atlas.hiddenStar')}{max > 1 && tier > 0 && <i className="fx-num" aria-label={t('atlas.tier', { n: tier })}>{ROMAN[tier]}</i>}</b><small>{starCond(s, tier)}</small></div>
    <div className="at-rmeta">
      {max > 1 && <span className="fx-pips round" aria-hidden="true">{s.at.map((_, k) => <i key={k} className={k < tier ? 'on' : ''} />)}</span>}
      <span className="fx-num">{tier >= max ? day(at || 0) : s.hidden && !tier ? '··/··' : frac(v, next, s.unit)}</span>
      {tier > 0 && tier < max && <span className="fx-num dim">{day(at || 0)}</span>}
    </div>
  </li>;
}
function ConDetail({ con, W, onBack }: { con: ConDef; W: Tally; onBack: () => void }) {
  const [hot, setHot] = useState<string | null>(null), lit = con.stars.filter(s => tierNow(s.id) > 0).length, done = conDone(con.id), pl = useUnit();
  return <section className="at-detail fx-in" key={con.id} aria-label={conName(con)}>
    <button className="at-back fx-tap" onClick={onBack}><Icon name="left" size={15} />{t('atlas.back')}</button>
    <div className={'at-plate fx-night fx-frame fx-grain' + (pl.tight ? ' tight' : '')} ref={pl.ref}><ConArt con={con} tiers={tierNow} size="plate" u={pl.u} tight={pl.tight} hot={hot} onStar={setHot} starName={starName} /><span className="fx-lbl at-plno">tab. {con.no}</span></div>
    <div className="at-dbody">
      <header><span className="fx-lbl">{t('atlas.conLabel')} {con.no}</span><h2 className="fx-title">{conName(con)}</h2><p className="fx-body dim">{conLine(con)}</p></header>
      <div className="fx-kv"><span className="fx-lbl kr">{done ? t('atlas.conDone') : t('atlas.conProgress')}</span><i /><b>{p2(lit)}/{p2(con.stars.length)}</b></div>
      <Meter p={lit / con.stars.length} label={conName(con)} />
      <ol className="at-rows fx-rows">{con.stars.map((s, i) => <StarRow key={s.id} s={s} i={i} W={W} hot={hot === s.id} onHot={setHot} gold={done} />)}</ol>
    </div>
  </section>;
}


// ── 한 사람과의 별자리 ──
export function PersonView({ ch, onBack }: { ch: Char; onBack?: () => void }) {
  const T = useMemo(() => charTally(ch.id), [ch.id, A.rec]), lit = mileLit(ch.id), n = lit.filter(Boolean).length, [hot, setHot] = useState<number | null>(null), pl = useUnit();
  return <section className="at-detail fx-in" aria-label={t('atlas.person.title', { name: ch.name })}>
    {onBack && <button className="at-back fx-tap" onClick={onBack}><Icon name="left" size={15} />{t('atlas.back')}</button>}
    <div className={'at-plate fx-night fx-frame fx-grain' + (pl.tight ? ' tight' : '')} ref={pl.ref}><PersonArt name={ch.name} lit={lit} size="plate" u={pl.u} tight={pl.tight} hot={hot} onStar={setHot} labels={MILES.map(mileName)} /><span className="fx-lbl at-plno">{ch.name.slice(0, 14)}</span></div>
    <div className="at-dbody">
      <header><span className="fx-lbl kr">{t('atlas.person.label')}</span><h2 className="fx-title">{t('atlas.person.title', { name: ch.name })}</h2><p className="fx-body dim">{t('atlas.person.line')}</p></header>
      <div className="fx-kv"><span className="fx-lbl kr">{t('atlas.conProgress')}</span><i /><b>{p2(n)}/{p2(MILES.length)}</b></div>
      <Meter p={n / MILES.length} label={ch.name} />
      <ol className="at-rows fx-rows">{MILES.map((m, i) => { const at = A.rec.per[ch.id]?.[m.id]; return <li key={m.id} className={'at-row' + (at ? ' lit' : '') + (hot === i ? ' hot' : '')} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)}>
        <span className="at-rno fx-num">{p2(i + 1)}</span><One grade={at ? 2 : 0} gold={n === MILES.length} />
        <div className="at-rtx"><b>{mileName(m)}</b><small>{mileCond(m)}</small></div>
        <div className="at-rmeta"><span className="fx-num">{at ? day(at) : frac(T[m.m] || 0, m.at)}</span></div>
      </li>; })}</ol>
    </div>
  </section>;
}
/** 만난 적 있는 사람들 (켜진 별이 많은 순) */
const people = () => S.chars.map(c => ({ c, n: mileLit(c.id).filter(Boolean).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n || a.c.name.localeCompare(b.c.name));
function People({ pick, setPick }: { pick: string | null; setPick: (id: string | null) => void }) {
  const list = people(), cur = S.get('chars', pick || '') || null;
  if (!list.length) return <div className="fx-empty"><EmptyArt /><p>{t('atlas.person.empty')}</p></div>;
  return <div className={'at-split' + (cur ? ' has' : '')}>
    <ul className="at-people fx-rows">{list.map(({ c, n }) => <li key={c.id}><button className={'at-pbtn fx-tap' + (c.id === cur?.id ? ' on' : '')} aria-pressed={c.id === cur?.id} onClick={() => setPick(c.id)}>
      <Avatar o={c} cls="sm" /><span className="at-pname">{c.name}</span><span className="at-thumb fx-night"><PersonArt name={c.name} lit={mileLit(c.id)} draw={false} /></span><span className="fx-num">{p2(n)}/{p2(MILES.length)}</span></button></li>)}</ul>
    {cur ? <PersonView key={cur.id} ch={cur} onBack={() => setPick(null)} /> : <div className="fx-empty at-pick-hint"><EmptyArt /><p>{t('atlas.person.pick')}</p></div>}
  </div>;
}


// ── 도감 화면 ──
const view: { tab: 'sky' | 'people'; con: string | null; who: string | null } = { tab: 'sky', con: null, who: null };   // 화면을 떠났다 와도 보던 자리 그대로
function SetRow({ k, label, hint }: { k: 'card' | 'sound' | 'tell'; label: string; hint: string }) {
  const [, bump] = useState(0);
  return <label className="at-set"><div><b>{label}</b><small>{hint}</small></div><Switch span checked={cfg()[k]} title={label} onChange={v => { cfg()[k] = v; S.set({}); bump(x => x + 1); }} /></label>;
}
export function AtlasPage({ arg }: { arg?: unknown }) {
  useEvents('atlas:changed', 'chars', 'chats');
  const a = arg as { con?: string; charId?: string } | undefined;
  const [tab, setTab] = useState<'sky' | 'people'>(() => a?.charId ? 'people' : a?.con ? 'sky' : view.tab), [con, setCon] = useState<string | null>(() => a?.con && conOf(a.con) ? a.con : view.con), [who, setWho] = useState<string | null>(() => a?.charId || view.who);
  view.tab = tab; view.con = con; view.who = who;
  const W = useMemo(() => worldTally(), [A.rec, A.rec.got, tab, con]), lit = litCount(), total = STARS.length, hid = STARS.filter(s => s.hidden), rec = recent(4);
  const shown = conOf(con || '') || null, detailRef = useRef<HTMLDivElement>(null);
  const pick = (id: string) => { setCon(id); requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); };
  return <section className={'pagebox at-page' + (tab === 'sky' && shown ? ' has-con' : '')}>
    <header className="at-head"><div><span className="fx-lbl">atlas · {p2(lit)}/{p2(total)}</span><h1 className="fx-title">{t('atlas.title')}</h1></div>
      <div className="tabs" role="tablist">{(['sky', 'people'] as const).map(k => <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{k === 'sky' ? t('atlas.tab.sky') : t('atlas.tab.people')}</button>)}</div></header>
    <p className="hint at-intro">{t('atlas.intro')}</p>
    {tab === 'people' ? <People pick={who} setPick={setWho} /> : <>
      <div className="at-sky fx-night fx-frame fx-grain"><Sky tiers={tierNow} sel={shown?.id || null} onPick={pick} name={conName} starName={starName} title={t('atlas.title')} /></div>
      {/* 좁은 화면에서는 성도 대신 별자리 카드 목록 */}
      <ul className="at-cards">{CONS.map((c, i) => { const n = c.stars.filter(s => tierNow(s.id) > 0).length; return <li key={c.id} className="fx-in" style={{ ['--d' as string]: `${i * .03}s` }}><button className={'at-ccard fx-tap' + (shown?.id === c.id ? ' on' : '')} aria-pressed={shown?.id === c.id} onClick={() => pick(c.id)}>
        <span className="at-cplate fx-night"><ConArt con={c} tiers={tierNow} size="mid" draw={false} /></span>
        <span className="at-ctx"><span className="fx-lbl">{c.no} · {p2(n)}/{p2(c.stars.length)}</span><b>{conName(c)}</b><small>{conLine(c)}</small><Meter p={n / c.stars.length} label={conName(c)} /></span></button></li>; })}</ul>
      <div className="at-lower" ref={detailRef}>
        {shown ? <ConDetail con={shown} W={W} onBack={() => setCon(null)} /> : <div className="fx-empty at-pick-hint"><EmptyArt /><p>{t('atlas.pickCon')}</p></div>}
        <aside className="at-side">
          <h3 className="fx-head"><span className="fx-lbl kr">{t('atlas.sum.title')}</span></h3>
          <div className="at-big"><b className="fx-num">{p2(lit)}</b><span className="fx-num dim">/ {p2(total)}</span><span className="fx-lbl kr">{t('atlas.sum.lit')}</span></div>
          <div><Meter p={lit / total} label={t('atlas.sum.lit')} /><div className="fx-ticks" aria-hidden="true" /></div>
          <div className="at-kvs">
            <div className="fx-kv"><span>{t('atlas.sum.cons')}</span><i /><b>{p2(doneCount())}/{p2(CONS.length)}</b></div>
            <div className="fx-kv"><span>{t('atlas.sum.hidden')}</span><i /><b>{p2(hid.filter(s => tierNow(s.id) > 0).length)}/{p2(hid.length)}</b></div>
            <div className="fx-kv"><span>{t('atlas.sum.bright')}</span><i /><b>{p2(STARS.filter(s => s.at.length > 1 && tierNow(s.id) >= s.at.length).length)}/{p2(STARS.filter(s => s.at.length > 1).length)}</b></div>
            <div className="fx-kv"><span>{t('atlas.sum.people')}</span><i /><b>{p2(people().length)}</b></div>
          </div>
          <h3 className="fx-head"><span className="fx-lbl kr">{t('atlas.sum.recent')}</span></h3>
          {rec.length ? <ul className="at-recent fx-rows dash">{rec.map(({ s, at, tier }) => <li key={s.id}><button className="fx-tap" onClick={() => pick(s.con)}><One grade={gradeOf(tier, s.at.length)} /><span>{starName(s)}</span><span className="fx-num dim">{day(at)}</span></button></li>)}</ul> : <p className="dim at-none">{t('atlas.sum.none')}</p>}
          <h3 className="fx-head"><span className="fx-lbl kr">{t('atlas.set.title')}</span></h3>
          <div className="at-sets fx-rows"><SetRow k="card" label={t('atlas.set.card')} hint={t('atlas.set.cardHint')} /><SetRow k="sound" label={t('atlas.set.sound')} hint={t('atlas.set.soundHint')} /><SetRow k="tell" label={t('atlas.set.tell')} hint={t('atlas.set.tellHint')} /></div>
          <p className="at-foot dim">{t('atlas.foot')}</p>
        </aside>
      </div>
    </>}
  </section>;
}


// ── 대화 서랍: 이 사람과의 별자리 ──
export function PersonPanel({ chat }: { chat: Chat }) {
  useEvents('atlas:changed');
  const chars = (chat.charIds || []).map(id => S.get('chars', id)).filter((c): c is Char => !!c).slice(0, 4);
  if (!chars.length) return <p className="dim">{t('atlas.person.pick')}</p>;
  return <div className="at-panel">{chars.map(ch => {
    const lit = mileLit(ch.id), n = lit.filter(Boolean).length, T = charTally(ch.id), next = MILES.find((_, i) => !lit[i]);
    return <button key={ch.id} className="at-pcard fx-tap" onClick={() => go('atlas', { charId: ch.id })} title={t('atlas.open')}>
      <span className="at-pplate fx-night"><PersonArt name={ch.name} lit={lit} size="mid" draw={false} k={1.5} /></span>
      <span className="at-ptx"><b>{chars.length > 1 ? ch.name : t('atlas.person.title', { name: ch.name })}</b>
        <span className="fx-kv"><span className="fx-lbl kr">{t('atlas.sum.lit')}</span><i /><b>{p2(n)}/{p2(MILES.length)}</b></span>
        <Meter p={n / MILES.length} label={ch.name} />
        <small>{next ? t('atlas.person.next', { name: mileName(next), now: frac(T[next.m] || 0, next.at) }) : t('atlas.person.full')}</small></span>
    </button>; })}</div>;
}
