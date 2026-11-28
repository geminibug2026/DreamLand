// 실리태번 창(Popup · callGenericPopup · callPopup)과 알림(toastr)을 앱의 창 · 알림으로
import { modal } from '../ui/dom';
import { toast } from '../ui';

type Obj = Record<string, unknown>;
export const POPUP_TYPE = { TEXT: 1, CONFIRM: 2, INPUT: 3, DISPLAY: 4, CROP: 5 } as const;
export const POPUP_RESULT = { AFFIRMATIVE: 1, NEGATIVE: 0, CANCELLED: null, CUSTOM1: 1001, CUSTOM2: 1002, CUSTOM3: 1003, CUSTOM4: 1004, CUSTOM5: 1005, CUSTOM6: 1006, CUSTOM7: 1007, CUSTOM8: 1008, CUSTOM9: 1009 } as const;
interface PopupOpts { okButton?: string | boolean; cancelButton?: string | boolean; rows?: number; wide?: boolean; wider?: boolean; large?: boolean; customButtons?: ({ text: string; result?: number; classes?: string[] | string; action?: () => void; appendAtEnd?: boolean } | string)[]; customInputs?: { id: string; label: string; type?: string; defaultState?: boolean | string; tooltip?: string }[]; onClosing?: (p: Popup) => unknown; onClose?: (p: Popup) => unknown; defaultResult?: number; leftAlign?: boolean; animation?: string; allowVerticalScrolling?: boolean; transparent?: boolean }

/** 창에 넣을 본문: 글(HTML) · DOM · jQuery 덩이 */
function bodyOf(content: unknown): HTMLElement {
  const box = document.createElement('div'); box.className = 'dl-st-popup';
  if (content == null) return box;
  if (typeof content === 'string') box.innerHTML = content;
  else if (content instanceof Node) box.append(content);
  else if (typeof (content as { toArray?: unknown }).toArray === 'function') for (const n of (content as { toArray(): Node[] }).toArray()) box.append(n);
  else box.textContent = String(content);
  return box;
}

