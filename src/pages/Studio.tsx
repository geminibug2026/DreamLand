// 기능: 번역 · 삽화 · 에셋 · 보조 연결 설정 + 기능 모듈이 꽂은 탭
import { memo, startTransition, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as libHooks from '../lib/hooks';
import { on } from '../lib/core';
import { Host, PageHead } from '../studio/parts';
import { JobsTable } from '../reach/jobs';
import { PlaygroundHub } from '../studio/PlaygroundHub';
import { lazyComp } from '../lib/lazy';
import { t } from '../i18n';

const FallbackStudioTab = lazyComp(() => import('../studio/FallbackTabs').then(m => m.FallbackStudioTab));

// 화면을 떠났다 돌아오거나 새로고침해도 마지막으로 보던 탭을 유지한다 (덮개와 같은 탭이 열리게)
const TAB_KEY = 'dl-studio-tab';
let tab = (() => { try { return localStorage.getItem(TAB_KEY) || '번역'; } catch { return '번역'; } })();
const TAB_ORDER = ['번역', '장기기억', '도구', '삽화', '에셋', '보조 연결', '일정', '표정', '벡터 검색'];   // 자주 여는 장기기억 · 도구를 앞쪽에 배치
/** 다른 탭에서 공유 연결(helpers · activeConn)을 고쳤을 때만 다시 그릴 탭들 — 나머지 무거운 탭(장기기억 · 삽화 · 에셋 · 표정 · 도구)은 제 이벤트를 스스로 듣는다 */
const CROSS_TAB_REFRESH = new Set(['번역', '보조 연결']);
const SHARED_SETTING_KEYS = new Set(['helpers', 'helperModel', 'activeConn', 'activePreset', 'activePersona']);

export const page = { name: 'studio', Component: Studio };

/** 기능 화면을 열기 직전 · 탭 위에 손을 올릴 때: 그 탭의 코드만 미리 받는다 */
export function preloadStudioTab(name = tab): Promise<unknown> | void {
  const ext = libHooks.X.studio.find(x => x.title === name);
  if (ext) return ext.preload?.();
  return ['번역', '삽화', '에셋'].includes(name) ? FallbackStudioTab.preload() : undefined;
}

/** 탭 제목은 식별자(한국어, 확장이 같은 제목으로 기본 탭을 대신함). 화면에는 아는 제목이면 번역해서 */
const TAB_KEYS: Record<string, string> = { '번역': 'studio.tab.translate', '도구': 'studio.tab.tools', '삽화': 'studio.tab.illust', '에셋': 'studio.tab.assets', '보조 연결': 'studio.tab.helpers', '일정': 'studio.tab.schedule', '표정': 'studio.tab.expressions', '벡터 검색': 'studio.tab.vectors', '장기기억': 'studio.tab.memoria', '읽어 주기': 'studio.tab.tts' };
const tabLabel = (title: string) => TAB_KEYS[title] ? t(TAB_KEYS[title]) : title;

/** 기능 모듈이 등록한 탭: 옛 코드가 만든 DOM 을 그대로 끼운다 */
function ExtTab({ render }: { render: () => Node }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const node = useMemo(() => render(), []);
  return <Host node={node} />;
}

/**
 * 탭 하나의 자리. 한 번 그린 탭은 숨겼다 보였다만 한다 (display: contents 대신 고정 .st-pane 래퍼를 써서 전환 시 레이아웃 트리 전면 재조립을 피한다).
 */
type Mode = 'shown' | 'kept' | 'warm';
const Pane = memo(function Pane({ mode, make }: { mode: Mode; make: () => ReactNode }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const body = useMemo(make, []);
  return <div className={mode === 'warm' ? 'st-pane st-warm' : 'st-pane'} hidden={mode === 'kept'} inert={mode !== 'shown' || undefined} aria-hidden={mode !== 'shown' || undefined}>{body}</div>;
}, (a, b) => a.mode === b.mode);

const idle = (f: () => void) => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 2500 }); else setTimeout(f, 220); };

