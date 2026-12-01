// API 연결: 제공자 · 주소 · 키(넣은 뒤에는 다시 보여 주지 않는다) · 모델 · 고급 설정 · 연결 테스트
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Btn, Icon, IconBtn } from '../kit';
import { Form, LibraryPage, confirmBox, toast } from '../ui';
import type { Conn, Provider } from '../editors/types';
import { editorApi, useBump, useDebounced, type EditorApi } from '../editors/parts';
import { go } from '../lib/router';
import { errMsg } from '../editors/refresh';
import { S } from '../lib/core';
import * as engine from '../lib/engine';
import * as core from '../lib/core';
import * as adv from '../lib/advanced';
import { t, tn } from '../i18n';
import { TtsConnBody } from '../tts/ui';
import { ConnExtras, exportAllConns, importConnFile } from '../reach/jobs';
import { fallbackLine } from '../reach/route';
import { Mark } from '../reach/models';
import { useCss } from '../addons/parts';
import { cfRelayGuide } from './cfRelay';

/** 429 때 돌아갈 리전 추천 묶음: 대륙을 고루 섞는다. 그 모델이 없는 리전은 처음 한 번 404 를 받은 뒤 하루 동안 건너뛴다 */
const REGION_PICK = ['global', 'us-central1', 'us-east5', 'europe-west4', 'europe-west1', 'asia-northeast1', 'asia-southeast1'];
export const page = { name: 'conns', Component: ConnsPage };

/** 제공자 묶음 (PROVIDERS 의 group 값 — 한국어 id 그대로, 그릴 때만 번역) */
const GROUPS = ['주요', '클라우드', '모음 서비스', '내 컴퓨터', '기타', '음성'];
const GROUP_KEYS: Record<string, string> = { '주요': 'conns.group.main', '클라우드': 'conns.group.cloud', '모음 서비스': 'conns.group.aggregator', '내 컴퓨터': 'conns.group.local', '기타': 'conns.group.other', '음성': 'conns.group.voice' };
const groupLabel = (g: string) => GROUP_KEYS[g] ? t(GROUP_KEYS[g]) : g;
/** 화면에 내보일 꼬리: 저장된 키는 끝 네 글자만 */
const keyTail = (c: Conn) => core.Secrets.is(c.apiKey) ? core.Secrets.tail(c.id, 'apiKey') : (String(c.apiKey || '').length > 8 ? String(c.apiKey).slice(-4) : '');
const whereTag = (held: boolean) => held ? t('conns.where.server') : core.Vault.on ? t('conns.where.encrypted') : t('conns.where.browser');

/** API 키 칸: 한 번 넣은 키는 다시 보여 주지 않는다. 바꾸려면 새로 넣고, 지우려면 지우기 */
function KeyField({ c, def, api }: { c: Conn; def: Provider; api: EditorApi }) {
  const { Secrets, Vault } = core, inp = useRef<HTMLInputElement>(null);
  const saved = !!c.apiKey, held = Secrets.is(c.apiKey);
  const commit = async () => {
    const v = inp.current?.value.trim(); if (!v) return;
    try {
      if (Secrets.on) { const hosts = Secrets.hostsFor(c, def.base || ''); if (!hosts.length) return toast(t('conns.key.needUrl'), 'err'); c.apiKey = await Secrets.put(c.id, 'apiKey', v, hosts, c.name); }
      else c.apiKey = v;
      await api.save(); toast(t('conns.key.saved'), 'ok'); api.refresh();
    } catch (e) { toast(errMsg(e), 'err'); }
  };
  const fn = useRef(commit); useLayoutEffect(() => { fn.current = commit; });
  // 칸을 떠나거나 Enter 를 누를 때 저장한다 (글자마다가 아니라)
  useEffect(() => { const el = inp.current, on = () => void fn.current(); el?.addEventListener('change', on); return () => el?.removeEventListener('change', on); }, []);
  const where = held ? t('conns.key.whereServer', { hosts: (Secrets.items[c.id]?.apiKey?.hosts || []).join(', ') || t('conns.key.noHost') }) : Secrets.ok ? t('conns.key.whereMoving') : Vault.on ? t('conns.key.whereEncrypted') : t('conns.key.whereBrowser');
  return <div className="field key-field"><span className="field-label">{c.provider === 'copilot' ? t('conns.copilot.keyLabel') : def.kind === 'vertex' ? t('conns.key.labelVertex') : def.keyless ? t('conns.key.labelOptional') : t('conns.key.label')}</span>
    {saved ? <div className="key-state"><Icon name="lock" size={15} /><b>{t('conns.key.savedBadge')}</b><code>{'••••••••' + (keyTail(c) || '')}</code><span className="key-where">{whereTag(held)}</span>
      <Btn label={t('conns.key.clear')} cls="ghost" onClick={async () => { if (!(await confirmBox(t('conns.key.clearConfirm'), t('conns.key.clear'), true))) return; if (held) await Secrets.del(c.id, 'apiKey'); c.apiKey = ''; await api.save(); api.refresh(); }} /></div> : null}
    <input className="inp" ref={inp} type="password" autoComplete="off" spellCheck={false} placeholder={saved ? t('conns.key.replacePh') : t('conns.key.pastePh')} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void commit(); } }} />
    <small className="hint">{t('conns.key.hint', { where })}</small>
  </div>;
}

