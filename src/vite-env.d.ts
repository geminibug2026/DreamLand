/// <reference types="vite/client" />
/** vendor/frame.html 의 판 번호 (vite.config.ts 가 넣는다) */
declare const __FRAME_V__: string;

/** 모든 동적 import 대상 (vite.config.ts 의 dl-warm) */
declare module 'virtual:dl-warm' { const list: (() => Promise<unknown>)[]; export default list; }
