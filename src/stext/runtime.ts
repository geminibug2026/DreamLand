// ── 실리태번 확장을 돌리는 자리 ──
// 확장은 실리태번과 같은 주소(/scripts/extensions/third-party/<이름>/)에서 불러오고, 확장이 import 하는 본체 파일(/script.js · /scripts/extensions.js …)은
// vendor/st 의 대역 모듈이 받는다. 대역 모듈은 globalThis.__dlST 에서 실제 동작을 꺼낸다 — 그것을 여기서 채운다.
// 실리태번의 대화 · 캐릭터 · 설정 · 이벤트 · 창 · 명령 · 프롬프트 주입을 앱의 것으로 이어 준다. 없는 것은 조용히 건너뛰고 콘솔에 한 번 알린다
import { S, emit, on, newMsg, msgText } from '../lib/core';
import * as E from '../lib/engine';
import { X } from '../lib/hooks';
import { cur, ui } from '../chat/store';
import { chatApi, deleteAt, redraw as redrawMsg } from '../chat/actions';
import { appHost } from '../stscript/host';
import { render } from '../lib/format';
import { Server } from '../lib/server';
import { getLang } from '../i18n';
import { rawsOf, writeRaws } from '../th/world';
import type { Char, Chat, Msg } from '../lib/types';
import { Handlebars, showdown, DOMPurify, moment, Fuse, localforage, utils } from './libs';
import { Popup, POPUP_TYPE, POPUP_RESULT, PopupUtils, callGenericPopup, callPopup, toastr } from './popup';
import * as slash from './slash';
import { loadCss } from '../addons/parts';
import { modal } from '../ui/dom';
import { toast } from '../ui';
import { t } from '../i18n';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;
const OWNER = 'st-ext';
export interface StManifest { display_name?: string; loading_order?: number; requires?: string[]; optional?: string[]; js?: string; css?: string; author?: string; version?: string; homePage?: string; generate_interceptor?: string; minimum_client_version?: string; i18n?: Record<string, string> }
export interface StExt { name: string; manifest: StManifest | null; git: boolean; source: string }
/** 확장마다 불러온 결과 (관리 화면이 보여 준다) */
export const status = new Map<string, { ok: boolean; error?: string }>();

// ════════ 대역 모듈이 부르는 자리 ════════
const impl: Record<string, Obj> = {}, common: Obj = {};
const lives = new Set<() => void>(), warned = new Set<string>();
const R = {
  get: (K: string, n: string) => (impl[K] && n in impl[K]) ? impl[K][n] : common[n],
  call(K: string, n: string, a: unknown[], self: unknown) {
    const f = (impl[K] && n in impl[K]) ? impl[K][n] : common[n];
    if (typeof f === 'function') return f.apply(self, a);
    if (!warned.has(n)) { warned.add(n); console.warn(`[실리 확장] ${n} (${K}.js) 은 드림랜드에서 아직 쓸 수 없어 건너뜀`); }
    return undefined;
  },
  live: (_K: string, fn: () => void) => { lives.add(fn); },
};
/** 대화 · 캐릭터가 바뀌면 대역 모듈의 값(let 으로 내보낸 것)을 새로 맞춘다 */
const syncLive = () => { for (const f of lives) { try { f(); } catch (e) { console.warn(e); } } };

// ════════ 이벤트 ════════
type Fn = (...a: unknown[]) => unknown;
class Emitter {
  events: Record<string, Fn[]> = {}; fired = new Set<string>(); auto = new Set<string>(); late?: (e: string, fn: Fn) => void;
  constructor(auto: string[] = []) { for (const e of auto) this.auto.add(e); }
  on(e: string, fn: Fn) { if (typeof fn !== 'function') return; (this.events[e] ||= []).push(fn); if (this.auto.has(e) && this.fired.has(e)) void Promise.resolve().then(() => fn()); this.late?.(e, fn); }
  makeLast(e: string, fn: Fn) { this.on(e, fn); }
  makeFirst(e: string, fn: Fn) { (this.events[e] ||= []).unshift(fn); }
  removeListener(e: string, fn: Fn) { const l = this.events[e]; if (l) this.events[e] = l.filter(x => x !== fn); }
  off(e: string, fn: Fn) { this.removeListener(e, fn); }
  once(e: string, fn: Fn) { const w = (...a: unknown[]) => { this.removeListener(e, w); return fn(...a); }; this.on(e, w); }
  async emit(e: string, ...a: unknown[]) { this.fired.add(e); for (const fn of [...(this.events[e] || [])]) { try { await fn(...a); } catch (err) { console.error(`[실리 확장] ${e} 처리 중 오류`, err); } } }
  emitAndWait(e: string, ...a: unknown[]) { return this.emit(e, ...a); }
}
export const event_types: Obj = {
  APP_INITIALIZED: 'app_initialized', APP_READY: 'app_ready', EXTRAS_CONNECTED: 'extras_connected', MESSAGE_SWIPED: 'message_swiped', MESSAGE_SENT: 'message_sent', MESSAGE_RECEIVED: 'message_received', MESSAGE_EDITED: 'message_edited', MESSAGE_DELETED: 'message_deleted', MESSAGE_UPDATED: 'message_updated', MESSAGE_FILE_EMBEDDED: 'message_file_embedded', MESSAGE_REASONING_EDITED: 'message_reasoning_edited', MESSAGE_REASONING_DELETED: 'message_reasoning_deleted', MESSAGE_SWIPE_DELETED: 'message_swipe_deleted', MORE_MESSAGES_LOADED: 'more_messages_loaded', IMPERSONATE_READY: 'impersonate_ready', CHAT_CHANGED: 'chat_id_changed', GENERATION_STARTED: 'generation_started', GENERATION_STOPPED: 'generation_stopped', GENERATION_ENDED: 'generation_ended', SD_PROMPT_PROCESSING: 'sd_prompt_processing', EXTENSIONS_FIRST_LOAD: 'extensions_first_load', EXTENSION_SETTINGS_LOADED: 'extension_settings_loaded', SETTINGS_LOADED: 'settings_loaded', SETTINGS_UPDATED: 'settings_updated', GROUP_UPDATED: 'group_updated', MOVABLE_PANELS_RESET: 'movable_panels_reset', SETTINGS_LOADED_BEFORE: 'settings_loaded_before', SETTINGS_LOADED_AFTER: 'settings_loaded_after', CHATCOMPLETION_SOURCE_CHANGED: 'chatcompletion_source_changed', CHATCOMPLETION_MODEL_CHANGED: 'chatcompletion_model_changed', OAI_PRESET_CHANGED_BEFORE: 'oai_preset_changed_before', OAI_PRESET_CHANGED_AFTER: 'oai_preset_changed_after', OAI_PRESET_EXPORT_READY: 'oai_preset_export_ready', OAI_PRESET_IMPORT_READY: 'oai_preset_import_ready', WORLDINFO_SETTINGS_UPDATED: 'worldinfo_settings_updated', WORLDINFO_UPDATED: 'worldinfo_updated', CHARACTER_EDITOR_OPENED: 'character_editor_opened', CHARACTER_EDITED: 'character_edited', CHARACTER_PAGE_LOADED: 'character_page_loaded', CHARACTER_GROUP_OVERLAY_STATE_CHANGE_BEFORE: 'character_group_overlay_state_change_before', CHARACTER_GROUP_OVERLAY_STATE_CHANGE_AFTER: 'character_group_overlay_state_change_after', USER_MESSAGE_RENDERED: 'user_message_rendered', CHARACTER_MESSAGE_RENDERED: 'character_message_rendered', FORCE_SET_BACKGROUND: 'force_set_background', CHAT_DELETED: 'chat_deleted', CHAT_CREATED: 'chat_created', CHAT_RENAMED: 'chat_renamed', GROUP_CHAT_DELETED: 'group_chat_deleted', GROUP_CHAT_CREATED: 'group_chat_created', GENERATE_BEFORE_COMBINE_PROMPTS: 'generate_before_combine_prompts', GENERATE_AFTER_COMBINE_PROMPTS: 'generate_after_combine_prompts', GENERATE_AFTER_DATA: 'generate_after_data', GROUP_MEMBER_DRAFTED: 'group_member_drafted', GROUP_WRAPPER_STARTED: 'group_wrapper_started', GROUP_WRAPPER_FINISHED: 'group_wrapper_finished', WORLD_INFO_ACTIVATED: 'world_info_activated', TEXT_COMPLETION_SETTINGS_READY: 'text_completion_settings_ready', CHAT_COMPLETION_SETTINGS_READY: 'chat_completion_settings_ready', CHAT_COMPLETION_PROMPT_READY: 'chat_completion_prompt_ready', CHARACTER_FIRST_MESSAGE_SELECTED: 'character_first_message_selected', CHARACTER_DUPLICATED: 'character_duplicated', CHARACTER_RENAMED: 'character_renamed', CHARACTER_RENAMED_IN_PAST_CHAT: 'character_renamed_in_past_chat', SMOOTH_STREAM_TOKEN_RECEIVED: 'stream_token_received', STREAM_TOKEN_RECEIVED: 'stream_token_received', STREAM_REASONING_DONE: 'stream_reasoning_done', FILE_ATTACHMENT_DELETED: 'file_attachment_deleted', WORLDINFO_FORCE_ACTIVATE: 'worldinfo_force_activate', OPEN_CHARACTER_LIBRARY: 'open_character_library', ONLINE_STATUS_CHANGED: 'online_status_changed', IMAGE_SWIPED: 'image_swiped', CONNECTION_PROFILE_LOADED: 'connection_profile_loaded', CONNECTION_PROFILE_CREATED: 'connection_profile_created', CONNECTION_PROFILE_DELETED: 'connection_profile_deleted', CONNECTION_PROFILE_UPDATED: 'connection_profile_updated', TOOL_CALLS_PERFORMED: 'tool_calls_performed', TOOL_CALLS_RENDERED: 'tool_calls_rendered', SECRET_WRITTEN: 'secret_written', SECRET_DELETED: 'secret_deleted', SECRET_ROTATED: 'secret_rotated', SECRET_EDITED: 'secret_edited', PRESET_CHANGED: 'preset_changed', PRESET_DELETED: 'preset_deleted', PRESET_RENAMED: 'preset_renamed', PRESET_RENAMED_BEFORE: 'preset_renamed_before', MAIN_API_CHANGED: 'main_api_changed', WORLDINFO_ENTRIES_LOADED: 'worldinfo_entries_loaded', WORLDINFO_SCAN_DONE: 'worldinfo_scan_done', MEDIA_ATTACHMENT_DELETED: 'media_attachment_deleted', PERSONA_CHANGED: 'persona_changed', PERSONA_CREATED: 'persona_created', PERSONA_UPDATED: 'persona_updated', PERSONA_RENAMED: 'persona_renamed', PERSONA_DELETED: 'persona_deleted', TTS_JOB_STARTED: 'tts_job_started', TTS_AUDIO_READY: 'tts_audio_ready', TTS_JOB_COMPLETE: 'tts_job_complete',
};
export const eventSource = new Emitter([event_types.APP_READY, event_types.APP_INITIALIZED]);
// 대화를 이미 알린 뒤에 CHAT_CHANGED 를 듣기 시작한 확장(설정 화면을 받아 온 뒤에 귀를 다는 확장)에게도 지금 대화를 한 번 알린다
// — 실리태번에서는 확장이 다 준비된 뒤에 대화가 열리므로, 그 순서를 맞춘다
eventSource.late = (e, fn) => {
  if (e !== event_types.CHAT_CHANGED || !eventSource.fired.has(e) || !cur.chat) return;
  const id = cur.chat.id; setTimeout(() => { if (cur.chat?.id !== id) return; try { void Promise.resolve(fn(id)).catch(err => console.error('[실리 확장] chat_id_changed 처리 중 오류', err)); } catch (err) { console.error('[실리 확장] chat_id_changed 처리 중 오류', err); } }, 0);
};

