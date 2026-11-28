// 전화: /call 명령 · 입력창 + 메뉴 · 통화 화면 · 프롬프트 조각(통화 중 말투 · 끊김 인지) · 캐릭터가 먼저 거는 계획 · 기능 화면 › 전화
import type { FeatureDef } from '../main';
import type { Chat, Msg } from '../lib/types';
import { reactNode, useCss } from '../addons/parts';
import { X } from '../lib/hooks';
import { on } from '../lib/core';
import { cur } from '../chat/store';
import { lazyComp } from '../lib/lazy';
const CallStudio = lazyComp(() => import('../call/Studio').then(m => m.CallStudio));   // 통화 설정 화면은 처음 열 때 받는다
import '../call/icons';   // 전화 · 마이크 아이콘은 대화 화면 첫 그림부터 쓴다 (통화 화면 코드와 떼어 켤 때 싣는다)
import { tt } from '../call/strings';
import * as C from '../call/logic';
import { cfg as callCfg } from '../call/cfg';

function setup() {
  useCss('call.css');
  // 통화 화면은 처음 전화가 걸리거나(고르는 창 포함) 걸려 올 때 코드를 받아 올린다 (켤 때 싣지 않게). 통화가 없으면 아무것도 그리지 않는 창이다
  let off = () => { };
  const up = () => { if (!C.session() && !C.picker()) return; off(); void import('../call/Phone').then(m => m.mountPhone()); };
  off = C.subscribe(up); up();
  // /call 은 실리태번 STscript 의 /run 별칭이라 그대로 두고(호환), 전화는 /phone 으로. "/phone ring" 은 캐릭터가 지금 거는 것
  X.commands.set('/phone', {
    owner: 'call', args: '[ring]', get help() { return tt('call.cmd.help'); },
    run: arg => { const a = arg.trim().toLowerCase(); if (a === 'ring' || a === 'in') C.ring(cur.chat); else C.dial(cur.chat); },
  });
  X.composer.push({ owner: 'call', id: 'call', get label() { return tt('call.btn'); }, icon: 'phone', run: () => C.dial(cur.chat) });
  X.prompt.push({ owner: 'call', fn: info => C.promptPieces(info.chat) });
  // 대화 화면 위 전화 단추 (Top.tsx 가 보낸다)
  on<Chat>('call:dial', chat => C.dial(chat || cur.chat));
  // 캐릭터가 답장에 [call] 을 넣었다: 말풍선이 다 나온 뒤에 걸려 온다
  on<{ chat: Chat; reason: string; lines: number; charId?: string }>('talk:call', d => C.aiRing(d.chat, d.reason, d.lines, d.charId));
  // 캐릭터가 답하면 "다음 대화에서 알아차릴 일"은 끝
  on<{ msg: Msg; chat: Chat }>('message:received', d => { if (d?.chat && d.msg?.role === 'assistant') C.clearPending(d.chat); });
  // 캐릭터가 먼저 거는 계획: 켜 두었을 때만 1분마다 본다 (꺼 두면 시계를 돌리지 않는다)
  let timer = 0;
  const arm = () => { const want = !!callCfg().auto; if (want && !timer) timer = window.setInterval(C.tick, 60000); else if (!want && timer) { clearInterval(timer); timer = 0; } };
  arm(); on('settings', arm); on('call:cfg', arm);
  X.studio = X.studio.filter(s => s.owner !== 'call');
  X.studio.push({ owner: 'call', get title() { return tt('call.studio.title'); }, preload: () => CallStudio.preload(), render: () => reactNode('call-studio', 'div.call-studio-root', <CallStudio />) });
}

export const feature: FeatureDef = { name: 'call', setup };
