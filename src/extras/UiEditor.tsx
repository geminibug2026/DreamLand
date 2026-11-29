// 비주얼 UI 편집기 (드림랜드 사각 에디토리얼 인스펙터 · 한글 대상 빠른 선택 + 화면 클릭 지정 · 30개 프리셋 · 되돌리기)
import { useEffect, useRef, useState } from 'react';
import { Btn, Icon, mountInto } from '../kit';
import { promptBox, toast } from '../ui';
import { S } from '../lib/core';
import { applyUiStyles, compileUiCss, getUiStyleStore, type UiRule } from '../lib/uiStyle';
import { t } from '../i18n';

function saveUiStyleStore() {
  applyUiStyles();
  S.set({});
}

function buildScopeOptions(el: Element): { label: string; selector: string }[] {
  const out: { label: string; selector: string }[] = [];
  const seen = new Set<string>();
  const add = (label: string, selector: string) => { if (selector && !seen.has(selector)) { seen.add(selector); out.push({ label, selector }); } };
  const cls = [...el.classList].filter(c => c && !c.startsWith('uied-') && !/^(on|active|open|hover)$/.test(c));
  const tag = el.tagName.toLowerCase();
  if (el.id && !/^:r/.test(el.id)) add(`#${el.id}`, `#${CSS.escape(el.id)}`);
  if (cls[0]) add(`.${cls[0]}`, `.${CSS.escape(cls[0])}`);
  if (cls.length >= 2) add(`${tag}.${cls[0]}.${cls[1]}`, `${tag}.${cls.slice(0, 2).map(c => CSS.escape(c)).join('.')}`);
  add(tag, tag);
  return out;
}

const QUICK_TARGETS: [string, string][] = [
  ['body', 'uiEditor.target.bg'],
  ['.card, .mm-sec', 'uiEditor.target.card'],
  ['article.msg.ai .msg-body', 'uiEditor.target.aiBubble'],
  ['article.msg.user .msg-body', 'uiEditor.target.userBubble'],
  ['.composer', 'uiEditor.target.composer'],
  ['#rail', 'uiEditor.target.rail'],
];

const SHADOW_OPTS: [string, string][] = [
  ['', 'common.none'],
  ['0 2px 10px rgba(0,0,0,.08)', 'uiEditor.shadowSoft'],
  ['0 8px 24px rgba(0,0,0,.16)', 'uiEditor.shadowMed'],
  ['0 16px 40px rgba(0,0,0,.28)', 'uiEditor.shadowDeep'],
];

let unmountHost: (() => void) | null = null;
let hostEl: HTMLElement | null = null;

export function closeUiEditor() {
  unmountHost?.();
  unmountHost = null;
  hostEl?.remove();
  hostEl = null;
  document.querySelectorAll('.uied-hl').forEach(el => el.classList.remove('uied-hl'));
}