/** GitHub Copilot: GitHub 기기 로그인으로 토큰을 받아 키 칸에 넣는다 (받은 토큰은 다른 키와 똑같이 보관한다) */
function CopilotLogin({ c, def, api }: { c: Conn; def: Provider; api: EditorApi }) {
  const { Secrets } = core;
  const [st, setSt] = useState<{ code: string; uri: string } | null>(null), [busy, setBusy] = useState(false), run = useRef(0);
  useEffect(() => () => { run.current++; }, []);   // 화면을 떠나면 묻기를 멈춘다
  const stop = () => { run.current++; setSt(null); setBusy(false); };
  const start = async () => {
    const me = ++run.current; setBusy(true);
    try {
      const d = await engine.copilotLoginStart(); if (me !== run.current) return;
      setSt({ code: d.user_code, uri: d.verification_uri });
      try { await navigator.clipboard?.writeText(d.user_code); } catch { /* 복사가 막혀 있으면 화면의 코드를 보고 넣는다 */ }
      let wait = d.interval; const until = Date.now() + d.expires_in * 1000;
      for (;;) {
        await new Promise(r => setTimeout(r, wait * 1000 + 300)); if (me !== run.current) return;
        if (Date.now() > until) throw new Error(t('conns.copilot.expired'));
        const r = await engine.copilotLoginPoll(d.device_code); if (me !== run.current) return;
        if (r.slow) wait += 5;
        if (!r.token) continue;
        if (Secrets.is(c.apiKey)) await Secrets.del(c.id, 'apiKey');
        c.apiKey = Secrets.on ? await Secrets.put(c.id, 'apiKey', r.token, Secrets.hostsFor(c, def.base || ''), c.name) : r.token;
        engine.copilotForget(c.id); await api.save(); toast(t('conns.copilot.done'), 'ok'); stop(); api.refresh(); return;
      }
    } catch (e) { if (me === run.current) { toast(errMsg(e), 'err'); stop(); } }
  };
  return <div className="card sa-box"><h3 className="form-sec">{t('conns.copilot.section')}</h3>
    <p className="hint">{t('conns.copilot.hint')}</p>
    {st ? <div className="col">
      <div className="key-state"><b>{t('conns.copilot.code')}</b><code>{st.code}</code>
        <Btn label={t('common.copy')} ic="copy" cls="ghost" onClick={() => { void navigator.clipboard?.writeText(st.code).then(() => toast(t('conns.copilot.copied'), 'ok')).catch(() => { }); }} /></div>
      <div className="row wrap"><a className="btn primary" style={{ textDecoration: 'none' }} href={st.uri} target="_blank" rel="noopener noreferrer">{t('conns.copilot.open')}</a><Btn label={t('common.cancel')} cls="ghost" onClick={stop} /></div>
      <small className="hint">{t('conns.copilot.waiting')}</small>
    </div> : <div className="row wrap"><Btn label={c.apiKey ? t('conns.copilot.relogin') : t('conns.copilot.login')} ic="plug" cls={c.apiKey ? 'ghost' : 'primary'} onClick={() => { if (!busy) void start(); }} /></div>}
  </div>;
}

