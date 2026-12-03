// IvanaFin (Samsung app AND Jellyfin web): library pages mirror the Android IvanaFin library (poster grid
// only): no toolbar (play, shuffle, view, sort, filter), no A-Z strip; 5 posters per row across the screen
// with small margins, like the Fire TV. Samsung also hides the header (back/tabs/icons/clock) and the
// count + page buttons; the web keeps Jellyfin's top bar and its page buttons (big libraries come in
// pages there) and is drawn at ~72% size like its other pages. (File name kept for the deploy name.)
(function () {
  'use strict';
  // Shared (each IvanaFin script carries this; the first one to load installs it): Jellyfin moves
  // FORWARD with history.pushState, which fires no hashchange - scripts that wait for hashchange or
  // viewshow only react after the new page has been drawn (the stock tabs/header flash). 'ivf-nav'
  // fires the moment the address changes, forward or Back.
  if (!window.__ivfNavHook) {
    window.__ivfNavHook = true;
    ['pushState', 'replaceState'].forEach(function (fn) {
      var orig = history[fn];
      history[fn] = function () {
        var r = orig.apply(this, arguments);
        try { window.dispatchEvent(new Event('ivf-nav')); } catch (e) {}
        return r;
      };
    });
    window.addEventListener('popstate', function () { try { window.dispatchEvent(new Event('ivf-nav')); } catch (e) {} });
  }
  var TV = (typeof tizen !== 'undefined' || !!window.PalmSystem);
  // Samsung: FLAC never plays - the song sits at 0:00 marked as playing (tested 2026-12-02: FLAC with and
  // without cover art never starts; MP3, M4A, OGG play). Jellyfin counts FLAC as
  // playable on every Tizen TV without asking, so it's taken out of the TV's list of formats it plays as they
  // are: the server converts those songs (AAC) instead.
  if (typeof tizen !== 'undefined' && !window.__ivfNoFlac) {
    var noFlac = function () {
      var A = window.NativeShell && NativeShell.AppHost;
      if (!A || typeof A.getDeviceProfile !== 'function' || window.__ivfNoFlac) return !!window.__ivfNoFlac;
      window.__ivfNoFlac = true;
      var gdp = A.getDeviceProfile;
      A.getDeviceProfile = function () {
        var p = gdp.apply(this, arguments);
        var strip = function (v) { return String(v || '').split(',').filter(function (x) { return x && !/^flac$/i.test(x.trim()); }).join(','); };
        if (p && p.DirectPlayProfiles) {
          p.DirectPlayProfiles = p.DirectPlayProfiles.filter(function (d) {
            if (d.Type !== 'Audio') return true;
            if (d.AudioCodec) d.AudioCodec = strip(d.AudioCodec);
            d.Container = strip(d.Container);
            return !!d.Container;
          });
        }
        return p;
      };
      return true;
    };
    if (!noFlac()) document.addEventListener('DOMContentLoaded', noFlac);
  }
  var STYLE_ID = 'ivf-slib-style';

  // TV: Jellyfin's picture loader empties every poster it sees leave the screen - also when its whole page
  // is only hidden behind the next one (a film or show page), so Back to a library showed blurred
  // placeholders for ~1.8 s while the posters loaded again (round 12, 2026-12-02). Posters on a hidden
  // page now keep their picture; scrolling a long page still frees the ones far away, as before.
  if (TV && window.IntersectionObserver && !window.__ivfIoKeep) {
    window.__ivfIoKeep = true;
    var IO = window.IntersectionObserver;
    var KeepIO = function (cb, opts) {
      return new IO(function (entries, obs) {
        // ...and (2026-12-03) not on a page being scrolled either: each poster that left the screen was
        // emptied and filled again when it came back, so scrolling a library re-decoded the same posters
        // over and over (one 11 times in 5 s on the S90D) and each swap restyled the whole page - the
        // library scrolled at ~6 frames a second. A poster now keeps its picture once it has one.
        // (pictures only - Jellyfin's lazy pictures carry the 'lazy' class; any other watcher is told as before)
        var keep = entries.filter(function (en) {
          var t = en.target;
          return en.isIntersecting || !(t.classList && t.classList.contains('lazy')) && !(t.closest && t.closest('.page.hide'));
        });
        if (keep.length) cb(keep, obs);
      }, opts);
    };
    KeepIO.prototype = IO.prototype;
    window.IntersectionObserver = KeepIO;
  }

  var COLS = TV ? 5 : 7; // web: smaller posters, 7 per row (same ~72% density as its other pages)
  function addStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var d = TV ? 'var(--ivf-dp)' : '(var(--ivf-dp) * 0.72)'; // web: ~72% of the TV size
    var L = 'html.ivf-lib-on ';
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = [
      ':root{--ivf-dp:calc(100vw / 960)}@media (max-width:760px) and (orientation:portrait){:root{--ivf-dp:calc(100vw / 280)}}@media (max-height:500px) and (orientation:landscape){:root{--ivf-dp:calc(100vw / 640)}}',
      // No "press" shrink when choosing a poster/card (ElegantFin: .emby-button:active scale(.98),
      // .cardScalable:active scale(1)); the focus grow stays
      '.card:active,.card.emby-button:active{transform:none !important;filter:none !important}',
      '.card-hoverable .cardScalable:active{transform:none !important}',
      // ElegantFin's pointer-hover zooms (picture 1.025 -> back to 1 over the play button; card 1.02):
      // the Samsung remote acts as a pointer, so pressing OK showed as the picture zooming smaller
      '.card-hoverable:hover .cardScalable,.card-hoverable:hover .itemSelectionPanel{transform:none !important}',
      '.cardImageContainer{transform:none !important;transition:none !important}',
      // Highlighted poster: same size as the others (no grow, no shrink) - just the white outline
      '.itemsContainer .card,.itemsContainer .card:focus,.itemsContainer .card:focus-within{transform:none !important}',
      '.itemsContainer .card .cardScalable,.itemsContainer .card:focus .cardScalable{transform:none !important}',
      '.itemsContainer .card > .cardBox{transition:none !important;transform:none !important}',
      '.itemsContainer .card:focus > .cardBox{transform:none !important}',
      // The theme's white outline is a border INSIDE the poster frame, so highlighting squeezed the
      // picture smaller. No border at all; the outline is drawn OUTSIDE the picture instead.
      // (the server's custom CSS has .card:focus .cardBox:not(.visualCardBox) .cardScalable{border:3px solid white !important},
      // specificity 0,5,0 - :not(#ivf-x) adds an id's weight so these rules always win)
      '.itemsContainer .card .cardScalable:not(#ivf-x),.itemsContainer .card:focus .cardScalable:not(#ivf-x),',
      '.itemsContainer .card .cardBox:not(#ivf-x),.itemsContainer .card:focus .cardBox:not(#ivf-x){border:0 none !important}',
      '.itemsContainer .card:focus .cardScalable:not(#ivf-x){box-shadow:0 0 0 3px #fff !important}',
      // Pressing OK moves focus away while the next page opens, so the focus grow (scale 1.07) would
      // animate back down = a visible "shrink". Keep a pressed card grown until the page has changed.
      '.card.ivf-pressed>.cardBox{transform:none !important;transition:none !important}',
      // leaving a library for a title page: the library is hidden at once (see styleNow)
      // (opacity, NOT visibility:hidden: hiding the focused poster makes the browser drop its focus, so
      // Back to the library had nothing to return to - no poster selected, next press = top-left)
      'html.ivf-lib-leaving .page.libraryPage:not(#itemDetailPage):not(.homePage){opacity:0 !important;pointer-events:none !important}',
      // (no raised z-index any more: posters don't grow, and a raised poster showed THROUGH the next
      // page for a moment - e.g. in the middle of a show's page)
      TV ? L + '.skinHeader{display:none !important}' : '',
      L + '.alphaPicker,' + L + '.alphaPickerContainer{display:none !important}',
      // TV: no half-second fade-in over the blurred placeholder for each poster - Jellyfin redraws the grid
      // on Back from a title, so already-downloaded posters went sharp -> blurred -> sharp (2026-12-02).
      // A poster still downloading keeps its blurred placeholder until it arrives.
      TV ? L + '.page.libraryPage .itemsContainer .lazy-image-fadein,' + L + '.page.libraryPage .itemsContainer .lazy-image-fadein-fast{-webkit-animation:none !important;animation:none !important}' : '',
      // TV: the toolbar rows are hidden by their markup too, from the first frame - tagging them
      // (.ivf-lib-toolbar, in update()) runs ~100+ ms after Jellyfin draws the page, and on the Samsung
      // the view/sort/filter icons flashed up in that gap (user 2026-12-02: "old jellyfin menu")
      TV ? L + '.ivf-lib-toolbar,' + L + '.page.libraryPage .pageTabContent > .flex.align-items-center.justify-content-center.focuscontainer-x:not(.itemsContainer),' +
        L + '.page.libraryPage .paging,' + L + '.page.libraryPage .btnPlayAll,' + L + '.page.libraryPage .btnShuffle,' + L + '.page.libraryPage .btnSelectView,' +
        L + '.page.libraryPage .btnSort,' + L + '.page.libraryPage .btnFilter-wrapper,' + L + '.page.libraryPage .btnNewCollection{display:none !important}'
        : L + '.btnSort,' + L + '.btnFilter,' + L + '.btnSelectView,' + L + '.btnShuffle,' + L + '.btnPlay,' + L + '.btnNewCollection{display:none !important}',
      // web (Jellyfin 12 desktop): the toolbar row in the top bar - keep the library name and the
      // Previous / Next page buttons, hide the item count, Play All, Shuffle, Filter, Sort and View settings
      TV ? '' : L + '.MuiToolbar-root .MuiChip-root,' + L + '.MuiToolbar-root button[title="Play All"],' + L + '.MuiToolbar-root button[title="Shuffle"],' +
        L + '.MuiToolbar-root button[title="Filter"],' + L + '.MuiToolbar-root button[title="Sort"],' + L + '.MuiToolbar-root button[title="View settings"],' +
        L + '.alphaPicker-fixed-right{display:none !important}',
      // web: no "1-38 of 38" + menu row above the posters (the one under them is enough), so the
      // posters start right under the top bar
      TV ? '' : L + '.page:not(.hide).libraryPage .itemsViewSettingsContainer{display:none !important}',
      // web, Desktop (legacy) layout: Jellyfin's own header (back, menu, title, icons) stays, but not its
      // Shows / Suggestions / Upcoming ... tabs, and not the "1-12 of 12" row above the posters (the
      // row under them keeps the page buttons for big libraries)
      // ... and that header stays at the top of the page and scrolls away with it (fixed, it followed
      // the page down and blurred the posters scrolling under it)
      // (every web page, not only libraries)
      TV ? '' : 'html:not(.layout-tv) .skinHeader{position:absolute !important}' +
        L + '.skinHeader .headerTabs{display:none !important}' +
        L + '.page:not(.hide).libraryPage .pageTabContent .ivf-lib-toolbar:has(~ .itemsContainer){display:none !important}',
      // web: the mouse pointer selects like the remote (white outline just outside the poster)
      TV ? '' : L + '.itemsContainer .card:hover .cardScalable:not(#ivf-x){box-shadow:0 0 0 3px #fff !important}',
      // Android's library grid (measured on the Fire TV app): posters start 36dp from the top, 32dp from
      // the left and 16dp from the right, 170dp wide with 16dp between them; title 14sp semi-bold +
      // year 12sp centred under each poster
      // web: just a small gap under Jellyfin's top bar (the page kept ~80px for a tabs row that isn't shown).
      // In some layouts the page starts BEHIND the bar, so padUnderHeader() adds the bar's overlap.
      L + '.page:not(.hide).libraryPage{padding-top:calc(var(--ivf-lib-under,0px) + ' + d + ' * ' + (TV ? 36 : 16) + ') !important}',
      // 5 posters per row (the theme lays this out as a 4-column grid; force a plain 5-across wrap),
      // every card in a row as tall as the tallest one, posters at the top (Samsung: a 2-line title
      // lifted its poster above the rest of the row; then, with each card only as tall as its own title,
      // selecting a 2-line title moved the whole page up a little, because the TV centres the selected
      // card - user 2026-12-03)
      L + '.page:not(.hide).libraryPage .itemsContainer.vertical-wrap{display:flex !important;flex-wrap:wrap !important;align-items:stretch !important;grid-template-columns:none !important;',
      // (web: equal gaps both sides, 24 + 24 = Android's 32 + 16, so the posters keep their size)
      'padding-left:calc(' + d + ' * ' + (TV ? 32 : 24) + ') !important;padding-right:calc(' + d + ' * ' + (TV ? 16 : 24) + ') !important;margin:0 !important;width:auto !important;justify-content:flex-start !important;box-sizing:border-box;',
      'gap:0 !important;column-gap:calc(' + d + ' * 16) !important;row-gap:calc(' + d + ' * 25) !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer.vertical-wrap > .card{width:calc((100% - ' + d + ' * ' + (16 * (COLS - 1)) + ') / ' + COLS + ') !important;max-width:none !important;min-width:0 !important;',
      'flex:0 0 calc((100% - ' + d + ' * ' + (16 * (COLS - 1)) + ') / ' + COLS + ') !important;margin:0 !important;padding:0 !important;box-sizing:border-box;',
      // (each card is a <button>, which centres what's inside it from top to bottom: in a row stretched to a
      // 2-line title, the 1-line cards' posters sat 20px lower - laid out from the top instead)
      'display:flex !important;flex-direction:column !important;justify-content:flex-start !important;align-items:stretch !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer.vertical-wrap > .card > .cardBox{margin:0 !important;padding:0 !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer.vertical-wrap > .card .cardScalable{margin:0 !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer .cardScalable{border-radius:calc(var(--ivf-dp) * 4) !important;overflow:hidden}',
      L + '.page:not(.hide).libraryPage .itemsContainer .cardFooter{padding-top:calc(' + d + ' * 8) !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer .cardText{font-size:calc(' + d + ' * 12) !important;line-height:calc(' + d + ' * 16) !important;font-weight:400 !important;letter-spacing:calc(' + d + ' * 0.4) !important;color:#d1d5db !important;opacity:.9;padding:0 calc(' + d + ' * 4) !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer .cardText-first{font-size:calc(' + d + ' * 14) !important;line-height:calc(' + d + ' * 20) !important;font-weight:600 !important;letter-spacing:calc(' + d + ' * 0.25) !important;opacity:1}',
      // no extra side padding from the page/tab wrappers around the grid
      L + '.page:not(.hide).libraryPage .pageTabContent,' + L + '.page:not(.hide).libraryPage .padded-left{padding-left:0 !important}',
      L + '.page:not(.hide).libraryPage .pageTabContent,' + L + '.page:not(.hide).libraryPage .padded-right{padding-right:0 !important}',
      // Jellyfin's newer (phone app) layout keeps room for its top bar twice on library pages it draws itself
      // (e.g. a mixed library): above the page AND inside it - a big empty band over the posters (user 2026-11-22)
      TV ? '' : 'body:has(header.MuiAppBar-root) .page.libraryPage.pageWithAbsoluteTabs:not(.hide){padding-top:12px !important}',
      // Phone app layout (2026-11-22, user): no second bar with the library name and page arrows on
      // IvanaFin libraries with one page (a big library keeps it: its arrows change page) - the posters start under the top bar (its spacer follows the bar's height)
      TV ? '' : L + 'header.MuiAppBar-root:not(:has(button[title="Next"]:not(:disabled))):not(:has(button[title="Previous"]:not(:disabled))) > .MuiToolbar-root ~ .MuiToolbar-root{display:none !important}' + L + 'header.MuiAppBar-root:not(:has(button[title="Next"]:not(:disabled))):not(:has(button[title="Previous"]:not(:disabled))) + div[style*="height"]{height:48px !important}',
      // Phone (2026-11-22): 3 posters per row, 12px apart, 16px from the edges
      '@media (max-width:760px) and (orientation:portrait){',
      L + '.page:not(.hide).libraryPage .itemsContainer.vertical-wrap{padding-left:16px !important;padding-right:16px !important;column-gap:12px !important;row-gap:18px !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer.vertical-wrap > .card{width:calc((100% - 24px) / 3) !important;flex:0 0 calc((100% - 24px) / 3) !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer .cardText{font-size:12px !important;line-height:16px !important}',
      L + '.page:not(.hide).libraryPage .itemsContainer .cardText-first{font-size:13px !important;line-height:18px !important}',
      '}'
    ].join('');
    document.head.appendChild(s);
  }

  function onLibraryRoute() {
    return /^#\/(movies|tv|list|musicvideos)(\.html)?(\?|$)/.test(location.hash || '');
  }

  var offTimer = null, offWaits = 0;
  function libraryStillShown() {
    // (Jellyfin also gives title pages and Home the libraryPage class - those don't count)
    var p = document.querySelector('.page.libraryPage:not(.hide):not(#itemDetailPage):not(.homePage)');
    return !!(p && p.getClientRects().length);
  }
  function update() {
    var on = onLibraryRoute();
    addStyle(); // (also holds the no-press-shrink rule used on every page)
    clearTimeout(offTimer);
    if (on) offWaits = 0;
    if (!on && libraryStillShown() && offWaits < 30) {
      // The address has moved on (e.g. into a show) but the library is still on screen while the next
      // page loads: keep its styling (else its toolbar and A-Z picker flash up), look again shortly
      // (at most ~4.5 s, in case a library page ever lingers)
      offWaits++;
      offTimer = setTimeout(update, 150);
      return;
    }
    offWaits = 0;
    document.documentElement.classList.toggle('ivf-lib-on', on);
    if (!on) return;
    // Tag the toolbar rows (paging + play/shuffle/view/sort/filter) of the visible library page
    var page = document.querySelector('.page.libraryPage:not(.hide)');
    if (!page) return;
    page.querySelectorAll('.btnSort, .btnFilter, .btnSelectView, .btnShuffle, .btnPlay, .paging, .itemsViewSettingsContainer').forEach(function (el) {
      var row = el.closest('.itemsViewSettingsContainer') || el.closest('.flex.align-items-center.justify-content-center') || el.parentElement;
      if (row && row !== page && !row.classList.contains('ivf-lib-toolbar') && !row.querySelector('.itemsContainer')) row.classList.add('ivf-lib-toolbar');
    });
    if (!TV) padUnderHeader(page);
    learnTemplate(page);
    upgradePosters(page);
  }

  // Web: how far the visible top bar reaches over the page's top edge (0 when the page starts below it)
  function padUnderHeader(page) {
    var bottom = 0;
    var scroller = document.scrollingElement || document.documentElement;
    var sy = scroller.scrollTop || 0;
    Array.prototype.forEach.call(document.querySelectorAll('header.MuiAppBar-root, .skinHeader'), function (h) {
      var cs = getComputedStyle(h);
      if (!h.getClientRects().length || cs.visibility === 'hidden') return;
      // a fixed bar always covers the top of the screen; one that scrolls with the page (legacy
      // header, see above) covers the top of the page - measure it in page terms
      bottom = Math.max(bottom, Math.round(h.getBoundingClientRect().bottom + (cs.position === 'fixed' ? 0 : sy)));
    });
    var top = Math.round(page.getBoundingClientRect().top);
    top += sy; // the page's top edge in the document, not where it is scrolled to
    var under = Math.max(0, bottom - top);
    var want = under + 'px';
    if (document.documentElement.style.getPropertyValue('--ivf-lib-under') !== want) document.documentElement.style.setProperty('--ivf-lib-under', want);
  }

  // Jellyfin asks the server for posters sized for ITS grid (e.g. 213x320 on the web), but ours draws
  // them bigger (5 or 7 per row), so they looked soft. Ask again at the size actually on screen (x the
  // screen's pixel density), rounded up to 100px steps so the server's image cache is reused.
  function wantedUrl(url, box) {
    if (!url || url.indexOf('/Images/') < 0 || !box.width) return null;
    var dpr = Math.max(1, window.devicePixelRatio || 1);
    var w = Math.ceil(box.width * dpr / 100) * 100, h = Math.ceil(box.height * dpr / 100) * 100;
    var m = /[?&](?:fillWidth|maxWidth|width)=(\d+)/i.exec(url);
    if (m && +m[1] >= w) return null; // already sharp enough
    // close enough (within 10% of the size on screen): the TV asks for 320 px posters drawn 339 px wide -
    // fetching every poster a second time at 400 px doubled the downloads and picture decoding while a
    // library opened and scrolled, for no visible difference (2026-12-03, measured on the S90D)
    if (m && +m[1] >= box.width * dpr * 0.9) return null;
    // (by parameter: a regex taking "&" with each match skipped the next one - fillHeight came out twice,
    // a new address the TV downloaded again on every Back, round 12)
    var i = url.indexOf('?'), base = i < 0 ? url : url.slice(0, i);
    var ps = i < 0 ? [] : url.slice(i + 1).split('&').filter(function (p) {
      return p && !/^(fillWidth|fillHeight|maxWidth|maxHeight|width|height)=/i.test(p);
    });
    ps.push('fillWidth=' + w, 'fillHeight=' + h);
    return base + '?' + ps.join('&');
  }
  // Each picture is checked once (per picture address and window size): measuring every poster on every
  // page change was one of the slowest things on the Samsung TV.
  // All sizes are read first, then all pictures changed: reading a size straight after changing a
  // picture made the TV lay the page out again for every poster (~0.55 s per library opened on the S90D).
  var sizeGen = 0;
  function upgradePosters(page) {
    var imgs = [], boxes = [];
    Array.prototype.forEach.call(page.querySelectorAll('.itemsContainer .card img'), function (img) {
      var src = img.getAttribute('src');
      if (img._ivfSeen === src + '|' + sizeGen || img._ivfPend === src + '|' + sizeGen) return; // done / sharper one on its way
      imgs.push({ el: img, src: src, r: img.getBoundingClientRect() });
    });
    Array.prototype.forEach.call(page.querySelectorAll('.itemsContainer .card .cardImageContainer'), function (box) {
      var bg = box.style.backgroundImage;
      if (!bg || box._ivfSeen === bg + '|' + sizeGen || box._ivfPend === bg + '|' + sizeGen) return;
      boxes.push({ el: box, bg: bg, r: box.getBoundingClientRect() });
    });
    // The sharper picture is downloaded first and swapped in once it's there: swapping the address
    // straight away left every poster blank until its new picture arrived (2026-12-02, seen on the TV)
    imgs.forEach(function (o) {
      var n = wantedUrl(o.src, o.r), gen = sizeGen;
      if (n) {
        o.el._ivfSeen = n + '|' + gen; o.el._ivfPend = o.src + '|' + gen;
        whenLoaded(n, function () {
          if (o.el.getAttribute('src') !== o.src) return; // Jellyfin has put another picture in since
          o.el.removeAttribute('srcset'); o.el.setAttribute('src', n);
        });
      } else if (o.r.width) o.el._ivfSeen = o.src + '|' + gen; // not laid out yet: look again later
    });
    boxes.forEach(function (o) {
      var mm = /url\(["']?([^"')]+)["']?\)/.exec(o.bg), gen = sizeGen;
      var nb = mm && wantedUrl(mm[1], o.r);
      if (nb) {
        var want = 'url("' + nb + '")';
        o.el._ivfSeen = want + '|' + gen; o.el._ivfPend = o.bg + '|' + gen;
        whenLoaded(nb, function () {
          if (o.el.style.backgroundImage !== o.bg) return; // Jellyfin has put another picture in since
          o.el.style.backgroundImage = want;
          o.el._ivfSeen = o.el.style.backgroundImage + '|' + gen; // (as the browser writes it back)
        });
      } else if (o.r.width) o.el._ivfSeen = o.bg + '|' + gen;
    });
  }
  function whenLoaded(url, fn) {
    var im = new Image();
    im.onload = fn; // (a failed download keeps Jellyfin's own picture)
    im.src = url;
  }

  // TV: a library's first posters downloaded while its tile is selected on Home, so they're already
  // there when the library opens (they came ~0.5 s after the grid, user 2026-12-03). The poster address
  // must be exactly the one Jellyfin will ask for: its shape is learnt from the last library shown
  // (Jellyfin sizes posters for the screen), with this item's id and picture tag put in.
  var TPL_KEY = 'ivf-poster-tpl';
  function learnTemplate(page) {
    if (!TV) return;
    var box = page.querySelector('.itemsContainer .card .cardImageContainer[style*="Images/Primary"]');
    var mm = box && /url\(["']?([^"')]+)["']?\)/.exec(box.style.backgroundImage);
    var u = mm && mm[1], m = u && /\/Items\/([0-9a-f]{32})\/Images\/Primary\?.*?\btag=([0-9a-f]+)/i.exec(u);
    if (!m) return;
    var tpl = u.replace(m[1], '{id}').replace('tag=' + m[2], 'tag={tag}');
    if (/fillWidth=400&fillHeight=600$/.test(tpl)) return; // our own sharper copy, not Jellyfin's address
    try { if (localStorage.getItem(TPL_KEY) !== tpl) localStorage.setItem(TPL_KEY, tpl); } catch (e) {}
  }
  var warm = { id: '', t: 0, keep: [] }, warmTimer = null;
  function warmLibrary(libId) {
    var tpl = null;
    try { tpl = localStorage.getItem(TPL_KEY); } catch (e) {}
    var api = window.ApiClient;
    if (!tpl || !api || !api.getCurrentUserId || (warm.id === libId && Date.now() - warm.t < 120000)) return;
    warm.id = libId; warm.t = Date.now();
    api.getItems(api.getCurrentUserId(), {
      ParentId: libId, Recursive: true, IncludeItemTypes: 'Movie,Series', SortBy: 'SortName,ProductionYear',
      SortOrder: 'Ascending', Limit: 15, ImageTypeLimit: 1, EnableImageTypes: 'Primary', EnableUserData: false
    }).then(function (r) {
      // (kept for 2 minutes so the browser holds on to them)
      warm.keep = ((r && r.Items) || []).filter(function (it) { return it.ImageTags && it.ImageTags.Primary; }).map(function (it) {
        var im = new Image();
        im.src = tpl.replace('{id}', it.Id).replace('{tag}', it.ImageTags.Primary);
        return im;
      });
    }, function () {});
  }
  if (TV) {
    document.addEventListener('focusin', function (e) {
      var t = e.target && e.target.closest && e.target.closest('#ivf-shome .ivf-sh-tile[data-id]');
      clearTimeout(warmTimer);
      if (!t) return;
      warmTimer = setTimeout(function () { if (document.activeElement === t) warmLibrary(t.getAttribute('data-id')); }, 300);
    }, true);
  }
  window.addEventListener('resize', function () {
    sizeGen++;
    var page = onLibraryRoute() && document.querySelector('.page.libraryPage:not(.hide)');
    if (page) upgradePosters(page);
  });

  function pressed(card) {
    if (!card || !card.classList.contains('show-animation')) return;
    card.classList.add('ivf-pressed');
    setTimeout(function () { card.classList.remove('ivf-pressed'); }, 2500);
  }
  document.addEventListener('click', function (e) { pressed(e.target.closest && e.target.closest('.card')); }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.keyCode !== 13) return;
    var a = document.activeElement;
    pressed(a && a.closest && a.closest('.card'));
  }, true);

  // Back to a library (e.g. from a show): switch the library styling on in the same moment, before the
  // browser draws Jellyfin's cached page with its tabs/toolbar (a setTimeout alone let it flash)
  // Only ever switches the styling ON at once (arriving at a library). Leaving a library, the address
  // changes before the next page has replaced it - switching OFF here showed the library's toolbar and
  // A-Z picker again for a moment; update() (on viewshow, once the new page is up) switches it off.
  function styleNow() {
    addStyle();
    if (onLibraryRoute()) document.documentElement.classList.add('ivf-lib-on');
    // Into a film/show from a library: hide the library page at once. During Jellyfin's page switch it
    // stays visible for a frame or more under the still-empty title page (on the TV the poster that was
    // pressed showed in the middle of the show's page). Back out: shown again at once.
    var html = document.documentElement;
    if (/^#\/details(\?|$)/.test(location.hash || '')) {
      if (html.classList.contains('ivf-lib-on')) html.classList.add('ivf-lib-leaving');
    } else html.classList.remove('ivf-lib-leaving');
  }
  window.addEventListener('ivf-nav', styleNow); // forward (pushState) and Back
  window.addEventListener('hashchange', function () { styleNow(); setTimeout(update, 0); });
  document.addEventListener('viewshow', function () { setTimeout(update, 0); });
  // One page watcher shared by all IvanaFin scripts (each used to watch the whole page on its own,
  // which added up on the Samsung TV). Whichever script loads first creates it.
  var ivfWatch = window.IvfWatch || (window.IvfWatch = (function () {
    var subs = [];
    new MutationObserver(function (recs) {
      // (the Music player's own clock / lyrics updates every second don't concern the other scripts)
      for (var j = 0; j < recs.length; j++) if (!recs[j].target.closest || !recs[j].target.closest('#ivf-music')) break;
      if (j === recs.length) return;
      for (var i = 0; i < subs.length; i++) subs[i]();
    }).observe(document.documentElement, { childList: true, subtree: true });
    return function (fn, ms) {
      var queued = false;
      subs.push(function () {
        if (queued) return;
        queued = true;
        setTimeout(function () { queued = false; fn(); }, ms);
      });
    };
  })());
  ivfWatch(function () { update(); }, 100);
  update();

  // Web, Desktop (legacy) layout: Jellyfin's top bar scrolls away with the page on EVERY page (the
  // CSS above makes it part of the page). Pages that scroll inside their own full-screen panel
  // (show page, Music, Discover...) don't move the page itself, so the bar is moved up by the panel's
  // scroll here. While the bar moves, the fades our full-screen pages drew at the top of the screen
  // (for content passing under a see-through bar) are switched off.
  if (!TV) {
    var hdrY = -1;
    var legacyBar = function () {
      var h = document.querySelector('.skinHeader');
      return h && !document.querySelector('header.MuiAppBar-root') && !document.documentElement.classList.contains('layout-tv') ? h : null;
    };
    var moveBar = function (y) {
      var h = legacyBar();
      document.documentElement.classList.toggle('ivf-hdr-moves', !!h);
      if (!h) return;
      y = Math.max(0, Math.round(y));
      if (y === hdrY) return;
      hdrY = y;
      h.style.transform = y ? 'translateY(-' + y + 'px)' : '';
    };
    var fx = document.createElement('style');
    fx.textContent = 'html.ivf-hdr-moves .ivf-mv-scroll,html.ivf-hdr-moves .ivf-tvs-scroll,html.ivf-hdr-moves .ivf-dsc-scroll,html.ivf-hdr-moves .nps{-webkit-mask-image:none !important;mask-image:none !important}';
    document.head.appendChild(fx);
    document.addEventListener('scroll', function (e) {
      var t = e.target;
      // film and show pages (2026-11-12, user request): the bar's buttons stay fixed in place; the page
      // scrolls under it and fades out there (their .ivf-mv-scroll / .ivf-tvs-scroll mask)
      var de = document.documentElement;
      // (and Discover - round-4 beta: its tabs were left half under the moving bar)
      if (de.classList.contains('ivf-movie-on') || de.classList.contains('ivf-show-on') || de.classList.contains('ivf-dsc-on')) {
        moveBar(0);
        de.classList.remove('ivf-hdr-moves');
        return;
      }
      if (!t || t === document || t === document.documentElement || t === document.body) return moveBar(0); // the page itself: CSS does it
      if ((document.scrollingElement || document.documentElement).scrollTop > 0) return; // page already scrolled
      if (t.clientHeight < innerHeight * 0.6) return; // a row of posters, a list... not the page's main panel
      // a pop-up window's list (Media Information, Audio, Subtitles, Season...): the bar stays put
      if (t.closest && t.closest('.ivf-mv-dlg, .ivf-dialog, .ivf-dd-dlg, .dialogContainer, [role="dialog"]')) return;
      moveBar(t.scrollTop);
    }, true);
    window.addEventListener('ivf-nav', function () { moveBar(0); });
    moveBar(0);
    // Mouse wheel over the top bar: our full-screen pages scroll inside their own box, so the wheel
    // reached the page behind (only the bar moved away). Send it to the box under the bar instead.
    document.addEventListener('wheel', function (e) {
      var bar = e.target && e.target.closest && e.target.closest('.skinHeader');
      if (!bar || !e.deltaY) return;
      var under = document.elementsFromPoint(e.clientX, e.clientY).filter(function (el) { return !bar.contains(el) && el !== bar; })[0];
      for (var el = under; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        var oy = getComputedStyle(el).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
          e.preventDefault();
          el.scrollTop += e.deltaY;
          return;
        }
      }
    }, { passive: false, capture: true });
  }
})();
