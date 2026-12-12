// 삽화 정리 도구: 프리셋 창(검색 · ★ · 폴더 · 여러 개 고르기) · 프리셋에 반영 묻기 · 지시문 세트 · 휴대폰 선택창
import { useState, type ReactNode } from 'react';
import { Icon } from '../kit';
import { choiceBox, confirmBox, menu, openModal as uiModal, promptBox, toast } from '../ui';
import { Btn, Fld, IBtn, Sel, openModal, useBump } from './parts';
import { promptValues } from './dialogs';
import type { Preset, PresetFolder, PromptSet } from './types';
import * as IL from '../lib/illust';
import { configLine, guard, pickKeys } from './util';
import { Illust } from './illust';
import { t, tn } from '../i18n';

// ════════ 프리셋 ════════
const presets = (): Preset[] => Illust.cfg().presets || [];
const folders = (): PresetFolder[] => Illust.cfg().presetFolders || [];
const putPresets = (list: Preset[], extra: Record<string, unknown> = {}) => Illust.saveCfg({ presets: list, ...extra });

/** 프리셋 적용: 그림체를 얹고, 적용한 이름을 적어 둔다 (나중에 설정이 달라지면 반영할지 묻는다) */
export function applyPreset(p: Preset, after: () => void) {
  Illust.saveCfg({ ...pickKeys(p.config, IL.RENDER_KEYS), appliedPreset: p.name }, { reason: t('scenebook.studio.reason.beforePreset', { name: p.name }), force: true });
  toast(t('scenebook.studio.preset.applied', { name: p.name }), 'ok'); after();
}
/** 프리셋들을 폴더로 옮긴다 (folder '' = 폴더에서 빼기) */
function moveTo(names: string[], folder: string) {
  const fs = folders(), add = folder && !fs.some(f => f.name === folder) ? [...fs, { name: folder }] : fs;
  putPresets(presets().map(p => names.includes(p.name) ? { ...p, folder: folder || undefined } : p), { presetFolders: add });
}
/** 폴더 고르기 메뉴: 있는 폴더 · 새 폴더 · 폴더에서 빼기 */
function folderMenu(anchor: Element, names: string[], done: () => void) {
  if (!names.length) return toast(t('scenebook.org.pickFirst'));
  menu(anchor, [
    ...folders().map(f => ({ label: f.name, ic: 'folder', onclick: () => { moveTo(names, f.name); done(); } })),
    { label: t('scenebook.org.newFolder'), ic: 'plus', onclick: guard(async () => { const name = (await promptBox(t('scenebook.org.folderName'), ''))?.trim().slice(0, 40); if (!name) return; moveTo(names, name); done(); }) },
    '-', { label: t('scenebook.org.outFolder'), ic: 'minus', onclick: () => { moveTo(names, ''); done(); } }]);
}
function presetMenu(anchor: Element, p: Preset, done: () => void) {
  menu(anchor, [
    { label: t('scenebook.studio.preset.rename'), ic: 'edit', onclick: guard(async () => { const name = (await promptBox(t('scenebook.studio.preset.rename'), p.name))?.trim(); if (!name || name === p.name) return; if (presets().some(x => x.name === name)) throw new Error(t('scenebook.studio.preset.dup')); const c = Illust.cfg(); putPresets(presets().map(x => x.name === p.name ? { ...x, name } : x), c.appliedPreset === p.name ? { appliedPreset: name } : {}); done(); }) },
    { label: t('scenebook.studio.preset.overwrite'), ic: 'import', onclick: guard(async () => { if (!(await confirmBox(t('scenebook.studio.preset.overwriteAsk', { name: p.name }), t('scenebook.studio.preset.overwriteOk')))) return; overwrite(p.name); done(); }) },
    '-',
    { label: t('scenebook.studio.preset.delete'), ic: 'trash', danger: true, onclick: guard(async () => { if (!(await confirmBox(t('scenebook.studio.preset.deleteAsk', { name: p.name }), t('scenebook.delete'), true))) return; putPresets(presets().filter(x => x.name !== p.name)); done(); }) }]);
}
/** 프리셋을 지금 설정으로 덮어쓴다 (폴더 · ★ 는 그대로) */
function overwrite(name: string) {
  putPresets(presets().map(x => x.name === name ? { ...x, config: pickKeys(Illust.cfg(), IL.RENDER_KEYS) as Preset['config'] } : x), { appliedPreset: name });
  toast(t('scenebook.studio.preset.overwritten', { name }), 'ok');
}
function folderRowMenu(anchor: Element, f: PresetFolder, done: () => void) {
  menu(anchor, [
    { label: t('scenebook.studio.preset.rename'), ic: 'edit', onclick: guard(async () => { const name = (await promptBox(t('scenebook.org.folderName'), f.name))?.trim().slice(0, 40); if (!name || name === f.name) return; if (folders().some(x => x.name === name)) throw new Error(t('scenebook.org.folderDup'));
      putPresets(presets().map(p => p.folder === f.name ? { ...p, folder: name } : p), { presetFolders: folders().map(x => x.name === f.name ? { ...x, name } : x) }); done(); }) },
    { label: t('scenebook.org.unfold'), ic: 'minus', onclick: () => { putPresets(presets().map(p => p.folder === f.name ? { ...p, folder: undefined } : p), { presetFolders: folders().filter(x => x.name !== f.name) }); done(); } }]);
}