// ════════ 대화 · 캐릭터를 실리태번 꼴로 ════════
// chat: 실리태번 메시지 꼴의 배열 (늘 같은 배열 — import 해 둔 확장도 지금 대화를 본다). 앱의 메시지가 바뀌면 다시 채우고,
// 확장이 고친 것(mes · 숨김 · extra · 넘기기)은 저장 · 다시 그리기 때 앱의 메시지에 되돌려 쓴다
const base = new WeakMap<Obj, { id: string; mes: string; sw: number; hidden: boolean; swipes: string; extra: string }>();
const stChat: Obj[] = [];
let stFor: { chat: Chat | null; msgs: Msg[] | null; n: number } = { chat: null, msgs: null, n: -1 }, chatDirty = true;
const charName = (m: Msg) => m.name || S.get('chars', m.charId)?.name || '';
// 실리태번의 send_date 꼴 ("November 28, 2026 1:05 PM"). 형식기는 한 번만 만든다 — toLocaleString 은 부를 때마다 새로 만들어 메시지가 많으면 켤 때 수백 ms 가 걸렸다
const stampFmt = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const stamp = (ts?: number) => stampFmt.format(new Date(ts || Date.now()));
function toSt(m: Msg): Obj {
  const sw = m.swipes[m.sw] || { text: '' }, more = (m as Msg & { stMore?: Obj }).stMore || {}, extra = structuredClone((m as Msg & { stExtra?: Obj }).stExtra || {});
  const o: Obj = { ...more, name: m.role === 'user' ? (cur.chat ? S.persona(cur.chat).name : '') : m.role === 'system' ? 'System' : charName(m), is_user: m.role === 'user', is_system: m.role === 'system' || !!m.hidden, send_date: stamp(m.ts), mes: sw.text, swipes: m.swipes.map(s => s.text), swipe_id: m.sw, swipe_info: m.swipes.map(s => ({ send_date: stamp(s.ts), extra: {} })), extra, force_avatar: undefined, original_avatar: m.role === 'assistant' ? m.charId : undefined, gen_started: sw.ts ? new Date(sw.ts) : undefined, gen_finished: sw.ts ? new Date(sw.ts) : undefined };
  if (m.role === 'system') o.extra = { ...o.extra, type: o.extra.type || 'narrator' };
  base.set(o, { id: m.id, mes: sw.text, sw: m.sw, hidden: !!m.hidden, swipes: JSON.stringify(o.swipes), extra: JSON.stringify(o.extra) });
  return o;
}
const KNOWN = new Set(['name', 'is_user', 'is_system', 'send_date', 'mes', 'swipes', 'swipe_id', 'swipe_info', 'extra', 'force_avatar', 'original_avatar', 'gen_started', 'gen_finished']);
/** 확장이 chat 의 메시지를 고쳤으면 앱의 메시지에 적는다. 고친 게 있으면 그 메시지들 */
function pull(): Msg[] {
  if (!cur.chat || stFor.chat !== cur.chat || stFor.msgs !== cur.msgs) return [];
  const byId = new Map(cur.msgs.map(m => [m.id, m])), changed: Msg[] = [];
  for (const o of stChat) {
    const b = base.get(o);
    if (!b) {   // 확장이 넣은 새 메시지 (chat.push 뒤 addOneMessage 등)
      const role = o.is_user ? 'user' : o.extra?.type === 'narrator' || (o.is_system && !o.is_user && !o.name) ? 'system' : 'assistant';
      const m = newMsg(role, String(o.mes ?? ''), { name: String(o.name || ''), charId: role === 'assistant' ? (cur.chat.charIds[0] || '') : '', hidden: role !== 'system' && !!o.is_system });
      (m as Msg & { stExtra?: Obj }).stExtra = o.extra || {}; cur.msgs.push(m); base.set(o, { id: m.id, mes: m.swipes[0].text, sw: 0, hidden: !!m.hidden, swipes: JSON.stringify([m.swipes[0].text]), extra: JSON.stringify(o.extra || {}) }); changed.push(m); continue;
    }
    const m = byId.get(b.id); if (!m) continue;
    let ch = false;
    if (Array.isArray(o.swipes) && JSON.stringify(o.swipes) !== b.swipes) { o.swipes.forEach((txt: unknown, i: number) => { if (m.swipes[i]) m.swipes[i].text = String(txt ?? ''); else m.swipes.push({ text: String(txt ?? ''), ts: Date.now() }); }); ch = true; }
    const swi = Number(o.swipe_id); if (Number.isInteger(swi) && swi !== b.sw && swi >= 0 && swi < m.swipes.length) { m.sw = swi; ch = true; }
    if (typeof o.mes === 'string' && o.mes !== b.mes && m.swipes[m.sw]) { m.swipes[m.sw].text = o.mes; ch = true; }
    if (m.role !== 'system' && !!o.is_system !== b.hidden) { m.hidden = !!o.is_system; ch = true; }
    const ex = JSON.stringify(o.extra || {}); if (ex !== b.extra) { (m as Msg & { stExtra?: Obj }).stExtra = structuredClone(o.extra || {}); ch = true; }
    const more: Obj = {}; for (const k of Object.keys(o)) if (!KNOWN.has(k)) more[k] = o[k];
    if (Object.keys(more).length || (m as Msg & { stMore?: Obj }).stMore) { const was = JSON.stringify((m as Msg & { stMore?: Obj }).stMore || {}); if (was !== JSON.stringify(more)) { (m as Msg & { stMore?: Obj }).stMore = more; ch = true; } }
    if (ch) { base.set(o, { id: m.id, mes: m.swipes[m.sw]?.text ?? '', sw: m.sw, hidden: !!m.hidden, swipes: JSON.stringify(m.swipes.map(s => s.text)), extra: ex }); changed.push(m); S.touchMsgs(m); }
  }
  return changed;
}
function refill() {
  stChat.length = 0;
  if (cur.chat) for (const m of cur.msgs) stChat.push(toSt(m));
  stFor = { chat: cur.chat, msgs: cur.msgs, n: cur.msgs.length }; chatDirty = false;
}
/** 확장이 chat 을 읽기 전에: 앱의 메시지가 바뀌었으면(그사이 확장이 고친 것은 먼저 적어 두고) 다시 채운다 */
const ensureChat = () => { if (chatDirty || stFor.chat !== cur.chat || stFor.msgs !== cur.msgs || stFor.n !== cur.msgs.length) { pull(); refill(); } };
const chat = new Proxy(stChat, {
  get(t, k, r) { ensureChat(); const v = Reflect.get(t, k, r); return typeof v === 'function' && k !== 'constructor' ? v.bind(t) : v; },
  set(t, k, v) { ensureChat(); return Reflect.set(t, k, v); },
  has(t, k) { ensureChat(); return Reflect.has(t, k); }, ownKeys(t) { ensureChat(); return Reflect.ownKeys(t); },
  getOwnPropertyDescriptor(t, k) { ensureChat(); return Reflect.getOwnPropertyDescriptor(t, k); },
});
/** 확장이 고친 것을 앱의 메시지에 적고 저장한다 (고친 게 없으면 아무것도 하지 않는다) */
async function commit(drawAll = false) {
  const changed = pull(); if (!changed.length && !drawAll) return;
  if (cur.chat) await chatApi.save();
  if (drawAll || changed.length > 3) chatApi.redraw(); else for (const m of changed) redrawMsg(m, true);
}

