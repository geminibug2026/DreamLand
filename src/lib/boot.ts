// ── Dreamland boot: 시작 절차 · 내비게이션 목록 · 빠른 이동 단축키 ── (옛 js/boot.js 의 화면 밖 부분)
// start(shell) 로 시작한다. 옆 내비 · 빠른 이동 · 화면 등록은 React 판(src/Shell.tsx · src/main.tsx)이 shell 로 건넨다
// 기능은 src/features/*.tsx 가 shell.pages 안에서 등록한다
import { watchBootSnap } from './bootsnap';
import { wireNotify } from './notify';
import { warmThumbsFor } from './blobUrl';
import { S, h, on, Vault, Secrets, debounce, isNetFail, hasStoredSettings } from './core';
import { PROVIDERS } from './engine';
import { go, preloadPage, route } from './router';
import { applyTheme, initFx } from './theme';
import { X } from './hooks';
import { initExtensions } from './ext';
import { modal } from '../ui/dom';
import { toast } from '../ui';
import type { NavItem } from './types';
import { onLang, t, tn } from '../i18n';

// [화면, 이름 키, 아이콘, 휴대폰 아래 탭에 고정, 상단 메뉴 영문 이름, 상단에 바로 보이기] — 이름은 navItems() 가 그릴 때 t(키)
export const NAV: NavItem[] = [['home', 'nav.home', 'home', true, 'HOME', true], ['chat', 'nav.chat', 'chat', true, 'CHAT', true], ['lore', 'nav.lore', 'book', false, 'LOREBOOK', true], ['presets', 'nav.presets', 'sliders', true, 'PRESET', true], ['personas', 'nav.personas', 'user', false, 'PERSONA', true],
  ['conns', 'nav.conns', 'plug', false, 'CONNECT', true], ['studio', 'nav.studio', 'sparkle', true, 'FEATURES', true], ['modules', 'nav.modules', 'panel', false, 'MODULES'], ['diary', 'nav.diary', 'note', false, 'DIARY'], ['feed', 'nav.feed', 'fdboard', false, 'BOARD'],['atlas', 'nav.atlas', 'atlas', false, 'ATLAS'], ['themes', 'nav.themes', 'heart', false, 'DECOR'], ['format', 'nav.format', 'sliders', false, 'FORMAT'], ['regex', 'nav.regex', 'code', false, 'REGEX'], ['qr', 'nav.qr', 'play', false, 'QUICK REPLY'], ['flow', 'nav.flow', 'branch', false, 'FLOW'],['exts', 'nav.exts', 'grip', false, 'PLUGINS'], ['import', 'nav.import', 'folder', false, 'MIGRATE'], ['help', 'nav.help', 'guide', false, 'HELP'], ['settings', 'nav.settings', 'gear', false, 'SETTINGS']];
/** 그릴 목록: 기본 화면은 지금 언어로, 확장이 더한 화면(X.pages)의 이름은 그대로 */
export const navItems = (): NavItem[] => [...NAV.map((n): NavItem => { const c = [...n] as NavItem; c[1] = t(n[1]); return c; }), ...X.pages.map((p): NavItem => [p.id, p.label || t('nav.extPage'), p.icon || 'sparkle', false, (p.label || 'EXT').toUpperCase()])];

export interface Shell { before?: () => Promise<unknown>; ready?: () => Promise<unknown>; loaded?: () => void; rail?: () => void; palette?: () => void; pages?: () => void | Promise<void> }
let shell: Shell = {};
const buildRail = () => shell.rail?.();
const palette = () => shell.palette?.();

