// 삽화 한 자리에서 여는 것들: 크게 보기 · 생성 기록 · 버전 비교 · AI 검수 · 더 보기 메뉴 · 장면 수정
import { useRef, useState } from 'react';
import { sceneLabel } from './tagrules';
import type { MenuItem } from '../ui';
import { Btn, Chk, Fld, Sel, Seg, openModal } from './parts';
import { CAMERA_TAGS, orientations, hasCameraTag, sizeFor, toggleCameraTag, cameraIssue } from './framing';
import { CameraWarn, PanelEditor } from './panels';
import { PAGE_FORMATS, pagesAllowed } from './comic';
import { FormatGlyph } from './glyph';
import { POSES, defaultLead, posePlaces, swapTags, type Pose } from './romance';
import { captionFor } from './captions';
import { shownId } from './lettering';
import { analyzeInto, compose, draw, regen } from './work';
import type { Chat, GenConfig, Msg, Review, Scene, Slot, Swipe, Version } from './types';
import { viewer, type ViewItem } from './viewer';
// 대화의 삽화 칸 다시 그리기 · 버전 저장 미루기는 메시지 속 삽화도 쓰므로 늘 실려 있는 쪽에 둔다 (이 파일은 처음 누를 때 받는다)
import { refreshFig, saveSoon } from './live';

import { choiceBox, toast } from '../ui';
import { chatApi } from '../chat/actions';
import * as C from '../lib/core';
import { blankScene, clone, configLine, cur, errText, guard, mustBeOpen, saveImage, when } from './util';
import { Illust } from './illust';
import { t } from '../i18n';

// ════════ 크게 보기 · 생성 기록 · 버전 비교 ════════
export { viewer, type ViewAction, type ViewItem } from './viewer';
export { figRefresh, saveSoon } from './live';
export function inspect(v: { scene?: Scene; config?: GenConfig | null; seed?: number | null; review?: Review; ts?: number }) {
  const data = { scene: v.scene, config: v.config, seed: v.seed, review: v.review };
  openModal({ title: t('scenebook.record'), wide: true, cls: 'col', actions: [{ label: t('scenebook.slot.download'), ic: 'import', onclick: () => { C.download('scenebook-image-record.json', JSON.stringify(data, null, 2)); return false; } }, { label: t('common.close'), cls: 'primary' }] },
    () => <><p className="hint">{[v.seed != null ? `Seed ${v.seed}` : '', configLine(v.config), when(v.ts)].filter(Boolean).join(' · ')}</p><pre className="regex-out sb-code">{JSON.stringify(data, null, 2)}</pre></>);
}
function ComparePane({ label, vs, start }: { label: string; vs: Version[]; start: number }) {
  const [i, setI] = useState(start), v = vs[i], pid = shownId(v);
  return <section><Fld label={label}><Sel opts={vs.map((x, n) => [n, `${n + 1}${x.seed != null ? ` · Seed ${x.seed}` : ''}`])} value={start} onChange={n => setI(+n)} /></Fld><img src={Illust.url(pid) || Illust.data(pid)} alt={v.scene?.title || ''} /><p className="hint">{configLine(v.config)}</p></section>;
}
export function compare(it: Slot) {
  openModal({ title: t('scenebook.slot.compare'), wide: true, cls: 'sb-compare' }, () => <><ComparePane label={t('scenebook.slot.before')} vs={it.versions} start={it.sel === 0 ? 1 : it.sel - 1} /><ComparePane label={t('scenebook.slot.current')} vs={it.versions} start={it.sel} /></>);
}

