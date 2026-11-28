// 성좌 도감의 큰 성도: 격자 · 은하수 · 잔별 위에 별자리들. 도감 화면에서만 그리므로 따로 둔다 (홈 · 구석 카드의 작은 그림은 art.tsx 만 싣는다)
import { useId, useMemo, type KeyboardEvent } from 'react';
import { CONS } from './defs';
import { arc, curve, dot, figure, poly, rng } from './figures';
import { moonP } from './stat';
import { FigLayers, StarGlyph, css, f1, gradeOf, ray, seg, stage, type Tiers } from './art';
import type { ConDef, StarDef } from './types';

/** 성도 위의 자리: 상자 안 좌표를 별자리의 크기 · 기울기 · 자리로 옮긴다 */
export function place(c: ConDef, s: { x: number; y: number }): [number, number] {
  const r = c.rot * Math.PI / 180, x = (s.x - 50) * c.s / 100, y = (s.y - 50) * c.s / 100;
  return [c.cx + x * Math.cos(r) - y * Math.sin(r), c.cy + x * Math.sin(r) + y * Math.cos(r)];
}
const keyGo = (fn: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

// ════════ 큰 성도 ════════
const W = 1200, Hh = 760, IN = 24, OX = 600, OY = 1160;   // 격자의 극은 그림 아래 바깥 — 위도선은 완만한 활, 경도선은 부챗살
/** 성도 좌표: 극에서의 거리 R 과 방위 a(도, 0 = 정북) */
const pol = (R: number, a: number): [number, number] => { const t = a * Math.PI / 180; return [OX + Math.sin(t) * R, OY - Math.cos(t) * R]; };
/** 은하수의 중심선: 왼쪽 위에서 오른쪽 아래로 흐르는 완만한 S */
const milky = (t: number): [number, number] => { const u = 1 - t; return [u * u * u * 40 + 3 * u * u * t * 420 + 3 * u * t * t * 700 + t * t * t * 1170, u * u * u * 90 + 3 * u * u * t * 250 + 3 * u * t * t * 470 + t * t * t * 700]; };

/** 뒤에 깔리는 것: 격자 · 은하수 · 잔별 · 황도 · 테두리와 눈금 띠 · 네 귀 장식. 한 번만 만들고, 요소 수를 줄이려고 종류마다 path 한 줄로 모은다 */
function Backdrop() {
  const uid = useId().replace(/[^a-z0-9]/gi, '');
  const g = useMemo(() => {
    const r = rng(20261), gauss = () => (r() + r() + r() + r() - 2) / 2;
    // 격자: 위도 활은 35 칸(=5°)마다 가는 선, 70 칸(=10°)마다 조금 굵게. 경도 부챗살은 5°마다, 15°(=1시간)마다 굵게
    let fineG = '', boldG = ''; const decs: { y: number; label: string }[] = [], ras: { x: number; label: string }[] = [];
    for (let R = 425, i = 0; R <= 1300; R += 35, i++) {
      const a = Math.min(64, Math.atan2(W / 2 + 10, Math.max(1, OY - Hh)) * 180 / Math.PI + 4), d = curve(arc(OX, OY, R, R, -90 - a, -90 + a, 26)), major = i % 2 === 1;
      if (major) boldG += d; else fineG += d;
      const dx = OX - IN, yy = R > dx ? OY - Math.sqrt(R * R - dx * dx) : -1;
      if (major && yy > IN + 56 && yy < Hh - IN - 40) decs.push({ y: yy, label: `${(i - 11) * 5 >= 0 ? '+' : '−'}${String(Math.abs((i - 11) * 5)).padStart(2, '0')}°` });
    }
    for (let a = -60; a <= 60; a += 5) {
      const d = poly([pol(410, a), pol(1320, a)]); if (a % 15 === 0) boldG += d; else fineG += d;
      const x = OX + Math.tan(a * Math.PI / 180) * (OY - IN); if (x > IN + 40 && x < W - IN - 40) { const min = 12 * 60 - a * 4, h = Math.floor(min / 60), m = min % 60; ras.push({ x, label: `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}` }); }
    }
    // 은하수: 중심선 둘레에 흩뿌린 점. 밀도와 너비가 굽이마다 달라지고, 한가운데에 어두운 틈이 한 줄 지나간다
    let mw1 = '', mw2 = '';
    for (let i = 0; i < 1500; i++) {
      const t = r(), [cx, cy] = milky(t), [nx, ny] = milky(Math.min(1, t + .01)), tx = nx - cx, ty = ny - cy, tl = Math.hypot(tx, ty) || 1;
      const wide = 34 + 26 * Math.sin(t * 9.4 + 1) + 16 * Math.sin(t * 23), dens = .55 + .45 * Math.sin(t * 13 + 2) * Math.sin(t * 5.3);
      if (r() > dens) continue;
      const off = gauss() * wide; if (Math.abs(off - 6 * Math.sin(t * 30)) < 5 && t > .2 && t < .85 && r() < .8) continue;
      const x = cx - ty / tl * off + gauss() * 5, y = cy + tx / tl * off + gauss() * 5; if (x < IN + 3 || x > W - IN - 3 || y < IN + 3 || y > Hh - IN - 3) continue;
      if (r() < .78) mw1 += dot(x, y); else mw2 += dot(x, y);
    }
    // 잔별 세 등급: 작은 것이 가장 많고, 은하수 가까이에 더 모인다
    const st = ['', '', '']; const big: [number, number][] = [];
    for (let i = 0; i < 520; i++) {
      let x: number, y: number;
      if (r() < .42) { const [cx, cy] = milky(r()); x = cx + gauss() * 110; y = cy + gauss() * 110; } else { x = r() * W; y = r() * Hh; }
      if (x < IN + 4 || x > W - IN - 4 || y < IN + 4 || y > Hh - IN - 4) continue;
      const m = r(), k = m < .72 ? 0 : m < .95 ? 1 : 2; st[k] += dot(x, y); if (k === 2 && big.length < 9) big.push([x, y]);
    }
    // 테두리: 바깥 한 줄 · 눈금 띠 · 안쪽 굵은 줄 · 그 안의 가는 줄
    let tk = '', tkL = '';
    for (let x = IN; x <= W - IN; x += 8) { const L = (x - IN) % 40 === 0; (L ? (tkL += `M${x} ${IN}v-9M${x} ${Hh - IN}v9`) : (tk += `M${x} ${IN}v-5M${x} ${Hh - IN}v5`)); }
    for (let y = IN; y <= Hh - IN; y += 8) { const L = (y - IN) % 40 === 0; (L ? (tkL += `M${IN} ${y}h-9M${W - IN} ${y}h9`) : (tk += `M${IN} ${y}h-5M${W - IN} ${y}h5`)); }
    // 네 귀: 작은 방위 장미 (고리 둘과 여덟 살)
    let rose = '', roseF = '';
    for (const [x, y] of [[IN, IN], [W - IN, IN], [W - IN, Hh - IN], [IN, Hh - IN]]) {
      rose += curve(arc(x, y, 13, 13, 0, 360, 20), true) + curve(arc(x, y, 8.6, 8.6, 0, 360, 16), true);
      roseF += ray(x, y, 12.4, 1.7, 0) + ray(x, y, 12.4, 1.7, 90) + ray(x, y, 7.6, 1.2, 45) + ray(x, y, 7.6, 1.2, 135);
    }
    // 황도: 완만한 활과 5°쯤마다의 잔눈금
    const ecl = arc(OX, OY + 520, 1380, 1380, -116, -64, 40), eclD = curve(ecl); let eclT = '';
    ecl.forEach(([x, y], i) => { if (i % 2) return; const dx = x - OX, dy = y - (OY + 520), l = Math.hypot(dx, dy); eclT += `M${f1(x)} ${f1(y)}l${f1(dx / l * (i % 8 ? 4 : 7))} ${f1(dy / l * (i % 8 ? 4 : 7))}`; });
    return { fineG, boldG, decs, ras, mw1, mw2, st, big, tk, tkL, rose, roseF, eclD, eclT };
  }, []);
  return <g aria-hidden="true">
    <defs><clipPath id={uid + 'c'}><rect x={IN} y={IN} width={W - IN * 2} height={Hh - IN * 2} /></clipPath><path id={uid + 'e'} d={g.eclD} /></defs>
    <g clipPath={`url(#${uid}c)`}>
      <path d={g.fineG} className="at-g1" /><path d={g.boldG} className="at-g2" />
      <path d={g.mw1} className="at-mw" /><path d={g.mw2} className="at-mw two" />
      <path d={g.eclD} className="at-ecl" /><path d={g.eclT} className="at-g2" />
      <text className="at-scale at-eclt" dy="-7"><textPath href={`#${uid}e`} startOffset="71%">ECLIPTICA</textPath></text>
      <path d={g.st[0]} className="at-fs s0" /><path d={g.st[1]} className="at-fs s1" /><path d={g.st[2]} className="at-fs s2" />
      {g.big.map(([x, y], i) => <path key={i} className={'at-spark' + (i % 3 === 0 ? ' fx-twinkle' : '')} style={css({ '--d': `${i * .7}s`, '--t': `${5 + i % 3}s` })} d={ray(x, y, 4.6, .5, 0) + ray(x, y, 6, .5, 90)} />)}
    </g>
    <rect x="7" y="7" width={W - 14} height={Hh - 14} className="at-f1" /><rect x={IN} y={IN} width={W - IN * 2} height={Hh - IN * 2} className="at-f3" /><rect x={IN + 4} y={IN + 4} width={W - IN * 2 - 8} height={Hh - IN * 2 - 8} className="at-f1" />
    <path d={g.tk} className="at-f0" /><path d={g.tkL} className="at-f1" />
    <g className="at-rose"><path d={[[IN, IN], [W - IN, IN], [W - IN, Hh - IN], [IN, Hh - IN]].map(([x, y]) => curve(arc(x, y, 13, 13, 0, 360, 20), true)).join('')} className="at-rosebg" /><path d={g.rose} className="at-f1" /><path d={g.roseF} className="at-rosef" /></g>
    <g className="at-scale">{g.ras.map(a => <text key={a.label} x={f1(a.x)} y={IN + 22} textAnchor="middle">{a.label}</text>)}{g.decs.map(d => <text key={d.label} x={IN + 12} y={f1(d.y - 5)}>{d.label}</text>)}</g>
  </g>;
}

/** 카르투슈: 장식 틀 안의 제목 · 별 등급 범례 · 눈금자 · 오늘의 달 */
function Cartouche({ title, lit, total }: { title: string; lit: number; total: number }) {
  const x = 962, y = 584, w = 206, h = 140, c = 9, frame = (i: number) => `M${x + i + c} ${y + i}H${x + w - i - c}l${c} ${c}V${y + h - i - c}l${-c} ${c}H${x + i + c}l${-c} ${-c}V${y + i + c}Z`;
  const p = moonP(Date.now()), mx = x + w - 30, my = y + 30, rx = Math.abs(Math.cos(2 * Math.PI * p)) * 9, wax = p < .5, gib = p > .25 && p < .75;
  const moon = `M${mx} ${my - 9}A9 9 0 0 ${wax ? 1 : 0} ${mx} ${my + 9}A${f1(rx)} 9 0 0 ${wax ? (gib ? 1 : 0) : (gib ? 0 : 1)} ${mx} ${my - 9}Z`;
  let ruler = ''; for (let i = 0; i <= 20; i++) ruler += `M${x + 22 + i * 7} ${y + h - 20}v${i % 10 === 0 ? -8 : i % 5 === 0 ? -6 : -3.5}`;
  return <g className="at-cart2" aria-hidden="true">
    <path d={frame(0)} className="at-cartbg" /><path d={frame(0)} className="at-f3" /><path d={frame(4)} className="at-f1" />
    <path d={[[x + c, y + c], [x + w - c, y + c], [x + w - c, y + h - c], [x + c, y + h - c]].map(([a, b]) => dot(a, b)).join('')} className="at-fs s2" />
    <text className="at-ctitle" x={x + 20} y={y + 32}>{title}</text>
    <text className="at-scale" x={x + 20} y={y + 50}>{String(lit).padStart(2, '0')} / {String(total).padStart(2, '0')}</text>
    <circle cx={mx} cy={my} r="9" className="at-f1" /><path d={moon} className="at-moonf" /><circle cx={mx} cy={my} r="12.5" className="at-f0" strokeDasharray="1 3" />
    <path d={`M${x + 16} ${y + 60}H${x + w - 16}`} className="at-f1" />
    {[0, 1, 2, 3].map(gr => <g key={gr}><StarGlyph x={x + 32 + gr * 47} y={y + 80} grade={gr} k={gr === 3 ? .8 : .95} /><text className="at-scale" x={x + 32 + gr * 47} y={y + 104} textAnchor="middle">{['—', 'I', 'II', 'III'][gr]}</text></g>)}
    <path d={`M${x + 22} ${y + h - 20}h140`} className="at-f1" /><path d={ruler} className="at-f1" />
  </g>;
}

/** 별자리의 경계: 상자를 조금 넓혀 두 귀를 계단처럼 깎은 점선 (별자리마다 깎이는 귀가 다르다) */
function boundary(c: ConDef, i: number) {
  const r = rng(77 + i * 13), h = c.s / 2 + 16, x0 = c.cx - h, x1 = c.cx + h, y0 = c.cy - h, y1 = c.cy + h + 30, n = () => 14 + Math.floor(r() * 22), a = n(), b = n(), e = n(), k = Math.floor(r() * 4);
  const P: [number, number][][] = [[[x0, y0 + a], [x0 + b, y0 + a], [x0 + b, y0]], [[x1 - b, y0], [x1 - b, y0 + a], [x1, y0 + a]], [[x1, y1 - e], [x1 - a, y1 - e], [x1 - a, y1]], [[x0 + e, y1], [x0 + e, y1 - b], [x0, y1 - b]]];
  const corner = (j: number): [number, number][] => j === k || j === (k + 2) % 4 ? P[j] : [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]][j] as [number, number]];
  return poly([0, 1, 2, 3].flatMap(corner), true);
}

