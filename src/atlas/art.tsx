// 성좌 도감의 선 그림: 별자리 도판 · 한 사람과의 별자리 · 별 한 알. 전부 인라인 SVG 이고 색은 놓인 자리(.fx-night)의 잉크를 따른다 (큰 성도는 sky.tsx — 도감 화면에서만 받는다)
// 옛 성도 판화처럼 — 별을 이은 선 뒤에 그 별자리의 형상(figures.ts)을 아주 가는 선으로 깔고, 켜진 별이 늘수록 형상이 또렷해진다
// 별의 밝기는 모양으로 나눈다: 꺼진 별은 빈 고리와 십자 눈금, 1등급은 짧은 섬광, 2등급은 여덟 갈래, 3등급은 긴 섬광과 옅은 겹고리
import type { ReactNode } from 'react';
import { MILES } from './defs';
import { figure, rng, rosette, type Fig } from './figures';
import type { ConDef, StarDef } from './types';

export { rng };
export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const f1 = (n: number) => +n.toFixed(1);
export const css = (o: Record<string, string>) => o as React.CSSProperties;

/** 별의 등급: 단계가 하나뿐인 별은 켜지면 2등급, 마지막 단계는 3등급 */
export const gradeOf = (tier: number, max: number) => !tier ? 0 : tier >= max ? (max === 1 ? 2 : 3) : tier;

// ── 별 한 알 ──
/** 끝이 가늘어지는 섬광 한 쌍 (가운데가 w 만큼 통통한 마름모) */
export const ray = (x: number, y: number, L: number, w: number, deg: number) => {
  const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), p = (a: number, b: number) => `${f1(x + a * c - b * s)} ${f1(y + a * s + b * c)}`;
  return `M${p(L, 0)}L${p(0, w)}L${p(-L, 0)}L${p(0, -w)}Z`;
};
/** k 는 크기 배율 (성도에서는 화면 픽셀, 도판에서는 상자 칸). pop 은 차례로 켜질 때의 늦춤(초) */
export function StarGlyph({ x, y, grade, k = 1, hidden, gold, hot, pop }: { x: number; y: number; grade: number; k?: number; hidden?: boolean; gold?: boolean; hot?: boolean; pop?: number }) {
  const cls = 'at-star g' + grade + (gold ? ' gold' : '') + (hot ? ' hot' : '') + (pop != null ? ' at-pop' : ''), st = pop != null ? css({ '--d': pop + 's' }) : undefined;
  if (!grade) {
    // 꺼진 별: 빈 고리와 네 방향의 짧은 눈금 (숨은 별은 점선 고리에 눈금을 비스듬히)
    const a = 3.2 * k, b = 4.9 * k, q = hidden ? .7071 : 1, ticks = hidden
      ? `M${f1(x + a * q)} ${f1(y + a * q)}L${f1(x + b * q)} ${f1(y + b * q)}M${f1(x - a * q)} ${f1(y + a * q)}L${f1(x - b * q)} ${f1(y + b * q)}M${f1(x + a * q)} ${f1(y - a * q)}L${f1(x + b * q)} ${f1(y - b * q)}M${f1(x - a * q)} ${f1(y - a * q)}L${f1(x - b * q)} ${f1(y - b * q)}`
      : `M${f1(x + a)} ${y}H${f1(x + b)}M${f1(x - a)} ${y}H${f1(x - b)}M${x} ${f1(y + a)}V${f1(y + b)}M${x} ${f1(y - a)}V${f1(y - b)}`;
    return <g className={cls} style={st}><circle cx={x} cy={y} r={2 * k} className="at-off" strokeDasharray={hidden ? `${.7 * k} ${.9 * k}` : undefined} /><path d={ticks} className="at-tick" /></g>;
  }
  const L = [0, 5.2, 8.2, 12.5][grade] * k, w = [0, .62, .7, .8][grade] * k;
  const rays = ray(x, y, L, w, 0) + ray(x, y, L * 1.28, w, 90) + (grade >= 2 ? ray(x, y, L * .46, w * .7, 45) + ray(x, y, L * .46, w * .7, 135) : '');
  return <g className={cls} style={st}>
    {hot && <circle cx={x} cy={y} r={10 * k} className="at-flash" />}
    {grade === 3 && <><circle cx={x} cy={y} r={6.6 * k} className="at-halo" /><circle cx={x} cy={y} r={9.4 * k} className="at-halo two" strokeDasharray={`${.5 * k} ${1.3 * k}`} /></>}
    <circle cx={x} cy={y} r={(grade === 1 ? 2.7 : 3.3) * k} className="at-ring" />
    <path className="f at-ray" d={rays} />
    <circle cx={x} cy={y} r={(grade === 1 ? 1.15 : grade === 2 ? 1.45 : 1.75) * k} className="f" />
  </g>;
}

