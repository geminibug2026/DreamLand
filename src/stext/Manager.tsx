// 확장 · 플러그인 화면의 「실리태번 확장」 칸: 받기(Git 주소 · zip) · 켜고 끄기 · 업데이트 · 지우기, 그리고 확장들이 그린 설정(#extensions_settings)
import { Fragment, useEffect, useRef, useState } from 'react';
import { Btn, Icon, useEvents } from '../kit';
import { S, emit, pickFiles, readDataURL } from '../lib/core';
import { Server } from '../lib/server';
import { confirmBox, menu, promptBox, toast } from '../ui';
import { t } from '../i18n';
import type { StExt } from './runtime';

const rt = () => import('./runtime');
const enabled = () => ((S.settings as unknown as { stExts?: Record<string, boolean> }).stExts || {});
const setEnabled = (name: string, on: boolean) => S.set({ stExts: { ...enabled(), [name]: on } });
const post = async (op: string, body: object) => { const r = await Server.post('stext/' + op, body); const j = await r.json().catch(() => ({})) as { error?: string; name?: string }; if (!r.ok) throw new Error(j.error || String(r.status)); return j; };

export function StExts() {
  const redraw = useEvents('stext:changed');
  const [items, setItems] = useState<StExt[] | null>(null), [busy, setBusy] = useState(''), [loadedNow, setLoadedNow] = useState(new Set<string>()), [status, setStatus] = useState(new Map<string, { ok: boolean; error?: string }>());
  const refresh = async () => { const r = await rt(); setItems(await r.list(true)); setStatus(new Map(r.status)); setLoadedNow(new Set((await r.list()).filter(x => r.isLoaded(x.name)).map(x => x.name))); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void refresh(); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void rt().then(r => { setStatus(new Map(r.status)); setLoadedNow(new Set((items || []).filter(x => r.isLoaded(x.name)).map(x => x.name))); }); }, [redraw]);
  const job = async (label: string, fn: () => Promise<unknown>) => { setBusy(label); try { await fn(); } catch (e) { toast((e as Error).message || String(e), 'err'); } finally { setBusy(''); await refresh(); } };
  const install = (at: HTMLElement) => menu(at, [
    { label: t('stext.installGit'), ic: 'plug', onclick: async () => { const u = await promptBox(t('stext.gitPrompt'), '', { placeholder: 'https://github.com/…/…' }); if (u?.trim()) await job(t('stext.installing'), async () => { const j = await post('install', { url: u.trim() }); toast(t('stext.installed', { name: j.name || '' }), 'ok'); }); } },
    { label: t('stext.installZip'), ic: 'import', onclick: async () => { const [f] = await pickFiles({ accept: '.zip' }); if (!f) return; await job(t('stext.installing'), async () => { const b64 = String(await readDataURL(f)).replace(/^data:[^,]*,/, ''); const j = await post('upload', { name: f.name, zip: b64 }); toast(t('stext.installed', { name: j.name || '' }), 'ok'); }); } },
  ]);
  const toggle = async (it: StExt, on: boolean) => {
    if (on && !(await confirmBox(t('stext.trust', { name: it.manifest?.display_name || it.name }), t('stext.trustOk'), true))) return;
    setEnabled(it.name, on);
    if (on) { const r = await rt(); await r.start(); await r.loadOne(it); emit('stext:changed'); }
    else if (loadedNow.has(it.name)) toast(t('stext.offReload'));
    await refresh();
  };
  const remove = async (it: StExt) => { if (!(await confirmBox(t('stext.deleteConfirm', { name: it.manifest?.display_name || it.name }), t('common.delete'), true))) return; setEnabled(it.name, false); await job(t('stext.deleting'), () => post('delete', { name: it.name })); };
  const update = (it: StExt) => job(t('stext.updating'), async () => { await post('update', { name: it.name }); toast(t('stext.updated'), 'ok'); });
  const on = enabled();
  return <div className="card">
    <div className="xr-head"><h3 className="form-sec">{t('stext.title')}</h3><Btn label={busy || t('stext.install')} ic="plus" cls="xr-hbtn" onClick={e => { if (!busy) install(e.currentTarget); }} /></div>
    <p className="hint">{t('stext.intro')}</p>
    <div className="xr-list">{items == null ? <p className="xr-empty">{t('stext.loading')}</p> : items.length ? items.map(it => {
      const m = it.manifest, st = status.get(it.name), title = m?.display_name || it.name, live = loadedNow.has(it.name);
      const meta = [m?.version && 'v' + m.version, m?.author, !m ? t('stext.noManifest') : on[it.name] ? (st?.ok === false ? null : live ? t('stext.running') : t('stext.willLoad')) : null].filter(Boolean) as string[];
      return <div className="xr" key={it.name}>
        <div className="xr-top"><span className="xr-ic" aria-hidden="true"><Icon name="grip" size={17} /></span>
          <div className="xr-tt"><b title={it.name}>{title}</b>{meta.length ? <small>{meta.map((b, i) => <Fragment key={i}>{i ? <i className="xr-dot" aria-hidden="true">·</i> : null}{b}</Fragment>)}</small> : null}</div>
          <label className="switch" title={t('stext.use')}><input type="checkbox" checked={!!on[it.name]} disabled={!m} aria-label={title} onChange={e => void toggle(it, e.target.checked)} /><i /></label></div>
        {st?.ok === false ? <p className="xr-desc err">{t('stext.loadError', { error: st.error || '' })}</p> : null}
        <div className="xr-acts">
          {it.source || it.git ? <button type="button" className="xr-act" disabled={!!busy} onClick={() => void update(it)}><Icon name="refresh" size={15} />{t('stext.update')}</button> : null}
          <button type="button" className="xr-act danger" disabled={!!busy} onClick={() => void remove(it)}><Icon name="trash" size={15} />{t('common.delete')}</button>
        </div>
      </div>;
    }) : <p className="xr-empty">{t('stext.empty')}</p>}</div>
    {loadedNow.size ? <SettingsHost /> : null}
  </div>;
}

/** 확장들이 그린 설정 칸: 실리태번의 확장 설정 자리(#extensions_settings · #extensions_settings2)를 이 화면에 잠시 옮겨 보여 준다 */
function SettingsHost() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let back: (() => void) | null = null;
    void rt().then(r => {
      const a = r.dom.settings, b = r.dom.settings2, host = box.current; if (!a || !b || !host) return;
      host.append(a, b); back = () => { r.dom.park?.prepend(a, b); };
    });
    return () => back?.();
  }, []);
  return <><h4 className="form-sec">{t('stext.settings')}</h4><div className="st-ext-settings" ref={box} /></>;
}
