// IvanaFin TV (Samsung / LG) remote-focus fixes for stock Jellyfin screens (round-10 beta, 2026-11-28):
// 1. Person pages (and any other stock detail page) opened with nothing selected - the remote had no
//    starting point until Down was pressed. Now the first button (heart) is selected.
// 2. The Jellyfin Enhanced settings window showed no selection at all: white ring on whatever is
//    selected inside it, and its open tab is selected when it opens.
// 3. Settings pages said "after manually reloading the web client" - there is no such thing on a TV.
// 4. The library Search box only said "Search": now says what it searches.
(function () {
  'use strict';
  if (window.__ivfTvFocus) return;
  window.__ivfTvFocus = true;
  var TV = (typeof tizen !== 'undefined' || !!window.PalmSystem) || localStorage.getItem('layout') === 'tv';
  if (!TV) return;

  var st = document.createElement('style');
  st.textContent =
    '#jellyfin-enhanced-panel button:focus,#jellyfin-enhanced-panel input:focus,#jellyfin-enhanced-panel select:focus,' +
    '#jellyfin-enhanced-panel a:focus,#jellyfin-enhanced-panel label:focus-within{outline:3px solid #fff!important;outline-offset:3px!important;border-radius:6px}' +
    '#searchTextInput::placeholder{color:rgba(255,255,255,.6)!important}';
  (document.head || document.documentElement).appendChild(st);

  function visible(el) { return !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'); } // (offsetParent is null for fixed windows)
  function nothingFocused() { var a = document.activeElement; return !a || a === document.body || a === document.documentElement || !visible(a); }

  // 1. stock detail pages: select the first button when nothing is selected
  function focusDetail() {
    if (!/^#\/details/.test(location.hash)) return;
    if (document.documentElement.classList.contains('ivf-movie-on')) return; // IvanaFin's own film page
    if (document.documentElement.classList.contains('ivf-music-on')) return; // Music's album pages (measuring the hidden page cost ~0.1 s)
    if (!nothingFocused()) return;
    var page = document.querySelector('.itemDetailPage:not(.hide)');
    if (!page) return;
    var b = Array.prototype.filter.call(page.querySelectorAll('.detailButton, .mainDetailButtons button, button.btnUserRating, button'), visible)[0];
    if (b) try { b.focus(); } catch (e) {}
  }
  function soon() { [400, 1000, 2000].forEach(function (ms) { setTimeout(focusDetail, ms); }); }
  document.addEventListener('viewshow', soon);
  window.addEventListener('hashchange', soon);

  // 2. Jellyfin Enhanced window: select its open tab when it appears
  var jeSeen = false;
  var queued = false;
  new MutationObserver(function () {
    if (queued) return; queued = true;
    setTimeout(tick, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });
  function tick() {
    queued = false;
    var p = document.getElementById('jellyfin-enhanced-panel');
    var on = visible(p);
    if (on && !jeSeen) [300, 900, 1600].forEach(function (ms) {
      setTimeout(function () {
        var a = document.activeElement; // (the window focuses itself - not a control the remote can use)
        if (!visible(p) || (a && a !== p && p.contains(a) && a.matches('button,input,select,a,textarea'))) return;
        var t = p.querySelector('.tab-button.active') || Array.prototype.filter.call(p.querySelectorAll('button'), visible)[0];
        if (t) try { t.focus(); } catch (e) {}
      }, ms);
    });
    jeSeen = on;

    // 3. web-only wording on Settings pages (only looked for on Settings pages)
    if (/^#\/mypreferences/i.test(location.hash)) Array.prototype.forEach.call(document.querySelectorAll('.fieldDescription'), function (d) {
      if (d.__ivfTv || !/reloading the web client/i.test(d.textContent)) return;
      d.__ivfTv = true; d.style.display = 'none';
    });

    // 4. library Search box hint
    var s = /^#\/search/.test(location.hash) && document.getElementById('searchTextInput');
    if (s && s.placeholder === 'Search') s.placeholder = 'Search films, shows, music and people';
  }
})();
