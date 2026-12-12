// ════════ 말풍선 · 효과음 적용 및 편집 창 ════════
// 원본 그림은 갤러리에 그대로 두고, 글자를 넣은 사본은 'illust-lettered' 로 보관함에 따로 저장해 채팅 · 큰 그림 · 비교 · 내보내기에만 보여 준다.
import { useEffect, useRef, useState } from 'react';
import { Chk, Fld, Seg, Sel, openModal } from './parts';
import { EFFECT_FONTS, EFFECT_SIZES, bubbleFont, effectFont, encodeLettered, findLettering, letter, pairLines, pictureCanvas, readyFont } from './lettering';
import { pageCells, pageLines, type Page } from './comic';
import { flow, refreshFig } from './live';
import { Illust } from './illust';
import { cur, errText, guard } from './util';
import type { Box, Effect, Letters, Msg, Scene, Slot, Swipe, Version } from './types';
import { toast } from '../ui';
import { chatApi } from '../chat/actions';
import * as C from '../lib/core';
import { t } from '../i18n';

const plainBox = ({ x0, y0, x1, y1 }: Box): Box => ({ x0, y0, x1, y1 });
const validFace = (id?: string) => EFFECT_FONTS.some(([k]) => k === id) ? id! : EFFECT_FONTS[0][0];
const sizeOf = (e?: Effect) => e?.size && EFFECT_SIZES.some(([k]) => k === e.size) ? { size: e.size } : {};
const cleanEffect = (e?: Effect): Effect => {
  if (e?.text) {
    const face = validFace(e.face);
    return { text: e.text, face, ...sizeOf(e), ...(face === 'custom' && e.named ? { named: String(e.named).slice(0, 100) } : {}) };
  }
  return e?.erase ? { erase: true } : {};
};

/** 글자를 넣은 채팅용 사본들을 보관함에서 지운다 (갤러리에는 원본만 남는다) */
export async function dropLettered(versions: { lettered?: string }[]) {
  for (const v of versions) {
    if (!v?.lettered) continue;
    const id = v.lettered; delete v.lettered;
    await Illust.remove(id).catch(() => { });
  }
}

/** 캔버스를 'illust-lettered' 사본으로 저장하고 캐시에 올린다 */
async function saveLetteredAsset(chatId: string, canvas: HTMLCanvasElement): Promise<string> {
  const data = encodeLettered(canvas), id = C.uid();
  const rec = { id, owner: 'chat:' + chatId, kind: 'illust-lettered', name: 'illust-lettered', data, ts: C.now() };
  await C.DB.put('assets', rec as never);
  Illust.remember(rec);
  Illust.markFresh(id);
  return id;
}

/** 원본 그림에 말풍선 대사 · 효과음을 새로 써넣어 사본 에셋 id 와 기록을 돌려준다 */
async function renderLettered(chatId: string, originalData: string, boxes: Box[], texts: string[], spare: string[] = [], marks: Box[] = [], effects: Effect[] = []): Promise<{ id: string; letters: Letters }> {
  const cfg = Illust.cfg();
  const font = bubbleFont(cfg.bubbleFont, cfg.bubbleFontName ?? '');
  await readyFont(font, texts.join(''));
  for (const e of effects) if (e?.text) await readyFont(effectFont(e.face, e.named), e.text);
  const canvas = await pictureCanvas(originalData);
  letter(canvas, boxes, texts, font, marks, effects);
  const id = await saveLetteredAsset(chatId, canvas);
  const letters: Letters = {
    boxes: boxes.map(plainBox),
    texts,
    ...(spare.length ? { spare } : {}),
    scan: 2,
    marks: marks.map(plainBox),
    effects: marks.map((_, i) => cleanEffect(effects[i])),
  };
  return { id, letters };
}