// ── 형상 그림 ──
/** 켜진 별의 비율을 네 단계로: 0 = 아직 없음 · 1 = 절반 미만 · 2 = 절반 이상 · 3 = 완성 */
export const stage = (lit: number, all: number) => !lit ? 0 : lit >= all ? 3 : lit * 2 >= all ? 2 : 1;
/**
 * 형상의 겹들. mode: plate = 큰 도판(상자 칸 굵기, 선이 그려지며 나타난다) · keep = 성도 위(화면 픽셀 굵기) · mid = 중간 크기(빗금 없이) · min = 작은 그림(간추린 윤곽만)
 */
export function FigLayers({ fig, p, mode, draw }: { fig: Fig; p: number; mode: 'plate' | 'keep' | 'mid' | 'min'; draw?: boolean }) {
  const go = !!draw && mode === 'plate' && p > 0, dr = (d: number) => go ? { pathLength: 1, className: ' at-draw', style: css({ '--d': d + 's' }) } : { pathLength: undefined, className: '', style: undefined };
  const o = dr(.05), t = dr(.7), a = dr(1.2), fade = go ? ' at-fade' : '';
  if (mode === 'min') return <g className={`at-fig p${p} ${mode}`} aria-hidden="true"><path d={fig.m} className="fo" /><path d={fig.a} className="fa" /></g>;
  return <g className={`at-fig p${p} ${mode}`} aria-hidden="true">
    {mode !== 'mid' && <path d={fig.h} className={'fh' + fade} style={go ? css({ '--d': '1.5s' }) : undefined} />}
    <path d={fig.t} className={'ft' + t.className} pathLength={t.pathLength} style={t.style} />
    <path d={fig.o} className={'fo' + o.className} pathLength={o.pathLength} style={o.style} />
    <path d={fig.a} className={'fa' + a.className} pathLength={a.pathLength} style={a.style} />
    <path d={fig.s} className={'fs' + fade} style={go ? css({ '--d': '1.3s' }) : undefined} />
  </g>;
}

/** 두 별 사이의 선: 별에 닿지 않게 양 끝을 조금 띄운다 */
export function seg(a: [number, number], b: [number, number], gap: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, g = Math.min(gap, d / 3);
  return `M${f1(a[0] + ux * g)} ${f1(a[1] + uy * g)}L${f1(b[0] - ux * g)} ${f1(b[1] - uy * g)}`;
}
export type Tiers = (id: string) => number;

