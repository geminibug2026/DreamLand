// ════════ 말풍선 대사 · 효과음 식자 ════════
// 그림 모델이 그린 말풍선 안의 뭉개진 글자를 지우고 답변의 대사를 또렷한 글자로 다시 써넣는다.
// 말풍선 밖에서 찾은 효과음 후보도 사용자가 원하면 지우거나 손글씨로 다시 쓴다 (자동으로는 손대지 않는다).
// 감지기(vendor/bubbles/, 약 26MB)는 처음 쓸 때 한 번만 동적으로 불러오고, Web Worker(proxy)에서 돌아 화면이 멈추지 않는다.
import { dataToBlob } from '../lib/blobUrl';
import type { Cell, PageLine } from './comic';
import type { Box, Effect } from './types';

/** 채팅 · 큰 그림 · 비교 · 내보내기에 보여 줄 그림 id (글자를 넣은 사본이 있으면 그것, 없으면 원본) */
export const shownId = (v?: { id?: string; lettered?: string } | null): string => v?.lettered || v?.id || '';
/** 슬롯에서 지금 보고 있는 버전의 보여 줄 그림 id */
export const slotShownId = (it?: { id?: string; sel?: number; versions?: { id?: string; lettered?: string }[] } | null): string => {
  if (!it) return '';
  const v = it.versions?.[it.sel ?? 0];
  return v?.lettered || v?.id || it.id || '';
};

const SIDE = 640, MIN_SCORE = .45, MARK_SCORE = .05;
const baseUrl = () => new URL('vendor/bubbles/', document.baseURI);

interface OrtTensor { data: ArrayLike<number | bigint> }
interface OrtSession { run(feeds: Record<string, unknown>): Promise<Record<string, OrtTensor>> }
interface OrtModule {
  env: { wasm: { wasmPaths: string; numThreads: number; proxy: boolean } };
  Tensor: new (type: string, data: Float32Array | BigInt64Array, dims: number[]) => unknown;
  InferenceSession: { create(url: string, opts: Record<string, unknown>): Promise<OrtSession> };
}