/** 시작할 때 키 잠금 풀기 */
function unlockPrompt() {
  const inp = h<HTMLInputElement>('input.inp', { type: 'password', placeholder: t('boot.unlock.pass'), autocomplete: 'current-password' }); const msg = h('small.hint', t('boot.unlock.hint'));
  let box: { close(): void } | undefined; const tryIt = async () => { try { if (await Vault.unlock(inp.value)) { toast(t('boot.unlock.done'), 'ok'); box?.close(); } else { msg.textContent = t('boot.unlock.wrong'); msg.classList.add('err'); } } catch (e) { msg.textContent = (e as Error).message; } return false; };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') tryIt(); });
  box = modal({ title: t('boot.unlock.title'), body: h('div.col', inp, msg), actions: [{ label: t('common.later') }, { label: t('boot.unlock.ok'), cls: 'primary', onclick: tryIt }] });
}

addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); } });
// 아무도 기다리지 않은 실패. 멈춘 요청은 알리지 않고, 뒤에서 돌던 요청이 네트워크 때문에 실패한 것은 빨간 오류가 아니라 보통 알림으로 한 번만 (같은 글은 30초에 한 번)
const toldAt = new Map<string, number>();
addEventListener('unhandledrejection', e => {
  const r = e.reason as { name?: string; message?: string } | null; console.error(r);
  if (r?.name === 'AbortError') return;
  const msg = String(r?.message || r).slice(0, 240), now = Date.now(); if (now - (toldAt.get(msg) || 0) < 30000) return;
  if (toldAt.size > 50) toldAt.clear(); toldAt.set(msg, now);
  toast(msg, isNetFail(r) ? '' : 'err');
});

