// 캐릭터 에셋의 무거운 일: 올리기 · 이름 정리 · 대화 점검 · 정리 · 내보내기/가져오기. 작업실 · 갤러리 · 명령에서만 쓴다 (켤 때 싣지 않게 logic.ts 에서 떼어 냈다)
import type { CharX } from '../addons/types';
import type { Msg } from '../lib/types';
import { errMsg } from '../addons/parts';
import * as libAssets from '../lib/assets';
import type { AssetRec, How } from '../lib/assets';
import { confirmBox, toast } from '../ui';
import { bytesToDataURL, mimeOf, readDataURL, S, DB, dataURLToBytes, download, pickFiles, newRegex, sleep } from '../lib/core';
import { t } from '../i18n';
import { A, EXT, STYLES, cfg, extOf, presetName, presetOf, refreshChat, safeDecode, safeFile, save, type AssetsCfg } from './logic';

interface ZipFile { name: string; data: Uint8Array }
// ════════ 올리기 ════════
// 일: 몇 개 중 몇 개 · 실패 수 · 멈추기. 화면(진행 막대)은 jobState 를 지켜본다
export interface Job { label: string; total: number; done: number; fail: number; stop: boolean; end?: string }
let job: Job | null = null; const jobSubs = new Set<() => void>();
const ping = (j: Job | null) => { job = j; for (const f of jobSubs) f(); };
export const jobState = { get: () => job, sub: (f: () => void) => { jobSubs.add(f); return () => { jobSubs.delete(f); }; } };
export const stopJob = () => { if (job && !job.end) ping({ ...job, stop: true }); };
const MANIFEST = '_dreamland-assets.json';
interface Manifest { files: { name: string; ver?: string; disabled?: boolean; aliases?: string[] }[] }
interface UpItem { fileName: string; mime: string; load(): Promise<string> }
/** 고른 파일(이미지 · ZIP)을 한 줄로 펼친다. 같은 이름은 뒤의 것 하나만. ZIP 에 든 목록표(별칭 · 꺼짐)도 읽는다 */
async function gather(files: File[]): Promise<{ items: UpItem[]; meta: Manifest | null }> {
  const out = new Map<string, UpItem>(); let meta: Manifest | null = null;
  const put = (it: UpItem) => { const k = A().cleanName(it.fileName); if (!k) return; out.delete(k); out.set(k, it); };
  for (const f of files) {
    if (/\.zip$/i.test(f.name) || /zip/.test(f.type || '')) {
      for (const z of await libAssets.unzip(await f.arrayBuffer())) {
        const base = z.name.split('/').pop() || '';
        if (base === MANIFEST) { try { const j = JSON.parse(new TextDecoder().decode(z.data)); if (Array.isArray(j?.files)) meta = j; } catch { /* 목록표가 깨졌으면 그림만 */ } continue; }
        if (A().IMG.test(z.name) && !/(^|\/)(__MACOSX\/|\._)/.test(z.name)) put({ fileName: base, mime: mimeOf(z.name), load: async () => bytesToDataURL(z.data, mimeOf(z.name)) });
      }
    } else if (f.type?.startsWith('image/') || A().IMG.test(f.name)) put({ fileName: f.name, mime: f.type || mimeOf(f.name), load: () => readDataURL(f) });
  }
  return { items: [...out.values()], meta };
}
/** PNG · JPEG 를 WebP 로 (더 커지면 원본을 쓴다. GIF 는 건드리지 않는다). ZIP 안의 그림도 같다 */
function toWebp(dataUrl: string, mime: string): Promise<string> {
  if (!cfg().webp || !/image\/(png|jpe?g)/.test(mime)) return Promise.resolve(dataUrl);
  return new Promise(res => {
    const img = new Image();
    img.onload = () => { try { const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight; cv.getContext('2d')!.drawImage(img, 0, 0); const out = cv.toDataURL('image/webp', 0.9); res(out.startsWith('data:image/webp') && out.length < dataUrl.length ? out : dataUrl); } catch { res(dataUrl); } };
    img.onerror = () => res(dataUrl); img.src = dataUrl;
  });
}
/** 그림 · ZIP 을 한 보관함(버전)에 넣는다: 겹치는 이름은 먼저 묻고, 셋씩 나눠 읽고 저장하며, 실패한 것은 한 번 더 해 본다. 중간에 멈출 수 있다 */
export async function upload(owner: string, ver: string, files: File[], label = ''): Promise<number> {
  const As = A();
  if (job && !job.end) { toast(t('assets.up.busy')); return 0; }
  let got: Awaited<ReturnType<typeof gather>>;
  try { got = await gather(files); } catch (e) { toast(t('assets.up.readFail', { error: errMsg(e) }), 'err'); return 0; }
  const items = got.items; if (!items.length) { toast(t('assets.up.noImages')); return 0; }
  await As.load([owner]);
  if (cfg().confirmOverwrite) {
    const have = new Set(As.inVer(owner, ver).map(a => a.name)), dup = items.map(i => As.cleanName(i.fileName)).filter(n => have.has(n));
    if (dup.length && !(await confirmBox(t('assets.up.overwriteAsk', { count: dup.length, names: dup.slice(0, 5).join(', '), more: dup.length > 5 ? t('assets.up.more', { count: dup.length - 5 }) : '' }), t('assets.up.overwrite'), true))) return 0;
  }
  ping({ label: label || t('assets.up.label'), total: items.length, done: 0, fail: 0, stop: false });
  const one = async (it: UpItem) => {
    for (let tries = 0; ; tries++) {
      try { const data = await toWebp(await it.load(), it.mime); if (!data) throw new Error(t('assets.up.emptyFile')); await As.add(owner, it.fileName, data, { ver }); return true; }
      catch (e) { if (tries >= 1) { console.warn('[에셋 올리기]', it.fileName, e); return false; } await sleep(250); }
    }
  };
  let n = 0;
  for (let i = 0; i < items.length && !job?.stop; i += 3) {
    const res = await Promise.all(items.slice(i, i + 3).map(one)), fail = res.filter(ok => !ok).length;
    n += res.length - fail; if (job) ping({ ...job, done: Math.min(items.length, i + 3), fail: job.fail + fail });
  }
  // ZIP 에 든 목록표: 별칭 · 꺼 둔 상태를 되살린다
  if (got.meta) for (const f of got.meta.files) {
    const a = As.inVer(owner, ver).find(x => x.name === As.cleanName(f.name)); if (!a) continue;
    const al = As.cleanAliases(Array.isArray(f.aliases) ? f.aliases : [], a.name);
    if (al.length || f.disabled) await As.update({ ...a, ...(al.length ? { aliases: [...new Set([...(a.aliases || []), ...al])] } : {}), disabled: !!f.disabled });
  }
  const fail = job?.fail || 0, stopped = !!job?.stop;
  ping(job ? { ...job, end: stopped ? t('assets.up.stopped', { count: n }) : t('assets.up.done', { count: n }) + (fail ? t('assets.up.doneFail', { count: fail }) : '') } : null);
  setTimeout(() => { if (job?.end) ping(null); }, 2400);
  toast(stopped ? t('assets.up.stopped', { count: n }) : t('assets.up.done', { count: n }) + (fail ? t('assets.up.doneFail', { count: fail }) : ''), n ? 'ok' : 'err');
  refreshChat();
  return n;
}
/** 붙여 넣은 그림: 이름이 image.png 같은 것뿐이면 붙일 이름을 받는다 (ask 가 null 이면 그만둔다) */
export async function namePasted(files: File[], ask: (suggest: string) => Promise<string | null>): Promise<File[] | null> {
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(2, 12), out: File[] = [];
  for (const [i, f] of files.entries()) {
    const ext = EXT[f.type] || (f.name.split('.').pop() || 'png').toLowerCase(), plain = !f.name || /^(image|clipboard|screenshot|blob)([\s_\-.(\d)]*)\.\w+$/i.test(f.name);
    let base = plain ? `pasted_${stamp}${files.length > 1 ? '_' + (i + 1) : ''}` : f.name.replace(/\.[^.]+$/, '');
    if (files.length === 1) { const v = await ask(base); if (v == null) return null; base = A().cleanName(v) || base; }
    out.push(new File([f], `${base}.${ext}`, { type: f.type || mimeOf('x.' + ext) }));
  }
  return out;
}
export async function uploadFromUrl(owner: string, ver: string, rawUrl: string, label?: string): Promise<number> {
  const url = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) { toast(t('assets.up.needHttp'), 'err'); return 0; }
  let blob: Blob;
  try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); blob = await r.blob(); }
  catch (e) { toast(t('assets.up.fetchFail', { error: errMsg(e) }), 'err'); return 0; }
  const fromUrl = safeDecode(url.split(/[?#]/)[0].split('/').pop() || '');
  const mime = blob.type?.startsWith('image/') ? blob.type : A().IMG.test(fromUrl) ? mimeOf(fromUrl) : '';
  if (!mime) { toast(t('assets.up.notImage'), 'err'); return 0; }
  // 받은 그림의 실제 형식으로 확장자를 붙인다 (jpg · webp · gif 를 png 로 적지 않게)
  const name = (label || A().keyOf(fromUrl) || 'image') + '.' + (EXT[mime] || 'png');
  return upload(owner, ver, [new File([blob], name, { type: mime })]);
}

// ════════ 이름 정돈 ════════
export type TidyKey = 'space' | 'special' | 'clean' | 'lower' | 'dot' | 'bare';
export type TidyOpt = Record<TidyKey, boolean>;
/** [키, 이름 키, 설명 키, 기본값] */
export const TIDY: [TidyKey, string, string, boolean][] = [['space', 'assets.tidy.space', 'assets.tidy.spaceHint', true], ['special', 'assets.tidy.special', 'assets.tidy.specialHint', true], ['clean', 'assets.tidy.clean', 'assets.tidy.cleanHint', true], ['lower', 'assets.tidy.lower', 'assets.tidy.lowerHint', true], ['dot', 'assets.tidy.dot', 'assets.tidy.dotHint', true], ['bare', 'assets.tidy.bare', 'assets.tidy.bareHint', false]];
export function tidyName(name: string, o: TidyOpt): string {
  let b = name;
  if (o.space) b = b.replace(/\s+/g, '_');
  if (o.dot) b = b.replace(/\./g, '_');
  if (o.special) b = b.replace(o.dot ? /[^\w가-힣ㄱ-ㅎㅏ-ㅣ぀-ヿ一-鿿_-]/g : /[^\w가-힣ㄱ-ㅎㅏ-ㅣ぀-ヿ一-鿿_.-]/g, '');
  if (o.clean) b = b.replace(/_+/g, '_').replace(/^_|_$/g, '');
  if (o.lower) b = b.toLowerCase();
  if (o.bare) b = b.replace(/([a-zA-Z가-힣])(\d+)$/, '$1_$2');
  return b;
}
export interface TidyStep { a: AssetRec; n: string; clash: boolean }
/** 바뀔 이름 미리 보기: 다른 파일과 이름이 겹치면(대소문자만 달라도) 건너뛴다. 한 줄을 고쳐 쓰는 것이라 별칭 · 꺼짐은 그대로 따라간다 */
export function tidyPlan(list: AssetRec[], o: TidyOpt): TidyStep[] {
  const low = (s: string) => s.toLowerCase(), taken = new Map(list.map(a => [low(a.name), a.id])), out: TidyStep[] = [];
  for (const a of list) {
    const n = tidyName(a.name, o); if (!n || n === a.name) continue;
    const owner = taken.get(low(n)), clash = owner !== undefined && owner !== a.id;
    if (!clash) { if (taken.get(low(a.name)) === a.id) taken.delete(low(a.name)); taken.set(low(n), a.id); }
    out.push({ a, n, clash });
  }
  return out;
}

// ════════ 대화 점검 ════════
export interface Inspect { msgs: number; withTags: number; total: number; used: [string, number][]; near: { name: string; file: string; how: How; n: number }[]; miss: { name: string; n: number; cand: AssetRec[] }[]; unused: string[] }
/** 이 대화에 나온 태그: 몇 개 · 어떤 이름이 많이 쓰였나 · 비슷한 이름으로 찾은 것 · 못 찾은 이름(과 후보) · 한 번도 안 쓰인 키워드 */
export function inspect(msgs: Msg[], owners: string[]): Inspect {
  const As = A(), used = new Map<string, number>(), near = new Map<string, Inspect['near'][number]>(), miss = new Map<string, number>(); let total = 0, withTags = 0;
  for (const m of msgs) {
    const tags = As.tags(m.swipes?.[m.sw]?.text || ''); if (!tags.length) continue; withTags++;
    for (const name of tags) {
      total++; const h = As.match(owners, name);
      if (!h) { miss.set(name, (miss.get(name) || 0) + 1); continue; }
      const b = As.baseOf(h.main.name); used.set(b, (used.get(b) || 0) + 1);
      if (h.how !== 'exact' && h.how !== 'group') { const k = As.lookKey(name), v = near.get(k) || { name, file: h.main.name, how: h.how, n: 0 }; v.n++; near.set(k, v); }
    }
  }
  const all = [...new Set(owners.flatMap(o => As.active(o)).map(a => As.baseOf(a.name)))];
  return { msgs: msgs.length, withTags, total, used: [...used].sort((a, b) => b[1] - a[1]), near: [...near.values()].sort((a, b) => b.n - a.n),
    miss: [...miss].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n, cand: As.suggest(owners, name) })), unused: all.filter(b => !used.has(b)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) };
}