let loading: Promise<{ ort: OrtModule; session: OrtSession }> | null = null;
async function detector() {
  loading ??= (async () => {
    const base = baseUrl();
    const ort = await import(/* @vite-ignore */ new URL('ort.wasm.min.mjs', base).href) as OrtModule;
    ort.env.wasm.wasmPaths = base.href; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = true;
    const session = await ort.InferenceSession.create(new URL('detector.onnx', base).href, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return { ort, session };
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

const overlap = (a: Box, b: Box) => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - i);
};

/** 읽는 순서대로 찾은 말풍선(`bubbles`)과 말풍선 밖 글자 후보(`marks`, 효과음 등) */
export async function findLettering(source: HTMLCanvasElement): Promise<{ bubbles: Box[]; marks: Box[] }> {
  const { ort, session } = await detector(), W = source.width, H = source.height;
  const small = document.createElement('canvas'); small.width = small.height = SIDE;
  const sctx = small.getContext('2d', { willReadFrequently: true })!; sctx.imageSmoothingQuality = 'high'; sctx.drawImage(source, 0, 0, SIDE, SIDE);
  const { data } = sctx.getImageData(0, 0, SIDE, SIDE), plane = SIDE * SIDE, input = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) { input[i] = data[i * 4] / 255; input[plane + i] = data[i * 4 + 1] / 255; input[plane * 2 + i] = data[i * 4 + 2] / 255; }
  const out = await session.run({ images: new ort.Tensor('float32', input, [1, 3, SIDE, SIDE]), orig_target_sizes: new ort.Tensor('int64', BigInt64Array.from([BigInt(SIDE), BigInt(SIDE)]), [1, 2]) });
  const labels = out.labels.data, boxes = out.boxes.data, scores = out.scores.data;
  const found: (Box & { kind: number; score: number; written?: boolean })[] = [];
  for (let i = 0; i < scores.length; i++) {
    const score = Number(scores[i]), kind = Number(labels[i]);
    if (score < (kind === 2 ? MARK_SCORE : MIN_SCORE)) continue;
    const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
    found.push({ kind, score, x0: clamp(Number(boxes[i * 4]) / SIDE * W, W), y0: clamp(Number(boxes[i * 4 + 1]) / SIDE * H, H), x1: clamp(Number(boxes[i * 4 + 2]) / SIDE * W, W), y1: clamp(Number(boxes[i * 4 + 3]) / SIDE * H, H) });
  }
  const bubbles: (Box & { written?: boolean })[] = [];
  for (const box of found.filter(f => f.kind === 0).sort((a, b) => b.score - a.score)) {
    if (box.x1 - box.x0 < 12 || box.y1 - box.y0 < 12 || bubbles.some(kept => overlap(kept, box) > .5)) continue;
    bubbles.push(box);
  }
  for (const text of found.filter(f => f.kind === 1)) {
    const cx = (text.x0 + text.x1) / 2, cy = (text.y0 + text.y1) / 2;
    const home = bubbles.find(b => cx > b.x0 && cx < b.x1 && cy > b.y0 && cy < b.y1);
    if (home) home.written = true;
  }
  const marks: Box[] = [];
  const inside = (a: Box, b: Box) => { const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return w > 0 && h > 0 ? w * h / ((a.x1 - a.x0) * (a.y1 - a.y0)) : 0; };
  for (const box of found.filter(f => f.kind === 2).sort((a, b) => b.score - a.score)) {
    const w = box.x1 - box.x0, h = box.y1 - box.y0;
    if (w < 10 || h < 10 || w > W * .6 || h > H * .3 || marks.length >= 8) continue;
    if (bubbles.some(b => inside(box, b) > .3) || marks.some(kept => inside(box, kept) > .5 || inside(kept, box) > .5)) continue;
    marks.push(box);
  }
  // 위 → 아래, 비슷한 높이면 왼쪽 → 오른쪽
  const order = (a: Box, b: Box) => { const ay = (a.y0 + a.y1) / 2, by = (b.y0 + b.y1) / 2; return Math.abs(ay - by) < Math.min(a.y1 - a.y0, b.y1 - b.y0) * .4 ? a.x0 - b.x0 : ay - by; };
  const plain = ({ x0, y0, x1, y1 }: Box): Box => ({ x0, y0, x1, y1 });
  return { bubbles: bubbles.sort(order).map(plain), marks: marks.sort(order).map(plain) };
}
export const findBubbles = async (source: HTMLCanvasElement) => (await findLettering(source)).bubbles;

interface Inside { x0: number; y0: number; w: number; h: number; mask: Uint8Array; paper: [number, number, number]; area: number }
/** 말풍선 안쪽 영역과 바탕색 찾기 */
function bubbleInside(pixels: Uint8ClampedArray, W: number, H: number, box: Box): Inside | null {
  const x0 = Math.max(0, box.x0 - 2), y0 = Math.max(0, box.y0 - 2), x1 = Math.min(W, box.x1 + 2), y1 = Math.min(H, box.y1 + 2), w = x1 - x0, h = y1 - y0;
  const at = (x: number, y: number) => ((y0 + y) * W + x0 + x) * 4;
  // 말풍선 가운데에서 가장 많은 색이 바탕색
  const bins = new Map<number, [number, number, number, number]>(), mx0 = Math.floor(w * .2), mx1 = Math.ceil(w * .8), my0 = Math.floor(h * .2), my1 = Math.ceil(h * .8);
  for (let y = my0; y < my1; y++) for (let x = mx0; x < mx1; x++) {
    const i = at(x, y), key = (pixels[i] >> 4) << 8 | (pixels[i + 1] >> 4) << 4 | pixels[i + 2] >> 4;
    const bin = bins.get(key) ?? [0, 0, 0, 0]; bin[0]++; bin[1] += pixels[i]; bin[2] += pixels[i + 1]; bin[3] += pixels[i + 2]; bins.set(key, bin);
  }
  const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0]; if (!top) return null;
  const paper: [number, number, number] = [top[1] / top[0], top[2] / top[0], top[3] / top[0]];
  const near = (x: number, y: number, limit: number) => { const i = at(x, y), r = pixels[i] - paper[0], g = pixels[i + 1] - paper[1], b = pixels[i + 2] - paper[2]; return r * r + g * g + b * b < limit; };
  // 1 = 가운데서 이어진 바탕, 2 = 바탕에 둘러싸인 글자, 0 = 바깥
  const mask = new Uint8Array(w * h), stack: number[] = [];
  for (let y = my0; y < my1; y++) for (let x = mx0; x < mx1; x++) if (near(x, y, 900)) { mask[y * w + x] = 1; stack.push(y * w + x); }
  while (stack.length) {
    const p = stack.pop()!, px = p % w, py = (p - px) / w;
    for (const [nx, ny] of [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || mask[ny * w + nx] || !near(nx, ny, 3600)) continue;
      mask[ny * w + nx] = 1; stack.push(ny * w + nx);
    }
  }
  const outside = new Uint8Array(w * h);
  const seed = (x: number, y: number) => { const p = y * w + x; if (!mask[p] && !outside[p]) { outside[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { seed(x, 0); seed(x, h - 1); } for (let y = 0; y < h; y++) { seed(0, y); seed(w - 1, y); }
  while (stack.length) {
    const p = stack.pop()!, px = p % w, py = (p - px) / w;
    for (const [nx, ny] of [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]]) if (nx >= 0 && ny >= 0 && nx < w && ny < h) seed(nx, ny);
  }
  let area = 0; for (let p = 0; p < mask.length; p++) { if (!mask[p] && !outside[p]) mask[p] = 2; if (mask[p]) area++; }
  if (area < w * h * .15) return null;
  return { x0, y0, w, h, mask, paper, area };
}

/** 말풍선 안 글자 지우기: 단색 말풍선은 테두리 옆 얇은 띠만 남기고 안쪽을 통째로 칠해 잔상을 없애고, 그라데이션 말풍선은 글자 자리만 양옆 색으로 잇는다 */
function wipe(pixels: Uint8ClampedArray, W: number, inside: Inside) {
  const { x0, y0, w, h, mask, paper } = inside, index = (p: number) => ((y0 + (p - p % w) / w) * W + x0 + p % w) * 4;
  let count = 0, square = 0; const sum = [0, 0, 0];
  for (let p = 0; p < mask.length; p++) {
    if (mask[p] !== 1) continue;
    const i = index(p), r = pixels[i] - paper[0], g = pixels[i + 1] - paper[1], b = pixels[i + 2] - paper[2];
    if (r * r + g * g + b * b > 400) continue;
    count++; sum[0] += pixels[i]; sum[1] += pixels[i + 1]; sum[2] += pixels[i + 2]; square += r * r + g * g + b * b;
  }
  const flat = count > inside.area * .55 && Math.sqrt(square / Math.max(1, count)) < 9, fill = count ? sum.map(v => Math.round(v / count)) : paper;
  const rim = 3, depth = new Uint8Array(w * h); let ring: number[] = [];
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) continue;
    const px = p % w, py = (p - px) / w;
    if (px === 0 || py === 0 || px === w - 1 || py === h - 1 || !mask[p - 1] || !mask[p + 1] || !mask[p - w] || !mask[p + w]) { depth[p] = 1; ring.push(p); }
  }
  for (let d = 2; d <= rim; d++) {
    const next: number[] = [];
    for (const p of ring) { const px = p % w; for (const n of [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, p - w, p + w]) if (n >= 0 && n < mask.length && mask[n] && !depth[n]) { depth[n] = d; next.push(n); } }
    ring = next;
  }
  const grow = flat ? 3 : 2, cover = new Uint8Array(w * h);
  for (let p = 0; p < mask.length; p++) {
    if (flat && mask[p] && !depth[p]) cover[p] = 1;
    if (mask[p] !== 2) continue;
    const px = p % w, py = (p - px) / w;
    for (let dy = -grow; dy <= grow; dy++) for (let dx = -grow; dx <= grow; dx++) { const nx = px + dx, ny = py + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[ny * w + nx]) cover[ny * w + nx] = 1; }
  }
  if (flat) {
    for (let p = 0; p < mask.length; p++) if (cover[p]) { const i = index(p); pixels[i] = fill[0]; pixels[i + 1] = fill[1]; pixels[i + 2] = fill[2]; }
    return;
  }
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (!cover[y * w + x]) { x++; continue; }
      let end = x; while (end < w && cover[y * w + end]) end++;
      const pick = (at: number) => at >= 0 && at < w && mask[y * w + at] === 1 ? ((y0 + y) * W + x0 + at) * 4 : -1;
      const a = pick(x - 3) >= 0 ? pick(x - 3) : pick(x - 1), b = pick(end + 2) >= 0 ? pick(end + 2) : pick(end);
      for (let k = x; k < end; k++) {
        const i = ((y0 + y) * W + x0 + k) * 4, s = end - x > 1 ? (k - x) / (end - x - 1) : 0;
        for (let c = 0; c < 3; c++) { const left = a >= 0 ? pixels[a + c] : b >= 0 ? pixels[b + c] : paper[c], right = b >= 0 ? pixels[b + c] : left; pixels[i + c] = Math.round(left + (right - left) * s); }
      }
      x = end;
    }
  }
}

