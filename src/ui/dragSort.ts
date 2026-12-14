// 손잡이를 잡고 끌어서 목록 순서 바꾸기 (마우스 · 터치 모두 포인터 이벤트로)
import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * listEl 바로 아래 자식들이 줄이다. 손잡이(handle)를 누른 채 위아래로 끌면 onMove(원래 자리, 새 자리) 를 부른다.
 * 돌려주는 함수를 부르면 뗀다.
 */
export function dragSort(listEl: HTMLElement, onMove: (from: number, to: number) => void, handle = '.grip'): () => void {
  const down = (e: PointerEvent) => {
    const hd = e.target instanceof Element ? e.target.closest<HTMLElement>(handle) : null; if (!hd || !listEl.contains(hd) || e.button > 0) return;
    const rows = [...listEl.children] as HTMLElement[], row = rows.find(r => r.contains(hd)), from = row ? rows.indexOf(row) : -1; if (!row || from < 0 || rows.length < 2) return;
    e.preventDefault();
    const box = rows.map(r => r.getBoundingClientRect()), me = box[from], step = me.height + (box[1].top - box[0].bottom);
    let scroller = listEl.parentElement; while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    const scroll0 = scroller ? scroller.scrollTop : 0, startY = e.clientY; let lastY = startY, to = from, raf = 0;
    const place = () => {
      const dy = lastY - startY + ((scroller ? scroller.scrollTop : 0) - scroll0), mid = me.top + me.height / 2 + dy; let n = from;
      row.style.transform = `translateY(${dy}px)`;
      rows.forEach((r, i) => { if (i === from) return; const c = box[i].top + box[i].height / 2, dn = i > from && mid > c, up = i < from && mid < c; n += dn ? 1 : up ? -1 : 0; r.style.transform = dn ? `translateY(${-step}px)` : up ? `translateY(${step}px)` : ''; });
      to = n;
    };
    const tick = () => {   // 가장자리 가까이 끌면 목록이 따라 움직인다
      raf = 0; if (!scroller) return; const b = scroller.getBoundingClientRect(), edge = 56;
      const v = lastY < b.top + edge ? -Math.ceil((b.top + edge - lastY) / 5) : lastY > b.bottom - edge ? Math.ceil((lastY - (b.bottom - edge)) / 5) : 0;
      if (!v) return; const was = scroller.scrollTop; scroller.scrollTop += Math.max(-18, Math.min(18, v)); if (scroller.scrollTop !== was) { place(); raf = requestAnimationFrame(tick); }
    };
    const move = (ev: PointerEvent) => { lastY = ev.clientY; place(); if (!raf) raf = requestAnimationFrame(tick); };
    const end = (ev: PointerEvent) => {
      hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', end); hd.removeEventListener('pointercancel', end); cancelAnimationFrame(raf);
      listEl.classList.remove('sorting'); rows.forEach(r => { r.style.transform = ''; r.classList.remove('dragging'); });
      if (ev.type === 'pointerup' && to !== from) onMove(from, to);
    };
    try { hd.setPointerCapture(e.pointerId); } catch { /* 잡지 못해도 끌 수는 있다 */ }
    listEl.classList.add('sorting'); row.classList.add('dragging');
    hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
  };
  listEl.addEventListener('pointerdown', down);
  return () => listEl.removeEventListener('pointerdown', down);
}

/** 목록 요소의 ref 로 넘기면 끌어서 정렬이 붙는다: const ref = useDragSort((from, to) => …); <div ref={ref}>… */
export function useDragSort<E extends HTMLElement = HTMLDivElement>(onMove: (from: number, to: number) => void, handle = '.grip') {
  const fn = useRef(onMove);
  useLayoutEffect(() => { fn.current = onMove; });
  return useCallback((el: E | null) => { if (el) return dragSort(el, (a, b) => fn.current(a, b), handle); }, [handle]);
}

/**
 * 꾹 눌러 끌기: listEl 바로 아래 자식(줄 · 탭)을 delay ms 동안 누르고 있으면 들려서 axis 방향으로 끌 수 있다.
 * 누르는 동안 손가락이 먼저 움직이면 평소처럼 스크롤한다. handle 을 주면 그 안을 눌렀을 때만 (글상자 · 단추 안은 늘 제외)
 */
