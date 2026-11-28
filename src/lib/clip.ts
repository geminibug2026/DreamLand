// 글 복사: 클립보드 API 가 없거나 막힌 곳(주소가 http 인 휴대폰 · LAN 접속 등)에서는 옛 방법(숨긴 글상자 + copy 명령)으로. 됐는지 돌려준다
export async function copyText(text: string): Promise<boolean> {
  const old = () => {
    const prev = document.activeElement as HTMLElement | null;
    // 읽기 전용 글상자는 아이폰 사파리에서 선택이 잡히지 않는 일이 있다. 글씨 16px: 포커스할 때 화면이 확대되지 않게
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;font-size:16px';
    // 창이 떠 있으면 그 안에 둔다 (창 밖 요소는 포커스를 못 받아 복사가 안 되는 브라우저가 있다)
    (document.querySelector('#modals .modal-wrap:last-child') || document.body).append(ta);
    ta.focus({ preventScroll: true }); ta.select();
    if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {   // 아이폰 · 아이패드: 범위로 한 번 더 고른다
      const r = document.createRange(), sel = getSelection(); r.selectNodeContents(ta); sel?.removeAllRanges(); sel?.addRange(r);
    }
    ta.setSelectionRange(0, text.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); try { prev?.focus?.({ preventScroll: true }); } catch { /* 돌아갈 곳이 없다 */ }
    return ok;
  };
  try { if (navigator.clipboard && isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch { /* 옛 방법으로 */ }
  return old();
}
