// 장기기억 — 오늘의 한 장(개요) · 장면 현상실(이야기): 원문이 그대로 남은 공개 장면을 한 장씩 넘겨 본다. 모델을 부르지 않고, 별표 말고는 아무것도 저장하지 않는다
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { toast } from '../../ui';
import { msgText } from '../../lib/core';
import type { Mem, MemItem, Msg, Turn } from '../types';
import { getStringHash, turnMatches, visibleProse } from '../engine/base';
import { mutedText } from '../engine/focus';
import { Mx, jumpTo, noMap, onJump } from './viewsShared';
import type { StOpen } from './parts';
import { t } from '../../i18n';

const VIEWS = ['photo', 'eyes', 'calls', 'things', 'paths'] as const;
type View = typeof VIEWS[number];
interface Row { head: string; line: string; back?: string; /** 메시지 번호 (1부터) */ mes?: number; photo?: MemItem }

/** 그 턴의 원문 — 기록한 때와 글이 같고 화면에서 뺀 메시지가 아닐 때만 */
function sourceOf(st: StOpen) {
  const M = Mx(), byId = new Map<string, Msg>(st.msgs.map(m => [m.id, m])), kept = new Map<string, string>();
  return (tr?: Turn): string => {
    if (!tr?.msgId) return '';
    const had = kept.get(tr.msgId); if (had != null) return had;
    const msg = byId.get(tr.msgId), ok = msg && tr.hash && !M.isSideMessage?.(msg) && (!msg.hidden || msg.memHidden) && turnMatches(tr, msg), text = ok ? visibleProse(msgText(msg)) : '';
    kept.set(tr.msgId, text); return text;
  };
}
const photosOf = (mem: Mem) => mem.memories.filter(m => m.visibility === 'public' && m.kind === 'event' && !m.disabled && !m.retired && !m.misbelief && !m.when && !m.manual && m.summary && m.quote && m.turn != null
  && !(m.tags || []).includes('episode_raw') && !m.unaware?.length && !m.owner && !mutedText(mem, m.summary + '\n' + m.quote)).sort((a, b) => (b.turn || 0) - (a.turn || 0));
const turnOf = (mem: Mem, m: MemItem, src: (t?: Turn) => string) => { const tr = mem.turns[m.turn as number]; return tr && !tr.failed && tr.msgId === m.msgId && src(tr).includes(String(m.quote)) ? tr : null; };
const headOf = (tr: Turn, i: number) => [tr.when, tr.where].filter(Boolean).join(' · ') || t('memoria.album.scene', { n: i + 1 });

