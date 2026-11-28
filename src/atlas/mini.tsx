// 성좌 도감에서 켤 때부터 있어야 하는 조각: 글 도우미 · 홈에 놓을 작은 요약 · 별이 켜질 때 구석에 뜨는 카드
// 도감 화면 · 대화 서랍 패널(ui.tsx)과 큰 성도(sky.tsx)는 처음 열 때 받는다 — 여기에는 그것들을 싣지 않는다
import { useEffect, useState, type JSX, type ReactNode } from 'react';
import { S, on } from '../lib/core';
import { go } from '../lib/router';
import { Icon, useEvents } from '../kit';
import { ux } from '../features/usersettings';
import { t, fmtNum } from '../i18n';
import { CONS, MILES, STARS, conOf, starOf } from './defs';
import { A, cfg, doneCount, litCount, recent, tierNow } from './logic';
import { ConArt, EmptyArt, PersonArt, StarGlyph, gradeOf } from './art';
import type { ConDef, Lit, MileDef, StarDef } from './types';

// ── 글 ──
export const conName = (c: ConDef) => t('atlas.c.' + c.id + '.n');
export const conLine = (c: ConDef) => t('atlas.c.' + c.id + '.d');
export const starName = (s: StarDef) => t('atlas.s.' + s.id + '.n');
/** 조건 글. 숨은 별은 켜지기 전까지 가린다. 단계가 있으면 다음 문턱(다 올랐으면 마지막 문턱)을 적는다 */
export const starCond = (s: StarDef, tier: number, reached = false) => s.hidden && !tier ? '?????' : t('atlas.s.' + s.id + '.c', { n: fmtNum(s.at[Math.min(reached ? tier - 1 : tier, s.at.length - 1)] / (s.unit || 1)) });
export const mileName = (m: MileDef) => t('atlas.m.' + m.id + '.n');
export const mileCond = (m: MileDef) => t('atlas.m.' + m.id + '.c');
export const p2 = (n: number) => String(n).padStart(2, '0');
export const day = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`; };
export const ROMAN = ['', 'I', 'II', 'III'];
export const frac = (v: number, at: number, unit = 1) => `${fmtNum(Math.floor(Math.min(v, at) / unit))}/${fmtNum(at / unit)}`;
export const One = ({ grade, hidden, gold }: { grade: number; hidden?: boolean; gold?: boolean }) => <svg className="fx-art at-one" viewBox="-13 -13 26 26" aria-hidden="true"><StarGlyph x={0} y={0} grade={grade} k={.8} hidden={hidden} gold={gold} /></svg>;
export const Meter = ({ p, label }: { p: number; label: string }) => <div className="fx-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} style={{ ['--p' as string]: Math.max(0, Math.min(1, p)) }} />;
export const mileLit = (charId: string) => MILES.map(m => !!A.rec.per[charId]?.[m.id]);

// ── 홈에 놓을 작은 요약: 전체 진척과 최근 켜진 별 셋 ──
export function AtlasMini(): JSX.Element {
  useEvents('atlas:changed');
  const lit = litCount(), total = STARS.length, rec = recent(3);
  return <div className="at-mini fx-night fx-frame fx-grain">
    <button className="at-mhead fx-tap" onClick={() => go('atlas')} aria-label={t('atlas.open')}>
      <span className="at-mart"><ConArt con={conOf(rec[0]?.s.con || '') || CONS[0]} tiers={tierNow} size="mid" draw={false} k={1.5} /></span>
      <span className="at-mtx"><span className="fx-lbl kr">{t('atlas.title')}</span><span className="at-mbig"><b className="fx-num">{p2(lit)}</b><span className="fx-num dim">/ {p2(total)}</span></span><Meter p={lit / total} label={t('atlas.sum.lit')} /></span>
    </button>
    {rec.length ? <ul className="at-recent fx-rows dash">{rec.map(({ s, at, tier }) => <li key={s.id}><button className="fx-tap" onClick={() => go('atlas', { con: s.con })}><One grade={gradeOf(tier, s.at.length)} /><span>{starName(s)}</span><span className="fx-num dim">{day(at)}</span></button></li>)}</ul>
      : <div className="at-mempty"><EmptyArt /><p>{t('atlas.sum.none')}</p></div>}
    <div className="fx-kv at-mfoot"><span>{t('atlas.sum.cons')}</span><i /><b>{p2(doneCount())}/{p2(CONS.length)}</b></div>
  </div>;
}

// ── 별이 켜지는 순간의 카드 ──
let ac: AudioContext | null = null;
/** 짧은 한 음. 설정의 알림음을 꺼 두었으면 내지 않고, 크기도 그 설정을 따른다 */
export function tone(bright = false) {
  const u = ux(); if (!cfg().sound || !u.sound) return;
  try {
    ac ||= new AudioContext(); if (ac.state === 'suspended') void ac.resume();
    const vol = Math.max(0, Math.min(100, +u.soundVolume || 0)) / 100; if (!vol) return;
    const t0 = ac.currentTime + .02, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = bright ? 1567.98 : 1174.66;
    g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.22 * vol, t0 + .015); g.gain.exponentialRampToValueAtTime(.0001, t0 + .9);
    o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + .95);
  } catch { /* 소리를 못 내는 환경 */ }
}
interface Card { key: number; lit: Lit }
let seq = 0;
function CardView({ lit, onClose }: { lit: Lit; onClose: () => void }) {
  let art: ReactNode, label: string, title: string, line: string, to: unknown;
  if (lit.kind === 'star') {
    const s = starOf(lit.id)!, c = conOf(s.con)!;
    art = <ConArt con={c} tiers={tierNow} size="mid" hot={s.id} k={1.5} />; label = lit.done ? t('atlas.card.done', { con: conName(c) }) : lit.tier > 1 ? t('atlas.card.brighter', { tier: ROMAN[lit.tier] }) : t('atlas.card.lit');
    title = starName(s); line = starCond(s, lit.tier, true); to = { con: c.id };
  } else if (lit.kind === 'mile') {
    const m = MILES.find(x => x.id === lit.id)!, ch = S.get('chars', lit.charId || ''), name = ch?.name || '';
    art = <PersonArt name={name} lit={mileLit(lit.charId || '')} size="mid" hot={MILES.indexOf(m)} k={1.5} />; label = t('atlas.card.person', { name }); title = mileName(m); line = mileCond(m); to = { charId: lit.charId };
  } else { art = <ConArt con={CONS[0]} tiers={tierNow} size="mid" k={1.5} />; label = t('atlas.title'); title = lit.done ? t('atlas.card.more', { n: lit.n || 0 }) : t('atlas.card.many', { n: lit.n || 0 }); line = lit.done ? t('atlas.card.moreHint') : t('atlas.card.manyHint'); to = undefined; }
  return <div className="at-card fx-night fx-frame fx-grain">
    <button className="at-cmain" onClick={() => { onClose(); go('atlas', to); }}><span className="at-cart">{art}</span><span className="at-cbody"><span className="fx-lbl kr">{label}</span><b>{title}</b><small>{line}</small></span></button>
    <button className="at-cx" aria-label={t('common.close')} onClick={onClose}><Icon name="x" size={13} /></button>
  </div>;
}
/** 화면 구석의 카드 줄. 한꺼번에 여럿 켜지면 둘만 보여 주고 나머지는 수로 묶는다 */
export function Cards() {
  const [list, setList] = useState<Card[]>([]);
  useEffect(() => on<Lit[]>('atlas:lit', lits => {
    if (!cfg().card || !lits?.length) return;
    // 별자리를 완성한 별 · 단계가 높은 별을 앞에
    const sorted = [...lits].sort((a, b) => +(b.done || 0) - +(a.done || 0) || b.tier - a.tier), show = sorted.length > 3 ? [...sorted.slice(0, 2), { kind: 'many', id: '', tier: 0, n: sorted.length - 2, done: true } as Lit] : sorted;
    const cards = show.map(lit => ({ key: ++seq, lit }));
    setList(l => [...l, ...cards].slice(-2)); tone(sorted.some(l => l.done && l.kind === 'star'));   // 카드는 둘까지만: 입력창과 글을 가리지 않게
    for (const c of cards) setTimeout(() => setList(l => l.filter(x => x.key !== c.key)), 7500);
  }), []);
  return <div className="at-toasts" role="status" aria-live="polite">{list.map(c => <CardView key={c.key} lit={c.lit} onClose={() => setList(l => l.filter(x => x !== c))} />)}</div>;
}
