// 창: <Modal> 과 명령형 openModal · confirmBox · promptBox (옛 ui.js 의 modal / confirmBox / promptBox)
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Btn, IconBtn } from '../kit';
import { t } from '../i18n';

/** 창 아래 버튼. onclick 이 false 를 돌려주면(약속이어도 된다) 창을 닫지 않는다 */
import type { ModalAction, ModalHandle } from '../lib/types';
export type { ModalAction, ModalHandle };
/** el 은 #modals 바로 아래의 .modal-wrap */
export interface ModalProps {
  title?: ReactNode; wide?: boolean; actions?: ModalAction[];
  /** 닫힐 때 한 번 불린다 (X · 바깥 누름 · Esc · 버튼 · 뒤로 가기 · close()) */
  onClose?: () => void;
  /** 처음 붙을 때 손잡이를 건넨다 */
  handle?: (h: ModalHandle) => void;
  /** openModal 이 미리 만들어 둔 .modal-wrap (직접 쓸 일은 없다) */
  wrap?: HTMLDivElement;
  children?: ReactNode;
}

const FADE = 180;   // .modal-wrap.out 이 사라지는 시간
const host = () => { const h = document.getElementById('modals')!; watchOpen(h); return h; };
// 창이 하나라도 있으면 <html class="modal-open"> (CSS 가 body:has(.modal-wrap) 없이 보게 — :has 는 화면 어디가 바뀌어도 문서 전체를 다시 계산하게 한다)
let watched: Element | null = null;
function watchOpen(h: Element) {
  if (watched === h) return; watched = h;
  const sync = () => document.documentElement.classList.toggle('modal-open', !!h.querySelector(':scope > .modal-wrap'));
  new MutationObserver(sync).observe(h, { childList: true }); sync();
}
if (typeof document !== 'undefined') { const h = document.getElementById('modals'); if (h) watchOpen(h); }
const newWrap = () => { const d = document.createElement('div'); d.className = 'modal-wrap'; return d; };

/**
 * #modals 아래에 뜨는 창. 그려져 있는 동안 열려 있다.
 * 닫기(X · 바깥 · Esc · 버튼)를 하면 onClose 가 불리고 창은 흐려지며 사라진다 — 부모는 onClose 에서 이 컴포넌트를 내리면 된다.
 */
export function Modal({ title, wide = false, actions = [], onClose, handle, wrap: given, children }: ModalProps) {
  const [wrap] = useState(() => given ?? newWrap());
  const st = useRef({ onClose, handle, closedAt: 0 });
  useLayoutEffect(() => { st.current.onClose = onClose; st.current.handle = handle; });
  const [close] = useState(() => () => {
    const s = st.current; if (s.closedAt) return;
    s.closedAt = performance.now(); wrap.classList.add('out'); setTimeout(() => wrap.remove(), FADE); s.onClose?.();
  });

  useLayoutEffect(() => {
    const s = st.current;
    if (!wrap.isConnected) host().append(wrap);
    // Esc 는 맨 위 창만 닫는다 (옛 코드가 띄운 창과도 같은 자리를 쓴다). Tab 은 맨 위 창 안에서만 돈다 (뒤 화면으로 초점이 빠져나가지 않게)
    const prev = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => {
      if (wrap !== host().lastElementChild) return;
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'Tab') return;
      const f = [...wrap.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(el => el.offsetParent !== null);
      if (!f.length) return;
      const at = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? at <= 0 : at === f.length - 1 || at < 0) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
    };
    const down = (e: MouseEvent) => { if (e.target === wrap) close(); };
    document.addEventListener('keydown', key); wrap.addEventListener('mousedown', down);
    const t = setTimeout(() => wrap.querySelector<HTMLElement>('input,textarea,select')?.focus(), 60);
    s.handle?.({ close, el: wrap });
    return () => {
      clearTimeout(t); document.removeEventListener('keydown', key); wrap.removeEventListener('mousedown', down);
      // 닫히면 창을 열었던 자리로 초점을 돌려준다 (키보드 · 화면 읽기 프로그램이 처음부터 다시 찾지 않게). 그사이 다른 곳에 초점을 줬으면 건드리지 않는다
      requestAnimationFrame(() => { const a = document.activeElement; const typing = !!prev && (prev.matches('input, textarea, select, [contenteditable]') && matchMedia('(pointer: coarse)').matches);   // 휴대폰: 입력칸으로 돌려주면 키보드가 튀어 올라온다
        if (prev?.isConnected && !typing && (!a || a === document.body || wrap.contains(a))) { try { prev.focus({ preventScroll: true }); } catch { /* 초점을 못 받는 요소 */ } } });
      if (!wrap.isConnected) return;
      // 내려갈 때도 옛 것처럼 흐려지며 사라지게, 지금 모습을 본뜬 것을 잠시 남긴다
      const left = s.closedAt ? FADE - (performance.now() - s.closedAt) : FADE;
      if (left < 16) { wrap.remove(); return; }
      const ghost = wrap.cloneNode(true) as HTMLDivElement; ghost.classList.add('out');
      wrap.replaceWith(ghost); setTimeout(() => ghost.remove(), left);
    };
  }, [wrap, close]);

  // 단추가 한 줄에 다 안 들어가면(좁은 화면 · 긴 이름) 오른쪽 맞춤이라 왼쪽으로 삐져나간다. 그럴 때만 세로로 쌓는다 — 주된 단추가 맨 위
  const foot = useRef<HTMLElement>(null), nActs = actions.length;
  useLayoutEffect(() => {
    const el = foot.current; if (!el) return;
    const fit = () => {
      el.classList.remove('stack'); const first = el.firstElementChild; if (!first) return;
      if (first.getBoundingClientRect().left < el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft || '0') - 0.5) el.classList.add('stack');
    };
    fit(); let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit(); } }); ro.observe(el);
    return () => ro.disconnect();
  }, [nActs]);

  return createPortal(<div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true">
    <header className="modal-head"><h2>{title || ''}</h2><IconBtn ic="x" title={t('common.close')} cls="modal-x" onClick={close} /></header>
    <div className="modal-body">{children}</div>
    {actions.length ? <footer className="modal-foot" ref={foot}>{actions.map((a, i) =>
      <Btn key={i} label={a.label} ic={a.ic} cls={a.cls || ''} onClick={async () => { if ((await a.onclick?.()) !== false) close(); }} />)}</footer> : null}
  </div>, wrap);
}