// ════════ 정리 ════════
export interface Cleanup { gone: string[]; links: string[]; orphan: [string, string][]; ui: number }
/** 남은 것: 지워진 캐릭터의 설정 · 지워진 캐릭터를 가리키는 링크 · 주인 없는 그림(지워진 캐릭터 · 페르소나의 에셋) · 사라진 대상을 가리키는 화면 기억 */
export async function cleanupPlan(): Promise<Cleanup> {
  const c = cfg(), has = (k: 'chars' | 'personas', id?: string) => !!id && !!S.get(k, id);
  const gone = Object.keys(c.chars).filter(id => !has('chars', id)), links = Object.entries(c.chars).filter(([id, cc]) => has('chars', id) && cc.link && !has('chars', cc.link)).map(([id]) => id);
  const orphan = (await DB.owners()).filter(([, o]) => (o.startsWith('char:') && !has('chars', o.slice(5))) || (o.startsWith('persona:') && !has('personas', o.slice(8))));
  return { gone, links, orphan, ui: +(!!c.ui.char && !has('chars', c.ui.char)) + +(!!c.ui.persona && !has('personas', c.ui.persona)) };
}
export async function cleanup(p: Cleanup) {
  const c = cfg();
  for (const id of p.gone) delete c.chars[id];
  for (const id of p.links) c.chars[id].link = '';
  if (c.ui.char && !S.get('chars', c.ui.char)) delete c.ui.char;
  if (c.ui.persona && !S.get('personas', c.ui.persona)) delete c.ui.persona;
  save();
  if (p.orphan.length) { await DB.batch('assets', (_o, log) => { for (const [id] of p.orphan) log.del(id); }); await A().reload([...new Set(p.orphan.map(x => x[1]))]); }
}
/** 이 캐릭터의 설정만 처음으로: 링크 · 쓰는 버전 · 별칭 · 꺼 둔 상태. 그림은 그대로 (버전 목록은 그림이 든 버전으로 맞춘다) */
export async function resetChar(id: string) {
  const As = A(), o = As.ownerOfChar(id); await As.load([o]);
  for (const a of As.list(o)) if (a.disabled || a.aliases?.length) { const { aliases: _al, ...rest } = a; await As.update({ ...rest, disabled: false }); }
  cfg().chars[id] = { link: '', ver: '', vers: [...new Set(As.list(o).map(a => a.ver || '').filter(Boolean))] }; save(); refreshChat();
}
/** 화면에 보이기 전에 {{img::}} 를 먼저 바꾸는 정규식 (그러면 그 태그에는 여기 틀이 쓰이지 않는다) */
export const regexClash = (charIds: string[] = []) => S.regex.filter(r => r.enabled && (r.scope === 'global' || charIds.includes(r.scope)) && r.mode !== 'prompt' && r.mode !== 'store' && /img\\?:\\?:/i.test(r.find || ''));
/** 지금 틀을 고쳐 쓸 수 있는 정규식으로 만든다 (꺼 둔 채 정규식 목록에 넣는다). 바꾼 그림은 에셋 보관함에서 이름으로 찾는다 */
export async function frameRegex(style: string) {
  const nm = t(STYLES.find(s => s[0] === style)?.[1] || 'assets.style.ink');
  await S.save('regex', newRegex({ name: t('assets.regex.name', { style: nm }), find: '/`?\\{\\{\\s*img::\\s*([^{}]+?)(?:\\.(?:png|jpe?g|gif|webp|avif))?\\s*\\}\\}`?/gi', replace: `<span class="asset-frame as-${style}"><img class="asset-img" src="$1.png" alt="$1"></span>`, onAI: true, mode: 'display', enabled: false, runOnEdit: true }));
  toast(t('assets.regex.made', { name: t('assets.regex.name', { style: nm }) }), 'ok');
}

