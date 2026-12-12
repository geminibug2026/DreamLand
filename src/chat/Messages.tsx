// 메시지 목록: 필요한 만큼만 그리고, 바뀐 메시지 하나만 다시 그린다
import { ThreadCard, ThreadMarks } from '../threads/ui';
import { lazyComp } from '../lib/lazy';
import { memo, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Avatar, Btn, Icon, IconBtn } from '../kit';
import { menu, openModal, promptBox, toast, type MenuItem } from '../ui';
import { cur, ui, useCh } from './store';
import { DiceCard } from './Dice';
import { CallCard } from '../call/Card';
import { bodyHtml, branch, commitEdit, holdView, redraw, delFrom, delMsg, drawScene, editTranslation, generate, msgClock, removeIllust, showMore, speakMsg, swipe, toggleHidden, togglePin, setMemo, translate } from './actions';
import { ux } from '../features/usersettings';
import type { IllustItem, Msg, SceneSpec, Swipe } from './types';
import { tint } from '../lib/tone';
import { readMark } from './human';
import { cachePct, tokens } from '../lib/engine';
import { mo } from '../lib/live';
import { motiveLabel } from '../lib/f-schedule';
import { S } from '../lib/core';
import { X } from '../lib/hooks';
import { Illust } from '../lib/illust';
import { IllustPic } from './IllustPic';
import { sceneLabel } from '../scenebook/tagrules';
import { Clock } from '../lib/clock';
import { t, getLang, fmtDate } from '../i18n';
import { I } from '../lib/icons';
import { emit } from '../lib/core';
import { Reacts } from '../extras/reactions';
import { copyText } from '../lib/clip';
import { Boundary } from '../ui/Boundary';

// 게임 카드는 게임 기록이 있는 메시지에서만 그린다 — 그 코드는 그때 받는다 (게임을 하지 않는 대화에는 받지 않는다)
const GameCard = lazyComp(() => import('../game/ui').then(m => m.GameCard));
const TurnCards = lazyComp(() => import('../game/More').then(m => m.TurnCards));
const ReplyCheckup = lazyComp(() => import('./ReplyCheckup').then(m => m.ReplyCheckup));
const needsCheckup = (s: Swipe | undefined) => {
  if (!s) return false;
  const cut = String((s as { cut?: string }).cut || ''), fin = String(s.finishReason || '');
  return cut === 'length' || cut === 'error' || /length|max_tokens|safety|content_filter|recitation|prohibited|block/i.test(fin);
};
type TurnSw = { gturn?: { enc?: unknown; seen?: unknown[] }; grolls?: unknown[]; gdice?: unknown[] };
/** 이 메시지에 게임 카드(만남 · 판정 · 굴림 · 놓친 사람)가 있는가 — game/More 의 TurnCards 가 그릴 것이 있을 때만 참 */
const hasTurn = (m: Msg) => {
  const sw = m.swipes[m.sw] as TurnSw | undefined; if (!sw) return false;
  if (m.role === 'user') return !!(m as { gt?: { miss?: unknown[] } }).gt?.miss?.length;
  return !!(sw.gturn?.enc || sw.gturn?.seen?.length || sw.grolls?.length || sw.gdice?.length);
};

if (!I.pin) I.pin = 'M12 17v5M8 3h8l-1 6 3 3v2H6v-2l3-3z';