/** 서비스 계정 키: 이메일만 보여 주고 본문은 다시 보여 주지 않는다 */
function SaField({ c, api }: { c: Conn; api: EditorApi }) {
  const { Secrets, pickFiles } = core, ta = useRef<HTMLTextAreaElement>(null);
  const saved = !!c.serviceAccount, held = Secrets.is(c.serviceAccount);
  const email = held ? c.saEmail : (() => { try { return (JSON.parse(c.serviceAccount || '') as { client_email?: string }).client_email; } catch { return saved ? t('conns.sa.badFormat') : ''; } })();
  const take = async (text: string) => {
    try {
      const j = engine.parseServiceAccount(text); c.project = j.project_id || c.project || ''; c.saEmail = j.client_email || ''; c.saProject = j.project_id || '';
      c.serviceAccount = Secrets.on ? await Secrets.put(c.id, 'serviceAccount', JSON.stringify(j), ['googleapis.com'], c.saEmail) : JSON.stringify(j);
      await api.save(); toast(t('conns.sa.saved', { email: j.client_email }), 'ok'); api.refresh();
    } catch (e) { toast(errMsg(e), 'err'); }
  };
  const fn = useRef(take); useLayoutEffect(() => { fn.current = take; });
  useEffect(() => { const el = ta.current, on = () => { if (el?.value.trim()) void fn.current(el.value); }; el?.addEventListener('change', on); return () => el?.removeEventListener('change', on); }, []);
  return <div className="col key-field">
    {saved ? <div className="key-state"><Icon name="lock" size={15} /><b>{t('conns.key.savedBadge')}</b><code>{email || t('conns.sa.account')}</code><span className="key-where">{whereTag(held)}</span>
      <Btn label={t('conns.sa.clear')} cls="ghost" onClick={async () => { if (!(await confirmBox(t('conns.sa.clearConfirm'), t('conns.key.clear'), true))) return; if (held) await Secrets.del(c.id, 'serviceAccount'); c.serviceAccount = ''; c.saEmail = ''; c.saProject = ''; await api.save(); api.refresh(); }} /></div> : null}
    <div className="row wrap"><Btn label={saved ? t('conns.sa.replaceFile') : t('conns.sa.importFile')} ic="import" onClick={async () => { const [f] = await pickFiles({ accept: '.json,application/json' }); if (f) void take(await f.text()); }} /></div>
    <label className="field"><span className="field-label">{t('conns.sa.label')}</span><textarea className="inp" ref={ta} rows={3} spellCheck={false} autoComplete="off" placeholder={saved ? t('conns.sa.replacePh') : '{ "type": "service_account", "project_id": "…", "private_key": "…", "client_email": "…" }'} /></label>
    <small className="hint">{t('conns.sa.hint')}</small>
  </div>;
}

/** 계정 돌려쓰기: 같은 모델을 다른 구글 프로젝트의 계정으로 이어 둔다. 실제로 넘기는 일은 '안 되면 이 연결로' 줄이 한다 (reach/route)
 *  global 에만 있는 모델은 리전을 바꿀 수 없어, 프로젝트마다 따로 매겨지는 몫을 돌려 쓰는 것이 남은 길이다 */