export function longPressSort(listEl: HTMLElement, onMove: (from: number, to: number) => void, { axis = 'y', delay = 450, handle = '' }: { axis?: 'x' | 'y'; delay?: number; handle?: string } = {}): () => void {
  let pending = 0, drag: null | { row: HTMLElement; rows: HTMLElement[]; box: DOMRect[]; from: number; to: number; start: number; id: number } = null, sx = 0, sy = 0;
  const pos = (e: { clientX: number; clientY: number }) => axis === 'x' ? e.clientX : e.clientY;
  const cancel = () => { clearTimeout(pending); pending = 0; };
  const place = (p: number) => {
    if (!drag) return; const { row, rows, box, from } = drag, me = box[from], lo = axis === 'x' ? 'left' : 'top', size = axis === 'x' ? 'width' : 'height';
    const d = p - drag.start, mid = me[lo] + me[size] / 2 + d, step = rows.length > 1 ? Math.abs(box[1][lo] - box[0][lo]) : me[size], tr = (v: number) => v ? `translate${axis.toUpperCase()}(${v}px)` : ''; let n = from;
    row.style.transform = tr(d);
    rows.forEach((r, i) => { if (i === from) return; const c = box[i][lo] + box[i][size] / 2, fw = i > from && mid > c, bk = i < from && mid < c; n += fw ? 1 : bk ? -1 : 0; r.style.transform = tr(fw ? -step : bk ? step : 0); });
    drag.to = n;
  };
  const finish = (ok: boolean) => {
    cancel(); if (!drag) return; const { rows, from, to } = drag; drag = null; unlock();
    listEl.classList.remove('sorting'); rows.forEach(r => { r.style.transform = ''; r.classList.remove('dragging'); });
    // 끈 뒤에 따라오는 누르기(탭 열기 · 접기)는 먹는다
    const eat = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); }; listEl.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => listEl.removeEventListener('click', eat, { capture: true }), 400);
    if (ok && to !== from) onMove(from, to);
  };
  const down = (e: PointerEvent) => {
    if (e.button > 0 || drag) return; const tg = e.target instanceof Element ? e.target : null; if (!tg || tg.closest('input, textarea, select, [contenteditable]')) return;
    if (handle && !tg.closest(handle)) return;
    const rows = [...listEl.children] as HTMLElement[], row = rows.find(r => r.contains(tg)); if (!row || rows.length < 2) return;
    sx = e.clientX; sy = e.clientY; cancel();
    pending = window.setTimeout(() => {
      pending = 0; const from = rows.indexOf(row); drag = { row, rows, box: rows.map(r => r.getBoundingClientRect()), from, to: from, start: pos(e), id: e.pointerId };
      listEl.classList.add('sorting'); row.classList.add('dragging'); navigator.vibrate?.(15); lock();
    }, delay);
  };
  const move = (e: PointerEvent) => {
    if (pending && Math.hypot(e.clientX - sx, e.clientY - sy) > 6) cancel();   // 먼저 움직였으면 스크롤
    if (drag && e.pointerId === drag.id) { e.preventDefault(); place(pos(e)); }
  };
  const up = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) finish(e.type === 'pointerup'); else cancel(); };
  // 들고 있는 동안만 화면을 묶는다. 늘 붙어 있는 touchmove(passive:false) 는 손가락이 움직일 때마다 스크롤이 메인 스레드 대답을 기다리게 해서, 폰이 바쁘면 찔끔찔끔 밀린다
  let locked: HTMLElement[] = [];
  const lock = () => { for (let el: HTMLElement | null = listEl; el; el = el.parentElement) { const o = getComputedStyle(el).overflowY; if (o === 'auto' || o === 'scroll') { el.dataset.dsOv = el.style.overflowY; el.style.overflowY = 'hidden'; locked.push(el); } } listEl.addEventListener('touchmove', touch, { passive: false }); };
  const unlock = () => { for (const el of locked) { el.style.overflowY = el.dataset.dsOv || ''; delete el.dataset.dsOv; } locked = []; listEl.removeEventListener('touchmove', touch); };
  const touch = (e: TouchEvent) => { if (drag && e.cancelable) e.preventDefault(); };
  const ctx = (e: Event) => { if (pending || drag) e.preventDefault(); };
  listEl.addEventListener('pointerdown', down); window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  const scrolled = () => { if (pending) cancel(); };   // 기다리는 동안 화면이 조금이라도 밀렸으면(스크롤 시작) 끌기로 들어가지 않는다
  listEl.addEventListener('contextmenu', ctx); window.addEventListener('scroll', scrolled, { capture: true, passive: true });
  return () => { cancel(); unlock(); listEl.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); listEl.removeEventListener('touchmove', touch); listEl.removeEventListener('contextmenu', ctx); window.removeEventListener('scroll', scrolled, { capture: true }); };
}

/** ref 로 넘기면 꾹 눌러 끌기가 붙는다 */
export function useLongPressSort<E extends HTMLElement = HTMLDivElement>(onMove: (from: number, to: number) => void, opts: { axis?: 'x' | 'y'; delay?: number; handle?: string } = {}) {
  const fn = useRef(onMove), { axis, delay, handle } = opts;
  useLayoutEffect(() => { fn.current = onMove; });
  return useCallback((el: E | null) => { if (el) return longPressSort(el, (a, b) => fn.current(a, b), { axis, delay, handle }); }, [axis, delay, handle]);
}
