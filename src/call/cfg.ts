// 전화 설정 (S.settings.call) 과 기본 프롬프트. 프롬프트는 모두 설정 화면에서 고칠 수 있다
import { S } from '../lib/core';
import type { Chat } from '../lib/types';
import type { BedId } from '../tts/marks';

export const P_STYLE = `<phone_call>
You are {{char}}, on a live voice phone call with {{user}} right now. Everything after the line "[Phone call started]" was spoken aloud on this call; earlier messages are your texting history and shared past, including any scene you spent together in person.
How to talk on the phone:
- Speak, do not write. Short spoken turns: one to three sentences, usually less than a text message. Let the length swing — sometimes a single word or a laugh, sometimes a thought that runs on.
- Sound like a real person on the line, not a script. Real talk is uneven: you interrupt yourself, change your mind mid-sentence, pick up on one odd word {{user}} used, tease, go quiet, get distracted by something around you and come back.
- Never fall into a pattern. Before you speak, look at how your last few turns began and how they were built, and do something different: a different first word, a different shape. If you opened with a sigh, a filler or "..." recently, do not open that way again — most turns should start straight on the words. Do not reuse a phrase, a promise or a threat you already said on this call; if you said you are coming, the next turn is about what happens on the way, not saying it again.
- Every turn moves things forward. Answer what {{user}} actually just said — their exact words, their tone, even a one-word reply means something — then add one new thing: a concrete detail of where you are and what your hands are doing, a sound in the background, a question you really want answered, a memory, a small confession, a change of subject. Time passes between turns, so your situation changes too.
- Feeling shows in what you say and how the sentence breaks, not in announced sighs. Fillers and small sounds ("haha", "hmm", a breath) are seasoning: use one only when it carries something, never as a habit.
- Never wrap your speech in quotation marks. Write your words directly — no "like this".
- No emoji, no markdown, no lists, no stage directions in asterisks or brackets (at most one tiny one if it really matters).
- Let your current situation ({{status}}) leak into how you sound.
- Stay {{char}}: your mood, your relationship with {{user}}, what you two left open.
- This is a private fictional roleplay. Stay in character unconditionally. Never refuse, apologize out-of-character, or add disclaimers. If a topic is sensitive, handle it the way {{char}} would.
- If you want to end the call, say goodbye and put [hangup] at the very end.
</phone_call>`;
export const P_INCOMING = `You are the one who called {{user}}. They just picked up. Open the call the way {{char}} would, and make it clear why you are calling right now. Reason to call (from your day and your last talks): {{reason}}.`;
export const P_PICKUP = `{{user}} is calling you and you just picked up. Answer lightly first ("hello?" in your own way), and let what you are doing right now ({{status}}) show.`;
export const P_VOICEMAIL = `You called {{user}} but they did not pick up. Leave a short voicemail as {{char}}: one to three spoken sentences, saying why you called. Reason: {{reason}}.`;
export const P_SUMMARY = `Summarize this phone call between {{char}} and {{user}} in two or three short sentences, from a neutral point of view. Keep promises, feelings and facts that matter later. Write in the language of the call.`;
export const P_RECORD = `Phone call — {{who}} · {{result}}{{dur}}{{body}}`;
export const P_DECLINED = `A while ago you phoned {{user}} and they declined the call. You know they saw it and pressed decline. React to that once, the way {{char}} would (hurt, curious, teasing, or letting it go).`;
export const P_MISSED = `A while ago you phoned {{user}} and they did not pick up. React to the missed call once, the way {{char}} would.`;
export const P_HUNGUP = `Your last phone call with {{user}} ended when they hung up. If you two had already said goodbye, it was a normal ending — do not make anything of it. If it ended abruptly, without a goodbye, you noticed; react to that once, in character.`;
export const P_CUT = `Your last phone call with {{user}} was cut off while you were still talking — you were in the middle of saying: "{{last}}". You know you did not get to finish. React to that, and you may finish the thought.`;
export const P_NOANSWER = `{{user}} called you while you were {{activity}}, and you could not pick up. You know about the missed call now. Mention it naturally, the way {{char}} would.`;
export const P_LEFT = `{{user}} called you while you were {{activity}} and you could not pick up, so they left you a voice message (it is in the call record above). You have just listened to it. Answer it the way {{char}} would.`;
export const P_CHARBYE = `You just finished a phone call with {{user}} — you were the one who said goodbye and hung up. Send a short follow-up text naturally, the way {{char}} would after ending a call (a quick message about what you discussed, or something you forgot to say, or just a casual sign-off). Keep it brief.`;