export class Popup {
  static util = { popups: [] as Popup[], isPopupOpen: () => Popup.util.popups.length > 0, lastResult: null as Obj | null };
  dlg: HTMLElement; content: HTMLElement; mainInput: HTMLInputElement | HTMLTextAreaElement | null = null; result: number | null = null; value: unknown = undefined; inputResults = new Map<string, boolean | string>();
  private resolve: ((v: unknown) => void) | null = null; private handle: { close(): void } | null = null; private done = false;
  constructor(public contentIn: unknown, public type: number = POPUP_TYPE.TEXT, public inputValue: string | unknown = '', public opts: PopupOpts = {}) {
    this.content = bodyOf(contentIn); this.dlg = document.createElement('div'); this.dlg.className = 'popup dl-st-dlg'; this.dlg.append(this.content);
    if (type === POPUP_TYPE.INPUT) {
      const rows = opts.rows || 1, inp = rows > 1 ? document.createElement('textarea') : document.createElement('input');
      inp.className = 'inp text_pole popup-input'; if (inp instanceof HTMLTextAreaElement) inp.rows = rows; inp.value = String(inputValue ?? '');
      inp.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter' && !(inp instanceof HTMLTextAreaElement)) { e.preventDefault(); void this.complete(POPUP_RESULT.AFFIRMATIVE); } });
      this.dlg.append(inp); this.mainInput = inp;
    }
    for (const c of opts.customInputs || []) {
      const lab = document.createElement('label'); lab.className = 'checkbox_label'; const cb = document.createElement('input'); cb.type = c.type === 'text' ? 'text' : 'checkbox'; cb.id = c.id;
      if (cb.type === 'checkbox') cb.checked = !!c.defaultState; else cb.value = String(c.defaultState ?? '');
      lab.append(cb, document.createTextNode(' ' + c.label)); if (c.tooltip) lab.title = c.tooltip; this.dlg.append(lab);
    }
  }
  /** 창을 띄우고 닫힐 때 결과를 돌려준다 (입력 창이면 쓴 글 · 아니면 POPUP_RESULT) */
  show(): Promise<unknown> {
    Popup.util.popups.push(this);
    const ok = this.opts.okButton, no = this.opts.cancelButton, t = this.type, actions: { label: string; cls?: string; onclick: () => unknown }[] = [];
    const label = (v: unknown, def: string) => typeof v === 'string' ? v : def;
    for (const b of this.opts.customButtons || []) { const x = typeof b === 'string' ? { text: b, result: POPUP_RESULT.CUSTOM1 } : b; actions.push({ label: x.text, onclick: () => { x.action?.(); if (x.result != null) void this.complete(x.result); return false; } }); }
    if (t !== POPUP_TYPE.DISPLAY) {
      if ((t === POPUP_TYPE.CONFIRM || t === POPUP_TYPE.INPUT || no) && no !== false) actions.push({ label: label(no, t === POPUP_TYPE.CONFIRM ? 'No' : 'Cancel'), onclick: () => { void this.complete(POPUP_RESULT.NEGATIVE); return false; } });
      if (ok !== false) actions.push({ label: label(ok, t === POPUP_TYPE.CONFIRM ? 'Yes' : t === POPUP_TYPE.INPUT ? 'Save' : 'OK'), cls: 'primary', onclick: () => { void this.complete(POPUP_RESULT.AFFIRMATIVE); return false; } });
    }
    return new Promise(res => {
      this.resolve = res;
      this.handle = modal({ title: '', body: this.dlg, actions, wide: !!(this.opts.wide || this.opts.wider || this.opts.large), onClose: () => { if (!this.done) void this.complete(POPUP_RESULT.CANCELLED, true); } });
      setTimeout(() => (this.mainInput as HTMLElement | null)?.focus(), 30);
    });
  }
  async complete(result: number | null, closed = false) {
    if (this.done) return;
    this.result = result;
    this.value = this.type === POPUP_TYPE.INPUT ? (result === POPUP_RESULT.AFFIRMATIVE ? this.mainInput?.value ?? '' : result === POPUP_RESULT.NEGATIVE ? false : null) : result;
    for (const c of this.opts.customInputs || []) { const el = this.dlg.querySelector<HTMLInputElement>('#' + CSS.escape(c.id)); if (el) this.inputResults.set(c.id, el.type === 'checkbox' ? el.checked : el.value); }
    if (!closed && this.opts.onClosing && (await this.opts.onClosing(this)) === false) return;
    this.done = true; Popup.util.popups = Popup.util.popups.filter(p => p !== this);
    if (!closed) this.handle?.close();
    try { await this.opts.onClose?.(this); } catch (e) { console.warn(e); }
    this.resolve?.(this.value);
  }
  completeAffirmative() { return this.complete(POPUP_RESULT.AFFIRMATIVE); }
  completeNegative() { return this.complete(POPUP_RESULT.NEGATIVE); }
  completeCancelled() { return this.complete(POPUP_RESULT.CANCELLED); }
  static show = {
    input: (header: string, text = '', def = '', o: PopupOpts = {}) => new Popup(`${header ? `<h3>${header}</h3>` : ''}${text}`, POPUP_TYPE.INPUT, def, o).show(),
    confirm: (header: string, text = '', o: PopupOpts = {}) => new Popup(`${header ? `<h3>${header}</h3>` : ''}${text}`, POPUP_TYPE.CONFIRM, '', o).show(),
    text: (header: string, text = '', o: PopupOpts = {}) => new Popup(`${header ? `<h3>${header}</h3>` : ''}${text}`, POPUP_TYPE.TEXT, '', o).show(),
  };
}
export const PopupUtils = { BuildTextWithHeader: (header: string, text: string) => `${header ? `<h3>${header}</h3>` : ''}${text || ''}` };
export const callGenericPopup = (content: unknown, type: number = POPUP_TYPE.TEXT, inputValue = '', opts: PopupOpts = {}) => new Popup(content, type, inputValue, opts).show();
/** 옛 callPopup(text, 'text'|'confirm'|'input'|…): 예 → true · 입력 창 → 쓴 글 */
export async function callPopup(text: unknown, type = 'text', inputValue = '', o: { okButton?: string; rows?: number; wide?: boolean; large?: boolean } = {}) {
  const t = type === 'confirm' || type === 'delete_extension' || type === 'del_chat' || type === 'del_group' || type === 'del_ch' ? POPUP_TYPE.CONFIRM : type === 'input' ? POPUP_TYPE.INPUT : POPUP_TYPE.TEXT;
  const r = await new Popup(text, t, inputValue, { okButton: o.okButton, rows: o.rows, wide: o.wide, large: o.large }).show();
  return t === POPUP_TYPE.INPUT ? r : r === POPUP_RESULT.AFFIRMATIVE;
}

// ── toastr: 앱 알림으로 (제목이 있으면 앞에 붙인다) ──
const strip = (s: unknown) => { const d = document.createElement('div'); d.innerHTML = String(s ?? ''); return (d.textContent || '').trim(); };
const shout = (kind: string) => (msg?: unknown, title?: unknown) => { const text = [strip(title), strip(msg)].filter(Boolean).join(' — '); if (text) toast(text, kind); const el = document.createElement('div'); return Object.assign(el, { length: 1 }); };
export const toastr = { info: shout(''), success: shout('ok'), warning: shout(''), error: shout('err'), clear() { }, remove() { }, subscribe() { }, options: {} as Obj, version: 'dl' };
