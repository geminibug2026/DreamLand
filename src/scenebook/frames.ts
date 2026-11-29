// ── Dreamland 삽화: 삽화 액자 (기본 · 없음 · 라인 · 선 장식 8종 · 가져온 액자 그림) ──
// 액자 그림은 이 기기의 보관함(IndexedDB)에 두고, 설정에는 고른 액자의 id 만 남긴다. 화면 표시만 바꾸며 그림 원본은 그대로다.
// 옛 js/scenebook-frames.js 를 옮긴 것. applyFrame 은 DOM 을 건드리는 대신 무엇을 씌울지 알려 주는 frameLayout 이 되었다
import type { CSSProperties } from 'react';
import { FRAMES } from './framing';
import { ORNAMENTS, INKS, ORNAMENT_PAD, ornamentParts } from './ornaments';
import type { FrameRec } from './types';
import * as C from '../lib/core';
import { t } from '../i18n';

export const FRAME_OWNER = 'illust:frames';
const store = new Map<string, FrameRec>();   // id → { id, name, data, width, height, window:[x,y,w,h], mask }
let loading: Promise<void> | null = null;
export const Frames = {
  /** 저장된 액자 그림을 읽어 둔다 (한 번만) */
  load() { return loading ||= C.DB.byOwner(FRAME_OWNER, { wait: false }).then(list => { for (const f of list) if (f.kind === 'illust-frame') store.set(f.id, f as unknown as FrameRec); }).catch(e => console.warn('[삽화 액자]', e)); },
  list: () => [...store.values()].sort((a, b) => (a.ts || 0) - (b.ts || 0)),
  get: (id: string) => store.get(id),
  async add(file: File): Promise<FrameRec> {
    if (store.size >= 24) throw new Error(t('scenebook.frames.max'));
    const { readFrameImage } = await import('./frameRead');   // 액자 그림을 읽는 코드는 처음 가져올 때 받는다 (켤 때 싣지 않게)
    const rec: FrameRec = { id: C.uid(), owner: FRAME_OWNER, kind: 'illust-frame', ...await readFrameImage(file), ts: C.now() };
    await C.DB.put('assets', rec); store.set(rec.id, rec); return rec;
  },
  async remove(id: string) { await C.DB.del('assets', id); store.delete(id); },
};

export const validFrame = (id: unknown) => FRAMES.some(([x]) => x === id) || ORNAMENTS.some(([x]) => `art:${x}` === id) || (String(id ?? '').startsWith('image:') && store.has(String(id).slice(6)));

export interface FrameLayout {
  /** figure 의 data-frame 값 */
  frame: string;
  wrapStyle?: CSSProperties; picStyle?: CSSProperties;
  /** 선 장식 (wrap 안, 그림 뒤에 놓는 <svg class="sb-ornament">) */
  ornament?: { viewBox: string; inner: string } | null;
  /** 가져온 액자 그림 (wrap 안, 그림 뒤에 놓는 <img class="sb-frame-art">) */
  art?: string;
}
/** 그림 한 장을 어떻게 꾸밀지. width · height 는 그림의 픽셀 크기 (옛 applyFrame 이 요소에 하던 일을 값으로 돌려준다) */
export function frameLayout(width: number, height: number, config: { frame?: string; frameWide?: string; frameInk?: string }): FrameLayout {
  let id = String(config.frame || 'soft');
  if (width > height && config.frameWide && validFrame(config.frameWide)) id = config.frameWide;
  if (id.startsWith('art:')) {
    const wrapStyle: Record<string, string> = { padding: `${ORNAMENT_PAD * 100}%` };
    if (INKS.some(([ink]) => ink && ink === config.frameInk)) wrapStyle['--sb-ink'] = String(config.frameInk);
    return { frame: 'art', wrapStyle: wrapStyle as CSSProperties, ornament: ornamentParts(id.slice(4), width, height) };
  }
  const frame = id.startsWith('image:') && store.get(id.slice(6));
  if (frame && /^data:image\/(png|webp);base64,/.test(frame.data) && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(String(frame.mask)) && Array.isArray(frame.window) && frame.window.length === 4 && frame.window.every(Number.isFinite)) {   // 깨진 액자는 액자 없이 (마스크는 CSS url() 로 들어가므로 base64 PNG 만)
    const [x, y, w, h] = frame.window;
    return { frame: 'image', wrapStyle: { aspectRatio: `${frame.width} / ${frame.height}` }, art: frame.data,
      picStyle: { position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, maskImage: `url("${frame.mask}")`, WebkitMaskImage: `url("${frame.mask}")` } };
  }
  return { frame: FRAMES.some(([x]) => x === id) ? id : 'soft' };
}
/** 선택기에 늘어놓을 액자 목록 */
export const frameChoices = (): { id: string; label: string; custom?: FrameRec }[] => [...FRAMES.map(([id, label]) => ({ id, label: t(label) })), ...ORNAMENTS.map(([id, label]) => ({ id: `art:${id}`, label: t(label) })), ...Frames.list().map(f => ({ id: `image:${f.id}`, label: f.name, custom: f }))];

// 빈 브라우저로 켠 뒤 그림을 뒤에서 다 가져왔으면 다시 읽는다 (그동안은 기다리지 않고 있는 것만 보였다)
C.on('data:hydrated', () => { loading = null; });
