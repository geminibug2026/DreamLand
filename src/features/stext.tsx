// 실리태번 확장: 켜 둔 것이 있으면 앱을 켠 뒤 불러온다 (없으면 아무것도 받지 않는다). 관리는 확장 · 플러그인 화면 (src/stext/Manager.tsx)
import type { FeatureDef } from '../main';
import { S } from '../lib/core';

function setup() {
  const on = (S.settings as unknown as { stExts?: Record<string, boolean> }).stExts || {};
  if (!Object.values(on).some(Boolean)) return;
  // 첫 화면을 다 그린 뒤에 (확장이 많아도 켜는 길을 막지 않게)
  setTimeout(() => { void import('../stext/runtime').then(r => r.start()).catch(e => console.warn('[실리 확장]', e)); }, 300);
}
export const feature: FeatureDef = { name: 'stext', setup };