/** 큰 성도. 별자리를 누르면 onPick(id) */
export function Sky({ tiers, sel, onPick, name, starName, title }: { tiers: Tiers; sel: string | null; onPick: (id: string) => void; name: (c: ConDef) => string; starName: (s: StarDef) => string; title: string }) {
  const bounds = useMemo(() => CONS.map(boundary).join(''), []), all = CONS.flatMap(c => c.stars), lit = all.filter(s => tiers(s.id) > 0).length;
  return <svg className="at-skysvg" viewBox={`0 0 ${W} ${Hh}`} role="group" aria-label={title}>
    <Backdrop />
    <path d={bounds} className="at-bound" aria-hidden="true" />
    {CONS.map((c, ci) => {
      const pos = new Map(c.stars.map(s => [s.id, place(c, s)])), n = c.stars.filter(s => tiers(s.id) > 0).length, done = n === c.stars.length, h = c.s / 2 + 8, on = sel === c.id, fig = figure(c.id);
      return <g key={c.id} className={'at-con' + (done ? ' done' : '') + (on ? ' on' : '')} role="button" tabIndex={0} aria-pressed={on} aria-label={`${name(c)} ${n}/${c.stars.length}`} onClick={() => onPick(c.id)} onKeyDown={keyGo(() => onPick(c.id))}>
        <rect x={c.cx - h} y={c.cy - h} width={h * 2} height={h * 2 + 38} className="at-hit" />
        <path className="at-brk" d={[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => `M${c.cx + sx * h} ${c.cy + sy * h - sy * 12}v${sy * 12}h${-sx * 12}`).join('')} />
        {fig && <g transform={`translate(${c.cx} ${c.cy}) rotate(${c.rot}) scale(${c.s / 100}) translate(-50 -50)`}><FigLayers fig={fig} p={stage(n, c.stars.length)} mode="keep" /></g>}
        {c.edges.map(([a, b], i) => { const full = tiers(a) > 0 && tiers(b) > 0; return <path key={i} d={seg(pos.get(a)!, pos.get(b)!, 8)} pathLength={full ? 1 : undefined} className={full ? 'at-ln fx-draw' : 'at-ln off'} style={full ? css({ '--d': `${.15 + ci * .08 + i * .09}s` }) : undefined} />; })}
        {c.stars.map(s => { const p = pos.get(s.id)!, tr = tiers(s.id); return <g key={s.id}><title>{tr || !s.hidden ? starName(s) : '?????'}</title><StarGlyph x={f1(p[0])} y={f1(p[1])} grade={gradeOf(tr, s.at.length)} k={.95} hidden={s.hidden} gold={done} /></g>; })}
        <text className="at-cname" x={c.cx} y={c.cy + h + 17} textAnchor="middle">{name(c)}</text>
        <text className="at-cno" x={c.cx} y={c.cy + h + 34} textAnchor="middle">{c.no} · {String(n).padStart(2, '0')}/{String(c.stars.length).padStart(2, '0')}</text>
      </g>;
    })}
    <Cartouche title={title} lit={lit} total={all.length} />
  </svg>;
}