// 캐릭터: 실리태번 캐릭터 꼴 (data.extensions 는 앱 캐릭터의 ext 와 같은 객체 — writeExtensionField 가 쓴다)
const stChars: Obj[] = []; let charsDirty = true;
function stChar(c: Char): Obj {
  const ext = (c.ext ||= {});
  const data = { name: c.name, description: c.description, personality: c.personality, scenario: c.scenario, first_mes: c.firstMes, mes_example: c.mesExample, creator_notes: c.creatorNotes, system_prompt: c.systemPrompt, post_history_instructions: c.postHistory, alternate_greetings: c.altGreetings || [], tags: c.tags || [], creator: c.creator, character_version: c.version, extensions: ext };
  return { name: c.name, avatar: c.id, chat: cur.chat?.charIds.includes(c.id) ? cur.chat.id : '', description: c.description, personality: c.personality, scenario: c.scenario, first_mes: c.firstMes, mes_example: c.mesExample, creatorcomment: c.creatorNotes, tags: c.tags || [], fav: !!c.fav, create_date: stamp(c.createdAt), data, spec: 'chara_card_v3', spec_version: '3.0', __dlid: c.id };
}
const ensureChars = () => { if (!charsDirty && stChars.length === S.chars.length) return; stChars.length = 0; for (const c of S.chars) stChars.push(stChar(c)); charsDirty = false; };
const characters = new Proxy(stChars, {
  get(t, k, r) { ensureChars(); const v = Reflect.get(t, k, r); return typeof v === 'function' && k !== 'constructor' ? v.bind(t) : v; },
  has(t, k) { ensureChars(); return Reflect.has(t, k); }, ownKeys(t) { ensureChars(); return Reflect.ownKeys(t); },
  getOwnPropertyDescriptor(t, k) { ensureChars(); return Reflect.getOwnPropertyDescriptor(t, k); },
});
const charIndex = () => { ensureChars(); const id = cur.chat?.charIds[0]; const i = id ? stChars.findIndex(c => c.__dlid === id) : -1; return i < 0 ? undefined : String(i); };
/** 캐릭터가 둘 이상인 방 = 실리태번의 그룹 (members 는 캐릭터의 avatar 이름 = 앱의 캐릭터 id) */
const groupNow = (): Obj[] => { const c = cur.chat; return c && c.charIds.length > 1 ? [{ id: c.id, name: c.name || '', members: [...c.charIds], disabled_members: [], chat_id: c.id, chats: [c.id], avatar_url: '', allow_self_responses: false, activation_strategy: 0, generation_mode: 0, fav: false }] : []; };
const name1 = () => cur.chat ? S.persona(cur.chat).name : (S.personas[0]?.name || 'User');
const name2 = () => { const id = cur.chat?.charIds[0]; return (id && S.get('chars', id)?.name) || ''; };
/** 대화의 메타데이터 (실리태번 chat_metadata). variables 는 앱의 대화 변수와 같은 것 */
function metaOf(c: Chat | null): Obj {
  if (!c) return {};
  const m: Obj = ((c as Chat & { stMeta?: Obj }).stMeta ||= {});
  if (!Object.getOwnPropertyDescriptor(m, 'variables')?.get) Object.defineProperty(m, 'variables', { enumerable: false, configurable: true, get: () => (c.vars ||= {}), set: v => { c.vars = v || {}; } });
  return m;
}

// ════════ 설정 (extension_settings) ════════
const extSettings: Obj = (() => { const s = (S.settings as unknown as { stExtSettings?: Obj }).stExtSettings; return s && typeof s === 'object' ? s : {}; })();
extSettings.disabledExtensions ||= [];
let saveT = 0;
const saveSettingsDebounced = () => { clearTimeout(saveT); saveT = window.setTimeout(() => S.set({ stExtSettings: extSettings }), 500); };
const saveSettings = async () => { clearTimeout(saveT); S.set({ stExtSettings: extSettings }); };

// ════════ 프롬프트 주입 (setExtensionPrompt) ════════
export const extension_prompt_types = { NONE: -1, IN_PROMPT: 0, IN_CHAT: 1, BEFORE_PROMPT: 2 };
export const extension_prompt_roles = { SYSTEM: 0, USER: 1, ASSISTANT: 2 };
const extensionPrompts: Obj = {};
function setExtensionPrompt(key: string, value: string, position = 0, depth = 4, scan = false, role = 0, filter: (() => unknown) | null = null) {
  extensionPrompts[key] = { value: String(value ?? ''), position: Number(position), depth: Number(depth) || 0, scan: !!scan, role: Number(role) || 0, filter };
}
function promptPieces() {
  const out: { where: 'top' | 'before' | 'depth' | 'end'; role?: string; content: string; depth?: number; src?: string }[] = [];
  for (const [key, p] of Object.entries(extensionPrompts)) {
    if (!p?.value || p.position === extension_prompt_types.NONE) continue;
    if (typeof p.filter === 'function') { try { const ok = p.filter(); if (ok === false) continue; } catch { continue; } }
    const role = p.role === 1 ? 'user' : p.role === 2 ? 'assistant' : 'system', src = '실리 확장: ' + key;
    if (p.position === extension_prompt_types.IN_CHAT) out.push({ where: 'depth', role, depth: p.depth, content: p.value, src });
    else out.push({ where: p.position === extension_prompt_types.BEFORE_PROMPT ? 'top' : 'before', role, content: p.value, src });
  }
  return out;
}

// ════════ 생성 ════════
const host = () => appHost() as unknown as { gen: (p: string, o: { raw?: boolean; system?: string }) => Promise<string>; macro: (t: string, s: Obj, p: string) => string };
async function generateQuietPrompt(a: unknown, ...rest: unknown[]) {
  const o = a && typeof a === 'object' ? a as Obj : { quietPrompt: a, quietToLoud: rest[0], skipWIAN: rest[1], quietImage: rest[2], quietName: rest[3], responseLength: rest[4] };
  return await host().gen(String(o.quietPrompt ?? ''), {});
}
async function generateRaw(a: unknown, ...rest: unknown[]) {
  const o = a && typeof a === 'object' && !Array.isArray(a) ? a as Obj : { prompt: a, api: rest[0], instructOverride: rest[1], quietToLoud: rest[2], systemPrompt: rest[3], responseLength: rest[4] };
  const prompt = Array.isArray(o.prompt) ? (o.prompt as Obj[]).map(x => typeof x === 'string' ? x : String(x?.content ?? '')).join('\n\n') : String(o.prompt ?? '');
  return await host().gen(prompt + (o.prefill ? '\n' + o.prefill : ''), { raw: true, system: o.systemPrompt ? String(o.systemPrompt) : undefined });
}
const substituteParams = (text: unknown) => { const t = String(text ?? ''); try { return host().macro(t, {}, ''); } catch { return t; } };

// ════════ 템플릿 ════════
const tplCache = new Map<string, string>();
const tplUrl = (ext: string, id: string) => `/scripts/extensions/${String(ext).replace(/^\/+|\/+$/g, '')}/${id}.html`;
async function renderExtensionTemplateAsync(ext: string, id: string, data: Obj = {}) {
  const url = tplUrl(ext, id); let src = tplCache.get(url);
  if (src == null) { const r = await fetch(url); src = r.ok ? await r.text() : ''; tplCache.set(url, src); }
  return Handlebars.compile(src)(data);
}
function renderExtensionTemplate(ext: string, id: string, data: Obj = {}) {
  const url = tplUrl(ext, id); let src = tplCache.get(url);
  if (src == null) { try { const x = new XMLHttpRequest(); x.open('GET', url, false); x.send(); src = x.status === 200 ? x.responseText : ''; } catch { src = ''; } tplCache.set(url, src); }
  return Handlebars.compile(src)(data);
}

