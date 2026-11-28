// 장면 패널 "지금 표정"의 내용 (features/expressions.tsx 가 그 자리에 단다). 패널을 처음 열 때 받는다
import { useEffect, useState } from 'react';
import { Btn } from '../kit';
import type { ChatX, Msg } from '../addons/types';
import { Check, Select, useRedraw, type Opt } from '../addons/parts';
import { MODES, Sprites, cfg, currentOf, fullName, lastReply, setExpr, toggleStanding, universe } from './store';
import { openPicker } from './Picker';
import { S } from '../lib/core';
import { go } from '../lib/router';
import { toast } from '../ui';
import { t } from '../i18n';

function openStudioTab() { go('studio'); const t = [...document.querySelectorAll<HTMLElement>('#page .tabs .tab')].find(b => b.dataset.tab === '표정'); if (t && !t.classList.contains('on')) t.click(); }

/** 장면 패널: 지금 표정 (초상 영역이 없는 좁은 화면에서도 보고 바꿀 수 있게) */
export function ExprPanel({ chat, msgs }: { chat: ChatX; msgs: Msg[] }) {
  const draw = useRedraw(), c = cfg();
  const chars = chat.charIds.map(id => S.get('chars', id)).filter(x => !!x);
  const [ready, setReady] = useState(() => chars.every(ch => Sprites.has(ch.id)));
  useEffect(() => {
    if (ready) return; let alive = true;
    Sprites.load(chars.map(ch => ch.id)).then(() => { if (alive) setReady(true); }).catch(() => { });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!ready) return <p className="dim">{t('expressions.panel.loading')}</p>;
  const withSet = chars.filter(ch => Sprites.list(ch.id).length);
  if (!withSet.length) return <><p className="dim">{t('expressions.panel.empty')}</p><Btn label={t('expressions.panel.upload')} ic="upload" cls="ghost" onClick={openStudioTab} /></>;
  const mode = MODES().find(x => x[0] === c.mode);
  return <>
    {withSet.map(ch => {
      const st = currentOf(chat, msgs, ch.id), m = lastReply(msgs, chat, ch.id), have = Sprites.labels(ch.id);
      const opts: Opt[] = [['', t('expressions.fallbackName')], ...universe(ch.id).filter(l => have.includes(l) || l === st.label).map(l => [l, fullName(l)] as const)];
      return <div key={ch.id} className="exs-panel-row">
        <button type="button" className="exs-panel-pic" title={t('expressions.panel.pick')} onClick={() => m ? void openPicker(m, chat) : toast(t('expressions.noReply'))}>{st.sprite ? <img src={st.sprite.data} alt="" /> : <span>{ch.name.slice(0, 1)}</span>}</button>
        <div className="exs-panel-text"><b>{ch.name}</b>
          <Select title={t('expressions.panel.lastExpr')} disabled={!m} value={m ? (m.swipes[m.sw]?.expr || '') : ''} opts={opts} onChange={async v => { if (m) { await setExpr(chat, m, v); draw(); } }} /></div>
      </div>;
    })}
    <Check label={t('expressions.standing.on')} on={c.standing} onChange={v => { toggleStanding(v); draw(); }} />
    <small className="hint">{t('expressions.panel.modeLine', { mode: mode?.[1] || t('expressions.mode.off'), cost: mode?.[3] || t('expressions.mode.noCall') })}</small>
    <Btn label={t('expressions.panel.settings')} ic="sliders" cls="ghost" onClick={openStudioTab} />
  </>;
}
