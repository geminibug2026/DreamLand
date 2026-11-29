// 로맨스 연출: 두 사람 그림을 장면 수정에서 한 번에 — 구도 · 화면 비율 · 공통 태그 · 두 사람의 태그 · 위치. 태그는 모두 NovelAI 태그 사전에 있는 것만
// lead: 하는 쪽 (안는 · 안아 드는 · 무릎 꿇는 · 벽에 모는 사람) · partner: 받는 쪽. leadKind: 기본으로 하는 쪽이 될 사람 (boy · girl · '' = 첫 사람)
// gap: 두 사람 사이 (그림 폭의 0~1) · lift: 하는 쪽 가운데가 얼마나 높은지 (키 차이)
import { splitTags } from './framing';

export interface Pose { id: string; camera: string; size: string; leadKind: string; gap: number; lift: number; shared: string; lead: string; partner: string }
export const POSES: Pose[] = [
  { id: 'backhug', camera: 'from side, upper body', size: 'square', leadKind: 'boy', gap: .14, lift: .05,
    shared: 'hug from behind, height difference', lead: 'source#hug from behind, arms around waist, closed eyes, light smile', partner: 'target#hug from behind, light blush, looking to the side' },
  { id: 'carry', camera: 'from side, full body', size: 'portrait', leadKind: 'boy', gap: .1, lift: .04,
    shared: 'princess carry, carrying person', lead: 'source#princess carry, looking at another, light smile', partner: 'target#princess carry, arms around neck, light blush, looking at another' },
  { id: 'forehead', camera: 'from side, close-up', size: 'square', leadKind: '', gap: .16, lift: 0,
    shared: 'forehead-to-forehead, face-to-face', lead: 'mutual#forehead-to-forehead, closed eyes, light smile', partner: 'mutual#forehead-to-forehead, closed eyes, light blush' },
  { id: 'handkiss', camera: 'from side, cowboy shot', size: 'portrait', leadKind: 'boy', gap: .22, lift: -.1,
    shared: 'kissing hand', lead: 'source#kissing hand, on one knee, hand grab, looking up', partner: 'target#kissing hand, standing, light blush, looking down' },
  { id: 'chin', camera: 'from side, upper body', size: 'square', leadKind: 'boy', gap: .16, lift: .06,
    shared: 'height difference, face-to-face', lead: "source#hand on another's chin, looking down, smirk", partner: "target#hand on another's chin, looking up, light blush, parted lips" },
  { id: 'kabedon', camera: 'from side, cowboy shot', size: 'portrait', leadKind: 'boy', gap: .16, lift: .06,
    shared: 'kabedon, against wall, height difference', lead: 'source#kabedon, hand on wall, leaning forward, looking down', partner: 'target#kabedon, against wall, looking up, light blush' },
  { id: 'lap', camera: 'from above, upper body', size: 'landscape', leadKind: 'girl', gap: .22, lift: -.04,
    shared: 'lap pillow', lead: "source#lap pillow, sitting, looking down, light smile, hand on another's head", partner: 'target#lap pillow, lying on lap, closed eyes' },
  { id: 'fingers', camera: 'straight-on, close-up', size: 'square', leadKind: '', gap: .18, lift: 0,
    shared: 'interlocked fingers, holding hands, hand focus, size difference', lead: 'mutual#holding hands, interlocked fingers', partner: 'mutual#holding hands, interlocked fingers' },
  { id: 'cheek', camera: 'from side, upper body', size: 'square', leadKind: 'boy', gap: .16, lift: .04,
    shared: 'face-to-face, height difference', lead: "source#hand on another's cheek, looking at another, light smile", partner: "target#hand on another's cheek, looking up, light blush" },
  { id: 'waltz', camera: 'from side, full body', size: 'portrait', leadKind: 'boy', gap: .14, lift: .04,
    shared: 'dancing, waltz (dance), holding hands, ballroom', lead: "mutual#dancing, hand on another's waist, looking at another", partner: "mutual#dancing, hand on another's shoulder, looking at another, light smile" },
  { id: 'umbrella', camera: 'from side, cowboy shot', size: 'portrait', leadKind: 'boy', gap: .16, lift: .05,
    shared: 'shared umbrella, rain, height difference', lead: 'holding umbrella, looking at another', partner: 'looking up, light blush' },
  { id: 'shoulder', camera: 'from side, upper body', size: 'square', leadKind: 'girl', gap: .16, lift: -.03,
    shared: 'side-by-side, sitting', lead: "head on another's shoulder, closed eyes, light smile", partner: 'looking at another, light smile' },
  { id: 'kiss', camera: 'from side, close-up', size: 'square', leadKind: 'boy', gap: .14, lift: .03,
    shared: 'imminent kiss, face-to-face', lead: "source#imminent kiss, half-closed eyes, hand on another's cheek", partner: 'target#imminent kiss, closed eyes, light blush' },
];
const kindOf = (prompt: unknown) => /^(girl|boy|other)\b/.exec(String(prompt ?? '').trim().toLowerCase())?.[1] ?? '';
/** 기본으로 하는 쪽: 그 연출의 성별인 첫 사람, 없으면 첫 사람 */
export function defaultLead(pose: Pose, prompts: string[]): number { const i = pose.leadKind ? prompts.findIndex(p => kindOf(p) === pose.leadKind) : -1; return i >= 0 ? i : 0; }
const key = (x: string) => x.trim().toLowerCase();
/** 앞 연출이 넣은 태그를 빼고 이 연출의 태그를 더한다 (같은 태그는 한 번만) */
export function swapTags(text: string, remove: string, add: string): string {
  const gone = new Set(splitTags(remove).map(key)), kept = splitTags(text).filter(x => !gone.has(key(x))), have = new Set(kept.map(key));
  return [...kept, ...splitTags(add).filter(x => !have.has(key(x)))].join(', ');
}
/** 두 사람의 가운데: 저마다 제 쪽(왼쪽 · 오른쪽)을 지키며 연출만큼 가까이 */
export function posePlaces(pose: Pose, chars: { x?: number; y?: number }[], lead: number, partner: number) {
  const a = chars[lead], b = chars[partner], leadLeft = (a?.x ?? .4) <= (b?.x ?? .6), left = .5 - pose.gap / 2, right = .5 + pose.gap / 2;
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
  return { lead: { x: clamp(leadLeft ? left : right), y: clamp(.5 - pose.lift) }, partner: { x: clamp(leadLeft ? right : left), y: clamp(.5 + pose.lift) } };
}
