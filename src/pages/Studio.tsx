// 기능: 번역 · 삽화 · 에셋 · 보조 연결 설정 + 기능 모듈이 꽂은 탭
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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

const idle = (f: () => void) => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 600 }); else setTimeout(f, 80); };

function Studio() {
  const [, bump] = useState(0), re = () => bump(x => x + 1);
  // 탭마다: 몇 번째로 새로 그렸나(n) · 미리 그리는 중인가 · 마지막으로 보인 뒤의 공유 설정 판(ver)
  const panes = useRef(new Map<string, { n: number; warm: boolean; ver: number }>()).current, ver = useRef(0);

  /** 탭을 연다. 이미 그려 둔 탭은 숨김만 바꿔 즉시 보여 주고, 처음 여는 탭은 한 프레임 안에 바로 그린다 */
  const show = (n: string, again = false) => {
    const p = panes.get(n);
    if (!p) panes.set(n, { n: 0, warm: false, ver: ver.current });
    else { if (again || (CROSS_TAB_REFRESH.has(n) && p.ver !== ver.current)) { p.n++; p.ver = ver.current; } p.warm = false; }
    tab = n; try { localStorage.setItem(TAB_KEY, n); } catch { /* 무시 */ }
    re();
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
  if (!views[tab]) tab = names[0];
  if (!panes.has(tab)) panes.set(tab, { n: 0, warm: false, ver: ver.current });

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
    // 기능 화면에 들어오면 자주 쓰는 탭(삽화 · 장기기억 · 에셋 · 표정 등)의 코드를 짧게 나누어 차례로 미리 받아 둔다 (한꺼번에 10개를 터뜨리지도 않고, 휴대폰에서 누르기 전에 준비되게)
    let alive = true, tm = 0;
    void Promise.resolve(preloadStudioTab(tab)).catch(() => { });
    const priority = ['삽화', '장기기억', '에셋', '표정', ...TAB_ORDER];
    const seen = new Set([tab]);
    const queue: ((typeof libHooks.X.studio)[number])[] = [];
    for (const n of priority) {
      if (seen.has(n)) continue;
      seen.add(n);
      const x = libHooks.X.studio.find(s => s.title === n);
      if (x?.preload) queue.push(x);
    }
    for (const x of libHooks.X.studio) if (x.preload && !seen.has(x.title)) { seen.add(x.title); queue.push(x); }
    const step = () => {
      if (!alive || !queue.length) return;
      idle(() => {
        if (!alive) return;
        const next = queue.shift();
        if (!next) return;
        Promise.resolve(next.preload?.()).catch(() => { }).finally(() => { if (alive && queue.length) tm = window.setTimeout(step, 90); });
      });
    };
    tm = window.setTimeout(step, 120);
    return () => { alive = false; clearTimeout(tm); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <section className="pagebox st-page"><PageHead eyebrow="features" title={t('studio.title')} />
    <div className="tabs">{names.map(n => <button key={n} data-tab={n} className={'tab' + (n === tab ? ' on' : '')} onPointerEnter={() => void preloadStudioTab(n)} onPointerDown={() => void preloadStudioTab(n)} onClick={() => { if (n !== tab) show(n); }}>{tabLabel(n)}</button>)}</div>
    {names.filter(n => panes.has(n)).map(n => { const p = panes.get(n)!; return <Pane key={n + ':' + p.n} mode={n === tab ? 'shown' : p.warm ? 'warm' : 'kept'} make={views[n]} />; })}
  </section>;
}
