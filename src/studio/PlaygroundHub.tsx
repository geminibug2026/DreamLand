// 기능 탭 → 「도구」 허브 (드림랜드 사각 에디토리얼 스타일 · 모노크롬 + 단일 포인트 색)
import { useState } from 'react';
import { Btn, Icon } from '../kit';
import { S } from '../lib/core';
import { go } from '../lib/router';
import { toast } from '../ui';
import { chatApi } from '../chat/actions';
import { getUiStyleStore } from '../lib/uiStyle';
import { getLoreSets } from '../lore/Sets';
import type { Chat } from '../lib/types';
import { t } from '../i18n';

function resolveActiveChat(): Chat | null {
  const cur = chatApi.current?.()?.chat;
  if (cur) return cur;
  if (S.settings.lastChat) {
    const last = S.get('chats', S.settings.lastChat);
    if (last) return last;
  }
  return [...S.chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
}

function branchCountFor(chat: Chat | null): number {
  if (!chat) return 0;
  let root: Chat = chat;
  const seen = new Set<string>([root.id]);
  while (root.parent?.id && !seen.has(root.parent.id)) {
    const p = S.get('chats', root.parent.id);
    if (!p) break;
    root = p; seen.add(root.id);
  }
  const fam = new Set<string>([root.id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of S.chats) {
      if (c.parent?.id && fam.has(c.parent.id) && !fam.has(c.id)) { fam.add(c.id); grew = true; }
    }
  }
  return fam.size;
}

interface HubCardProps {
  ic: string;
  title: string;
  desc: string;
  badge?: string;
  actionLabel: string;
  onAction: () => void;
  extra?: { label: string; onClick: () => void };
}

function HubCard({ ic, title, desc, badge, actionLabel, onAction, extra }: HubCardProps) {
  return <div className="ph-card" onClick={onAction} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAction(); } }}>
    <div className="ph-card-head">
      <span className="ph-ic"><Icon name={ic} size={16} /></span>
      <b>{title}</b>
      {badge ? <span className="ph-badge">{badge}</span> : null}
    </div>
    <p className="ph-desc">{desc}</p>
    <div className="ph-foot" onClick={e => e.stopPropagation()}>
      <Btn label={actionLabel} ic="right" cls="ghost" onClick={onAction} />
      {extra ? <Btn label={extra.label} cls="ghost" onClick={extra.onClick} /> : null}
    </div>
  </div>;
}

export function PlaygroundHub() {
  const [, bump] = useState(0);
  const refresh = () => bump(n => n + 1);
  const chat = resolveActiveChat();
  const mainChar = chat ? S.get('chars', chat.charIds[0]) : S.chars[0];

  const branchN = branchCountFor(chat);
  const pinN = Array.isArray((chat as unknown as { locPins?: unknown[] } | null)?.locPins) ? ((chat as unknown as { locPins?: unknown[] }).locPins!.length) : 0;
  const uiStore = getUiStyleStore();
  const loreSets = getLoreSets();
  const greetCount = mainChar ? [mainChar.firstMes, ...(mainChar.altGreetings || [])].filter(g => g && g.trim()).length : 0;

  const needChat = (fn: (c: Chat) => void) => {
    if (!chat) return toast(t('hub.needChat'), 'err');
    fn(chat);
  };

  const openGreetings = async () => {
    if (!mainChar) return toast(t('hub.needChar'), 'err');
    const all = [mainChar.firstMes, ...(mainChar.altGreetings || [])].filter((x): x is string => !!x?.trim());
    if (!all.length) return toast(t('hub.noGreetings'), 'err');
    const { openGreetingPicker } = await import('../chat/GreetingPicker');
    const picked = await openGreetingPicker(t('greetingPicker.titleGreeting'), all.map((text, index) => ({ index, text })), 0);
    if (picked !== null) {
      const { startChat } = await import('../chat/start');
      await startChat([mainChar.id], { greetingIndex: picked });
    }
  };

  const openAlts = async () => {
    needChat(async c => {
      const { openFieldAltPicker } = await import('../editors/CardExtras');
      openFieldAltPicker(c, refresh);
    });
  };

  return <div className="ph-wrap">
    {chat ? <div className="ph-ctx">
      <Icon name="chat" size={15} />
      <span>{t('hub.activeChat', { name: chatApi.roomName(chat) })}</span>
      <button type="button" className="btn ghost" onClick={() => go('chat', chat.id)}>{t('hub.goChat')}</button>
    </div> : null}

    <section className="ph-sec">
      <header className="ph-sec-h"><h3>{t('hub.sec.chat')}</h3><small>{t('hub.sec.chatDesc')}</small></header>
      <div className="ph-grid">
        <HubCard ic="branch" title={t('branchGraph.title')} desc={t('branchGraph.menuHint')} badge={branchN ? t('branchGraph.count', { n: branchN }) : undefined}
          actionLabel={t('hub.open')} onAction={() => needChat(c => { void import('../extras/BranchGraph').then(m => m.openBranchGraph(c)); })} />
        <HubCard ic="image" title={t('locPins.title')} desc={t('locPins.hint')} badge={pinN ? t('hub.pinsBadge', { n: pinN }) : undefined}
          actionLabel={t('hub.manage')} onAction={() => needChat(c => { void import('../extras/LocPins').then(m => m.openLocPins(c, refresh)); })} />
        <HubCard ic="note" title={t('greetingPicker.titleGreeting')} desc={t('hub.greetingDesc')} badge={greetCount ? t('greetingPicker.countHint', { n: greetCount }) : undefined}
          actionLabel={t('hub.pickStart')} onAction={() => void openGreetings()} />
      </div>
    </section>

    <section className="ph-sec">
      <header className="ph-sec-h"><h3>{t('hub.sec.custom')}</h3><small>{t('hub.sec.customDesc')}</small></header>
      <div className="ph-grid">
        <HubCard ic="sliders" title={t('uiEditor.title')} desc={t('hub.uiEditorDesc')} badge={uiStore.rules.length || uiStore.presets.length ? t('hub.uiBadge', { r: uiStore.rules.length, p: uiStore.presets.length }) : undefined}
          actionLabel={t('hub.launch')} onAction={() => { void import('../extras/UiEditor').then(m => m.openUiEditor()); }} />
        <HubCard ic="book" title={t('loreSets.title')} desc={t('hub.loreSetsDesc')} badge={loreSets.length ? t('hub.setsBadge', { n: loreSets.length }) : undefined}
          actionLabel={t('hub.manage')} onAction={() => { void import('../lore/Sets').then(m => m.openLoreSets(chat, refresh)); }} />
        <HubCard ic="user" title={t('hub.cardExtrasTitle')} desc={t('hub.cardExtrasDesc')} badge={t('hub.cardExtrasBadge')}
          actionLabel={t('cardExtras.altSwitchBtn')} onAction={() => void openAlts()}
          extra={{ label: t('hub.goChars'), onClick: () => go('home') }} />
      </div>
    </section>

    <div className="ph-tip">
      <Icon name="check" size={14} />
      <span>{t('hub.autoTip')}</span>
    </div>
  </div>;
}
