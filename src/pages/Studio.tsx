// 기능: 번역 · 삽화 · 에셋 · 보조 연결 설정 + 기능 모듈이 꽂은 탭
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as libHooks from '../lib/hooks';
import { on } from '../lib/core';
import { Host, PageHead } from '../studio/parts';
import { lazyComp } from '../lib/lazy';
import { t } from '../i18n';

const JobsTable = lazyComp(() => import('../reach/jobs').then(m => m.JobsTable));
const FallbackStudioTab = lazyComp(() => import('../studio/FallbackTabs').then(m => m.FallbackStudioTab));

// 화면을 떠났다 돌아와도 남는 탭
let tab = '번역';
const TAB_ORDER = ['번역', '장기기억', '삽화', '에셋', '보조 연결', '일정', '표정', '벡터 검색'];   // 자주 여는 장기기억은 번역 바로 뒤

export const page = { name: 'studio', Component: Studio };

/** 기능 화면을 열기 직전(또는 누르기 시작할 때): 지금 열릴 탭의 코드만 먼저 받는다 (모든 탭을 한꺼번에 받아 연결을 막지 않게) */
export function preloadStudioTab(name = tab): Promise<unknown> | void {
  if (name === '보조 연결') return JobsTable.preload();
  const ext = libHooks.X.studio.find(x => x.title === name);
  if (ext?.preload) return ext.preload();
}

/** 탭 제목은 식별자(한국어, 확장이 같은 제목으로 기본 탭을 대신함). 화면에는 아는 제목이면 번역해서 */
const TAB_KEYS: Record<string, string> = { '번역': 'studio.tab.translate', '삽화': 'studio.tab.illust', '에셋': 'studio.tab.assets', '보조 연결': 'studio.tab.helpers', '일정': 'studio.tab.schedule', '표정': 'studio.tab.expressions', '벡터 검색': 'studio.tab.vectors', '장기기억': 'studio.tab.memoria', '읽어 주기': 'studio.tab.tts' };
const tabLabel = (title: string) => TAB_KEYS[title] ? t(TAB_KEYS[title]) : title;

/** 기능 모듈이 등록한 탭: 옛 코드가 만든 DOM 을 그대로 끼운다 */
function ExtTab({ render }: { render: () => Node }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const node = useMemo(() => render(), []);
  return <Host node={node} />;
}

/**
 * 탭 하나의 자리. 한 번 그린 탭은 이 화면을 떠날 때까지 남겨 두고 숨겼다 보였다만 한다 (다시 열 때 처음부터 다시 그리지 않게).
 * warm: 미리 그리는 중 — 보이지 않게 실제 폭으로 한두 프레임 둔다 (그릴 때 크기를 재는 부품이 0 을 재지 않게), 그 뒤 숨김
 */
type Mode = 'shown' | 'kept' | 'warm';
const Pane = memo(function Pane({ mode, make }: { mode: Mode; make: () => ReactNode }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const body = useMemo(make, []);
  return mode === 'shown' ? <div style={{ display: 'contents' }}>{body}</div> : <div className={mode === 'warm' ? 'st-warm' : undefined} hidden={mode === 'kept'} inert aria-hidden="true">{body}</div>;
}, (a, b) => a.mode === b.mode);

const idle = (f: () => void) => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 2500 }); else setTimeout(f, 180); };

function Studio() {
  const [, bump] = useState(0), re = () => bump(x => x + 1);
  // 탭마다: 몇 번째로 새로 그렸나(n) · 미리 그리는 중인가 · 마지막으로 보인 뒤의 설정 판(ver)
  const panes = useRef(new Map<string, { n: number; warm: boolean; ver: number }>()).current, ver = useRef(0);
  /** 탭을 연다. again: 같은 탭을 다시 누름(새로 그리기). 숨어 있는 동안 설정이 바뀐 탭도 새로 그린다 (다른 탭에서 같은 설정을 고쳤을 수 있다) */
  const show = (n: string, again = false) => {
    const p = panes.get(n);
    if (!p) panes.set(n, { n: 0, warm: false, ver: ver.current });
    else { if (again || p.ver !== ver.current) { p.n++; p.ver = ver.current; } p.warm = false; }
    tab = n; re();
  };

  const views: Record<string, () => ReactNode> = {
    '번역': () => <FallbackStudioTab kind="번역" refresh={() => show(tab, true)} />,
    '삽화': () => <FallbackStudioTab kind="삽화" refresh={() => show(tab, true)} />,
    '에셋': () => <FallbackStudioTab kind="에셋" refresh={() => show(tab, true)} />,
    // 일(작업 키) → 연결 · 모델 표. 작업 키 목록은 src/reach/jobs.tsx 의 JOBS 한 곳에서 나온다
    '보조 연결': () => <JobsTable />,
  };
  // 기능 모듈이 등록한 탭이 같은 이름의 기본 탭을 대신한다
  for (const x of libHooks.X.studio) views[x.title] = () => <ExtTab render={() => x.render()} />;
  // 탭 순서는 옛 판과 같게 (기능이 등록되는 순서가 달라져도). 여기에 없는 탭은 등록된 순서대로 뒤에 온다
  const rank = (k: string) => { const i = TAB_ORDER.indexOf(k); return i < 0 ? TAB_ORDER.length : i; };
  const names = Object.keys(views).map((k, i) => [k, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
  if (!views[tab]) tab = names[0];
  if (!panes.has(tab)) panes.set(tab, { n: 0, warm: false, ver: ver.current });

  useEffect(() => {
    // 보이는 탭에서 고친 설정은 그 탭에는 이미 반영돼 있다. 숨은 탭만 다음에 열 때 새로 그린다
    const off = on('settings', () => { ver.current++; const a = panes.get(tab); if (a && !a.warm) a.ver = ver.current; });
    // 지금 열린 탭부터 먼저 받고, 나머지 탭 코드는 한가할 때 하나씩 차례로 받는다 (한꺼번에 10개를 쏘아 Termux HTTP/1.1 연결을 막지 않게)
    let alive = true;
    const queue = libHooks.X.studio.filter(x => x.title !== tab && x.owner !== 'memoria' && x.preload).map(x => x.preload!);
    const step = () => {
      if (!alive || !queue.length) return;
      const fn = queue.shift()!;
      idle(() => { if (!alive) return; void Promise.resolve(fn()).catch(() => { }).finally(step); });
    };
    void Promise.resolve(preloadStudioTab(tab)).catch(() => { }).finally(() => { if (alive) idle(step); });
    return () => { alive = false; off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <section className="pagebox st-page"><PageHead eyebrow="features" title={t('studio.title')} />
    <div className="tabs">{names.map(n => <button key={n} data-tab={n} className={'tab' + (n === tab ? ' on' : '')} onPointerDown={() => void preloadStudioTab(n)} onMouseEnter={() => void preloadStudioTab(n)} onClick={() => { if (n !== tab) show(n); }}>{tabLabel(n)}</button>)}</div>
    {names.filter(n => panes.has(n)).map(n => { const p = panes.get(n)!; return <Pane key={n + ':' + p.n} mode={n === tab ? 'shown' : p.warm ? 'warm' : 'kept'} make={views[n]} />; })}
  </section>;
}
