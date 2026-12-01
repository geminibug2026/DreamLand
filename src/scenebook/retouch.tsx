// 그림 손보기: 붓으로 칠한 곳만 다시 그리기(인페인트 — NovelAI infill, "<모델>-inpainting"), 안 칠하면 그림 전체를 그 그림에서 다듬기(img2img)
// 결과는 같은 자리의 새 버전으로 붙고 원본은 이전 버전으로 남는다. 참조 이미지는 함께 보내지 않는다. 큰 그림 창에서 처음 누를 때 받는다
import { useEffect, useRef, useState } from 'react';
import { Chk, Fld, openModal } from './parts';
import { draw } from './work';
import type { Edit, GenConfig, Msg, Scene, Slot, Swipe } from './types';
import { toast } from '../ui';
import { cur, errText, mustBeOpen } from './util';
import { Illust } from './illust';
import { t } from '../i18n';

const BLOCK = 8, INK = 'rgb(70,130,255)';
/** 도구 줄의 그림 (앱 아이콘 묶음에 없는 것) */
const TOOL_ICON: Record<string, string> = {
  brush: 'M4 20l1-5L16 4l4 4L9 19l-5 1zM13.5 6.5l4 4',
  eraser: 'M3.5 15.5l9-9 6 6-7.5 7.5H7.5l-4-4zM9 10l6 6M11 20h9.5',
  undo: 'M8.5 6L4 10.5 8.5 15M4 10.5h10a5 5 0 010 10h-3',
  invert: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M12 7l5 5M12 12l5.5 5.5',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5',
};
const ToolIcon = ({ name }: { name: string }) => <svg viewBox="0 0 24 24" width={20} height={20} className="ic"><path d={TOOL_ICON[name]} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" /></svg>;
/** 칠한 곳을 NovelAI 가 받는 꼴로: 그림 크기의 흑백 PNG, 8 × 8 칸 단위 (칠한 칸이 흰색). 칠한 곳이 없으면 '' */
export function maskPng(canvas: HTMLCanvasElement): string {
  const { width, height } = canvas, data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  const out = document.createElement('canvas'); out.width = width; out.height = height;
  const g = out.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, width, height); g.fillStyle = '#fff';
  let painted = false;
  for (let by = 0; by < height; by += BLOCK) for (let bx = 0; bx < width; bx += BLOCK) {
    let hit = false;
    for (let y = by; y < Math.min(height, by + BLOCK) && !hit; y++) for (let x = bx; x < Math.min(width, bx + BLOCK); x++) if (data[(y * width + x) * 4 + 3] > 40) { hit = true; break; }
    if (hit) { g.fillRect(bx, by, BLOCK, BLOCK); painted = true; }
  }
  return painted ? out.toDataURL('image/png').split(',')[1] : '';
}
/** 원본을 그림 크기 그대로의 PNG 로 (저장한 사본은 WebP 이거나 줄어 있을 수 있다 — NovelAI 는 요청 크기의 그림을 받는다) */
async function sourcePng(src: string, width: number, height: number): Promise<string> {
  const im = new Image(); im.src = src; await im.decode();
  const cv = document.createElement('canvas'); cv.width = width; cv.height = height; cv.getContext('2d')!.drawImage(im, 0, 0, width, height);
  return cv.toDataURL('image/png').split(',')[1];
}

