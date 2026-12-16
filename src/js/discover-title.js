// A Discover title's page (Android DiscoverMovieDetails / DiscoverSeriesDetails, IvanaFin OG discover-page.js):
// backdrop top-right, logo or title, "date • runtime • rating • 8.5★ • 83%🍅", round buttons that show their
// name when selected (Request / Pending / Go to, download progress, Cancel), tagline, 3-line overview (OK opens
// the whole text), Director / Writer / Studio / Genre, then Cast & Crew, More Like This, Recommended.
// Request opens a one-screen dialog: title + Request, the Quality profile tile, and for a show 3-across season
// tiles with Select all.
function dscDate(s) {
  const d = new Date(s + 'T00:00:00');
  return isNaN(d) ? s : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
function dscRuntime(min) { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? h + 'h' + (m ? ' ' + m + 'm' : '') : m + 'm'; }
function dscNames(list) {
  const seen = {}, out = [];
  (list || []).forEach((x) => { const n = x && x.name; if (n && !/^(about:blank|null|undefined|n\/a)$/i.test(n.trim()) && !seen[n]) { seen[n] = 1; out.push(n); } });
  return out;
}
function dscArrSecs(t) { const m = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)/.exec(t || ''); return m ? (+(m[1] || 0)) * 86400 + (+m[2]) * 3600 + (+m[3]) * 60 + (+m[4]) : 0; }
function dscLeft(s) { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h >= 24 ? Math.floor(h / 24) + 'd ' + (h % 24) + 'h' : h > 0 ? h + 'h ' + m + 'm' : m > 0 ? m + ' min' : '<1 min'; }
// "Downloading 2 files 45% · 1h 3m left" (Android's wording)
function dscProgress(items) {
  if (!items || !items.length) return '';
  let size = 0, left = 0, secs = 0;
  const st = [];
  items.forEach((x) => { size += x.size || 0; left += x.left || 0; secs = Math.max(secs, x.secs || 0); if (x.status) st.push(String(x.status).toLowerCase().replace(/\s+/g, '')); });
  const all = (f) => st.length && st.every(f);
  const label = all((s) => s === 'paused') ? 'Paused' : all((s) => s === 'queued' || s === 'delay') ? 'Queued'
    : st.some((s) => s === 'importpending' || s === 'importing') && left === 0 ? 'Importing' : 'Downloading';
  const count = items.length > 1 ? ' ' + items.length + ' files' : '';
  if (size <= 0) return label + count;
  const pct = Math.max(0, Math.min(100, Math.floor((size - left) * 100 / size + 1e-6)));
  return label + count + ' ' + pct + '%' + (label === 'Downloading' && secs > 0 ? ' · ' + dscLeft(secs) + ' left' : '');
}

// a box over a screen; keys go to its own handler while it is open
function dscBox(host, html, cls) {
  const el = document.createElement('div');
  el.className = 'ddlg';
  el.innerHTML = '<div class="dbox' + (cls ? ' ' + cls : '') + '">' + html + '</div>';
  host.appendChild(el);
  return { el, box: $('.dbox', el), from: document.activeElement };
}