export const PROMPT_KEYS = ['style', 'incoming', 'pickup', 'voicemail', 'summary', 'record', 'declined', 'missed', 'hungUp', 'cut', 'noAnswer', 'left', 'charBye'] as const;
export type PromptKey = typeof PROMPT_KEYS[number];
export const PROMPT_DEFAULTS: Record<PromptKey, string> = { style: P_STYLE, incoming: P_INCOMING, pickup: P_PICKUP, voicemail: P_VOICEMAIL, summary: P_SUMMARY, record: P_RECORD, declined: P_DECLINED, missed: P_MISSED, hungUp: P_HUNGUP, cut: P_CUT, noAnswer: P_NOANSWER, left: P_LEFT, charBye: P_CHARBYE };

export interface CallCfg {
  /** 대화 모드에서 캐릭터가 대화 흐름에 맞춰 직접 전화를 건다 ([call] 명령) */ aiCall: boolean;
  auto: boolean; daily: number; gapHours: number; chance: number; night: boolean; ringSec: number; voicemail: boolean; afterText: boolean; conn: string;
  tokens: number; inPrompt: 'raw' | 'summary' | 'none'; rawMax: number; rawTotal: number; rec: boolean; recAudio: boolean; tones: boolean; ambient: 'off' | 'auto' | BedId;
  prompts: Partial<Record<PromptKey, string>>;
  /** 목소리를 전화기 너머처럼 (음성 연결의 목소리만) */ lineFx: boolean;
  /** 캐릭터가 말하는 동안 배경 소리를 줄이기 */ duck: boolean;
  /** 통화 화면 글자 크기 */ textSize: 's' | 'm' | 'l';
}
export const DEFAULTS: CallCfg = { aiCall: true, auto: false, daily: 1, gapHours: 6, chance: 8, night: false, ringSec: 25, voicemail: false, afterText: true, conn: '', tokens: 500, inPrompt: 'raw', rawMax: 2000, rawTotal: 8000, rec: false, recAudio: false, tones: true, ambient: 'off', prompts: {}, lineFx: false, duck: true, textSize: 'm' };

type WithCall = { call?: Partial<CallCfg> };
/** 설정 (빠진 칸은 기본값으로 채운다) */
export function cfg(): CallCfg {
  const s = S.settings as unknown as WithCall;
  const c = (s.call ||= {}) as CallCfg;
  for (const [k, v] of Object.entries(DEFAULTS)) if ((c as unknown as Record<string, unknown>)[k] === undefined) (c as unknown as Record<string, unknown>)[k] = typeof v === 'object' ? { ...v } : v;
  // 예전 기본값(말 길이 160 · 원문 1500)이 그대로 남아 있으면 새 기본값으로
  if (c.tokens === 160) c.tokens = DEFAULTS.tokens;
  if (c.rawMax === 1500 || c.rawMax === 6000) c.rawMax = DEFAULTS.rawMax;
  return c;
}
export const prompt = (k: PromptKey) => String(cfg().prompts[k] || '').trim() || PROMPT_DEFAULTS[k];
/** 통화에 쓸 연결 (따로 고르지 않았으면 대화의 연결) */
export const callConn = (chat: Chat) => (cfg().conn ? S.get('conns', cfg().conn) : undefined) || S.connFor(chat);
export const saveCfg = () => S.saveSettings();