function Studio() {
  const [, bump] = useState(0), re = () => bump(x => x + 1);
  // 탭마다: 몇 번째로 새로 그렸나(n) · 미리 그리는 중인가 · 마지막으로 보인 뒤의 공유 설정 판(ver)
  const panes = useRef(new Map<string, { n: number; warm: boolean; ver: number }>()).current, ver = useRef(0);
  // activeTab(눌린 버튼 표시)과 shownTab(실제 마운트된 본문)을 분리해, 처음 여는 무거운 탭에서도 버튼이 0ms 로 먼저 반응하게 한다
  const [activeTab, setActiveTab] = useState(tab);
  const [shownTab, setShownTab] = useState(tab);
  const rafRef = useRef(0);

  /** 탭을 연다. 이미 그려 둔 탭은 즉시 전환하고, 처음 여는 탭은 버튼 표시를 먼저 그린 뒤 다음 프레임에 마운트한다 */
  const show = (n: string, again = false) => {
    cancelAnimationFrame(rafRef.current);
    const p = panes.get(n);
    const needFresh = !p || again || (CROSS_TAB_REFRESH.has(n) && p.ver !== ver.current);
    tab = n; try { localStorage.setItem(TAB_KEY, n); } catch { /* 무시 */ }
    setActiveTab(n);
    if (!needFresh) {
      p!.warm = false;
      setShownTab(n);
      return;
    }
    void preloadStudioTab(n);
    const commit = () => {
      const curP = panes.get(n);
      if (!curP) panes.set(n, { n: 0, warm: false, ver: ver.current });
      else { curP.n++; curP.ver = ver.current; curP.warm = false; }
      startTransition(() => { setShownTab(n); re(); });
    };
    if (again) commit();
    else rafRef.current = requestAnimationFrame(commit);
  };

  const views: Record<string, () => ReactNode> = {
    '번역': () => <FallbackStudioTab kind="번역" refresh={() => show(tab, true)} />,
    '도구': () => <PlaygroundHub />,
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
  const safeActive = views[activeTab] ? activeTab : names[0];
  const safeShown = views[shownTab] ? shownTab : safeActive;
  if (!views[tab]) tab = safeActive;
  if (!panes.has(safeShown)) panes.set(safeShown, { n: 0, warm: false, ver: ver.current });

  useEffect(() => {
    // 공유 연결 · 모델 설정이 바뀐 경우에만 교차 탭 판을 올린다 (개별 탭 내부 저장 · lastPage 등으로 모든 숨은 탭을 파괴하지 않는다)
    const off = on('settings', p => {
      if (p && typeof p === 'object') {
        const ks = Object.keys(p as Record<string, unknown>);
        if (ks.length > 0 && !ks.some(k => SHARED_SETTING_KEYS.has(k))) return;
      }
      ver.current++;
      const a = panes.get(tab); if (a && !a.warm) a.ver = ver.current;
    });
    // 기능 화면 진입 시 10개 탭을 한꺼번에 import() 해 메인 스레드를 얼리지 않고, 한가할 때 하나씩 천천히 받아 둔다
    let alive = true, touched = 0, tm = 0;
    const onTouch = () => { touched = performance.now(); };
    addEventListener('pointerdown', onTouch, { capture: true, passive: true });
    void Promise.resolve(preloadStudioTab(tab)).catch(() => { });
    const queue = TAB_ORDER.filter(n => n !== tab).map(n => libHooks.X.studio.find(x => x.title === n)).filter((x): x is (typeof libHooks.X.studio)[number] => !!x?.preload);
    const step = () => {
      if (!alive || !queue.length) return;
      idle(() => {
        if (!alive) return;
        if (performance.now() - touched < 1200) { tm = window.setTimeout(step, 1200); return; }
        const next = queue.shift();
        if (!next) return;
        Promise.resolve(next.preload?.()).catch(() => { }).finally(() => { if (alive && queue.length) tm = window.setTimeout(step, 500); });
      });
    };
    tm = window.setTimeout(step, 1400);
    return () => { alive = false; cancelAnimationFrame(rafRef.current); clearTimeout(tm); removeEventListener('pointerdown', onTouch, true); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <section className="pagebox st-page"><PageHead eyebrow="features" title={t('studio.title')} />
    <div className="tabs">{names.map(n => <button key={n} data-tab={n} className={'tab' + (n === safeActive ? ' on' : '')} onPointerEnter={() => void preloadStudioTab(n)} onPointerDown={() => void preloadStudioTab(n)} onClick={() => { if (n !== safeActive) show(n); }}>{tabLabel(n)}</button>)}</div>
    {names.filter(n => panes.has(n)).map(n => { const p = panes.get(n)!; return <Pane key={n + ':' + p.n} mode={n === safeShown ? 'shown' : p.warm ? 'warm' : 'kept'} make={views[n]} />; })}
  </section>;
}