/** 프리셋 목록. full 이 아니면 ★ 프리셋 · ★ 폴더 · 적용 중인 것만 (★ 가 하나도 없으면 모두) 보이고, 검색하면 전체에서 찾는다 */
export function PresetBrowser({ full = false, startPick = false, after }: { full?: boolean; startPick?: boolean; after: () => void }) {
  const bump = useBump(), [q, setQ] = useState(''), [pick, setPick] = useState<Set<string> | null>(startPick ? new Set() : null);
  const done = () => { bump(); after(); }, active = Illust.activePreset()?.name || '';
  const all = presets(), fs = folders(), k = q.trim().toLowerCase();
  const anyFav = all.some(p => p.fav) || fs.some(f => f.fav), favFolder = new Set(fs.filter(f => f.fav).map(f => f.name));
  const hit = (p: Preset) => k ? `${p.name} ${p.config?.style || ''} ${p.config?.negative || ''}`.toLowerCase().includes(k) : full || !anyFav || p.fav || p.name === active || favFolder.has(p.folder || '');
  const shown = all.filter(hit), toggle = (name: string) => { if (!pick) return; const s = new Set(pick); if (s.has(name)) s.delete(name); else s.add(name); setPick(s); };
  const row = (p: Preset) => <div className={'sb-prow' + (p.name === active ? ' on' : '') + (pick?.has(p.name) ? ' picked' : '')} key={p.name} onClick={pick ? () => toggle(p.name) : undefined}>
    {pick ? <span className={'sb-tick' + (pick.has(p.name) ? ' on' : '')} aria-hidden="true">{pick.has(p.name) ? <Icon name="check" size={14} /> : null}</span>
      : <button type="button" className={'sb-star' + (p.fav ? ' on' : '')} title={t('scenebook.org.fav')} aria-pressed={!!p.fav} onClick={() => { putPresets(presets().map(x => x.name === p.name ? { ...x, fav: !x.fav } : x)); done(); }}><Icon name="star" size={16} /></button>}
    <b>{p.name}{p.name === active ? <em className="sb-badge">{t('scenebook.preset.active')}</em> : null}</b>
    <small>{configLine(p.config)}</small>
    {pick ? null : <div className="sb-prow-acts"><Btn label={p.name === active ? t('scenebook.preset.active') : t('scenebook.studio.apply')} cls="ghost" disabled={p.name === active} onClick={() => applyPreset(p, done)} />
      <IBtn ic="folder" title={t('scenebook.org.toFolder')} cls="tiny" onClick={e => folderMenu(e.currentTarget, [p.name], done)} /><IBtn ic="more" title={t('scenebook.more')} cls="tiny" onClick={e => presetMenu(e.currentTarget, p, done)} /></div>}
  </div>;
  const known = new Set(fs.map(f => f.name)), loose = shown.filter(p => !p.folder || !known.has(p.folder));
  const groups = [...fs].sort((a, b) => Number(!!b.fav) - Number(!!a.fav)).map(f => ({ f, list: shown.filter(p => p.folder === f.name) })).filter(g => g.list.length || (!k && (full || g.f.fav)));
  const picked = pick ? [...pick] : [];
  return <div className="sb-pbrowse">
    <input className="inp" type="search" placeholder={t('scenebook.org.search')} value={q} onChange={e => setQ(e.target.value)} />
    <div className="row wrap">{pick ? <>
      <span className="hint">{tn('scenebook.org.pickedN', picked.length)}</span>
      <Btn label={t('scenebook.org.toFolder')} ic="folder" cls="ghost" disabled={!picked.length} onClick={e => folderMenu(e.currentTarget, picked, () => { setPick(new Set()); done(); })} />
      <Btn label={t('scenebook.delete')} ic="trash" cls="ghost" disabled={!picked.length} onClick={guard(async () => { if (!(await confirmBox(tn('scenebook.org.deleteN', picked.length), t('scenebook.delete'), true))) return; putPresets(presets().filter(p => !pick.has(p.name))); setPick(new Set()); done(); })} />
      <Btn label={t('common.cancel')} cls="ghost" onClick={() => setPick(null)} /></>
      : all.length > 1 ? <Btn label={t('scenebook.org.pickMany')} ic="check" cls="ghost" onClick={() => setPick(new Set())} /> : null}</div>
    {!full && !k && anyFav ? <small className="hint">{t('scenebook.org.favOnly')}</small> : null}
    {groups.map(({ f, list }) => <details className="sb-pfolder" key={f.name} open={!!f.fav || !!k}>
      <summary><button type="button" className={'sb-star' + (f.fav ? ' on' : '')} title={t('scenebook.org.fav')} aria-pressed={!!f.fav} onClick={e => { e.preventDefault(); Illust.saveCfg({ presetFolders: folders().map(x => x.name === f.name ? { ...x, fav: !x.fav } : x) }); done(); }}><Icon name="star" size={16} /></button>
        <Icon name="folder" size={15} /><span>{f.name}</span><small>{String(list.length)}</small>
        <IBtn ic="more" title={t('scenebook.more')} cls="tiny" onClick={e => { e.preventDefault(); folderRowMenu(e.currentTarget, f, done); }} /></summary>
      <div className="sb-pfolder-body">{list.map(row)}{!list.length ? <small className="hint">{t('scenebook.org.folderEmpty')}</small> : null}</div></details>)}
    {loose.map(row)}
    {!shown.length ? <small className="hint">{k ? t('scenebook.org.noHit') : t('scenebook.studio.preset.hint')}</small> : null}
  </div>;
}
/** 프리셋 창 (휴대폰에서는 화면 아래까지 채운다) */
export function presetSheet(after: () => void, startPick = false) {
  openModal({ title: t('scenebook.guide.topic.presets.title'), wide: true, cls: 'col sb-sheet' }, () => <PresetBrowser full startPick={startPick} after={after} />);
}
/** 프리셋 삭제: 지금 적용 중인 것만 / 여러 개 */
export async function deletePresets(after: () => void) {
  const active = Illust.activePreset();
  const how = active ? await choiceBox(t('scenebook.org.deleteHow'), <span />, [{ key: 'one', label: t('scenebook.org.deleteActive', { name: active.name }), cls: 'danger' }, { key: 'many', label: t('scenebook.org.deleteMany') }]) : 'many';
  if (how === 'one' && active) { if (!(await confirmBox(t('scenebook.studio.preset.deleteAsk', { name: active.name }), t('scenebook.delete'), true))) return; putPresets(presets().filter(x => x.name !== active.name)); after(); }
  else if (how === 'many') presetSheet(after, true);
}