/** AI 검수: 의견만 보여 주고 그림은 바꾸지 않는다. v 는 버전 또는 보관함 기록 { id, scene } */
export async function review(v: { id: string; scene?: Scene; review?: Review }, save = false) {
  toast(t('scenebook.review.busy'));
  const r = await Illust.review(v.id, v.scene, cur().chat); v.review = r;
  if (save && cur().chat) await chatApi.save();
  showReview(r);
}
export function showReview(r: Review) {
  openModal({ title: t('scenebook.review.title'), cls: 'col sb-review' }, () => <><p className="hint">{t('scenebook.review.note')}</p><p>{r.summary || t('scenebook.review.noSummary')}</p>
    {r.issues?.length ? <ul className="sb-warn">{r.issues.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="hint">{t('scenebook.review.clean')}</p>}{r.created ? <small className="hint">{when(r.created)}</small> : null}</>);
}

// ════════ 즐겨찾기 · 대사 자막 ════════
/** 즐겨찾기: 갤러리의 ♥ 즐겨찾기 · 인물별 앨범으로 모아 본다 (그림 id) */
export const isFav = (id: string) => (Illust.cfg().galleryFav || []).includes(id);
export function setFav(ids: string[], on: boolean) { const l = new Set(Illust.cfg().galleryFav || []); for (const id of ids) { if (on) l.add(id); else l.delete(id); } Illust.saveCfg({ galleryFav: [...l].slice(-5000) }); }
export const favItem = (id: string) => { const on = isFav(id); return { label: on ? t('scenebook.fav.remove') : t('scenebook.fav.add'), ic: 'heart', onclick: () => { setFav([id], !on); toast(on ? t('scenebook.fav.removed') : t('scenebook.fav.added')); } }; };
/** 그림 한 장의 자막 고치기: 직접 쓰기 · 자막 없이 · 자동으로 (화면에만, 그림 파일은 그대로) */
function editCaption(m: Msg, sw: Swipe, it: Slot) {
  const capt = (sw.illust || []).filter(x => !x.hidden && !x.cut && !x.photo), hold = { text: captionFor(it, Illust.blocks(sw.text || '').map(b => b.content), Math.max(0, capt.indexOf(it)), capt.length) };
  const save = (v: string | undefined) => async () => { if (!cur().msgs?.includes(m) || !sw.illust?.includes(it)) { toast(t('scenebook.quick.changed'), 'err'); return; } if (v === undefined) delete it.caption; else it.caption = v; await chatApi.save(); refreshFig(it.slotId); };
  openModal({ title: t('scenebook.caption.title'), cls: 'col', actions: [
    { label: t('scenebook.caption.auto'), ic: 'refresh', cls: 'ghost', onclick: save(undefined) },
    { label: t('scenebook.caption.none'), ic: 'eyeoff', cls: 'ghost', onclick: save('') },
    { label: t('common.save'), ic: 'check', cls: 'primary', onclick: () => save(hold.text.trim().slice(0, 200))() }] },
    () => <><p className="hint">{t('scenebook.caption.hint')}</p><Fld label={t('scenebook.caption.label')}><textarea className="inp" rows={2} defaultValue={hold.text} placeholder={t('scenebook.caption.ph')} onChange={e => { hold.text = e.target.value; }} /></Fld></>);
}

// ════════ 삽화 한 자리 ════════
const editSlot = (m: Msg, it: Slot) => { const v = Illust.slot(it).versions[it.sel]; return compose(m, { initial: [v.scene as Scene], slot: it.slotId, config: { ...(v.config || {}), seed: v.seed ?? -1 } as GenConfig, preview: Illust.data(v.id) }); };
/** 삽화 지우기: 버전이 여럿이면 보고 있는 그림만 · 전부 가운데 고른다. 기본은 대화에서만 빼기(그림은 갤러리에 남는다), 「갤러리의 그림 파일도 지우기」를 켜면 파일까지.
 *  반환: 'one' 이 그림만 지웠다(나머지 버전은 그 자리에 남음) · 'all' 그 자리를 지웠다 · false 그만둠 */
async function deleteSlot(sw: Swipe, it: Slot): Promise<'one' | 'all' | false> {
  const n = Illust.slot(it).versions.length, many = n > 1, at = it.sel, hold = { files: false };
  const how = await choiceBox(many ? t('scenebook.slot.deleteManyAsk', { n, at: at + 1 }) : t('scenebook.slot.deleteAsk'),
    <div className="col sb-del-how"><p className="hint">{t(many ? 'scenebook.slot.deleteManyNote' : 'scenebook.slot.deleteNote')}</p><Chk label={t('scenebook.slot.deleteFiles')} checked={false} onChange={v => { hold.files = v; }} /></div>,
    many ? [{ key: 'all', label: t('scenebook.slot.deleteAll'), cls: 'danger' }, { key: 'one', label: t('scenebook.slot.deleteOne'), cls: 'primary' }] : [{ key: 'all', label: t('scenebook.delete'), cls: 'danger' }]);
  if (!how) return false;
  if (!sw.illust?.includes(it)) { toast(t('scenebook.quick.changed'), 'err'); return false; }   // 묻는 사이 그 자리가 바뀌었다
  const one = how === 'one' && it.versions.length > 1, gone = one ? [it.versions[Math.min(at, it.versions.length - 1)]] : [...it.versions];
  if (one) { it.versions = it.versions.filter(v => v !== gone[0]); Illust.select(it, Math.min(at, it.versions.length - 1)); }   // 나머지는 그대로, 그다음 버전을 보인다
  else { sw.illust.splice(sw.illust.indexOf(it), 1); Illust.cancelWaiting(j => j.slot === it.slotId); }
  await chatApi.save(); chatApi.redraw();
  // 글자를 넣은 채팅용 사본은 갤러리에 없으므로 늘 함께 지운다. 원본 파일은 체크했을 때만
  for (const v of gone) if (v.lettered) await Illust.remove(v.lettered).catch(() => { });
  let left = 0; if (hold.files) for (const v of gone) { try { await Illust.remove(v.id); } catch { left++; } }
  toast(left ? t('scenebook.slot.filesLeft', { n: left }) : hold.files ? t(one ? 'scenebook.slot.deletedOneFile' : 'scenebook.slot.deletedFiles') : t(one ? 'scenebook.slot.deletedOne' : 'scenebook.slot.deleted'), left ? 'err' : undefined);
  return one ? 'one' : 'all';
}
type Item = Exclude<MenuItem, '-' | null | false | undefined | '' | 0> & { label: string };
export function slotMenu(m: Msg, sw: Swipe, it: Slot): MenuItem[] {
  const v: Partial<Version> = it.versions[it.sel] || {}, seed = v.seed, pid = shownId(v) || it.id;
  return [
    { label: t('scenebook.slot.editFull'), ic: 'sliders', onclick: guard(() => editSlot(m, it)) },
    seed != null && { label: t('scenebook.slot.sameSeed'), ic: 'refresh', onclick: guard(() => regen(m, it, seed)) },
    it.versions.length > 1 && { label: t('scenebook.slot.compare'), ic: 'panel', onclick: () => compare(it) },
    { label: t('scenebook.record'), ic: 'note', onclick: () => inspect(v) },
    v.id ? favItem(v.id) : null,
    Illust.cfg().captions && !it.cut && !it.photo && { label: t('scenebook.caption.title'), ic: 'textSize', onclick: () => editCaption(m, sw, it) },
    !it.photo && v.id && (v.scene?.page?.panels?.length || v.letters) && { label: t('scenebook.bubble.title'), ic: 'chat', onclick: guard(async () => (await import('./letteringUi')).editBubbles(m, sw, it, v as Version)) },
    { label: t('scenebook.review.run'), ic: 'search', onclick: guard(() => review(v as Version, true)) }, v.review && { label: t('scenebook.review.last'), ic: 'eye', onclick: () => showReview(v.review as Review) },
    seed != null && { label: t('scenebook.slot.saveSeed'), ic: 'dice', hint: String(seed), onclick: () => { Illust.saveCfg({ seed }); toast(t('scenebook.slot.seedSaved', { seed })); } },
    { label: t('scenebook.slot.saveImage'), ic: 'import', onclick: guard(async () => saveImage(await Illust.dataOf(pid), it.title || 'illust')) },
    { label: t('scenebook.slot.hide'), ic: 'eyeoff', onclick: async () => { it.hidden = true; await chatApi.save(); chatApi.redraw(); } },
    '-',
    { label: t('scenebook.slot.delete'), ic: 'trash', danger: true, onclick: guard(() => deleteSlot(sw, it)) },
  ];
}
export function slotViewer(m: Msg, sw: Swipe, it: Slot) {
  const S0 = Illust.slot(it);
  const item = (src: string): ViewItem => { const v: Partial<Version> = it.versions[it.sel] || {}, pid = shownId(v) || it.id;
    return { title: withPreset(sceneLabel(it), v.preset),   // 제목은 직접 붙였을 때만 (자리표시 「삽화」 · 「장면 1」은 안 보인다)
      src, original: () => Illust.dataOf(pid), sub: [configLine(v.config).replace(/ · \d+ Steps$/, ''), v.seed != null ? `Seed ${v.seed}` : ''].filter(Boolean).join(' · '),   // 몇 번째 버전인지는 아래 「1 / 2」가 알려 준다
      actions: [{ label: t('scenebook.slot.edit'), ic: 'edit', run: () => quickEdit(m, it) }, { label: t('scenebook.regen'), ic: 'refresh', run: () => regen(m, it, -1) },
        // 손보기: 칠한 곳만 다시 그리기 · 그림 전체 다듬기 (NovelAI 로 그린 그림만)
        ...((v.config?.backend || 'nai') === 'nai' && v.config?.width ? [{ label: t('scenebook.retouch.short'), ic: 'feather', run: async () => (await import('./retouch')).retouch(m, sw, it) }] : [])],
      more: slotMenu(m, sw, it).filter((a): a is Item => !!a && a !== '-' && a.label !== t('scenebook.slot.saveImage'))   // 삭제는 더 보기 안에 둔다
        .map(a => a.label === t('scenebook.slot.delete') ? { ...a, onclick: guard(async () => { if ((await deleteSlot(sw, it)) === 'one' && sw.illust?.includes(it)) slotViewer(m, sw, it); }) }
          : a.label === t('scenebook.bubble.title') ? { ...a, onclick: guard(async () => { if (await (await import('./letteringUi')).editBubbles(m, sw, it, v as Version) && sw.illust?.includes(it)) slotViewer(m, sw, it); }) } : a) }; };   // 이 그림만 지웠거나 말풍선 · 효과음을 고쳤으면 바뀐 그림으로 다시 연다
  // 넘기면 같은 자리를 다시 그린 그림(버전)으로 바뀌고, 대화의 그림도 그 버전이 된다
  const pid0 = shownId(S0.versions[it.sel]) || it.id;
  viewer(item(Illust.url(pid0) || Illust.data(pid0)), { count: S0.versions.length, index: it.sel, load: async i => {
    if (!sw.illust?.includes(it)) return null;
    Illust.select(it, i); refreshFig(it.slotId); saveSoon();
    const pid = shownId(it.versions[it.sel]) || it.id;
    return item(Illust.url(pid) || Illust.data(pid) || await Illust.dataOf(pid));
  } });
}
/** 큰 그림 제목: 삽화 이름 · 그릴 때 쓴 프리셋 */
export const withPreset = (title: string, preset?: string) => [title, preset].filter(Boolean).join(' · ');

/** 장면 수정 창의 안쪽. hold.read 로 지금 적힌 내용을, hold.size 로 고른 화면 비율을 창 아래 단추가 읽는다 */
type QuickHold = { read: () => Scene; size: string; preset: string; seed: 'new' | 'same'; /** 그림 형식을 바꿨는지 */ reformat?: boolean };
/** 장면의 그림 형식: 칸이 있으면 그 형식, 없으면 한 장 */
const formatOf = (sc?: Scene | null) => sc?.page?.panels?.length ? String(sc.pageFormat || 'webtoon') : 'single';
function QuickEdit({ m, chat, start, hold, check, used, pic, seed, versions }: { m: Msg; chat: Chat; start: Scene; hold: QuickHold; check: () => void; used?: string; pic: string; seed?: number | null; versions: Version[] }) {
  const [draft, setDraft] = useState(start), [ask, setAsk] = useState(''), [status, setStatus] = useState(''), [busy, setBusy] = useState(false);
  const presets = Illust.cfg().presets || [], active = Illust.activePreset()?.name, [preset, setPreset] = useState('');
  const [camera, setCamera] = useState(start.camera ?? ''), [prompt, setPrompt] = useState(start.prompt ?? ''), [cast, setCast] = useState(() => (start.characters ?? []).map(c => c.prompt ?? ''));
  // 만화 페이지 · 웹툰: 칸마다 글과 그 칸의 인물을 묶어 고친다 (같은 사람도 칸마다 따로). 다시 그리면 칸에서 새로 만든다
  const [page, setPage] = useState(() => start.page ? clone(start.page) : null), paged = !!page?.panels?.length;
  // 화면 비율: 로맨스 연출이 바꿀 수 있게 여기서 들고 있는다 (바뀌면 고르기를 새로 그린다)
  const [size, setSize0] = useState(''), [sizeKey, setSizeKey] = useState(0), setSize = (v: string, redraw = false) => { setSize0(v); hold.size = v; if (redraw) setSizeKey(k => k + 1); };
  // 로맨스 연출: 한 번 누르면 구도 · 화면 비율 · 공통 태그 · 두 사람의 태그 · 위치가 한 번에 바뀐다. 다시 누르면 원래대로 (다시 그리기를 눌러야 그린다)
  const [pose, setPose] = useState<{ p: Pose; lead: number; partner: number; before: { camera: string; size: string; places: { x?: number; y?: number }[] } } | null>(null);
  const stage = (next: Pose | null, who: number | null = null) => {
    let pr = prompt, cs = [...cast], cam = camera, sz = size; const chars = (draft.characters ?? []).map(c => ({ ...c }));
    if (pose) {   // 앞 연출의 태그를 빼고, 끌 때는 구도 · 비율 · 위치도 원래대로
      pr = swapTags(pr, pose.p.shared, ''); cs[pose.lead] = swapTags(cs[pose.lead] ?? '', pose.p.lead, ''); cs[pose.partner] = swapTags(cs[pose.partner] ?? '', pose.p.partner, '');
      if (!next) { cam = pose.before.camera; sz = pose.before.size; pose.before.places.forEach((pl, i) => { if (chars[i]) Object.assign(chars[i], pl); }); }
    }
    if (next) {
      const before = pose?.before ?? { camera, size, places: chars.map(c => ({ x: c.x, y: c.y })) };
      const lead = who ?? defaultLead(next, cs), partner = who !== null && pose && pose.lead !== lead && cs[pose.lead] !== undefined ? pose.lead : cs.findIndex((_, i) => i !== lead);
      pr = swapTags(pr, '', next.shared); cs[lead] = swapTags(cs[lead] ?? '', '', next.lead); cs[partner] = swapTags(cs[partner] ?? '', '', next.partner);
      cam = next.camera; sz = next.size; const pl = posePlaces(next, chars, lead, partner); Object.assign(chars[lead], pl.lead); Object.assign(chars[partner], pl.partner);
      setPose({ p: next, lead, partner, before });
    } else setPose(null);
    setPrompt(pr); setCast(cs); setCamera(cam); setSize(sz, true); setDraft({ ...draft, characters: chars });
  };
  const castN = (draft.characters ?? []).length, who = (i: number) => draft.characters?.[i]?.name || t('scenebook.person.n', { n: i + 1 });
  const read = (): Scene => ({ ...draft, camera: paged ? '' : camera.trim(), prompt: prompt.trim(), finalPrompt: false, characters: (draft.characters ?? []).map((c, i) => ({ ...c, prompt: cast[i] })), ...(paged ? { page: page! } : {}) });
  hold.read = read;
  const rewrite = guard(async () => {
    const request = ask.trim(); if (!request) throw new Error(t('scenebook.quick.askFirst'));
    setStatus(t('scenebook.quick.rewriting')); setBusy(true);
    try {
      check(); const next = { ...(await Illust.analyze(chat, cur().msgs as Msg[], m, null, { existing: [read()], direction: request, scope: 'all', manual: true }))[0] };
      setDraft(next); setCamera(next.camera ?? ''); setPrompt(next.prompt ?? ''); setCast((next.characters ?? []).map(c => c.prompt ?? '')); if (next.page) setPage(clone(next.page)); setPose(null); setStatus(t('scenebook.quick.rewritten'));   // 다시 쓴 장면에는 앞 연출이 이미 들어 있다
    } catch (e) { setStatus(t('scenebook.quick.rewriteFail')); throw e; } finally { setBusy(false); }
  });
  // 그림 형식 바꾸기 (V5 · 웹툰 컷이 아닌 그림): 이 자리에 그 형식으로 그린 그림이 있으면 그 장면을 불러오고(AI 요청 없음), 없으면 AI 가 같은 순간을 새 형식으로 한 번 다시 쓴다
  const formats = pagesAllowed(Illust.cfg()) && !start.cut ? PAGE_FORMATS.filter(x => x !== 'cuts') : [], [fmt, setFmt] = useState(() => formatOf(start));
  const rewritten = useRef(new Map<string, Scene>());   // 이 창에서 AI 가 새 형식으로 다시 쓴 장면 — 형식을 오가도 다시 묻지 않는다
  const load = (next: Scene) => { setDraft(next); setCamera(next.camera ?? ''); setPrompt(next.prompt ?? ''); setCast((next.characters ?? []).map(c => c.prompt ?? '')); setPage(next.page?.panels?.length ? clone(next.page) : null); setPose(null); };
  const reformat = guard(async (f: string) => {
    if (f === fmt || busy) return;
    const before = rewritten.current.get(f) ?? [...versions].reverse().find(x => x.scene && !x.scene.cut && formatOf(x.scene) === f)?.scene;
    if (before) { load(clone(before as Scene)); setFmt(f); hold.reformat = f !== formatOf(start); setStatus(t('scenebook.quick.fmtLoaded')); return; }
    setStatus(t('scenebook.quick.fmtRewriting')); setBusy(true);
    try {
      check(); const next = (await Illust.analyze(chat, cur().msgs as Msg[], m, null, { existing: [read()], direction: 'Keep the same moment, people and place; plan it again for the new picture format.', scope: 'all', manual: true, format: f }))[0];
      rewritten.current.set(f, next); load(next); setFmt(f); hold.reformat = f !== formatOf(start); setStatus(t('scenebook.quick.fmtRewritten'));
    } catch (e) { setStatus(t('scenebook.quick.rewriteFail')); throw e; } finally { setBusy(false); }
  });
  const lint = paged ? null : cameraIssue({ camera, prompt, characters: cast.map(p => ({ prompt: p })) });
  return <>
    {/* 고치는 그림을 옆에 두고 본다 */}
    <div className="sb-quick-top">{pic ? <img className="sb-quick-pic" src={pic} alt="" /> : null}<p className="hint">{t('scenebook.quick.hint')}</p></div>
    <section className="sb-quick-assist"><Fld label={t('scenebook.quick.ask')}><textarea className="inp" rows={2} placeholder={t('scenebook.quick.askPh')} value={ask} onChange={e => setAsk(e.target.value)} /></Fld>
      <div className="row"><p className="hint" role="status">{status}</p><span className="sb-grow" /><Btn label={t('scenebook.quick.rewrite')} ic="sparkle" disabled={busy} onClick={rewrite} /></div></section>
    {/* 구도: 이름 → 빠른 고르기 → 직접 쓰기 → 경고 순으로 한 묶음 */}
    {paged ? null : <div className="field sb-quick-cam">
      <span className="field-label">{t('scenebook.camera')}</span>
      <div className="sb-chips" role="group" aria-label={t('scenebook.quick.cameraPick')}>{CAMERA_TAGS.map(([tag, label, group]) => { const on = hasCameraTag(camera, tag);
        return <button key={tag} type="button" className={'chip' + (on ? ' on' : '')} title={tag} data-tag={tag} data-group={group} aria-pressed={on} onClick={() => setCamera(toggleCameraTag(camera, tag))}>{t(label)}</button>; })}</div>
      <input className="inp" aria-label={t('scenebook.camera')} placeholder={t('scenebook.quick.cameraPh')} spellCheck={false} autoComplete="off" value={camera} onChange={e => setCamera(e.target.value)} />
      {lint?.issue ? <CameraWarn issue={lint.issue} onFix={lint.fix ? () => setCamera(lint.fix) : undefined} /> : null}</div>}
    {!paged && castN >= 2 ? <div className="field sb-quick-romance"><span className="field-label">{t('scenebook.romance.title')}</span><small className="hint">{t('scenebook.romance.hint')}</small>
      <div className="sb-chips" role="group" aria-label={t('scenebook.romance.title')}>{POSES.map(x => { const on = pose?.p.id === x.id;
        return <button key={x.id} type="button" className={'chip' + (on ? ' on' : '')} title={`${x.camera} · ${x.shared}`} aria-pressed={on} onClick={() => stage(on ? null : x)}>{t('scenebook.romance.' + x.id)}</button>; })}</div>
      {pose ? <div className="row wrap sb-quick-pose"><small className="hint">{`${t('scenebook.romance.' + pose.p.id)} · ${who(pose.lead)} ${pose.p.lead.startsWith('mutual#') ? '↔' : '→'} ${who(pose.partner)}`}</small>
        {pose.p.lead.startsWith('mutual#') ? null : <Btn label={t('scenebook.romance.swap')} ic="refresh" cls="ghost" onClick={() => stage(pose.p, pose.partner)} />}</div> : null}</div> : null}
    {formats.length ? <div className="field"><span className="field-label">{t('scenebook.quick.format')}</span>
      <div className="sb-formats four" role="radiogroup" aria-label={t('scenebook.quick.format')}>{formats.map(id => <button key={id} type="button" role="radio" aria-checked={id === fmt} disabled={busy} className={'sb-format' + (id === fmt ? ' on' : '')} title={t('scenebook.page.fmtHelp.' + id)} onClick={() => void reformat(id)}><FormatGlyph id={id} /><span>{t('scenebook.page.fmt.' + id)}</span></button>)}</div>
      <small className="hint">{t('scenebook.quick.formatHint')}</small></div> : null}
    {presets.length ? <Fld label={t('scenebook.quick.preset')} hint={t('scenebook.quick.presetHint')}><Sel opts={[['', used ? t('scenebook.quick.presetKeepNamed', { name: used }) : t('scenebook.quick.presetKeep')], ...presets.map((p): [string, string] => [p.name, p.name + (p.name === active ? ` · ${t('scenebook.preset.active')}` : '')])]} value={preset} onChange={v => { setPreset(v); hold.preset = v; }} /></Fld> : null}
    {paged ? null : <div className="sb-shape"><span className="field-label">{t('scenebook.ratio')}</span><Seg key={sizeKey} label={t('scenebook.ratio')} choices={[['', t('scenebook.quick.keep')], ...orientations().slice(1)]} value={size} onChange={val => setSize(val)} /></div>}
    {/* 같은 시드는 구도를 되도록 그대로 두고 프롬프트를 바꾼 효과만 볼 때 */}
    {seed != null ? <div className="sb-shape"><span className="field-label">{t('scenebook.quick.seed')}</span><Seg label={t('scenebook.quick.seed')} choices={[['new', t('scenebook.quick.seedNew')], ['same', t('scenebook.quick.seedSame')]]} value="new" onChange={v => { hold.seed = v === 'same' ? 'same' : 'new'; }} /></div> : null}
    <Fld label={paged ? t('scenebook.page.shared') : t('scenebook.scene')} hint={paged ? t('scenebook.page.sharedHint') : null}><textarea className="inp" rows={paged ? 2 : 4} spellCheck={false} value={prompt} onChange={e => setPrompt(e.target.value)} /></Fld>
    {paged ? <PanelEditor page={page!} format={draft.pageFormat} onChange={setPage} />
      : <div className="col sb-quick-people">{(draft.characters ?? []).map((c, i) => <Fld key={i} label={c.name || t('scenebook.person.n', { n: i + 1 })}><textarea className="inp" rows={3} spellCheck={false} value={cast[i] ?? ''} onChange={e => setCast(cast.map((x, n) => n === i ? e.target.value : x))} /></Fld>)}</div>}
  </>;
}
/** 장면 수정: 그림을 가르는 몇 가지만 고쳐서 같은 자리에 다시 생성한다. 이전 그림은 버전으로 남는다 */
export function quickEdit(m: Msg, it: Slot) {
  const { chat } = cur(), sw = m.swipes[m.sw], v = Illust.slot(it).versions[it.sel]; if (!v) throw new Error(t('scenebook.quick.noImage'));
  const start: Scene = clone(v.scene || { characters: [] }), hold: QuickHold = { read: () => start, size: '', preset: '', seed: 'new' };
  const check = () => { mustBeOpen(m); if (!sw.illust?.includes(it)) throw new Error(t('scenebook.quick.changed')); };
  openModal({ title: t('scenebook.quick.title'), cls: 'col sb-quick', actions: [
    { label: t('scenebook.quick.detail'), ic: 'sliders', cls: 'ghost', onclick: () => { try { check(); const scene = hold.read(); compose(m, { initial: [scene], slot: it.slotId, config: { ...(v.config || {}), seed: v.seed ?? -1 } as GenConfig, preview: Illust.data(v.id) }).catch(e => toast(errText(e), 'err')); } catch (e) { toast(errText(e), 'err'); return false; } } },
    { label: t('scenebook.regen'), ic: 'refresh', cls: 'primary', onclick: () => { try { check(); const base = v.config || Illust.genConfig(); const p = hold.preset ? (Illust.cfg().presets || []).find(x => x.name === hold.preset) : null, scene = hold.read(), now = Illust.genConfig();
      // 칸 있는 그림을 한 장으로 바꾸면 페이지 크기 대신 지금 설정의 크기로 (비율을 고르지 않았을 때)
      const cfg = { ...base, seed: hold.seed === 'same' && v.seed != null ? v.seed : -1, ...(hold.reformat && !scene.page && !hold.size ? { width: now.width, height: now.height } : {}), ...(hold.size ? sizeFor(base, hold.size) : {}) } as GenConfig; draw(m, [scene], p ? Illust.withPreset(cfg, p) : cfg, it.slotId, true); } catch (e) { toast(errText(e), 'err'); return false; } } }] },
    () => <QuickEdit m={m} chat={chat as Chat} start={start} hold={hold} check={check} used={v.preset} pic={Illust.url(shownId(v)) || Illust.data(shownId(v))} seed={v.seed} versions={it.versions} />);
}

/** 수동 생성: 고른 답변의 그림을 지금 만든다 (자동 삽화가 꺼져 있어도). 저장된 장면 · AI 가 장면 쓰기 · 직접 쓰기 가운데 고르고 화면 비율을 정한다 */
export function manualDialog(m: Msg) {
  const { chat } = cur(); if (!chat) throw new Error(t('scenebook.err.openChatFirst'));
  if (m.role !== 'assistant') throw new Error(t('scenebook.err.notReply'));
  mustBeOpen(m);
  // 그림 형식은 이 답변에만 (설정은 그대로). 칸이 든 형식은 V5 에서만 고를 수 있다
  const c = Illust.cfg(), pages = pagesAllowed(c), sw = m.swipes[m.sw], saved = sw.illustDraft?.length || 0, st: ManualState = { src: saved ? 'saved' : 'ai', size: '', text: '', busy: false, format: pages && c.pageFormat ? String(c.pageFormat) : 'single', pages };
  const scenesNow = async (): Promise<{ scenes: Scene[]; config: GenConfig | null }> => {
    mustBeOpen(m);
    if (st.src === 'saved') return { scenes: (sw.illustDraft || []) as Scene[], config: (sw.illustDraftConfig as GenConfig) || null };
    if (st.src === 'ai') return { scenes: await analyzeInto(m, pages ? st.format : undefined), config: (sw.illustDraftConfig as GenConfig) || null };   // 뽑은 장면은 초안으로도 남는다
    const p = st.text.trim(); if (!p) throw new Error(t('scenebook.manualDlg.needText'));
    return { scenes: [Illust.compileScene(chat as Chat, { ...blankScene(), prompt: p }) as Scene], config: null };
  };
  const go = async (edit: boolean) => {
    const { scenes, config } = await scenesNow(); if (!scenes.length) throw new Error(t('scenebook.manualDlg.noScene'));
    // 화면 비율을 골랐으면 장면이 적어 둔 비율 대신 그것을 쓴다
    const base = Illust.genConfig(config), cfg = st.size ? { ...base, ...sizeFor(base, st.size) } as GenConfig : config, list = st.size ? scenes.map(sc => ({ ...sc, size: '' })) as Scene[] : scenes;
    if (edit) { await compose(m, { initial: list, config: cfg }); return; }
    draw(m, list, cfg);
    if (st.src !== 'write') { sw.illustDraft = []; delete sw.illustDraftConfig; await chatApi.save(); }
  };
  const act = (edit: boolean) => async () => { if (st.busy) return false; st.busy = true; try { await go(edit); } catch (e) { toast(errText(e), 'err'); return false; } finally { st.busy = false; } };
  openModal({ title: t('scenebook.manualDlg.title'), cls: 'col sb-manual', actions: [
    { label: t('scenebook.compose'), ic: 'sliders', cls: 'ghost', onclick: act(true) },
    { label: t('scenebook.draw'), ic: 'image', cls: 'primary', onclick: act(false) }] },
    () => <ManualBody st={st} saved={saved} />);
}
type ManualState = { src: string; size: string; text: string; busy: boolean; format: string; pages: boolean };
function ManualBody({ st, saved }: { st: ManualState; saved: number }) {
  const [, bump] = useState(0), re = () => bump(n => n + 1), paged = st.src === 'ai' && st.format !== 'single';
  return <>
    <p className="hint">{t('scenebook.manualDlg.intro')}</p>
    <div className="field"><span className="field-label">{t('scenebook.manualDlg.source')}</span><Seg label={t('scenebook.manualDlg.source')} choices={[...(saved ? [['saved', t('scenebook.manualDlg.saved', { n: saved })] as [string, string]] : []), ['ai', t('scenebook.manualDlg.ai')], ['write', t('scenebook.manualDlg.write')]]} value={st.src} onChange={v => { st.src = v; re(); }} /><small className="hint">{t('scenebook.manualDlg.help.' + st.src)}</small></div>
    {st.src === 'ai' && st.pages ? <div className="field"><span className="field-label">{t('scenebook.manualDlg.format')}</span>
      <div className="sb-formats" role="radiogroup" aria-label={t('scenebook.manualDlg.format')}>{PAGE_FORMATS.map(id => <button key={id} type="button" role="radio" aria-checked={id === st.format} className={'sb-format' + (id === st.format ? ' on' : '')} title={t('scenebook.page.fmtHelp.' + id)} onClick={() => { st.format = id; re(); }}><FormatGlyph id={id} /><span>{t('scenebook.page.fmt.' + id)}</span></button>)}</div>
      <small className="hint">{t('scenebook.manualDlg.formatHint')}</small></div> : null}
    {st.src === 'write' ? <Fld label={t('scenebook.scene')}><textarea className="inp" rows={4} spellCheck={false} defaultValue={st.text} placeholder={t('scenebook.manualDlg.writePh')} onChange={e => { st.text = e.target.value; }} /></Fld> : null}
    {paged ? null : <div className="field"><span className="field-label">{t('scenebook.manualDlg.size')}</span><Seg label={t('scenebook.manualDlg.size')} choices={[['', t('scenebook.manualDlg.sizeAuto')], ...orientations().filter(([id]) => id)]} value={st.size} onChange={v => { st.size = v; re(); }} /></div>}
  </>;
}
