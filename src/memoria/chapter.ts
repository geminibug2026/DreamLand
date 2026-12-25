// ST-memoria 2.31.78 · 장별 검수와 읽기에서 공유하는 규칙. DreamLand의 턴 인덱스는 0부터 시작한다.
import type { Bond, BondStep, Mem, MemItem, Summary, Turn } from './types';
import { contentWords } from './craft';
import { mainScript } from './engine/base';

const RECORD_LABEL_ALIASES: [string, string][] = [
    ['WHEN', 'when|언제|시점|시기|때|작중\\s*시간|시간|作中時間|いつ|时间|時間'],
    ['PLOT', 'plot|줄거리|사건|전개|내용|플롯|あらすじ|出来事|情节|情節|剧情|劇情|筋書き|經過|经过'],
    ['SHIFTS', 'shifts?|변화|관계\\s*변화|달라진\\s*점|変化|变化|變化'],
    ['OPEN', 'open|미해결|열린\\s*것|남은\\s*것|남은\\s*일|떡밥|未解決|未解决|悬念|懸念|伏線|未解決事項'],
];
const RECORD_LABEL_FIX: [string, RegExp][] = RECORD_LABEL_ALIASES.map(([name, alts]) => [name, new RegExp(`^[ \\t]*(?:[#>]+[ \\t]*)?(?:\\*\\*|__)?[ \\t]*(?:${alts})[ \\t]*(?:\\*\\*|__)?[ \\t]*[:：][ \\t]*(?:\\*\\*|__)?[ \\t]*`, 'i')]);

/** 이름과 인용은 다른 말로 적어도 된다. 짧은 메모와 한자만으로는 중·일을 단정하지 않는다. */
export function recordLanguageMismatch(record: string, lang: string, names: string[] = []) {
    if (!['ko', 'en', 'ja', 'zh', 'hybrid'].includes(lang)) return false;
    let body = String(record || '').normalize('NFC').toLowerCase()
        .replace(/^(?:when|plot|shifts|open)\s*[:：]/gm, '')
        .replace(/"[^"\n]*"|“[^”\n]*”|「[^」\n]*」|『[^』\n]*』|‘[^’\n]*’/gu, ' ');
    for (const name of names) {
        const n = name.toLowerCase();
        if (!n || !body.includes(n)) continue;
        if (/^[a-z ]+$/.test(n)) body = body.replace(new RegExp(`\\b${n}\\b`, 'g'), ' ');
        else body = body.replaceAll(n, ' ');
    }
    const ko = (body.match(/\p{Script=Hangul}/gu) || []).length;
    const kana = (body.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []).length;
    const han = (body.match(/\p{Script=Han}/gu) || []).length;
    const latin = (body.match(/[a-z]/g) || []).length;
    if (lang === 'ko') return ko < 4 && (han + kana >= 14 || latin >= 36);
    if (lang === 'en' || lang === 'hybrid') return latin < 12 && ko + han + kana >= 14;
    if (han + kana < 4 && (ko >= 14 || latin >= 36)) return true;
    return lang === 'zh' && kana >= 10 && /[はをがにのたでと]/.test(body);
}

export function normalizeRecordLabels(text: unknown) {
    return String(text ?? '').split('\n').map((line) => {
        // 불릿으로 시작하는 줄은 내용이다 ("- 시간: 저녁" 같은 줄을 줄 이름으로 읽지 않는다)
        if (/^\s*(?:[-•·]|\*(?!\*))\s/.test(line)) return line;
        for (const [name, rx] of RECORD_LABEL_FIX) {
            const m = line.match(rx);
            if (m) { const rest = line.slice(m[0].length); return `${name}:${rest ? ` ${rest}` : ''}`; }
        }
        return line;
    }).join('\n');
}

export function chapterBonds(bonds: Bond[], from: number, to: number) {
  const changes = [];
  for (const bond of bonds) {
    if (bond.disabled || !bond.from || !bond.to) continue;
    let before: BondStep | undefined, last: BondStep | undefined;
    for (const step of bond.log) {
      // 같은 단계를 다듬어 쓴 경우에도 그 시점의 기록만 읽는다.
      for (let e: BondStep | undefined = step; e; e = e.was) {
        if (e.backstory || e.turn == null || e.turn < 0 || e.turn > to) continue;
        if (e.turn < from) {
          if (e.turn >= (before?.turn ?? -1)) before = e;
          break;
        }
        if (e.turn >= (last?.turn ?? -1)) last = e;
      }
    }
    if (!last) continue;
    const calls = last.calls && last.calls !== before?.calls ? last.calls : '';
    const changed = before?.stage && last.stage && before.stage !== last.stage;
    if (calls || changed) changes.push({ from: bond.from, to: bond.to, turn: last.turn!,
      calls, was: changed ? before!.stage : '', stage: changed ? last.stage : '' });
  }
  return changes.sort((a, b) => a.turn - b.turn);
}