function Rotate({ c, api }: { c: Conn; api: EditorApi }) {
  const line = fallbackLine(c), same = line.filter(x => x.provider === c.provider);
  const add = async () => {
    const n = same.length + 2, copy: Conn = { ...structuredClone(c), id: core.uid(), name: t('conns.rot.name', { name: c.name.replace(/ · .*$/, ''), n }), apiKey: '', serviceAccount: '', project: '', fallback: (c as Conn & { fallback?: string }).fallback || '' } as Conn;
    for (const k of ['saEmail', 'saProject', 'sec', 'saved', 'mark'] as const) delete (copy as unknown as Record<string, unknown>)[k];
    await S.save('conns', copy, true);
    (c as Conn & { fallback?: string }).fallback = copy.id; await S.save('conns', c, true);
    toast(t('conns.rot.added'), 'ok'); api.reselect(copy.id);
  };
  return <section className="rc-conn fx-frame">
    <h4 className="fx-head"><span className="fx-lbl kr ink">{t('conns.rot.title')}</span></h4>
    <p className="hint">{t('conns.rot.desc')}</p>
    {line.length ? <p className="hint"><b>{t('conns.rot.line')}</b> {[c, ...line].map(x => x.name).join(' → ')}</p> : null}
    <div className="row wrap"><Btn label={t('conns.rot.add')} ic="plus" cls="ghost" onClick={() => void add()} /></div>
  </section>;
}
function ConnEditor({ c, api }: { c: Conn; api: EditorApi }) {
  const { Secrets, uid } = core, { PROVIDERS, listModels, streamChat } = engine, { TEXT_PROVIDER_KINDS, tplList, instructName } = adv;
  const redraw = useBump(), alive = useRef(true);
  const def = PROVIDERS[c.provider] || PROVIDERS.custom;
  const [models, setModels] = useState<string[] | null>(null), [chips, setChips] = useState(def.models), [model, setModel] = useState(c.model || '');
  const [test, setTest] = useState({ text: '', cls: '' });
  const sv = useDebounced(() => { void api.save(); api.redraw(); }, 300);
  const load = async (quiet: boolean) => {
    try {
      const list = await listModels(c); if (!list.length) throw new Error(t('conns.models.empty'));
      if (!alive.current) return;
      setModels(list); setChips([...new Set([...list, ...def.models])]); if (!quiet) toast(tn('conns.models.loaded', list.length), 'ok');
    } catch (e) { if (!quiet) toast(errMsg(e), 'err'); }
  };
  useLayoutEffect(() => {
    if (!S.settings.activeConn && def.kind !== 'tts') { S.set({ activeConn: c.id }); redraw(); }
    if (c.provider === 'vertexai' && !c.region) c.region = 'global';
    if (c.instruct && c.instruct !== 'plain' && c.instruct !== 'custom') c.instruct = instructName(c.instruct);   // 예전 값(chatml 등)을 템플릿 이름으로
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    alive.current = true;
    if (def.kind !== 'mock' && def.kind !== 'tts' && (c.apiKey || c.serviceAccount || def.keyless) && (c.baseUrl || def.base || def.kind === 'vertex')) void load(true);   // 키가 있으면 항상 실제 목록을 받아 온다
    return () => { alive.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const active = c.id === S.settings.activeConn, textKind = TEXT_PROVIDER_KINDS.includes(def.kind);
  const names = (kind: string) => tplList(kind).map(x => [x.name as string, x.name as string] as const);
  const run = async () => {
    setTest({ text: t('conns.test.sending'), cls: '' });
    try { const r = await streamChat(c, { stream: false, maxTokens: 64 }, [{ role: 'user', content: 'Say "hello" in one word.' }]); if (alive.current) setTest({ text: t('conns.test.reply', { text: r.text.trim() || t('conns.test.emptyReply') }), cls: ' ok' }); }
    catch (e) { if (alive.current) setTest({ text: errMsg(e), cls: ' err' }); }
  };
  return <div className="editor">
    <header className="editor-head"><h2>{c.name}</h2><div className="row">
      {def.kind === 'tts' ? <em className="badge">{t('conns.group.voice')}</em> : active ? <em className="badge on">{t('conns.inUse')}</em> : <Btn label={t('conns.use')} ic="check" cls="primary" onClick={() => { S.set({ activeConn: c.id }); api.refresh(); }} />}
      <IconBtn ic="copy" title={t('common.duplicate')} onClick={async () => {
        await S.save('conns', { ...structuredClone(c), id: uid(), name: c.name + t('conns.copySuffix'), apiKey: Secrets.is(c.apiKey) ? '' : c.apiKey, serviceAccount: Secrets.is(c.serviceAccount) ? '' : c.serviceAccount }, true);
        if (Secrets.is(c.apiKey) || Secrets.is(c.serviceAccount)) toast(t('conns.copyNoKey'));
        api.refresh();
      }} />
      <IconBtn ic="trash" title={t('common.delete')} onClick={async () => { if (await confirmBox(t('conns.deleteConfirm', { name: c.name }), t('common.delete'), true)) { await S.remove('conns', c.id); if (active) S.set({ activeConn: core.chatConns()[0]?.id || '' }); api.refresh(); } }} />
    </div></header>
    <div className="form">
      <label className="field half"><span className="field-label">{t('common.name')}</span><input className="inp" defaultValue={c.name} onChange={e => { c.name = e.target.value; sv(); }} /></label>
      <label className="field half"><span className="field-label">{t('conns.provider')}</span><select className="inp" defaultValue={c.provider} onChange={async e => {
        c.provider = e.target.value; c.baseUrl = ''; c.model = PROVIDERS[c.provider].kind === 'mock' ? 'echo' : '';
        if (!c.name || c.name === '새 연결' || c.name === t('core.newConn') || Object.values(PROVIDERS).some(p => p.name === c.name)) c.name = PROVIDERS[c.provider].name;
        await api.save(); api.refresh();
      }}>{GROUPS.map(g => <optgroup label={groupLabel(g)} key={g}>{Object.entries(PROVIDERS).filter(([, p]) => p.group === g).map(([k, p]) => <option value={k} key={k}>{p.name}</option>)}</optgroup>)}</select></label>
    </div>
    {def.kind === 'tts' ? <TtsConnBody c={c} api={api} keyField={<KeyField c={c} def={def} api={api} />} /> : <>
    {def.note && <p className="hint">{def.note}</p>}
    {def.kind !== 'mock' && <Form obj={c} defs={[{ k: 'baseUrl', label: t('conns.url'), ph: def.base || def.ph || 'https://…/v1', hint: def.base ? t('conns.urlHint') : t('conns.urlRequired') }]} onChange={sv} />}
    {c.provider === 'copilot' && <CopilotLogin c={c} def={def} api={api} />}
    <KeyField c={c} def={def} api={api} />
    {def.kind === 'vertex' && <div className="card sa-box"><h3 className="form-sec">{t('conns.sa.section')}</h3>
      <p className="hint">{t('conns.sa.sectionHint')}</p>
      <SaField c={c} api={api} />
      <div className="row cf-row"><Btn label={/\.(workers\.dev|vercel\.app|supabase\.co)\//i.test(c.baseUrl || '') ? t('conns.cf.openOn') : t('conns.cf.open')} ic="sparkle" cls="ghost" onClick={() => cfRelayGuide(c, sv)} /><small className="hint">{t('conns.cf.openHint')}</small></div>
      <Form obj={c} defs={[{ k: 'region', label: t('conns.region'), type: 'select', opts: ['global', 'us-central1', 'us-east5', 'us-east4', 'us-west1', 'europe-west1', 'europe-west4', 'asia-northeast1', 'asia-northeast3', 'asia-southeast1'], half: true }, { k: 'project', label: t('conns.project'), half: true, ph: t('conns.projectPh') }]} onChange={sv} />
      <Form obj={c} defs={[{ k: 'regions', label: t('conns.regions'), ph: 'us-central1, europe-west4, asia-northeast1', hint: t('conns.regionsHint') },
        { el: <div className="row wrap"><Btn label={t('conns.regionsPick')} ic="plus" cls="ghost sm" onClick={() => { c.regions = REGION_PICK.filter(r => r !== (c.region || 'global')).join(', '); sv(); redraw(); }} />{c.regions ? <Btn label={t('conns.regionsClear')} cls="ghost sm" onClick={() => { c.regions = ''; sv(); redraw(); }} /> : null}</div> }]} onChange={sv} /></div>}
    <div className="field"><span className="field-label">{t('conns.model')}</span>
      <div className="row"><input className="inp" list={'models-' + c.id} value={model} placeholder={def.kind === 'azure' ? t('conns.deployName') : t('conns.modelId')} autoComplete="off" spellCheck={false} onChange={e => { setModel(e.target.value); c.model = e.target.value.trim(); sv(); }} />
        <datalist id={'models-' + c.id}>{(models || def.models).map(m => <option value={m} key={m} />)}</datalist>
        <Btn label={t('conns.models.load')} ic="refresh" cls="ghost" onClick={() => void load(false)} /></div>
      <div className="model-chips">{chips.slice(0, 24).map(m => <button key={m} className={'chip' + (c.model === m ? ' on' : '')} onClick={() => { c.model = m; setModel(m); sv(); }}>{m}</button>)}</div></div>
    {def.kind !== 'mock' && <details className="adv"><summary><Icon name="sliders" size={15} />{t('conns.adv.section')}</summary><Form obj={c} defs={[
      { k: 'proxy', label: t('conns.adv.proxy'), type: 'check', hint: t('conns.adv.proxyHint') },
      { k: 'via', label: t('conns.adv.via'), ph: 'http://127.0.0.1:7890', hint: t('conns.adv.viaHint') },
      def.kind !== 'tts' && { section: t('conns.adv.retrySec') },
      def.kind !== 'tts' && { k: 'retry429', label: t('conns.adv.retry429'), type: 'num', min: 0, max: 5, step: 1, half: true, ph: '0', nullable: true, hint: t('conns.adv.retry429Hint') },
      def.kind !== 'tts' && { k: 'retryWait', label: t('conns.adv.retryWait'), type: 'num', min: 0.5, max: 30, step: 0.5, half: true, ph: '2', nullable: true, hint: t('conns.adv.retryWaitHint') },
      def.kind !== 'tts' && { el: <p className="hint retry-warn"><b>{t('conns.adv.retryRec')}</b> {t('conns.adv.retryWarn')}</p> },
      def.kind === 'anthropic' && { k: 'cache', label: t('conns.adv.cache'), type: 'check', hint: t('conns.adv.cacheHint') },
      (def.kind === 'openai' || def.kind === 'azure') && { k: 'postProcess', label: t('conns.adv.postProcess'), type: 'select', opts: [['none', t('common.none')], ['merge', t('conns.adv.ppMerge')], ['semi', t('conns.adv.ppSemi')], ['strict', t('conns.adv.ppStrict')], ['single', t('conns.adv.ppSingle')]], hint: t('conns.adv.postProcessHint') },
      textKind && { k: 'instruct', label: t('conns.adv.instruct'), type: 'select', half: true, opts: [['', t('conns.adv.followFormat')], ['plain', t('conns.adv.instructPlain')], ['custom', t('conns.adv.instructCustom')], ...names('instruct')], hint: t('conns.adv.instructHint') },
      textKind && { k: 'context', label: t('conns.adv.context'), type: 'select', half: true, opts: [['', t('conns.adv.followFormat')], ...names('context')], hint: t('conns.adv.contextHint') },
      { k: 'extraBody', label: t('conns.adv.extraBody'), type: 'area', rows: 3, ph: '{ "provider": { "order": ["…"] } }', hint: t('conns.adv.extraBodyHint') },
      { k: 'extraHeaders', label: t('conns.adv.extraHeaders'), type: 'area', rows: 2, ph: t('conns.adv.extraHeadersPh') }]} onChange={sv} /></details>}
    <div className="row"><Btn label={t('conns.test.run')} ic="play" onClick={() => void run()} /><div className={'test-out' + test.cls}>{test.text}</div></div>
    <ConnExtras c={c} onSave={sv} />
    {(def.kind === 'vertex' || def.kind === 'google') && <Rotate c={c} api={api} />}
    </>}
  </div>;
}

function ConnsPage({ arg }: { arg?: unknown }) {
  const { PROVIDERS } = engine; useCss('reach.css');
  return <LibraryPage<Conn> arg={arg} title={t('conns.title')} eyebrow="connect" coll="conns" ic="plug" create={() => core.newConn()} label={c => c.name}
    sub={c => `${PROVIDERS[c.provider]?.name || c.provider}${c.model ? ' · ' + c.model : ''}${c.id === S.settings.activeConn ? ' · ' + t('conns.inUse') : ''}`}
    empty={t('conns.empty')}
    thumb={c => <span className="rc-lib-mark"><Mark c={c} size={13} /></span>}
    actions={[{ ic: 'folder', title: t('conns.profiles'), onclick: () => go('flow', 'profiles') }, { ic: 'upload', title: t('reach.conn.export'), onclick: () => exportAllConns() }, { ic: 'import', title: t('reach.conn.import'), onclick: draw => void importConnFile(draw) }]}
    editor={(c, api) => <ConnEditor c={c} api={editorApi(api, 'conns')} />} />;
}