type Hold = { mask: HTMLCanvasElement | null; prompt: string; strength: number; noise: number; keepSeed: boolean };
export function Retouch({ src, width, height, seed, hold }: { src: string; width: number; height: number; seed?: number | null; hold: Hold }) {
  const stage = useRef<HTMLDivElement>(null), mask = useRef<HTMLCanvasElement>(null), cursor = useRef<HTMLDivElement>(null);
  const big = Math.max(width, height), [tool, setTool] = useState('brush'), [size, setSize] = useState(Math.round(big / 18 / 4) * 4), [painted, setPainted] = useState(false);
  const [prompt, setPrompt] = useState(hold.prompt), [strength, setStrength] = useState(0.7), [noise, setNoise] = useState(0);
  const undo = useRef<ImageData[]>([]), last = useRef<{ x: number; y: number } | null>(null);
  hold.prompt = prompt; hold.strength = strength; hold.noise = noise;
  const ctx = () => mask.current!.getContext('2d')!;
  // 칠한 곳이 있으면 인페인트, 없으면 그림 전체 다듬기. 바뀔 때 NovelAI 의 보통 강도로 (인페인트 1 · 전체 0.7)
  const update = () => { const d = ctx().getImageData(0, 0, width, height).data; let on = false; for (let i = 3; i < d.length; i += 16) if (d[i] > 40) { on = true; break; } if (on !== painted) { setPainted(on); setStrength(on ? 1 : 0.7); } };
  useEffect(() => { hold.mask = mask.current; }, [hold]);
  // 그림은 남는 자리(area)에 꼭 맞게 픽셀로 — 자리가 바뀌면(설정을 펼치거나 화면을 돌리면) 다시 맞춘다
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = area.current, el = stage.current; if (!box || !el) return;
    const fit = () => { const w = box.clientWidth, h = box.clientHeight; if (w < 2 || h < 2) return; el.style.width = `${Math.max(80, Math.floor(Math.min(w, h * width / height)))}px`; };
    fit(); const ro = new ResizeObserver(fit); ro.observe(box);
    return () => ro.disconnect();
  }, [width, height]);
  const remember = () => { undo.current.push(ctx().getImageData(0, 0, width, height)); if (undo.current.length > 20) undo.current.shift(); };
  const point = (e: { clientX: number; clientY: number }) => { const r = mask.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) * width / r.width, y: (e.clientY - r.top) * height / r.height }; };
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const g = ctx(); g.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = INK; g.lineWidth = size;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.beginPath(); g.arc(b.x, b.y, size / 2, 0, Math.PI * 2); g.fill();
  };
  const showCursor = (e: { clientX: number; clientY: number }) => { const c = cursor.current, r = mask.current!.getBoundingClientRect(); if (!c) return; const d = size * r.width / width; Object.assign(c.style, { width: `${d}px`, height: `${d}px`, left: `${e.clientX - r.left}px`, top: `${e.clientY - r.top}px` }); c.hidden = false; };
  const invert = () => { remember(); const g = ctx(), img = g.getImageData(0, 0, width, height), d = img.data; for (let i = 0; i < d.length; i += 4) { const on = d[i + 3] > 40; d[i] = 70; d[i + 1] = 130; d[i + 2] = 255; d[i + 3] = on ? 0 : 255; } g.putImageData(img, 0, 0); update(); };
  const act = (name: string, label: string, run: () => void, on = false) => <button type="button" className={'sb-rt-tool' + (on ? ' on' : '')} aria-pressed={name === 'brush' || name === 'eraser' ? on : undefined} title={label} onClick={run}><ToolIcon name={name} /><span>{label}</span></button>;
  return <div className="sb-rt">
    <div className="sb-rt-area" ref={area}>
      <div className="sb-retouch-stage" ref={stage} style={{ aspectRatio: `${width} / ${height}` }}>
        <img src={src} alt={t('scenebook.retouch.alt')} draggable={false} />
        <canvas ref={mask} className="sb-retouch-mask" width={width} height={height}
          onPointerDown={e => { if (e.button > 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); remember(); last.current = point(e); stroke(last.current, last.current); showCursor(e); }}
          onPointerMove={e => { showCursor(e); if (!last.current) return; const next = point(e); stroke(last.current, next); last.current = next; }}
          onPointerUp={() => { if (last.current) { last.current = null; update(); } }} onPointerCancel={() => { if (last.current) { last.current = null; update(); } }}
          onPointerLeave={() => { if (cursor.current) cursor.current.hidden = true; }} />
        <div className="sb-retouch-cursor" ref={cursor} hidden />
      </div>
    </div>
    {/* 도구 한 줄 (아이콘 위 · 글자 아래) + 붓 크기 한 줄 */}
    <div className="sb-rt-tools" role="toolbar" aria-label={t('scenebook.retouch.tool')}>
      {act('brush', t('scenebook.retouch.brush'), () => setTool('brush'), tool === 'brush')}
      {act('eraser', t('scenebook.retouch.eraser'), () => setTool('eraser'), tool === 'eraser')}
      {act('undo', t('scenebook.undo'), () => { const p = undo.current.pop(); if (p) { ctx().putImageData(p, 0, 0); update(); } })}
      {act('invert', t('scenebook.retouch.invert'), invert)}
      {act('trash', t('scenebook.retouch.clearShort'), () => { remember(); ctx().clearRect(0, 0, width, height); update(); })}
    </div>
    <label className="sb-rt-size"><span>{t('scenebook.retouch.size')}</span><div className="range"><input type="range" min={8} max={Math.round(big / 4)} step={4} value={size} onChange={e => setSize(+e.target.value)} /><output>{size}</output></div></label>
    <p className="sb-rt-note" role="status">{painted ? t('scenebook.retouch.infillNote') : t('scenebook.retouch.wholeNote')}</p>
    {/* 프롬프트 · 강도는 접어 둔다 — 그대로 두어도 되는 것들이라 그림 자리를 먼저 준다 */}
    <details className="sb-rt-more" onToggle={e => { const el = e.currentTarget; if (el.open) requestAnimationFrame(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' })); }}>
      <summary>{t('scenebook.retouch.more')}</summary>
      <div className="sb-rt-form">
        <Fld label={t('scenebook.retouch.prompt')} hint={t('scenebook.retouch.promptHint')}><textarea className="inp" rows={3} spellCheck={false} value={prompt} onChange={e => setPrompt(e.target.value)} /></Fld>
        <Fld label={t('scenebook.retouch.strength')} hint={t('scenebook.retouch.strengthHint')}><div className="range"><input type="range" min={0.01} max={painted ? 1 : 0.99} step={0.01} value={strength} onChange={e => setStrength(+e.target.value)} /><output>{strength.toFixed(2)}</output></div></Fld>
        {painted ? null : <Fld label={t('scenebook.retouch.noise')} hint={t('scenebook.retouch.noiseHint')}><div className="range"><input type="range" min={0} max={0.99} step={0.01} value={noise} onChange={e => setNoise(+e.target.value)} /><output>{noise.toFixed(2)}</output></div></Fld>}
        <Chk label={t('scenebook.retouch.keepSeed')} checked={hold.keepSeed} hint={seed != null ? t('scenebook.retouch.seedHint', { seed }) : t('scenebook.retouch.seedNew')} onChange={v => { hold.keepSeed = v; }} />
      </div>
    </details>
  </div>;
}

/** 큰 그림 창의 손보기: 지금 보이는 버전을 손봐서 같은 자리에 새 버전으로 */
export async function retouch(m: Msg, sw: Swipe, it: Slot) {
  const { chat } = cur(); mustBeOpen(m);
  const v = Illust.slot(it).versions[it.sel], cfg = v?.config;
  if (!v || !cfg?.width || !cfg.height) throw new Error(t('scenebook.retouch.noImage'));
  if ((cfg.backend || 'nai') !== 'nai') throw new Error(t('illust.retouch.naiOnly'));
  const src = Illust.url(v.id) || await Illust.dataOf(v.id); if (!src) throw new Error(t('scenebook.retouch.noImage'));
  // 프롬프트는 그 그림을 그릴 때 보낸 그대로 (인물 프롬프트도 그대로 함께 간다)
  const p = Illust.compose(chat!, (v.scene || { characters: [] }) as Scene, cfg), hold: Hold = { mask: null, prompt: p.base, strength: 0.7, noise: 0, keepSeed: false };
  let busy = false;
  openModal({ title: t('scenebook.retouch.title'), wide: true, cls: 'sb-retouch', actions: [{ label: t('scenebook.retouch.run'), ic: 'feather', cls: 'primary', onclick: async () => {
    if (busy) return false; busy = true;
    try {
      mustBeOpen(m); if (!sw.illust?.includes(it) || !m.swipes.includes(sw)) throw new Error(t('scenebook.quick.changed'));
      const prompt = hold.prompt.trim(); if (!prompt) throw new Error(t('scenebook.retouch.needPrompt'));
      const data = hold.mask ? maskPng(hold.mask) : '', infill = !!data;
      // NovelAI 는 인페인트는 1 까지, 그림 전체 편집은 1 보다 작게 받는다
      const edit: Edit = { mode: infill ? 'infill' : 'img2img', source: v.id, image: await sourcePng(src, cfg.width, cfg.height), ...(infill ? { mask: data } : {}), strength: Math.max(0.01, Math.min(infill ? 1 : 0.99, hold.strength)), noise: infill ? 0 : hold.noise };
      const scene = { ...p.scene, page: undefined, pageFormat: undefined, camera: '', prompt, negative: p.negative, finalPrompt: true, characters: p.looks.map(l => ({ name: l.name, prompt: l.caption, negative: l.negative, x: l.x, y: l.y })) } as Scene;
      const config = { ...cfg, ...(p.config || {}), references: [], seed: hold.keepSeed && v.seed != null ? v.seed : -1 } as GenConfig;
      draw(m, [scene], config, it.slotId, true, false, edit);
    } catch (e) { toast(errText(e), 'err'); busy = false; return false; }
  } }] }, () => <Retouch src={src} width={cfg.width} height={cfg.height} seed={v.seed} hold={hold} />);
}