// ════════ 로어북 (world-info) ════════
const bookBy = (name: unknown) => S.lore.find(b => b.name === String(name ?? ''));
const loadWorldInfo = async (name: string) => { const b = bookBy(name); return b ? { entries: Object.fromEntries(rawsOf(b).map(r => [String(r.uid), r])) } : null; };
const saveWorldInfo = async (name: string, data: Obj) => { const b = bookBy(name); if (!b || !data?.entries) return; await writeRaws(b, Object.values(data.entries) as Obj[]); emit('lore', b); };
const worldNames = () => S.lore.map(b => b.name);

// ════════ 변수 ════════
const vars = {
  local: { get: (k: string) => cur.chat?.vars?.[k] ?? '', set: (k: string, v: unknown) => { if (cur.chat) { (cur.chat.vars ||= {})[k] = String(v ?? ''); void chatApi.save(); } }, del: (k: string) => { if (cur.chat?.vars) { delete cur.chat.vars[k]; void chatApi.save(); } }, has: (k: string) => !!cur.chat?.vars && k in cur.chat.vars,
    add: (k: string, v: unknown) => vars.local.set(k, (Number(vars.local.get(k)) || 0) + (Number(v) || 0)), inc: (k: string) => vars.local.add(k, 1), dec: (k: string) => vars.local.add(k, -1) },
  global: { get: (k: string) => (S.settings.globalVars || {})[k] ?? '', set: (k: string, v: unknown) => { S.set({ globalVars: { ...(S.settings.globalVars || {}), [k]: String(v ?? '') } }); }, del: (k: string) => { const g = { ...(S.settings.globalVars || {}) }; delete g[k]; S.set({ globalVars: g }); }, has: (k: string) => k in (S.settings.globalVars || {}),
    add: (k: string, v: unknown) => vars.global.set(k, (Number(vars.global.get(k)) || 0) + (Number(v) || 0)), inc: (k: string) => vars.global.add(k, 1), dec: (k: string) => vars.global.add(k, -1) },
};

// ════════ 이 확장들이 쓰는 그 밖의 것 ════════
class ModuleWorkerWrapper { constructor(private fn: () => unknown) { } async update() { try { await this.fn(); } catch (e) { console.warn(e); } } }
const writeExtensionField = async (chid: unknown, key: string, value: unknown) => {
  ensureChars(); const st = stChars[Number(chid)]; const c = st ? S.get('chars', st.__dlid) : S.get('chars', String(chid)); if (!c) return;
  (c.ext ||= {})[key] = value; await S.save('chars', c, true); charsDirty = true;
};
const power_user: Obj = { chat_display: 0, timestamps_enabled: true, mesIDDisplay_enabled: true, avatar_style: 0, blur_strength: 0, font_scale: 1, auto_swipe: false, send_on_enter: 0, user_prompt_bias: '', allow_name1_display: false, allow_name2_display: false, persona_description: '', personas: {}, default_persona: null, instruct: { enabled: false }, context: {}, sysprompt: {}, reasoning: {}, prefer_character_prompt: true, prefer_character_jailbreak: true, stscript: { parser: { flags: {} } }, tokenizer: 0, max_context_unlocked: false };
const getRequestHeaders = () => ({ 'Content-Type': 'application/json', 'X-CSRF-Token': 'dreamland' });
const getCurrentChatId = () => cur.chat?.id;
const idxOf = (m?: Msg) => m ? cur.msgs.indexOf(m) : cur.msgs.length - 1;

