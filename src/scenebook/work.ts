// ════════ 그리기 요청 ════════ 대기열에 넣기 · 초안 · 장면 분석 · 장면 편집기 열기
import { schedule } from './decorate';
import { openComposer } from './Composer';
import type { Chat, Edit, GenConfig, Msg, Scene, Slot } from './types';

import { toast } from '../ui';
import { chatApi } from '../chat/actions';
import * as IL from '../lib/illust';
import * as C from '../lib/core';
import { blankScene, cur, lastReply, mustBeOpen } from './util';
import { sceneLabel } from './tagrules';
import { Illust } from './illust';
import { t } from '../i18n';
// 마지막 처리 결과는 답변이 올 때(등록 쪽)도 적으므로 늘 실려 있는 쪽에 둔다 (이 파일은 처음 그릴 때 받는다)
import { flow } from './live';
export { flow };

/** 한 번에 넣은 그림들: 다 그린 뒤 한 번만 알린다 (실패는 그때그때) */
interface Batch { left: number; made: number; title: string }
const doneFor = (msg: Msg, batch: Batch) => async (err?: Error | null) => {
  batch.left--;
  if (err && (err as { code?: string }).code === 'CANCELLED') { flow.note = err.message; toast(err.message); }   // 취소(답변이 바뀜 · 그림을 지움 · 자동 처리를 끔)는 실패가 아니다
  else if (err) { flow.note = t('scenebook.work.failNote', { error: err.message }); toast(t('scenebook.work.failToast', { error: err.message }), 'err'); }
  else batch.made++;
  const here = cur().msgs?.includes(msg);
  if (!err && here) { await chatApi.save(); chatApi.redraw(); }
  if (batch.left > 0 || !batch.made) return;
  // 제목은 사람이 붙였을 때만 (「삽화」 같은 자리표시는 붙이지 않는다)
  const line = batch.made > 1 ? t('scenebook.work.doneN', { n: batch.made }) : batch.title ? t('scenebook.work.done', { title: batch.title }) : t('scenebook.work.doneOne');
  flow.note = line;
  if (here) toast(line, 'ok'); else toast(t('scenebook.work.doneElsewhere'));
};
/** 장면들을 대기열에 넣는다. slot 을 주면 첫 장면은 그 자리의 새 버전이 된다. exact: 기록된 설정 그대로 (다시 그리기). 아니면 그림체 · 장면별 화면 비율을 적용한다. edit: 그림 손보기 */
export function draw(msg: Msg, scenes: Scene[], config?: GenConfig | null, slot: string | null = null, exact = false, quiet = false, edit?: Edit) {
  const { chat } = cur(); mustBeOpen(msg);
  Illust.validate(Illust.genConfig(config));
  const batch: Batch = { left: scenes.length, made: 0, title: scenes.length === 1 ? sceneLabel(scenes[0]) : '' }, before = new Set(Illust.queue());
  scenes.forEach((sc, i) => Illust.enqueue(chat as Chat, msg, sc, doneFor(msg, batch), { manual: true, config, slot: i === 0 ? slot : null, exact, ...(edit && i === 0 ? { edit } : {}) }));
  // 바로 그리기 시작한 그림은 제 자리에서 진행이 보인다: 앞의 그림을 기다릴 때 · 일시정지일 때만 알린다
  if (scenes.length && !quiet && Illust.queue().some(j => !before.has(j) && j.state === 'waiting')) toast(t(Illust.queuePaused() ? 'scenebook.work.queuedPaused' : 'scenebook.work.queuedWait'));
  schedule();
}
/** 같은 자리에 다시 그리기. 그림체 프리셋을 적용 중이면 그 그림체로 (크기 · 시드는 이 그림 그대로), 아니면 이 그림에 기록된 설정 그대로 */
export function regen(msg: Msg, it: Slot, seed: number) {
  const v = Illust.slot(it).versions[it.sel], base = { ...(v.config || Illust.genConfig()), seed } as GenConfig, now = Illust.activePreset();
  draw(msg, [v.scene as Scene], now && now.name !== v.preset ? Illust.withPreset(base, now) : base, it.slotId, true);
}
/** 초안만 있고 그림이 없는 답변들 */
export const pendingDrafts = () => (cur().msgs || []).filter(m => { const sw = m.role === 'assistant' && m.swipes?.[m.sw]; return !!sw && (sw.illustDraft?.length ?? 0) > 0 && !sw.illust?.length; });
/** 그 초안들을 한꺼번에 대기열에 넣는다 → { count: 넣은 장면 수, left: 한도 때문에 남긴 답변 수 } */
export async function generateDrafts() {
  const waiting = Illust.queue().filter(x => x.state === 'waiting').length, room = 20 - waiting; let count = 0, left = 0;
  for (const m of pendingDrafts()) {
    const sw = m.swipes[m.sw], scenes = sw.illustDraft || [];
    if (count + scenes.length > room) { left++; continue; }
    draw(m, scenes, sw.illustDraftConfig, null, false, true); count += scenes.length; sw.illustDraft = []; delete sw.illustDraftConfig;
  }
  if (count) await chatApi.save(); schedule(); return { count, left };
}
/** 답변에서 장면을 뽑아 초안으로 저장. format: 이 답변만 다른 그림 형식으로 (수동 생성) */
export async function analyzeInto(msg: Msg, format?: string): Promise<Scene[]> {
  const { chat, msgs } = cur(); mustBeOpen(msg);
  if (msg.role !== 'assistant') throw new Error(t('scenebook.err.notReply'));
  // 진행은 위 줄 대신 답변 안의 「장면 고르는 중」 칸으로 보여 준다
  const sw0 = msg.swipes[msg.sw]; Illust.planStart(sw0); schedule();
  try {
    const scenes = (await Illust.analyze(chat as Chat, msgs as Msg[], msg, null, { manual: true, ...(format ? { format } : {}) })).map(sc => Illust.compileScene(chat as Chat, sc)), sw = msg.swipes[msg.sw];
    sw.illustDraft = scenes; sw.illustDraftConfig = Illust.genConfig(); await chatApi.save(); schedule();
    return scenes;
  } finally { Illust.planEnd(sw0); schedule(); }
}
/** 초안이 있으면 그대로, 없으면 장면을 뽑아서 바로 그린다 */
export async function quickDraw(msg: Msg) {
  mustBeOpen(msg); const sw = msg.swipes[msg.sw];
  const scenes = sw.illustDraft?.length ? sw.illustDraft : await analyzeInto(msg), config = sw.illustDraftConfig;
  draw(msg, scenes, config); sw.illustDraft = []; delete sw.illustDraftConfig; await chatApi.save(); schedule();
}
/** 장면 편집기 열기. manual=false 면 먼저 분석한다 */
export async function compose(msg: Msg | null = lastReply(), { manual = true, initial = null, slot = null, config = null, preview = '' }: { manual?: boolean; initial?: Scene[] | null; slot?: string | null; config?: GenConfig | null; preview?: string } = {}) {
  const { chat } = cur(); if (!chat || !msg) throw new Error(t('scenebook.err.openChatFirst'));
  if (msg.role !== 'assistant') throw new Error(t('scenebook.err.notReply'));
  mustBeOpen(msg); const sw = msg.swipes[msg.sw];
  let scenes = initial || (sw.illustDraft?.length ? sw.illustDraft : null), cfg = config || (!initial && sw.illustDraftConfig) || null;
  if (!scenes && !manual) scenes = await analyzeInto(msg);
  if (!scenes) { const plan = sw.illustPlan?.raw ? Illust.readPlan(sw.illustPlan.raw) : null; scenes = plan?.scenes.length ? plan.scenes.slice(0, 6) : [blankScene()]; }
  if (!preview) { const it = (slot && sw.illust?.find(x => x.slotId === slot)) || sw.illust?.find(x => !x.hidden && x.id); preview = it ? await Illust.dataOf(it.id) : ''; }   // 배치판 배경: 고치는 그림, 없으면 이 답변의 첫 그림
  if (cfg?.references?.length) { const have = new Set((await C.DB.byOwner(IL.REF_OWNER)).map(r => r.id)), kept = cfg.references.filter(r => have.has(r.id)); if (kept.length !== cfg.references.length) { cfg = { ...cfg, references: kept }; toast(t('scenebook.work.refsDropped')); } }
  openComposer({ chat, msg, scenes: scenes.map(sc => Illust.compileScene(chat, sc)), config: Illust.genConfig(cfg), slot, preview });
}