function rowsOf(st: StOpen, view: View, stars: boolean): Row[] {
  const mem = st.mem, src = sourceOf(st), no = noMap(st), rows: Row[] = [], mes = (tr?: Turn) => tr && src(tr) ? no.get(tr.msgId) : undefined;
  if (view === 'eyes') {
    const people = new Map<string, { known: string[]; dark: number }>();
    for (const m of mem.memories) {
      if (m.disabled || m.retired || m.misbelief || !m.summary) continue;
      const dark = new Set(m.unaware || []);
      for (const name of new Set([m.owner, ...(m.knowers || []), ...dark])) {
        if (!name || (!dark.has(name) && m.guessers?.includes(name))) continue;
        const v = people.get(name) || { known: [], dark: 0 }; people.set(name, v);
        if (dark.has(name)) v.dark++; else v.known.push(m.summary);
      }
    }
    for (const [name, { known, dark }] of people) rows.push({ head: t('memoria.album.eyesOf', { name }), line: t('memoria.album.eyesCount', { known: known.length, dark }) + '\n\n' + (known.slice(-4).reverse().join('\n\n') || t('memoria.album.eyesNone')) });
    return rows;
  }
  if (view === 'calls') {
    for (const b of mem.bonds) {
      if (b.disabled) continue; let last = '';
      for (const step of b.log || []) {
        if (!step.calls || step.calls === last || step.backstory) continue;
        const calls = step.calls, tr = step.turn != null ? mem.turns[step.turn] : undefined, line = src(tr).split(/\r?\n/).find(l => l.includes(calls));
        rows.push({ head: `${b.from} → ${b.to}`, line: [last, calls].filter(Boolean).join('  →  '), back: line ? t('memoria.album.callsLine') + '\n' + line : t('memoria.album.callsBasis') + ' · ' + (step.basis || step.stage || '?'), mes: line ? mes(tr) : undefined });
        last = calls;
      }
    }
    return rows;
  }
  if (view === 'things') return mem.items.filter(it => !it.disabled).map(it => {
    const hist = Array.isArray(it.hist) ? it.hist as { turn?: number; holder?: string; status?: string; meaning?: string }[] : [], moves = [...hist, { ...it, turn: it.updated ?? it.first ?? it.turn }], at = moves[moves.length - 1].turn;
    return { head: it.name, line: [it.holder, it.status, it.meaning].filter(Boolean).join(' · ') || t('memoria.album.thingUnknown'), back: hist.length ? moves.map(x => [`t${x.turn != null ? x.turn + 1 : '?'}`, x.holder, x.status, x.meaning].filter(Boolean).join(' · ')).join('\n↓\n') : '', mes: at != null ? mes(mem.turns[at]) : undefined };
  });
  if (view === 'paths') {
    const ok = mem.turns.map((tr, i) => ({ tr, i })).filter(x => !x.tr.failed);
    ok.forEach(({ tr, i }, k) => { if (!tr.rewind) return; const prev = ok[k - 1];
      rows.push({ head: t('memoria.album.rewindAt', { n: i + 1 }), line: t('memoria.album.rewindAfter') + '\n' + (tr.digest || t('memoria.story.noRecord')), back: prev ? t('memoria.album.rewindBefore', { n: prev.i + 1 }) + '\n' + (prev.tr.digest || t('memoria.story.noRecord')) : '', mes: mes(tr) }); });
    return rows.reverse();
  }
  for (const m of photosOf(mem)) { if (stars && !m.albumStar) continue; const tr = turnOf(mem, m, src); if (tr) rows.push({ head: headOf(tr, m.turn as number), line: String(m.quote), back: m.summary, mes: no.get(tr.msgId), photo: m }); }
  return rows;
}