// ════════ 도판: 별자리 하나 ════════
/** 도판 위의 한 점 */
interface Pt { key: string; x: number; y: number; grade: number; hidden?: boolean; label?: string; aria?: string }
type Size = 'plate' | 'mid' | 'min';
/** 글자 너비 어림 (상자 칸): 한글 · 한자는 넓고 라틴 글자는 좁다 */
const textW = (s: string, fs: number) => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? fs : fs * .58), 0);
/** 그림 크기별 보는 틀. 도판은 양옆에 이름표 자리를 둔다 */
export const VB = { plate: [-27, -11, 154, 122], tight: [-11, -10, 122, 120], mid: [-7, -7, 114, 114], min: [-7, -7, 114, 114] } as const;
/** 별 옆 이름표: 가는 인출선을 비스듬히 뽑아 옆으로 꺾고, 그 끝에 작은 글자. 자리가 모자란 쪽이면 반대로 뻗고, 서로 겹치면 위아래로 민다. fs 는 글자 크기(상자 칸) */
function Callouts({ pts, hot, fs, tight }: { pts: Pt[]; hot: number | null; fs: number; tight: boolean }) {
  const vb = tight ? VB.tight : VB.plate, cy = pts.reduce((n, p) => n + p.y, 0) / (pts.length || 1), cx = pts.reduce((n, p) => n + p.x, 0) / (pts.length || 1), x0 = vb[0] + 4, x1 = vb[0] + vb[2] - 4, arm = fs * 1.15;
  const rows = pts.map((p, i) => {
    const no = String(i + 1).padStart(2, '0'), txt = p.label && !tight ? `${no} ${p.label}` : no, w = textW(txt, fs) + fs * .4, up = p.y <= cy ? -1 : 1;
    let side = p.x >= cx ? 1 : -1; if (side > 0 ? p.x + arm * 2 + w > x1 : p.x - arm * 2 - w < x0) side = -side;
    const ex = p.x + side * arm, tx = ex + side * arm * .55;
    return { i, p, txt, side, up, ex, tx, ey: p.y + up * arm, a: side > 0 ? tx : tx - w, b: side > 0 ? tx + w : tx };
  });
  // 겹침 풀기: 위에서부터 훑으며, 가로로 겹치고 세로로 한 줄 높이 안에 든 이름표를 제 방향(위 · 아래)으로 민다
  const by = [...rows].sort((q, z) => q.ey - z.ey);
  for (let n = 0; n < 3; n++) for (let j = 1; j < by.length; j++) for (let m = 0; m < j; m++) { const A = by[m], B = by[j]; if (A.a < B.b && B.a < A.b && Math.abs(B.ey - A.ey) < fs * 1.25) { if (A.up < 0 && B.up < 0) A.ey = B.ey - fs * 1.25; else B.ey = A.ey + fs * 1.25; } }
  return <g className="at-call" aria-hidden="true" style={{ fontSize: fs }}>{rows.map(q => <g key={q.p.key} className={hot === q.i ? 'on' : ''}>
    <path d={`M${f1(q.p.x + q.side * arm * .45)} ${f1(q.p.y + Math.sign(q.ey - q.p.y) * arm * .45)}L${f1(q.ex)} ${f1(q.ey)}H${f1(q.tx)}`} className="at-lead" />
    <text x={f1(q.tx + q.side * fs * .25)} y={f1(q.ey + fs * .34)} textAnchor={q.side > 0 ? 'start' : 'end'}>{q.txt}</text></g>)}</g>;
}
/** 도판의 눈금 틀: 네 변의 잔눈금과 귀의 꺾쇠 */
const frameOf = ([x, y, w, h]: readonly number[]) => {
  const a = x + 3, b = y + 3, c = x + w - 3, d = y + h - 3, nx = Math.round((c - a) / 4), ny = Math.round((d - b) / 4); let t = '';
  for (let i = 0; i <= nx; i++) { const X = a + (c - a) * i / nx, L = i % 5 === 0 ? 2.2 : 1.1; t += `M${f1(X)} ${b}v${L}M${f1(X)} ${d}v${-L}`; }
  for (let i = 0; i <= ny; i++) { const Y = b + (d - b) * i / ny, L = i % 5 === 0 ? 2.2 : 1.1; t += `M${a} ${f1(Y)}h${L}M${c} ${f1(Y)}h${-L}`; }
  return { ticks: t, box: `M${a} ${b}H${c}V${d}H${a}Z` };
};
const FRAME = { plate: frameOf(VB.plate), tight: frameOf(VB.tight) };
/** 별자리 · 개인 별자리가 함께 쓰는 판: 형상 → 잇는 선 → 별 → 이름표 */
function Chart({ fig, pts, edges, size, hot, onStar, draw = true, k, u = 3, tight = false, done, children }: { /** 좁은 도판: 옆 여백을 줄이고 이름표는 번호만 */ tight?: boolean; fig: Fig | null; pts: Pt[]; edges: [number, number][]; size: Size; hot: number | null; onStar?: (i: number | null) => void; draw?: boolean; k?: number; /** 도판에서 상자 한 칸이 화면 몇 픽셀인가 — 선 굵기 · 별 · 글자를 화면 크기에 맞춘다 */ u?: number; done: boolean; children?: ReactNode }) {
  const big = size === 'plate', lit = pts.filter(p => p.grade > 0).length, kk = k ?? (big ? 1.5 / u : size === 'mid' ? 1.05 : 1.5), vb = big && tight ? VB.tight : VB[size], go = draw && big, plateFrame = FRAME[tight ? 'tight' : 'plate'];
  return <svg className={`at-conart ${size}` + (done ? ' done' : '')} viewBox={vb.join(' ')} aria-hidden={onStar ? undefined : true} style={big ? css({ '--px': String(+(1 / u).toFixed(4)) }) : undefined}>
    {big && <g aria-hidden="true"><path d={plateFrame.box} className="at-f1" /><path d={plateFrame.ticks} className="at-f1" /></g>}
    {children}
    {fig && <FigLayers fig={fig} p={stage(lit, pts.length)} mode={big ? 'plate' : size} draw={draw} />}
    {edges.map(([a, b], i) => { const full = pts[a].grade > 0 && pts[b].grade > 0; return <path key={i} d={seg([pts[a].x, pts[a].y], [pts[b].x, pts[b].y], big ? Math.max(2.4, 8.5 / u) : 5)} pathLength={full && go ? 1 : undefined} className={full ? 'at-ln' + (go ? ' fx-draw' : '') : 'at-ln off'} style={full && go ? css({ '--d': `${1.5 + i * .12}s` }) : undefined} />; })}
    {pts.map((p, i) => {
      const g = <StarGlyph x={p.x} y={p.y} grade={p.grade} k={kk} hidden={p.hidden} gold={done} hot={hot === i} pop={go && p.grade ? 1.2 + i * .13 : undefined} />;
      return onStar ? <g key={p.key} className={'at-pick' + (hot === i ? ' on' : '')} tabIndex={0} role="img" aria-label={p.aria || p.key} onFocus={() => onStar(i)} onBlur={() => onStar(null)} onMouseEnter={() => onStar(i)} onMouseLeave={() => onStar(null)}><circle cx={p.x} cy={p.y} r={Math.max(4.5, 22 / u)} className="at-hit" />{hot === i && <circle cx={p.x} cy={p.y} r={Math.max(3.6, 15 / u)} className="at-aim" />}{g}</g> : <g key={p.key}>{g}</g>;
    })}
    {big && <Callouts pts={pts} hot={hot} fs={11.5 / u} tight={tight} />}
  </svg>;
}

