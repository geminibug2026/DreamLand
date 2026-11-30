// ════════ 말풍선 · 효과음 적용 및 편집 창 ════════
// 원본 그림은 갤러리에 그대로 두고, 글자를 넣은 사본은 'illust-lettered' 로 보관함에 따로 저장해 채팅 · 큰 그림 · 비교 · 내보내기에만 보여 준다.
import { useEffect, useRef, useState } from 'react';
import { Chk, Fld, Sel, openModal } from './parts';
import { EFFECT_FONTS, bubbleFont, effectFont, encodeLettered, findLettering, letter, pairLines, pictureCanvas, readyFont } from './lettering';
import { pageCells, pageLines, type Page } from './comic';
import { flow, refreshFig } from './live';
import { Illust } from './illust';
import { cur, errText } from './util';
import type { Box, Effect, Letters, Msg, Scene, Slot, Swipe, Version } from './types';
import { toast } from '../ui';
import { chatApi } from '../chat/actions';
import * as C from '../lib/core';
import { t } from '../i18n';

const plainBox = ({ x0, y0, x1, y1 }: Box): Box => ({ x0, y0, x1, y1 });
const validFace = (id?: string) => EFFECT_FONTS.some(([k]) => k === id) ? id! : EFFECT_FONTS[0][0];
const cleanEffect = (e?: Effect): Effect => {
  if (e?.text) {
    const face = validFace(e.face);
    return { text: e.text, face, ...(face === 'custom' && e.named ? { named: String(e.named).slice(0, 100) } : {}) };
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

interface EditorHold { texts: string[]; effects: Effect[]; named: string }
function BubbleEditorBody({ canvas, boxes, spare, marks, hold }: { canvas: HTMLCanvasElement; boxes: Box[]; spare: string[]; marks: Box[]; hold: EditorHold }) {
  const [texts, setTexts] = useState(() => boxes.map((_, i) => hold.texts[i] ?? ''));
  const [effects, setEffects] = useState<Effect[]>(() => marks.map((_, i) => ({ ...(hold.effects[i] || {}), face: validFace(hold.effects[i]?.face) })));
  const [named, setNamed] = useState(hold.named);
  hold.texts = texts;
  hold.effects = effects;
  hold.named = named;
  const faceOpts: [string, string][] = EFFECT_FONTS.map(([id, key]) => [id, t(key)]);
  const anyCustom = effects.some(e => e.face === 'custom');
  return <>
    <p className="hint">{t('scenebook.bubble.editorHint')}</p>
    {boxes.length ? <div className="sb-bubble-list">
      {boxes.map((box, i) => <div className="sb-bubble-row" key={i}>
        <Peek canvas={canvas} box={box} />
        <Fld label={t('scenebook.bubble.n', { n: i + 1 })}>
          <textarea className="inp" rows={2} value={texts[i] ?? ''} onChange={e => setTexts(prev => prev.map((x, k) => k === i ? e.target.value : x))} />
        </Fld>
      </div>)}
    </div> : null}
    {spare.length ? <div className="sb-bubble-spare">
      <p className="hint">{t('scenebook.bubble.spare')}</p>
      {spare.map((line, i) => <p key={i}>{line}</p>)}
    </div> : null}
    {marks.length ? <div className="sb-bubble-spare">
      <p className="hint">{t('scenebook.bubble.sfxHint')}</p>
      <div className="sb-bubble-list">
        {marks.map((box, i) => {
          const eff = effects[i] || {};
          return <div className="sb-bubble-row" key={i}>
            <Peek canvas={canvas} box={box} />
            <div className="sb-bubble-effect">
              <Fld label={t('scenebook.bubble.sfxN', { n: i + 1 })}>
                <input className="inp" maxLength={8} placeholder={t('scenebook.bubble.sfxPh')} value={eff.text ?? ''} onChange={e => {
                  const val = e.target.value;
                  setEffects(prev => prev.map((x, k) => k === i ? { ...x, text: val } : x));
                }} />
              </Fld>
              <Fld label={t('scenebook.bubble.sfxFace')}>
                <Sel opts={faceOpts} value={eff.face || EFFECT_FONTS[0][0]} onChange={v => {
                  // 비어 있는 다른 후보도 방금 고른 글씨를 따라간다
                  setEffects(prev => prev.map((x, k) => k === i || !String(x.text ?? '').trim() ? { ...x, face: v } : x));
                }} />
              </Fld>
              <Chk label={t('scenebook.bubble.eraseOnly')} checked={!!eff.erase && !eff.text} onChange={v => {
                setEffects(prev => prev.map((x, k) => k === i ? { ...x, erase: v } : x));
              }} />
            </div>
          </div>;
        })}
      </div>
      {anyCustom ? <Fld label={t('scenebook.bubble.sfxNamed')} hint={t('scenebook.bubble.sfxNamedHint')}>
        <input className="inp" maxLength={100} placeholder={t('scenebook.bubble.sfxNamedPh')} value={named} onChange={e => setNamed(e.target.value.slice(0, 100))} />
      </Fld> : null}
    </div> : null}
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
  // 예전에 그린 페이지나 효과음 탐지 전 그림이면 한 번 더 찾아 준다
  if (!boxes || !marks) {
    toast(t('scenebook.bubble.searching'));
    const found = await findLettering(canvas);
    ensureCurrent();
    marks = found.marks;
    if (!boxes) {
      boxes = found.bubbles;
      const page = v.scene?.page as Page | undefined;
      ({ texts, spare } = pairLines(boxes, pageLines(page), page ? pageCells(page, v.scene?.pageFormat || 'webtoon') : null, canvas.width, canvas.height));
    }
    if (!boxes.length && !marks.length) {
      toast(t('scenebook.bubble.noneFound'));
      return false;
    }
  }
  const finalBoxes = boxes, finalMarks = marks, finalSpare = spare;
  const hold: EditorHold = { texts: [...texts], effects: [...effects], named: effects.find(e => e?.named)?.named ?? '' };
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
              const nextEffects: Effect[] = finalMarks.map((_, i) => {
                const raw = hold.effects[i], text = String(raw?.text ?? '').replace(/\s+/g, '').slice(0, 8), face = validFace(raw?.face);
                return text ? { text, face, ...(face === 'custom' && customNamed ? { named: customNamed } : {}) } : raw?.erase ? { erase: true } : {};
              });
              const before = { lettered: v.lettered, letters: v.letters };
              const next = await renderLettered(chat!.id, data, finalBoxes, nextTexts, finalSpare, finalMarks, nextEffects);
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