/** 방금 그린 만화 · 웹툰 페이지에 말풍선 대사를 자동으로 써넣는다. 실패해도 원본 그림은 그대로 붙는다 */
export async function letterNew(chatId: string, rec: { id: string; data: string }, scene: Scene | { page?: Page; pageFormat?: string }): Promise<{ id: string; letters: Letters } | null> {
  const page = scene?.page as Page | undefined;
  const lines = pageLines(page);
  if (!lines.length || !rec.data) return null;
  flow.note = t('scenebook.bubble.writing');
  try {
    const canvas = await pictureCanvas(rec.data);
    const { bubbles: boxes, marks } = await findLettering(canvas);
    if (!boxes.length) {
      toast(t('scenebook.bubble.notFoundAuto'));
      return null;
    }
    const { texts, spare } = pairLines(boxes, lines, pageCells(page, scene.pageFormat || 'webtoon'), canvas.width, canvas.height);
    return await renderLettered(chatId, rec.data, boxes, texts, spare, marks, []);
  } catch (e) {
    console.warn('[삽화] 말풍선 식자', e);
    toast(t('scenebook.bubble.fail', { error: errText(e) }), 'err');
    return null;
  }
}

/** 말풍선 · 효과음 한 칸의 잘라 보기 캔버스 */
function Peek({ canvas, box }: { canvas: HTMLCanvasElement; box: Box }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const peek = ref.current; if (!peek) return;
    const pad = 8, x = Math.max(0, box.x0 - pad), y = Math.max(0, box.y0 - pad);
    const w = Math.max(1, Math.min(canvas.width, box.x1 + pad) - x), h = Math.max(1, Math.min(canvas.height, box.y1 + pad) - y);
    peek.width = w; peek.height = h;
    peek.getContext('2d')?.drawImage(canvas, x, y, w, h, 0, 0, w, h);
  }, [canvas, box]);
  return <canvas ref={ref} className="sb-bubble-peek" />;
}

/** 효과음 한 자리: 찾은 후보이거나 손으로 표시한 자리(own) */
interface MarkRow { key: number; box: Box; own: boolean; eff: Effect }
interface EditorHold { texts: string[]; marks: Box[]; effects: Effect[]; named: string }
/**
 * 그림 전체 — 그 위에서 끌어 효과음 자리를 네모로 표시한다. 탐지기가 손글씨 효과음을 많이 놓쳐서 손으로도 잡을 수 있게 한다.
 * 끌기는 「자리 표시」를 켠 동안만 — 긴 그림을 손가락으로 넘길 수 있게
 */
