// 인사말 · 스와이프 스마트 선택기 ([태그] 자동 파싱 · 태그 필터 · 검색 · 운명에 맡기기 · 미리보기 · 키보드 탐색)
import { useEffect, useMemo, useState } from 'react';
import { Btn, Icon } from '../kit';
import { openModal } from '../ui';
import { render } from '../lib/format';
import { t } from '../i18n';

export interface PickerItem {
  index: number;
  text: string;
  label?: string;
}

const TAG_RE = /(?:\[([^\]\n]{1,24})\]|【([^】\n]{1,24})】|#([\p{L}\p{N}_-]{2,20}))/gu;

function parseItem(it: PickerItem) {
  const firstLine = (it.text.trim().split('\n')[0] || '').trim();
  const tags: string[] = [];
  for (const m of firstLine.matchAll(TAG_RE)) {
    const tag = (m[1] || m[2] || m[3] || '').trim();
    if (tag && !tags.includes(tag) && tags.length < 4) tags.push(tag);
  }
  const cleanFirst = firstLine.replace(/^(?:\[[^\]\n]{1,24}\]|【[^】\n]{1,24}】|\s)+/, '').trim();
  const title = it.label || cleanFirst.slice(0, 42) || `#${it.index + 1}`;
  const snippet = it.text.replace(/\s+/g, ' ').trim().slice(0, 120);
  return { ...it, tags, title, snippet };
}

function PickerBody({ items, initial, onPick, close }: { items: PickerItem[]; initial: number; onPick: (idx: number) => void; close: () => void }) {
  const parsed = useMemo(() => items.map(parseItem), [items]);
  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of parsed) for (const tg of p.tags) counts.set(tg, (counts.get(tg) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 16);
  }, [parsed]);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [sel, setSel] = useState(Math.max(0, Math.min(items.length - 1, initial)));

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return parsed.filter(p => (!tag || p.tags.includes(tag)) && (!ql || p.text.toLowerCase().includes(ql) || p.title.toLowerCase().includes(ql)));
  }, [parsed, q, tag]);

  const current = filtered.find(p => p.index === sel) || filtered[0] || parsed[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!filtered.length) return;
      const pos = Math.max(0, filtered.findIndex(p => p.index === current?.index));
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel(filtered[(pos + 1) % filtered.length].index); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(filtered[(pos - 1 + filtered.length) % filtered.length].index); }
      else if (e.key === 'Enter' && tag !== 'BUTTON' && current) { e.preventDefault(); onPick(current.index); close(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [filtered, current, onPick, close]);

  const randomPick = () => {
    const pool = filtered.length ? filtered : parsed;
    if (!pool.length) return;
    const hit = pool[Math.floor(Math.random() * pool.length)];
    setSel(hit.index);
  };

  return <div className="gp-wrap">
    <div className="gp-top">
      <div className="gp-search">
        <Icon name="search" size={15} />
        <input className="inp" value={q} onChange={e => setQ(e.target.value)} placeholder={t('greetingPicker.search')} />
      </div>
      <Btn label={t('greetingPicker.random')} ic="dice" cls="ghost" onClick={randomPick} />
    </div>
    {allTags.length ? <div className="gp-tags">
      <button type="button" className={`chip${!tag ? ' on' : ''}`} onClick={() => setTag('')}>{t('greetingPicker.all', { n: parsed.length })}</button>
      {allTags.map(tg => <button key={tg} type="button" className={`chip${tag === tg ? ' on' : ''}`} onClick={() => setTag(tag === tg ? '' : tg)}>#{tg}</button>)}
    </div> : null}
    <div className="gp-split">
      <div className="gp-list">
        {filtered.length ? filtered.map(p => <button key={p.index} type="button" className={`gp-item${current?.index === p.index ? ' on' : ''}`} onClick={() => setSel(p.index)} onDoubleClick={() => { onPick(p.index); close(); }}>
          <div className="gp-item-h">
            <span className="gp-no">{String(p.index + 1).padStart(2, '0')}</span>
            <b>{p.title}</b>
          </div>
          {p.tags.length ? <div className="gp-item-tags">{p.tags.map(tg => <em key={tg}>{tg}</em>)}</div> : null}
          <small>{p.snippet}</small>
        </button>) : <p className="hint" style={{ padding: 14 }}>{t('greetingPicker.empty')}</p>}
      </div>
      <div className="gp-preview">
        {current ? <>
          <div className="gp-prev-head">
            <b>{`#${current.index + 1} · ${current.title}`}</b>
            <span>{t('greetingPicker.chars', { n: current.text.length.toLocaleString() })}</span>
          </div>
          <div className="gp-prev-body msg-body" dangerouslySetInnerHTML={{ __html: render(current.text, { style: 'novel' }) }} />
        </> : null}
      </div>
    </div>
    <div className="gp-foot">
      <small className="hint">{t('greetingPicker.keyHint')}</small>
      <div className="row" style={{ gap: 8 }}>
        <Btn label={t('common.cancel')} cls="ghost" onClick={close} />
        <Btn label={t('greetingPicker.choose')} ic="check" cls="primary" onClick={() => { if (current) { onPick(current.index); close(); } }} />
      </div>
    </div>
  </div>;
}

export function openGreetingPicker(title: string, items: PickerItem[], initial = 0): Promise<number | null> {
  return new Promise(resolve => {
    let settled = false;
    const fin = (v: number | null) => { if (!settled) { settled = true; resolve(v); } };
    let closeFn: (() => void) | null = null;
    const h = openModal({
      title,
      wide: true,
      onClose: () => fin(null),
      body: <PickerBody items={items} initial={initial} onPick={i => fin(i)} close={() => closeFn?.()} />,
    });
    closeFn = h.close;
  });
}
