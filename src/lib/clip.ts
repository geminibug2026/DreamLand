// 글 복사: 클립보드 API 가 없거나 막힌 곳(주소가 http 인 휴대폰 · LAN 접속 등)에서는 옛 방법(숨긴 글상자 + copy 명령)으로. 됐는지 돌려준다
export async function copyText(text: string): Promise<boolean> {
  const old = () => {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    // 창이 떠 있으면 그 안에 둔다 (창 밖 요소는 포커스를 못 받아 복사가 안 되는 브라우저가 있다)
    (document.querySelector('#modals .modal-wrap:last-child') || document.body).append(ta); ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); return ok;
  };
  try { if (navigator.clipboard && isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch { /* 옛 방법으로 */ }
  return old();
}