function rows(inside: Inside) {
  const { w, h, mask } = inside, xs: number[] = [], ys: number[] = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (mask[y * w + x]) { xs.push(x); ys.push(y); }
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const cx = xs[xs.length >> 1] ?? (w >> 1), cy = ys[ys.length >> 1] ?? (h >> 1);
  const left = new Int32Array(h).fill(-1), right = new Int32Array(h).fill(-1);
  for (let y = 0; y < h; y++) {
    if (!mask[y * w + cx]) continue;
    let l = cx, r = cx; while (l > 0 && mask[y * w + l - 1]) l--; while (r < w - 1 && mask[y * w + r + 1]) r++;
    left[y] = l; right[y] = r;
  }
  return { cx, cy, left, right };
}
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
function wrap(tokens: string[], measure: (v: string) => number, limit: (k: number) => number, count: number, cap = Infinity, sep = ' '): string[] | null {
  const lines: string[] = []; let line = '';
  for (const token of tokens) {
    const max = Math.min(cap, limit(lines.length)), next = line ? `${line}${sep}${token}` : token;
    if (measure(next) <= max) { line = next; continue; }
    if (!line || lines.length + 1 >= count) return null;
    lines.push(line); line = token;
    if (measure(line) > Math.min(cap, limit(lines.length))) return null;
  }
  if (line) lines.push(line);
  return lines.length <= count ? lines : null;
}

export interface FontSpec { family: string; weight: number; web?: string; scale?: number }
function fit(ctx: CanvasRenderingContext2D, inside: Inside, text: string, font: FontSpec, largest: number, smallest: number) {
  const { cx, cy, left, right } = rows(inside), { h } = inside;
  const attempt = (size: number, tokens: string[]) => {
    ctx.font = `${font.weight} ${size}px ${font.family}`;
    const measure = (value: string) => ctx.measureText(value).width, lineHeight = size * 1.24, pad = Math.max(3, size * .45);
    for (let count = 1; count <= 8; count++) {
      const top = cy - count * lineHeight / 2; if (top < 0 || top + count * lineHeight > h) break;
      const room = (k: number) => {
        let half = Infinity;
        for (let y = Math.floor(top + k * lineHeight); y < Math.ceil(top + (k + 1) * lineHeight); y++) { if (left[y] < 0) return 0; half = Math.min(half, cx - left[y], right[y] - cx); }
        return Math.max(0, half * 2 - pad * 2);
      };
      let lines = wrap(tokens, measure, room, count); if (!lines) continue;
      let low = Math.max(...tokens.map(measure)), high = Math.max(...lines.map(measure));
      for (let i = 0; i < 7 && high - low > 2; i++) { const mid = (low + high) / 2, tried = wrap(tokens, measure, room, count, mid); if (tried) { lines = tried; high = mid; } else low = mid; }
      return { size, lineHeight, lines, top };
    }
    return null;
  };
  const tokens = words(text);
  for (let size = largest; size >= smallest; size -= Math.max(1, size * .06)) { const done = attempt(Math.round(size), tokens); if (done) return { ...done, cx, loose: false }; }
  return { ...(attempt(smallest, [...text.replace(/\s+/g, ' ').trim()]) ?? { size: smallest, lineHeight: smallest * 1.24, lines: [text], top: cy - smallest * .62 }), cx, loose: true };
}

// ── 일본어 세로쓰기 ── 가나가 든 대사는 일본 만화처럼 오른쪽 줄부터 위에서 아래로 쓴다
const KANA = /[\u3040-\u30ff]/;
export const isVertical = (text: string) => KANA.test(text);
/** 줄 첫머리에 오면 안 되는 글자 (문장부호 · 작은 가나 · 장음 · 닫는 괄호 · 문장 끝 조사는 앞말에 붙인다) */
const NO_HEAD = new Set([...'、。，．・：；！？!?…‥ーっゃゅょぁぃぅぇぉッャュョァィゥェォ」』）〉》】'] );
const BREAK_AFTER = new Set([...'、。！？!? 　…」』']);
/** 세로로 쓸 때 모양을 바꾸는 글자 */
const UPRIGHT: Record<string, string> = { 'ー': '丨', '―': '丨', '-': '丨', '…': '︙', '‥': '︰', '「': '﹁', '」': '﹂', '『': '﹃', '』': '﹄', '（': '︵', '）': '︶', '(': '︵', ')': '︶', '〜': '≀', '~': '≀' };
/** 한 줄에 rows 글자까지 — 문장부호 · 띄어쓰기 뒤에서 끊기를 좋아하고, 줄 첫머리 금칙 글자는 앞줄로 붙인다 */
function columns(text: string, rows: number): string[] {
  const chars = [...text.replace(/\s+/g, ' ').trim()], out: string[][] = []; let col: string[] = [];
  for (const ch of chars) {
    if (col.length >= rows) {
      if (NO_HEAD.has(ch) && col.length <= rows) { col.push(ch); continue; }   // 금칙 글자 하나는 줄 끝에 매단다
      let cut = -1; for (let k = col.length - 1; k >= Math.ceil(col.length / 2); k--) if (BREAK_AFTER.has(col[k])) { cut = k + 1; break; }
      if (cut > 0 && cut < col.length) { out.push(col.slice(0, cut)); col = col.slice(cut); } else { out.push(col); col = []; }
    }
    if (ch === ' ' && !col.length) continue;
    col.push(ch);
  }
  if (col.length) out.push(col);
  return out.map(c => c.join('').trim()).filter(Boolean);
}
/** 말풍선 속을 세로 줄로 채울 가장 큰 글씨 크기. 말풍선 가운데 네모(타원 안쪽)에 들어가야 한다 */
function fitVertical(ctx: CanvasRenderingContext2D, inside: Inside, text: string, font: FontSpec, largest: number, smallest: number) {
  const { cx, cy, left, right } = rows(inside); if (left[cy] < 0) return null;
  let top = cy, bottom = cy; while (top > 0 && left[top - 1] >= 0) top--; while (bottom < inside.h - 1 && left[bottom + 1] >= 0) bottom++;
  const tall = (bottom - top) * .82, wide = Math.max(0, Math.min(cx - left[cy], right[cy] - cx) * 2) * .8;
  for (let size = largest; size >= smallest; size -= Math.max(1, size * .06)) {
    const sz = Math.round(size), per = Math.floor(tall / (sz * 1.04)); if (per < 2) continue;
    const cols = columns(text, per), gap = sz * 1.18;
    if (cols.length * gap <= wide) { ctx.font = `${font.weight} ${sz}px ${font.family}`; return { size: sz, cols, gap, per, cx, cy, top: cy - Math.max(...cols.map(c => [...c].length)) * sz * 1.04 / 2 }; }
  }
  return null;
}
function drawVertical(ctx: CanvasRenderingContext2D, x0: number, y0: number, v: NonNullable<ReturnType<typeof fitVertical>>, font: FontSpec) {
  ctx.font = `${font.weight} ${v.size}px ${font.family}`;
  const step = v.size * 1.04, right = x0 + v.cx + (v.cols.length - 1) * v.gap / 2;
  v.cols.forEach((col, k) => {
    const x = right - k * v.gap;
    [...col].forEach((ch, j) => {
      const y = y0 + v.top + (j + .5) * step;
      // 、 。 은 칸의 오른쪽 위에
      if (ch === '、' || ch === '。') ctx.fillText(ch, x + v.size * .32, y - v.size * .32);
      else ctx.fillText(UPRIGHT[ch] ?? ch, x, y);
    });
  });
}

