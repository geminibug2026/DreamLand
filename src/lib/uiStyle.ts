// 포인트-앤-클릭 시각 UI 스타일 편집기 런타임 적용기 (부팅 코드에 가볍게 얹힌다)
import { S, on } from './core';

export interface UiRule {
  selector: string;
  label?: string;
  props: Record<string, string>;
}
export interface UiStylePreset {
  id: string;
  name: string;
  rules: UiRule[];
  updatedAt: number;
}
export interface UiStyleStore {
  enabled?: boolean;
  rules: UiRule[];
  presets: UiStylePreset[];
  activePreset?: string;
}

const STYLE_ID = 'dl-uistyle-tag';

export function getUiStyleStore(): UiStyleStore {
  const s = (S.settings as { uiStyle?: UiStyleStore }).uiStyle;
  if (s && Array.isArray(s.rules)) {
    if (!Array.isArray(s.presets)) s.presets = [];
    return s;
  }
  const fresh: UiStyleStore = { enabled: true, rules: [], presets: [] };
  (S.settings as { uiStyle?: UiStyleStore }).uiStyle = fresh;
  return fresh;
}

export function compileUiCss(rules: UiRule[]): string {
  const clean = (s: string) => s.replace(/[{}<>]/g, '').trim();
  return rules
    .filter(r => r.selector && r.props && Object.keys(r.props).length > 0)
    .map(r => {
      const sel = clean(r.selector);
      if (!sel) return '';
      const body = Object.entries(r.props)
        .map(([k, v]) => [clean(k), clean(String(v || ''))] as const)
        .filter(([k, v]) => k && v)
        .map(([k, v]) => `  ${k}: ${v} !important;`)
        .join('\n');
      return body ? `${sel} {\n${body}\n}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

let lastCss: string | null = null;
export function applyUiStyles() {
  if (typeof document === 'undefined') return;
  const st = getUiStyleStore();
  let tag = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (st.enabled === false || !st.rules.length) {
    lastCss = null;
    tag?.remove();
    return;
  }
  const css = compileUiCss(st.rules);
  if (tag && lastCss === css) return;
  if (!tag) {
    tag = document.createElement('style');
    tag.id = STYLE_ID;
    document.head.append(tag);
  }
  lastCss = css;
  tag.textContent = css;
}

let wired = false;
export function initUiStyles() {
  applyUiStyles();
  if (wired) return;
  wired = true;
  on('settings', p => { if (!p || typeof p !== 'object' || 'uiStyle' in p || Object.keys(p).length === 0) applyUiStyles(); });
}