const pm = (n: string) => { try { performance.mark('dl:' + n); } catch { /* 없는 곳 */ } };   // 켜는 단계마다 시각 (개발자 도구 · 시험에서 어디가 느린지 본다)
export async function start(opts: Shell = {}) {
  shell = opts;
  try {
    pm('start');
    // 언어 사전(ko.js) 받기와 저장소 불러오기를 나란히 돌린다 (사전이 다 올 때까지 IndexedDB 읽기를 기다리지 않게)
    await Promise.all([
      (async () => { await shell.before?.(); pm('before'); await S.load(); pm('load'); })(),
      shell.ready?.(),
    ]);
    // 브라우저가 저장 공간이 모자랄 때 이 앱의 자료를 지우지 않게 '오래 보관'을 청한다 (크롬 · 사파리는 묻지 않고 정한다. 묻는 창을 띄우는 파이어폭스에서는 청하지 않는다)
    try { const st = navigator.storage; if (st?.persist && !/firefox/i.test(navigator.userAgent) && !(await st.persisted?.())) void st.persist().catch(() => { }); } catch { /* 지원하지 않는 브라우저 */ }
    shell.loaded?.();
    // 프리셋의 옛 '요약 메모리' 칸은 이제 장기기억이 들어가는 자리다
    for (const p of S.presets || []) { let ch = false; for (const b of p.blocks || []) if (b.kind === 'summary' && (b.name === '요약 메모리' || b.content === '[Story so far]\n{{slot}}')) { b.name = '장기기억 자리'; if (b.content === '[Story so far]\n{{slot}}') b.content = '{{slot}}'; ch = true; } if (ch) await S.save('presets', p, true); }
    // RP 는 소설처럼 보이는 것이 기본: 예전 판의 기본값(말풍선)이 저장돼 남아 있으면 한 번만 되돌린다. 꾸미기에서 다시 켤 수 있다
    if (!S.settings.migr?.rpNovel) { const patch = { rpBubbles: false, migr: { ...(S.settings.migr || {}), rpNovel: 1 } }; if (hasStoredSettings()) S.set(patch); else Object.assign(S.settings, patch); }   // 비운 브라우저는 저장하지 않는다 (서버의 설정을 덮지 않게)
    applyTheme(); initFx();
    on<Record<string, unknown>>('settings', p => { if ('motion' in p || 'theme' in p) { applyTheme(); buildRail(); } });
    buildRail(); pm('rail');
    on('ext:changed', buildRail);
    onLang(() => { buildRail(); go(route.page, route.arg, true); });   // 언어를 바꾸면 틀과 지금 화면을 새 글자로 다시 그린다
    on('route', page => document.querySelectorAll<HTMLElement>('#rail [data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === page)));
    await shell.pages?.(); pm('pages');
    const last = S.settings.lastPage, target = S.chars.length && last && !String(last).startsWith('ext-') ? last : 'home';
    // 열릴 첫 화면의 코드 · 기본 탭을 바로 미리 받기 시작한다
    preloadPage(target);
    // 핵심 초상(현재 대화방 · 홈 성도 가운데 + 위성 · 최근 대화)과 (대화 화면이면) 끝쪽 삽화를 첫 화면을 그리기 전에 미리 꺼내 풀어 둔다
    const lastC = S.get('chats', S.settings.lastChat) || [...S.chats].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const lastUse = new Map<string, number>(); for (const c of S.chats) for (const id of c.charIds) { const v = lastUse.get(id); if (v === undefined || c.updatedAt > v) lastUse.set(id, c.updatedAt); }
    const topChars = [...S.chars].sort((a, b) => (lastUse.get(b.id) || b.createdAt) - (lastUse.get(a.id) || a.createdAt)).slice(0, 6);
    const topChats = [...S.chats].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
    const priorityAvatars: (string | undefined)[] = [
      ...(lastC?.charIds || []).map(id => S.get('chars', id)?.avatar),
      ...topChars.map(c => c.avatar),
      ...topChats.map(c => S.get('chars', c.charIds[0])?.avatar),
    ];
    const illWarm = target === 'chat' && lastC ? S.msgsFast(lastC.id).then(async list => (await import('./illust')).Illust.warm((await import('./illust')).Illust.tailIds(list))).catch(() => { }) : Promise.resolve();
    // 보이는 핵심 초상(성도 가운데 · 대화 머리 · 최근 대화)과 끝쪽 삽화만 짧게 기다리고(최대 250ms), 나머지 36장 백그라운드 예열은 첫 화면을 막지 않는다
    await Promise.race([Promise.all([warmThumbsFor(priorityAvatars), illWarm]), new Promise(r => setTimeout(r, 250))]); pm('thumbs');
    go(target, target === 'chat' ? S.settings.lastChat : undefined); pm('go'); watchBootSnap(); wireNotify();
    // 키 보호: 서버가 있으면 키를 서버 파일로 옮기고 브라우저에는 꼬리표만 남긴다
    const baseOf = (c: { provider: string }) => (PROVIDERS as Record<string, { base?: string } | undefined>)[c.provider]?.base || '';
    const sweep = debounce(async () => { try { const n = await Secrets.sweep(baseOf); if (n) { toast(tn('boot.sweep', n), 'ok'); if (['conns', 'settings', 'studio'].includes(route.page)) go(route.page, route.arg); } } catch (e) { console.warn('키 보관', e); } }, 600);
    if (await Secrets.init()) { sweep(); on('conns:saved', sweep); on('settings', sweep); on('vault', sweep); }
    if (Vault.locked) unlockPrompt();
    await initExtensions();
  } catch (e) {
    console.error(e);
    (document.getElementById('page') as HTMLElement).append(h('div.empty.big', h('p', t('boot.startFail', { error: (e as Error).message }))));
  }
}

// 화면은 안쪽 칸만 스크롤한다. 문서 자체가 밀려 올라가면 제자리로 돌린다 (글을 쓰는 중에는 자판 때문에 밀린 것이니 둔다)
addEventListener('scroll', () => {
  if (!scrollY && !scrollX) return;
  const a = document.activeElement as HTMLElement | null, typing = a && (a.tagName === 'TEXTAREA' || a.isContentEditable || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'color', 'file', 'button'].includes((a as HTMLInputElement).type)));
  if (!typing) requestAnimationFrame(() => { if (scrollY || scrollX) scrollTo(0, 0); });
}, { passive: true });