/** 별자리 하나. size: plate = 이름표가 붙는 큰 도판 · mid = 카드용(빗금 없는 형상) · min = 작은 그림(간추린 윤곽). hot 은 도드라지게 할 별 */
export function ConArt({ con, tiers, size = 'min', hot, onStar, starName, draw = true, k, u, tight }: { con: ConDef; tiers: Tiers; size?: Size; hot?: string | null; onStar?: (id: string | null) => void; starName?: (s: StarDef) => string; draw?: boolean; k?: number; u?: number; tight?: boolean }) {
  const pts: Pt[] = con.stars.map(s => { const tr = tiers(s.id), nm = starName && (tr || !s.hidden) ? starName(s) : ''; return { key: s.id, x: s.x, y: s.y, grade: gradeOf(tr, s.at.length), hidden: s.hidden, label: nm, aria: nm || '?????' }; });
  const ix = new Map(con.stars.map((s, i) => [s.id, i])), hi = hot ? ix.get(hot) ?? null : null;
  return <Chart fig={figure(con.id)} pts={pts} edges={con.edges.map(([a, b]) => [ix.get(a)!, ix.get(b)!])} size={size} hot={hi} onStar={onStar ? i => onStar(i == null ? null : con.stars[i].id) : undefined} draw={draw} k={k} u={u} tight={tight} done={pts.every(p => p.grade > 0)} />;
}

