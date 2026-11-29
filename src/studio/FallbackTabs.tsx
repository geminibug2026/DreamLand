// 기능 화면의 기본 탭 (번역 · 삽화 · 에셋 기능 모듈이 등록되지 않았을 때만 늦게 불러온다)
import type { ReactNode } from 'react';
import { Btn } from '../kit';
import * as libIllust from '../lib/illust';
import * as libAssets from '../lib/assets';
import { S, chatConns } from '../lib/core';
import { LForm, textModal, type FormDefs, type Opt } from './parts';
import { t } from '../i18n';

interface StudioSettings { illust: { backend: string } }

export function FallbackStudioTab({ kind, refresh }: { kind: '번역' | '삽화' | '에셋'; refresh: () => void }) {
  const st = S.settings as unknown as StudioSettings, sv = () => S.set({});
  const { NAI_MODELS, PLAN_PROMPT, TRANSLATE_PROMPT } = libIllust, { ASSET_PROMPT } = libAssets;
  const conns: Opt[] = [['', t('studio.connDefault')], ...chatConns().map(c => [c.id, `${c.name}${c.model ? ' · ' + c.model : ''}`] as const)];
  const il = st.illust, nai = il.backend === 'nai', api = il.backend === 'openai' || il.backend === 'gemini', sd = il.backend === 'a1111';
  const card = (defs: FormDefs, ...rest: ReactNode[]) => <div className="card"><LForm obj={st} defs={defs} onChange={sv} />{rest}</div>;

  if (kind === '번역') {
    return card([{ section: t('studio.tab.translate') },
      { k: 'translate.auto', label: t('studio.tr.auto'), type: 'check' }, { k: 'translate.lang', label: t('studio.tr.lang'), half: true },
      { k: 'translate.autoInput', label: t('studio.tr.autoInput'), type: 'check' }, { k: 'translate.inputLang', label: t('studio.tr.inputLang'), half: true },
      { k: 'translate.context', label: t('studio.tr.context'), type: 'num', min: 0, max: 10, half: true }, { k: 'translate.maxTokens', label: t('studio.maxTokens'), type: 'num', half: true },
      { k: 'helpers.translate', label: t('studio.tr.conn'), type: 'select', opts: conns },
      { k: 'translate.prompt', label: t('studio.tr.prompt'), type: 'area', rows: 6, ph: TRANSLATE_PROMPT, hint: t('studio.tr.promptHint') }],
      <p className="hint" key="h">{t('studio.tr.hint')}</p>);
  }
  if (kind === '삽화') {
    return card([{ section: t('studio.tab.illust') },
      { k: 'illust.auto', label: t('studio.il.auto'), type: 'check' },
      { k: 'illust.mode', label: t('studio.il.mode'), type: 'select', opts: [['plan', t('studio.il.modePlan')], ['call', t('studio.il.modeCall')]], half: true }, { k: 'illust.every', label: t('studio.il.every'), type: 'num', min: 1, third: true }, { k: 'illust.maxScenes', label: t('studio.il.maxScenes'), type: 'num', min: 1, max: 6, third: true },
      { k: 'illust.backend', label: t('studio.il.backend'), type: 'select', opts: [['nai', 'NovelAI'], ['openai', t('studio.il.openai')], ['gemini', t('studio.il.gemini')], ['a1111', 'Stable Diffusion WebUI']], half: true, live: true },
      nai && { k: 'illust.naiKey', label: t('studio.il.naiKey'), type: 'password', half: true },
      nai && { k: 'illust.model', label: t('studio.il.model'), type: 'select', opts: NAI_MODELS, half: true },
      nai && { k: 'illust.sampler', label: t('studio.il.sampler'), type: 'select', opts: ['k_euler_ancestral', 'k_euler', 'k_dpmpp_2m', 'k_dpmpp_2m_sde', 'k_dpmpp_sde', 'k_dpmpp_2s_ancestral'], half: true },
      api && { k: 'illust.connId', label: t('studio.il.connId'), type: 'select', opts: [['', t('studio.il.pick')], ...chatConns().map(c => [c.id, c.name] as const)], half: true },
      api && { k: 'illust.imgModel', label: t('studio.il.imgModel'), ph: il.backend === 'gemini' ? 'gemini-3.1-flash-image' : 'gpt-image-1', half: true },
      sd && { k: 'illust.a1111', label: t('studio.il.a1111'), half: true },
      { k: 'illust.width', label: t('studio.il.width'), type: 'num', step: 64, third: true }, { k: 'illust.height', label: t('studio.il.height'), type: 'num', step: 64, third: true },
      (nai || sd) && { k: 'illust.steps', label: t('studio.il.steps'), type: 'num', third: true },
      (nai || sd) && { k: 'illust.scale', label: t('studio.il.scale'), type: 'num', step: 0.5, third: true },
      { k: 'illust.style', label: t('studio.il.style'), ph: 'watercolor, soft lighting …' }, { k: 'illust.direction', label: t('studio.il.direction'), ph: t('studio.il.directionPh') }, { k: 'illust.world', label: t('studio.il.world'), ph: t('studio.il.worldPh') },
      { k: 'illust.playerMode', label: t('studio.il.player'), type: 'select', opts: [['auto', t('studio.il.playerAuto')], ['always', t('studio.il.playerAlways')], ['never', t('studio.il.playerNever')]], half: true }, { k: 'illust.contextMessages', label: t('studio.il.context'), type: 'num', half: true }, { k: 'illust.negative', label: t('studio.il.negative') },
      { k: 'illust.quality', label: t('studio.il.quality'), type: 'check' },
      { k: 'helpers.illust', label: t('studio.il.conn'), type: 'select', opts: conns },
      { k: 'illust.planPrompt', label: t('studio.il.planPrompt'), type: 'area', rows: 5, ph: PLAN_PROMPT.slice(0, 500) + ' …', hint: t('studio.il.planPromptHint') }],
      <div className="row" key="a"><Btn label={t('studio.il.showDefault')} cls="ghost" ic="note" onClick={() => textModal(t('studio.il.defaultTitle'), 'regex-out', PLAN_PROMPT)} /></div>,
      <div className="row" key="b"><Btn label={t('studio.il.refresh')} cls="ghost" ic="refresh" onClick={refresh} /></div>,
      <p className="hint" key="h">{t('studio.il.hint')}</p>);
  }
  return card([{ section: t('studio.as.section') },
    { k: 'assets.inject', label: t('studio.as.inject'), type: 'check' }, { k: 'assets.max', label: t('studio.as.max'), type: 'num', min: 1, max: 6, half: true },
    { k: 'assets.random', label: t('studio.as.random'), type: 'check' },
    { k: 'assets.prompt', label: t('studio.as.prompt'), type: 'area', rows: 5, ph: ASSET_PROMPT, hint: t('studio.as.promptHint') }],
    <p className="hint" key="h">{t('studio.as.hint')}</p>);
}