// 대역 모듈의 이름들 → 실제 동작
Object.assign(common, {
  // script.js
  chat, characters, eventSource, event_types, getRequestHeaders, getCurrentChatId, saveSettingsDebounced, saveSettings, extension_prompt_types, extension_prompt_roles, extension_prompts: extensionPrompts, setExtensionPrompt,
  substituteParams, substituteParamsExtended: substituteParams, generateQuietPrompt, generateRaw, Generate: (type = 'normal') => chatApi.generate(type),
  sendMessageAsUser: async (text: string) => { if (cur.chat) await chatApi.push!(newMsg('user', String(text ?? ''), { name: name1() })); },
  sendSystemMessage: (_type: unknown, text: unknown) => chatApi.addSystemMessage(String(text ?? '')),
  system_message_types: { HELP: 'help', WELCOME: 'welcome', GROUP: 'group', EMPTY: 'empty', GENERIC: 'generic', NARRATOR: 'narrator', COMMENT: 'comment', SLASH_COMMANDS: 'slash_commands', FORMATTING: 'formatting', HOTKEYS: 'hotkeys', MACROS: 'macros', WELCOME_PROMPT: 'welcome_prompt', ASSISTANT_NOTE: 'assistant_note' },
  addOneMessage: async () => { await commit(); }, saveChatConditional: () => commit(), saveChatDebounced: () => { void commit(); }, saveChat: () => commit(), reloadCurrentChat: () => commit(true), printMessages: () => commit(true),
  deleteLastMessage: async () => { await deleteAt(cur.msgs.length - 1); }, deleteMessage: async (i: number) => { await deleteAt(Number(i)); },
  updateMessageBlock: async () => { await commit(); }, appendMediaToMessage: () => { }, messageFormatting: (mes: unknown) => render(String(mes ?? ''), { style: 'novel' }),
  stopGeneration: () => { chatApi.stop?.(); return true; }, activateSendButtons: () => { }, deactivateSendButtons: () => { }, scrollChatToBottom: () => { const sc = ui.scroll; if (sc) sc.scrollTop = sc.scrollHeight; },
  getThumbnailUrl: (type: string, file: string, t?: boolean) => `/thumbnail?type=${encodeURIComponent(type || 'avatar')}&file=${encodeURIComponent(String(file))}${t ? '&t=' + Date.now() : ''}`,
  getCharacters: async () => { charsDirty = true; ensureChars(); }, getOneCharacter: async () => { charsDirty = true; }, selectCharacterById: () => { },
  saveMetadata: () => chatApi.save(), saveMetadataDebounced: () => { void chatApi.save(); }, updateChatMetadata: (patch: Obj, reset = false) => { const m = metaOf(cur.chat); if (reset) for (const k of Object.keys(m)) delete m[k]; Object.assign(m, patch || {}); },
  main_api: 'openai', online_status: 'Connected', is_send_press: false, animation_duration: 125, animation_easing: 'ease-in-out', max_context: 128000, amount_gen: 1024, menu_type: '', default_avatar: '', system_avatar: '',
  getMaxContextSize: () => Number((S.presetFor(cur.chat) as { params?: { contextSize?: number } })?.params?.contextSize) || 128000,
  isStreamingEnabled: () => true, shouldSendOnEnter: () => true, isMobile: () => matchMedia('(max-width: 820px)').matches,
  // extensions.js · st-context.js
  extension_settings: extSettings, getContext, ModuleWorkerWrapper, modules: [], extensionNames: [], extensionTypes: {}, renderExtensionTemplate, renderExtensionTemplateAsync,
  doExtrasFetch: () => Promise.reject(new Error('Extras API 는 드림랜드에서 쓰지 않습니다')), getApiUrl: () => '', writeExtensionField, writeExtensionFieldBulk: async (chid: unknown, data: Obj) => { for (const [k, v] of Object.entries(data || {})) await writeExtensionField(chid, k, v); },
  getExtensionManifest: async (name: string) => (await list()).find(x => x.name === String(name).replace(/^third-party\//, ''))?.manifest || null,
  isOfficialExtension: () => false, findExtension: () => null, UNSET_VALUE: Symbol('unset'), EMPTY_AUTHOR: { name: '', url: '' },
  // popup.js
  Popup, POPUP_TYPE, POPUP_RESULT, PopupUtils, callGenericPopup, callPopup, fixToastrForDialogs: () => { }, getTopmostModalLayer: () => document.body,
  // utils.js
  ...utils,
  // i18n.js
  t: (s: TemplateStringsArray | string, ...v: unknown[]) => typeof s === 'string' ? s : s.reduce((a, x, i) => a + x + (i < v.length ? String(v[i]) : ''), ''),
  translate: (text: string) => text, getCurrentLocale: () => ({ ko: 'ko-kr', en: 'en-us', 'zh-CN': 'zh-cn' } as Record<string, string>)[getLang()] || 'en-us', addLocaleData: () => { }, applyLocale: () => { }, initLocales: () => { },
  // tokenizers.js
  getTokenCount: (s: unknown) => E.tokens(String(s ?? '')), getTokenCountAsync: async (s: unknown) => E.tokens(String(s ?? '')), getTextTokens: (_t: unknown, s: unknown) => Array.from({ length: E.tokens(String(s ?? '')) }, (_x, i) => i),
  tokenizers: { NONE: 0, GPT2: 1, OPENAI: 2, LLAMA: 3, NERD: 4, NERD2: 5, API_CURRENT: 6, MISTRAL: 7, YI: 8, API_TEXTGENERATIONWEBUI: 9, API_KOBOLD: 10, CLAUDE: 11, LLAMA3: 12, GEMMA: 13, JAMBA: 14, QWEN2: 15, COMMAND_R: 16, NEMO: 17, DEEPSEEK: 18, COMMAND_A: 19, BEST_MATCH: 99 }, getTokenizerModel: () => 'gpt-4o', getFriendlyTokenizerName: () => ({ tokenizerName: 'Dreamland' }),
  // macros · slash-commands
  ...slash, executeSlashCommands: (text: string) => slash.executeSlashCommandsWithOptions(text), executeSlashCommandsOnChatInput: (text: string) => slash.executeSlashCommandsWithOptions(text),
  // power-user · group-chats · world-info · variables · secrets · 그 밖
  power_user, selected_group: null, groups: [], is_group_generating: false, openGroupById: () => { },
  world_names: [], world_info: {}, selected_world_info: [], METADATA_KEY: 'world_info', loadWorldInfo, saveWorldInfo, getWorldInfoPrompt: async () => ({ worldInfoString: '', worldInfoBefore: '', worldInfoAfter: '', worldInfoDepth: [] }), updateWorldInfoList: async () => { }, reloadWorldInfoEditor: () => { },
  world_info_position: { before: 0, after: 1, ANTop: 2, ANBottom: 3, atDepth: 4, EMTop: 5, EMBottom: 6, outlet: 7 },
  getLocalVariable: vars.local.get, setLocalVariable: vars.local.set, getGlobalVariable: vars.global.get, setGlobalVariable: vars.global.set,
  secret_state: {}, SECRET_KEYS: {}, writeSecret: async () => { }, findSecret: async () => '', readSecretState: async () => { },
  tags: [], tag_map: {}, getTagsList: () => [], loader: { show: () => ({ hide: () => { } }), hide: () => { } }, showLoader: () => { }, hideLoader: () => { },
  accountStorage: { getItem: (k: string) => localStorage.getItem('st:' + k), setItem: (k: string, v: string) => localStorage.setItem('st:' + k, v), removeItem: (k: string) => localStorage.removeItem('st:' + k) },
  // regex/engine.js: 앱의 정규식으로
  regex_placement: { MD_DISPLAY: 0, USER_INPUT: 1, AI_OUTPUT: 2, SLASH_COMMAND: 3, WORLD_INFO: 5, REASONING: 6 },
  getRegexedString: (s: unknown, placement: number) => E.applyRegex(String(s ?? ''), { who: placement === 1 ? 'user' : 'ai', target: 'display', chat: cur.chat || undefined }),
  // lib/eventemitter.js · itemized-prompts.js
  EventEmitter: Emitter, itemizedPrompts: [], itemizedParams: [], loadItemizedPrompts: async () => { }, saveItemizedPrompts: async () => { }, findItemizedPromptSet: () => null,
  // lib.js
  DOMPurify, Handlebars, moment, showdown, Fuse, localforage, lodash: (globalThis as unknown as { _?: unknown })._, default: {},
});
// 같은 이름이 모듈마다 다른 뜻인 것
impl['scripts/macros/macro-system'] = { macros: slash.macros };
impl['scripts/personas'] = {
  getUserAvatars: async () => S.personas.map(p => p.id), getUserAvatar: (id: string) => avatarUrl('persona', String(id)),
  setUserAvatar: (id: string) => setPersona(String(id)), setPersonaDescription: () => { }, initPersonas: async () => { }, retriggerFirstMessageOnEmptyChat: async () => { },
};
common.Popper = { createPopper };
impl['lib'] = { default: { DOMPurify, Handlebars, moment, showdown, Fuse, localforage } };
// 값으로 내보내는 것 가운데 바뀌는 것 (대역 모듈의 let 이 다시 읽는다)
Object.defineProperties(common, {
  this_chid: { get: charIndex, enumerable: true }, name1: { get: name1, enumerable: true }, name2: { get: name2, enumerable: true },
  chat_metadata: { get: () => metaOf(cur.chat), enumerable: true }, user_avatar: { get: () => (cur.chat ? S.persona(cur.chat).id : ''), enumerable: true },
});
Object.defineProperty(common, 'world_names', { get: worldNames, enumerable: true });
Object.defineProperties(common, { groups: { get: groupNow, enumerable: true }, selected_group: { get: () => groupNow()[0]?.id ?? null, enumerable: true } });

/** 페르소나 바꾸기 (실리태번 setUserAvatar): 대화 중이면 이 대화의 페르소나로, 아니면 기본 페르소나로 */
async function setPersona(id: string) {
  if (!S.get('personas', id)) return;
  const c = cur.chat;
  if (c) { c.personaId = id; c.personaAuto = false; await S.save('chats', c, true); chatApi.redraw(); }
  else S.set({ activePersona: id });
  syncLive(); syncPark();
  void eventSource.emit(event_types.PERSONA_CHANGED, id); void eventSource.emit(event_types.SETTINGS_UPDATED);
}
/** 실리태번에 함께 실린 Popper 의 작은 대역: 떠 있는 메뉴를 단추 옆에 붙인다 (placement: top · bottom · left · right, -start · -end) */
function createPopper(ref: Element, pop: HTMLElement, o: { placement?: string } = {}) {
  const place = () => {
    if (!ref?.isConnected || !pop?.isConnected) return;
    const r = ref.getBoundingClientRect(), p = o.placement || 'bottom', st = pop.style, w = pop.offsetWidth, h = pop.offsetHeight, gap = 6;
    st.position = 'fixed'; st.margin = '0'; st.right = 'auto'; st.bottom = 'auto';
    let x = p.endsWith('-end') ? r.right - w : p.endsWith('-start') ? r.left : r.left + (r.width - w) / 2, y = p.startsWith('top') ? r.top - h - gap : r.bottom + gap;
    if (p.startsWith('left')) { x = r.left - w - gap; y = r.top; } else if (p.startsWith('right')) { x = r.right + gap; y = r.top; }
    st.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px'; st.top = Math.max(4, Math.min(y, innerHeight - h - 4)) + 'px';
  };
  place(); requestAnimationFrame(place); addEventListener('resize', place); addEventListener('scroll', place, true);
  return { state: {}, update: () => { place(); return Promise.resolve({}); }, forceUpdate: place, setOptions: (n: { placement?: string }) => { Object.assign(o, n || {}); place(); return Promise.resolve({}); }, destroy: () => { removeEventListener('resize', place); removeEventListener('scroll', place, true); } };
}
/** getContext(): 실리태번 확장이 가장 많이 쓰는 입구 */
export function getContext(): Obj {
  return {
    chat, characters, groups: groupNow(), name1: name1(), name2: name2(), characterId: charIndex(), groupId: groupNow()[0]?.id ?? null, chatId: cur.chat?.id, getCurrentChatId, getRequestHeaders,
    reloadCurrentChat: common.reloadCurrentChat, renameChat: async () => { }, saveSettingsDebounced, onlineStatus: 'Connected', maxContext: common.getMaxContextSize(), chatMetadata: metaOf(cur.chat),
    saveMetadataDebounced: common.saveMetadataDebounced, streamingProcessor: null, eventSource, eventTypes: event_types, event_types,
    addOneMessage: common.addOneMessage, deleteLastMessage: common.deleteLastMessage, deleteMessage: common.deleteMessage, generate: common.Generate, sendStreamingRequest: async () => { throw new Error('not supported'); }, sendGenerationRequest: async () => { throw new Error('not supported'); }, stopGeneration: common.stopGeneration,
    tokenizers: common.tokenizers, getTextTokens: common.getTextTokens, getTokenCount: common.getTokenCount, getTokenCountAsync: common.getTokenCountAsync,
    extensionPrompts, setExtensionPrompt, updateChatMetadata: common.updateChatMetadata, saveChat: common.saveChat, openCharacterChat: async () => { }, openGroupChat: async () => { }, saveMetadata: common.saveMetadata, sendSystemMessage: common.sendSystemMessage,
    activateSendButtons: () => { }, deactivateSendButtons: () => { }, saveReply: async () => { }, substituteParams, substituteParamsExtended: substituteParams,
    SlashCommandParser: slash.SlashCommandParser, SlashCommand: slash.SlashCommand, SlashCommandArgument: slash.SlashCommandArgument, SlashCommandNamedArgument: slash.SlashCommandNamedArgument, SlashCommandEnumValue: slash.SlashCommandEnumValue, ARGUMENT_TYPE: slash.ARGUMENT_TYPE,
    executeSlashCommandsWithOptions: slash.executeSlashCommandsWithOptions, registerSlashCommand: slash.registerSlashCommand, executeSlashCommands: common.executeSlashCommands, timestampToMoment: utils.timestampToMoment,
    registerHelper: () => { }, registerMacro: slash.registerMacro, unregisterMacro: slash.unregisterMacro, registerFunctionTool: () => { }, unregisterFunctionTool: () => { }, isToolCallingSupported: () => false, canPerformToolCalls: () => false, ToolManager: { registerFunctionTool: () => { }, unregisterFunctionTool: () => { }, isToolCallingSupported: () => false, tools: [] },
    registerDebugFunction: () => { }, renderExtensionTemplate, renderExtensionTemplateAsync, registerDataBankScraper: async () => { }, callPopup, callGenericPopup, showLoader: () => { }, hideLoader: async () => { },
    mainApi: 'openai', extensionSettings: extSettings, ModuleWorkerWrapper, getTokenizerModel: common.getTokenizerModel, generateQuietPrompt, generateRaw, generateRawData: generateRaw, writeExtensionField, writeExtensionFieldBulk: common.writeExtensionFieldBulk,
    getThumbnailUrl: common.getThumbnailUrl, selectCharacterById: () => { }, messageFormatting: common.messageFormatting, shouldSendOnEnter: () => true, isMobile: common.isMobile,
    t: common.t, translate: common.translate, getCurrentLocale: common.getCurrentLocale, addLocaleData: () => { }, tags: [], tagMap: {}, menuType: '', createCharacterData: {},
    Popup, POPUP_TYPE, POPUP_RESULT, chatCompletionSettings: {}, textCompletionSettings: {}, powerUserSettings: power_user, getCharacters: common.getCharacters, getOneCharacter: common.getOneCharacter,
    getCharacterCardFields: () => { const c = cur.chat?.charIds[0] ? S.get('chars', cur.chat.charIds[0]) : null; return { system: c?.systemPrompt || '', mesExamples: c?.mesExample || '', description: c?.description || '', personality: c?.personality || '', persona: cur.chat ? S.persona(cur.chat).description || '' : '', scenario: c?.scenario || '', jailbreak: c?.postHistory || '', version: c?.version || '', charDepthPrompt: c?.depthPrompt?.prompt || '', creatorNotes: c?.creatorNotes || '' }; },
    getCharacterSource: () => '', importFromExternalUrl: async () => { }, importTags: async () => { }, uuidv4: utils.uuidv4, humanizedDateTime: utils.humanizedDateTime,
    updateMessageBlock: common.updateMessageBlock, appendMediaToMessage: () => { }, scrollChatToBottom: common.scrollChatToBottom, scrollOnMediaLoad: () => { }, macros: slash.macros, messageFormatter: common.messageFormatting,
    variables: vars, loadWorldInfo, saveWorldInfo, reloadWorldInfoEditor: () => { }, updateWorldInfoList: async () => { }, convertCharacterBook: (b: unknown) => b, getWorldInfoPrompt: common.getWorldInfoPrompt, getWorldInfoNames: worldNames,
    getPresetManager: () => null, getChatCompletionModel: () => '', printMessages: common.printMessages, clearChat: async () => { }, unshallowCharacter: async () => { }, unshallowGroupMembers: async () => { },
    getExtensionManifest: common.getExtensionManifest, openThirdPartyExtensionMenu: () => { }, symbols: { ignore: Symbol('ignore') }, constants: {},
  };
}

// ════════ 앱에서 일어난 일 → 실리태번 이벤트 ════════
const here = (d: unknown) => { const c = (d as { chat?: Chat })?.chat; return !c || c === cur.chat; };
const afterPaint = (f: () => void) => requestAnimationFrame(() => requestAnimationFrame(f));
function bridge() {
  // 실리태번처럼 대화가 화면에 그려진 뒤에 알린다 (확장이 #chat .mes 를 찾아 꾸민다)
  on('chat:open', () => { chatDirty = true; charsDirty = true; syncLive(); syncPark(); const id = cur.chat?.id; afterPaint(() => { decorateNow(); void eventSource.emit(event_types.CHAT_CHANGED, id); }); });
  on<{ msg?: Msg; chat?: Chat }>('message:sent', d => { if (!here(d)) return; chatDirty = true; const i = idxOf(d?.msg); void eventSource.emit(event_types.MESSAGE_SENT, i); afterPaint(() => { decorateNow(); void eventSource.emit(event_types.USER_MESSAGE_RENDERED, i); }); });
  on<{ msg?: Msg; chat?: Chat; type?: string }>('message:received', d => { if (!here(d)) return; chatDirty = true; const i = idxOf(d?.msg), ty = d?.type || 'normal'; void eventSource.emit(event_types.MESSAGE_RECEIVED, i, ty); afterPaint(() => { decorateNow(); void eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, i, ty); }); });
  on<{ msg?: Msg; chat?: Chat }>('message:edited', d => { if (!here(d)) return; chatDirty = true; const i = idxOf(d?.msg); void eventSource.emit(event_types.MESSAGE_EDITED, i).then(() => eventSource.emit(event_types.MESSAGE_UPDATED, i)); });
  on<{ msg?: Msg; chat?: Chat }>('message:swiped', d => { if (!here(d)) return; chatDirty = true; void eventSource.emit(event_types.MESSAGE_SWIPED, idxOf(d?.msg)); });
  on('message:deleted', () => { chatDirty = true; void eventSource.emit(event_types.MESSAGE_DELETED, cur.msgs.length); });
  on('message:trashed', () => { chatDirty = true; });
  on('msgs:wrote', () => { chatDirty = true; });
  on<{ type?: string }>('generate:start', d => { void eventSource.emit(event_types.GENERATION_STARTED, d?.type || 'normal', {}, false); });
  on('generate:end', () => { void eventSource.emit(event_types.GENERATION_ENDED, cur.msgs.length); });
  on('settings', () => { void eventSource.emit(event_types.SETTINGS_UPDATED); });
  on('chars', () => { charsDirty = true; syncLive(); syncPark(); });
  on('personas', () => { syncLive(); syncPark(); });
  // 보낼 프롬프트가 다 모였다: 확장이 메시지 배열을 그 자리에서 고칠 수 있다 (실리태번 CHAT_COMPLETION_PROMPT_READY)
  on<{ messages?: unknown[] }>('prompt:ready', d => { if (Array.isArray(d?.messages)) void eventSource.emit(event_types.CHAT_COMPLETION_PROMPT_READY, { chat: d.messages, dryRun: false }); });
  X.prompt = X.prompt.filter(p => p.owner !== OWNER);
  X.prompt.push({ owner: OWNER, fn: () => promptPieces() });
  // 생성 직전 끼어들기 (매니페스트의 generate_interceptor): 대화 사본을 넘긴다 — 확장이 주입할 글(setExtensionPrompt)을 정하는 데 쓴다
  X.before = X.before.filter(p => p.owner !== OWNER);
  X.before.push({ owner: OWNER, fn: async ({ type, signal }: { type?: string; signal?: AbortSignal }) => {
    for (const name of interceptors) { const f = (globalThis as unknown as Obj)[name]; if (typeof f !== 'function') continue; try { ensureChat(); await f(structuredClone(stChat), common.getMaxContextSize(), () => { }, type || 'normal', signal); } catch (e) { console.warn('[실리 확장] 생성 전 처리', name, e); } }
  } });
}
const interceptors: string[] = [];

// ════════ 실리태번 화면 자리 ════════
// 확장은 #extensions_settings(설정) · #extensionsMenu(마법봉 메뉴) · #message_template(메시지 단추) · #send_textarea(입력창) · #chat .mes 를 찾는다
export const dom = { settings: null as HTMLElement | null, settings2: null as HTMLElement | null, menu: null as HTMLElement | null, park: null as HTMLElement | null, left: null as HTMLElement | null, right: null as HTMLElement | null };
function scaffold() {
  if (dom.park) return;
  const park = document.createElement('div'); park.id = 'dl-st-park'; park.hidden = true;
  park.innerHTML = '<div id="extensions_settings" class="extension_container"></div><div id="extensions_settings2" class="extension_container"></div><div id="extensionsMenu" class="options-content"></div>'
    + '<div id="message_template"><div class="mes" mesid="" ch_name="" is_user="false" is_system="false"><div class="mesAvatarWrapper"><div class="avatar"><img src="" alt=""></div></div><div class="mes_block"><div class="ch_name flex-container justifySpaceBetween"><div class="flex-container flex1 alignitemscenter"><span class="name_text"></span></div><div class="mes_buttons"><div class="extraMesButtons"></div></div></div><div class="mes_reasoning_details"></div><div class="mes_text"></div><div class="mes_img_container"></div><div class="mes_file_container"></div></div></div></div>'
    + '<div id="top-settings-holder"></div><div id="top-bar"></div><div id="sheld"></div><div id="form_sheld"><div id="send_form"></div></div><div id="leftSendForm"></div><div id="rightSendForm"></div><div id="data_bank_wand_container"></div>'
    // 실리태번 본체의 고정 요소들: 확장이 불러오는 순간 찾는다 (없으면 null 오류로 불러오기가 멈춘다). 값은 지금 대화 · 캐릭터 · 페르소나로 맞춰 둔다 (syncPark)
    + '<div id="chat" class="dl-st-chat-park"></div><div id="form_create"><div id="avatar-and-name-block"><input id="avatar_url_pole" value=""><input id="character_name_pole" value=""></div><textarea id="description_textarea"></textarea><textarea id="personality_textarea"></textarea><textarea id="scenario_pole"></textarea><textarea id="firstmessage_textarea"></textarea><textarea id="mes_example_textarea"></textarea><textarea id="creator_notes_textarea"></textarea></div>'
    + '<div id="user_avatar_block"></div><div id="persona_description_wrap"><textarea id="persona_description"></textarea></div><input id="your_name" value=""><div id="rm_print_characters_block"></div><div id="rm_extensions_block"></div><div id="WorldInfo"></div><div id="world_info"></div><div id="bg1"></div><div id="options"><div class="options-content"></div></div><div id="extensionsMenuButton"></div>'
    + '<div id="expression-wrapper"><div id="expression-holder"></div></div><div id="visual-novel-wrapper"></div><div id="character_popup"></div><div id="shadow_popup"></div><div id="dialogue_popup"></div><div id="api_button"></div><div id="option_regenerate"></div><div id="option_continue"></div><div id="mes_continue"></div><div id="mes_stop"></div><div id="mes_impersonate"></div><div id="zoomed_avatar_template"></div><div id="group_member_template"></div>';
  document.body.append(park);
  const moving = document.createElement('div'); moving.id = 'movingDivs'; document.body.append(moving);
  dom.park = park; dom.settings = park.querySelector('#extensions_settings'); dom.settings2 = park.querySelector('#extensions_settings2'); dom.menu = park.querySelector('#extensionsMenu'); dom.left = park.querySelector('#leftSendForm'); dom.right = park.querySelector('#rightSendForm'); dom.left?.classList.add('dl-st-side'); dom.right?.classList.add('dl-st-side');
  // 실리태번 설정 서랍(.inline-drawer): 머리를 누르면 펼치고 접는다 (실리태번 본체가 하던 일)
  document.addEventListener('click', e => {
    const max = (e.target as Element | null)?.closest?.('#movingDivs .inline-drawer-maximize, #movingDivs .floating_panel_maximize');
    if (max) { max.closest('#movingDivs > *')?.classList.toggle('dl-st-max'); return; }
    const head = (e.target as Element | null)?.closest?.('.inline-drawer-toggle'); if (!head) return;
    const box = head.closest('.inline-drawer'), body = box?.querySelector<HTMLElement>(':scope > .inline-drawer-content'); if (!body) return;
    const open = body.style.display === 'block' || getComputedStyle(body).display !== 'none'; body.style.display = open ? 'none' : 'block';
    const ic = head.querySelector('.inline-drawer-icon'); ic?.classList.toggle('down', open); ic?.classList.toggle('up', !open); ic?.classList.toggle('fa-circle-chevron-down', open); ic?.classList.toggle('fa-circle-chevron-up', !open);
  });
}
const avatarUrl = (kind: 'avatar' | 'persona', id: string) => kind === 'persona' ? `/User Avatars/${encodeURIComponent(id)}` : `/thumbnail?type=avatar&file=${encodeURIComponent(id)}`;
/** 숨은 실리태번 요소의 값을 지금 대화 · 캐릭터 · 페르소나로 (확장이 읽고 · 바뀌는 것을 지켜본다) */
function syncPark() {
  const park = dom.park; if (!park) return;
  const c = cur.chat?.charIds[0] ? S.get('chars', cur.chat.charIds[0]) : null, me = cur.chat ? S.persona(cur.chat) : S.personas[0];
  const set = (sel: string, v: string) => { const el = park.querySelector<HTMLInputElement | HTMLTextAreaElement>(sel); if (!el || el.value === v) return; el.value = v; if (el instanceof HTMLInputElement) el.setAttribute('value', v); };
  set('#avatar_url_pole', c?.id || ''); set('#character_name_pole', c?.name || ''); set('#description_textarea', c?.description || ''); set('#personality_textarea', c?.personality || ''); set('#scenario_pole', c?.scenario || '');
  set('#firstmessage_textarea', c?.firstMes || ''); set('#mes_example_textarea', c?.mesExample || ''); set('#creator_notes_textarea', c?.creatorNotes || ''); set('#persona_description', me?.description || ''); set('#your_name', me?.name || '');
  const block = park.querySelector('#user_avatar_block'); if (block) {
    const want = S.personas.map(p => `${p.id}:${p.id === me?.id ? 1 : 0}`).join('|');
    if (block.getAttribute('data-sig') !== want) { block.setAttribute('data-sig', want); block.innerHTML = S.personas.map(p => `<div class="avatar-container${p.id === me?.id ? ' selected' : ''}" imgfile="${p.id}" data-avatar-id="${p.id}"><div class="avatar"><img src="${avatarUrl('persona', p.id)}" alt=""></div><div class="ch_name">${p.name.replace(/</g, '&lt;')}</div></div>`).join(''); }
  }
  power_user.personas = Object.fromEntries(S.personas.map(p => [p.id, p.name])); power_user.persona_descriptions = Object.fromEntries(S.personas.map(p => [p.id, { description: p.description || '', position: 0 }])); power_user.default_persona = S.personas[0]?.id || null;
}
// 확장이 #chat 에 건 감시(MutationObserver): 앱의 대화 칸은 화면을 오갈 때마다 새로 생기므로, 새 칸에도 같은 감시를 건다
// 실리태번은 확장이 준비된 뒤에 대화를 #chat 에 붙이므로 확장은 메시지가 「붙는」 것을 보고 꾸민다. 앱은 대화를 먼저 그려 두므로,
// 이미 있던 메시지는 확장이 준비된 뒤(받아 오던 것이 끝난 뒤) 붙은 것처럼 한 번 알려 준다 — 한 메시지를 같은 감시에 두 번 알리지 않는다
type Watch = [MutationObserver, MutationObserverInit];
const chatWatch: Watch[] = [];
const moCb = new WeakMap<MutationObserver, MutationCallback>(), told = new WeakMap<MutationObserver, WeakSet<Node>>();
const toldOf = (o: MutationObserver) => { let w = told.get(o); if (!w) told.set(o, w = new WeakSet()); return w; };
let liveChat: Element | null = null;
function patchObserve() {
  const Native = window.MutationObserver, orig = Native.prototype.observe;
  if ((orig as { dl?: boolean }).dl) return;
  class DLObserver extends Native {
    constructor(cb: MutationCallback) { super((recs, o) => { for (const r of recs) for (const n of r.addedNodes) toldOf(o).add(n); return cb(recs, o); }); moCb.set(this, cb); }
  }
  (window as unknown as Obj).MutationObserver = DLObserver;
  const patched = function (this: MutationObserver, target: Node, opts?: MutationObserverInit) {
    if (target instanceof Element && target.id === 'chat') { const w: Watch = [this, opts || {}]; chatWatch.push(w); if (liveChat && liveChat !== target) orig.call(this, liveChat, opts); if (liveChat) tellLater(w); }
    return orig.call(this, target, opts);
  };
  (patched as { dl?: boolean }).dl = true; (patched as { orig?: unknown }).orig = orig;
  Native.prototype.observe = patched;
}
const tellQ = new Set<Watch>(); let tellTimer = 0;
/** 확장이 받아 오던 것(jQuery 요청)이 끝나고 잠깐 뒤에 알린다 — 그 사이에 확장이 듣는 귀를 단다 */
function tellLater(w: Watch) {
  tellQ.add(w); if (tellTimer) return;
  let quiet = 0, n = 0;
  const tick = () => { const busy = Number(((window as unknown as Obj).jQuery as { active?: number } | undefined)?.active || 0) > 0; quiet = busy ? 0 : quiet + 1; if (quiet >= 2 || ++n > 100) { tellTimer = 0; tellNow(); } else tellTimer = window.setTimeout(tick, 40); };
  tellTimer = window.setTimeout(tick, 40);
}
function tellNow() {
  const box = liveChat; if (!box?.isConnected) { tellQ.clear(); return; }
  for (const w of [...tellQ]) {
    tellQ.delete(w); const [o, opts] = w, cb = moCb.get(o); if (!cb || !opts.childList) continue;
    const seen = toldOf(o);
    for (const n of box.querySelectorAll(':scope > .mes')) {
      if (seen.has(n)) continue; seen.add(n);
      const rec = { type: 'childList', target: box, addedNodes: [n], removedNodes: [], previousSibling: n.previousSibling, nextSibling: n.nextSibling, attributeName: null, attributeNamespace: null, oldValue: null };
      try { cb([rec as unknown as MutationRecord], o); } catch (e) { console.warn('[실리 확장] 메시지를 알리다 오류', e); }
    }
  }
}
/** 대화 화면의 요소에 실리태번 이름을 붙인다 (확장이 #chat .mes[mesid] · .mes_text · #send_textarea 를 찾게) — 그 자리에서 바로 (한 프레임 늦으면 단추가 뒤늦게 생긴다) */
function decorateNow() {
  const box = ui.msgs;
  if (box && box !== liveChat && box.isConnected) {   // 새 대화 칸: 숨은 자리의 이름을 넘기고, 확장의 감시를 옮긴다
    const park = dom.park?.querySelector('.dl-st-chat-park'); if (park) park.id = '';
    if (!box.id) box.id = 'chat'; liveChat = box;
    const orig = ((MutationObserver.prototype.observe as { orig?: MutationObserver['observe'] }).orig) || MutationObserver.prototype.observe;
    for (const [o, opts] of chatWatch) { try { orig.call(o, box, opts); } catch { } }
    for (const w of chatWatch) tellLater(w);
  }
  const tpl = dom.park?.querySelector('#message_template .extraMesButtons'), extra = tpl && tpl.children.length ? tpl : null;
  if (box) {
    const ix = new Map(cur.msgs.map((m, i) => [m.id, i]));
    for (const art of box.querySelectorAll<HTMLElement>('article.msg[data-id]')) {
      const i = ix.get(art.dataset.id || ''); if (i == null) continue; const m = cur.msgs[i];
      if (!art.classList.contains('mes')) art.classList.add('mes');
      if (art.getAttribute('mesid') !== String(i)) { art.setAttribute('mesid', String(i)); art.setAttribute('ch_name', m.role === 'user' ? name1() : charName(m)); art.setAttribute('is_user', String(m.role === 'user')); art.setAttribute('is_system', String(m.role === 'system' || !!m.hidden)); }
      art.querySelector('.msg-body:not(.mes_text)')?.classList.add('mes_text');
      if (!art.querySelector(':scope > .mesAvatarWrapper')) { const w = document.createElement('div'); w.className = 'mesAvatarWrapper'; const src = m.role === 'user' ? avatarUrl('persona', cur.chat ? S.persona(cur.chat).id : '') : m.role === 'assistant' ? avatarUrl('avatar', m.charId) : 'img/five.png'; w.innerHTML = `<div class="avatar"><img src="${src}" alt=""></div>`; art.prepend(w); }
      if (extra) for (const tools of art.querySelectorAll<HTMLElement>('.msg-tools')) if (!tools.querySelector(':scope > .extraMesButtons')) { const c = extra.cloneNode(true) as HTMLElement; tools.append(c); }
    }
  }
  const inp = ui.input; if (inp && inp.id !== 'send_textarea' && !document.getElementById('send_textarea')) inp.id = 'send_textarea';
  // 입력창 양옆 자리 (#leftSendForm · #rightSendForm): 확장이 붙인 단추(빠른 페르소나 등)가 앱의 입력창에 보이게 옮겨 둔다
  const cbox = document.querySelector('.composer-box'), ta = cbox?.querySelector('textarea');
  for (const [el, at] of [[dom.left, ta], [dom.right, cbox?.querySelector('.send')]] as [HTMLElement | null, Element | null | undefined][]) {
    if (!el) continue;
    if (cbox && at && at.parentElement === cbox) { if (el.nextElementSibling !== at) cbox.insertBefore(el, at); }
    else if (!el.isConnected || !el.closest('.composer-box')?.isConnected) dom.park?.append(el);
  }
  const send = document.querySelector<HTMLElement>('.composer-box .send'); if (send && !document.getElementById('send_but')) send.id = 'send_but';
}
let watching = false;
function watchDom() {
  if (watching) return; watching = true;
  new MutationObserver(recs => { if (!document.getElementById('page')?.classList.contains('page-chat')) return; for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1 && ((n as Element).matches('article.msg, .msgs, textarea, .composer-box, .msg-tools, .msg-body') || (n as Element).querySelector('article.msg, .msgs, textarea, .msg-tools'))) { decorateNow(); return; } }).observe(document.body, { childList: true, subtree: true });
  decorateNow();
}