/** 대사를 감싸는 둥근 말풍선 — 원래 말풍선 가운데에, 그림 밖으로 나가지 않게. 줄바꿈은 가로가 세로의 두 배 조금 못 되는 타원에 가깝게 */
function ownBubble(ctx: CanvasRenderingContext2D, box: Box, inside: Inside | null, text: string, font: FontSpec, size: number, W: number, H: number) {
  ctx.font = `${font.weight} ${size}px ${font.family}`;
  // 띄어쓰기 없는 긴 말(일본어 · 중국어)은 글자 단위로 나눈다
  const spaced = words(text), bare = spaced.length === 1 && [...text].length > 6, tokens = bare ? [...spaced[0]] : spaced, sep = bare ? '' : ' ';
  const measure = (v: string) => ctx.measureText(v).width, lineHeight = size * 1.24, widest = Math.max(...tokens.map(measure)), whole = measure(tokens.join(sep));
  let best: { lines: string[]; w: number; h: number; off: number } | null = null;
  for (let limit = widest; limit <= whole + 1; limit += Math.max(4, size * .5)) {
    const lines = wrap(tokens, measure, () => limit, 12, Infinity, sep); if (!lines) continue;
    const w = Math.max(...lines.map(measure)), h = lines.length * lineHeight, off = Math.abs(Math.log(w / h / 1.8)) + (w > W * .7 ? 2 : 0);
    if (!best || off < best.off) best = { lines, w, h, off };
  }
  const fit = best ?? { lines: [text], w: whole, h: lineHeight };
  const rx = Math.min(W / 2 - 4, Math.max(fit.w / 2 * 1.42 + size * .3, (box.x1 - box.x0) / 2 + 3)), ry = Math.min(H / 2 - 4, Math.max(fit.h / 2 * 1.42 + size * .3, (box.y1 - box.y0) / 2 + 3));
  const cx = Math.min(W - rx - 4, Math.max(rx + 4, (box.x0 + box.x1) / 2)), cy = Math.min(H - ry - 4, Math.max(ry + 4, (box.y0 + box.y1) / 2));
  const paper = inside?.paper ?? [255, 255, 255], dark = paper[0] * .299 + paper[1] * .587 + paper[2] * .114 < 110;
  ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgb(${paper.map(Math.round).join(',')})`; ctx.fill(); ctx.lineWidth = Math.max(2, W * .0035); ctx.strokeStyle = dark ? '#f4f4f4' : '#141414'; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = dark ? '#f4f4f4' : '#141414';
  for (const [k, line] of fit.lines.entries()) ctx.fillText(line, cx, cy - fit.h / 2 + (k + .5) * lineHeight);
  ctx.restore();
  return { size, lines: fit.lines.length, loose: false, redrawn: true };
}

export const DEFAULT_FONT: FontSpec = { family: '"Nanum Gothic","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif', weight: 700 };

/** 그림 위의 글자(효과음 등) 지우기: 주변 중간색으로 메운 뒤 부드럽게 잇는다. 평균 밝기를 돌려줘 다음 글자색을 정한다 */
function clearMark(pixels: Uint8ClampedArray, W: number, H: number, box: Box): { light: number; was: Box } {
  const pad = 8, x0 = Math.max(0, box.x0 - pad), y0 = Math.max(0, box.y0 - pad), x1 = Math.min(W, box.x1 + pad), y1 = Math.min(H, box.y1 + pad), w = x1 - x0, h = y1 - y0;
  if (w < 4 || h < 4) return { light: 255, was: box };
  const at = (x: number, y: number) => ((y0 + y) * W + x0 + x) * 4, lum = (i: number) => pixels[i] * .299 + pixels[i + 1] * .587 + pixels[i + 2] * .114;
  const step = 6, reach = 12, gw = Math.ceil(w / step) + 1, gh = Math.ceil(h / step) + 1, grid = new Float32Array(gw * gh * 3);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const cx = Math.min(w - 1, gx * step), cy = Math.min(h - 1, gy * step), near: number[] = [];
    for (let y = Math.max(0, cy - reach); y <= Math.min(h - 1, cy + reach); y += 3) for (let x = Math.max(0, cx - reach); x <= Math.min(w - 1, cx + reach); x += 3) near.push(at(x, y));
    near.sort((a, b) => lum(a) - lum(b)); const mid = near[near.length >> 1], g = (gy * gw + gx) * 3;
    grid[g] = pixels[mid]; grid[g + 1] = pixels[mid + 1]; grid[g + 2] = pixels[mid + 2];
  }
  const around = (x: number, y: number, c: number) => {
    const fx = x / step, fy = y / step, ix = Math.min(gw - 2, Math.floor(fx)), iy = Math.min(gh - 2, Math.floor(fy)), tx = fx - ix, ty = fy - iy;
    const g = (a: number, b: number) => grid[((iy + b) * gw + ix + a) * 3 + c];
    return (g(0, 0) * (1 - tx) + g(1, 0) * tx) * (1 - ty) + (g(0, 1) * (1 - tx) + g(1, 1) * tx) * ty;
  };
  const mask = new Uint8Array(w * h), bx0 = box.x0 - x0 - 3, by0 = box.y0 - y0 - 3, bx1 = box.x1 - x0 + 3, by1 = box.y1 - y0 + 3; let light = 0, count = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = at(x, y), r = around(x, y, 0), g = around(x, y, 1), b = around(x, y, 2); light += r * .299 + g * .587 + b * .114; count++;
    if (x < bx0 || y < by0 || x >= bx1 || y >= by1) continue;
    const d = Math.abs(pixels[i] - r) + Math.abs(pixels[i + 1] - g) + Math.abs(pixels[i + 2] - b);
    if (d > 70) mask[y * w + x] = 1;
  }
  // 손글씨 효과음은 흰 테를 두른 먹색이거나 먹 테를 두른 흰색이다. 네모 안에 그런 것이 있으면 흰색 곁의 먹색 · 먹색 곁의 흰색만 잡고, 글자 밑과 둘레의 그림은 그대로 둔다
  const ink = new Uint8Array(w * h), white = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = at(x, y), l = lum(i), spread = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) - Math.min(pixels[i], pixels[i + 1], pixels[i + 2]); if (l < 75) ink[y * w + x] = 1; else if (l > 205 && spread < 45) white[y * w + x] = 1; }
  const beside = (from: Uint8Array, reach: number) => { const out = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!from[y * w + x]) continue; for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny * w + nx] = 1; } } return out; };
  // 네모 밖으로 이어지는 흰색은 그림이다 (칸 사이 여백 · 밝은 벽). 남은 흰색 곁의 먹색만 잡아, 글자에서 떨어진 칸 테두리나 머리카락 선은 남긴다
  const leave = (kind: Uint8Array) => {
    const stack: number[] = [], seed = (x: number, y: number) => { const p = y * w + x; if (kind[p] === 1) { kind[p] = 2; stack.push(p); } };
    for (let x = 0; x < w; x++) { seed(x, 0); seed(x, h - 1); } for (let y = 0; y < h; y++) { seed(0, y); seed(w - 1, y); }
    while (stack.length) { const p = stack.pop()!, px = p % w, py = (p - px) / w; if (px > 0) seed(px - 1, py); if (px < w - 1) seed(px + 1, py); if (py > 0) seed(px, py - 1); if (py < h - 1) seed(px, py + 1); }
    for (let p = 0; p < kind.length; p++) kind[p] = kind[p] === 1 ? 1 : 0;
  };
  leave(white);
  const byWhite = beside(white, 6), byInk = beside(ink, 6), pair = new Uint8Array(w * h); let paired = 0;
  for (let p = 0; p < mask.length; p++) if ((ink[p] && byWhite[p]) || (white[p] && byInk[p])) { pair[p] = 1; paired++; }
  if (paired > (box.x1 - box.x0) * (box.y1 - box.y0) * .04) mask.set(pair);
  const cover = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!mask[y * w + x]) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const nx = x + dx, ny = y + dy; if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1) cover[ny * w + nx] = 1; } }
  // 가장자리에서 안쪽으로, 이미 아는 이웃 색으로 한 점씩 메운다 — 그 자리 전체의 평균이 아니라 글자 바로 옆의 그림에서 색이 온다 (덜 뭉개진다)
  const todo = cover.slice(); let rim: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (todo[y * w + x]) rim.push(y * w + x);
  for (let round = 0; rim.length && round < 200; round++) {
    const next: number[] = [], done: number[] = [];
    for (const p of rim) {
      const px = p % w, py = (p - px) / w; let n = 0, r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = (py + dy) * w + px + dx; if (todo[q]) continue; const i = at(px + dx, py + dy), k = dx && dy ? 1 : 2; n += k; r += pixels[i] * k; g += pixels[i + 1] * k; b += pixels[i + 2] * k; }
      if (n < 3) { next.push(p); continue; }
      const i = at(px, py); pixels[i] = r / n; pixels[i + 1] = g / n; pixels[i + 2] = b / n; done.push(p);
    }
    if (!done.length) { for (const p of next) { const i = at(p % w, (p - p % w) / w); for (let c = 0; c < 3; c++) pixels[i + c] = around(p % w, (p - p % w) / w, c); } break; }
    for (const p of done) todo[p] = 0; rim = next;
  }
  for (let pass = 0; pass < 3; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (!cover[y * w + x]) continue;
    const i = at(x, y), l = at(x - 1, y), r = at(x + 1, y), u = at(x, y - 1), d = at(x, y + 1);
    for (let c = 0; c < 3; c++) pixels[i + c] = (pixels[i + c] * 2 + pixels[l + c] + pixels[r + c] + pixels[u + c] + pixels[d + c]) / 6;
  }
  // 실제로 글자가 있던 자리 — 다시 쓰는 효과음을 표시한 네모가 아니라 원래 글자 크기에 맞춘다
  let tx0 = w, ty0 = h, tx1 = 0, ty1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < tx0) tx0 = x; if (x > tx1) tx1 = x; if (y < ty0) ty0 = y; if (y > ty1) ty1 = y; }
  const was = tx1 - tx0 >= 6 && ty1 - ty0 >= 6 ? { x0: x0 + tx0, y0: y0 + ty0, x1: x0 + tx1 + 1, y1: y0 + ty1 + 1 } : box;
  return { light: count ? light / count : 255, was };
}

/** 효과음 글꼴 목록 (효과음은 손으로 휘갈긴 것이 많아 손글씨 · 붓글씨부터): [id, 번역 키, family, Google Fonts 인자(Google Fonts 에 없는 글꼴은 글꼴 파일 주소), 크기 배율, 굵기] */
export const EFFECT_FONTS: [id: string, key: string, family: string, web: string, scale: number, weight?: number][] = [
  ['dokdo', 'scenebook.bubble.sfxFont.dokdo', '"Dokdo"', 'Dokdo', 1.2],
  ['dry', 'scenebook.bubble.sfxFont.dry', '"East Sea Dokdo"', 'East+Sea+Dokdo', 1.4],
  ['brush', 'scenebook.bubble.sfxFont.brush', '"Nanum Brush Script"', 'Nanum+Brush+Script', 1.4],
  ['rough', 'scenebook.bubble.sfxFont.rough', '"Black And White Picture"', 'Black+And+White+Picture', 1],
  ['marker', 'scenebook.bubble.sfxFont.marker', '"Kirang Haerang"', 'Kirang+Haerang', 1],
  ['hand', 'scenebook.bubble.sfxFont.hand', '"Gamja Flower"', 'Gamja+Flower', 1.1],
  ['sehyun', 'scenebook.bubble.sfxFont.sehyun', '"UhBee Se_hyun"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_five@.2.0/UhBeeSe_hyun.woff', .5],
  ['star', 'scenebook.bubble.sfxFont.star', '"Cafe24 Shiningstar"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_twelve@1.1/Cafe24Shiningstar.woff', 1.25],
  ['serif', 'scenebook.bubble.sfxFont.serif', '"Yeon Sung"', 'Yeon+Sung', 1],
  ['myeongjo', 'scenebook.bubble.sfxFont.myeongjo', '"Noto Serif KR"', 'Noto+Serif+KR:wght@900', 1, 900],
  ['monsori', 'scenebook.bubble.sfxFont.monsori', '"Tmon Monsori"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_two@1.0/TmonMonsori.woff', 1],
  ['jalnan', 'scenebook.bubble.sfxFont.jalnan', '"Jalnan"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_four@1.2/JalnanOTF00.woff', 1],
  ['aggro', 'scenebook.bubble.sfxFont.aggro', '"SB Aggro B"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2108@1.1/SBAggroB.woff', 1],
  ['gmarket', 'scenebook.bubble.sfxFont.gmarket', '"Gmarket Sans Bold"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2001@1.1/GmarketSansBold.woff', 1],
  ['ssurround', 'scenebook.bubble.sfxFont.ssurround', '"Cafe24 Ssurround"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2105_2@1.0/Cafe24Ssurround.woff', 1],
  ['hanna', 'scenebook.bubble.sfxFont.hanna', '"BM Hanna Pro"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_seven@1.0/BMHANNAPro.woff', 1],
  ['gong', 'scenebook.bubble.sfxFont.gong', '"Gong Gothic Medium"', 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_20-10@1.0/GongGothicMedium.woff', 1],
  ['gothic', 'scenebook.bubble.sfxFont.gothic', '"Noto Sans KR"', 'Noto+Sans+KR:wght@900', 1, 900],
  ['fat', 'scenebook.bubble.sfxFont.fat', '"Bagel Fat One"', 'Bagel+Fat+One', 1],
  ['heavy', 'scenebook.bubble.sfxFont.heavy', '"Black Han Sans"', 'Black+Han+Sans', 1],
  ['block', 'scenebook.bubble.sfxFont.block', '"Gasoek One"', 'Gasoek+One', .95],
  ['custom', 'scenebook.bubble.sfxFont.custom', '', '', 1],
];
/** 효과음 크기: 지운 원래 글자에 견준 배율 */
export const EFFECT_SIZES: [id: string, key: string, grow: number][] = [['', 'scenebook.bubble.sfxSize.same', 1], ['small', 'scenebook.bubble.sfxSize.small', .75], ['large', 'scenebook.bubble.sfxSize.large', 1.35], ['huge', 'scenebook.bubble.sfxSize.huge', 1.8]];
/** 효과음 글꼴 계산 (`named` 는 '직접 입력'일 때 기기에 설치된 글꼴 이름) */
export function effectFont(id?: string, named = ''): FontSpec {
  if (id === 'custom' && String(named).trim()) return { family: `${quoted(named)},${DEFAULT_FONT.family}`, weight: 400, web: '', scale: 1 };
  const [, , family, web, scale, weight = 400] = EFFECT_FONTS.find(([name]) => name === id && name !== 'custom') ?? EFFECT_FONTS[0];
  return { family: `${family},${DEFAULT_FONT.family}`, weight, web, scale };
}

/**
 * 효과음 그리기: 글자마다 위치 · 기울기 · 크기를 조금씩 달리하고 얇은 테두리를 두른다.
 * 지운 자리를 덮도록 그 네모만큼 크게, 글자마다 그려지는 너비대로 놓는다 (「!」 같은 것이 혼자 떨어지지 않게).
 * plain: 제 작은 말풍선 안에 든 효과음 — 테두리 없이, 말풍선 안에 들어가게
 */
function drawEffect(ctx: CanvasRenderingContext2D, box: Box, text: string, light: number, W: number, face: FontSpec, plain = false, grow = 1) {
  const letters = [...text], n = letters.length, bw = box.x1 - box.x0, bh = box.y1 - box.y0, upright = n > 1 && bh > bw * 1.15;
  const font = (size: number) => `${face.weight} ${size}px ${face.family}`;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.font = font(100); const wide = letters.map(ch => Math.min(1.1, Math.max(.32, ctx.measureText(ch).width / 100)));
  const along = upright ? n * .92 : wide.reduce((sum, w) => sum + w, 0) * .94, across = upright ? Math.max(...wide) : 1;
  const size = Math.round(Math.max(plain ? 9 : W * .026, Math.min(W * .15, plain ? Infinity : Math.sqrt(bw * bh) * .6, (upright ? bh : bw) * (plain ? .8 : 1) / along, (upright ? bw : bh) * (plain ? .8 : 1) / across)) * (plain ? 1 : (face.scale ?? 1) ** .5) * grow);
  const dark = light < 95, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, places: { ch: string; own: number; x: number; y: number; turn: number }[] = []; let at = -along * size / 2;
  for (const [k, ch] of letters.entries()) {
    const step = (upright ? .92 : wide[k] * .94) * size, own = Math.round(size * (1 + ((k * 7) % 3 - 1) * .07)), sway = (k % 2 ? 1 : -1) * size * .07, mid = at + step / 2; at += step;
    places.push({ ch, own, x: upright ? cx + sway : cx + mid, y: upright ? cy + mid : cy + sway, turn: -.09 + (k % 2 ? .13 : -.05) });
  }
  // 테두리를 모두 먼저 — 옆 글자 위에 테두리가 얹히지 않게
  for (const fill of plain ? [true] : [false, true]) for (const { ch, own, x, y, turn } of places) {
    ctx.font = font(own); ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
    if (fill) { ctx.fillStyle = dark ? '#ffffff' : '#1c1717'; ctx.fillText(ch, 0, 0); }
    else { ctx.strokeStyle = dark ? '#1b1616' : '#ffffff'; ctx.lineWidth = Math.max(2.5, own * .1); ctx.strokeText(ch, 0, 0); }
    ctx.restore();
  }
  ctx.restore();
}

/** 말풍선 대사 + 요청된 효과음을 캔버스에 써넣는다 */
export function letter(canvas: HTMLCanvasElement, bubbles: Box[], lines: string[], font: FontSpec = DEFAULT_FONT, marks: Box[] = [], effects: Effect[] = []) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!, W = canvas.width, H = canvas.height, image = ctx.getImageData(0, 0, W, H);
  const insides = bubbles.map(box => bubbleInside(image.data, W, H, box));
  for (const inside of insides) if (inside) wipe(image.data, W, inside);
  const wanted = marks.map((box, i) => {
    const text = String(effects[i]?.text ?? '').replace(/\s+/g, ''); if (!text && !effects[i]?.erase) return null;
    // 제 작은 말풍선 안에 그려진 효과음은 말풍선을 살린다: 안의 글자만 지운다
    const own = bubbleInside(image.data, W, H, box), held = !!own && own.area > own.w * own.h * .5 && own.mask.includes(2);
    if (held) wipe(image.data, W, own!);
    const cleared = held ? { light: own!.paper[0] * .299 + own!.paper[1] * .587 + own!.paper[2] * .114, was: box } : clearMark(image.data, W, H, box);
    return { box: cleared.was, text, held, grow: EFFECT_SIZES.find(([id]) => id === (effects[i]?.size ?? ''))?.[2] ?? 1, face: effectFont(effects[i]?.face, effects[i]?.named), light: cleared.light };
  }).filter((x): x is { box: Box; text: string; held: boolean; grow: number; face: FontSpec; light: number } => !!x);
  ctx.putImageData(image, 0, 0);
  const scale = font.scale ?? 1, largest = Math.round(W * .048 * scale), smallest = Math.max(9, Math.round(W * .02 * scale));
  const set = insides.map((inside, i) => inside && lines[i]?.trim() ? fit(ctx, inside, lines[i], font, Math.min(largest, Math.round(inside.h * .45)), smallest) : null);
  // 한 페이지는 같은 글씨 크기(가운데 값)로, 좁은 말풍선만 줄인다
  const sizes = set.filter((x): x is NonNullable<typeof x> => !!x && !x.loose).map(s => s.size).sort((a, b) => a - b), page = sizes.length ? sizes[sizes.length >> 1] : Math.round(W * .03 * scale);
  const done: ({ size: number; lines: number; loose: boolean; redrawn?: boolean } | null)[] = [];
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [i, inside] of insides.entries()) {
    let placed = set[i];
    // 일본어 대사는 세로로 — 가로로는 들어가지 않는 말풍선에도 세로로는 들어가는 일이 많아 먼저 해 본다
    const upright = inside && lines[i]?.trim() && isVertical(lines[i]) ? fitVertical(ctx, inside, lines[i], font, Math.min(page || largest, largest, Math.round(inside.h * .45)), smallest) : null;
    if (upright && inside) { const dark = inside.paper[0] * .299 + inside.paper[1] * .587 + inside.paper[2] * .114 < 110; ctx.fillStyle = dark ? '#f4f4f4' : '#141414'; drawVertical(ctx, inside.x0, inside.y0, upright, font); done.push({ size: upright.size, lines: upright.cols.length, loose: false }); continue; }
    // 대사가 들어가지 않는 작은 말풍선(또는 속을 못 찾은 말풍선)은 대사에 맞는 둥근 말풍선을 그 자리에 새로 그려 덮는다
    if (lines[i]?.trim() && (!inside || placed?.loose)) { done.push(ownBubble(ctx, bubbles[i], inside, lines[i], font, page, W, H)); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; continue; }
    if (!inside || !placed) { done.push(null); continue; }
    const dark = inside.paper[0] * .299 + inside.paper[1] * .587 + inside.paper[2] * .114 < 110;
    if (placed.size > page) placed = fit(ctx, inside, lines[i], font, page, smallest);
    ctx.font = `${font.weight} ${placed.size}px ${font.family}`; ctx.fillStyle = dark ? '#f4f4f4' : '#141414';
    for (const [k, line] of placed.lines.entries()) ctx.fillText(line, inside.x0 + placed.cx, inside.y0 + placed.top + (k + .5) * placed.lineHeight);
    done.push({ size: placed.size, lines: placed.lines.length, loose: !!placed.loose });
  }
  for (const mark of wanted) if (mark.text) drawEffect(ctx, mark.box, mark.text, mark.light, W, mark.face, mark.held, mark.grow);
  return done;
}

const centre = (box: Box): [number, number] => [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
/** 어느 말풍선에 어느 대사가 들어갈지 짝짓는다 (읽는 순서 유지, 같은 칸에 둘이 말하면 화자 위치와 가까운 말풍선으로) */
export function pairLines(bubbles: Box[], lines: PageLine[], cells: Cell[] | null, W: number, H: number): { texts: string[]; spare: string[] } {
  const texts = bubbles.map(() => ''), spare: string[] = [];
  if (!bubbles.length) return { texts, spare: lines.map(line => line.text) };
  const cellOf = (box: Box) => {
    if (!cells) return 0;
    const [x, y] = centre(box); let best = 0, far = Infinity;
    cells.forEach((c, i) => { const dx = Math.max(c.x0 * W - x, 0, x - c.x1 * W) / W, dy = Math.max(c.y0 * H - y, 0, y - c.y1 * H) / H, d = Math.hypot(dx, dy); if (d < far) { far = d; best = i; } });
    return best;
  };
  const order = bubbles.map((box, i) => ({ i, box, cell: cellOf(box) })).sort((a, b) => a.cell - b.cell || 0);
  const gap = (entry: { box: Box }, line: PageLine) => {
    const c = cells?.[line.panel]; if (!c) return 0;
    const [x, y] = centre(entry.box); return Math.hypot(Math.max(c.x0 * W - x, 0, x - c.x1 * W) / W, Math.max(c.y0 * H - y, 0, y - c.y1 * H) / H);
  };
  const n = order.length, m = lines.length, SKIP_BUBBLE = .3, SKIP_LINE = .45, pairs: [typeof order[number], PageLine][] = [];
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), step = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (!i && !j) continue;
    let best = Infinity, how = 0;
    if (i && j) { const v = cost[i - 1][j - 1] + gap(order[i - 1], lines[j - 1]); if (v < best) { best = v; how = 1; } }
    if (i) { const v = cost[i - 1][j] + SKIP_BUBBLE; if (v < best) { best = v; how = 2; } }
    if (j) { const v = cost[i][j - 1] + SKIP_LINE; if (v < best) { best = v; how = 3; } }
    cost[i][j] = best; step[i][j] = how;
  }
  for (let i = n, j = m; i || j;) {
    const how = step[i][j];
    if (how === 1) { pairs.push([order[i - 1], lines[j - 1]]); i--; j--; } else if (how === 2) i--; else { spare.unshift(lines[j - 1].text); j--; }
  }
  const reach = (entry: { box: Box }, line: PageLine) => { const c = cells![line.panel], [x, y] = centre(entry.box); return Math.hypot((c.x0 + line.x * (c.x1 - c.x0)) * W - x, (c.y0 + line.y * (c.y1 - c.y0)) * H - y); };
  for (const panel of new Set(pairs.map(([, line]) => line.panel))) {
    const group = pairs.filter(([, line]) => line.panel === panel);
    if (group.length !== 2 || !cells?.[panel]) continue;
    const [[a, la], [b, lb]] = group;
    if (reach(a, lb) + reach(b, la) < reach(a, la) + reach(b, lb)) { group[0][1] = lb; group[1][1] = la; }
  }
  for (const [entry, line] of pairs) texts[entry.i] = line.text;
  return { texts, spare };
}

/** dataURL 또는 blob/http 주소의 그림을 캔버스로 불러온다 */
export async function pictureCanvas(src: string): Promise<HTMLCanvasElement> {
  let blob: Blob | null = src.startsWith('data:') ? dataToBlob(src) : null;
  if (!blob) { const r = await fetch(src); if (!r.ok) throw new Error('그림을 읽을 수 없습니다.'); blob = await r.blob(); }
  const image = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(image, 0, 0);
    return canvas;
  } finally { image.close(); }
}

/** 탭이 뒤에 있을 때도 밀리지 않게 동기 방식으로 dataURL 인코딩 (WebP 우선, 미지원 브라우저는 PNG) */
export function encodeLettered(canvas: HTMLCanvasElement): string {
  const webp = canvas.toDataURL('image/webp', .95);
  if (webp.startsWith('data:image/webp,')) return webp;
  const png = canvas.toDataURL('image/png');
  if (!png.startsWith('data:image/')) throw new Error('그림을 만들지 못했습니다.');
  return png;
}

/** 말풍선 글꼴 목록: [id, 번역 키, family, weight, Google Fonts 인자, 크기 배율] */
export const BUBBLE_FONTS: [id: string, key: string, family: string, weight: number, web: string, scale: number][] = [
  ['plex', 'scenebook.bubble.font.plex', '"IBM Plex Sans KR"', 600, 'IBM+Plex+Sans+KR:wght@600', 1],
  ['plexthin', 'scenebook.bubble.font.plexthin', '"IBM Plex Sans KR"', 400, 'IBM+Plex+Sans+KR:wght@400', 1],
  ['plexlight', 'scenebook.bubble.font.plexlight', '"IBM Plex Sans KR"', 300, 'IBM+Plex+Sans+KR:wght@300', 1],
  ['gothic', 'scenebook.bubble.font.gothic', '"Gothic A1"', 700, 'Gothic+A1:wght@700', 1],
  ['gowun', 'scenebook.bubble.font.gowun', '"Gowun Dodum"', 400, 'Gowun+Dodum', 1],
  ['jua', 'scenebook.bubble.font.jua', '"Jua"', 400, 'Jua', 1],
  ['dohyeon', 'scenebook.bubble.font.dohyeon', '"Do Hyeon"', 400, 'Do+Hyeon', 1],
  ['gaegu', 'scenebook.bubble.font.gaegu', '"Gaegu"', 700, 'Gaegu:wght@700', 1.2],
  ['gamja', 'scenebook.bubble.font.gamja', '"Gamja Flower"', 400, 'Gamja+Flower', 1.25],
  ['poor', 'scenebook.bubble.font.poor', '"Poor Story"', 400, 'Poor+Story', 1.15],
  ['pen', 'scenebook.bubble.font.pen', '"Nanum Pen Script"', 400, 'Nanum+Pen+Script', 1.45],
  ['system', 'scenebook.bubble.font.system', '', 700, '', 1],
  ['custom', 'scenebook.bubble.font.custom', '', 700, '', 1],
];
const quoted = (name: string) => `"${String(name).replace(/["\\;{}]/g, '').trim()}"`;
export function bubbleFont(id?: string, custom = ''): FontSpec {
  const [key, , family, weight, web, scale] = BUBBLE_FONTS.find(([name]) => name === id) ?? BUBBLE_FONTS[0];
  if (key === 'custom' && custom.trim()) return { family: `${quoted(custom)},${DEFAULT_FONT.family}`, weight: 700, scale: 1 };
  return { family: family ? `${family},${DEFAULT_FONT.family}` : DEFAULT_FONT.family, weight, web, scale };
}

