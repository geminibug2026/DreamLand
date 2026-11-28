// 사진: 대화에 보낸 사진 말풍선 · 글로만 있는 사진 카드 — 대화 화면을 처음 그릴 때부터 보이므로 켤 때 싣는다
// 갤러리 · 설정 · 게시판 화면(./ui)과 그리기(./draw) · 크게 보기는 처음 쓸 때 받는다 (켤 때 싣지 않게)
import { Icon, useEvents } from '../kit';
import { I } from '../lib/icons';
import { Illust } from '../lib/illust';
import { GONE, useIllustUrl } from '../lib/useIllust';
import type { Chat, IllustItem, Msg, Swipe } from '../lib/types';
import { toast } from '../ui';
import { t } from '../i18n';
import type { PhotoKind, SentPhoto } from './types';
import { canDraw, portrait } from './queue';
import { readable } from './cmd';
import { drawing, sentKey, slotOf, stateOf } from './store';

// 크게 보기는 그 답장의 삽화 도구와 함께 연다 (처음 누를 때 받는다)
const viewSlot = (m: Msg, sw: Swipe, it: IllustItem) => import('../scenebook/slot').then(s => s.slotViewer(m, sw, it));

// 24 격자 한 줄 선 아이콘: 사진기 (보여 주는 사진) · 앞 카메라 휴대폰 (셀카) · 거울
Object.assign(I, {
  phcam: 'M4 8h3.500l1.500-2.500h6L16.500 8H20v11H4z M12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z',
  phselfie: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M9.500 16a3 3 0 0 1 5 0',
  phmirror: 'M12 3c3.300 0 6 3.600 6 8s-2.700 8-6 8-6-3.600-6-8 2.700-8 6-8z M12 19v2 M9 21h6 M10 9.500l3-2.500 M10.500 13l4-3.500',
});
const KIND_IC: Record<PhotoKind, string> = { selfie: 'phselfie', mirror: 'phmirror', shot: 'phcam' };
export const KindIcon = ({ kind, size = 18 }: { kind: PhotoKind; size?: number }) => <Icon name={KIND_IC[kind] || 'phcam'} size={size} />;
const ratio = (w?: number, h?: number) => { const p = portrait(); return `${w || p.width} / ${h || p.height}`; };

/** 사진 한 장 (읽는 동안은 같은 크기의 빈 칸) */
function Pic({ id, alt, w, h }: { id: string; alt: string; w?: number; h?: number }) {
  const src = useIllustUrl(id);
  return src && src !== GONE ? <img src={src} alt={alt} decoding="async" style={{ aspectRatio: ratio(w, h) }} /> : <span className="ph-wait-pic" role="img" aria-label={alt} style={{ aspectRatio: ratio(w, h) }} />;
}
/** 글로만 있는 사진: 설명과 「사진 보기」 (그림 1장). 실패했으면 까닭과 다시 하기 */
export function PhotoCard({ kind, alt, error, onDraw, compact }: { kind: PhotoKind; alt: string; error?: string; onDraw: () => void; compact?: boolean }) {
  return <div className={'ph-card' + (error ? ' bad' : '') + (compact ? ' compact' : '')}>
    <span className="ph-card-ic"><KindIcon kind={kind} size={20} /></span>
    <p className="ph-card-alt">{alt}</p>
    <div className="ph-card-foot"><small>{error || t('photos.cost.one')}</small>
      <button type="button" className="btn primary ph-go" onClick={e => { e.stopPropagation(); onDraw(); }}><Icon name={error ? 'refresh' : 'image'} size={15} /><span>{error ? t('photos.retry') : t('photos.show')}</span></button></div>
  </div>;
}
/** 그리는 중 · 차례를 기다리는 사진 (움직임을 줄이는 설정이면 반짝이지 않는다) */
export const Waiting = ({ kind, state, w, h }: { kind: PhotoKind; state: string; w?: number; h?: number }) =>
  <div className={'ph-pic ph-wait ' + state} role="status" style={{ aspectRatio: ratio(w, h) }}><KindIcon kind={kind} size={22} /><small>{state === 'drawing' ? t('photos.state.drawing') : t('photos.state.queued')}</small></div>;

// ════════ 대화: 보낸 사진 말풍선 ════════
/** 답장에 실려 보낸 사진 한 장 (src/photos/chat 이 보낸 자리에 놓는다) */
export function SentBubble({ chat, m, sw, p }: { chat: Chat; m: Msg; sw: Swipe; p: SentPhoto }) {
  useEvents('photos:changed', 'illust:jobs');
  const it = slotOf(sw, p), img = it?.id && !Illust.missing(it.id) ? it.id : '', st = stateOf(sentKey(chat.id, m.id, p.id), !!img), cf = it?.versions?.[it.sel ?? 0]?.config, alt = p.alt || readable(p.shows) || p.shows;
  const draw = () => { if (!canDraw()) return toast(t('photos.err.noDraw'), 'err'); void drawing().then(d => { if (!d.drawSent(chat, m, p)) toast(t('photos.err.busy')); }); };
  const again = !!it && Illust.queue().some(j => j.slot === it.slotId && j.sw === sw && (j.state === 'waiting' || j.state === 'running'));   // 같은 자리에 다시 찍는 중
  if (st.state === 'done' && it) return <button type="button" className={'ph-pic' + (again ? ' busy' : '')} aria-busy={again || undefined} title={alt} aria-label={t('photos.view', { alt })} onClick={() => void viewSlot(m, sw, it)}><Pic id={img} alt={alt} w={cf?.width} h={cf?.height} /></button>;
  if (st.state === 'queued' || st.state === 'drawing') return <Waiting kind={p.kind} state={st.state} />;
  return <PhotoCard kind={p.kind} alt={alt} error={st.error} onDraw={draw} />;
}
