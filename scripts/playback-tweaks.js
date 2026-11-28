// IvanaFin playback tweaks for the web and the Samsung app (performance, 2026-11-14):
// 1. Soundtrack: browsers and the Samsung TV can't play DTS or TrueHD, so the server converts the sound
//    on the fly (slower start, slower skipping). When a file also has an English track the TV can play
//    (AC3 / E-AC3 / AAC...), that one is asked for instead. A track picked by hand in the player is kept.
// 2. Image subtitles (PGS, Blu-ray style): back to Jellyfin's default = the server burns them into the
//    picture, so they show at once (2026-11-22, user). Drawing them in the app (Jellyfin's "Render PGS
//    subtitles", which IvanaFin turned on 2026-11-14) made the first use of a big film wait minutes while
//    the server pulled the subtitles out of the whole file. Our earlier 'true' is undone once per device;
//    the setting can still be turned on by hand in Settings > Subtitles.
// 3. Paused = the player buttons and the progress bar stay on screen (2026-11-17, user). Jellyfin fades
//    them out after a few seconds even when paused; while the video is paused the hiding is undone.
// 4. The film or show logo at the top of the player instead of the typed title (2026-11-17, user: like the
//    Android app). No logo: the title stays.
(function () {
  'use strict';
  if (window.__ivfPlaybackTweaks) return;
  window.__ivfPlaybackTweaks = true;

  try {
    if (localStorage.getItem('ivf-pgs-burnin') === null) {
      localStorage.removeItem('subtitlerenderpgs');
      localStorage.setItem('ivf-pgs-burnin', '1');
    }
  } catch (e) {}

  var UNPLAYABLE = { dts: 1, truehd: 1, mlp: 1 };
  // given: the track the app asked for (it always names one - the default); only that default is replaced
  function pickAudio(streams, given) {
    var auds = streams.filter(function (s) { return s.Type === 'Audio'; });
    if (!auds.length) return null;
    var eng = auds.filter(function (s) { return s.Language === 'eng'; });
    var pool = eng.length ? eng : auds;
    var chosen = pool.filter(function (s) { return s.IsDefault; })[0] || pool[0];
    if (!UNPLAYABLE[(chosen.Codec || '').toLowerCase()]) return null; // the server's choice plays as it is
    if (given != null && given !== '' && +given !== chosen.Index) return null; // another track was picked by hand
    // never an extra: commentary, music-only score, audio description, sound effects, audience recordings...
    var EXTRA = /commentary|isolated|score|audio description|descriptive|visually impaired|\bsfx\b|effects|audience|workprint|karaoke/i;
    var ok = pool.filter(function (s) {
      return !UNPLAYABLE[(s.Codec || '').toLowerCase()] && !EXTRA.test((s.Title || '') + ' ' + (s.DisplayTitle || '')) &&
        // never fewer channels than the default (7.1 -> 5.1 is fine; surround -> stereo is not: then the
        // server converts the surround track instead, as before)
        (s.Channels || 0) >= Math.min(chosen.Channels || 2, 6);
    });
    if (!ok.length) return null;
    // closest to the track it replaces: same number of channels first, then the most words of its name in
    // common (fan editions carry several mixes - "1977 35mm stereo mix" in DTS and again in AC3), then the
    // most channels (5.1 beats stereo), then the order in the file
    var words = function (s) {
      return ((s.Title || '') + ' ' + (s.DisplayTitle || '')).toLowerCase().replace(/[^a-z0-9.]+/g, ' ').split(' ').filter(function (w) {
        return w.length > 2 && !/^(dts|dolby|digital|plus|truehd|ac3|eac3|aac|flac|pcm|english|eng|kbps|khz|default)$/.test(w);
      });
    };
    var target = words(chosen);
    var score = function (s) {
      var w = words(s), n = 0;
      for (var i = 0; i < target.length; i++) if (w.indexOf(target[i]) >= 0) n++;
      return n;
    };
    ok.forEach(function (s, i) { s._ivfOrder = i; });
    ok.sort(function (a, b) {
      return ((b.Channels === chosen.Channels) - (a.Channels === chosen.Channels)) ||
        (score(b) - score(a)) || ((b.Channels || 0) - (a.Channels || 0)) || (a._ivfOrder - b._ivfOrder);
    });
    return ok[0].Index;
  }

  // the web app asks for PlaybackInfo with an XMLHttpRequest: held back until the soundtrack is chosen
  var X = XMLHttpRequest.prototype, open = X.open, send = X.send, setHeader = X.setRequestHeader;
  X.open = function (method, url) {
    this._ivf = { method: method, url: String(url), async: arguments[2] !== false, headers: [] };
    return open.apply(this, arguments);
  };
  X.setRequestHeader = function (k, v) {
    if (this._ivf) this._ivf.headers.push([k, v]);
    return setHeader.apply(this, arguments);
  };
  X.send = function (body) {
    var r = this._ivf, xhr = this;
    try {
      var pm = r && /\/Items\/([0-9a-f]{32})\/PlaybackInfo/i.exec(r.url);
      if (pm) { playingId = pm[1]; pendingPlay = Date.now(); }
      var m = r && r.async && r.method === 'POST' && /\/Items\/([0-9a-f]{32})\/PlaybackInfo/i.exec(r.url);
      if (m && !/[?&]AudioStreamIndex=\d/i.test(r.url) && window.ApiClient) {
        var data = body ? JSON.parse(body) : {};
        ApiClient.getItem(ApiClient.getCurrentUserId(), m[1]).then(function (item) {
          var src = (item.MediaSources || [])[0];
          var want = src && pickAudio(src.MediaStreams || [], data.AudioStreamIndex);
          if (want == null) return send.call(xhr, body);
          data.AudioStreamIndex = want;
          open.call(xhr, 'POST', r.url + (r.url.indexOf('?') < 0 ? '?' : '&') + 'AudioStreamIndex=' + want, true);
          r.headers.forEach(function (h) { setHeader.call(xhr, h[0], h[1]); });
          send.call(xhr, JSON.stringify(data));
        }, function () { send.call(xhr, body); });
        return;
      }
    } catch (e) {}
    return send.apply(this, arguments);
  };

  // 4. logo at the top of the player
  var playingId = null, logoDone = null, logoEls = [];
  function d(n) { return "calc(var(--ivf-dp, 100vw / 960) * " + n + ")"; }
  function osdLogo() {
    var header = document.querySelector(".skinHeader.osdHeader");
    var old = document.querySelector(".ivf-osd-logo");
    function dropOld() { logoEls.forEach(function (x) { if (x.parentNode) x.parentNode.removeChild(x); }); logoEls = []; }
    if (!header) { // left the player: the normal header again
      if (old) dropOld();
      var t0 = document.querySelector(".skinHeader .pageTitle.ivf-logo-title");
      if (t0) { t0.classList.remove("ivf-logo-title"); t0.style.visibility = ""; }
      logoDone = null;
      return;
    }
    if (!playingId || !window.ApiClient || logoDone === playingId) return;
    logoDone = playingId;
    dropOld();
    var id = playingId;
    ApiClient.getItem(ApiClient.getCurrentUserId(), id).then(function (item) {
      if (id !== playingId) return;
      var src = item.ImageTags && item.ImageTags.Logo ? { id: item.Id, tag: item.ImageTags.Logo } : item.ParentLogoItemId ? { id: item.ParentLogoItemId, tag: item.ParentLogoImageTag } : null;
      var h = document.querySelector(".skinHeader.osdHeader"), title = h && h.querySelector(".pageTitle");
      if (!src || !h) return;
      var img = document.createElement("img");
      img.className = "ivf-osd-logo";
      img.alt = "";
      // where the title starts (after the back arrow), as big as the Android logo box (240 x 120 dp less padding)
      var left = title ? title.getBoundingClientRect().left - h.getBoundingClientRect().left : 0;
      // fixed on the page, not inside the header (the header clips it on the web); fades with the header
      var top = title ? title.getBoundingClientRect().top : 0;
      img.style.cssText = "position:fixed;top:" + (top > 4 ? Math.max(8, top - 6) + "px" : d(16)) + ";left:" + (left ? left + "px" : d(16)) + ";max-width:" + d(208) + ";max-height:" + d(88) + ";object-fit:contain;object-position:left top;pointer-events:none;z-index:1001;transition:opacity .3s";
      img.onload = function () {
        if (title) { title.classList.add("ivf-logo-title"); title.style.visibility = "hidden"; }
        // an episode: which one, under the show's logo (round 10: the logo alone didn't say what was playing)
        if (item.Type === "Episode" && img.parentNode) {
          var sub = document.createElement("div");
          sub.className = "ivf-osd-sub";
          var se = (item.ParentIndexNumber != null ? "S" + item.ParentIndexNumber + ":" : "") + (item.IndexNumber != null ? "E" + item.IndexNumber : "");
          sub.textContent = (se ? se + " \u00b7 " : "") + (item.Name || "");
          var r = img.getBoundingClientRect();
          sub.style.cssText = "position:fixed;top:" + Math.round(r.bottom + 6) + "px;left:" + Math.round(r.left) + "px;max-width:" + d(400) + ";font-size:" + d(14) + ";font-weight:500;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.9);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;z-index:1001;transition:opacity .3s";
          document.body.appendChild(sub); logoEls.push(sub);
          syncLogo();
        }
      };
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
      img.src = ApiClient.getScaledImageUrl(src.id, { type: "Logo", maxWidth: 600, tag: src.tag });
      document.body.appendChild(img); logoEls.push(img);
      syncLogo();
    }, function () {});
  }
  // the logo shows and hides with the player header
  // (runs on every class change in the page - nothing to do unless a logo is up: on the TV this used to
  // search the whole page on every focus move, 2026-11-28)
  function syncLogo() {
    if (!logoEls.length) return;
    var h = document.querySelector(".skinHeader.osdHeader");
    var op = h && !h.classList.contains("osdHeader-hidden") && !h.classList.contains("hide") ? "1" : "0";
    logoEls.forEach(function (x) { x.style.opacity = op; });
  }
  setInterval(osdLogo, 700);
  new MutationObserver(syncLogo).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["class"] });

  // 3. keep the controls on screen while paused
  var held = false;
  function video() { var v = document.querySelector("video.htmlvideoplayer") || document.querySelector("video"); return v; }
  function pausedNow() { var v = video(); return !!(v && v.paused && !v.ended && v.readyState > 0 && document.querySelector(".videoOsdBottom")); }
  function unhide() {
    var b = document.querySelector(".videoOsdBottom"), h = document.querySelector(".skinHeader.osdHeader") || document.querySelector(".skinHeader");
    if (b) { b.classList.remove("videoOsdBottom-hidden"); b.classList.remove("hide"); }
    if (h) { h.classList.remove("osdHeader-hidden"); h.classList.remove("hide"); }
    held = true;
  }
  // Web (round 8 beta): with the controls hidden, a click where the Back arrow sits (top-left) paused the film
  // (the click went to the picture) - a click in the top strip while hidden only brings the controls back
  function hiddenOsd() { var h = document.querySelector(".skinHeader.osdHeader"); return !!(h && (h.classList.contains("osdHeader-hidden") || h.classList.contains("hide"))); }
  ["pointerdown", "mousedown", "click", "pointerup", "mouseup"].forEach(function (t) {
    document.addEventListener(t, function (e) {
      if (!video() || !document.querySelector(".videoOsdBottom") || e.clientY > 110 || !hiddenOsd()) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (t === "click") {
        var o = { bubbles: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, pointerType: "mouse" };
        [0, 40].forEach(function (dx) { o.clientX = e.clientX + dx; o.screenX = e.screenX + dx; try { document.dispatchEvent(new PointerEvent("pointermove", o)); } catch (x) {} document.dispatchEvent(new MouseEvent("mousemove", o)); });
      }
    }, true);
  });  // Jellyfin hides by adding classes: undo it at once while paused
  new MutationObserver(function () { if (pausedNow()) { var b = document.querySelector(".videoOsdBottom"); if (b && (b.classList.contains("videoOsdBottom-hidden") || b.classList.contains("hide"))) unhide(); } })
    .observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["class"] });
  document.addEventListener("pause", function (e) { if (e.target && e.target.tagName === "VIDEO") setTimeout(function () { if (pausedNow()) unhide(); }, 0); }, true);
  // playing again: let Jellyfin show the controls normally, so its own timer fades them out as usual
  document.addEventListener("playing", function (e) {
    if (!held || !e.target || e.target.tagName !== "VIDEO") return;
    held = false;
    // (Jellyfin listens for pointermove where it exists, else mousemove, and ignores tiny moves)
    var x = 40 + Math.round(Math.random() * 400), y = 40 + Math.round(Math.random() * 300);
    ["pointermove", "mousemove"].forEach(function (t) {
      try { document.dispatchEvent(t === "pointermove" && window.PointerEvent ? new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerType: "mouse" }) : new MouseEvent(t, { bubbles: true, clientX: x, clientY: y })); } catch (e) {}
    });
  }, true);
  // 5. Back while a video is still starting (round 10, 2026-11-28): the film/show page stays on screen
  //    under the spinner for a few seconds before the player opens. Back in that gap went back from the
  //    PAGE (to the library/Home), then the player opened on top, and the next Back left the player to the
  //    wrong place. Now Back in that gap is held and means "cancel": once the player opens it is closed
  //    again at once, which lands on the page the video was started from.
  var pendingPlay = 0, cancelPlay = 0;
  // (pendingPlay is set by the PlaybackInfo request hook above)
  // a play button pressed counts from that moment (Back in the first half second came before the player
  // had asked the server for anything)
  var PLAYSEL = '.ivf-ep, .ivf-play-next, .ivf-mv-btn.play, .ivf-mv-btn.restart, .btnPlay, .btnResume, .btnReplay, [data-action="play"], [data-action="resume"]';
  var pressAt = 0;
  function markPress(e) {
    if (e.type === 'keydown' && !(e.keyCode === 13 || e.key === 'Enter')) return;
    var t = e.type === 'click' ? e.target : document.activeElement;
    if (t && t.closest && t.closest(PLAYSEL) && !/music/i.test(location.hash)) pressAt = Date.now();
  }
  document.addEventListener('keydown', markPress, true);
  document.addEventListener('click', markPress, true);
  function starting() {
    if (/^#\/video/.test(location.hash) || /music/i.test(location.hash)) return false;
    if (pressAt && Date.now() - pressAt < 2500) return true;
    return pendingPlay && Date.now() - pendingPlay < 20000 && !!document.querySelector('.docspinner.mdlSpinnerActive');
  }
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (!(k === 27 || k === 8 || k === 10009 || k === 461 || e.key === 'GoBack' || e.key === 'BrowserBack')) return;
    if (k === 8 && /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) return;
    if (!starting()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (cancelPlay) return;
    cancelPlay = Date.now();
    // stop the start at once (a slow start could otherwise sit there for many seconds); Jellyfin's own
    // Stop command, as the remote's Stop key would send it
    try { document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 413, key: 'MediaStop', code: 'MediaStop', bubbles: true, cancelable: true })); } catch (x) {}
    // the player arrives by pushState (no hashchange), so watch for it
    var lastSpin = Date.now();
    var iv = setInterval(function () {
      if (document.querySelector('.docspinner.mdlSpinnerActive')) lastSpin = Date.now();
      if (/^#\/video/.test(location.hash)) {
        clearInterval(iv); pendingPlay = 0;
        setTimeout(function () { cancelPlay = 0; if (/^#\/video/.test(location.hash)) history.back(); }, 300);
      } else if (Date.now() - cancelPlay > 20000 || Date.now() - lastSpin > 2500) {
        clearInterval(iv); cancelPlay = 0; // never opened (error / music): nothing to close
      }
    }, 150);
  }, true);

  // 6. Video player on the TVs (round 10): Jellyfin's own key list has no entry for the remote's Pause key
  //    (key code 19 = "MediaPause" on Samsung), so only Play/Pause paused. And remote focus in the player
  //    was hard to follow: the selected button was a blue disc (white ring everywhere else in IvanaFin), the
  //    selected time bar showed nothing, and Up from the time bar jumped to the top-left Back arrow (the
  //    button row has a gap in the middle). Now: white ring, a bigger knob on the selected time bar, Up from
  //    the bar / Down from Back go to the play/pause button.
  var TVP = (typeof tizen !== 'undefined' || !!window.PalmSystem) || localStorage.getItem('layout') === 'tv';
  function onVideo() { return /^#\/video/.test(location.hash) && !!video(); }
  document.addEventListener('keydown', function (e) {
    if (!onVideo()) return;
    if (e.keyCode === 19 || e.key === 'MediaPause' || e.key === 'Pause') {
      var v = video(); if (v && !v.paused) v.pause();
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (!TVP) return;
    var a = document.activeElement, cls = (a && a.classList) || { contains: function () { return false; } };
    var pause = document.querySelector('.videoOsdBottom .btnPause');
    if (!pause || !pause.offsetParent) return;
    if ((e.keyCode === 38 && cls.contains('osdPositionSlider')) || (e.keyCode === 40 && cls.contains('headerBackButton'))) {
      e.preventDefault(); e.stopImmediatePropagation();
      try { pause.focus(); } catch (x) {}
    }
  }, true);
  if (TVP) {
    var st = document.createElement('style');
    st.textContent =
      '.videoOsdBottom .paper-icon-button-light:focus,.videoOsdBottom .paper-icon-button-light.show-focus:focus,.osdHeader .headerButton:focus{' +
      'background:transparent!important;color:#fff!important;transform:none!important;border-radius:50%!important;' +
      'box-shadow:0 0 0 3px rgba(0,0,0,.85),0 0 0 6px #fff!important;}' +
      '.videoOsdBottom .osdPositionSlider:focus::-webkit-slider-thumb{transform:scale(1.9)!important;background:#fff!important;box-shadow:0 0 0 4px rgba(0,0,0,.6)!important;}' +
      '.videoOsdBottom .osdPositionSlider:focus + .mdl-slider-background,.videoOsdBottom .mdl-slider-container:focus-within .mdl-slider-background{outline:3px solid #fff;outline-offset:6px;border-radius:6px;}';
    (document.head || document.documentElement).appendChild(st);
  }
})();