// ── 한 사람과의 별자리: 이름을 씨앗으로 아홉 점을 놓고, 가장 가까운 것끼리 이어 나무 꼴을 만든다. 뒤에는 이름에서 나온 무늬 ──
export interface Shape { pts: [number, number][]; edges: [number, number][] }
const shapes = new Map<string, Shape>();
export function personShape(name: string): Shape {
  const hit = shapes.get(name); if (hit) return hit;
  const r = rng(hash(name || '?')), n = MILES.length, raw: [number, number][] = [], ok = (p: [number, number]) => Math.hypot(p[0] - 50, p[1] - 50) < 38;
  // 눈금 고리 안에, 서로 너무 붙지 않게 놓는다. 한가운데 가까이 한 점을 먼저 두면 모양이 한쪽으로 쏠리지 않는다
  raw.push([44 + r() * 12, 44 + r() * 12]);
  for (let tries = 0; raw.length < n && tries < 5000; tries++) { const p: [number, number] = [10 + r() * 80, 10 + r() * 80], min = tries < 3000 ? 19 : 13; if (ok(p) && raw.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) >= min) && raw.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 40)) raw.push(p); }
  while (raw.length < n) raw.push([28 + r() * 44, 28 + r() * 44]);
  // 가장 가까운 점부터 잇는 나무 (프림) — 이은 순서가 곧 마일스톤의 순서라, 켜지는 별이 늘 이미 켜진 별 옆에서 자란다
  const start = raw.reduce((b, p, i) => p[0] + p[1] * .3 < raw[b][0] + raw[b][1] * .3 ? i : b, 0), order = [start], links: [number, number][] = [];
  while (order.length < n) {
    let best = [-1, -1], bd = 1e9;
    for (const a of order) for (let b = 0; b < n; b++) if (!order.includes(b)) { const d = Math.hypot(raw[a][0] - raw[b][0], raw[a][1] - raw[b][1]); if (d < bd) { bd = d; best = [a, b]; } }
    order.push(best[1]); links.push([order.indexOf(best[0]), order.length - 1]);
  }
  const out: Shape = { pts: order.map(i => [f1(raw[i][0]), f1(raw[i][1])]), edges: links };
  shapes.set(name, out); return out;
}
const roses = new Map<string, Fig>();
const roseOf = (name: string) => { let f = roses.get(name); if (!f) { f = rosette(hash(name || '?')); roses.set(name, f); } return f; };
/** lit[i] = i 번째 마일스톤이 켜졌나. 큰 마일스톤(100일 · 1000마디)은 더 밝은 모양으로. labels 는 도판에 붙일 이름 */
export function PersonArt({ name, lit, size = 'min', hot, draw = true, labels, onStar, k, u, tight }: { name: string; lit: boolean[]; size?: Size; hot?: number | null; draw?: boolean; labels?: string[]; onStar?: (i: number | null) => void; k?: number; u?: number; tight?: boolean }) {
  const sh = personShape(name), big = (i: number) => MILES[i].at >= 1000 || (MILES[i].m === 'days' && MILES[i].at >= 100) ? 3 : MILES[i].at > 1 ? 2 : 1;
  const pts: Pt[] = sh.pts.map((p, i) => ({ key: MILES[i].id, x: p[0], y: p[1], grade: lit[i] ? big(i) : 0, label: labels?.[i], aria: labels?.[i] }));
  return <Chart fig={roseOf(name)} pts={pts} edges={sh.edges} size={size} hot={hot ?? null} onStar={onStar} draw={draw} k={k} u={u} tight={tight} done={lit.length > 0 && lit.every(Boolean)} />;
}

/** 빈 자리 그림: 아직 이어지지 않은 별 셋 */
export const EmptyArt = () => <svg className="fx-art" viewBox="0 0 56 56" aria-hidden="true"><path className="d" d="M14 40L27 20M31 19L43 33" /><circle cx="12" cy="43" r="2.2" className="t" /><circle cx="29" cy="17" r="2.2" className="t" /><circle cx="45" cy="36" r="2.2" className="t" /><path className="h" d="M9 43h-3M15 43h3M12 40v-3M12 46v3M29 13v-3M29 21v3M49 36h3M41 36h-3" /><path className="h" d="M4 52h48" /></svg>;