function DiscoverTitleScreen(id, type) {
  const el = document.createElement('div');
  el.className = 'screen film dtl';
  el.tabIndex = -1;
  el.innerHTML = '<div class="bd"><div class="img"></div></div><div class="scroll"><div class="inner"><div class="msg">Loading…</div></div></div>';
  const bd = $('.bd', el), inner = $('.inner', el), store = [], boxes = [];
  let data = null, rows = [], last = [], closed = false, rest = null, restTimer = 0, rel = null, rating = null, ratingDone = false, progress = '', canCancel = false, poll = 0, tick = 0;
  const isMovie = type === 'movie';
  const status = () => (data && data.mediaInfo && data.mediaInfo.status) || 1;

  function quickLine() {
    const m = data, bits = [];
    if (isMovie) {
      if (m.releaseDate) bits.push(esc(dscDate(m.releaseDate)));
      if (m.runtime) bits.push(dscRuntime(m.runtime));
      let c = '';
      const rel = ((m.releases && m.releases.results) || []);
      const pick = rel.find((r) => r.iso_3166_1 === 'GB') || rel.find((r) => r.iso_3166_1 === 'US');
      ((pick && pick.release_dates) || []).some((x) => { c = x.certification; return !!c; });
      if (c) bits.push(esc(c));
    } else {
      if (m.firstAirDate) bits.push(esc(dscDate(m.firstAirDate)));
      const rt = (m.episodeRunTime || []).filter((x) => x > 0);
      if (rt.length) bits.push(dscRuntime(rt.reduce((a, b) => a + b, 0) / rt.length));
      const res = (m.contentRatings && m.contentRatings.results) || [];
      const r = res.find((x) => x.iso_3166_1 === 'GB') || res.find((x) => x.iso_3166_1 === 'US');
      if (r && r.rating) bits.push(esc(r.rating));
      if (m.numberOfSeasons) bits.push(m.numberOfSeasons + (m.numberOfSeasons === 1 ? ' season' : ' seasons'));
    }
    if (m.voteAverage) bits.push(m.voteAverage.toFixed(1) + '<span class="star">★</span>');
    if (rating != null) bits.push(rating + '%' + dscTomato(rating >= 60));
    return bits.join('<span class="dot">•</span>');
  }
  function btn(act, ic, label) { return '<button class="btn" data-act="' + act + '">' + icon(ic) + '<span class="lbl">' + esc(label) + '</span></button>'; }
  function buttonsHtml() {
    const a = status();
    let h = '';
    if (a === 2 || a === 3) h += btn(isMovie ? 'none' : 'request', 'schedule', 'Pending');
    else if (a === 4 || a === 5) h += btn('goto', 'arrow_forward', 'Go to');
    else if (a === 6) h += btn('none', 'block', 'Unavailable');
    else h += btn('request', 'download', 'Request');
    const p = progress || infoProgress();
    if (p) h += '<span class="prog">' + esc(p) + '</span>';
    if (a === 4) h += btn('request', 'download', 'Request');
    if (canCancel) h += btn('cancel', 'delete', 'Cancel');
    return h;
  }
  function infoProgress() {
    const info = data.mediaInfo;
    const items = (info && info.downloadStatus && info.downloadStatus.length ? info.downloadStatus : info && info.downloadStatus4k) || [];
    return dscProgress(items.map((x) => ({ size: x.size, left: x.sizeLeft, status: x.status, secs: dscArrSecs(x.timeLeft) })));
  }

  function render() {
    const m = data, title = isMovie ? m.title : m.name, jf = m.mediaInfo && m.mediaInfo.jellyfinMediaId;
    const crew = (m.credits && m.credits.crew) || [];
    const groups = isMovie ? [
      ['Director', 'Directors', dscNames(crew.filter((c) => c.job === 'Director'))],
      ['Writer', 'Writers', dscNames(crew.filter((c) => c.department === 'Writing'))],
      ['Studio', 'Studios', dscNames(m.productionCompanies)],
      ['Genre', 'Genres', dscNames(m.genres)]
    ] : [
      ['Writer', 'Writers', dscNames(m.createdBy)],
      ['Studio', 'Studios', dscNames(m.networks)],
      ['Genre', 'Genres', dscNames(m.genres)]
    ];
    const people = ((m.credits && m.credits.cast) || []).slice(0, 30).map((c) => ({ id: c.id, name: c.name, role: c.character, img: c.profilePath }))
      .concat(crew.filter((c) => c.job === 'Director' || c.department === 'Writing' || c.job === 'Producer').slice(0, 12).map((c) => ({ id: c.id, name: c.name, role: c.job, img: c.profilePath })));
    let h = '<div class="head">' +
      (jf ? '<img class="logo" alt="" src="' + esc(Api.img(jf, 'Logo', { maxHeight: 240 })) + '"><h1 class="title" style="display:none">' + esc(title) + '</h1>' : '<h1 class="title">' + esc(title) + '</h1>') +
      '<div class="quick"' + (ratingDone ? '' : ' style="visibility:hidden"') + '>' + quickLine() + '</div>' +
      '<div class="btns">' + buttonsHtml() + '</div>' +
      (m.tagline ? '<div class="tag">' + esc(m.tagline) + '</div>' : '') +
      (m.overview ? '<button class="ovb"><span>' + esc(m.overview) + '</span></button>' : '') +
      '<div class="group">' + groups.filter((g) => g[2].length).map((g) => '<div><b>' + (g[2].length === 1 ? g[0] : g[1]) + '</b><span>' + esc(g[2].join(', ')) + '</span></div>').join('') + '</div></div>';
    // the rows below (cast, More Like This, Recommended) a moment later, or at once on Down - built with the
    // rest they cost the TV ~0.15-0.5 s of stutter as the page opened (2026-12-11; the film page does the same)
    const head = h;
    h = '';
    let castMore = [];
    if (people.length) {
      const cards = people.map((p) =>
        '<button class="item person" data-pid="' + (p.id || '') + '" data-pname="' + esc(p.name) + '"><div class="face"' +
        (p.img ? ' style="background-image:url(\'' + DSC_IMG + 'w185' + p.img + '\')"' : '') + '>' +
        (p.img ? '' : '<i>' + esc((p.name || '?').split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('')) + '</i>') + '</div>' +
        '<div class="nm">' + esc(p.name) + '</div><div class="rl">' + esc(p.role || '') + '</div></button>');
      h += '<section class="row cast"><h3>Cast &amp; Crew</h3><div class="strip">' + cards.slice(0, 10).join('') + '</div></section>';
      castMore = cards.slice(10);
    }
    h += '<section class="row rel-similar" style="display:none"><h3>More Like This</h3><div class="strip"></div></section>' +
      '<section class="row rel-recommendations" style="display:none"><h3>Recommended</h3><div class="strip"></div></section>';
    inner.innerHTML = head;
    rest = { h, castMore };
    const logo = $('.logo', inner);
    if (logo) logo.onerror = () => { logo.remove(); $('.title', inner).style.display = ''; };
    collect();
    restTimer = setTimeout(addRest, 700);
  }
  function addRest() {
    clearTimeout(restTimer);
    if (!rest || closed) return;
    inner.insertAdjacentHTML('beforeend', rest.h);
    const cs = $('.cast .strip', inner); if (cs) cs._more = rest.castMore;
    rest = null;
    collect();
    related();
  }
  function collect() {
    rows = [$$('.btns .btn', inner)];
    if ($('.ovb', inner)) rows.push([$('.ovb', inner)]);
    $$('.strip', inner).forEach((s) => { if (s.closest('.row').style.display !== 'none' && s.children.length) rows.push($$('.item', s)); });
    last = rows.map((r, i) => last[i] || 0);
  }
  function redrawButtons() {
    const a = document.activeElement, onBtn = a && a.closest && a.closest('.btns');
    const btns = $('.btns', inner);
    if (!btns) return;
    btns.innerHTML = buttonsHtml();
    collect();
    if (onBtn || !el.contains(document.activeElement)) select(0, 0);
  }
  function select(r, i) {
    const row = rows[r];
    if (!row || !row.length) return false;
    i = Math.max(0, Math.min(i, row.length - 1));
    last[r] = i;
    if (stripGrow(row[i])) collect();
    Focus.set(row[i]);
    const sec = row[i].closest('.row');
    el.classList.toggle('down', !!sec);
    inner.style.transform = sec ? 'translateY(' + (-(sec.offsetTop - window.innerWidth / 960 * 40)) + 'px)' : '';
    if (sec) dscStrip(row[i]);
    return true;
  }
  const rowOf = (x) => rows.findIndex((r) => r.indexOf(x) >= 0);

  // the backdrop decoded away from the screen and drawn on a canvas with its fade to the left and bottom painted
  // in: as a CSS picture under a two-gradient mask the TV stalled ~0.2-0.4 s drawing it (round 13). If the picture
  // can't be fetched as data, the CSS picture + mask (app.css .dtl .bd .img) as before.
  function showBackdrop() {
    if (!data.backdropPath) { UI.reveal(el); return; }
    const url = DSC_IMG + 'w1280' + data.backdropPath, e = Film.bitmap(url);
    const css = () => { const im = new Image(); im.onload = () => { if (closed) return; $('.img', bd).style.backgroundImage = 'url("' + url + '")'; bd.classList.add('on'); }; im.src = url; };
    const done = (bm) => { if (closed) return; if (dscCanvas(bd, bm, ...DSC_FADES.title)) bd.classList.add('on'); else css(); UI.reveal(el); };
    if (e.bm) done(e.bm); else e.p.then(done);
  }
  function related() {
    // (asked for as the page opened - load)
    ['similar', 'recommendations'].forEach((kind) => rel[kind].then((res) => {
      if (closed) return;
      const list = ((res && res.results) || []).filter((x) => x.posterPath);
      const sec = $('.rel-' + kind, inner);
      if (!sec || !list.length) return;
      const cards = list.map((x) => {
        const i = store.push(Object.assign({ mediaType: Seerr.typeOf(x, type) }, x)) - 1;
        return '<button class="item more" data-i="' + i + '"><div class="poster" style="background-image:url(\'' + DSC_IMG + 'w342' + x.posterPath + '\')"></div><div class="nm">' + esc(dscTitle(x)) + '</div></button>';
      }), strip = $('.strip', sec);
      strip.innerHTML = cards.slice(0, 10).join('');
      strip._more = cards.slice(10);
      sec.style.display = '';
      collect();
    }, () => {}));
  }

  function load(first) {
    if (first) rel = { similar: Seerr.get(type + '/' + id + '/similar', { page: 1 }), recommendations: Seerr.get(type + '/' + id + '/recommendations', { page: 1 }) };
    if (first) ['similar', 'recommendations'].forEach((r) => rel[r].catch(() => {}));
    return Seerr.title(type, id, !first).then((d) => {
      if (closed) return;
      const before = status();
      data = d;
      if (first) {
        render(); showBackdrop(); select(0, 0);
        setTimeout(() => { const q = $('.quick', inner); if (q) q.style.visibility = ''; }, 1000);
      } else if (status() !== before || !first) redrawButtons();
      checkCancel();
    }, () => { if (!closed && first) { inner.innerHTML = '<div class="msg">Couldn\'t load this title.</div>'; UI.reveal(el); } });
  }

  // download progress while a request is on its way (the live Radarr / Sonarr queue, every 20 s)
  function needsPolling() {
    const info = data && data.mediaInfo;
    if (!info || info.status === 5) return false;
    return (info.status >= 2 && info.status <= 4) || !!(info.requests && info.requests.length);
  }
  function liveProgress() {
    return Api.get('JellyfinEnhanced/arr/queue').then((r) => {
      const tvdb = data.externalIds && data.externalIds.tvdbId;
      const mine = ((r && r.items) || []).filter((x) => {
        const isTv = /series|episode|sonarr|tv/i.test((x.type || '') + ' ' + (x.source || ''));
        if (isMovie ? isTv : !isTv) return false;
        return String(x.tmdbId) === String(id) || (tvdb && String(x.tvdbId) === String(tvdb));
      });
      return dscProgress(mine.map((x) => {
        const size = x.totalSize || 0;
        return { size, left: x.sizeRemaining != null ? x.sizeRemaining : size * (1 - (x.progress || 0) / 100), status: x.status, secs: dscArrSecs(x.timeRemaining) };
      }));
    }, () => null);
  }
  function step() {
    if (closed || !data || !needsPolling()) return;
    tick++;
    liveProgress().then((t) => {
      if (closed) return;
      const p = t || infoProgress();
      if (p === progress) return;
      progress = p;
      const btns = $('.btns', inner);
      let span = btns && $('.prog', btns);
      if (!p) { if (span) span.remove(); return; }
      if (!span && btns) { span = document.createElement('span'); span.className = 'prog'; btns.insertBefore(span, btns.children[1] || null); }
      if (span) span.textContent = p;
    });
    if (tick % 3 === 0) load(false);
  }

  function checkCancel() {
    const info = data && data.mediaInfo;
    const set = (can) => { if (!!can === canCancel || closed) return; canCancel = !!can; redrawButtons(); };
    if (!info || info.status === 5 || !(info.requests || []).length) { set(false); return; }
    Seerr.helper('GET', '/can-cancel?type=' + type + '&tmdbId=' + id).then((r) => set(r && r.can), () => set(false));
  }
  function cancel(b) {
    b.disabled = true;
    Seerr.helper('POST', '/cancel', { type, tmdbId: id }).then(() => {
      Seerr.markCancelled(type, id, true);
      if (closed) return;
      canCancel = false; progress = '';
      UI.toast('Request cancelled');
      load(false);
    }, (err) => { if (closed) return; b.disabled = false; UI.toast((err && err.message) || 'Couldn\'t cancel.'); });
  }
  function goTo() {
    const jf = data.mediaInfo && data.mediaInfo.jellyfinMediaId;
    if (!jf) return;
    Api.get('Users/' + Api.auth.userId + '/Items/' + jf).then((it) => {
      if (closed) return;
      UI.push(it.Type === 'Series' ? ShowScreen(jf) : FilmScreen(jf));
    }, () => UI.toast('Not in the library any more'));
  }

  // ---- boxes over the page: the whole overview, the request dialog, the quality profile list ----
  function closeBox() {
    const b = boxes.pop();
    if (!b) return false;
    b.el.remove();
    if (b.from && el.contains(b.from)) Focus.set(b.from);
    return true;
  }
  function openOverview() {
    const g = dscNames(data.genres);
    const b = dscBox(el, '<div class="dtitle">' + esc(data.title || data.name) + '</div><div class="full">' + esc(data.overview || '') + '</div>' +
      (g.length ? '<p class="note">' + esc(g.join(', ')) + '</p>' : ''));
    b.key = (k) => { if (k === 'back' || k === 'ok') closeBox(); return true; };
    boxes.push(b);
    Focus.set(el);
  }

  const reqOpts = {};
  function requestOptions() {
    if (reqOpts[type]) return Promise.resolve(reqOpts[type]);
    const kind = isMovie ? 'radarr' : 'sonarr';
    return Seerr.get(kind).then((servers) => {
      const list = (Array.isArray(servers) ? servers : [servers]).filter((s) => s && typeof s.id === 'number');
      const s = list.find((x) => x.isDefault && !x.is4k) || list.find((x) => !x.is4k);
      if (!s) return { server: null, profiles: [] };
      return Seerr.get(kind + '/' + s.id).then((d) => (reqOpts[type] = { server: Object.assign(s, { rootFolders: d.rootFolders || [] }), profiles: d.profiles || [] }));
    }).catch(() => ({ server: null, profiles: [] })); // (not every user may list the servers: Seerr's own defaults are used)
  }
  function seasonRows() {
    const info = data.mediaInfo || {}, st = {}, req = {};
    (info.seasons || []).forEach((s) => { st[s.seasonNumber] = s.status; });
    (info.requests || []).forEach((r) => { if (r.status !== 3) (r.seasons || []).forEach((s) => { req[s.seasonNumber] = true; }); });
    const list = (data.seasons || []).map((s) => {
      const v = st[s.seasonNumber] || (req[s.seasonNumber] ? 2 : 1);
      return { n: s.seasonNumber, count: s.episodeCount, status: v, editable: v === 1 || v === 7 };
    });
    return list.filter((s) => s.n !== 0).concat(list.filter((s) => s.n === 0));
  }
  function openRequest() {
    const b = dscBox(el, '<div class="note">Loading…</div>');
    b.key = (k) => (k === 'back' ? closeBox() : true);
    boxes.push(b);
    Focus.set(el);
    requestOptions().then((opt) => {
      if (boxes.indexOf(b) < 0) return;
      const st = { server: opt.server, profiles: opt.profiles, sel: {} };
      st.profile = opt.profiles.find((p) => opt.server && p.id === opt.server.activeProfileId) || opt.profiles[0] || null;
      const title = isMovie ? data.title + (data.releaseDate ? ' (' + data.releaseDate.slice(0, 4) + ')' : '') : data.name;
      const seasons = isMovie ? [] : seasonRows();
      const profTile = () => st.profile ? '<button class="tile prof"><span class="t"><span class="n">Quality profile</span><span class="s">' +
        esc(st.profile.name + (st.server && st.profile.id === st.server.activeProfileId ? ' (Default)' : '')) + '</span></span>' + icon('arrow_drop_down') + '</button>' : '';
      let h = '<div class="dtop"><div class="dtitle">' + esc(title) + '</div><button class="req"' + (isMovie ? '' : ' disabled') + '>Request</button></div><div class="profslot">' + profTile() + '</div>';
      if (!isMovie) {
        h += '<div class="hr"></div><div class="shead"><span>Seasons</span><button class="tile third all"' + (seasons.some((s) => s.editable) ? '' : ' disabled') + '><span class="t"><span class="n">Select all</span></span>' + icon('check_box_outline_blank') + '</button></div>' +
          '<div class="seasons">' + seasons.map((s) => {
            const ic = s.editable ? icon('check_box_outline_blank') : s.status === 5 ? '<span class="mi ok">check_circle</span>' : s.status === 4 ? icon('incomplete_circle') : icon('schedule');
            return '<button class="tile third season' + (s.editable ? '' : ' on') + '" data-n="' + s.n + '"' + (s.editable ? '' : ' disabled') + '><span class="t"><span class="n">' +
              (s.n === 0 ? 'Specials' : 'Season ' + s.n) + '</span>' + (s.count ? '<span class="s">' + s.count + ' episodes</span>' : '') + '</span>' + ic + '</button>';
          }).join('') + '</div>';
      }
      h += '<div class="note status" style="display:none"></div>';
      b.box.innerHTML = h;
      const reqBtn = $('.req', b.box);
      function refresh() {
        let any = false, allOn = seasons.some((s) => s.editable);
        $$('.season:not([disabled])', b.box).forEach((t) => {
          const on = !!st.sel[t.dataset.n];
          t.classList.toggle('on', on);
          $('.mi', t).textContent = on ? 'check_box' : 'check_box_outline_blank';
          any = any || on; allOn = allOn && on;
        });
        const all = $('.all', b.box);
        if (all) { all.classList.toggle('on', allOn); $('.mi', all).textContent = allOn ? 'check_box' : 'check_box_outline_blank'; }
        if (!isMovie) reqBtn.disabled = !any;
      }
      function say(t, err) { const n = $('.status', b.box); n.textContent = t; n.classList.toggle('err', !!err); n.style.display = ''; }
      function submit() {
        const body = { mediaType: type, mediaId: +id };
        if (!isMovie) body.seasons = seasons.filter((s) => st.sel[s.n]).map((s) => s.n);
        if (st.server && st.profile) {
          body.serverId = st.server.id; body.profileId = st.profile.id;
          const folders = (st.server.rootFolders || []).map((f) => f && f.path).filter(Boolean);
          const folder = folders.indexOf(st.server.activeDirectory) >= 0 ? st.server.activeDirectory : folders[0];
          if (folder) body.rootFolder = folder;
        }
        reqBtn.disabled = true;
        say('Requesting…');
        Seerr.post('request', body).then(() => {
          Seerr.markCancelled(type, id, false);
          if (boxes.indexOf(b) >= 0) closeBox();
          UI.toast('Requested');
          load(false); // the button turns into Pending
        }, (err) => {
          reqBtn.disabled = false;
          say(/HTTP 403/.test(err && err.message) ? 'You don\'t have permission to request this.' : 'Couldn\'t request this.', true);
        });
      }
      function chooseProfile() {
        UI.choose('Quality profile', st.profiles.map((p) => ({ label: p.name + (st.server && p.id === st.server.activeProfileId ? '  (Default)' : ''), value: p, on: p === st.profile }))).then((p) => {
          if (p) { st.profile = p; $('.profslot', b.box).innerHTML = profTile(); }
          Focus.set($('.prof', b.box));
        });
      }
      b.key = (k) => {
        const a = document.activeElement;
        if (k === 'back') return closeBox();
        if (k === 'ok' && a && b.box.contains(a) && !a.disabled) {
          if (a.classList.contains('season')) { st.sel[a.dataset.n] = !st.sel[a.dataset.n]; refresh(); }
          else if (a.classList.contains('all')) { const on = !a.classList.contains('on'); seasons.forEach((s) => { if (s.editable) st.sel[s.n] = on; }); refresh(); }
          else if (a.classList.contains('prof')) chooseProfile();
          else if (a === reqBtn) submit();
          return true;
        }
        if (k === 'up' || k === 'down' || k === 'left' || k === 'right') {
          if (!b.box.contains(a)) { const f = Focus.selectable(b.box)[0]; if (f) Focus.set(f); return true; }
          Focus.move(k, b.box);
          // a long season list: keep the selected tile in view
          const sw = $('.seasons', b.box), x = document.activeElement;
          if (sw && sw.contains(x)) {
            if (x.offsetTop + x.offsetHeight > sw.scrollTop + sw.clientHeight) sw.scrollTop = x.offsetTop + x.offsetHeight - sw.clientHeight + 6;
            if (x.offsetTop < sw.scrollTop) sw.scrollTop = Math.max(0, x.offsetTop - 6);
          }
        }
        return true;
      };
      Focus.set($('.prof', b.box) || $('.season:not([disabled])', b.box) || reqBtn);
    });
  }

  function press(a) {
    if (a.classList.contains('btn')) {
      const act = a.dataset.act;
      if (act === 'request') openRequest();
      else if (act === 'goto') goTo();
      else if (act === 'cancel') cancel(a);
      else if (act === 'none' && status() >= 2 && status() <= 3) UI.toast('Requested - waiting for it to download');
      return;
    }
    if (a.classList.contains('ovb')) return openOverview();
    if (a.dataset.pid) return UI.push(DiscoverPersonScreen(+a.dataset.pid, a.dataset.pname));
    if (a.dataset.i) { const it = store[+a.dataset.i]; if (it) UI.push(DiscoverTitleScreen(it.id, it.mediaType)); }
  }

  // ratings first, so the quick line appears whole
  Seerr.critic({ id, mediaType: type }, (c) => {
    rating = c.rt != null ? c.rt : null; ratingDone = true;
    const q = $('.quick', inner);
    if (q && data) { q.innerHTML = quickLine(); q.style.visibility = ''; }
  });
  load(true);
  poll = setInterval(step, 20000);
  setTimeout(step, 1500);

  return {
    el,
    fade: 'wait', // (fades in once drawn with its backdrop - UI.reveal)
    first: () => (rows[0] && rows[0][0]) || el,
    onKey(k) {
      const b = boxes[boxes.length - 1];
      if (b) return b.key ? b.key(k) !== false : true;
      if (rest && k === 'down') addRest(); // (Down before the rows came)
      const a = document.activeElement, r = rowOf(a);
      if (r < 0) { if (k !== 'back' && rows.length) { select(0, 0); return true; } return false; }
      const i = rows[r].indexOf(a);
      if (k === 'left') { select(r, i - 1); return true; }
      if (k === 'right') { select(r, i + 1); return true; }
      if (k === 'down') { if (r + 1 < rows.length) select(r + 1, rows[r + 1].length > 1 && rows[r + 1][0].closest('.row') ? last[r + 1] : 0); return true; }
      if (k === 'up') { if (r > 0) select(r - 1, rows[r - 1][0].closest('.row') ? last[r - 1] : 0); return true; }
      if (k === 'ok') { press(a); return true; }
      return false;
    },
    onShow(back) { if (back && data) load(false); },
    onClose() { closed = true; clearInterval(poll); clearTimeout(restTimer); }
  };
}

