// 삽화 화면의 작은 부품: 칸 · 고르기 · 체크 · 글상자 · 접는 묶음 · 나란히 고르기 + 옛 창에 올리는 도우미
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { openModal as uiModal, type ModalAction, type ModalHandle } from '../ui';

// 단추 · 옛 화면에 React 올리기는 ./base 에 (메시지 속 삽화와 함께 켤 때 싣는 쪽). 예전처럼 여기서도 쓴다
export { Btn, IBtn, make, mountNode, sweep, useBump } from './base';
import { useBump } from './base';

export function Fld({ label, hint, cls = '', children }: { label: string; hint?: string | null; cls?: string; children: ReactNode }) {
  return <label className={`field ${cls}`.trim()}><span className="field-label">{label}</span>{children}{hint ? <small className="hint">{hint}</small> : null}</label>;
}
type Opt = string | [string | number, string];
/** 고르기. 처음 값은 value, 그 뒤로는 사용자가 고른 대로 (value 가 바뀌면 따라간다) */
export function Sel({ opts, value, onChange }: { opts: Opt[]; value: unknown; onChange: (v: string) => void }) {
  const start = String(value ?? ''), [v, setV] = useState(start);
  useEffect(() => { setV(start); }, [start]);
  return <select className="inp" value={v} onChange={e => { setV(e.target.value); onChange(e.target.value); }}>{opts.map(o => { const [val, l] = Array.isArray(o) ? o : [o, o]; return <option key={String(val)} value={String(val)}>{l}</option>; })}</select>;
}
export function Chk({ label, checked, onChange, hint }: { label: string; checked: unknown; onChange: (v: boolean) => void; hint?: string }) {
  const start = !!checked, [v, setV] = useState(start);
  useEffect(() => { setV(start); }, [start]);
  return <label className="check"><input type="checkbox" checked={v} onChange={e => { setV(e.target.checked); onChange(e.target.checked); }} /><i /><span>{label}</span>{hint ? <small>{hint}</small> : null}</label>;
}
type Bag = Record<string, unknown>;
/** obj[k] 를 바로 고치는 여러 줄 글상자 */
export function Area({ obj, k, label, rows = 3, ph = '', onInput, hint }: { obj: object; k: string; label: string; rows?: number; ph?: string; onInput?: () => void; hint?: string }) {
  const bump = useBump(), o = obj as Bag;
  return <Fld label={label} hint={hint}><textarea className="inp" rows={rows} value={String(o[k] ?? '')} placeholder={ph} spellCheck={false} onChange={e => { o[k] = e.target.value; onInput?.(); bump(); }} /></Fld>;
}
/** obj[k] 를 바로 고치는 한 줄 글상자 */
export function Text({ obj, k, label, ph = '', onInput, cls = '' }: { obj: object; k: string; label: string; ph?: string; onInput?: () => void; cls?: string }) {
  const bump = useBump(), o = obj as Bag;
  return <Fld label={label} cls={cls}><input className="inp" value={String(o[k] ?? '')} placeholder={ph} spellCheck={false} autoComplete="off" onChange={e => { o[k] = e.target.value; onInput?.(); bump(); }} /></Fld>;
}
export const openGroups = new Set(['image', 'format']);
/** 접었다 펴는 묶음. 펴 둔 것은 화면을 다시 그려도 기억한다. 닫혀 있는 묶음은 열릴 때까지 안쪽 폼/액자 미리보기를 그리지 않아 초기 진입을 가볍게 한다 */
export function Group({ title, id, children }: { title: string; id?: string; children: ReactNode | (() => ReactNode) }) {
  const key = id ?? title;
  const [open, setOpen] = useState(() => openGroups.has(key));
  const [mounted, setMounted] = useState(open);
  return <details className="sb-group" data-g={id} open={open} onToggle={e => {
    const isOpen = e.currentTarget.open;
    if (isOpen) { openGroups.add(key); if (!mounted) setMounted(true); }
    else openGroups.delete(key);
    setOpen(isOpen);
  }}><summary>{title}</summary>{mounted ? <div className="sb-group-body">{typeof children === 'function' ? children() : children}</div> : null}</details>;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="sb-empty">{children}</p>;

/** 나란히 놓고 하나만 고르는 선택 (화면 비율 등) */
export function Seg({ label, choices, value, onChange }: { label: string; choices: [string, string][]; value: string; onChange?: (v: string) => void }) {
  const [v, setV] = useState(value), el = useRef<HTMLDivElement>(null);
  const pick = (id: string) => { if (v === id) return; setV(id); onChange?.(id); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault();
    const i = (choices.findIndex(c => c[0] === v) + (e.key === 'ArrowRight' ? 1 : -1) + choices.length) % choices.length;
    (el.current?.children[i] as HTMLElement | undefined)?.focus(); pick(choices[i][0]);
  };
  return <div className="sb-seg" role="radiogroup" aria-label={label} ref={el} onKeyDown={key}>{choices.map(([id, caption]) =>
    <button key={id} type="button" role="radio" data-value={id} aria-checked={v === id} className={v === id ? 'on' : undefined} tabIndex={v === id ? 0 : -1} onClick={() => pick(id)}>{caption}</button>)}</div>;
}


export interface Box { close(): void; el: HTMLElement }
/** 공용 창을 열고 본문 요소(tag.cls) 안에 조각을 그린다. render 는 창 손잡이를 받는다 */
export function openModal(o: { title: ReactNode; wide?: boolean; tag?: 'div' | 'p'; cls?: string; actions?: (ModalAction | false | null | undefined)[]; onClose?: () => void }, render: (box: Box) => ReactNode): Box {
  let m: ModalHandle | null = null;
  const box: Box = { close: () => m?.close(), el: document.body }, Tag = o.tag || 'div';
  m = uiModal({ title: o.title, wide: o.wide, actions: (o.actions || []).filter((a): a is ModalAction => !!a), onClose: o.onClose, body: <Tag className={o.cls || undefined}>{render(box)}</Tag> });
  box.el = m.el;
  return box;
}