// ════════ 내보내기 · 백업 ════════
/** 모든 버전을 폴더로 나눠 ZIP 으로. 별칭 · 꺼 둔 상태는 목록표(_dreamland-assets.json)에 적어 다시 올릴 때 되살린다 */
export async function exportZip(char: CharX) {
  const As = A(), owner = As.ownerOfChar(char.id); await As.load([owner]);
  const list = As.list(owner); if (!list.length) return toast(t('assets.export.none'));
  const seen = new Set<string>(), files: ZipFile[] = [];
  for (const a of list) { let name = `${a.ver ? safeFile(a.ver) + '/' : ''}${safeFile(a.name)}.${extOf(a.data)}`; while (seen.has(name)) name = name.replace(/(\.\w+)$/, '_$1'); seen.add(name); files.push({ name, data: dataURLToBytes(a.data) }); }
  const meta = list.filter(a => a.disabled || a.aliases?.length).map(a => ({ name: a.name, ver: a.ver || '', disabled: !!a.disabled, aliases: a.aliases || [] }));
  if (meta.length) files.push({ name: MANIFEST, data: new TextEncoder().encode(JSON.stringify({ type: 'dreamland-assets', version: 1, files: meta }, null, 1)) });
  download(`${safeFile(char.name)}_assets.zip`, libAssets.zip(files), 'application/zip');
  toast(t('assets.export.zipDone', { count: list.length }), 'ok');
}
export function exportSettings() {
  download(`dreamland-assets-settings_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ type: 'dreamland-assets-settings', version: 1, exportedAt: new Date().toISOString(), settings: cfg() }, null, 2));
  toast(t('assets.export.settingsDone'), 'ok');
}
export async function importSettings(done: () => void) {
  const [f] = await pickFiles({ accept: '.json' }); if (!f) return;
  let data: { type?: string; settings?: Partial<AssetsCfg> } | null; try { data = JSON.parse(await f.text()); } catch { return toast(t('assets.import.badJson'), 'err'); }
  const s = data?.type === 'dreamland-assets-settings' ? data.settings : null;
  if (!s || typeof s !== 'object' || !Array.isArray(s.presets)) return toast(t('assets.import.notBackup'), 'err');
  if (!(await confirmBox(t('assets.import.restoreAsk'), t('assets.import.restore')))) return;
  S.set({ assets: { ...S.settings.assets, ...s } }); cfg();
  toast(t('assets.import.restored'), 'ok'); refreshChat(); done();
}
export function exportPreset() {
  const p = presetOf();
  download(`asset-preset_${safeFile(p.name)}.json`, JSON.stringify([{ name: p.name, prompt: p.prompt }], null, 2));
  toast(t('assets.export.presetDone', { name: presetName(p) }), 'ok');
}
export async function importPresets(done: () => void) {
  const [f] = await pickFiles({ accept: '.json' }); if (!f) return;
  let data: unknown; try { data = JSON.parse(await f.text()); } catch { return toast(t('assets.import.badJson'), 'err'); }
  const wrap = data as { presets?: unknown } | null;
  const raw: unknown[] = Array.isArray(data) ? data : Array.isArray(wrap?.presets) ? wrap.presets : [data];
  const list = raw.filter((p): p is { name: string; prompt: string } => { const x = p as { name?: unknown; prompt?: unknown } | null; return !!x && typeof x.name === 'string' && typeof x.prompt === 'string' && !!x.prompt.trim(); });
  if (!list.length) return toast(t('assets.import.noPresets'), 'err');
  const c = cfg(); let added = 0, updated = 0;
  for (const p of list) {
    const old = c.presets.find(x => x.name === p.name);
    if (old) { if (await confirmBox(t('assets.import.presetExists', { name: p.name }), t('assets.up.overwrite'))) { old.prompt = old.saved = p.prompt; updated++; } }
    else { const id = 'p' + Date.now().toString(36) + added; c.presets.push({ id, name: p.name, prompt: p.prompt, saved: p.prompt }); c.preset = id; added++; }
  }
  save(); toast(t('assets.import.presetsDone', { count: added }) + (updated ? t('assets.import.presetsUpdated', { count: updated }) : ''), 'ok'); done();
}
