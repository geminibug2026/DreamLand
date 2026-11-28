// 첫 화면을 마지막에 본 모양으로: 테마 · 무늬 · 글꼴 · 꾸미기 CSS 를 앱 코드가 읽히기 전에 입혀 둔다 (저장은 src/lib/theme.ts 의 applyTheme)
// — 기본 색 → 내 테마 → 무늬로 몇 번 바뀌며 깜빡이지 않게. 앱이 뜨면 applyTheme 가 같은 값을 다시 입힌다
(function () {
  try {
    var R = document.documentElement, L = JSON.parse(localStorage.getItem('dl-boot-look') || 'null');
    if (L && L.v === 1) {
      if (L.theme) R.setAttribute('data-theme', L.theme);
      if (L.tone) R.setAttribute('data-tone', L.tone);
      if (L.pattern) R.setAttribute('data-pattern', L.pattern);
      if (L.style) R.setAttribute('style', L.style);
      (L.cls || []).forEach(function (c) { R.classList.add(c); });
      (L.fonts || []).forEach(function (f) { if (document.querySelector('link[data-font="' + f[0] + '"]')) return; var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = f[1]; l.setAttribute('data-font', f[0]); document.head.appendChild(l); });
      if (L.css) { var s = document.createElement('style'); s.id = 'user-css'; s.textContent = L.css; document.head.appendChild(s); }
      var m = document.querySelector('meta[name="theme-color"]'); if (m && L.color) m.setAttribute('content', L.color);
    }
    // 마지막에 보던 화면 (대화면 첫 화면부터 대화 칸 바탕을 깔아 둔다 — css/app.css)
    var pg = localStorage.getItem('dl-boot-page'); if (pg) R.setAttribute('data-boot-page', pg);
  } catch (e) { }
})();
