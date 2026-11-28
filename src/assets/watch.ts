// 대화 속 그림 누르기: 누르기는 켤 때부터 듣고, 창(크게 보기 · 없는 그림 고르기) 코드는 처음 누를 때 받는다 (켤 때 싣지 않게)
import { cfg } from './logic';

const W = () => import('./windows');
export function watchChatImages() {
  document.addEventListener('click', e => {
    const el = e.target as Element | null;
    const miss = el?.closest?.<HTMLElement>('.msg-body .asset-miss, .ast-live .asset-miss');
    if (miss) { e.preventDefault(); return void W().then(m => m.missSheet(miss, miss.dataset.miss || '')); }
    const img = el?.closest?.<HTMLImageElement>('.msg-body .asset-img'); if (!img || cfg().zoom === false) return;
    const all = [...img.closest('.msg-body')!.querySelectorAll<HTMLImageElement>('.asset-img')];
    const items = all.map(x => ({ name: x.alt || '', src: x.src, id: x.dataset.asset })), at = all.indexOf(img);
    void W().then(m => m.lightbox(items, at));
  });
}