function MarkBoard({ canvas, onAdd }: { canvas: HTMLCanvasElement; onAdd: (box: Box) => void }) {
  const view = useRef<HTMLCanvasElement>(null), band = useRef<HTMLDivElement>(null), from = useRef<[number, number] | null>(null);
  const [armed, setArmed] = useState(false);
  useEffect(() => { const el = view.current; if (!el) return; el.width = canvas.width; el.height = canvas.height; el.getContext('2d')?.drawImage(canvas, 0, 0); }, [canvas]);
  const point = (e: React.PointerEvent): [number, number, DOMRect] => { const r = view.current!.getBoundingClientRect(); return [Math.min(r.width, Math.max(0, e.clientX - r.left)), Math.min(r.height, Math.max(0, e.clientY - r.top)), r]; };
  const draw = (a: [number, number], b: [number, number] | [number, number, DOMRect]) => { const el = band.current; if (!el) return; el.hidden = false; el.style.left = `${Math.min(a[0], b[0])}px`; el.style.top = `${Math.min(a[1], b[1])}px`; el.style.width = `${Math.abs(a[0] - b[0])}px`; el.style.height = `${Math.abs(a[1] - b[1])}px`; };
  const finish = (e: React.PointerEvent) => {
    const start = from.current; if (!start) return; from.current = null; if (band.current) band.current.hidden = true;
    const to = point(e), k = canvas.width / to[2].width;
    const box = { x0: Math.round(Math.min(start[0], to[0]) * k), y0: Math.round(Math.min(start[1], to[1]) * k), x1: Math.round(Math.max(start[0], to[0]) * k), y1: Math.round(Math.max(start[1], to[1]) * k) };
    if (e.type === 'pointercancel' || box.x1 - box.x0 < 10 || box.y1 - box.y0 < 10) return;
    setArmed(false); onAdd(box);
  };
  return <>
    <button type="button" className={'btn ghost sm' + (armed ? ' on' : '')} aria-pressed={armed} onClick={() => setArmed(x => !x)}><span>{t('scenebook.bubble.sfxMark')}</span></button>
    {armed ? <p className="hint">{t('scenebook.bubble.sfxMarkHint')}</p> : null}
    <div className={'sb-mark-board' + (armed ? ' is-armed' : '')}>
      <canvas ref={view} className="sb-mark-view"
        onPointerDown={e => { if (!armed) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const p = point(e); from.current = [p[0], p[1]]; draw(from.current, from.current); }}
        onPointerMove={e => { if (from.current) draw(from.current, point(e)); }} onPointerUp={finish} onPointerCancel={finish} />
      <div ref={band} className="sb-mark-band" hidden />
    </div>
  </>;
}
function BubbleEditorBody({ canvas, boxes, spare, marks, hold }: { canvas: HTMLCanvasElement; boxes: Box[]; spare: string[]; marks: Box[]; hold: EditorHold }) {
  const [texts, setTexts] = useState(() => boxes.map((_, i) => hold.texts[i] ?? ''));
  const seq = useRef(marks.length), list = useRef<HTMLDivElement>(null), focusKey = useRef<number | null>(null);
  const [rows, setRows] = useState<MarkRow[]>(() => marks.map((box, i) => ({ key: i, box, own: false, eff: { ...(hold.effects[i] || {}), face: validFace(hold.effects[i]?.face) } })));
  const [named, setNamed] = useState(hold.named);
  // 대사 번역해 보기: 번역 설정의 언어로 옮겨 칸에 넣는다 (적용을 누르기 전까지 그림은 그대로). 원문으로 돌아가면 고친 번역도 기억해 둔다
  const [lang, setLang] = useState<'src' | 'tr'>('src'), [trBusy, setTrBusy] = useState(false), orig = useRef<string[] | null>(null), done = useRef<string[] | null>(null);
  const toSource = () => { if (lang !== 'tr' || !orig.current) return; done.current = texts; setTexts(orig.current); setLang('src'); };
  const toTranslation = guard(async () => {
    if (lang === 'tr' || trBusy) return;
    if (done.current) { orig.current = texts; setTexts(done.current); setLang('tr'); return; }
    const at = texts.map((x, i) => x.trim() ? i : -1).filter(i => i >= 0), src = at.map(i => texts[i].replace(/\s+/g, ' ').trim()); if (!src.length) return;
    setTrBusy(true);
    try {
      const { translate } = await import('../translate/logic');
      // 한 번에 줄 단위로 옮기고, 줄 수가 어긋나면 한 줄씩
      let out = (await translate(src.join('\n'))).split(/\n+/).map(x => x.trim()).filter(Boolean);
      if (out.length !== src.length) out = await Promise.all(src.map(x => translate(x)));
      const next = [...texts]; at.forEach((i, k) => { next[i] = out[k] ?? next[i]; });
      orig.current = texts; done.current = next; setTexts(next); setLang('tr');
    } finally { setTrBusy(false); }
  });
  hold.texts = texts;
  hold.marks = rows.map(r => r.box);
  hold.effects = rows.map(r => r.eff);
  hold.named = named;
  const faceOpts: [string, string][] = EFFECT_FONTS.map(([id, key]) => [id, t(key)]);
  const sizeOpts: [string, string][] = EFFECT_SIZES.map(([id, key]) => [id, t(key)]);
  const anyCustom = rows.some(r => r.eff.face === 'custom');
  const patch = (key: number, f: (e: Effect) => Effect) => setRows(prev => prev.map(r => r.key === key ? { ...r, eff: f(r.eff) } : r));
  // 새로 표시한 자리: 그 칸으로 가서 바로 적게
  useEffect(() => {
    if (focusKey.current == null) return; const key = focusKey.current; focusKey.current = null;
    const inp = list.current?.querySelector<HTMLInputElement>(`[data-mark="${key}"] input`); if (!inp) return;
    inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus({ preventScroll: true });
  }, [rows.length]);
  let found = 0;
  return <>
    <p className="hint">{t('scenebook.bubble.editorHint')}</p>
    {texts.some(x => x.trim()) ? <div className="field sb-bubble-lang"><span className="field-label">{t('scenebook.bubble.lang')}</span>
      <Seg key={lang + String(trBusy)} label={t('scenebook.bubble.lang')} choices={[['src', t('scenebook.bubble.langSrc')], ['tr', trBusy ? t('scenebook.bubble.langBusy') : t('scenebook.bubble.langTr')]]} value={lang} onChange={v => { if (v === 'tr') void toTranslation(); else toSource(); }} />
      <small className="hint">{t('scenebook.bubble.langHint')}</small></div> : null}
    {boxes.length ? <div className="sb-bubble-list">
      {boxes.map((box, i) => <div className="sb-bubble-row" key={i}>
        <Peek canvas={canvas} box={box} />
        <Fld label={t('scenebook.bubble.n', { n: i + 1 })}>
          <textarea className="inp" rows={2} value={texts[i] ?? ''} onChange={e => { if (lang === 'src') done.current = null; setTexts(prev => prev.map((x, k) => k === i ? e.target.value : x)); }} />
        </Fld>
      </div>)}
    </div> : null}
    {spare.length ? <div className="sb-bubble-spare">
      <p className="hint">{t('scenebook.bubble.spare')}</p>
      {spare.map((line, i) => <p key={i}>{line}</p>)}
    </div> : null}
    <div className="sb-bubble-spare">
      <p className="hint">{t('scenebook.bubble.sfxHint')}</p>
      <div className="sb-bubble-list" ref={list}>
        {rows.map(row => {
          const eff = row.eff;
          return <div className="sb-bubble-row" key={row.key} data-mark={row.key}>
            <Peek canvas={canvas} box={row.box} />
            <div className="sb-bubble-effect">
              <Fld label={row.own ? t('scenebook.bubble.sfxOwn') : t('scenebook.bubble.sfxN', { n: ++found })}>
                <input className="inp" maxLength={8} placeholder={t('scenebook.bubble.sfxPh')} value={eff.text ?? ''} onChange={e => { const val = e.target.value; patch(row.key, x => ({ ...x, text: val })); }} />
              </Fld>
              <Fld label={t('scenebook.bubble.sfxFace')}>
                <Sel opts={faceOpts} value={eff.face || EFFECT_FONTS[0][0]} onChange={v => {
                  // 비어 있는 다른 자리도 방금 고른 글씨를 따라간다
                  setRows(prev => prev.map(r => r.key === row.key || !String(r.eff.text ?? '').trim() ? { ...r, eff: { ...r.eff, face: v } } : r));
                }} />
              </Fld>
              <Fld label={t('scenebook.bubble.sfxSize.label')}>
                <Sel opts={sizeOpts} value={eff.size ?? ''} onChange={v => patch(row.key, x => ({ ...x, size: v || undefined }))} />
              </Fld>
              <Chk label={t('scenebook.bubble.eraseOnly')} checked={!!eff.erase && !eff.text} onChange={v => patch(row.key, x => ({ ...x, erase: v }))} />
              {row.own ? <button type="button" className="btn ghost sm" onClick={() => setRows(prev => prev.filter(r => r.key !== row.key))}><span>{t('scenebook.bubble.sfxDrop')}</span></button> : null}
            </div>
          </div>;
        })}
      </div>
      {anyCustom ? <Fld label={t('scenebook.bubble.sfxNamed')} hint={t('scenebook.bubble.sfxNamedHint')}>
        <input className="inp" maxLength={100} placeholder={t('scenebook.bubble.sfxNamedPh')} value={named} onChange={e => setNamed(e.target.value.slice(0, 100))} />
      </Fld> : null}
      <MarkBoard canvas={canvas} onAdd={box => { const key = seq.current++; focusKey.current = key; setRows(prev => [...prev, { key, box, own: true, eff: { face: validFace(prev[prev.length - 1]?.eff.face) } }]); }} />
    </div>
  </>;
}

