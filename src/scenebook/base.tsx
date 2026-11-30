// 삽화 화면의 가장 작은 부품: 단추 두 가지 + 옛 화면에 React 올리기 — 메시지 속 삽화를 그릴 때도 쓰므로 켤 때 싣는다
// 창 · 작업실에서만 쓰는 칸 · 고르기 · 체크 · 글상자 · 접는 묶음 · 창 열기는 ./parts 에 둔다 (켤 때 싣지 않게)
import { useReducer, type MouseEvent, type ReactNode, type Ref } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Icon } from '../kit';

export const useBump = () => useReducer((x: number) => x + 1, 0)[1];

/** 옛 btn() 과 같은 단추 (disabled · hidden 을 쓸 수 있다) */
export function Btn({ label, ic, cls = '', title, disabled, onClick, innerRef }: { label?: string; ic?: string; cls?: string; title?: string; disabled?: boolean; onClick?: (e: MouseEvent<HTMLButtonElement>) => void; innerRef?: Ref<HTMLButtonElement> }) {
  return <button ref={innerRef} type="button" className={`btn ${cls}`.trim()} title={title ?? (label ? undefined : '')} disabled={disabled} onClick={onClick}>{ic && <Icon name={ic} />}{label && <span>{label}</span>}</button>;
}
export function IBtn({ ic, title, cls = '', disabled, hidden, onClick }: { ic: string; title: string; cls?: string; disabled?: boolean; hidden?: boolean; onClick?: (e: MouseEvent<HTMLButtonElement>) => void }) {
  return <button type="button" className={`ibtn ${cls}`.trim()} title={title} aria-label={title} disabled={disabled} hidden={hidden} onClick={onClick}><Icon name={ic} /></button>;
}

// ════════ 옛 창 · 옛 화면에 React 올리기 ════════
interface Live { el: HTMLElement; root: Root; seen: boolean; at: number }
let live: Live[] = [];
/** 화면에서 빠진 조각을 내린다 */
export function sweep() {
  const t = Date.now(), gone: Live[] = [];
  live = live.filter(x => { if (x.el.isConnected) { x.seen = true; return true; } if (x.seen || t - x.at > 60000) { gone.push(x); return false; } return true; });
  if (gone.length) setTimeout(() => { for (const x of gone) x.root.unmount(); });
}
/** 옛 코드가 가져다 붙일 요소에 React 조각을 올린다. 요소가 화면에서 빠지면 알아서 내린다. sync=false 면 렌더 블로킹 없이 비동기로 올린다 */
export function mountNode<T extends HTMLElement>(el: T, node: ReactNode, sync = true): T {
  sweep();
  const root = createRoot(el);
  if (sync) flushSync(() => root.render(node));
  else root.render(node);
  live.push({ el, root, seen: el.isConnected, at: Date.now() });
  return el;
}
export const make = (tag: string, cls = ''): HTMLElement => { const el = document.createElement(tag); if (cls) el.className = cls; return el; };