const dayFmt = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
/** 그 시각의 날 (현지 달력) — 같은 날인지 견줄 때 · 날짜 줄 글을 기억해 둘 때 */
const dayKey = (ts: number) => { const d = new Date(ts || 0); return isNaN(+d) ? -1 : d.getFullYear() * 512 + d.getMonth() * 32 + d.getDate(); };
const dayText = new Map<string, string>();
const dayOf = (ts: number) => {
  const k = getLang() + dayKey(ts); let v = dayText.get(k); if (v !== undefined) return v;   // 메시지마다 날짜를 새로 꾸미지 않는다 (긴 목록을 그릴 때마다 수백 번)
  const d = new Date(ts || 0); v = isNaN(+d) ? '' : getLang() === 'ko' ? dayFmt.format(d) : fmtDate(d, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
  if (dayText.size > 2000) dayText.clear(); dayText.set(k, v); return v;
};
const bigImage = (src: string) => openModal({ title: '', wide: true, body: <img className="full-img" src={src} /> });

/** 삽화 그리기: 프롬프트를 적거나 이 메시지에서 뽑는다 */
export function illustDialog(m: Msg, preset = '') {
  let ta: HTMLTextAreaElement | null = null, scene: SceneSpec | undefined;
  openModal({
    title: t('chat.illustDlg.title'),
    body: <div className="col"><textarea className="inp" rows={5} defaultValue={preset} ref={el => { ta = el; }} placeholder={t('chat.illustDlg.placeholder')} /><p className="hint">{t('chat.illustDlg.hint')}</p></div>,
    actions: [
      { label: t('chat.illustDlg.fromScene'), ic: 'sparkle', onclick: async () => { if (!ta || !cur.chat) return false; try { ta.value = t('chat.illustDlg.thinking'); const sc = await Illust.analyze(cur.chat, cur.msgs, m); ta.value = String(sc[0]?.prompt || ''); scene = sc[0]; } catch (e) { ta.value = ''; toast(e instanceof Error ? e.message : String(e), 'err'); } return false; } },
      { label: t('chat.illustDlg.draw'), cls: 'primary', ic: 'image', onclick: () => { const p = ta?.value.trim(); if (!p) { toast(t('chat.illustDlg.empty')); return false; } drawScene(m, { ...(scene || {}), prompt: p }); } }],
  });
}

/** 그리다 오류가 난 메시지: 원문을 그대로(꾸미지 않고) 보여 주고 무엇이 잘못됐는지 적는다 */
function BrokenMsg({ m, err }: { m: Msg; err: Error }) {
  const text = m.swipes?.[m.sw]?.text ?? '';
  return <article className="msg msg-broken" data-id={m.id} role="alert"><div className="msg-broken-box"><b>{t('chat.msg.renderFail')}</b><small>{err.message}</small><pre>{text.slice(0, 2000)}</pre>
    <div className="row"><button type="button" className="btn ghost" onClick={() => void redraw(m)}>{t('shell.retry')}</button></div></div></article>;
}
function Illusts({ m, s }: { m: Msg; s: Swipe }) {
  if (!s.illust?.length) return null;
  const picOf = (it: IllustItem) => it.versions?.[it.sel]?.lettered || it.id;
  const big = (it: IllustItem) => { const pid = picOf(it); openModal({ title: '', wide: true, body: <div className="col"><img className="full-img" src={Illust.url(pid) || Illust.data(pid)} />{sceneLabel(it) && <b>{sceneLabel(it)}</b>}<p className="hint">{[it.camera, it.prompt, ...(it.characters || []).map(x => typeof x === 'string' ? x : `${x.name || ''}: ${[x.outfit, x.action].filter(Boolean).join(', ')}`)].filter(Boolean).join(' · ')}</p></div> }); };
  return <div className="illusts">{s.illust.map(it => <figure className="illust" key={it.slotId || it.id} data-photo={it.photo ? '' : undefined}>
    <IllustPic id={picOf(it)} alt={t('chat.illust.alt')} onClick={() => big(it)} w={it.versions?.[it.sel]?.config?.width} h={it.versions?.[it.sel]?.config?.height} />   {/* 그릴 때의 크기로 자리를 먼저 잡는다 (새 그림이 풀리기 전 한 프레임 동안 칸이 납작해지며 화면이 튀지 않게) */}
    <figcaption>
      <IconBtn ic="refresh" title={t('chat.illust.redraw')} cls="tiny" onClick={() => drawScene(m, { title: it.title, camera: it.camera, prompt: it.prompt, negative: it.negative, characters: it.characters })} />
      <IconBtn ic="edit" title={t('chat.illust.editDraw')} cls="tiny" onClick={() => illustDialog(m, it.prompt)} />
      <IconBtn ic="trash" title={t('chat.illust.delete')} cls="tiny" onClick={() => void removeIllust(m, s, it.id)} />
    </figcaption>
  </figure>)}</div>;
}

/** 본문 자리에 뜨는 편집 상자 */
function EditBox({ m, close }: { m: Msg; close: () => void }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const el = ta.current; if (!el) return; el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 4, innerHeight * 0.6) + 'px'; };
  useEffect(() => { fit(); ta.current?.focus({ preventScroll: true }); }, []);
  const ok = () => void commitEdit(m, ta.current?.value ?? '');
  return <div className="edit-box">
    <textarea className="inp edit-area" defaultValue={m.swipes[m.sw].text} spellCheck={false} ref={ta} onInput={fit}
      onKeyDown={e => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ok(); }} />
    <div className="row end"><Btn label={t('common.cancel')} cls="ghost" onClick={close} /><Btn label={t('common.save')} cls="primary" ic="check" onClick={ok} /></div>
  </div>;
}

