// 한 장씩 읽기. 장을 넘길 때에는 현재 장만 풀어 읽고, 상위 연표·맥박은 다시 그리지 않는다.
import { useMemo, useState } from 'react';
import { t } from '../../i18n';
import { msgText } from '../../lib/core';
import { Memory, visibleProse } from '../../lib/memory';
import { chapterBonds, chapterQuote } from '../chapter';
import { parseRecord } from '../scene';
import { None, type StOpen } from './parts';
import { Tr } from './ReaderView';
import { storyState } from './viewsShared';

const Horizon = () => <svg viewBox="0 0 200 96" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
  <circle cx="126" cy="46" r="31" strokeDasharray="1 5" opacity=".65"/>
  <path d="M126 25a21 21 0 1 0 20 28A22 22 0 0 1 126 25Z" fill="currentColor" fillOpacity=".22"/>
  <path d="M2 78q38-4 61-18t41 0q21 12 53-3t42-5M27 85q31-14 63-11t47-2q28-13 62 4M78 87q44-7 79-4m-54 8h26"/>
  <path d="m72 16 2 8 6 2-6 2-2 8-2-8-6-2 6-2Zm89 12 1 5 4 1-4 1-1 5-1-5-4-1 4-1ZM41 44v7m-3-4h6M148 8v6m-3-3h6"/>
  <g fill="currentColor"><circle cx="95" cy="10" r="1"/><circle cx="181" cy="20" r="1"/><circle cx="87" cy="41" r=".8"/></g>
</svg>;

export function ChapterReader({ st, no }: { st: StOpen; no: Map<string, number> }) {
  const { mem, msgs } = st, state = storyState(st);
  const [id, setId] = useState(state.page);
  const { pages, ranges, headings } = useMemo(() => {
    const pages = [...mem.arcs, ...mem.chunks].sort((a, b) => Number(!!b.carried) - Number(!!a.carried) || a.from - b.from);
    const ranges = pages.map(p => p.carried ? p.carriedFrom || t('memoria.engine.story.level.carried') : `t${p.from + 1}–t${p.to + 1}`);
    const headings = pages.map(p => p.carried ? '' : parseRecord(p.text.slice(0, 160)).when.slice(0, 38));
    return { pages, ranges, headings };
  }, [mem.arcs, mem.chunks, no]);   // 상위 화면이 다시 그려질 때(기록 편집 포함)만 차례를 만든다
  const found = pages.findIndex(p => p.id === id), at = found < 0 ? pages.length - 1 : found;
  const page = pages[at];
  if (!page) return <None text={t('memoria.story.read.empty')} />;
  const select = (i: number) => { if (pages[i]) setId(state.page = pages[i].id); };
  const level = page.carried ? 'carried' : mem.arcs.includes(page) ? 'arc' : 'chunk';
  const rec = parseRecord(page.text);
  const mark = !page.carried && mem.milestones.find(m => m.grade !== 'minor' && m.turn != null && m.turn >= page.from && m.turn <= page.to)?.title;
  const title = mark || rec.when || (page.carried ? ranges[at] : t('memoria.story.read.chapter', { n: at + 1 }));
  const changes = page.carried ? [] : chapterBonds(mem.bonds, page.from, page.to);
  const quote = chapterQuote(mem.memories, page, (m, line) => {
    const root = m.msgId && no.get(m.msgId);
    if (!root) return;
    const tr = mem.turns[m.turn!];
    if (!tr || tr.msgId !== m.msgId) return;
    const sources = [root, ...(tr.parts || []).map(([key]) => no.get(key))];
    if (!tr.parts) {
      let i = root - 2;
      while (i >= 0 && msgs[i].role === 'system') i--;
      if (msgs[i]?.role === 'user') sources.push(i + 1);
    }
    return sources.find(n => {
      const msg = n && msgs[n - 1];
      return msg && msg.role !== 'system' && (!msg.hidden || msg.memHidden) && !Memory.isSideMessage(msg) && visibleProse(msgText(msg)).includes(line);
    });
  });
  const paragraphs = (lines: string[]) => lines.map((line, i) => <p key={i} dir="auto"><Tr>{line}</Tr></p>);
  return <div className="mm-book">
    <div className="mm-book-nav">
      <button type="button" disabled={!at} onClick={() => select(at - 1)} aria-label={t('memoria.story.read.prev')}>‹</button>
      <select className="inp" aria-label={t('memoria.story.read.choose')} value={at} onChange={e => select(+e.target.value)}>
        {pages.map((p, i) => <option key={p.id} value={i}>{i + 1} / {pages.length}　{ranges[i]}　{headings[i]}</option>)}
      </select>
      <button type="button" disabled={at === pages.length - 1} onClick={() => select(at + 1)} aria-label={t('memoria.story.read.next')}>›</button>
    </div>
    <article aria-live="polite" className="mm-book-sheet">
      <header><Horizon/><small>{t('memoria.engine.story.level.' + level)}　{page.carried ? '' : ranges[at]}</small>
        <h3 dir="auto"><Tr>{title}</Tr></h3>
        {mark && rec.when && <span><Tr>{rec.when}</Tr></span>}
      </header>
      {page.unverified?.length ? <p className="mm-st-check">{t('memoria.engine.story.check')} · {page.unverified.join(', ')}</p> : null}
      <div className="mm-book-prose">{paragraphs(rec.beats)}</div>
      {quote && <figure><blockquote dir="auto">“{quote.line}”</blockquote><figcaption>{quote.by}
        <button className="mm-st-jump" type="button" data-mes={quote.n} aria-label={t('memoria.story.read.jump', { n: quote.n })}>#{quote.n} ↗</button></figcaption></figure>}
      {changes.length > 0 && <section><h4>{t('memoria.story.read.bonds')}</h4>{changes.map((c, i) => <p key={i}><strong>{c.from} → {c.to}</strong>　
        {c.stage && <Tr>{`${c.was} → ${c.stage}`}</Tr>}{c.stage && c.calls && ' · '}{c.calls && t('memoria.engine.audit.call', { term: c.calls })}</p>)}</section>}
      {rec.shifts.length > 0 && <section><h4>{t('memoria.engine.story.shift')}</h4>{paragraphs(rec.shifts)}</section>}
      {rec.open.length > 0 && <section><h4>{t('memoria.engine.story.open')}</h4>{paragraphs(rec.open)}</section>}
      <footer aria-hidden="true">✧　✦　✧</footer>
    </article>
  </div>;
}