/** 적용한 프리셋과 지금 설정이 달라졌으면 반영할지 묻는 줄 */
export function PresetDrift({ after }: { after: () => void }) {
  const c = Illust.cfg(), name = c.appliedPreset || '', p = name ? presets().find(x => x.name === name) : null;
  if (!p || Illust.activePreset()?.name === name) return null;
  return <div className="sb-askbar" role="status"><p>{t('scenebook.org.drift', { name })}</p>
    <div className="row wrap"><Btn label={t('scenebook.org.driftSave')} ic="check" cls="primary" onClick={() => { overwrite(name); after(); }} /><Btn label={t('scenebook.org.driftKeep')} cls="ghost" onClick={() => { Illust.saveCfg({ appliedPreset: '' }); after(); }} /></div></div>;
}

// ════════ 지시문 세트 ════════
const sameSet = (a: PromptSet, b: ReturnType<typeof promptValues>) => a.analysisPrompt === b.analysisPrompt && a.analysisRulesText === b.analysisRulesText && a.planPrompt === b.planPrompt && a.planRulesText === b.planRulesText;
/** 수동 분석 + 삽화 지시문(각 출력 규칙 포함)을 한 묶음으로 저장하고 한 번에 바꾼다 */
export function PromptSets({ after }: { after: () => void }) {
  const bump = useBump(), sets = Illust.cfg().promptSets || [], now = promptValues(), on = sets.find(s => sameSet(s, now))?.name || '';
  const done = () => { bump(); after(); };
  const save = guard(async () => {
    const name = (await promptBox(t('scenebook.org.set.name'), on))?.trim().slice(0, 60); if (!name) return; const same = sets.some(s => s.name === name);
    if (same && !(await confirmBox(t('scenebook.studio.preset.overwriteAsk', { name }), t('scenebook.studio.preset.overwrite')))) return;
    const rec: PromptSet = { name, ...promptValues() }; Illust.saveCfg({ promptSets: same ? sets.map(s => s.name === name ? rec : s) : [...sets, rec] }); toast(t('scenebook.org.set.saved', { name }), 'ok'); done();
  });
  const del = (anchor: Element) => menu(anchor, sets.map(s => ({ label: t('scenebook.studio.deleteNamed', { name: s.name }), ic: 'trash', danger: true, onclick: guard(async () => { if (!(await confirmBox(t('scenebook.studio.preset.deleteAsk', { name: s.name }), t('scenebook.delete'), true))) return; Illust.saveCfg({ promptSets: (Illust.cfg().promptSets || []).filter(x => x.name !== s.name) }); done(); }) })));
  return <section className="sb-psets">
    {sets.length ? <Fld label={t('scenebook.org.set.quick')} hint={t('scenebook.org.set.hint')}><Sel opts={[...(on ? [] : [['', t('scenebook.studio.preset.custom')] as [string, string]]), ...sets.map((s): [string, string] => [s.name, s.name + (s.name === on ? ` · ${t('scenebook.preset.active')}` : '')])]} value={on}
      onChange={name => { const s = sets.find(x => x.name === name); if (!s) return; Illust.saveCfg({ analysisPrompt: s.analysisPrompt, analysisRulesText: s.analysisRulesText, planPrompt: s.planPrompt, planRulesText: s.planRulesText }, { reason: t('scenebook.org.set.before'), force: true }); toast(t('scenebook.org.set.applied', { name }), 'ok'); done(); }} /></Fld>
      : <><span className="field-label">{t('scenebook.org.set.quick')}</span><small className="hint">{t('scenebook.org.set.hint')}</small></>}
    <div className="row wrap"><Btn label={t('scenebook.org.set.save')} ic="plus" cls="ghost" onClick={save} />{sets.length ? <Btn label={t('scenebook.delete')} ic="trash" cls="ghost" onClick={e => del(e.currentTarget)} /> : null}</div>
  </section>;
}

