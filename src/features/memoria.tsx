// 장기기억: 켤 때는 자리만 잡는다. 진짜 기능(화면 · 엔진 — 수백 KB, src/memoria/feature.tsx)은 첫 화면을 그린 뒤 바로 받는다.
// 받으면 그쪽 setupMemoria 가 같은 주인(OWNER) 이름으로 꽂힌 이 자리들을 걷어 내고 진짜를 꽂는다 — 그사이 눌린 것은 받은 뒤 진짜로 이어서 한다.
// 첫 대화 열기는 이미 지나갔으므로 받은 뒤 openNow 로 한 번 따라 한다 (설정 세트 · 기록 맞추기 · 숨김 · 배지)
import { X } from '../lib/hooks';
import { on } from '../lib/core';
import { t } from '../i18n';
import { chatApi } from '../chat/actions';
import type { FeatureDef } from '../main';
import type { ChatM, Msg } from '../memoria/types';

const OWNER = 'memoria';
type Impl = typeof import('../memoria/feature');
let impl: Impl | null = null, wait: Promise<Impl> | null = null;
export const loadMemoria = (): Promise<Impl> => wait ||= import('../memoria/feature').then(m => {
  m.setupMemoria(); impl = m;
  const c = chatApi.current().chat as ChatM | null; if (c) m.openNow(c);
  return m;
}, e => { wait = null; throw e; });
const real = <T extends { owner: string }>(list: T[], pick: (v: T) => boolean = () => true) => list.find(v => v.owner === OWNER && pick(v));
/** 진짜가 그릴 자리: 받은 뒤 진짜가 만든 것으로 바꿔 끼운다 (받는 동안 빈 상자로 보이지 않게 로딩 표시) */
const later = (cls: string, make: () => Node | null | undefined) => {
  const host = document.createElement('div'); host.className = cls;
  const wait = document.createElement('div'); wait.className = 'dl-lazy-wait'; wait.setAttribute('role', 'status'); wait.setAttribute('aria-busy', 'true');
  wait.innerHTML = '<span class="dl-spin"></span>'; host.append(wait);
  void loadMemoria().then(() => { const n = make(); if (n && host.isConnected) host.replaceWith(n); });
  return host;
};

const ACTIONS: [string, string, string][] = [['memoria-record', 'memoria.feat.act.record', 'feather'], ['memoria-side', 'memoria.feat.act.side', 'moon'], ['memoria-star', 'memoria.feat.act.star', 'star'], ['memoria-of', 'memoria.feat.act.mems', 'book'], ['memoria-shown', 'memoria.feat.shown.act', 'eye']];
const COMMANDS: [string, string][] = [['/memoria', 'memoria.feat.cmd.memoria'], ['/memoria-autorecord', 'memoria.feat.cmd.autorecord'], ['/memoria-remember', 'memoria.feat.cmd.remember'], ['/memoria-search', 'memoria.feat.cmd.search'], ['/memoria-ask', 'memoria.feat.cmd.ask'], ['/memoria-index', 'memoria.feat.cmd.index'], ['/memoria-clock', 'memoria.feat.cmd.clock'], ['/memoria-reconcile', 'memoria.feat.cmd.reconcile'], ['/memoria-cut', 'memoria.feat.cmd.cut'], ['/memoria-open', 'memoria.feat.cmd.open']];

function setup() {
  const x = X;
  x.studio.push({ owner: OWNER, get title() { return t('studio.tab.memoria'); }, preload: () => loadMemoria(), render: () => later('card mm-card-host', () => real(X.studio)?.render()) });
  // 답변 전 준비: 진짜를 받은 뒤에 진짜 준비를 기다린다 — 그래서 프롬프트를 지을 때는 늘 진짜가 있다
  const before = async (a: Parameters<typeof X.before[number]['fn']>[0]) => { await loadMemoria(); const r = real(X.before); return r && r.fn !== before ? r.fn(a) : undefined; };
  x.before.push({ owner: OWNER, fn: before });
  const prompt = (a: Parameters<typeof X.prompt[number]['fn']>[0]) => { const r = impl ? real(X.prompt) : null; return r && r.fn !== prompt ? r.fn(a) : []; };
  x.prompt.push({ owner: OWNER, fn: prompt });
  x.panels.push({ owner: OWNER, get title() { return t('studio.tab.memoria'); }, icon: 'book', render: (chat, msgs) => later('col', () => real(X.panels)?.render(chat, msgs)) });
  for (const [id, key, icon] of ACTIONS) x.actions.push({ owner: OWNER, id, get label() { return t(key); }, icon, run: async (msg: Msg, chat: ChatM | null) => { await loadMemoria(); return real(X.actions, a => a.id === id)?.run(msg, chat); } } as (typeof X.actions)[number]);
  for (const [name, key] of COMMANDS) x.commands.set(name, { owner: OWNER, get help() { return t(key); }, run: async (arg, api) => { await loadMemoria(); return X.commands.get(name)?.run(arg, api); } });
  for (const k of ['memoria_story', 'memoria_count']) x.macros.set(k, { owner: OWNER, fn: (...a: unknown[]) => { const m = impl ? X.macros.get(k) : null; return m ? (m.fn as (...b: unknown[]) => string)(...a) : ''; } });
  // 첫 화면을 그린 뒤 받는다 (켜기를 막지 않게). 대화를 열면 곧바로, 다른 화면(기능 · 홈 등)으로 열었으면 첫 화면이 먼저 자리를 잡은 뒤에 받는다
  let kicked = false, kickTimer = 0;
  const fire = () => { if (kicked) return; kicked = true; clearTimeout(kickTimer); void loadMemoria().catch(e => console.warn('[장기기억] 받지 못함', e)); };
  const kickNow = () => { if (!kicked) requestAnimationFrame(() => setTimeout(fire, 0)); };
  on<string>('route', page => { if (kicked) return; if (page === 'chat') kickNow(); else if (!kickTimer) kickTimer = window.setTimeout(fire, 1200); });
  on('chat:open', kickNow);
}

export const feature: FeatureDef = { name: 'memoria', setup };