export function chapterQuote(memories: MemItem[], page: Summary, source: (m: MemItem, line: string) => number | undefined) {
  if (page.carried) return;
  const candidates = memories.filter(m => !m.disabled && !m.retired && !m.misbelief && !m.when && m.by &&
    m.visibility === 'public' && m.kind !== 'secret' && m.quote && m.turn != null && m.turn >= page.from && m.turn <= page.to);
  for (const m of candidates.sort((a, b) => b.importance - a.importance)) {
    const line = m.quote!.trim().replace(/^(?:"(.*)"|“(.*)”|「(.*)」|『(.*)』)$/u, '$1$2$3$4').trim();
    if (line.length < 4 || line.length > 140 || page.text.includes(line)) continue;
    const n = source(m, line);
    if (n && n > 0) return { by: m.by, line, n };
  }
}

// ── 참고 사본 · 길이 · 회귀 경계 ──
/** 무게 있는 사건이 적힌 줄 — 참고 사본을 줄일 때도 남긴다 */
const WEIGHTY_LINE = /★|처음|첫 |약속|맹세|비밀|정체|발각|고백|거절|이별|헤어|결혼|약혼|청혼|임신|출산|태어|죽음|죽었|죽이|사망|살해|장례|다쳤|부상|상처를 입|쓰러|입원|수술|회귀|배신|오해|떠났|떠나기로|이사|가출|실종|납치|해고|퇴사|입학|졸업|체포|감옥|선물|반지|입맞|키스|\b(?:first|promise|vow|secret|confess|betray|death|died|killed|wedding|married|engaged|pregnan|born|injur|wounded|hospital|left for|moved|missing|kidnap|fired|arrest|gift|ring|kiss)|初め|約束|秘密|死|結婚|妊娠|怪我|入院|引っ越|第一次|约定|结婚|怀孕|受伤|住院|搬家/i;
/** 요약을 쓸 때 보는 옛 요약의 참고 사본 — 시간 · 남은 변화 · 미해결과 무게 있는 사건, 이번 구간과 낱말이 겹치는 사건만 (저장된 요약은 그대로). 다른 언어 · 회귀가 걸린 글은 전문으로 둔다 */
export function chapterReference(text: string, current: string): string {
  if (!current || text.length < 500 || mainScript(current) !== mainScript(text) || !/^PLOT:\s*$/m.test(text) || !/^(SHIFTS|OPEN):/m.test(text) || /회귀|시간선|rewind|timeline|回帰|回溯/i.test(text + current)) return text;
  const words = contentWords(current), lines = text.split('\n'); if (lines.filter(l => /^-\s/.test(l)).length < 4) return text;
  let plot = false, first = true, dropped = 0;
  const kept = lines.filter(line => {
    if (/^[A-Z]+:/.test(line)) plot = line.startsWith('PLOT:');
    if (!plot || !/^-\s/.test(line)) return true;
    if (first) { first = false; return true; }
    if (WEIGHTY_LINE.test(line) || [...contentWords(line)].filter(w => w.length >= 2 && words.has(w)).length >= 2) return true;
    dropped++; return false;
  });
  return dropped ? kept.join('\n').replace(/^PLOT:\s*$/m, `PLOT: (${dropped} routine bullets omitted)`) : text;
}
/** 반드시 제 줄이 있어야 하는 턴 (중대한 턴 · 되돌아간 턴) */
export const keyTurns = (mem: Mem, from: number, to: number): { t: Turn; n: number }[] => mem.turns.slice(from, to + 1).map((t, i) => ({ t, n: from + i + 1 })).filter(x => !x.t.failed && !!x.t.digest && (!!x.t.rewind || (x.t.weight ?? 0) >= 0.75));
/** 한 구간 요약의 줄 수와 글자 상한 — 중요한 턴이 많을수록 길게 (만들 때와 고칠 때 같은 값) */
export function chapterCap(mem: Mem, from: number, to: number): { count: number; cap: number } {
  const all = mem.turns.slice(Math.max(0, from), to + 1).filter(t => !t.failed && t.digest).length, key = keyTurns(mem, Math.max(0, from), to).length;
  const count = Math.max(6, key + Math.ceil((all - key) / 3));
  return { count, cap: Math.max(2000, Math.min(4000, count * 310)) };
}
/** 이야기가 과거로 되돌아간 턴 번호들 */
export const rewindCuts = (turns: Turn[]): number[] => turns.flatMap((t, i) => (t.rewind && !t.failed && i > 0 ? [i] : []));
/** 되돌아간 턴을 경계로 나눈다 — 앞뒤 시간선의 요약을 한 글로 합치지 않게 (줄은 버리지 않는다) */
export function timelineRuns<R extends { from: number; to: number }>(turns: Turn[], rows: R[]): R[][] {
  const cuts = rewindCuts(turns), out: R[][] = [];
  for (const row of rows) {
    const end = out.at(-1)?.at(-1);
    if (!end || cuts.some(i => row.to >= i && (end.from < i || row.from < i))) out.push([]);
    out.at(-1)!.push(row);
  }
  return out;
}
/** 회귀 앞뒤를 한 글에 섞은 묶음인가 (직접 고친 것은 건드리지 않는다) */
export const straddlesRewind = (turns: Turn[], s: Summary): boolean => !s.carried && !s.edited && rewindCuts(turns).some(i => s.from < i && s.to >= i);
