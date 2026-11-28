// 실리태번 확장 저장소 받기 (확장 · 플러그인 화면 어디서 넣든 같은 길로). 실행 환경(runtime)은 불러오지 않는다
import { emit } from '../lib/core';
import { Server } from '../lib/server';
import { toast } from '../ui';
import { t } from '../i18n';

/** GitHub · GitLab 같은 저장소 주소인가 (파일 하나의 주소 · raw 주소가 아니라) */
export const isRepoUrl = (u: string) => /^https:\/\/(github\.com|gitlab\.com|codeberg\.org|gitee\.com)\/[\w.-]+\/[\w.-]+(\.git)?\/?(tree\/[^?#]+)?$/i.test(u.trim());
/** 실리태번 확장을 받는다. 받은 이름 (못 받으면 '') */
export async function installStRepo(urlIn: string, { quiet = false }: { quiet?: boolean } = {}): Promise<string> {
  const m = urlIn.trim().match(/^(https:\/\/[^/]+\/[\w.-]+\/[\w.-]+?)(?:\.git)?\/?(?:tree\/([^?#]+))?$/i);
  const url = m ? m[1] : urlIn.trim(), branch = m?.[2] ? decodeURIComponent(m[2]) : undefined;
  try {
    const r = await Server.post('stext/install', { url, branch });
    const j = await r.json().catch(() => ({})) as { name?: string; error?: string };
    if (!r.ok) throw new Error(r.status === 404 || j.error === 'unknown api' ? t('stext.restartServer') : j.error || String(r.status));
    if (!quiet) toast(t('stext.installed', { name: j.name || '' }), 'ok'); emit('stext:changed');
    return j.name || '';
  } catch (e) { toast((e as Error).message || String(e), 'err'); return ''; }
}