// "Discover: <name>" - everything a person was in, newest first
function DiscoverPersonScreen(pid, name) {
  const el = document.createElement('div');
  el.className = 'screen dsc dperson';
  el.innerHTML = '<h1 class="ptitle">Discover: ' + esc(name || '') + '</h1><div class="body"><div class="dc gridview"><div class="gw"><div class="gin"><div class="grid"></div><div class="msg">Loading…</div></div></div></div></div>';
  const c = $('.dc', el), grid = $('.grid', el), msg = $('.msg', el), store = [];
  let ty = 0, closed = false;
  function place(card) {
    const H = window.innerHeight, top = card.offsetTop, bottom = top + card.offsetHeight, vis = $('.gw', el).clientHeight;
    if (bottom - ty > vis - H * 0.03) ty = bottom - vis + H * 0.03;
    if (top - ty < H * 0.02) ty = Math.max(0, top - H * 0.02);
    $('.gin', el).style.transform = ty ? 'translateY(' + (-ty) + 'px)' : '';
    dscPaint(c, window.innerWidth, H * 1.6);
  }
  function pick(card) { if (card) { Focus.set(card); place(card); } }
  Seerr.get('person/' + pid + '/combined_credits').then((r) => {
    if (closed) return;
    const seen = {};
    const list = ((r && r.cast) || []).concat((r && r.crew) || []).filter((i) => {
      const k = (i.mediaType || '') + ':' + i.id;
      return i.posterPath && (i.mediaType === 'movie' || i.mediaType === 'tv') && !seen[k] && (seen[k] = 1);
    });
    list.sort((a, b) => { const x = a.releaseDate || a.firstAirDate || '', y = b.releaseDate || b.firstAirDate || ''; return x < y ? 1 : x > y ? -1 : 0; });
    grid.innerHTML = list.map((i) => dscCard(i, i.mediaType, store, DSC_STATUS[i.mediaInfo && i.mediaInfo.status])).join('');
    if (list.length) { msg.remove(); dscPaint(c, window.innerWidth, window.innerHeight * 1.6); pick($('.dcard', grid)); } else msg.textContent = 'No results';
  }, () => { if (!closed) msg.textContent = 'Couldn\'t load this person.'; });
  return {
    el,
    first: () => $('.dcard', grid) || el,
    onKey(k) {
      const a = document.activeElement, cards = $$('.dcard', grid), i = cards.indexOf(a);
      if (i < 0) return k !== 'back';
      let cols = 1;
      while (cols < cards.length && cards[cols].offsetTop === cards[0].offsetTop) cols++;
      if (k === 'left' && i % cols > 0) pick(cards[i - 1]);
      else if (k === 'right' && i % cols < cols - 1 && i + 1 < cards.length) pick(cards[i + 1]);
      else if (k === 'down' && i + cols < cards.length) pick(cards[i + cols]);
      else if (k === 'down' && Math.floor(i / cols) < Math.floor((cards.length - 1) / cols)) pick(cards[cards.length - 1]);
      else if (k === 'up' && i - cols >= 0) pick(cards[i - cols]);
      else if (k === 'ok') { const it = store[+a.dataset.i]; if (it) UI.push(DiscoverTitleScreen(it.id, it.mediaType)); }
      else if (k === 'back') return false;
      return true;
    },
    onClose() { closed = true; }
  };
}
