// 장기기억 — 기억 탭 (옛 memoria-views.js 의 vMemories)
import { Btn } from '../../kit';
import type { FormDefs } from '../../ui';
import type { MemItem } from '../types';
import { Chip, Del, Ib, Ico, KindBadge, Meter, None, Revive, Sec, VIS_IC, editBox, kindLabel, pct, safe, showSource, turnTag, useBump, type StOpen } from './parts';
import { parsePhraseList } from '../craft';
import { MANUAL_MAX, Mx, cut, noMap, onJump } from './viewsShared';
import { toast } from '../../ui';
import { t } from '../../i18n';
import { Tr } from './ReaderView';
import * as memMod from '../../lib/memory';
import { useWindow } from './parts';
import { openPassageDialog } from './Passage';

const memDefs = (owners: string[]): FormDefs => {
  const { KINDS, VIS } = memMod;
  return [
    { k: 'summary', label: t('memoria.memories.f.summary'), type: 'area', rows: 3 }, { k: 'kind', label: t('memoria.memories.f.kind'), type: 'select', opts: Object.keys(KINDS).map((k): [string, string] => [k, kindLabel(k)]), third: true }, { k: 'visibility', label: t('memoria.memories.f.visibility'), type: 'select', opts: Object.entries(VIS), third: true }, { k: 'owner', label: t('memoria.memories.f.owner'), third: true, ph: owners.join(', ') },
    { k: 'knowers', label: t('memoria.memories.f.knowers'), type: 'tags', hint: t('memoria.memories.f.knowersHint') },
    { k: 'guessers', label: t('memoria.memories.f.guessers'), type: 'tags', hint: t('memoria.memories.f.guessersHint') },
    { k: 'unaware', label: t('memoria.memories.f.unaware'), type: 'tags', half: true, hint: t('memoria.memories.f.unawareHint') }, { k: 'keepFrom', label: t('memoria.memories.f.keepFrom'), type: 'tags', half: true, hint: t('memoria.memories.f.keepFromHint') },
    { k: 'when', label: t('memoria.memories.f.when'), type: 'select', opts: [['', t('memoria.memories.era.now')], ['past', t('memoria.memories.era.past')], ['dream', t('memoria.memories.era.dream')], ['told', t('memoria.memories.era.told')]], hint: t('memoria.memories.f.whenHint') },
    { k: 'importance', label: t('memoria.memories.f.importance'), type: 'range', min: 0, max: 1, step: 0.05 }, { k: 'quote', label: t('memoria.memories.f.quote'), type: 'area', rows: 2 }, { k: 'by', label: t('memoria.memories.f.by') },
    { k: 'entities', label: t('memoria.memories.f.entities'), type: 'tags', half: true }, { k: 'hints', label: t('memoria.memories.f.hints'), type: 'tags', half: true }, { k: 'tags', label: t('memoria.memories.f.tags'), type: 'tags', half: true }, { k: 'trigger', label: t('memoria.memories.f.trigger'), half: true, ph: t('memoria.memories.f.triggerPh') },
    { k: 'pinned', label: t('memoria.memories.f.pinned'), type: 'check' }, { k: 'disabled', label: t('memoria.memories.f.disabled'), type: 'check' }];
};
export async function editMem(st: StOpen, m?: MemItem) {
  const mem = st.mem, M = Mx(), owners = [...new Set([...mem.cast.map(c => c.name), ...mem.memories.map(x => x.owner).filter(Boolean)])] as string[];
  const d = await editBox<Partial<MemItem>>(m ? t('memoria.memories.editTitle') : t('memoria.memories.addTitle'), m ? { knowers: [], guessers: [], ...m } : { kind: 'fact', summary: '', quote: '', importance: 0.8, entities: [], tags: ['manual'], hints: [], visibility: 'public', owner: '', knowers: [], trigger: '', pinned: false, disabled: false }, memDefs(owners), { wide: true });
  if (!d || !d.summary?.trim()) return;
  d.summary = cut(d.summary, MANUAL_MAX);
  d.quote = cut(String(d.quote || '').trim().replace(/^["“”「」『』]+|["“”「」『』]+$/g, ''), 400); d.by = cut(d.by || '', 60).trim() || undefined;
  // 아는 사람은 비공개 기억에만 남긴다 — 이름은 인물 카드의 표기로 맞춘다
  d.knowers = (d.visibility || 'public') === 'public' ? [] : [...new Set((d.knowers || []).map(e => M.canonName(mem, cut(e, 60))).filter(Boolean))].slice(0, 6);
  d.guessers = (d.visibility || 'public') === 'public' ? [] : [...new Set((d.guessers || []).map(e => M.canonName(mem, cut(e, 60))).filter(Boolean))].filter(n => n !== d.owner && !(d.knowers || []).includes(n)).slice(0, 4);
  // 아는 사람 · 짐작하는 사람을 손으로 고쳤으면 잠근다 — 사서가 "나중에 알게 됐다"로 덮어쓰지 않는다
  const same = (a?: string[], b?: string[]) => [...(a || [])].sort().join('\u0001') === [...(b || [])].sort().join('\u0001');
  if (m && (!same(m.knowers, d.knowers) || !same(m.guessers, d.guessers))) { d.knowLock = true; d.learned = undefined; }
  if (!d.guessers.length) d.guessers = undefined;
  // 모르는 사람 · 숨기는 상대: 비공개 기억에만, 아는 사람과 겹치지 않게
  const pick = (xs?: string[]) => { const known = new Set([d.owner, ...(d.knowers || [])].filter(Boolean)), out = (d.visibility || 'public') === 'public' ? [] : [...new Set((xs || []).map(e => M.canonName(mem, cut(e, 60))).filter(n => n && !known.has(n)))].slice(0, 6); return out.length ? out : undefined; };
  d.unaware = pick(d.unaware); d.keepFrom = pick(d.keepFrom);
  if (!d.when) d.when = undefined;
  if (m) { if (d.summary !== m.summary || d.quote !== (m.quote || '') || (d.by || '') !== (m.by || '')) d.manual = true; Object.assign(m, d); delete m.av; delete m.acv; for (const k of ['unaware', 'keepFrom', 'when', 'by'] as const) if (m[k] === undefined) delete m[k]; await M.save(mem); }   // 직접 다듬은 기억은 스와이프 롤백 · 상한 정리 · 서고 정리에서 보호한다
  else { await M.add(st.chat.id, d); toast(t('memoria.memories.added'), 'ok'); }
  st.draw();
}

