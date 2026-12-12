// 설정: 대화 화면 · 고급 포맷팅 · 상태 트래커 · 입력 도우미 · 보안 · 데이터
import { useEffect, useRef, useState } from 'react';
import { Btn, Icon } from '../kit';
import { Form, PageHead, TipBtn, confirmBox, promptBox, toast } from '../ui';
import { useBump } from '../editors/parts';
import { playChime, ux } from '../features/usersettings';
import { DataFolderCard } from '../datafolder/Panel';
import { getMirror } from '../datafolder/instance';   // 되살린 자료를 자료 폴더에 다 보낸 뒤 새로 연다
import { go } from '../lib/router';
import { errMsg } from '../editors/refresh';
import { S } from '../lib/core';
import { searchCfg } from '../lib/websearch';
import { MODE_DEFAULTS } from '../lib/live';
import * as theme from '../lib/theme';
import * as engine from '../lib/engine';
import * as core from '../lib/core';
import * as adv from '../lib/advanced';
import { LOCALES, getLang, setLang, t, tn, useLang } from '../i18n';

export const page = { name: 'settings', Component: SettingsPage };

/** 대화 모드 지시문: 비우면 기본 지시문. 기본 지시문을 불러와 고칠 수 있다 */
function TalkPromptField() {
  const [v, setV] = useState(String(S.settings.modes.talkPrompt || '')), timer = useRef(0);
  const save = (x: string) => { setV(x); S.settings.modes.talkPrompt = x; clearTimeout(timer.current); timer.current = window.setTimeout(() => S.set({}), 300); };
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); S.set({}); } }, []);
  const load = async () => { if (v.trim() && v !== engine.TALK_DEFAULT && !(await confirmBox(t('settings.chat.talkLoadConfirm'), t('settings.chat.talkLoad')))) return; save(engine.TALK_DEFAULT); };
  const reset = async () => { if (!(await confirmBox(t('settings.chat.talkResetConfirm'), t('settings.chat.talkReset'), true))) return; save(''); };
  return <div className="field">
    <span className="field-label">{t('settings.chat.talkPrompt')}<TipBtn /></span>
    <textarea className="inp" rows={v ? 10 : 4} value={v} placeholder={engine.TALK_DEFAULT} spellCheck={false} onChange={e => save(e.target.value)} />
    <small className="hint tip-text">{t('settings.chat.talkPromptHint')}</small>
    <div className="row wrap">
      <Btn label={t('settings.chat.talkLoad')} ic="edit" cls="ghost" onClick={() => void load()} />
      {v && <Btn label={t('settings.chat.talkReset')} ic="refresh" cls="ghost" onClick={() => void reset()} />}
      <small className="hint">{v ? t('settings.chat.talkCustom') : t('settings.chat.talkUsingDefault')}</small>
    </div>
  </div>;
}

const STORES = ['chars', 'chats', 'msgs', 'personas', 'lore', 'presets', 'conns', 'regex', 'kv', 'assets', 'mem'];