const sheets = new Map<string, Promise<void>>();
/** 웹 글꼴을 캔버스에서 쓰기 전에 미리 불러온다 (못 받으면 기기 기본 고딕으로) */
export async function readyFont(font: FontSpec, sample: string) {
  try {
    if (font.web?.startsWith('https://') && !sheets.has(font.web)) {   // Google Fonts 에 없는 글꼴: 글꼴 파일을 바로 받는다
      const face = new FontFace(font.family.split(',')[0].replace(/"/g, ''), `url(${font.web})`, { weight: String(font.weight) });
      sheets.set(font.web, Promise.race([face.load().then(loaded => { document.fonts.add(loaded); }, () => { }), new Promise<void>(resolve => setTimeout(resolve, 15000))]));
    }
    if (font.web && !sheets.has(font.web)) {
      const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = `https://fonts.googleapis.com/css2?family=${font.web}&display=swap`;
      sheets.set(font.web, new Promise<void>(resolve => { link.onload = link.onerror = () => resolve(); document.head.append(link); setTimeout(resolve, 8000); }));
    }
    if (font.web) await sheets.get(font.web);
    await Promise.race([document.fonts.load(`${font.weight} 20px ${font.family}`, sample || '가'), new Promise(resolve => setTimeout(resolve, 10000))]);
  } catch { /* 다음 글꼴로 이어진다 */ }
}