type Sorter = (a: MemItem, b: MemItem) => number;
const sorts: Record<string, Sorter> = { new: (a, b) => (b.turn ?? 0) - (a.turn ?? 0) || (b.ts || 0) - (a.ts || 0), imp: (a, b) => (b.importance || 0) - (a.importance || 0), echo: (a, b) => (b.echoes || 0) - (a.echoes || 0) || (b.shown || 0) - (a.shown || 0) };
type FilterKey = 'kind' | 'vis' | 'owner' | 'sort' | 'only';

export function Memories({ st }: { st: StOpen }) {
  const { KINDS, VIS } = memMod, mem = st.mem, no = noMap(st), owners = [...new Set(mem.memories.map(m => m.owner).filter(Boolean))] as string[];
  // 검색칸에 글을 치는 동안에는 목록만 갈아 끼운다 — 검색칸까지 새로 만들면 한글 조합이 끊긴다
  const drawList = useBump();
  const save = async () => { await Mx().save(mem); drawList(); };
  // 이 대화에서 회상하지 않을 말 — 입력을 마쳤을 때(칸을 떠나거나 Enter) 적는다. 대화마다 서고에 따로 저장된다
  const setMute = async (inp: HTMLInputElement) => { const next = parsePhraseList(inp.value).slice(0, 60); inp.value = next.join(', '); if (next.join('\u0001') === (mem.recallMute || []).join('\u0001')) return; if (next.length) mem.recallMute = next; else delete mem.recallMute; await Mx().save(mem); };
  const card = (m: MemItem) => {
    const n = no.get(m.msgId as string) ?? -1, others = (m.knowers || []).filter(k => k && k !== m.owner), hidden = (m.visibility || 'public') !== 'public', vis = m.visibility || '';
    const knowsNow = new Set([m.owner, ...(m.knowers || [])].filter(Boolean)), blind = (m.unaware || []).filter(n => !knowsNow.has(n)), hideFrom = (m.keepFrom || []).filter(n => !knowsNow.has(n));
    return <article key={m.id} className={`mm-card${m.disabled || m.retired ? ' off' : ''}${m.pinned ? ' pinned' : ''}`}>
      <header><KindBadge k={m.kind} />{m.when ? <span className={`mm-when w-${m.when}`} title={t(`memoria.memories.era.${m.when}Title`)}>{t(`memoria.memories.era.${m.when}`)}</span> : null}{m.closed ? <button type="button" className="mm-tag dash" title={t('memoria.memories.closedTitle')} onClick={e => { e.stopPropagation(); delete m.closed; void save(); }}>{t('memoria.memories.closed')}</button> : null}{n >= 0 ? <button className="mm-st-jump" type="button" title={t('memoria.memories.jumpTitle')} data-mes={n}>{`#${n}`}</button> : <span className="mm-turn" title={t('memoria.memories.noSource')}>{turnTag(mem, m)}</span>}
        <span className="mm-vis" title={`${VIS[vis] || VIS.public}${m.owner ? t('memoria.memories.ownerSuffix', { owner: m.owner }) : ''}${others.length ? t('memoria.memories.knowersSuffix', { names: others.join(', ') }) : ''}`}><Ico name={VIS_IC[vis] || 'globe'} size={13} />{hidden ? (m.owner || VIS[vis]) : null}</span>
        <span className="mm-imp" title={t('memoria.memories.importance')}><Meter v={m.importance || 0} max={1} />{pct(m.importance)}</span>{m.shown ? <span className="mm-echo" title={t('memoria.memories.echoTitle')}>{t('memoria.memories.echo', { shown: m.shown, echoes: m.echoes || 0 })}</span> : null}
        {m.retired ? <Revive title={t('memoria.memories.reviveTitle') + (m.retired.now ? t('memoria.memories.retiredNow', { now: m.retired.now }) : '')} onClick={() => { delete m.retired; void save(); }} /> : null}
        <span className="mm-actions"><Ib name="book" title={t('memoria.memories.source')} onClick={() => showSource(st, m)} />{m.retired ? null : <Ib name="glass" title={t('memoria.memories.retire')} onClick={() => { m.retired = { turn: -1, now: '', manual: true }; void save(); }} />}<Ib name="pin" title={m.pinned ? t('memoria.memories.unpin') : t('memoria.memories.pin')} onClick={() => { m.pinned = !m.pinned; void save(); }} cls={m.pinned ? 'on' : ''} />
          <Ib name={m.disabled ? 'eyeoff' : 'eye'} title={m.disabled ? t('memoria.memories.enable') : t('memoria.memories.disable')} onClick={() => { m.disabled = !m.disabled; void save(); }} /><Ib name="edit" title={t('common.edit')} onClick={() => editMem(st, m)} /><Del st={st} arr="memories" x={m} what={t('memoria.memories.thisMemory')} /></span></header>
      <p className="mm-sum"><Tr>{m.summary}</Tr></p>{m.quote ? <blockquote>{`"${m.quote}"`}</blockquote> : null}
      {(m.entities || []).length || (m.tags || []).length || (m.hints || []).length || m.trigger || (hidden && (others.length || blind.length || hideFrom.length)) ? <div className="mm-chips">{hidden && others.length ? <span className="mm-chip know" title={t('memoria.memories.knowChipTitle')}><Ico name={VIS_IC[vis] || 'lock'} size={11} />{t('memoria.memories.knowChip', { names: others.join(', ') })}</span> : null}
        {hidden && blind.length ? <span className="mm-chip unaware" title={t('memoria.memories.unawareChipTitle')}>{t('memoria.memories.unawareChip', { names: blind.join(', ') })}</span> : null}{hidden && hideFrom.length ? <span className="mm-chip keepfrom" title={t('memoria.memories.keepFromChipTitle')}>{t('memoria.memories.keepFromChip', { names: hideFrom.join(', ') })}</span> : null}
        {(m.entities || []).map((e, i) => <Chip key={'e' + i} text={'@' + e} cls="ent" />)}{(m.tags || []).map((t, i) => <Chip key={'t' + i} text={'#' + t} />)}{(m.hints || []).map((t, i) => <Chip key={'h' + i} text={'?' + t} cls="hint" />)}{m.trigger ? <Chip text={'⚑ ' + m.trigger} cls="trig" /> : null}</div> : null}
    </article>;
  };
  const q = String(st.q || '').toLowerCase();
  const items = mem.memories.filter(m => (!st.kind || m.kind === st.kind) && (!st.vis || m.visibility === st.vis) && (!st.owner || m.owner === st.owner || (m.knowers || []).includes(st.owner)) && (st.only !== 'pin' || m.pinned) && (st.only !== 'off' || m.disabled) && (st.only !== 'retired' || !!m.retired) && (st.only !== 'manual' || m.manual) && (st.only !== 'ep' || (m.tags || []).includes('episode_raw')) && (st.only !== 'noep' || !(m.tags || []).includes('episode_raw'))
    && (!q || `${m.summary} ${m.quote || ''} ${(m.entities || []).join(' ')} ${(m.tags || []).join(' ')} ${(m.hints || []).join(' ')} ${(m.knowers || []).join(' ')}`.toLowerCase().includes(q))).sort(sorts[st.sort] || sorts.new);
  const sel = (key: FilterKey, opts: (readonly [string, string])[], title: string, full = false) => <select className="inp auto" title={title} value={st[key] || ''} onChange={e => { st[key] = e.target.value; void full; st.draw(); }}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  const kinds = Object.keys(KINDS).map(k => [k, mem.memories.filter(m => m.kind === k).length] as const).filter(x => x[1]);
  // 카드는 보이는 만큼만 그린다 (200장을 한 번에 그리느라 탭이 늦게 뜨고 검색어 한 글자마다 멈췄다) — 내려가면 이어서 그린다. 거르는 조건이 바뀌면 처음부터
  const [shown, more] = useWindow(st, `mem|${st.kind}|${st.vis}|${st.owner}|${st.sort}|${st.only}|${q}`, Math.min(200, items.length), 24);
  const people = [...new Set([...owners, ...mem.memories.flatMap(m => m.knowers || [])])];
  // 휴대폰에서는 거르는 칸들을 「필터」 단추 뒤로 접는다 (검색칸 · 종류 칩만 늘 보인다). 켜 둔 조건 수를 단추에 적는다
  const activeFilters = [st.kind, st.vis, st.owner, st.only].filter(Boolean).length + (st.sort && st.sort !== 'new' ? 1 : 0) + ((mem.recallMute || []).length ? 1 : 0);
  return <div className="mm-view" onClick={onJump(st)}><Sec title={t('memoria.memories.title')} desc={t('memoria.memories.desc')} tools={<><Btn label={t('memoria.passage.btn')} ic="mark" title={t('memoria.passage.btnTitle')} onClick={() => openPassageDialog({ chat: st.chat, mem, msgs: st.msgs, onDone: () => st.draw() })} /><Btn label={t('common.add')} ic="plus" title={t('memoria.memories.addBtnTitle')} onClick={() => void editMem(st)} /></>}>
    <div className="mm-toolbar mm-findrow"><input className="inp" type="search" placeholder={t('memoria.memories.searchPh')} aria-label={t('memoria.memories.searchPh')} defaultValue={st.q || ''} onChange={e => { st.q = e.target.value; drawList(); }} />
      <button type="button" className={`btn ghost mm-filtbtn${st.memFilt ? ' on' : ''}`} aria-expanded={String(!!st.memFilt) as 'true' | 'false'} onClick={() => { st.memFilt = !st.memFilt; st.draw(); }}><Ico name="sliders" size={15} /><span>{activeFilters ? t('memoria.memories.filtersOn', { n: activeFilters }) : t('memoria.memories.filters')}</span></button></div>
    <div className={`mm-filters${st.memFilt ? ' open' : ''}`}><div className="mm-toolbar">{sel('kind', [['', t('memoria.memories.all')], ...Object.keys(KINDS).map((k): [string, string] => [k, kindLabel(k)])], t('memoria.memories.f.kind'), true)}{sel('vis', [['', t('memoria.memories.allVis')], ...Object.entries(VIS)], t('memoria.memories.vis'))}{people.length ? sel('owner', [['', t('memoria.memories.allKnowers')], ...people.map(o => [o, o] as const)], t('memoria.memories.ownerOrKnower')) : null}
      {sel('sort', [['new', t('memoria.memories.sort.new')], ['imp', t('memoria.memories.sort.imp')], ['echo', t('memoria.memories.sort.echo')]], t('memoria.memories.sort'))}{sel('only', [['', t('memoria.memories.all')], ['pin', t('memoria.memories.only.pin')], ['manual', t('memoria.memories.only.manual')], ['off', t('memoria.memories.only.off')], ['retired', t('memoria.memories.only.retired')], ['noep', t('memoria.memories.only.noep')], ['ep', t('memoria.memories.only.ep')]], t('memoria.memories.only'))}</div>
    <div className="mm-toolbar" title={t('memoria.memories.muteTitle')}><input className="inp" type="text" autoComplete="off" placeholder={t('memoria.memories.mutePh')} aria-label={t('memoria.memories.mutePh')} defaultValue={(mem.recallMute || []).join(', ')} onBlur={e => void setMute(e.currentTarget)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }} /></div></div>
    {kinds.length ? <div className="mm-kindbar">{kinds.map(([k, n]) => <button key={k} type="button" className={`mm-kindchip k-${safe(k)}${st.kind === k ? ' on' : ''}`} onClick={() => { st.kind = st.kind === k ? '' : k; st.draw(); }}>{kindLabel(k)}<small>{String(n)}</small></button>)}</div> : null}
    <small className="hint">{t('memoria.memories.count', { total: mem.memories.length, shown: items.length }) + (items.length > 200 ? t('memoria.memories.first200') : '')}</small>
    <div className="mm-list mm-st-results">{items.slice(0, shown).map(card)}{more}{items.length ? null : <None text={mem.memories.length ? t('memoria.memories.emptyFiltered') : t('memoria.memories.empty')} />}</div>
  </Sec></div>;
}