// ════════ 휴대폰 선택창 ════════
/** 휴대폰(터치 · 좁은 화면)에서 삽화 창의 선택 칸을 누르면 가운데에 선택창을 띄운다. PC 는 보통 선택 칸 그대로 */
let pickersOn = false;
export function installPickers() {
  if (pickersOn || typeof window === 'undefined') return; pickersOn = true;
  const phone = () => matchMedia('(pointer: coarse)').matches && innerWidth <= 720;
  let sx = 0, sy = 0;
  const target = (e: Event) => { const el = e.target instanceof Element ? e.target.closest('select') : null; return el instanceof HTMLSelectElement && !el.disabled && !el.multiple && el.closest('.sb-studio, .sb-pick-scope') ? el : null; };
  document.addEventListener('touchstart', e => { const p = e.touches[0]; if (p) { sx = p.clientX; sy = p.clientY; } }, { passive: true, capture: true });
  document.addEventListener('touchend', e => {
    const sel = target(e), p = e.changedTouches[0]; if (!sel || !p || !phone() || Math.hypot(p.clientX - sx, p.clientY - sy) > 10) return;
    e.preventDefault(); openPicker(sel);
  }, { passive: false, capture: true });
  document.addEventListener('mousedown', e => { const sel = target(e); if (sel && phone()) { e.preventDefault(); } }, { capture: true });
}
function openPicker(sel: HTMLSelectElement) {
  const label = sel.closest('.field')?.querySelector('.field-label')?.textContent || sel.getAttribute('aria-label') || t('scenebook.org.pick');
  const opts = [...sel.options].map(o => ({ v: o.value, l: o.textContent || o.value, off: o.disabled }));
  const m = uiModal({ title: label, body: <div className="sb-picks" role="listbox">{opts.map(o => <button key={o.v} type="button" role="option" aria-selected={o.v === sel.value} disabled={o.off} className={'sb-pick' + (o.v === sel.value ? ' on' : '')} onClick={() => {
    if (o.v !== sel.value) { sel.value = o.v; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    m.close();
  }}><span>{o.l}</span>{o.v === sel.value ? <Icon name="check" size={16} /> : null}</button>)}</div> as ReactNode });
  m.el.classList.add('dialog', 'sb-picksheet');
}
