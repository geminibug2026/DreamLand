// 장기기억 설정 탭: 설정 찾기 · 설정 세트 · 모든 설정 묶음 · 프롬프트 (부품과 창은 ConfigParts.tsx)
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Btn } from '../../kit';
import type { ChatM, Mem } from '../types';
import { BundleBar, Grid, Ico, M, Note, Num, SX, SearchBox, Sel, Shelves, Tb, Tog, Txt, applySearch, bundleDefaults, bundleOwner, get, openRepeatFinder, openSideSorter, put, reinject, searchInput, useNative } from './ConfigParts';
import { Sec, busyBtn, chatTitle, confirmList, ensureCfg, persistMsgs, review, saveCfg, useBump, type St, type StOpen } from './parts';
import { S } from '../../lib/core';
import { confirmBox, openModal, toast } from '../../ui';
import { fitPlan, fitChanges, median, FIT_KEYS } from '../fit';
import { msgsOf } from './parts';
import { tokens } from '../../lib/engine';
import { t, fmtNum } from '../../i18n';
import * as memMod from '../../lib/memory';
import * as core from '../../lib/core';
import * as libEmbed from '../../lib/embed';
import { hostOf } from '../engine/ties';
import type { MemoryApi } from '../engine/api';
import { backfill, bible, fillCues } from './Tools';
import { openRewindDialog } from './RewindModal';

export { bundleDefaults, bundleOwner };

// ════════ 기억 · 서술 방식 ════════
const shared = () => ['', memMod.PUBLIC_ONLY, memMod.NARRATOR];
const hasLocal = (mem: Mem | null) => !mem ? false : M().hasChatPerspective ? !!M().hasChatPerspective!(mem) : typeof mem.perspective === 'string';
async function setPersp(st: St, value: string, local: boolean) {
  if (typeof value !== 'string' || (!local && !shared().includes(value))) throw new Error(t('memoria.config.persp.errPick'));
  if (local && !(st.chat && st.mem)) throw new Error(t('memoria.config.persp.errNoChat'));
  const Mm = M();
  if (Mm.setPerspectivePreference) await Mm.setPerspectivePreference(st.mem, value, local);
  else { if (!local) { ensureCfg().perspective = value; saveCfg(); } if (st.mem) { if (local) st.mem.perspective = value; else delete st.mem.perspective; await Mm.save(st.mem); } }
  if (st.chat) Mm.override(st.chat.id, null); st.draft = null;   // 고쳐 둔 장부 · 초안은 새 방식과 맞지 않는다
}
function PerspBox({ st }: { st: St }) {
  const { PUBLIC_ONLY, NARRATOR } = memMod, SHARED = shared();
  const m = ensureCfg(), chat = st.chat, mem = st.mem, local = hasLocal(mem), pv = mem ? M().perspective(mem) : (m.perspective || ''), group = (chat?.charIds || []).length > 1, lead = S.get('chars', chat?.charIds?.[0])?.name || '';
  const opts: [string, string][] = [['', group ? t('memoria.config.persp.optAutoGroup') : t('memoria.config.persp.optAuto', { name: lead || t('memoria.config.persp.curChar') })], [PUBLIC_ONLY, t('memoria.config.persp.optPublic')], [NARRATOR, t('memoria.config.persp.optNarrator')]];
  if (local && mem) { const names = new Set(mem.cast.filter(c => !c.disabled).map(c => c.name)); if (lead && !group) names.add(lead); if (mem.perspective && !SHARED.includes(mem.perspective)) names.add(mem.perspective); for (const n of names) opts.push([n, n]); }
  const run = (fn: () => Promise<void>) => void fn().catch((e: Error) => toast(e.message || String(e), 'err')).finally(() => st.draw());
  let help = pv === NARRATOR ? t('memoria.config.persp.helpNarrator')
    : pv === PUBLIC_ONLY ? t('memoria.config.persp.helpPublic')
      : pv ? t('memoria.config.persp.helpPerson', { name: pv })
        : group ? t('memoria.config.persp.helpGroup')
          : t('memoria.config.persp.helpAuto', { name: lead || t('memoria.config.persp.otherChar') });
  if (m.authorizePrivate === false && pv !== PUBLIC_ONLY) help += t('memoria.config.persp.helpPrivateOff');
  return <div className="mm-persp mm-optset">
    <label className="field"><span className="field-label">{local ? t('memoria.config.persp.labelLocal') : t('memoria.config.persp.labelDefault')}</span>
      <select className="inp" aria-label={t('memoria.config.persp.aria')} defaultValue={pv} onChange={e => { const v = String(e.target.value || ''); run(() => setPersp(st, v, local)); }}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    <label className="check mm-opt"><input type="checkbox" defaultChecked={local} disabled={!(chat && mem)} onChange={e => { const on = e.target.checked; run(() => setPersp(st, on ? pv : (SHARED.includes(m.perspective) ? m.perspective : ''), on)); }} /><i />
      <span className="mm-opt-text"><b>{t('memoria.config.persp.localTog')}</b><small>{t('memoria.config.persp.localTogHint')}</small></span></label>
    <small className="hint">{local ? t('memoria.config.persp.hintLocal') : t('memoria.config.persp.hintDefault')}</small>
    <small className="hint">{help}</small><small className="hint">{t('memoria.config.persp.hintSecrets')}</small></div>;
}

