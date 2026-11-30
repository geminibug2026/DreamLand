// 켤 때 지난번 화면을 바로 보여 준다 (src/lib/bootsnap.ts 가 떠날 때 적어 둔 것). 진짜 화면이 다 그려지면 걷는다.
// 누르거나 · 다른 화면으로 가거나 · 6초가 지나면 바로 걷는다. 아무것도 누를 수 없는 그림일 뿐이다
(function () {
  var R = document.documentElement;
  try {
    var S = JSON.parse(localStorage.getItem('dl-boot-snap') || 'null');
    if (!S || S.v !== 2 || !S.html || !S.ready) return;
    if (Math.abs(innerWidth - S.w) > 4 || Math.abs(innerHeight - S.h) > 160 || Date.now() - S.ts > 14 * 864e5) return;
    var bp = R.getAttribute('data-boot-page'); if (bp && bp !== S.page) return;
    var app = document.getElementById('app'); if (!app) return;
    var o = document.createElement('div'); o.id = 'dl-snap'; o.setAttribute('aria-hidden', 'true'); o.setAttribute('inert', '');
    o.innerHTML = S.html;
    // 시계에 맞춰 반짝이는 것(성도 별): 진짜 화면과 같은 박자가 되게 지금 시각으로 다시 맞춘다 (걷힐 때 밝기가 한꺼번에 바뀌어 깜빡이지 않게)
    var now = Date.now(), cl = o.querySelectorAll('[data-clock]');
    for (var ci = 0; ci < cl.length; ci++) { var du = +cl[ci].getAttribute('data-clock') || 0, of = +cl[ci].getAttribute('data-clock-off') || 0; if (du > 0) cl[ci].style.animationDelay = '-' + ((now + of) % du) + 'ms'; }
    // 떠날 때 걸려 있던 기능 css(삽화 등 — 앱이 나중에 붙이는 것)를 먼저 붙이고, 덮개 속 그림(작은 사본)이 다 풀릴 때까지(길어도 0.3초) 덮개를 숨겨 둔다
    // — 모양 없는 덮개 · 그림 자리가 빈 덮개가 잠깐 보였다가 바뀌지 않게
    // 숨길 때 아주 옅게(완전히 숨기면 브라우저가 그림을 칠해 두지 않아, 보이는 순간 그림 자리가 한두 장면 비었다) — 다 되면 몇 장면 뒤에 드러낸다
    o.style.opacity = '0.01';
    var wait = 1, shown = false, show = function () { if (--wait !== 0 || shown) return; shown = true; var n = 0, f = function () { if (++n < 4) requestAnimationFrame(f); else o.style.opacity = ''; }; requestAnimationFrame(f); };
    var have = {}, bundled = {}, vers = {}, ls = document.querySelectorAll('link[rel="stylesheet"]');
    (R.getAttribute('data-cssv') || '').split(',').forEach(function (p) { var i = p.lastIndexOf(':'); if (i > 0) vers[p.slice(0, i)] = p.slice(i + 1); });
    for (var i = 0; i < ls.length; i++) {
      have[ls[i].href] = 1;
      var bd = ls[i].getAttribute('data-bundled');
      if (bd) bd.split(/\s+/).forEach(function (n) { if (n) bundled[n] = 1; });
    }
    if (S.css && S.css.length) for (var j = 0; j < S.css.length; j++) {
      var c = S.css[j]; if (!c || !c.h || !/^https?:\/\//.test(c.h)) continue;
      var cm = /\/css\/([^/?#]+)(?:\?|$)/.exec(c.h); if (cm && (cm[1] === '_boot.css' || bundled[cm[1]])) continue;
      // 저장된 스냅샷의 옛 ?v= 판 번호가 새 CSS 로드를 막지 않게 현재 문서의 data-cssv 판 번호로 바꾼다
      var href = cm && vers[cm[1]] ? c.h.replace(/(\/css\/[^/?#]+)(?:\?[^#]*)?/, '$1?v=' + vers[cm[1]]) : c.h;
      if (have[href]) continue;
      have[href] = 1;
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href;
      if (c.d) for (var k in c.d) l.setAttribute('data-' + k.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); }), c.d[k]);
      wait++; l.onload = l.onerror = show; document.head.appendChild(l);
    }
    document.body.insertBefore(o, app.nextSibling);
    // 삽화 · 초상: 떠날 때 걸려 있던 그림 그대로(브라우저 저장소의 사본 — 진짜 화면이 거는 것과 같은 그림)를 꺼내 건다.
    // 작은 사본(흐린 것)으로 덮었다가 진짜 화면의 선명한 그림으로 바뀌거나, 삽화 자리가 빈 채로 보였다가 뒤늦게 뜨지 않게. 꺼내지 못하면 작은 사본(있으면)
    var urls = [], dbs = { p: ['dreamland-pics', 'pic'], t: ['dreamland-thumbs', 't'] }, want = { p: [], t: [] };
    var db = o.querySelectorAll('[data-snap-db]');
    for (var d = 0; d < db.length; d++) { var ref = db[d].getAttribute('data-snap-db') || '', kind = ref.charAt(0); if (want[kind] && ref.charAt(1) === ':') want[kind].push([db[d], ref.slice(2)]); }
    var paint = function (el, b) {
      var u = URL.createObjectURL(b); urls.push(u);
      var g = el.tagName === 'IMG' ? el : new Image();
      if (el.tagName === 'IMG') { el.removeAttribute('srcset'); el.src = u; el.removeAttribute('data-snap-img'); } else g.src = u;
      var put = function () { if (el.tagName !== 'IMG') el.style.backgroundImage = 'url("' + u + '")'; show(); };
      if (g.decode) g.decode().then(put, put); else put();
    };
    var fromDb = function (kind) {
      var list = want[kind]; if (!list.length) return; wait += list.length;
      var miss = function (it) { var el = it[0]; if (el.tagName === 'IMG' && el.getAttribute('src') && el.decode) el.decode().then(show, show); else show(); };
      var fail = function () { for (var i = 0; i < list.length; i++) miss(list[i]); };
      try {
        var r = indexedDB.open(dbs[kind][0]);
        r.onupgradeneeded = function () { try { r.transaction.abort(); } catch (e) { } };   // 없는 저장소: 만들지 않는다
        r.onerror = r.onblocked = fail;
        r.onsuccess = function () {
          var x = r.result;
          try {
            var st = x.transaction(dbs[kind][1], 'readonly').objectStore(dbs[kind][1]);
            list.forEach(function (it) { var q = st.get(it[1]); q.onsuccess = function () { var b = q.result; if (b && b.size) paint(it[0], b); else miss(it); }; q.onerror = function () { miss(it); }; });
          } catch (e) { fail(); }
          setTimeout(function () { try { x.close(); } catch (e) { } }, 0);
        };
      } catch (e) { fail(); }
    };
    fromDb('p'); fromDb('t');
    var im = o.querySelectorAll('img[src]:not([data-snap-db])');
    for (var q = 0; q < im.length; q++) { im[q].setAttribute('decoding', 'sync'); if (im[q].decode) { wait++; im[q].decode().then(show, show); } }   // 칠할 때 그림을 미루지 말고 함께 (빈 자리로 한 장면 보였다가 채워지지 않게)
    var dbi = o.querySelectorAll('img[data-snap-db]'); for (var q2 = 0; q2 < dbi.length; q2++) dbi[q2].setAttribute('decoding', 'sync');
    // 저장소에서 그림을 꺼내는 중이면 조금 더 (길어도 0.7초) — 먼저 드러내면 흐린 작은 사본 · 빈 삽화 자리가 보였다가 바뀐다
    setTimeout(function () { if (wait > 0) { wait = 1; show(); } }, want.p.length + want.t.length ? 700 : 300);
    show();
    R.classList.add('dl-snapping');
    var gone = false, t0 = Date.now();
    var done = function () {
      if (gone) return; gone = true; R.classList.remove('dl-snapping'); if (o.parentNode) o.parentNode.removeChild(o); window.__dlSnap = null;
      setTimeout(function () { for (var i = 0; i < urls.length; i++) URL.revokeObjectURL(urls[i]); }, 1000);
      removeEventListener('pointerdown', done, true); removeEventListener('keydown', done, true);
    };
    window.__dlSnap = { page: S.page, done: done };
    addEventListener('pointerdown', done, true); addEventListener('keydown', done, true);
    // 바탕 그림 주소마다 한 번 Image 로 불러 풀어 두고, 다 풀렸는지만 본다 (같은 주소라 브라우저가 풀어 둔 것을 그대로 칠한다)
    var seen = {};
    var bgReady = function (el) {
      var m = /url\((["']?)([^"')]+)\1\)/.exec(el.getAttribute('style') || ''); if (!m) return true;
      var u = m[2], s = seen[u];
      if (!s) { s = seen[u] = { ok: false }; var g = new Image(); g.src = u; var fin = function () { s.ok = true; }; if (g.decode) g.decode().then(fin, fin); else g.onload = g.onerror = fin; }
      return s.ok;
    };
    var tick = function () {
      if (gone) return;
      // 덮개의 그림만큼 진짜에도 그림이 걸렸나 — 주소만 붙고 아직 풀리지 않은 그림은 세지 않는다 (걷는 순간 그림 자리가 비었다가 깜빡이며 뜨지 않게)
      // 바탕 그림(홈 가운데 초상 · 대화 머리 초상)도 주소만 붙었다고 세지 않고, 그 주소가 다 풀린 뒤에 센다 — 걷는 순간 초상 자리가 비었다가 다시 뜨며 깜빡이던 것
      var pics = !S.ready.pic || Date.now() - t0 > 3000 || (function () { var n = 0, bg = app.querySelectorAll('#page [style*="url("]'); for (var b = 0; b < bg.length; b++) if (bgReady(bg[b])) n++; var im = app.querySelectorAll('#page img[src]'); for (var i = 0; i < im.length; i++) if (im[i].complete && im[i].naturalWidth > 0) n++; return n >= S.ready.pic; })();
      if (pics && app.querySelectorAll(S.ready.sel).length >= S.ready.n) { requestAnimationFrame(function () { requestAnimationFrame(done); }); return; }
      if (Date.now() - t0 > 6000) return done();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } catch (e) { R.classList.remove('dl-snapping'); var x = document.getElementById('dl-snap'); if (x && x.parentNode) x.parentNode.removeChild(x); }
})();
