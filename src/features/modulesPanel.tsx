// 장면 패널 "이 대화방의 모듈": features/modulesHooks.tsx 가 꽂아 둔 자리의 그리기를 React 로 채운다
import { mountInto } from '../kit';
import { X } from '../lib/hooks';
import { lazyComp } from '../lib/lazy';
// 패널 내용(모듈 목록 · 켜고 끄기)은 처음 열 때 코드를 받는다 (켤 때 싣지 않게). 모듈을 다 읽기 전에도 비어 있던 자리라 보이는 것은 같다
const ModPanel = lazyComp(() => import('../modules/Panel').then(m => m.ModPanel));

export const feature = {
  name: 'modules-panel',
  setup() {
    const p = X.panels.find(x => x.owner === 'modules');
    if (!p) return;
    p.render = chat => { const box = document.createElement('div'); box.className = 'col mod-panel'; mountInto(box, <ModPanel chat={chat} />); return box; };
  },
};
