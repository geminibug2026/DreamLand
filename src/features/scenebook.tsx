// ── Dreamland 삽화 (씬북): 등록(X.studio / X.actions / X.panels / X.commands / X.composer)과 이벤트 ──
// 엔진은 옛 illust.js. 화면은 src/scenebook/ 이 맡는다 (옛 js/f-scenebook.js 를 대신한다)
import { make, mountNode } from '../scenebook/base';
import { Frames } from '../scenebook/frames';
import { lazyComp } from '../lib/lazy';
// 삽화 작업실 · 패널은 처음 열 때 받는다 (메시지 속 삽화를 그리는 일은 위의 decorate 가 한다)
const Studio = lazyComp(() => import('../scenebook/Studio').then(m => m.Studio));
const Panel = lazyComp(() => import('../scenebook/Studio').then(m => m.Panel));
const openStudio = (tab?: string) => void import('../scenebook/Studio').then(m => m.openStudio(tab));
import { schedule } from '../scenebook/decorate';
import { flow } from '../scenebook/live';
import type { Msg } from '../scenebook/types';
// 수동 생성 창 · 장면 편집기는 처음 누를 때 받는다 (켤 때 싣지 않게)
const work = () => import('../scenebook/work'), slot = () => import('../scenebook/slot');

import { toast } from '../ui';
import { X } from '../lib/hooks';
import { chatApi } from '../chat/actions';
import * as C from '../lib/core';
import { cur, guard } from '../scenebook/util';
import { Illust } from '../scenebook/illust';
import { t, tn } from '../i18n';
import { cssHref } from '../lib/cssv';

const OWNER = 'scenebook';
const TAB_WORDS: Record<string, string> = { 갤러리: 'gallery', 작업: 'queue', 인물: 'cast', 참조: 'refs', 생성: 'gen', gallery: 'gallery', queue: 'queue' };

function setup() {
  if (!document.querySelector('link[data-sb]')) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = cssHref('f-scenebook.css'); link.dataset.sb = '1'; document.head.append(link); }
  const x = X, { on, now } = C;

  // ════════ 등록 ════════ (옛 모듈이 남긴 것이 있으면 걷어 내고 한 번만)
  x.studio = x.studio.filter(t => t.owner !== OWNER); x.actions = x.actions.filter(a => a.owner !== OWNER); x.composer = x.composer.filter(a => a.owner !== OWNER); x.panels = x.panels.filter(p => p.owner !== OWNER);
  x.studio.push({ owner: OWNER, get title() { return t('scenebook.illust'); }, preload: () => Studio.preload(), render: () => mountNode(make('div', 'card sb-studio'), <Studio />) });
  x.actions.push(
    // 수동 생성: 저장된 장면 · AI 가 장면 쓰기 · 직접 쓰기 + 화면 비율을 한 창에서 고른다 (예전의 "자동으로 그리기" · "장면 분석"을 모았다)
    { owner: OWNER, id: 'sb-manual', get label() { return t('scenebook.manualDlg.title'); }, icon: 'image', run: guard(async (m: Msg) => (await slot()).manualDialog(m)) },
    { owner: OWNER, id: 'sb-compose', get label() { return t('scenebook.compose'); }, icon: 'sliders', run: guard(async (m: Msg) => (await work()).compose(m)) });
  x.composer.push({ owner: OWNER, id: 'sb-studio', get label() { return t('scenebook.action.studio'); }, icon: 'image', run: () => openStudio() });
  for (const name of ['/scenebook', '/삽화']) x.commands.set(name, { owner: OWNER, get help() { return t('scenebook.cmd.help'); }, run: arg => openStudio(TAB_WORDS[String(arg || '').trim()]) });
  x.panels.push({ owner: OWNER, id: 'scenebook', get title() { return t('scenebook.illust'); }, icon: 'image', render: () => mountNode(make('div', 'col sb-panel'), <Panel />) });

  // ════════ 이벤트 ════════
  const shown = () => !!cur().chat && !!document.querySelector('.illusts[data-sb]');
  on('illust:jobs', schedule);
  on('illust:draft', schedule);
  on('chat:open', () => { Illust.cfg(); schedule(); });
  void Frames.load().then(() => { const f = Illust.cfg(); if ([f.frame, f.frameWide].some(v => String(v || '').startsWith('image:')) && shown()) chatApi.redraw(); });   // 가져온 액자 그림은 읽은 뒤에 씌운다
  let lookSig = '';
  on('settings', p => {   // 표시 설정이 바뀌면 열려 있는 대화의 삽화를 다시 그린다
    if (!(p as { illust?: unknown } | undefined)?.illust) return; const c = Illust.cfg(), sig = [c.placement, c.displayWidth, c.compact, c.captions, c.frame, c.frameWide, c.frameInk, c.imageTools, Frames.list().length].join('|'), changed = lookSig && sig !== lookSig; lookSig = sig;
    if (changed && shown()) chatApi.redraw();
    schedule();   // 그림 위 도구 보이기 같은 표시 설정은 대화 화면이 바뀌지 않아도 바로 적용한다
  });
  on('message:received', data => {
    const d = data as { msg?: Msg; chat?: { id?: string } } | undefined, msg = d?.msg, plan = Illust.takePlan(), c = Illust.cfg(), sw = msg?.swipes?.[msg.sw];
    if (plan && sw && (plan.found || (plan.asked && c.auto))) {
      const queued = Illust.queue().some(j => j.sw === sw && j.state !== 'cancelled');
      sw.illustPlan = !plan.found ? { status: 'missing', error: t('scenebook.plan.missing'), ts: now() }
        : plan.error ? { status: 'failed', raw: plan.raw, error: plan.error, ts: now() }
          : { status: queued ? 'queued' : sw.illustDraft?.length ? 'ready' : 'failed', raw: plan.raw, repairs: plan.repairs, warnings: plan.warnings, ts: now() };
      if (sw.illustPlan.status === 'missing' || plan.error) toast(t('scenebook.plan.missingToast', { error: sw.illustPlan.error }));
      else if (sw.illustPlan.status === 'ready') toast(tn('scenebook.plan.draftSaved', sw.illustDraft?.length ?? 0));
      flow.note = sw.illustPlan.error || ({ queued: t('scenebook.plan.queued'), ready: tn('scenebook.plan.ready', sw.illustDraft?.length || 0) } as Record<string, string>)[sw.illustPlan.status || ''] || flow.note;
      // 답변이 속한 방이 열려 있을 때만 여기서 저장한다. 다른 방의 답변은 생성 쪽이 이 알림 바로 뒤에 그 방에 저장한다
      if (!d?.chat || cur().chat?.id === d.chat.id) void chatApi.save();
    }
    schedule();
  });
  // 대화 메시지 쪽이 바뀔 때만 꾸민다 (입력창 · 알림 · 다른 화면의 변화에는 깨지 않는다)
  // 받는 중인 글이 바뀌는 것은 보지 않는다 (다 받으면 다시 그려질 때 본다)
  const inChat = (r: MutationRecord) => { const t = r.target as Element; if (t.closest?.('.msg.streaming')) return false; if (t.closest?.('.msgs')) return true; for (const n of r.addedNodes) if (n instanceof Element && (n.matches('.msgs, article.msg') || n.querySelector('.msgs, article.msg'))) return true; return false; };
  new MutationObserver(recs => { if (recs.some(inChat)) schedule(); }).observe(document.getElementById('page') || document.body, { childList: true, subtree: true });
}

export const feature = { name: 'scenebook', setup };