// ════════ 이 카드는: 한 사람인가, 무대인가 (서술 방식과 한 묶음 — 이 대화만) ════════
/** 무대 카드: 카드 하나가 여러 사람을 연기하는 대화 — 카드 이름은 무대의 이름일 뿐이라, 그 이름으로 사람을 기록하지 않고 말과 행동은 글에 나온 사람에게 돌린다 */
function StageBox({ st }: { st: St }) {
  const chat = st.chat, mem = st.mem;
  if (!chat || !mem) return null;
  const solo = (chat.charIds || []).length === 1, Mm = M() as unknown as MemoryApi, host = hostOf(Mm, chat, mem), mode = mem.cardCast || 'auto';
  const key = (s: string) => String(s || '').toLowerCase().replace(/[\s._\-'"`]+/g, '');
  const set = async (m: 'auto' | 'one' | 'many') => {
    if (m === 'auto') delete mem.cardCast; else mem.cardCast = m;
    const stray = m === 'many' ? mem.cast.find(c => !c.disabled && key(c.name) === key(host.label)) : null;
    if (stray) stray.disabled = true;   // 무대 이름으로 잘못 생긴 인물 카드는 치워 둔다 (지우지 않는다 — 세계 탭에서 되돌릴 수 있다)
    await M().save(mem); M().reinjectNow?.(chat); st.draw();
    toast(m === 'many' ? t('memoria.config.stage.setMany', { name: host.label }) + (stray ? t('memoria.config.stage.strayOff') : '') : m === 'one' ? t('memoria.config.stage.setOne', { name: host.label }) : t('memoria.config.stage.setAuto'), 'ok');
  };
  const autoMany = solo && hostOf(Mm, chat, { ...mem, cardCast: undefined }).many;
  const help = !solo ? t('memoria.config.stage.group') : mode === 'auto' ? t('memoria.config.stage.hintAuto', { now: autoMany ? t('memoria.config.stage.many') : t('memoria.config.stage.one') }) : mode === 'many' ? t('memoria.config.stage.hintMany', { name: host.label }) : t('memoria.config.stage.hintOne', { name: host.label });
  return <div className="mm-persp mm-optset mm-stagebox">
    <span className="field-label">{t('memoria.config.stage.label')}</span>
    {solo ? <div className="mm-seg3 mm-stage-seg" role="radiogroup" aria-label={t('memoria.config.stage.label')}>{([['auto', t('memoria.config.stage.auto')], ['one', t('memoria.config.stage.one')], ['many', t('memoria.config.stage.manyLong')]] as const).map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={mode === id} className={mode === id ? 'on' : undefined} onClick={() => void set(id)}>{label}</button>)}</div> : null}
    <small className="hint">{help}</small>{solo ? <small className="hint">{t('memoria.config.stage.local')}</small> : null}</div>;
}

// ════════ 프롬프트 ════════
const PROMPT_LABELS: Record<string, string> = { archivist: 'memoria.config.prompt.name.archivist', supervisor: 'memoria.config.prompt.name.supervisor', chunk: 'memoria.config.prompt.name.chunk', arc: 'memoria.config.prompt.name.arc' };
const pKey = (k: string) => k === 'archivist' ? 'prompt' : `prompts.${k}`;   // 빈 문자열 = 기본값
const pDef = (k: string) => M().promptDefault?.(k) ?? memMod.PROMPTS[k];
const pOutdated = () => M().promptOutdated ? M().promptOutdated!() : Object.keys(ensureCfg().promptOutdated || {}).filter(k => get(pKey(k)) && get(pKey(k)) !== pDef(k));
function PromptEdit({ st, k, label, rows }: { st: St; k: string; label: string; rows: number }) {
  const bump = useBump(), def = pDef(k), mine = String(get(pKey(k)) || '');
  const set = (ta: HTMLTextAreaElement) => { const v = String(ta.value); put(pKey(k), v === def || !v.trim() ? '' : v); saveCfg(); bump(); };
  const [slow] = useState(() => core.debounce(set, 400));
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const ta = ref.current; if (!ta) return;
    ta.value = mine || def;   // 글을 자식으로 넣지 않는다 (설정 찾기가 프롬프트 본문까지 훑지 않게)
    const ch = () => set(ta), inp = () => slow(ta);
    ta.addEventListener('change', ch); ta.addEventListener('input', inp);
    return () => { ta.removeEventListener('change', ch); ta.removeEventListener('input', inp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <details className="mm-details mm-optset"><summary>{label}<em className="badge on" hidden={!mine}>{t('memoria.config.prompt.edited')}</em></summary><textarea className="inp mm-prompt" rows={rows} ref={ref} />
    <div className="row"><Btn label={t('memoria.config.prompt.default')} ic="refresh" cls="ghost" onClick={() => {
      const Mm = M();
      if (Mm.resetPrompt) Mm.resetPrompt(k); else { put(pKey(k), ''); const o = ensureCfg().promptOutdated; if (o) delete o[k]; saveCfg(); }
      toast(t('memoria.config.prompt.restored'), 'ok'); st.draw();
    }} /><span className="tokbadge">{t('memoria.config.prompt.tokens', { n: fmtNum(tokens(mine || def)) })}</span></div></details>;
}

// ════════ 설정 탭 ════════
const shown = new Set<St>();   // 설정 탭을 그린 적 있는 화면들 — 대화를 열어 세트가 바뀌면 다시 그린다
let wired = false;
/** 대화를 열면 그 대화(→ 캐릭터)에 붙인 세트로 설정을 갈아 끼운다. 갈아 끼우는 일 자체는 엔진(Memory.applyBundleForChat)이 맡는다. 시작할 때 한 번 부른다 */
/** 「환경에 맞추기」 — 최근 메시지 40개의 내 말 · 답 길이(중앙값)와 프리셋 컨텍스트로 기억 예산 · 원문 메시지 수를 고르고, 바뀌는 값만 골라 적용한다 */
async function openFit(st: St, chat: ChatM | null | undefined, re: () => void) {
  if (!chat) return toast(t('memoria.fit.noChat'));
  const msgs = await msgsOf(chat), Mm = M(), user: number[] = [], reply: number[] = [];
  for (let i = msgs.length - 1; i >= 0 && user.length + reply.length < 40; i--) { const m = msgs[i]; if (!m || (m.role !== 'user' && m.role !== 'assistant') || Mm.isSideMessage?.(m)) continue; const text = String(m.content || '').trim(); if (text) (m.role === 'user' ? user : reply).push(tokens(text)); }
  const P = S.presetFor(chat as never).params, limits = { maxContext: Number(P.contextSize) || 128000, maxResponse: Number(P.maxTokens) || 0 };
  const cfg = ensureCfg() as unknown as Record<string, unknown>, lens = { userTokens: median(user), replyTokens: median(reply) };
  const plan = reply.length >= 3 ? fitPlan({ ...limits, ...lens, current: cfg }) : null, changes = plan ? fitChanges(cfg, plan.values) : [], on = new Set(changes.map(c => c.key)), n = (v: number) => fmtNum(v || 0);
  const undo = cfg.fitUndo as Record<string, number> | undefined;
  const note = !plan ? t(reply.length < 3 ? 'memoria.fit.fewReplies' : 'memoria.fit.noContext') : t('memoria.fit.level.' + plan.level, { keep: plan.values.keepTurns, budget: n(plan.values.tokenBudget) });
  const apply = (vals: Record<string, number>, keep: boolean) => { const c = ensureCfg() as unknown as Record<string, unknown>; if (keep) c.fitUndo = Object.fromEntries(FIT_KEYS.map(k => [k, Number(c[k])])); else delete c.fitUndo; Object.assign(c, vals); saveCfg(); re(); st.draw(); };
  const actions: { label: string; cls?: string; onclick?: () => void }[] = [{ label: t('common.cancel') }];
  if (undo) actions.push({ label: t('memoria.fit.undo'), onclick: () => { apply(undo, false); toast(t('memoria.fit.undone'), 'ok'); } });
  if (changes.length) actions.push({ label: t('memoria.fit.apply'), cls: 'primary', onclick: () => { const v = Object.fromEntries(changes.filter(c => on.has(c.key)).map(c => [c.key, c.to])); if (Object.keys(v).length) { apply(v, true); toast(t('memoria.fit.applied'), 'ok'); } } });
  openModal({ title: t('memoria.fit.title'), actions, body: <div className="col">
    <p className="hint">{t('memoria.fit.desc')}</p>
    <p className="dim">{[[t('memoria.fit.ctx'), limits.maxContext], [t('memoria.fit.resp'), limits.maxResponse], [t('memoria.fit.user'), lens.userTokens], [t('memoria.fit.reply'), lens.replyTokens]].filter(([, v]) => +v > 0).map(([k, v]) => `${k} ${n(+v)}`).join(' · ')}</p>
    <p>{note}</p>
    {changes.length ? <div className="col">{changes.map(c => <label key={c.key} className="check mm-inline"><input type="checkbox" defaultChecked onChange={e => { if (e.currentTarget.checked) on.add(c.key); else on.delete(c.key); }} /><i /><span>{t('memoria.fit.key.' + c.key)} · <s>{n(c.from)}</s> → <b>{n(c.to)}</b></span></label>)}</div> : plan ? <p className="dim">{t('memoria.fit.same')}</p> : null}
  </div> });
}
export function installConfigEvents() {
  if (wired) return; wired = true;
  core.on('chat:open', async (chat?: ChatM | null) => {
    try { ensureCfg(); if (!(await M().applyBundleForChat?.(chat))) return; } catch (e) { return console.warn('[장기기억]', e); }
    for (const st of shown) { if (!st.host?.isConnected) { shown.delete(st); continue; } if (st.tab === 'config') st.draw(); }
  });
}

export function Config({ st }: { st: St }) {
  const [hadFocus] = useState(() => !!st.cfgSearch && document.activeElement === st.cfgSearch);
  const root = useRef<HTMLDivElement>(null), prog = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { installConfigEvents(); st.cfgRoot = root.current; shown.add(st); applySearch(root.current, searchInput(st)?.value || ''); });
  useEffect(() => { if (hadFocus) setTimeout(() => searchInput(st)?.focus()); }, [hadFocus, st]);
  const banned = useNative<HTMLTextAreaElement>(['change'], ta => { ensureCfg().bannedPhrases = String(ta.value || '').slice(0, 4000); saveCfg(); re(); });
  useLayoutEffect(() => { if (banned.current) banned.current.value = ensureCfg().bannedPhrases || ''; }, [banned]);

  const { LANGS, MEMORY_DEFAULTS } = memMod, Mm = M();
  const m = ensureCfg(), chat = st.chat, mem = st.mem, re = () => reinject(chat), api = m.embed.mode === 'api';
  const conns: [string, string][] = [['', t('memoria.config.model.connChat')], ...SX().conns.map(c => [c.id, `${c.name}${c.model ? ' · ' + c.model : ''}`] as [string, string])];
  const taskConns: [string, string][] = [['', t('memoria.config.model.connSame')], ...conns.slice(1)];   // 작업별 연결 — 비우면 사서 연결 (지워진 연결을 가리키면 엔진이 사서 연결로 돌아간다)
  const langs: [string, string][] = [...Object.keys(LANGS).map(k => [k, t('memoria.config.basic.language.opt.' + k)] as [string, string]), ...(LANGS[m.language] || !m.language ? [] : [[m.language, m.language] as [string, string]])];
  const outdated = pOutdated();
  const EMBED_KINDS = libEmbed.EMBED_KINDS;
  const simple = m.uiMode !== 'dev';
  const [budgetText, setBudgetText] = useState(() => String(m.tokenBudget ?? 20000));
  const lastSavedBudget = useRef<number>(Number(m.tokenBudget ?? 20000));
  const budgetTimer = useRef<number>(0);
  useEffect(() => () => { if (budgetTimer.current) clearTimeout(budgetTimer.current); }, []);
  useEffect(() => {
    const curVal = Number(m.tokenBudget ?? 20000);
    if (curVal !== lastSavedBudget.current) {
      lastSavedBudget.current = curVal;
      setBudgetText(String(curVal));
    }
  }, [m.tokenBudget]);
  const commitBudget = (n: number) => {
    if (budgetTimer.current) { clearTimeout(budgetTimer.current); budgetTimer.current = 0; }
    lastSavedBudget.current = n;
    ensureCfg().tokenBudget = n;
    saveCfg(); re();
  };
  const parsedBudget = budgetText.trim() !== '' && Number.isFinite(Number(budgetText)) ? Math.round(Number(budgetText)) : NaN;
  const BUDGET_PRESETS: [number, string][] = [[8000, 'memoria.config.budget.p8'], [12000, 'memoria.config.budget.p12'], [20000, 'memoria.config.budget.p20'], [30000, 'memoria.config.budget.p30']];
  const budgetPresets = <div className="mm-presets mm-optset">
    {BUDGET_PRESETS.map(([v, lk]) => <button key={v} type="button" className={`mm-preset${parsedBudget === v ? ' on' : ''}`} onClick={() => { commitBudget(v); setBudgetText(String(v)); }}><b>{fmtNum(v)}</b><small>{t(lk)}</small></button>)}
  </div>;
  const budgetInput = <label className="field third mm-opt" title={t('memoria.config.inject.tokenBudget.title')}>
    <span className="field-label">{t('memoria.config.inject.tokenBudget.label')}</span>
    <input className="inp" type="number" min={200} max={40000} step={100} value={budgetText} onChange={e => {
      const raw = e.target.value;
      setBudgetText(raw);
      const v = Number(raw);
      if (raw.trim() === '' || !Number.isFinite(v)) return;
      const n = Math.round(v);
      if (n >= 200 && n <= 40000) {
        if (budgetTimer.current) clearTimeout(budgetTimer.current);
        budgetTimer.current = window.setTimeout(() => commitBudget(n), 250);
      }
    }} onBlur={() => {
      const v = Number(budgetText);
      const n = Number.isFinite(v) && budgetText.trim() !== '' ? Math.max(200, Math.min(40000, Math.round(v))) : Number(ensureCfg().tokenBudget ?? 20000);
      commitBudget(n);
      setBudgetText(String(n));
    }} />
  </label>;
  const paceOpts: [string, string][] = [['slow', t('memoria.config.pace.slow')], ['normal', t('memoria.config.pace.normal')], ['fast', t('memoria.config.pace.fast')]];

  if (simple) {
    const openSt = chat && mem ? st as StOpen : null;
    const hiddenN = st.msgs.filter(x => x.hidden).length;
    const file = (name: string) => `${name}-${chatTitle(chat).replace(/[\\/:*?"<>|]/g, '_').slice(0, 40)}`;
    const importBackup = async () => {
      if (!openSt) return toast(t('memoria.config.noChat'));
      const [f] = await core.pickFiles({ accept: '.json,application/json' }); if (!f) return;
      try {
        const raw = JSON.parse(await f.text()) as Record<string, unknown>;
        const r = Mm.readExport(raw);
        if (r.foreign) return toast(t('memoria.tools.backup.foreign'), 'err');
        const data = Mm.normalize(r.store, chat!.id);
        if (!(await review(Mm.diff(mem!, data), t('memoria.tools.backup.reviewTitle'), t('memoria.tools.backup.reviewNote')))) return;
        await Mm.checkpoint(mem!, '파일 복원 전').catch(() => { });
        st.mem = await Mm.replace(chat!.id, data); Mm.reconcile(st.mem, st.msgs); await Mm.save(st.mem); Mm.override(chat!.id, null); st.draft = null;
        toast(t('memoria.tools.backup.restored'), 'ok'); st.draw();
      } catch (e) { toast(t('memoria.tools.importFail', { error: (e as Error).message }), 'err'); }
    };
    const resetAll = async () => {
      if (!openSt) return toast(t('memoria.config.noChat'));
      if (Mm.busy()) return toast(t('memoria.tools.reset.busy'), 'err');
      if (!(await confirmList(t('memoria.tools.reset.ask'), [t('memoria.tools.reset.line1'), t('memoria.tools.reset.line2'), t('memoria.tools.reset.line3')], t('memoria.tools.reset.ok'), true))) return;
      await Mm.checkpoint(mem!, '서고 초기화 전').catch(() => { });
      st.mem = await Mm.reset(chat!.id); st.draft = null; st.log = [];
      let shown = 0; for (const x of st.msgs) if (x.memHidden) { x.hidden = false; delete x.memHidden; shown++; }
      if (shown) await persistMsgs(chat!, st.msgs);
      toast(t('memoria.tools.reset.done'), 'ok'); st.draw();
    };
    return <div className="mm-view mm-cfg" ref={root}>
      <Sec title={t('memoria.config.basic.title')}><Grid>
        <Tog k="enabled" label={t('memoria.config.basic.enabled.label')} hint={t('memoria.config.basic.enabled.hint')} after={() => st.head()} />
        <Tog k="auto" label={t('memoria.config.basic.auto.label')} hint={t('memoria.config.basic.auto.hint')} />
        <Tog k="autoHide" label={t('memoria.config.basic.autoHide.label')} hint={<>{t('memoria.config.basic.autoHide.hintBefore')}<b>{t('memoria.config.basic.autoHide.hintBold')}</b>{t('memoria.config.basic.autoHide.hintAfter')}</>} after={on => { if (on) toast(t('memoria.config.basic.autoHide.done')); }} />
        <Tog k="hideAtOnce" label={t('memoria.config.basic.hideAtOnce.label')} hint={t('memoria.config.basic.hideAtOnce.hint')} />
        <Sel k="language" label={t('memoria.config.basic.language.label')} title={t('memoria.config.basic.language.title')} opts={langs} />
        <PerspBox st={st} />
        <StageBox st={st} />
      </Grid></Sec>

      <Sec title={t('memoria.config.storyFeel.title')} desc={t('memoria.config.storyFeel.desc')}>
        <div className="mm-seg-row">
          <div className="mm-seg-field">
            <span className="field-label">{t('memoria.config.pace.label')}</span>
            <div className="mm-seg3" role="radiogroup" aria-label={t('memoria.config.pace.label')}>
              {paceOpts.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={(m.storyPace || 'normal') === v} className={(m.storyPace || 'normal') === v ? 'on' : ''} onClick={() => { ensureCfg().storyPace = v as 'slow' | 'normal' | 'fast'; saveCfg(); re(); st.draw(); }}>{label}</button>)}
            </div>
          </div>
          <div className="mm-seg-field">
            <span className="field-label">{t('memoria.config.voice.recallVoice.label')}</span>
            <div className="mm-seg3" role="radiogroup" aria-label={t('memoria.config.voice.recallVoice.label')}>
              {([['quiet', t('memoria.config.voice.recallVoice.quiet')], ['natural', t('memoria.config.voice.recallVoice.natural')], ['active', t('memoria.config.voice.recallVoice.active')]] as const).map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={(m.recallVoice || 'natural') === v} className={(m.recallVoice || 'natural') === v ? 'on' : ''} onClick={() => { ensureCfg().recallVoice = v; saveCfg(); re(); st.draw(); }}>{label}</button>)}
            </div>
          </div>
        </div>
        <Grid>
          <Tog k="misbeliefTracking" label={t('memoria.config.misbelief.label')} hint={t('memoria.config.misbelief.hint')} after={re} />
        </Grid>
      </Sec>

      <Sec title={t('memoria.config.shelves.title')} desc={t('memoria.config.shelves.desc')}><Grid>
        <Shelves after={re} />
        <Tog k="skipCardPeople" label={t('memoria.config.shelves.skipCardPeople.label')} hint={t('memoria.config.shelves.skipCardPeople.hint')} after={re} /></Grid>
      </Sec>

      <Sec title={t('memoria.config.budget.title')} desc={t('memoria.config.budget.desc')}>
        {budgetPresets}
        <div className="row"><Btn label={t('memoria.fit.btn')} ic="sliders" cls="ghost" onClick={() => openFit(st, chat, re)} /></div>
        <Grid>
          {budgetInput}
          <Num k="rpBatch" label={t('memoria.config.inject.rpBatch.label')} title={t('memoria.config.inject.rpBatch.title')} min={1} max={50} step={1} />
          <Num k="talkBatch" label={t('memoria.config.inject.talkBatch.label')} title={t('memoria.config.inject.talkBatch.title')} min={1} max={50} step={1} />
        </Grid>
      </Sec>

      <Sec title={t('memoria.config.model.title')} desc={t('memoria.config.model.desc')}
        tools={<Btn label={t('memoria.config.test')} ic="plug" cls="ghost" title={t('memoria.config.testTitle')} onClick={e => {
          const b = e.currentTarget; toast(t('memoria.config.model.testing')); void busyBtn(b, async () => {
            try {
              const r = await Mm.call(chat || { charIds: [] }, 'You are a connection test. Reply with exactly: OK', 'ping', 2048);
              if (String(r).trim()) toast(t('memoria.config.model.testOk', { reply: String(r).replace(/\s+/g, ' ').trim().slice(0, 60) }), 'ok'); else toast(t('memoria.config.model.testEmpty'));
            } catch (err) { const x = err as Error & { cause?: { message?: string } }; toast(t('memoria.config.model.testFail', { error: x.cause?.message || x.message }), 'err'); }
          });
        }} />}>
        <Grid>
          <Sel k="@helpers.memory" label={t('memoria.config.model.conn.label')} title={t('memoria.config.model.conn.title')} opts={conns} />
          <Sel k="@helpers.memorySummary" label={t('memoria.config.model.connSummary.label')} title={t('memoria.config.model.connSummary.title')} opts={taskConns} />
        </Grid>
      </Sec>

      {openSt ? <Sec title={t('memoria.config.manage.title')} desc={t('memoria.config.manage.desc')}>
        <div className="mm-mgrid">
          <Btn label={t('memoria.quick.index')} ic="play" cls="ghost" onClick={async () => { await backfill(chat!); await st.reload(); }} />
          <Btn label={t('memoria.quick.rewind')} ic="refresh" cls="ghost" onClick={() => openRewindDialog(openSt)} />
          <Btn label={t('memoria.config.manage.bible')} ic="book" cls="ghost" title={t('memoria.tools.bible.btnTitle')} onClick={() => { core.download(`${file('story-bible')}.md`, bible(chat!, mem!), 'text/markdown'); toast(t('memoria.tools.bible.done'), 'ok'); }} />
          <Btn label={hiddenN ? t('memoria.tools.unhide.labelN', { count: hiddenN }) : t('memoria.tools.unhide.label')} ic="eye" cls="ghost" onClick={async () => { if (!hiddenN) return toast(t('memoria.tools.unhide.none')); if (!(await confirmBox(t('memoria.tools.unhide.ask', { count: hiddenN }), t('memoria.tools.unhide.ok')))) return; M().unhideAllMessages(chat!, st.msgs, { all: true }); await persistMsgs(chat!, st.msgs); toast(t('memoria.tools.unhide.done'), 'ok'); st.draw(); }} />
          <Btn label={t('common.export')} ic="import" cls="ghost" onClick={() => { core.download(`${file('memoria')}.json`, JSON.stringify(Mm.exportData(chat!, mem!), null, 2)); toast(t('memoria.tools.backup.exported'), 'ok'); }} />
          <Btn label={t('common.import')} ic="upload" cls="ghost" onClick={() => void importBackup()} />
          <Btn label={t('memoria.tools.cues.btn')} ic="sparkle" cls="ghost" title={t('memoria.tools.cues.btnTitle')} onClick={() => void fillCues(chat!, openSt)} />
          <Btn label={t('common.reset')} ic="trash" cls="danger" onClick={() => void resetAll()} />
        </div>
      </Sec> : null}

      <div className="mm-dev-callout">
        <div><b>{t('memoria.mode.calloutTitle')}</b><small>{t('memoria.mode.calloutDesc')}</small></div>
        <Btn label={t('memoria.mode.switchDev')} ic="sliders" cls="ghost" onClick={() => { ensureCfg().uiMode = 'dev'; saveCfg(); st.draw(); }} />
      </div>
    </div>;
  }

  return <div className="mm-view mm-cfg" ref={root}>
    <div className="mm-cfg-tools"><SearchBox st={st} /><BundleBar st={st} /></div>

    <Sec title={t('memoria.config.basic.title')}><Grid>
      <Tog k="enabled" label={t('memoria.config.basic.enabled.label')} hint={t('memoria.config.basic.enabled.hint')} after={() => st.head()} />
      <Tog k="auto" label={t('memoria.config.basic.auto.label')} hint={t('memoria.config.basic.auto.hint')} />
      <Tog k="supervisor" label={t('memoria.config.basic.supervisor.label')} hint={t('memoria.config.basic.supervisor.hint')} />
      <Tog k="authorizePrivate" label={t('memoria.config.basic.authorizePrivate.label')} hint={t('memoria.config.basic.authorizePrivate.hint')} after={() => st.draw()} />
      <PerspBox st={st} />
      <StageBox st={st} />
      <Tog k="associative" label={t('memoria.config.basic.associative.label')} hint={t('memoria.config.basic.associative.hint')} />
      <Tog k="autoHide" label={t('memoria.config.basic.autoHide.label')} hint={<>{t('memoria.config.basic.autoHide.hintBefore')}<b>{t('memoria.config.basic.autoHide.hintBold')}</b>{t('memoria.config.basic.autoHide.hintAfter')}</>}
        after={on => { if (on) toast(t('memoria.config.basic.autoHide.done')); }} />
      <Tog k="hideAtOnce" label={t('memoria.config.basic.hideAtOnce.label')} hint={t('memoria.config.basic.hideAtOnce.hint')} />
      <Tog k="refProfile" label={t('memoria.config.basic.refProfile.label')} hint={t('memoria.config.basic.refProfile.hint')} />
      <Tog k="refLore" label={t('memoria.config.basic.refLore.label')} hint={t('memoria.config.basic.refLore.hint')} />
      <Tog k="audit" label={t('memoria.config.basic.audit.label')} hint={t('memoria.config.basic.audit.hint')} />
      <Tog k="trim" label={t('memoria.config.basic.trim.label')} hint={t('memoria.config.basic.trim.hint')} />
      <Sel k="language" label={t('memoria.config.basic.language.label')} title={t('memoria.config.basic.language.title')} opts={langs} />
      <Num k="summaryContextCount" label={t('memoria.config.basic.summaryContextCount.label')} title={t('memoria.config.basic.summaryContextCount.title')} min={-1} max={50} step={1} />
      <Num k="keepTurns" label={t('memoria.config.basic.keepTurns.label')} title={t('memoria.config.basic.keepTurns.title')} min={1} max={1000} step={1} />
      <Num k="hideUnit" label={t('memoria.config.basic.hideUnit.label')} title={t('memoria.config.basic.hideUnit.title')} min={1} max={500} step={1} />
      <Num k="preserveRecent" label={t('memoria.config.basic.preserveRecent.label')} title={t('memoria.config.basic.preserveRecent.title')} min={1} max={500} step={1} />
      <Num k="recordDelay" label={t('memoria.config.basic.recordDelay.label')} title={t('memoria.config.basic.recordDelay.title')} min={0} max={20} step={1} />
      <Num k="keepRecent" label={t('memoria.config.basic.keepRecent.label')} title={t('memoria.config.basic.keepRecent.title')} min={2} max={2000} step={1} /></Grid>
      <Note><b>{t('memoria.config.basic.note.b1')}</b>{t('memoria.config.basic.note.t1')}<b>{t('memoria.config.basic.note.b2')}</b>{t('memoria.config.basic.note.t2')}<br />
        <b>{t('memoria.config.basic.note.b3')}</b>{t('memoria.config.basic.note.t3')}<b>{t('memoria.config.basic.note.b4')}</b>{t('memoria.config.basic.note.t4')}<b>{t('memoria.config.basic.note.b5')}</b>{t('memoria.config.basic.note.t5')}<b>{t('memoria.config.basic.note.b6')}</b>{t('memoria.config.basic.note.t6')}</Note>
    </Sec>

    <Sec title={t('memoria.config.track.title')} desc={t('memoria.config.track.desc')}><Grid>
      <Tog k="cast" label={t('memoria.config.track.cast.label')} hint={t('memoria.config.track.cast.hint')} />
      <Tog k="lockEdited" label={t('memoria.config.track.lockEdited.label')} hint={t('memoria.config.track.lockEdited.hint')} />
      <Tog k="milestones" label={t('memoria.config.track.milestones.label')} hint={t('memoria.config.track.milestones.hint')} />
      <Tog k="items" label={t('memoria.config.track.items.label')} hint={t('memoria.config.track.items.hint')} />
      <Tog k="storyClock" label={t('memoria.config.track.storyClock.label')} hint={t('memoria.config.track.storyClock.hint')} /></Grid>
    </Sec>

    <Sec title={t('memoria.config.aid.title')} desc={t('memoria.config.aid.desc')}><Grid>
      <Tog k="skipOoc" label={t('memoria.config.aid.skipOoc.label')} hint={t('memoria.config.aid.skipOoc.hint')} after={re} />
      <Tog k="dueDates" label={t('memoria.config.aid.dueDates.label')} hint={t('memoria.config.aid.dueDates.hint')} after={re} />
      <Tog k="presentNow" label={t('memoria.config.aid.presentNow.label')} hint={t('memoria.config.aid.presentNow.hint')} after={re} />
      <Tog k="guardSecrets" label={t('memoria.config.aid.guardSecrets.label')} hint={t('memoria.config.aid.guardSecrets.hint')} after={re} />
      <Tog k="placeNotes" label={t('memoria.config.aid.placeNotes.label')} hint={t('memoria.config.aid.placeNotes.hint')} />
      <Tog k="timeRoles" label={t('memoria.config.aid.timeRoles.label')} hint={t('memoria.config.aid.timeRoles.hint')} />
      <Tog k="evidence" label={t('memoria.config.aid.evidence.label')} hint={t('memoria.config.aid.evidence.hint')} />
      <Tog k="recallTune" label={t('memoria.config.aid.recallTune.label')} hint={t('memoria.config.aid.recallTune.hint')} after={re} />
      <Tog k="storyDates" label={t('memoria.config.aid.storyDates.label')} hint={t('memoria.config.aid.storyDates.hint')} after={re} />
      <Num k="sceneCards" label={t('memoria.config.aid.sceneCards.label')} title={t('memoria.config.aid.sceneCards.title')} min={0} max={2} step={1} after={re} />
      <Num k="mindLines" label={t('memoria.config.aid.mindLines.label')} title={t('memoria.config.aid.mindLines.title')} min={0} max={3} step={1} after={re} />
      <Tog k="chapterRecall" label={t('memoria.config.aid.chapterRecall.label')} hint={t('memoria.config.aid.chapterRecall.hint')} after={re} /></Grid>
    </Sec>

    <Sec title={t('memoria.config.model.title')} desc={t('memoria.config.model.desc')}
      tools={<Btn label={t('memoria.config.test')} ic="plug" cls="ghost" title={t('memoria.config.testTitle')} onClick={e => {
        const b = e.currentTarget; toast(t('memoria.config.model.testing')); void busyBtn(b, async () => {
          try {
            const r = await Mm.call(chat || { charIds: [] }, 'You are a connection test. Reply with exactly: OK', 'ping', 2048);   // 생각하는 모델은 대답 전에 사고 토큰을 쓰므로 넉넉히 준다
            if (String(r).trim()) toast(t('memoria.config.model.testOk', { reply: String(r).replace(/\s+/g, ' ').trim().slice(0, 60) }), 'ok'); else toast(t('memoria.config.model.testEmpty'));
          } catch (err) { const x = err as Error & { cause?: { message?: string } }; toast(t('memoria.config.model.testFail', { error: x.cause?.message || x.message }), 'err'); }
        });
      }} />}>
      <Grid>
        <Sel k="@helpers.memory" label={t('memoria.config.model.conn.label')} title={t('memoria.config.model.conn.title')} opts={conns} />
        <Sel k="@helpers.memorySummary" label={t('memoria.config.model.connSummary.label')} title={t('memoria.config.model.connSummary.title')} opts={taskConns} />
        <Sel k="@helpers.memoryLight" label={t('memoria.config.model.connLight.label')} title={t('memoria.config.model.connLight.title')} opts={taskConns} />
        <Sel k="@helpers.memoryCheck" label={t('memoria.config.model.connCheck.label')} title={t('memoria.config.model.connCheck.title')} opts={[['', t('memoria.config.model.connCheckSame')], ...conns.slice(1)]} />
        <Sel k="@helpers.memoryFallback" label={t('memoria.config.model.connFallback.label')} title={t('memoria.config.model.connFallback.title')} opts={[['', t('memoria.config.model.connFallbackNone')], ...conns.slice(1)]} />
        <Num k="responseTokens" label={t('memoria.config.model.responseTokens.label')} title={t('memoria.config.model.responseTokens.title')} min={256} max={65536} step={512} />
        <Num k="reasoningHeadroom" label={t('memoria.config.model.reasoningHeadroom.label')} title={t('memoria.config.model.reasoningHeadroom.title')} min={0} max={32768} step={1000} />
        <Sel k="auxTimeoutSec" label={t('memoria.config.model.auxTimeout.label')} title={t('memoria.config.model.auxTimeout.title')} opts={[['0', t('memoria.config.model.auxTimeout.never')], ...[180, 300, 600, 1200].map((s): [string, string] => [String(s), t('memoria.config.model.auxTimeout.min', { n: s / 60 }) + (s === 600 ? t('memoria.config.model.auxTimeout.default') : '')])]} /></Grid>
      <Note>{t('memoria.config.model.note.t1')}<b>{t('memoria.config.model.note.b1')}</b>{t('memoria.config.model.note.t2')}<code>finishReason: MAX_TOKENS</code>{t('memoria.config.model.note.t3')}</Note>
    </Sec>

    <Sec title={t('memoria.config.embed.title')} desc={t('memoria.config.embed.desc')}><Grid>
      <Sel k="embed.mode" label={t('memoria.config.embed.mode.label')} opts={[['off', t('memoria.config.embed.mode.off')], ['api', t('memoria.config.embed.mode.api')]]} cls={api ? 'half' : 'third'} after={() => st.draw()} />
      {api ? <Sel k="embed.connId" label={t('memoria.config.embed.conn.label')} title={t('memoria.config.embed.conn.title')} opts={[['', t('memoria.config.embed.conn.pick')], ...SX().conns.map(c => [c.id, c.name] as [string, string])]} cls="half" /> : null}
      {api ? <Sel k="embed.kind" label={t('memoria.config.embed.kind.label')} title={t('memoria.config.embed.kind.title')} opts={Object.entries(EMBED_KINDS)} cls="half" /> : null}
      {api ? <Txt k="embed.model" label={t('memoria.config.embed.model')} ph="text-embedding-3-small" cls="half" /> : null}
      {api ? <Num k="embed.floor" label={t('memoria.config.embed.floor.label')} title={t('memoria.config.embed.floor.title')} min={0} max={0.9} step={0.05} cls="half" int={false}>
        <small className="hint">{t('memoria.config.embed.floor.hint')}</small></Num> : null}
      {api ? <Tog k="embedCenter" label={t('memoria.config.embed.center.label')} hint={t('memoria.config.embed.center.hint')} after={re} /> : null}</Grid>
      {api ? <div className="row wrap">
        <Btn label={t('memoria.config.test')} ic="plug" cls="ghost" title={t('memoria.config.testTitle')} onClick={e => void busyBtn(e.currentTarget, async () => { const v = await Mm.embedCall(['connection test']); if (v?.[0]?.length) toast(t('memoria.config.embed.testOk', { dim: v[0].length }), 'ok'); else toast(t('memoria.config.embed.testEmpty'), 'err'); })} />
        <Btn label={t('memoria.config.embed.recalc.label')} ic="refresh" cls="ghost" title={t('memoria.config.embed.recalc.title')} onClick={e => void busyBtn(e.currentTarget, async () => {
          if (!chat || !mem) return toast(t('memoria.config.noChat')); if (!mem.memories.length) return toast(t('memoria.config.embed.recalc.noMem'));
          const n = await Mm.embedMemories(chat, mem, { all: true, onProgress: (d, tot) => { if (prog.current) prog.current.textContent = `${d}/${tot}`; } }); await Mm.embedQuery(chat, st.msgs).catch(() => { });
          toast(t('memoria.config.embed.recalc.done', { count: n }), 'ok'); setTimeout(() => { if (prog.current) prog.current.textContent = ''; }, 4000);
        })} /><span className="mm-progress" ref={prog} /></div> : null}
    </Sec>

    <Sec title={t('memoria.config.inject.title')}>
      {budgetPresets}
      <p className="hint">{t('memoria.config.inject.budgetHint')}</p>
      <Grid>
      {budgetInput}
      <Sel k="position" label={t('memoria.config.inject.position.label')} title={t('memoria.config.inject.position.title')} opts={[...(m.position === 'split' || MEMORY_DEFAULTS.position === 'split' ? [['split', t('memoria.config.inject.position.split')] as [string, string]] : []), ['chat', t('memoria.config.inject.position.chat')], ['before', t('memoria.config.inject.position.before')]]} />
      <Num k="depth" label={t('memoria.config.inject.depth.label')} title={t('memoria.config.inject.depth.title')} min={0} max={10000} step={1} />
      <Num k="topK" label={t('memoria.config.inject.topK.label')} title={t('memoria.config.inject.topK.title')} min={1} max={30} step={1} />
      <Num k="chunkTurns" label={t('memoria.config.inject.chunkTurns.label')} title={t('memoria.config.inject.chunkTurns.title')} min={3} max={200} step={1} />
      <Num k="chunkTurnsTalk" label={t('memoria.config.inject.chunkTurnsTalk.label')} title={t('memoria.config.inject.chunkTurnsTalk.title')} min={0} max={200} step={1} />
      <Num k="rpBatch" label={t('memoria.config.inject.rpBatch.label')} title={t('memoria.config.inject.rpBatch.title')} min={1} max={50} step={1} />
      <Num k="talkBatch" label={t('memoria.config.inject.talkBatch.label')} title={t('memoria.config.inject.talkBatch.title')} min={1} max={50} step={1} />
      <Num k="maxMemories" label={t('memoria.config.inject.maxMemories.label')} title={t('memoria.config.inject.maxMemories.title')} min={50} max={2000} step={50} />
      <Num k="consolidateEvery" label={t('memoria.config.inject.consolidateEvery.label')} title={t('memoria.config.inject.consolidateEvery.title')} min={0} max={200} step={5} />
      <Num k="arcConsolidateEvery" label={t('memoria.config.inject.arcConsolidateEvery.label')} title={t('memoria.config.inject.arcConsolidateEvery.title')} min={0} max={500} step={10} /></Grid>
      <details className="mm-details mm-optset"><summary>{t('memoria.config.inject.advanced')}</summary><Grid>
        <Num k="minScore" label={t('memoria.config.inject.minScore.label')} title={t('memoria.config.inject.minScore.title')} min={0} max={1} step={0.01} int={false} />
        <Num k="minCosine" label={t('memoria.config.inject.minCosine.label')} title={t('memoria.config.inject.minCosine.title')} min={0} max={1} step={0.01} int={false} />
        <Num k="mmrLambda" label={t('memoria.config.inject.mmrLambda.label')} title={t('memoria.config.inject.mmrLambda.title')} min={0} max={1} step={0.01} int={false} />
        <Num k="maxPerKind" label={t('memoria.config.inject.maxPerKind.label')} title={t('memoria.config.inject.maxPerKind.title')} min={1} max={30} step={1} />
        <Num k="maxPerTurn" label={t('memoria.config.inject.maxPerTurn.label')} title={t('memoria.config.inject.maxPerTurn.title')} min={1} max={30} step={1} />
        <Num k="arcMergeAt" label={t('memoria.config.inject.arcMergeAt.label')} title={t('memoria.config.inject.arcMergeAt.title')} min={3} max={40} step={1} />
        <Num k="threadSleepTurns" label={t('memoria.config.inject.threadSleepTurns.label')} title={t('memoria.config.inject.threadSleepTurns.title')} min={0} max={1000} step={1} />
        <Num k="pledgeSweepTurns" label={t('memoria.config.inject.pledgeSweepTurns.label')} title={t('memoria.config.inject.pledgeSweepTurns.title')} min={0} max={1000} step={10} />
        <Num k="eraKeep" label={t('memoria.config.inject.eraKeep.label')} title={t('memoria.config.inject.eraKeep.title')} min={3} max={50} step={1} />
        {typeof (m.fossil as unknown) === 'number' ? <Num k="fossil" label={t('memoria.config.inject.fossil.label')} title={t('memoria.config.inject.fossil.title')} min={5} max={1000} step={1} /> : null}</Grid></details>
      <Note><b>{t('memoria.config.inject.note.b1')}</b>{t('memoria.config.inject.note.t1')}<b>{t('memoria.config.inject.note.b2')}</b>{t('memoria.config.inject.note.t2')}</Note>
    </Sec>

    <Sec title={t('memoria.config.status.title')}><Grid>
      <Sel k="statusMode" label={t('memoria.config.status.statusMode.label')} title={t('memoria.config.status.statusMode.title')} opts={[['auto', t('memoria.config.status.statusMode.auto')], ['custom', t('memoria.config.status.statusMode.custom')], ['off', t('memoria.config.status.statusMode.off')]]} after={() => { re(); st.draw(); }} />
      {m.statusMode === 'custom' ? <Txt k="statusPattern" label={t('memoria.config.status.statusPattern.label')} title={t('memoria.config.status.statusPattern.title')} ph={t('memoria.config.status.statusPattern.ph')} after={re} check={v => { try { new RegExp(v); } catch { toast(t('memoria.config.status.statusPattern.bad'), 'err'); return false; } }} /> : null}
      <Sel k="qrMode" label={t('memoria.config.status.qrMode.label')} title={t('memoria.config.status.qrMode.title')} opts={[['side', t('memoria.config.status.qrMode.side')], ['all', t('memoria.config.status.qrMode.all')], ['keep', t('memoria.config.status.qrMode.keep')]]} after={re} cls="half"
        extra={<Tb label={t('memoria.config.status.sorter.label')} name="shuffle" title={t('memoria.config.status.sorter.title')} onClick={e => { e.preventDefault(); openSideSorter(st); }} />} />
      <Tog k="statusInject" label={t('memoria.config.status.statusInject.label')} hint={t('memoria.config.status.statusInject.hint')} after={re} />
      <Tog k="replyCheck" label={t('memoria.config.status.replyCheck.label')} hint={t('memoria.config.status.replyCheck.hint')} />
      <Tog k="checkConfirm" label={t('memoria.config.status.checkConfirm.label')} hint={t('memoria.config.status.checkConfirm.hint')} />
      <Tog k="forgetHidden" label={t('memoria.config.status.forgetHidden.label')} hint={t('memoria.config.status.forgetHidden.hint')} /></Grid>
      <Note>{t('memoria.config.status.note')}</Note>
    </Sec>

    <Sec title={t('memoria.config.voice.title')} desc={t('memoria.config.voice.desc')}><Grid>
      <Tog k="styleGuard" label={t('memoria.config.voice.styleGuard.label')} hint={t('memoria.config.voice.styleGuard.hint')} after={re} />
      <Tog k="recallCooldown" label={t('memoria.config.voice.recallCooldown.label')} hint={t('memoria.config.voice.recallCooldown.hint')} after={re} />
      <Sel k="recallVoice" label={t('memoria.config.voice.recallVoice.label')} title={t('memoria.config.voice.recallVoice.title')} opts={[['quiet', t('memoria.config.voice.recallVoice.quiet')], ['natural', t('memoria.config.voice.recallVoice.natural')], ['active', t('memoria.config.voice.recallVoice.active')]]} after={re} />
      <Sel k="storyPace" label={t('memoria.config.pace.label')} title={t('memoria.config.pace.title')} opts={paceOpts} after={re} />
      <Tog k="misbeliefTracking" label={t('memoria.config.misbelief.label')} hint={t('memoria.config.misbelief.hint')} after={re} />
      <Tog k="recallQuotes" label={t('memoria.config.voice.recallQuotes.label')} hint={t('memoria.config.voice.recallQuotes.hint')} after={re} />
      <Sel k="rawRecall" label={t('memoria.config.voice.rawRecall.label')} title={t('memoria.config.voice.rawRecall.title')} opts={[['auto', t('memoria.config.voice.rawRecall.auto')], ['off', t('memoria.config.voice.rawRecall.off')]]} after={re} />
      <Num k="voiceSamples" label={t('memoria.config.voice.voiceSamples.label')} title={t('memoria.config.voice.voiceSamples.title')} min={0} max={4} step={1} after={re} />
      <div className="mm-block mm-optset"><b>{t('memoria.config.voice.banned.title')}</b>
        <textarea className="inp" rows={3} placeholder={t('memoria.config.voice.banned.ph')} ref={banned} />
        <div className="row wrap"><Tb label={t('memoria.config.voice.repeat.label')} name="repeat" title={t('memoria.config.voice.repeat.title')} onClick={() => { if (!chat) return toast(t('memoria.config.noChat')); openRepeatFinder(st, v => { if (banned.current) banned.current.value = v; }); }} /></div>
        <small className="hint">{t('memoria.config.voice.banned.hint')}<b>{t('memoria.config.voice.banned.hintBold')}</b></small></div>
      <Tog k="banInChat" label={t('memoria.config.voice.banInChat.label')} hint={t('memoria.config.voice.banInChat.hint')} />
      <Tog k="banTell" label={t('memoria.config.voice.banTell.label')} hint={t('memoria.config.voice.banTell.hint')} after={re} /></Grid>
    </Sec>

    <Sec title={t('memoria.config.shelves.title')} desc={t('memoria.config.shelves.desc')}><Grid>
      <Shelves after={re} />
      <Tog k="skipCardPeople" label={t('memoria.config.shelves.skipCardPeople.label')} hint={t('memoria.config.shelves.skipCardPeople.hint')} after={re} /></Grid>
    </Sec>

    <Sec title={t('memoria.config.speed.title')} desc={t('memoria.config.speed.desc')}><Grid>
      <Num k="recallWaitSec" label={t('memoria.config.speed.recallWaitSec.label')} title={t('memoria.config.speed.recallWaitSec.title')} min={0} max={60} step={1} cls="half" />
      <Num k="stableRefreshTurns" label={t('memoria.config.speed.stableRefreshTurns.label')} title={t('memoria.config.speed.stableRefreshTurns.title')} min={0} max={200} step={1} cls="half" />
      <Tog k="yieldToChat" label={t('memoria.config.speed.yieldToChat.label')} hint={t('memoria.config.speed.yieldToChat.hint')} />
      <Tog k="waitTyping" label={t('memoria.config.speed.waitTyping.label')} hint={t('memoria.config.speed.waitTyping.hint')} />
      <Tog k="watchUpdates" label={t('memoria.config.speed.watchUpdates.label')} hint={t('memoria.config.speed.watchUpdates.hint')} />
      <Tog k="splitInjection" label={t('memoria.config.speed.splitInjection.label')} hint={<>{t('memoria.config.speed.splitInjection.hintBefore')}<b>{t('memoria.config.speed.splitInjection.hintBold')}</b>{t('memoria.config.speed.splitInjection.hintAfter')}</>} after={re} />
      <Tog k="lowThink" label={t('memoria.config.speed.lowThink.label')} hint={t('memoria.config.speed.lowThink.hint')} /></Grid>
    </Sec>

    <Sec title={t('memoria.config.prompt.title')} desc={t('memoria.config.prompt.desc')}>
      {outdated.length ? <p className="mm-banner"><Ico name="bell" size={15} /><span>{t('memoria.config.prompt.outdatedBefore')}<b>{outdated.map(k => PROMPT_LABELS[k] ? t(PROMPT_LABELS[k]) : k).join(', ')}</b>{t('memoria.config.prompt.outdatedAfter')}</span></p> : null}
      <PromptEdit st={st} k="archivist" label={t('memoria.config.prompt.edit.archivist')} rows={10} /><PromptEdit st={st} k="supervisor" label={t('memoria.config.prompt.edit.supervisor')} rows={8} /><PromptEdit st={st} k="chunk" label={t('memoria.config.prompt.edit.chunk')} rows={5} /><PromptEdit st={st} k="arc" label={t('memoria.config.prompt.edit.arc')} rows={5} />
    </Sec>
  </div>;
}
