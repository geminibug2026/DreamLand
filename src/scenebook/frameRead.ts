// 삽화 액자: 가져온 액자 그림(가운데가 투명한 PNG · WebP)에서 창을 찾는다 — 작업실에서 액자를 가져올 때만 쓰므로 그때 받는다 (켤 때 싣지 않게)
import type { FrameRec } from './types';
import { t } from '../i18n';

/** 가운데가 투명한 PNG · WebP 에서 창의 위치와 모양을 찾는다 */
export async function readFrameImage(file: File): Promise<Pick<FrameRec, 'data' | 'width' | 'height' | 'window' | 'mask' | 'name'>> {
  if (!file || !['image/png', 'image/webp'].includes(file.type) || file.size > 6 * 1024 * 1024) throw new Error(t('scenebook.frames.pickFile'));
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height)), w = Math.max(8, Math.round(bitmap.width * scale)), h = Math.max(8, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const context = canvas.getContext('2d', { willReadFrequently: true })!; context.drawImage(bitmap, 0, 0, w, h);
    const alpha = context.getImageData(0, 0, w, h).data, clear = (i: number) => alpha[i * 4 + 3] < 110;
    // 가운데에서 시작하고, 가운데가 그림으로 덮여 있으면 가장 가까운 투명한 점에서 시작한다
    let start = -1, best = Infinity; const cx = w >> 1, cy = h >> 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (d < best && clear(y * w + x)) { best = d; start = y * w + x; } }
    if (start < 0) throw new Error(t('scenebook.frames.noWindow'));
    const inside = new Uint8Array(w * h), stack = [start]; inside[start] = 1; let x0 = w, y0 = h, x1 = 0, y1 = 0, area = 0, edge = false;
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w; area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (!x || !y || x === w - 1 || y === h - 1) edge = true;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !inside[j] && clear(j)) { inside[j] = 1; stack.push(j); }
    }
    if (edge || area < w * h * .08) throw new Error(t('scenebook.frames.windowNotFound'));
    // 창 모양 (창의 테두리 상자만큼 잘라 둔다) — 삽화가 액자 그림 밖으로 비치지 않게 한다
    const mw = x1 - x0 + 1, mh = y1 - y0 + 1, mask = document.createElement('canvas'); mask.width = mw; mask.height = mh;
    const mc = mask.getContext('2d')!, pixels = mc.createImageData(mw, mh);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      const i = (y + y0) * w + x + x0; let on = inside[i];
      if (!on) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < w * h && inside[j]) { on = 1; break; }   // 한 점 넓혀서 삽화가 액자의 부드러운 가장자리 밑으로 들어가게
      pixels.data[(y * mw + x) * 4 + 3] = on ? 255 : 0;
    }
    mc.putImageData(pixels, 0, 0);
    const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error(t('scenebook.frames.readFail'))); reader.readAsDataURL(file); });
    return { data, width: bitmap.width, height: bitmap.height, window: [x0 / w, y0 / h, mw / w, mh / h].map(v => Number(v.toFixed(4))), mask: mask.toDataURL('image/png'), name: String(file.name ?? t('scenebook.frames.defaultName')).replace(/\.[^.]+$/, '').slice(0, 40) || t('scenebook.frames.defaultName') };
  } finally { bitmap.close(); }
}