/** 창을 바로 띄운다. body 는 React 조각 (옛 DOM 은 kit 의 <Dom node={…} /> 로 감싼다) */
export function openModal({ body, onClose, ...o }: Omit<ModalProps, 'children' | 'handle' | 'wrap'> & { body?: ReactNode } = {}): ModalHandle {
  const wrap = newWrap(), root = createRoot(document.createElement('div'));
  host().append(wrap);   // 본문 안에서 또 창을 그려도 이 창이 아래에 오도록 먼저 붙인다
  let inner: ModalHandle | null = null, early = false;
  flushSync(() => root.render(
    <Modal {...o} wrap={wrap} handle={h => { inner = h; if (early) h.close(); }} onClose={() => { setTimeout(() => root.unmount(), FADE); onClose?.(); }}>{body}</Modal>));
  return { el: wrap, close: () => { if (inner) inner.close(); else early = true; } };
}

/** 예/아니오. 확인을 누르면 true, 그 밖에는 false */
export const confirmBox = (msg: string, okLabel = t('common.ok'), danger = false) => new Promise<boolean>(res => {
  let done = false;
  const m = openModal({ title: msg, body: <div />, onClose: () => { if (!done) res(false); }, actions: [{ label: t('common.cancel') }, { label: okLabel, cls: danger ? 'danger' : 'primary', onclick: () => { done = true; res(true); } }] });
  m.el.classList.add('dialog');   // 휴대폰에서도 아래에 붙지 않고 가운데에 뜬다
});

/** 여러 갈래 중 하나: 고른 단추의 key, 취소 · 닫기면 null. 가운데 뜨고, 맨 끝 단추가 주된 것 */
export const choiceBox = (title: string, body: ReactNode, choices: { key: string; label: string; cls?: string }[]) => new Promise<string | null>(res => {
  let picked: string | null = null;
  const m = openModal({ title, body, onClose: () => res(picked), actions: [{ label: t('common.cancel') }, ...choices.map(c => ({ label: c.label, cls: c.cls, onclick: () => { picked = c.key; } }))] });
  m.el.classList.add('dialog');
});

/** 글 한 줄(area 면 여러 줄) 받기. 취소하면 null */
export const promptBox = (title: string, value = '', { area = false, placeholder = '' }: { area?: boolean; placeholder?: string } = {}) => new Promise<string | null>(res => {
  let done = false, el: HTMLInputElement | HTMLTextAreaElement | null = null;
  const ok = () => { done = true; res(el ? el.value : value); };
  const m: ModalHandle = openModal({
    title, onClose: () => { if (!done) res(null); }, actions: [{ label: t('common.cancel') }, { label: t('common.ok'), cls: 'primary', onclick: ok }],
    body: area
      ? <textarea className="inp" defaultValue={value} placeholder={placeholder} rows={6} ref={x => { el = x; }} />
      : <input className="inp" defaultValue={value} placeholder={placeholder} ref={x => { el = x; }} onKeyDown={e => { if (e.key === 'Enter') { ok(); m.close(); } }} />,
  });
  m.el.classList.add('dialog');
});
