// 켤 때 지난번 화면을 바로 보여 준다 (src/lib/bootsnap.ts 가 떠날 때 적어 둔 것). 진짜 화면이 다 그려지면 걷는다.
// 누르거나 · 다른 화면으로 가거나 · 6초가 지나면 바로 걷는다. 아무것도 누를 수 없는 그림일 뿐이다
(function () {
  var R = document.documentElement;
  try {
    var S = JSON.parse(localStorage.getItem('dl-boot-snap') || 'null');
    if (!S || S.v !== 1 || !S.html || !S.ready) return;
    if (Math.abs(innerWidth - S.w) > 4 || Math.abs(innerHeight - S.h) > 160 || Date.now() - S.ts > 14 * 864e5) return;
    var bp = R.getAttribute('data-boot-page'); if (bp && bp !== S.page) return;
    var app = document.getElementById('app'); if (!app) return;
    var o = document.createElement('div'); o.id = 'dl-snap'; o.setAttribute('aria-hidden', 'true'); o.setAttribute('inert', '');
    o.innerHTML = S.html;
    document.body.insertBefore(o, app.nextSibling);
    R.classList.add('dl-snapping');
    var gone = false, t0 = Date.now();
    var done = function () {
      if (gone) return; gone = true; R.classList.remove('dl-snapping'); if (o.parentNode) o.parentNode.removeChild(o); window.__dlSnap = null;
      removeEventListener('pointerdown', done, true); removeEventListener('keydown', done, true);
    };
    window.__dlSnap = { page: S.page, done: done };
    addEventListener('pointerdown', done, true); addEventListener('keydown', done, true);
    var tick = function () {
      if (gone) return;
      // 덮개의 그림만큼 진짜에도 그림이 걸렸나 — 주소만 붙고 아직 풀리지 않은 그림은 세지 않는다 (걷는 순간 그림 자리가 비었다가 깜빡이며 뜨지 않게)
      var pics = !S.ready.pic || Date.now() - t0 > 3000 || (function () { var n = app.querySelectorAll('#page [style*="url("]').length, im = app.querySelectorAll('#page img[src]'); for (var i = 0; i < im.length; i++) if (im[i].complete && im[i].naturalWidth > 0) n++; return n >= S.ready.pic; })();
      if (pics && app.querySelectorAll(S.ready.sel).length >= S.ready.n) { requestAnimationFrame(function () { requestAnimationFrame(done); }); return; }
      if (Date.now() - t0 > 6000) return done();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } catch (e) { R.classList.remove('dl-snapping'); var x = document.getElementById('dl-snap'); if (x && x.parentNode) x.parentNode.removeChild(x); }
})();