interface MsgProps { m: Msg; idx: number; last: boolean; cont: boolean; still: boolean; picked: boolean; tail: number }
/** ⋯ 메뉴에서 기능 항목이 들어갈 묶음: 항목 id 가 먼저, 없으면 주인(owner). 모르는 것(확장)은 '그 밖' */
const ACT_GROUP: Record<string, string> = {
  expr: 'look', scenebook: 'look', illust: 'look',
  'flow-checkpoint': 'record', almanac: 'record', 'tts-save': 'record', 'alm-promise': 'record', 'alm-day': 'record', memoria: 'record', 'th-notes': 'record',
  'flow-regen-why': 'rewrite', 'th-blend': 'rewrite', 'guide-why': 'rewrite',
};
const MsgItem = memo(function MsgItem({ m, idx, last, cont, still, picked, tail }: MsgProps) {
  useCh('m:' + m.id);
  const [editing, setEditingRaw] = useState(false);
  // 편집 상자로 바뀌어 높이가 달라져도 이 메시지가 화면에서 제자리에 남게
  const setEditing = (v: boolean) => { const back = holdView(m.id); flushSync(() => setEditingRaw(v)); back(); };
  const chat = cur.chat!;
  const s: Swipe = m.swipes[m.sw] || { text: '' };
  const who = m.role === 'user' ? S.persona(chat) : m.role === 'assistant' ? (S.get('chars', m.charId) || { name: m.name }) : null;
  const grouped = chat.charIds.length > 1;
  const castNo = grouped && m.role === 'assistant' ? chat.charIds.indexOf(m.charId) + 1 : 0;
  const toned = grouped && m.role === 'assistant' && !!(who && 'avatar' in who && who.avatar);   // 여럿이 있는 방: 말하는 이마다 제 색
  const streaming = cur.paint.has(m.id);
  const cls = ['msg', streaming && 'streaming', m.role === 'user' ? 'user' : m.role === 'assistant' ? 'ai' : 'sys', m.hidden && 'hidden-msg', grouped && m.role !== 'system' && 'grouped', cont && 'cont', m.scene && 'in-scene', (m as { direct?: boolean }).direct && 'is-direct',
    m.role === 'system' && m.curtain && 'curtain-msg', m.role === 'system' && m.curtain?.kind, m.role === 'system' && !m.curtain && m.dice && 'dice-msg', still && 'still', picked && 'picked', last && 'is-last', tail && 'last-say', tail === 2 && 'before-sys'].filter(Boolean).join(' ');   // is-last: 마지막 메시지 (CSS 가 :last-of-type 으로 찾으면 메시지를 하나 끼울 때마다 모든 메시지의 스타일을 다시 계산한다)
  const art = (kids: ReactNode) => <article className={cls} data-id={m.id} ref={el => { if (el && toned) tint(el, S.get('chars', m.charId) ?? null); }}>{kids}</article>;
  const del = <IconBtn ic="trash" title={t('common.delete')} onClick={() => void delMsg(m)} />;

  if (m.role === 'system' && m.curtain) {
    const k = m.curtain, open = k.kind === 'open';
    return art(<div className="curtain"><i>{open ? '☾' : '✦'}</i>
      <div><small>{open ? t('chat.curtain.opened') : t('chat.curtain.closed')}</small><b>{open ? (k.title || t('chat.curtain.untitled')) : (k.summary || t('chat.curtain.back'))}</b>{open && (k.place || k.time) ? <span>{[k.place, k.time].filter(Boolean).join(' · ')}</span> : null}</div>
      <div className="msg-tools">{del}</div></div>);
  }
  if (m.role === 'system' && m.call) return art(<><CallCard m={m} /><div className="msg-tools">{del}</div></>);
  if (m.role === 'system' && (m as { gm?: unknown }).gm) return art(<><GameCard m={m} /><div className="msg-tools">{del}</div></>);
  if (m.role === 'system' && m.dice) return art(<><DiceCard m={m} /><div className="msg-tools">{del}</div></>);
  if (m.role === 'system' && (m as { thCard?: unknown }).thCard) return art(<><ThreadCard m={m} /><div className="msg-tools">{del}</div></>);   // 방 사이 카드 (src/threads)

  const body = editing ? <EditBox m={m} close={() => redraw(m)} /> : <div className="msg-body" dangerouslySetInnerHTML={{ __html: cur.paint.get(m.id) ?? bodyHtml(m, true) }} />;
  if (m.role === 'system') return art(<div className="sys-line">{body}<div className="msg-tools"><IconBtn ic="edit" title={t('chat.msg.edit')} onClick={() => setEditing(true)} />{del}</div></div>);

  const canSwipe = m.role === 'assistant' && (m.swipes.length > 1 || last);
  const copy = () => { void copyText(s.text).then(ok => toast(t(ok ? 'chat.msg.copied' : 'chat.msg.copyFail'), ok ? undefined : 'err')); };   // http 로 연 휴대폰 · LAN 에서도 복사되게
  // ⋯ 메뉴: 늘 쓰는 것만 바로 보이고, 기능이 얹은 항목은 세 묶음(그림 · 기록 · 다시 쓰기) 안으로 들어간다
  const more = (e: MouseEvent<HTMLButtonElement>) => {
    const at = e.currentTarget, act = (a: (typeof X.actions)[number]) => ({ label: a.label || '', ic: a.icon || 'sparkle', onclick: () => { void a.run(m, cur.chat); } });
    const kind = (a: (typeof X.actions)[number]) => ACT_GROUP[a.id || ''] || ACT_GROUP[a.owner] || 'more';
    const of = (k: string) => X.actions.filter(a => kind(a) === k && (typeof a.when !== 'function' || (a.when as (m: Msg, c: unknown) => boolean)(m, cur.chat))).map(act);   // when: 지금 이 메시지에 쓸 수 있을 때만
    const sub = (label: string, ic: string, items: MenuItem[]): MenuItem => items.length ? { label: label + '  ›', ic, onclick: () => menu(at, [{ label: '‹  ' + t('chat.msgMenu.back'), onclick: () => open() }, '-', ...items]) } : false;
    const open = () => menu(at, [
      { label: t('chat.msgMenu.branch'), ic: 'branch', hint: t('chat.msgMenu.branchHint'), onclick: () => void branch(cur.msgs.indexOf(m)) },
      { label: s.showTr ? t('chat.msgMenu.original') : (s.tr ? t('chat.msgMenu.showTr') : t('chat.msgMenu.translate')), ic: 'lang', onclick: () => void translate(m) },
      s.tr && { label: t('chat.msgMenu.retranslate'), ic: 'refresh', onclick: () => void translate(m, { again: true }) },
      s.tr && { label: t('chat.translate.edit'), ic: 'edit', onclick: () => void editTranslation(m) },
      { label: t('chat.msgMenu.speak'), ic: 'volume', onclick: () => speakMsg(m) },
      '-',
      sub(t('chat.msgMenu.gLook'), 'image', [...(X.actions.some(a => a.id === 'sb-manual') ? [] : [{ label: t('chat.illustDlg.title'), ic: 'image', onclick: () => illustDialog(m) }]), ...of('look')]),
      sub(t('chat.msgMenu.gRecord'), 'note', of('record')),
      sub(t('chat.msgMenu.gRewrite'), 'refresh', of('rewrite')),
      sub(t('chat.msgMenu.gMore'), 'sparkle', of('more')),
      '-',
      { label: m.hidden ? t('chat.msgMenu.unhide') : t('chat.msgMenu.hide'), ic: m.hidden ? 'eye' : 'eyeoff', onclick: () => void toggleHidden(m) },
      { label: m.pin ? t('chat.msgMenu.unpin') : t('chat.msgMenu.pin'), ic: 'pin', hint: t('chat.msgMenu.pinHint'), onclick: () => void togglePin(m) },
      { label: m.memo ? t('chat.msgMenu.memoEdit') : t('chat.msgMenu.memo'), ic: 'note', hint: t('chat.msgMenu.memoHint'), onclick: async () => { const v = await promptBox(t('chat.msgMenu.memoAsk'), m.memo || '', { area: true }); if (v !== null) void setMemo(m, v); } },
      '-',
      { label: t('chat.msgMenu.delete'), ic: 'trash', danger: true, onclick: () => void delMsg(m) },
      { label: t('chat.msgMenu.deleteFrom'), ic: 'trash', danger: true, onclick: () => void delFrom(m) },
    ]);
    open();
  };
  const clock = msgClock(m, s);
  // 캐시 적중률: 보낸 프롬프트 가운데 캐시로 읽은 비율 (업체가 알려 줄 때만 · 자세한 수는 손을 올리면). 기본은 끔 — 설정에서 켠 사람만. 휴대폰에서 정보 줄 끝이 말줄임으로 잘리니 시각 바로 뒤에 둔다
  const U = ux(), cp = S.settings.showMeta && U.metaCache === true ? cachePct(s.use) : null, u = s.use;
  const cacheTip = cp != null && u ? t('chat.meta.cacheTitle', { in: u.in.toLocaleString(), hit: (u.hit || 0).toLocaleString(), out: u.out.toLocaleString() }) + (u.put ? t('chat.meta.cachePut', { n: u.put.toLocaleString() }) : '') : undefined;
  const meta = [U.metaTime && clock, ...(S.settings.showMeta ? [cp != null ? t('chat.meta.cache', { n: cp }) : '', U.metaModel && s.model, U.metaTimer && s.ms ? t('chat.meta.sec', { n: (s.ms / 1000).toFixed(1) }) : '', U.metaTokens && s.text ? t('chat.meta.tokens', { n: tokens(s.text) }) : ''] : []), s.fb ? t('reach.fb.tag') : ''].filter(Boolean).join(' · ');   // s.fb: 대체 연결로 받은 답장
  const why = m.why && mo('showWhy') !== false ? motiveLabel(m.why) : '';
  const rm = m.role === 'user' && chat.held ? readMark(chat, m, cur.msgs) : '';   // 사람처럼: 답을 기다리는 동안 내 말에 1 → 읽음
  // 도구 단추 묶음. 넓은 화면에서는 메시지 아래 한 줄(넘기기 옆)에, 좁은 화면에서는 이름 줄 오른쪽에 작게 놓인다 (css/roomy.css)
  const acts = <>
        {m.role === 'assistant' && last && <><IconBtn ic="refresh" cls="t1" title={t('chat.msg.regen')} onClick={() => void generate('regen')} /><IconBtn ic="play" title={t('chat.msg.continue')} onClick={() => void generate('continue')} /></>}
        {m.role === 'assistant' && <IconBtn ic="heart" title={t('extras.react.title')} onClick={e => emit('xt:react', { m, anchor: e.currentTarget })} />}
        <IconBtn ic="edit" cls="t1" title={t('chat.msg.edit')} onClick={() => setEditing(true)} />
        <IconBtn ic="copy" title={t('common.copy')} onClick={copy} />
        <IconBtn ic="more" cls="t1 t-more" title={t('chat.msg.more')} onClick={more} />
  </>;
  return art(<>
    <Avatar o={who} cls={S.settings.avatarShape === 'tall' ? 'tall' : ''} />
    <div className="msg-main">
      <header className="msg-head">{castNo ? <span className="cast-no">{String(castNo).padStart(2, '0')}</span> : null}<b>{who?.name || m.name || ''}</b><span className="msg-no">{String(idx + 1).padStart(3, '0')}</span>{rm ? <em className={'read-mark' + (rm === '1' ? ' unread' : '')}>{rm === '1' ? '1' : t('chat.human.read')}</em> : null}<time title={cacheTip}>{meta}</time>
        {why ? <em className="why" title={t('chat.msg.whyTitle')}>{why}</em> : null}{m.hidden && <em className="badge">{t('chat.msg.hiddenBadge')}</em>}{m.pin && <em className="badge pin" title={t('chat.msgMenu.pinHint')}>{t('chat.msg.pinBadge')}</em>}
        {editing ? null : streaming ? <span className="msg-tools mt-top mt-wait" inert aria-hidden="true">{acts}</span> : <span className="msg-tools mt-top">{acts}</span>}</header>
      {m.images?.length ? <div className="msg-images">{m.images.map((u, i) => <img key={i} src={u} alt={t('chat.msg.attachAlt')} onClick={() => bigImage(u)} />)}</div> : null}
      {s.reasoning && S.settings.format?.reasoning?.show !== false ? <details className="reason" open={!streaming && !!S.settings.format?.reasoning?.autoExpand}><summary><Icon name="sparkle" size={14} />{t('chat.msg.reasoning')}</summary><div>{s.reasoning}</div></details> : null}
      {streaming || !hasTurn(m) ? null : <TurnCards m={m} />}
      {body}
      {m.memo ? <p className="msg-memo" title={t('chat.msgMenu.memoHint')}><Icon name="note" size={13} />{m.memo}</p> : null}
      {!streaming && last && m.role === 'assistant' && needsCheckup(s) ? <ReplyCheckup m={m} s={s} /> : null}
      {streaming ? null : <ThreadMarks m={m} />}
      <Reacts m={m} />
      <Illusts m={m} s={s} />
      <div className="msg-tools">
        {canSwipe && <div className="swipe"><IconBtn ic="left" title={t('chat.msg.prevSwipe')} onClick={() => void swipe(m, -1)} /><button type="button" className="swipe-pick" title={t('greetingPicker.openTip')} onClick={async () => {
          if (m.swipes.length < 2) return;
          const { openGreetingPicker } = await import('./GreetingPicker');
          const picked = await openGreetingPicker(m.greeting ? t('greetingPicker.titleGreeting') : t('greetingPicker.titleSwipe'), m.swipes.map((x, k) => ({ index: k, text: x.text })), m.sw);
          if (picked != null && picked !== m.sw) void swipe(m, picked - m.sw);
        }}>{`${m.sw + 1} / ${m.swipes.length}`}</button><IconBtn ic="right" title={last && m.sw === m.swipes.length - 1 ? t('chat.msg.newSwipe') : t('chat.msg.nextSwipe')} onClick={() => void swipe(m, 1)} /></div>}
        {acts}
      </div>
    </div>
  </>);
});

