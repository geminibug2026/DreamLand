// ST-memoria 2.31.78 · 장별 검수와 읽기에서 공유하는 규칙. DreamLand의 턴 인덱스는 0부터 시작한다.
import type { Bond, BondStep, MemItem, Summary } from './types';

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
