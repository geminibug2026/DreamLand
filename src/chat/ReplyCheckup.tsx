// 제로 코스트 답장 점검 띠 — LLM 호출 없이 잘림 · 차단 · 오류를 진단하고 1클릭 복구를 제공한다
import { Icon } from '../kit';
import { toast } from '../ui';
import { S } from '../lib/core';
import { go } from '../lib/router';
import { generate } from './actions';
import { cur } from './store';
import type { Msg, Swipe } from './types';
import { t } from '../i18n';

const BLOCK_RE = /safety|content_filter|recitation|prohibited|block|policy/i;
const LEN_RE = /length|max_tokens/i;

export function needsCheckup(s: Swipe | undefined): boolean {
  if (!s) return false;
  const cut = String((s as { cut?: string }).cut || '');
  const fin = String(s.finishReason || '');
  return cut === 'length' || cut === 'error' || LEN_RE.test(fin) || BLOCK_RE.test(fin);
}

export function ReplyCheckup({ m, s }: { m: Msg; s: Swipe }) {
  if (!needsCheckup(s)) return null;
  const chat = cur.chat;
  const preset = S.presetFor(chat);
  const cut = String((s as { cut?: string }).cut || '');
  const fin = String(s.finishReason || '');
  const isBlocked = BLOCK_RE.test(fin);
  const isLen = cut === 'length' || LEN_RE.test(fin);
  const maxTok = Number(preset?.params?.maxTokens || 2048);
  const outTok = s.use?.out || 0;
  const inTok = s.use?.in || 0;

  const title = isBlocked
    ? t('checkup.blockedTitle')
    : isLen
      ? t('checkup.lengthTitle')
      : t('checkup.errorTitle');
  const desc = isBlocked
    ? t('checkup.blockedDesc', { reason: fin })
    : isLen
      ? t('checkup.lengthDesc', { max: maxTok.toLocaleString() })
      : t('checkup.errorDesc');

  const bumpMaxTokens = async () => {
    if (!preset) return;
    const next = Math.min(32768, Math.round((maxTok + 512) / 64) * 64);
    preset.params.maxTokens = next;
    await S.save('presets', preset, true);
    toast(t('checkup.raised', { n: next.toLocaleString() }), 'ok');
    void generate('continue');
  };

  void m;
  return <div className={`rc-strip${isBlocked ? ' warn' : ''}`} role="status">
    <div className="rc-head">
      <Icon name={isBlocked ? 'warn' : 'sparkle'} size={15} />
      <div className="rc-text">
        <b>{title}</b>
        <small>{desc}{inTok || outTok ? ` · ${t('checkup.usage', { in: inTok.toLocaleString(), out: outTok.toLocaleString() })}` : ''}</small>
      </div>
    </div>
    <div className="rc-acts">
      {!isBlocked ? <button type="button" className="btn ghost" onClick={() => void generate('continue')}><Icon name="play" size={13} /><span>{t('chat.msg.continue')}</span></button> : null}
      {isLen ? <button type="button" className="btn ghost" onClick={() => void bumpMaxTokens()}><Icon name="plus" size={13} /><span>{t('checkup.raiseBtn')}</span></button> : null}
      <button type="button" className="btn ghost" onClick={() => void generate('regen')}><Icon name="refresh" size={13} /><span>{t('checkup.regenBtn')}</span></button>
      <button type="button" className="btn ghost" onClick={() => go('presets')}><Icon name="sliders" size={13} /><span>{t('checkup.presetBtn')}</span></button>
    </div>
  </div>;
}