/** 큰 그림 / ⋯ 메뉴의 「말풍선 · 효과음」 편집 창. 저장했으면 true */
export async function editBubbles(m: Msg, sw: Swipe, it: Slot, v: Version): Promise<boolean> {
  const { chat } = cur();
  const ensureCurrent = () => {
    if (!chat || !cur().msgs?.includes(m) || !sw.illust?.includes(it) || !it.versions?.includes(v)) throw new Error(t('scenebook.quick.changed'));
  };
  ensureCurrent();
  const data = await Illust.dataOf(v.id);
  if (!data) throw new Error(t('scenebook.bubble.noImage'));
  const canvas = await pictureCanvas(data);
  let boxes = v.letters?.boxes, texts = v.letters?.texts ?? [], spare = v.letters?.spare ?? [], marks = v.letters?.marks, effects = v.letters?.effects ?? [];
  // 예전에 그린 페이지나, 효과음을 지금 방식으로 찾아보기 전의 그림이면 한 번 더 찾아 준다 — 이미 있는 자리는 그대로 두고 새로 찾은 자리를 뒤에 붙인다
  if (!boxes || !marks || v.letters?.scan !== 2) {
    toast(t('scenebook.bubble.searching'));
    const found = await findLettering(canvas);
    ensureCurrent();
    const apart = (a: Box, b: Box) => Math.min(a.x1, b.x1) <= Math.max(a.x0, b.x0) || Math.min(a.y1, b.y1) <= Math.max(a.y0, b.y0), kept = marks;
    marks = kept ? [...kept, ...found.marks.filter(mark => kept.every(k => apart(k, mark)))] : found.marks;
    if (!boxes) {
      boxes = found.bubbles;
      const page = v.scene?.page as Page | undefined;
      ({ texts, spare } = pairLines(boxes, pageLines(page), page ? pageCells(page, v.scene?.pageFormat || 'webtoon') : null, canvas.width, canvas.height));
    }
  }
  const finalBoxes = boxes, finalMarks = marks, finalSpare = spare;
  const hold: EditorHold = { texts: [...texts], marks: [...finalMarks], effects: [...effects], named: effects.find(e => e?.named)?.named ?? '' };
  return new Promise<boolean>(resolve => {
    let saved = false, busy = false;
    openModal({
      title: t('scenebook.bubble.title'),
      cls: 'col sb-bubble-dlg',
      onClose: () => resolve(saved),
      actions: [
        { label: t('common.cancel'), cls: 'ghost' },
        {
          label: t('common.apply'), ic: 'check', cls: 'primary',
          onclick: async () => {
            if (busy) return false;
            busy = true;
            try {
              ensureCurrent();
              const nextTexts = hold.texts.map(x => String(x ?? '').replace(/\s+/g, ' ').trim());
              const customNamed = hold.named.trim().slice(0, 100);
              const nextMarks = hold.marks.map(plainBox);
              const nextEffects: Effect[] = nextMarks.map((_, i) => {
                const raw = hold.effects[i], text = String(raw?.text ?? '').replace(/\s+/g, '').slice(0, 8), face = validFace(raw?.face);
                return text ? { text, face, ...sizeOf(raw), ...(face === 'custom' && customNamed ? { named: customNamed } : {}) } : raw?.erase ? { erase: true } : {};
              });
              const before = { lettered: v.lettered, letters: v.letters };
              const next = await renderLettered(chat!.id, data, finalBoxes, nextTexts, finalSpare, nextMarks, nextEffects);
              v.lettered = next.id;
              v.letters = next.letters;
              try {
                await chatApi.save();
              } catch (e) {
                await Illust.remove(next.id).catch(() => { });
                if (before.lettered) v.lettered = before.lettered; else delete v.lettered;
                if (before.letters) v.letters = before.letters; else delete v.letters;
                throw e;
              }
              if (before.lettered && before.lettered !== next.id) await Illust.remove(before.lettered).catch(() => { });
              saved = true;
              refreshFig(it.slotId);
              chatApi.redraw();
              toast(t('scenebook.bubble.saved'), 'ok');
            } catch (e) {
              toast(errText(e), 'err');
              return false;
            } finally { busy = false; }
          },
        },
      ],
    }, () => <BubbleEditorBody canvas={canvas} boxes={finalBoxes} spare={finalSpare} marks={finalMarks} hold={hold} />);
  });
}