export function Messages() {
  useCh('msgs');
  const [picked, setPicked] = useState('');
  const chat = cur.chat!, list = cur.msgs, total = list.length;
  const grouped = chat.charIds.length > 1, clockOn = Clock.mode(chat) !== 'none';
  // 날짜가 바뀌는 자리
  const seps = new Map<number, string>(); let day = '';
  if (clockOn) for (let i = Math.min(cur.from, cur.head); i < total; i++) { const m = list[i]; if (!m.ts) continue; const d = dayOf(Clock.timeOf(chat, m)); if (d !== day) { day = d; seps.set(i, d); } }
  const out: ReactNode[] = [];
  const end = cur.cut > 0 && cur.cut < total ? cur.cut : total;   // 먼 옛 메시지로 건너가 있으면 그 언저리까지만
  // 그려 둔 것 가운데 마지막 대화 메시지 (뒤에 주사위 같은 시스템 카드만 있어도 그 답변의 단추를 남긴다). CSS 가 :has(~ .msg) 로 찾으면
  // 글자가 붙을 때마다 모든 메시지의 스타일을 다시 계산한다 — 받는 중에 휴대폰에서 끊기던 큰 까닭
  let lastSay = -1; for (let i = end - 1; i >= Math.max(0, cur.head); i--) if (list[i].role !== 'system') { lastSay = i; break; }
  for (let i = Math.max(0, cur.head); i < end; i++) {
    const m = list[i], prev = list[i - 1], sep = seps.get(i);
    if (sep !== undefined) out.push(<div className="daysep" key={`sep:${cur.epoch}:${i}`}><span>{sep}</span></div>);
    const cont = grouped && m.role !== 'system' && !!prev && prev.role === m.role && (prev.charId || '') === (m.charId || '') && !prev.dice && dayKey(prev.ts) === dayKey(m.ts);
    // 메시지 하나가 그리다 오류를 내도(깨진 카드 · 정규식 · 확장) 대화 화면 전체가 죽지 않게 그 메시지만 대신 보인다
    out.push(<Boundary key={`${m.id}:${cur.epoch}:${cur.revs.get(m.id) || 0}`} label="메시지" fallback={err => <BrokenMsg m={m} err={err} />}><MsgItem m={m} idx={i} last={i === total - 1} cont={cont} still={!cur.fresh.has(m.id)} picked={picked === m.id} tail={i === lastSay ? (i < end - 1 ? 2 : 1) : 0} /></Boundary>);
  }
  // 누른 메시지 하나만 고른다 (좁은 화면 · 터치에서 도구를 여는 방법)
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target as Element;
    if (t.closest('button, a, input, textarea, select, summary, label, img, figure, .msg-tools') || String(getSelection())) return;
    const id = t.closest<HTMLElement>('.msg')?.dataset.id || '';
    setPicked(id && id !== picked ? id : '');
  };
  return <div className="msgs" ref={el => { ui.msgs = el; }} onClick={pick}>
    {cur.from > 0 ? <Btn label={t('chat.msg.showMore', { count: cur.from })} cls="ghost more-btn" onClick={showMore} /> : null}
    {out}
  </div>;
}