function SettingsPage() {
  useLang();
  const { Vault, Secrets, DB, download, pickFiles } = core, st = S.settings, F = adv.AF();
  (st as { termLog?: string }).termLog ||= 'full';
  const sc = searchCfg();
  if (st.modes.human) { const M = st.modes as Record<string, unknown>; for (const k of ['humanLeave', 'humanWait', 'humanRead', 'humanNight']) M[k] ??= MODE_DEFAULTS[k]; }   // 사람처럼: 세부 칸이 기본값을 보이게
  if (F.reasoning && F.reasoning.show === undefined) F.reasoning.show = true;   // 생각 과정: 기본은 보임
  const refresh = useBump(), timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const apply = () => { S.set({}); theme.applyTheme(); };
  const kept = Object.values(Secrets.items).reduce((n, f) => n + Object.keys(f).length, 0);
  const manual = t('settings.format.manual');
  return <section className="pagebox">
    <PageHead eyebrow="settings" title={t('settings.title')} />
    <div className="card"><label className="field"><span className="field-label">{t('settings.language')}</span>
      <select className="inp" value={getLang()} onChange={e => setLang(e.target.value)}>{LOCALES.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}</select>
      <small className="hint">{t('settings.languageHint')}</small></label>
      <p className="hint">{t('settings.languageHelp')}</p></div>
    <div className="card"><Form obj={st} defs={[{ section: t('settings.chat.section') }, { k: 'showMeta', label: t('settings.chat.showMeta'), type: 'check' }, { k: 'chatTruncation', label: t('settings.chat.truncation'), type: 'num', min: 0, max: 1000, step: 5, ph: '100', nullable: true, half: true, hint: t('settings.chat.truncationHint') }, { k: 'defaultMode', label: t('settings.chat.defaultMode'), type: 'select', opts: [['rp', t('settings.chat.modeRp')], ['talk', t('settings.chat.modeTalk')]], half: true },
      { k: 'format.reasoning.show', label: t('advanced.rs.show'), type: 'check', hint: t('advanced.rs.showHint') },
      { el: <TalkPromptField /> },
      { k: 'modes.choices', label: t('chat.choices.setting'), type: 'check', hint: t('chat.choices.settingHint') }, { k: 'modes.choiceCount', label: t('chat.choices.count'), type: 'num', min: 2, max: 5, half: true },
      { k: 'modes.together', label: t('together.setting'), type: 'check', hint: t('together.settingHint') },
      { k: 'modes.stagger', label: t('settings.chat.stagger'), type: 'check' }, { k: 'modes.commands', label: t('settings.chat.commands'), type: 'check' },
      { k: 'modes.presenceDelay', label: t('settings.chat.presenceDelay'), type: 'check' },
      { k: 'modes.scenes', label: t('settings.chat.scenes'), type: 'check' }, { k: 'modes.sceneStart', label: t('settings.chat.sceneStart'), type: 'check' },
      { k: 'modes.later', label: t('settings.chat.later'), type: 'check' }, { k: 'modes.away', label: t('settings.chat.away'), type: 'check' }, { k: 'modes.notify', label: t('settings.chat.notify'), type: 'check' },
      { k: 'modes.auto', label: t('settings.chat.auto'), type: 'check' }, { k: 'modes.autoMinutes', label: t('settings.chat.autoMinutes'), type: 'num', min: 1, half: true },
      { k: 'autoScroll', label: t('settings.chat.autoScroll'), type: 'check' }]} onChange={apply} />
      <p className="hint">{t('settings.chat.lookBefore')}<a href="#" onClick={e => { e.preventDefault(); go('themes'); }}>{t('settings.chat.lookLink')}</a>{t('settings.chat.lookAfter')}</p></div>
    <div className="card"><Form obj={st} defs={[{ section: t('chat.human.section') }, { k: 'modes.human', label: t('chat.human.on'), type: 'check', hint: t('chat.human.onHint') },
      !!st.modes.human && { k: 'modes.humanLeave', label: t('chat.human.leave'), type: 'num', min: 0, max: 90, ph: '25', half: true }, !!st.modes.human && { k: 'modes.humanWait', label: t('chat.human.wait'), ph: '3-30', half: true },
      !!st.modes.human && { el: <small className="hint">{t('chat.human.leaveHint')}</small> },
      !!st.modes.human && { k: 'modes.humanRead', label: t('chat.human.read2'), type: 'check' }, !!st.modes.human && { k: 'modes.humanNight', label: t('chat.human.night'), type: 'check' }]} onChange={() => { apply(); refresh(); }} /></div>
    <div className="card"><Form obj={st} defs={[{ section: t('websearch.section') },
      { k: 'search.mode', label: t('websearch.mode'), type: 'select', half: true, opts: [['off', t('websearch.mode.off')], ['auto', t('websearch.mode.auto')]] },
      { k: 'search.provider', label: t('websearch.provider'), type: 'select', half: true, opts: [['ddg', 'DuckDuckGo'], ['wiki', t('websearch.provider.wiki')], ['searxng', 'SearXNG']] },
      sc.provider === 'searxng' && { k: 'search.url', label: t('websearch.url'), type: 'text', ph: 'http://127.0.0.1:8080' },
      { k: 'search.count', label: t('websearch.count'), type: 'num', min: 1, max: 10, half: true }]} onChange={() => { apply(); refresh(); }} />
      <p className="hint">{t('websearch.hint')}</p></div>
    <div className="card"><Form obj={st} defs={[{ section: t('settings.input.section') },
      { el: <label className="field"><span className="field-label">{t('settings.input.enterSend')}</span>
        <select className="inp" defaultValue={st.enterSend === 'auto' ? 'auto' : st.enterSend ? 'on' : 'off'} onChange={e => { const v = e.target.value; S.set({ enterSend: v === 'auto' ? 'auto' : v === 'on' }); }}>
          <option value="auto">{t('settings.input.enterAuto')}</option><option value="on">{t('settings.input.enterOn')}</option><option value="off">{t('settings.input.enterOff')}</option></select></label> },
      { k: 'ux.restoreInput', label: t('settings.input.restoreInput'), type: 'check' },
      { k: 'ux.mdKeys', label: t('settings.input.mdKeys'), type: 'check' },
      { k: 'ux.mic', label: t('settings.input.mic'), type: 'check', hint: t('settings.input.micHint') }]} onChange={apply} /></div>
    <div className="card"><Form obj={st} defs={[{ section: t('settings.msg.section') },
      { k: 'ux.metaTime', label: t('settings.msg.metaTime'), type: 'check' }, { k: 'ux.showIds', label: t('settings.msg.showIds'), type: 'check' }, { k: 'ux.showAvatars', label: t('settings.msg.showAvatars'), type: 'check' },
      { k: 'ux.metaModel', label: t('settings.msg.metaModel'), type: 'check', hint: t('settings.msg.metaModelHint') }, { k: 'ux.metaTimer', label: t('settings.msg.metaTimer'), type: 'check' }, { k: 'ux.metaTokens', label: t('settings.msg.metaTokens'), type: 'check' }, { k: 'ux.metaCache', label: t('settings.msg.metaCache'), type: 'check', hint: t('settings.msg.metaCacheHint') },
      { k: 'ux.swipes', label: t('settings.msg.swipes'), type: 'check' },
      { k: 'ux.gestures', label: t('settings.msg.gestures'), type: 'check', hint: t('settings.msg.gesturesHint') },
      { k: 'ux.clickEdit', label: t('settings.msg.clickEdit'), type: 'check' },
      { k: 'ux.confirmDelete', label: t('settings.msg.confirmDelete'), type: 'check' }]} onChange={apply} /></div>
    <div className="card"><Form obj={st} defs={[{ section: t('settings.sound.section') },
      { k: 'ux.sound', label: t('settings.sound.sound'), type: 'check' }, { k: 'ux.soundUnfocused', label: t('settings.sound.unfocused'), type: 'check' },
      { k: 'ux.soundVolume', label: t('settings.sound.volume'), type: 'range', min: 0, max: 100, step: 5, half: true },
      { k: 'ux.toastPos', label: t('settings.sound.toastPos'), type: 'select', half: true, opts: [['bottom', t('settings.sound.posBottom')], ['bottom-left', t('settings.sound.posBottomLeft')], ['bottom-right', t('settings.sound.posBottomRight')], ['top', t('settings.sound.posTop')], ['top-left', t('settings.sound.posTopLeft')], ['top-right', t('settings.sound.posTopRight')]] }]} onChange={apply} />
      <div className="row wrap"><Btn label={t('settings.sound.test')} ic="volume" cls="ghost" onClick={() => { if (!playChime(ux().soundVolume)) toast(t('settings.sound.testFail'), 'err'); }} /></div></div>
    <div className="card"><Form obj={st} defs={[{ section: t('settings.start.section') },
      { k: 'ux.autoLoadChat', label: t('settings.start.autoLoadChat'), type: 'check' },
      { k: 'ux.logPrompts', label: t('settings.start.logPrompts'), type: 'check' }]} onChange={apply} /></div>
    <div className="card"><h3 className="form-sec">{t('settings.format.section')}</h3><p className="hint">{t('settings.format.hint')}</p>
      <div className="row wrap"><Btn label={t('settings.format.open')} ic="sliders" cls="primary" onClick={() => go('format')} /><small className="hint">{t('settings.format.summary', { context: F.context.name || manual, instruct: F.instruct.enabled ? F.instruct.name || manual : t('common.off'), reasoning: F.reasoning.name || manual })}</small></div></div>
    <div className="card"><Form obj={st} defs={[{ section: t('settings.tracker.section') }, { k: 'tracker.enabled', label: t('settings.tracker.enabled'), type: 'check' }, { k: 'tracker.mode', label: t('settings.tracker.mode'), type: 'select', opts: [['call', t('settings.tracker.modeCall')], ['inline', t('settings.tracker.modeInline')]] }, { k: 'tracker.hud', label: t('settings.tracker.hud'), type: 'check' }, { k: 'tracker.inject', label: t('settings.tracker.inject'), type: 'check' }, { k: 'tracker.fields', label: t('settings.tracker.fields'), type: 'area', rows: 5, hint: t('settings.tracker.fieldsHint') }]} onChange={apply} /></div>
    <div className="card"><Form obj={st} defs={[{ section: t('settings.helper.section') }, { k: 'translate.auto', label: t('settings.helper.translateAuto'), type: 'check' }, { k: 'translate.lang', label: t('settings.helper.translateLang'), half: true }, { k: 'userNameFallback', label: t('settings.helper.userNameFallback'), half: true }]} onChange={apply} />
      <div className="row wrap"><Btn label={t('settings.helper.quick')} ic="play" cls="ghost" onClick={() => go('quick')} /><small className="hint">{t('settings.helper.quickHint')}</small></div></div>
    <div className="card"><h3 className="form-sec">{t('settings.security.section')}</h3>
      <p className="hint">{Vault.on ? (Vault.locked ? t('settings.security.vaultLocked') : t('settings.security.vaultOn')) : t('settings.security.vaultOff')}</p>
      <div className="row wrap">
        {!Vault.on && <Btn label={t('settings.security.enable')} ic="check" cls="primary" onClick={async () => { const a = await promptBox(t('settings.security.newPass')); if (!a) return; const b = await promptBox(t('settings.security.repeatPass')); if (a !== b) return toast(t('settings.security.passMismatch'), 'err'); try { await Vault.enable(a); toast(t('settings.security.enabled'), 'ok'); refresh(); } catch (e) { toast(errMsg(e), 'err'); } }} />}
        {Vault.locked && <Btn label={t('settings.security.unlock')} ic="check" cls="primary" onClick={async () => { const p = await promptBox(t('settings.security.pass')); if (p == null) return; if (await Vault.unlock(p).catch(() => false)) { toast(t('settings.security.unlocked'), 'ok'); refresh(); } else toast(t('settings.security.wrongPass'), 'err'); }} />}
        {Vault.on && !Vault.locked && <Btn label={t('settings.security.disable')} cls="ghost" onClick={async () => { if (!(await confirmBox(t('settings.security.disableConfirm'), t('settings.security.disableOk'), true))) return; await Vault.disable(); refresh(); }} />}
      </div>
      <div className="key-state wide"><Icon name="lock" size={15} /><b>{Secrets.ok ? (Secrets.on ? t('settings.security.serverOn') : t('settings.security.serverOff')) : t('settings.security.serverNone')}</b><span className="key-where">{Secrets.ok ? tn('settings.security.kept', kept) : t('settings.security.needServer')}</span></div>
      <p className="hint">{t('settings.security.serverHint')}</p>
      {Secrets.ok ? <div className="row wrap">{Secrets.on
        ? <Btn label={t('settings.security.restore')} cls="ghost" onClick={async () => { if (!(await confirmBox(t('settings.security.restoreConfirm'), t('settings.security.restoreOk'), true))) return; try { await Secrets.restore(); st.security = { ...st.security, serverKeys: false }; S.set({}); toast(t('settings.security.restored')); refresh(); } catch (e) { toast(errMsg(e), 'err'); } }} />
        : <Btn label={t('settings.security.serverEnable')} ic="check" cls="primary" onClick={() => { st.security = { ...st.security, serverKeys: true }; S.set({}); toast(t('settings.security.serverMoving'), 'ok'); timer.current = window.setTimeout(refresh, 1500); }} />}</div> : null}
      <Form obj={st} defs={[{ k: 'security.blockRemoteImages', label: t('settings.security.blockRemoteImages'), type: 'check' }, { k: 'security.noFrames', label: t('settings.security.noFrames'), type: 'check', hint: t('settings.security.noFramesHint') }]} onChange={apply} />
      <p className="hint">{t('settings.security.htmlHint')}</p></div>
    <div className="card"><h3 className="form-sec">{t('settings.term.section')}</h3>
      <Form obj={st} defs={[{ k: 'termLog', label: t('settings.term.label'), type: 'select', opts: [['off', t('settings.term.off')], ['brief', t('settings.term.brief')], ['full', t('settings.term.full')]], hint: t('settings.term.hint') }]} onChange={apply} /></div>
    <div className="card"><h3 className="form-sec">{t('guide.settings.section')}</h3><p className="hint">{t('guide.settings.hint')}</p>
      <div className="row wrap"><Btn label={t('guide.tour.again')} ic="play" onClick={() => core.emit('guide:tour')} /><Btn label={t('nav.help')} ic="book" onClick={() => go('help')} /><Btn label={t('guide.help.openGuide')} ic="guide" onClick={() => core.emit('guide:toggle')} /></div></div>
    <div className="card" data-gd="data"><h3 className="form-sec">{t('settings.data.section')}</h3><p className="hint">{t('settings.data.hint')}</p>
      <div className="row wrap">
        <Btn label={t('settings.data.export')} ic="import" onClick={async () => download(`dreamland-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await S.exportAll()))} />
        <Btn label={t('settings.data.exportLight')} ic="note" title={t('settings.data.exportLightHint')} onClick={async () => download(`dreamland-backup-text-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await S.exportAll({ assets: false })))} />
        <Btn label={t('settings.data.restore')} ic="upload" onClick={async () => { const [f] = await pickFiles({ accept: '.json' }); if (!f) return; try { await S.importAll(JSON.parse(await f.text()), false); toast(t('settings.data.restored'), 'ok'); await Promise.race([getMirror()?.flush().catch(() => { }), new Promise(r => setTimeout(r, 15000))]); setTimeout(() => location.reload(), 300); } catch (e) { toast(errMsg(e), 'err'); } }} />
        <Btn label={t('settings.data.wipe')} ic="trash" cls="danger" onClick={async () => { if (!(await confirmBox(t('settings.data.wipeConfirm'), t('settings.data.wipeOk'), true))) return; for (const c of S.conns) await Secrets.del(c.id).catch(() => { }); for (const s of STORES) await DB.clear(s as Parameters<typeof DB.clear>[0]); location.reload(); }} />
      </div></div>
    <DataFolderCard />
  </section>;
}
