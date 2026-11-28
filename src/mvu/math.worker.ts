// 상태창 갱신 값의 셈(mathjs)을 화면 밖에서 한다: mathjs(약 0.9MB)를 풀고 계산하는 동안 화면이 멈추지 않게 (휴대폰에서 0.3~0.4초 멈추던 것)
import { evalMath } from './mathEval';

self.onmessage = (e: MessageEvent<{ id: number; list: string[] }>) => {
  const { id, list } = e.data;
  const out = list.map(s => { try { const r = evalMath(s); return r ? { v: r.v as unknown } : null; } catch { return null; } });
  try { (self as unknown as Worker).postMessage({ id, out }); }
  catch { (self as unknown as Worker).postMessage({ id, out: out.map(o => (o && (typeof o.v === 'number' || typeof o.v === 'string') ? o : null)) }); }   // 넘길 수 없는 값이 섞였으면 그것만 빼고 (일꾼이 죽지 않게)
};