/** 밤하늘 한 폭 — 화면과 저장한 그림이 같은 씨앗으로 같은 풍경을 그린다 */
function paintSky(c: HTMLCanvasElement, seed: number) {
  const g = c.getContext('2d'); if (!g) return;
  const w = c.width, h = c.height, u = Math.min(w, h), line = h * 0.82; let s = getStringHash('sky' + seed) || 1;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const tone = [['#161c38', '#3d4070', '#a5698c', '#f3bb9b'], ['#0f2436', '#255069', '#6f94a6', '#f2c5a2'], ['#211d3d', '#4d3f74', '#b0789b', '#f5d0a4']][Math.abs(seed) % 3];
  const sky = g.createLinearGradient(0, 0, 0, line); tone.forEach((x, i) => sky.addColorStop([0, 0.55, 0.86, 1][i], x)); g.fillStyle = sky; g.fillRect(0, 0, w, line + 1);
  const disc = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  g.fillStyle = '#fff4d2'; for (let i = 0; i < 150; i++) { g.globalAlpha = 0.15 + rnd() * 0.6; disc(rnd() * w, rnd() * line * 0.8, (0.0006 + rnd() * 0.002) * u); } g.globalAlpha = 1;
  const mx = w * (0.55 + rnd() * 0.25), my = line * 0.78, mr = u * 0.055, halo = g.createRadialGradient(mx, my, 0, mx, my, mr * 3.5);
  halo.addColorStop(0, '#ffe6b080'); halo.addColorStop(1, '#ffe6b000'); g.fillStyle = halo; disc(mx, my, mr * 3.5); g.fillStyle = '#ffe9bd'; disc(mx, my, mr);
  const sea = g.createLinearGradient(0, line, 0, h); sea.addColorStop(0, tone[2]); sea.addColorStop(1, '#22253f'); g.fillStyle = sea; g.fillRect(0, line, w, h - line);
  g.fillStyle = '#ffe1b166'; for (let i = 0; i < 90; i++) { const d = rnd(); g.fillRect(mx + (rnd() - 0.5) * w * (0.08 + d * 0.3), line + (h - line) * d, rnd() * w * 0.05, u * 0.0025); }
  ['#6b5479', '#453d68', '#262b4c', '#141a31'].forEach((color, k) => {   // 겹겹의 산등성이 — 앞으로 올수록 어둡고 높다
    const base = line + (h - line) * [0, 0.12, 0.42, 1][k], a = rnd() * 9, b = rnd() * 9; g.fillStyle = color; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) { const f = x / w, edge = Math.abs(f - (0.62 + k * 0.03)) * 1.5; g.lineTo(x, base - u * (0.02 + edge * (0.1 + k * 0.035)) * (1 + 0.35 * Math.sin(f * 13 + a) + 0.16 * Math.sin(f * 41 + b))); }
    g.lineTo(w, h); g.fill();
  });
}
function Sky({ seed, w, h }: { seed: number; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) paintSky(ref.current, seed); }, [seed]);
  return <canvas ref={ref} width={w} height={h} aria-hidden="true" />;
}
function printRow(r: Row) {
  const c = document.createElement('canvas'); c.width = 960; c.height = 1200; const g = c.getContext('2d'); if (!g) return;
  paintSky(c, r.mes || 0); g.fillStyle = '#ffe1bc'; g.font = '28px sans-serif'; g.fillText(r.head, 80, 140, 800); g.fillStyle = '#fffaf0';
  for (let size = 52; size >= 16; size -= 2) {
    g.font = `${size}px serif`; const lines = [''];
    for (const ch of r.line) { if (ch === '\n' || g.measureText(lines[lines.length - 1] + ch).width > 800) lines.push(''); if (ch !== '\n') lines[lines.length - 1] += ch; }
    if (lines.length * size * 1.6 > 480) continue;
    lines.forEach((l, i) => g.fillText(l, 80, 490 + (i - (lines.length - 1) / 2) * size * 1.6));
    c.toBlob(b => { if (!b) return toast(t('memoria.album.printFail'), 'err'); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `scene-${r.mes || 0}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); });
    return;
  }
  toast(t('memoria.album.printLong'));
}

/** 오늘의 한 장 — 날짜마다 한 장씩. 펼쳤을 때만 고른다 */
export function Today({ st }: { st: StOpen }) {
  const [open, setOpen] = useState(false);
  const pick = useMemo(() => {
    if (!open) return null; const mem = st.mem, src = sourceOf(st), photos = photosOf(mem), d = new Date(), day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    for (let i = 0; i < photos.length; i++) { const m = photos[(day + i) % photos.length], tr = turnOf(mem, m, src); if (tr) return { m, tr, mes: noMap(st).get(tr.msgId) }; }
    return null;
  }, [open, st.mem, st.msgs, st.mem.memories.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  return <details className="mm-today" open={open} onToggle={e => setOpen(e.currentTarget.open)} onClick={onJump(st)}><summary>{t('memoria.album.today')}</summary>
    {!open ? null : pick ? <div className="mm-today-body"><Sky seed={pick.m.turn || 0} w={216} h={288} /><p>{pick.m.quote}</p>
      <footer><span>{headOf(pick.tr, pick.m.turn as number)}</span>{pick.mes ? <button type="button" className="mm-st-jump" data-mes={pick.mes}>{t('memoria.album.jump', { n: pick.mes })}</button> : null}</footer></div>
      : <p className="hint">{t('memoria.album.todayNone')}</p>}</details>;
}

/** 장면 현상실 — 장면 · 시야 · 호칭 · 물건 · 갈림길을 한 장씩 */
export function Album({ st }: { st: StOpen }) {
  const [open, setOpen] = useState(false), [view, setView] = useState<View>('photo'), [stars, setStars] = useState(false), [n, setN] = useState(0), [back, setBack] = useState(false), [rev, bump] = useState(0);
  const rows = useMemo(() => (open ? rowsOf(st, view, stars) : []), [open, view, stars, rev, st.mem, st.msgs, st.mem.turns.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const at = rows.length ? Math.min(n, rows.length - 1) : 0, r = rows[at] as Row | undefined, many = rows.length > 1;
  const start = useRef<{ x: number; y: number } | null>(null);
  const move = (d: number) => { if (!many) return; setN((at + d + rows.length) % rows.length); setBack(false); };
  const go = (v: View) => { setView(v); setN(0); setBack(false); };
  const star = async (m: MemItem) => { m.albumStar = !m.albumStar; if (stars) setBack(false); bump(x => x + 1); await Mx().save(st.mem); };
  const onKey = (e: KeyboardEvent) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); move(e.key === 'ArrowLeft' ? -1 : 1); };
  const onEnd = (e: TouchEvent) => { const s = start.current, p = e.changedTouches[0]; start.current = null; if (s && p && Math.abs(p.clientX - s.x) > Math.max(54, Math.abs(p.clientY - s.y) * 2)) move(p.clientX > s.x ? -1 : 1); };
  const flipped = back && !!r?.back;
  return <details className="mm-album" open={open} onToggle={e => setOpen(e.currentTarget.open)} onKeyDown={onKey}><summary>{t('memoria.album.title')}</summary>
    {!open ? null : <>
      <div className="mm-album-tabs">{VIEWS.map(v => <button key={v} type="button" className={v === view ? 'on' : undefined} aria-pressed={v === view} onClick={() => go(v)}>{t('memoria.album.v.' + v)}</button>)}</div>
      <div className="mm-album-index"><span className="fx-num">{rows.length ? `${at + 1} / ${rows.length}` : '0'}</span>{view === 'photo' ? <button type="button" className="mm-link" aria-pressed={stars} onClick={() => { setStars(!stars); setN(0); setBack(false); }}>{(stars ? '★ ' : '☆ ') + t('memoria.album.starsOnly')}</button> : null}</div>
      {r ? <>
        <div className="mm-album-frame" onTouchStart={e => { const p = e.touches[0]; start.current = p ? { x: p.clientX, y: p.clientY } : null; }} onTouchEnd={onEnd}>
          <Sky seed={r.mes ?? at} w={720} h={680} />
          <header><span>{r.head}</span>{r.photo ? <button type="button" aria-pressed={!!r.photo.albumStar} aria-label={t(r.photo.albumStar ? 'memoria.album.unstar' : 'memoria.album.star')} onClick={() => void star(r.photo!)}>{r.photo.albumStar ? '★' : '☆'}</button> : null}</header>
          <p aria-live="polite">{flipped ? r.back : r.line}</p>
          <nav>{many ? <button type="button" aria-label={t('memoria.album.prev')} onClick={() => move(-1)}>‹</button> : <i />}{r.mes ? <button type="button" className="src" onClick={() => jumpTo(st, r.mes!)}>{t('memoria.album.jump', { n: r.mes })}</button> : <i />}{many ? <button type="button" aria-label={t('memoria.album.next')} onClick={() => move(1)}>›</button> : <i />}</nav>
        </div>
        <div className="mm-album-acts">{r.back ? <button type="button" className="btn ghost" onClick={() => setBack(!back)}>{t(flipped ? 'memoria.album.front' : 'memoria.album.back.' + view)}</button> : null}{r.photo ? <button type="button" className="btn ghost" onClick={() => printRow(r)}>{t('memoria.album.print')}</button> : null}</div>
      </> : <p className="mm-album-empty">{t(view === 'photo' && stars ? 'memoria.album.none.stars' : 'memoria.album.none.' + view)}</p>}
    </>}</details>;
}