// ════════ 바깥 라이브러리 · 전역 ════════
const loadScript = (src: string) => new Promise<void>((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('불러오지 못함: ' + src)); document.head.append(s); });
async function globals() {
  const w = window as unknown as Obj;
  if (!w.jQuery) await loadScript(new URL('vendor/jquery.min.js', document.baseURI).href);
  if (!w._) await loadScript(new URL('vendor/lodash.min.js', document.baseURI).href).catch(() => { });
  common.lodash = w._;
  const $ = w.jQuery as Obj;
  // 실리태번에 함께 실린 jQuery 플러그인: 없으면 그냥 지나간다 (확장이 부르다 멈추지 않게)
  for (const p of ['sortable', 'draggable', 'resizable', 'droppable', 'select2', 'tooltip', 'autocomplete', 'transition', 'datepicker']) if (!$.fn[p]) $.fn[p] = function (this: unknown) { return this; };
  w.$ ||= $; w.toastr = toastr; w.DOMPurify ||= DOMPurify; w.showdown ||= showdown; w.moment ||= moment; w.Handlebars ||= Handlebars; w.Fuse ||= Fuse; w.localforage ||= localforage;
  w.SillyTavern = { getContext, libs: { DOMPurify, Handlebars, moment, showdown, Fuse, localforage, lodash: w._ } };
  w.callPopup = callPopup; w.callGenericPopup = callGenericPopup; w.eventSource = eventSource; w.event_types = event_types;
  // 실리태번 화면이 쓰는 아이콘 (Font Awesome): 확장 단추 · 메뉴가 이 아이콘을 쓴다
  if (!document.querySelector('link[data-st-fa]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.2/css/all.min.css'; l.dataset.stFa = '1'; document.head.append(l); }
}

/** 실리태번의 마법봉 메뉴(#extensionsMenu): 입력창 + 메뉴의 「실리 확장 메뉴」로 연다. 고르면 닫힌다 */
function wand() {
  X.composer = X.composer.filter(x => x.owner !== OWNER);
  X.composer.push({ owner: OWNER, id: 'st-wand', get label() { return t('stext.wand'); }, icon: 'sparkle', run: () => {
    const m = dom.menu; if (!m) return;
    if (!m.children.length) { toast(t('stext.wandEmpty')); return; }
    m.classList.add('dl-st-wand');
    const h = modal({ title: t('stext.wand'), body: m, onClose: () => { m.classList.remove('dl-st-wand'); dom.park?.append(m); } });
    const pick = (e: Event) => { if ((e.target as Element).closest('.list-group-item, .extensionsMenuExtension, [id]')) { m.removeEventListener('click', pick); setTimeout(() => h.close(), 0); } };
    m.addEventListener('click', pick);
  } });
}

// ════════ 확장 목록 · 불러오기 ════════
let listMemo: Promise<StExt[]> | null = null;
export const list = (fresh = false): Promise<StExt[]> => (!fresh && listMemo) || (listMemo = Server.get('stext/list').then(r => r.ok ? r.json() as Promise<StExt[]> : []).catch(() => []));
export const enabledMap = () => ((S.settings as unknown as { stExts?: Record<string, boolean> }).stExts || {});
const loaded = new Set<string>();
let started: Promise<void> | null = null;
/** 켜 둔 실리태번 확장을 불러온다 (한 번). 앱을 켤 때 · 처음 켤 때 */
export function start(): Promise<void> {
  return started ||= (async () => {
    (globalThis as unknown as Obj).__dlST = R;
    void loadCss('stext.css'); patchObserve(); scaffold(); syncPark(); await globals(); bridge(); watchDom(); syncLive(); wand();
    await eventSource.emit(event_types.APP_INITIALIZED);
    const on = enabledMap(), items = (await list(true)).filter(x => on[x.name] && x.manifest).sort((a, b) => (Number(a.manifest!.loading_order) || 0) - (Number(b.manifest!.loading_order) || 0));
    for (const it of items) await loadOne(it);
    await eventSource.emit(event_types.EXTENSIONS_FIRST_LOAD); await eventSource.emit(event_types.EXTENSION_SETTINGS_LOADED);
    await eventSource.emit(event_types.SETTINGS_LOADED_AFTER, {}); await eventSource.emit(event_types.SETTINGS_LOADED);
    await eventSource.emit(event_types.APP_READY);
    if (cur.chat) void eventSource.emit(event_types.CHAT_CHANGED, cur.chat.id);
    emit('stext:changed');
  })();
}
/** 확장 하나를 불러온다 (실리태번처럼 CSS 를 붙이고 js 를 모듈로 import) */
export async function loadOne(it: StExt) {
  if (loaded.has(it.name)) return; loaded.add(it.name);
  const m = it.manifest || {}, base = `/scripts/extensions/third-party/${encodeURIComponent(it.name)}/`;
  try {
    if (m.css) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = base + m.css; l.dataset.stExt = it.name; document.head.append(l); }
    if (m.generate_interceptor) interceptors.push(m.generate_interceptor);
    if (m.js) await import(/* @vite-ignore */ base + m.js);
    status.set(it.name, { ok: true });
  } catch (e) { console.error('[실리 확장]', it.name, e); status.set(it.name, { ok: false, error: (e as Error)?.message || String(e) }); }
  emit('stext:changed');
}
export const isLoaded = (name: string) => loaded.has(name);
/** 대화의 msgText 를 실리태번 꼴 없이 바로 쓰고 싶을 때 (도움말 · 시험용) */
export const debugText = (m: Msg) => msgText(m);
