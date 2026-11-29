// 캐릭터 고르기: 수천 명이어도 부드럽게 스크롤 + 검색 (처음 60명만 그리고 스크롤할수록 이어 그린다)
import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Avatar, Icon } from '../kit';
import type { Char } from '../types';
import { openModal, type ModalHandle } from './Modal';
import { S } from '../lib/core';
import { locale, t as tr, tn } from '../i18n';

export interface CharPickerOptions {
  title?: string; selected?: string[];
  /** false 면 누르는 즉시 그 하나로 끝난다 */
  multi?: boolean;
  /** 이름 아래에 붙는 꼬리표 */
  note?: (c: Char) => string;
  onDone: (ids: string[]) => void;
}

function Picker({ picked, multi, note, one }: { picked: Set<string>; multi: boolean; note: (c: Char) => string; one: (id: string) => void }) {
  const [q, setQ] = useState(''), [, bump] = useReducer((x: number) => x + 1, 0);
  const chars = S.chars, t = useDeferredValue(q).trim().toLowerCase();   // 글자는 바로 찍고 목록은 한 박자 뒤에 (캐릭터가 많아도 타자가 밀리지 않게)
  const coll = useMemo(() => new Intl.Collator(locale()), []);   // 비교기는 한 번만 만든다
  // 처음 선택된 항목이 위에 오되, 고르는 도중 줄이 아래위로 튀거나 매 클릭마다 전체를 다시 정렬하지 않게 초기 선택 기준을 기억한다
  const initPicked = useRef(new Set(picked)).current;
  const rows = useMemo(() => chars
    .filter(c => !t || (c.name + ' ' + (c.tags || []).join(' ')).toLowerCase().includes(t))
    .sort((a, b) => +initPicked.has(b.id) - +initPicked.has(a.id) || coll.compare(a.name, b.name)),
  [chars, t, coll, initPicked]);
  const [win, setWin] = useState({ q: t, n: 60 });
  const shown = win.q === t ? win.n : 60;
  const listRef = useRef<HTMLDivElement | null>(null), ioRef = useRef<IntersectionObserver | null>(null);
  const tailRef = useCallback((el: HTMLDivElement | null) => {
    ioRef.current?.disconnect(); ioRef.current = null; if (!el) return;
    ioRef.current = new IntersectionObserver(es => {
      if (es.some(e => e.isIntersecting)) setWin(cur => ({ q: t, n: (cur.q === t ? cur.n : 60) + 80 }));
    }, { root: listRef.current, rootMargin: '400px 0px' });
    ioRef.current.observe(el);
  }, [t, shown]);
  useEffect(() => () => ioRef.current?.disconnect(), []);
  return <div className="col">
    <input className="inp search" placeholder={tr('ui.picker.searchPh')} value={q} onChange={e => setQ(e.target.value)} />
    <small className="hint">{multi ? tr('ui.picker.countMulti', { picked: picked.size, total: chars.length }) : tn('ui.picker.count', chars.length)}</small>
    <div className="picker-list" ref={listRef}>
      {rows.slice(0, shown).map(c => <button key={c.id} className={'picker-row' + (picked.has(c.id) ? ' on' : '')} onClick={() => { if (!multi) return one(c.id); if (!picked.delete(c.id)) picked.add(c.id); bump(); }}>
        <Avatar o={c} cls="sm" /><div className="picker-text"><b>{c.name}</b><small>{[note(c), (c.tags || []).slice(0, 3).map(x => '#' + x).join(' ')].filter(Boolean).join(' · ') || ' '}</small></div>{multi && <i className="picker-check"><Icon name="check" size={14} /></i>}
      </button>)}
      {!rows.length && <p className="dim">{tr('ui.picker.none')}</p>}
      {shown < rows.length && <div ref={tailRef} style={{ height: 1 }} aria-hidden="true" />}
    </div>
  </div>;
}

export function charPicker({ title = tr('ui.picker.title'), selected = [], multi = true, note = () => '', onDone }: CharPickerOptions): ModalHandle {
  const picked = new Set(selected);
  const box: ModalHandle = openModal({
    title, body: <Picker picked={picked} multi={multi} note={note} one={id => { box.close(); onDone([id]); }} />,
    actions: multi ? [{ label: tr('common.cancel') }, { label: tr('common.ok'), cls: 'primary', onclick: () => onDone([...picked]) }] : [],
  });
  return box;
}