function EditorBar() {
  const [, bump] = useState(0);
  const redraw = () => bump(n => n + 1);
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState('.card, .mm-sec');
  const [scopes, setScopes] = useState<{ label: string; selector: string }[]>([]);
  const [tab, setTab] = useState<'edit' | 'presets'>('edit');
  const [undo, setUndo] = useState<UiRule[][]>([]);
  const lastSnap = useRef<{ key: string; at: number }>({ key: '', at: 0 });

  const store = getUiStyleStore();
  const rule = store.rules.find(r => r.selector === sel);
  const props = rule?.props || {};

  useEffect(() => {
    if (!picking) {
      document.querySelectorAll('.uied-hl').forEach(el => el.classList.remove('uied-hl'));
      return;
    }
    let lastHl: Element | null = null;
    const clearHl = () => { lastHl?.classList.remove('uied-hl'); lastHl = null; };
    const onMove = (e: MouseEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el.closest('.uied-bar')) return clearHl();
      if (el !== lastHl) { clearHl(); el.classList.add('uied-hl'); lastHl = el; }
    };
    const onClick = (e: MouseEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el.closest('.uied-bar')) return;
      e.preventDefault();
      e.stopPropagation();
      clearHl();
      const opts = buildScopeOptions(el);
      setScopes(opts);
      setSel(opts[0]?.selector || el.tagName.toLowerCase());
      setPicking(false);
      setTab('edit');
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicking(false); };
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onClick, true);
    addEventListener('keydown', onKey);
    return () => {
      clearHl();
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('click', onClick, true);
      removeEventListener('keydown', onKey);
    };
  }, [picking]);

  const commitRules = (next: UiRule[], snapKey = '') => {
    const now = Date.now();
    if (!snapKey || lastSnap.current.key !== snapKey || now - lastSnap.current.at > 450) {
      setUndo(u => [...u.slice(-19), store.rules.map(r => ({ selector: r.selector, props: { ...r.props } }))]);
    }
    lastSnap.current = { key: snapKey, at: now };
    store.rules = next.filter(r => Object.keys(r.props).length > 0);
    saveUiStyleStore();
    redraw();
  };

  const setProp = (prop: string, value: string) => {
    const next = store.rules.map(r => ({ selector: r.selector, props: { ...r.props } }));
    let target = next.find(r => r.selector === sel);
    if (!target) { target = { selector: sel, props: {} }; next.push(target); }
    if (!value.trim()) delete target.props[prop];
    else target.props[prop] = value.trim();
    commitRules(next, `${sel}::${prop}`);
  };

  const doUndo = () => {
    if (!undo.length) return;
    const prev = undo[undo.length - 1];
    setUndo(u => u.slice(0, -1));
    store.rules = prev;
    saveUiStyleStore();
    redraw();
  };

  const savePreset = async () => {
    if (store.presets.length >= 30) return toast(t('uiEditor.presetMax'), 'err');
    const name = await promptBox(t('uiEditor.presetAsk'), '');
    if (!name?.trim()) return;
    store.presets.unshift({ id: String(Date.now()), name: name.trim().slice(0, 32), rules: store.rules.map(r => ({ selector: r.selector, props: { ...r.props } })), updatedAt: Date.now() });
    saveUiStyleStore();
    toast(t('uiEditor.presetSaved'), 'ok');
    redraw();
  };

  const radNum = parseInt(props['border-radius'] || '0', 10) || 0;
  const opNum = Math.round((props['opacity'] ? parseFloat(props['opacity']) : 1) * 100);
  const blurNum = parseInt((props['backdrop-filter'] || '').match(/\d+/)?.[0] || '0', 10) || 0;
  const curShadow = props['box-shadow'] || '';

  return <aside className="uied-bar" role="dialog" aria-label={t('uiEditor.title')}>
    <header className="uied-head">
      <div className="uied-head-top">
        <b><i className="uied-dia" /><span>{t('uiEditor.title')}</span></b>
        <div className="uied-head-right">
          <button type="button" className="btn ghost uied-undo" disabled={!undo.length} onClick={doUndo} title={t('uiEditor.undo')}><Icon name="refresh" size={13} /><span>{t('uiEditor.undo')}</span></button>
          <button type="button" className="ibtn tiny" title={t('common.close')} onClick={closeUiEditor}><Icon name="x" size={15} /></button>
        </div>
      </div>
      <div className="uied-tabs">
        <button type="button" className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')}>{t('uiEditor.editTab')}</button>
        <button type="button" className={tab === 'presets' ? 'on' : ''} onClick={() => setTab('presets')}>{t('uiEditor.presetsTab', { n: store.presets.length })}</button>
        <button type="button" className={`uied-pick${picking ? ' on' : ''}`} onClick={() => setPicking(p => !p)}>
          <Icon name="search" size={13} /><span>{picking ? t('uiEditor.picking') : t('uiEditor.pickBtn')}</span>
        </button>
      </div>
    </header>

    {tab === 'edit' ? <div className="uied-body">
      {/* 한글 빠른 대상 선택 */}
      <div className="uied-sec">
        <span className="uied-lbl">{t('uiEditor.quickTargets')}</span>
        <div className="uied-targets">
          {QUICK_TARGETS.map(([s, lk]) => <button key={s} type="button" className={sel === s ? 'on' : ''} onClick={() => { setSel(s); setScopes([]); }}>{t(lk)}</button>)}
        </div>
        {scopes.length ? <div className="uied-scopes">
          {scopes.map(s => <button key={s.selector} type="button" className={sel === s.selector ? 'on' : ''} onClick={() => setSel(s.selector)}>{s.label}</button>)}
        </div> : null}
      </div>

      {/* 색상 3종 */}
      <div className="uied-sec">
        <span className="uied-lbl">{t('uiEditor.colors')}</span>
        <div className="uied-colors">
          {([['background-color', t('uiEditor.prop.bg')], ['color', t('uiEditor.prop.text')], ['border-color', t('uiEditor.prop.border')]] as const).map(([k, lbl]) => {
            const val = props[k] || '';
            return <div key={k} className="uied-citem">
              <label className="uied-cswatch">
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(val) ? val : '#ffffff'} onChange={e => setProp(k, e.target.value)} />
                <span style={val ? { background: val } : undefined} />
              </label>
              <div>
                <b>{lbl}</b>
                <small>{val || 'auto'}</small>
              </div>
              {val ? <button type="button" className="uied-clr" title={t('common.reset')} onClick={() => setProp(k, '')}>×</button> : null}
            </div>;
          })}
        </div>
      </div>

      {/* 수치 슬라이더 3종 */}
      <div className="uied-sec">
        <div className="uied-slider">
          <div><span>{t('uiEditor.prop.radius')}</span><b>{props['border-radius'] || '—'}</b></div>
          <input type="range" min={0} max={24} value={radNum} onChange={e => setProp('border-radius', `${e.target.value}px`)} />
        </div>
        <div className="uied-slider">
          <div><span>{t('uiEditor.prop.opacity')}</span><b>{`${opNum}%`}</b></div>
          <input type="range" min={20} max={100} value={opNum} onChange={e => setProp('opacity', String(Number(e.target.value) / 100))} />
        </div>
        <div className="uied-slider">
          <div><span>{t('uiEditor.prop.blur')}</span><b>{`${blurNum}px`}</b></div>
          <input type="range" min={0} max={24} value={blurNum} onChange={e => setProp('backdrop-filter', Number(e.target.value) ? `blur(${e.target.value}px)` : '')} />
        </div>
      </div>

      {/* 그림자 4단 사각 세그먼트 */}
      <div className="uied-sec">
        <span className="uied-lbl">{t('uiEditor.prop.shadow')}</span>
        <div className="uied-seg4">
          {SHADOW_OPTS.map(([v, lk]) => <button key={lk} type="button" className={curShadow === v ? 'on' : ''} onClick={() => setProp('box-shadow', v)}>{t(lk)}</button>)}
        </div>
      </div>

      {/* 고급: 직접 선택자 입력 */}
      <details className="uied-adv">
        <summary>{t('uiEditor.selector')}: <code>{sel}</code></summary>
        <input className="inp" value={sel} onChange={e => setSel(e.target.value)} spellCheck={false} />
      </details>

      <div className="uied-foot">
        <Btn label={t('uiEditor.savePreset')} ic="star" cls="primary" onClick={() => void savePreset()} />
        <Btn label={t('uiEditor.copyCss')} ic="copy" cls="ghost" onClick={() => { void navigator.clipboard?.writeText(compileUiCss(store.rules)); toast(t('uiEditor.cssCopied'), 'ok'); }} />
        <Btn label={t('uiEditor.clearSel')} cls="ghost" onClick={() => commitRules(store.rules.filter(r => r.selector !== sel))} />
        <Btn label={t('uiEditor.resetAll')} cls="ghost" onClick={() => commitRules([])} />
      </div>
    </div> : <div className="uied-body">
      <p className="hint" style={{ margin: 0 }}>{t('uiEditor.presetsHint')}</p>
      {store.presets.length ? <div className="uied-plist">
        {store.presets.map((p, idx) => <div key={p.id} className="uied-prow">
          <div><b>{p.name}</b><small>{t('uiEditor.ruleCount', { n: p.rules.length })}</small></div>
          <div className="row" style={{ gap: 6 }}>
            <Btn label={t('common.apply')} cls="primary" onClick={() => { commitRules(p.rules.map(r => ({ selector: r.selector, props: { ...r.props } }))); toast(t('uiEditor.presetApplied', { name: p.name }), 'ok'); }} />
            <Btn label={t('common.delete')} cls="ghost" onClick={() => { store.presets.splice(idx, 1); saveUiStyleStore(); redraw(); }} />
          </div>
        </div>)}
      </div> : <p className="hint">{t('uiEditor.presetsEmpty')}</p>}
    </div>}
  </aside>;
}

export function openUiEditor() {
  if (hostEl) return;
  applyUiStyles();
  hostEl = document.createElement('div');
  hostEl.className = 'uied-host';
  document.body.appendChild(hostEl);
  unmountHost = mountInto(hostEl, <EditorBar />);
}
