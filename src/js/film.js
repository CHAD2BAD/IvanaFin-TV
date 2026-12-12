// Film page (IvanaFin OG's TV film page): full-screen backdrop darkened towards the bottom, logo or title,
// info line, round buttons (Play / Restart / [Version] / Audio / Subtitles / Media Information), tagline and description; then Cast & Crew,
// Special Features, Scenes and More Like This rows below (Down), as IvanaFin OG. A film's details, logo and backdrop are fetched while its poster is
// selected (Film.prefetch); the backdrop is decoded away from the screen (createImageBitmap) and drawn on a
// canvas, so the page opens with it in the first frame (lesson from IvanaFin OG, 2026-12-03).
const Film = (() => {
  const cache = {}; // id -> { t, p: Promise({ item, similar }) }
  const bms = {}, bmOrder = []; // backdrop address -> { p, bm }
  const keep = [];

  function bdUrl(it) {
    const tag = it.BackdropImageTags && it.BackdropImageTags[0];
    return tag ? Api.img(it.Id, 'Backdrop', { index: 0, maxWidth: 1920, tag }) : '';
  }
  function logoUrl(it) {
    const tag = it.ImageTags && it.ImageTags.Logo;
    return tag ? Api.img(it.Id, 'Logo', { maxHeight: 160, tag }) : '';
  }
  function bitmap(url) {
    if (bms[url]) return bms[url];
    const e = { bm: null };
    e.p = fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
      .then((b) => createImageBitmap(b))
      .then((bm) => { if (bms[url] !== e) { bm.close(); return null; } e.bm = bm; return bm; },
        () => { if (bms[url] === e) { delete bms[url]; const i = bmOrder.indexOf(url); if (i >= 0) bmOrder.splice(i, 1); } return null; });
    bms[url] = e; bmOrder.push(url);
    while (bmOrder.length > 3) { const old = bms[bmOrder[0]]; delete bms[bmOrder.shift()]; if (old && old.bm) old.bm.close(); }
    return e;
  }
  function load(id) {
    const c = cache[id];
    if (c && Date.now() - c.t < 15000) return c.p;
    const p = Promise.all([Api.item(id), Api.similar(id, 18).catch(() => ({ Items: [] })), Sw.ready(),
      Api.get('Users/' + Api.auth.userId + '/Items/' + id + '/SpecialFeatures').catch(() => [])]).then(([item, sim, , extras]) => {
      // one card per film (an IMAX copy is its own item)
      const key = (x) => (x.Name || '').toLowerCase() + '|' + (x.ProductionYear || '');
      const seen = { [key(item)]: 1 };
      const similar = (sim.Items || []).filter((x) => { const k = key(x); if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 12);
      const lu = logoUrl(item); if (lu) { const im = new Image(); im.src = lu; keep.push(im); while (keep.length > 6) keep.shift(); }
      return withBackdrop(bdUrl(item), { item, similar, extras: Array.isArray(extras) ? extras : [] });
    });
    cache[id] = { t: Date.now(), p };
    p.catch(() => { if (cache[id] && cache[id].p === p) delete cache[id]; });
    return p;
  }
  function forget(id) { delete cache[id]; }
  // the page's data is only handed over once its backdrop is decoded too (or after 1.5 s at most), so the
  // text and the picture appear together instead of the picture fading in after the words
  function withBackdrop(url, v) {
    if (!url) return v;
    const e = bitmap(url);
    if (e.bm) return v;
    return Promise.race([e.p, new Promise((r) => setTimeout(r, 1500))]).then(() => v);
  }
  // the backdrop drawn on a canvas, with the page's darkening painted into it ([[0 = top .. 1 = bottom, black's
  // opacity], ...]): as a CSS gradient over the picture the TV took ~110 ms to draw it each time a page opened (round 13)
  function paint(bd, bm, shade) {
    if (!bm || !bm.width) return false;
    try {
      const W = window.innerWidth, H = window.innerHeight, c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = W; c.height = H;
      const s = Math.max(W / bm.width, H / bm.height), dw = bm.width * s, dh = bm.height * s;
      x.drawImage(bm, (W - dw) / 2, 0, dw, dh); // centre top, like background cover
      const g = x.createLinearGradient(0, 0, 0, H);
      shade.forEach((st) => g.addColorStop(st[0], 'rgba(0,0,0,' + st[1] + ')'));
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      bd.insertBefore(c, bd.firstChild);
      bd.classList.add('cv');
      return true;
    } catch (err) { return false; }
  }
  // The first picture painted on a canvas after the app starts cost the TV ~0.15 s more (it sets up its drawing
  // programs then: the first film / show / Discover page stalled ~0.17-0.29 s, later ones ~0.1). Done once while
  // Home stands still after start-up: the same steps (scaled picture, darkening, fade mask) on a canvas under
  // every screen (#app's own layer, covered by the black page), taken away again two frames later.
  // the darkening of film / show pages (each set of stops its own drawing program on the TV - see warm)
  const SHADES = { film: [[0.2, 0], [0.4, 0.18], [0.7, 0.72], [1, 0.94]], show: [[0, 0.1], [0.25, 0.3], [0.45, 0.72], [1, 0.9]] };
  // The first time the TV paints a picture with a given set of fades onto a canvas it first builds a drawing
  // program for it (~40-70 ms - the first film / show / Discover page after a start stalled ~0.17-0.29 s, later
  // ones ~0.1; a film's and a show's darkening are different programs, and so are a picture drawn 1:1 and one
  // stretched). warm() does each of them once after start-up, with the real steps on real pictures: one canvas
  // at a time, under every screen (#app's own layer, covered by the black page), each only while the remote is
  // still, gone again two frames later.
  let warmed = false;
  function warm(urls) {
    urls = (urls || []).filter(Boolean);
    if (warmed || !urls.length) return;
    warmed = true;
    const app = document.getElementById('app');
    Promise.all(urls.map((u) => fetch(u).then((r) => (r.ok ? r.blob() : Promise.reject(r.status))).then((b) => createImageBitmap(b)).catch(() => null))).then((bms) => {
      bms = bms.filter(Boolean);
      const steps = [];
      bms.forEach((bm) => {
        Object.keys(SHADES).forEach((k) => steps.push((b) => paint(b, bm, SHADES[k])));
        if (typeof DSC_FADES !== 'undefined') Object.keys(DSC_FADES).forEach((k) => steps.push((b) => dscCanvas(b, bm, ...DSC_FADES[k])));
      });
      const next = () => {
        const step = steps.shift();
        if (!step) { bms.forEach((bm) => bm.close()); window.__ivfWarmed = Math.round(performance.now()); return; }
        UI.whenIdle(() => {
          const b = document.createElement('div');
          b.style.cssText = 'position:absolute;inset:0;z-index:-1;pointer-events:none';
          app.appendChild(b);
          step(b);
          requestAnimationFrame(() => requestAnimationFrame(() => { b.remove(); next(); }));
        }, 300);
      };
      next();
    });
  }
  // a Home tile's picture (a backdrop, 800 wide) -> the same backdrop as film / show pages ask for it (bdUrl)
  function fullBackdrop(pic) {
    const m = /\/Items\/([^/]+)\/Images\/Backdrop\?.*\btag=([^&]+)/.exec(pic || '');
    return m ? Api.img(m[1], 'Backdrop', { index: 0, maxWidth: 1920, tag: decodeURIComponent(m[2]) }) : '';
  }
  return { prefetch: load, load, forget, bdUrl, logoUrl, bitmap, withBackdrop, paint, warm, fullBackdrop, SHADES };
})();

function FilmScreen(id) {
  const el = document.createElement('div');
  el.className = 'screen film';
  el.innerHTML = '<div class="bd"><div class="img"></div></div><div class="scroll"><div class="inner"></div></div>';
  const bd = $('.bd', el), inner = $('.inner', el);
  let data = null, rows = [], last = [], closed = false, closesSeen = Player.closes();
  let audio = null, sub = null; // chosen stream indexes (null = the file's default)
  let source = null; // chosen version (a film with more than one copy)

  function quickLine(it) {
    const parts = [];
    const sy = Sw.film(it) && (Sw.place(it) || {}).year;
    if (sy) parts.push(esc(sy));
    if (it.ProductionYear) parts.push(esc(it.ProductionYear));
    if (it.RunTimeTicks) parts.push(runtime(it.RunTimeTicks));
    if (it.OfficialRating) parts.push(esc(it.OfficialRating));
    if (it.CommunityRating) parts.push(it.CommunityRating.toFixed(1) + '<span class="star">★</span>');
    if (it.CriticRating) parts.push(it.CriticRating + '%');
    if (it.RunTimeTicks) parts.push('Ends at ' + endsAt(it.RunTimeTicks - resumeTicks(it)));
    return parts.join('<span class="dot">•</span>');
  }
  function resumeTicks(it) { return (it.UserData && it.UserData.PlaybackPositionTicks) || 0; }
  function streams(it, type) {
    const src = (it.MediaSources || []).find((m) => m.Id === source) || (it.MediaSources || [])[0];
    return ((src && src.MediaStreams) || it.MediaStreams || []).filter((s) => s.Type === type);
  }
  function btn(cls, ic, label, act) {
    return '<button class="btn ' + cls + '" data-act="' + act + '">' + icon(ic) + '<span class="lbl">' + esc(label) + '</span></button>';
  }

  // Scenes / Special Features: 16:9 picture with the name and time on a dark band at its foot (IvanaFin OG)
  function wide(pic, title, sub, attrs) {
    return '<button class="item wide"' + attrs + '><div class="pic"' + (pic ? ' style="background-image:url(\'' + esc(pic) + '\')"' : '') + '></div>' +
      '<div class="band"><div class="t">' + esc(title) + '</div><div class="s">' + esc(sub || '') + '</div></div></button>';
  }
  // some files name chapters "第 01 章" (Chinese "Chapter 01")
  function chapName(n) { const m = /^\s*第\s*(\d+)\s*章\s*$/.exec(n || ''); return m ? 'Chapter ' + m[1] : n; }
  function chapClock(ticks) { // 9m 23s / 1h 2m 3s
    const t = Math.round((ticks || 0) / 1e7), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), sec = t % 60;
    return (h ? h + 'h ' : '') + (h || m ? m + 'm ' : '') + sec + 's';
  }
  function mediaInfo() {
    const it = data.item;
    let h = '';
    (it.MediaSources || []).forEach((src) => {
      h += '<b>' + esc(it.Name) + '</b><span>' + esc([src.Name && src.Name !== it.Name ? src.Name : '', (src.Container || '').toUpperCase(), src.Size ? (src.Size / 1073741824).toFixed(2) + ' GB' : '', src.Bitrate ? Math.round(src.Bitrate / 1e6) + ' Mbps' : ''].filter(Boolean).join(' · ')) + '</span>';
      const seen = {}; // several untitled tracks per language: numbered
      (src.MediaStreams || []).forEach((st) => {
        if (st.Type !== 'Video' && st.Type !== 'Audio' && st.Type !== 'Subtitle') return;
        let dt = st.DisplayTitle || ''; const key = st.Type + '|' + dt; seen[key] = (seen[key] || 0) + 1;
        if (seen[key] > 1) dt += ' (' + seen[key] + ')';
        h += '<b>' + st.Type + '</b><span>' + esc(dt) + '</span><span>' + esc([(st.Codec || '').toUpperCase(), st.Profile && st.Profile !== 'Unknown' ? st.Profile : '', st.Width ? st.Width + 'x' + st.Height : '', st.VideoRangeType && st.VideoRangeType !== 'SDR' ? st.VideoRangeType : '', st.ChannelLayout, st.BitRate ? Math.round(st.BitRate / 1000) + ' kbps' : '', st.Language].filter(Boolean).join(' · ')) + '</span>';
      });
    });
    UI.info('Media Information', h);
  }

  let rest = null, restTimer = 0;
  function render(later) {
    const it = data.item, res = resumeTicks(it);
    const lu = Film.logoUrl(it);
    let h = '<div class="head">' +
      (lu ? '<img class="logo" alt="" src="' + esc(lu) + '"><h1 class="title" style="display:none">' + esc(it.Name) + '</h1>' : '<h1 class="title">' + esc(it.Name) + '</h1>') +
      '<div class="quick">' + quickLine(it) + '</div><div class="btns">' +
      btn('play', 'play_arrow', res ? 'Resume ' + clock(res / 1e7) : 'Play', 'play') +
      (res ? btn('', 'replay', 'Restart', 'restart') : '') +
      ((it.MediaSources || []).length > 1 ? btn('', 'video_file', 'Version', 'version') : '') +
      btn('', 'volume_down', 'Audio', 'audio') + btn('', 'closed_caption', 'Subtitles', 'subs') + btn('', 'info', 'Media Information', 'info') +
      ((Sw.film(it) || {}).crawl ? btn('', 'subject', 'Opening Crawl', 'crawl') : '') +
      '</div>' +
      (it.Taglines && it.Taglines[0] ? '<div class="tag">' + esc(it.Taglines[0]) + '</div>' : '') +
      (it.Overview ? '<div class="ov">' + esc(it.Overview) + '</div>' : '') + '</div>';
    const head = h;
    h = '';
    const sw = Sw.film(it);
    h += Sw.rowsHtml(sw);
    const people = castOf(it.People, 40);
    if (people.length) {
      h += '<section class="row"><h3>Cast &amp; Crew</h3><div class="strip">' + people.map((p, i) =>
        '<button class="item person" data-person="' + esc(p.Id) + '" data-pname="' + esc(p.Name) + '"><div class="face"' +
        (p.PrimaryImageTag ? ' style="background-image:url(\'' + esc(Api.img(p.Id, 'Primary', { fillWidth: 240, fillHeight: 240, quality: 90, tag: p.PrimaryImageTag })) + '\')"' : '') +
        '>' + (p.PrimaryImageTag ? '' : '<i>' + esc((p.Name || '?').charAt(0)) + '</i>') + '</div>' +
        '<div class="nm">' + esc(p.Name) + '</div><div class="rl">' + esc(p.Role || p.Type || '') + '</div></button>').join('') + '</div></section>';
    }
    if (data.extras.length) {
      h += '<section class="row"><h3>Special Features</h3><div class="strip">' + data.extras.map((x, i) =>
        wide(x.ImageTags && x.ImageTags.Primary ? Api.img(x.Id, 'Primary', { maxWidth: 640, tag: x.ImageTags.Primary }) : '', x.Name, runtime(x.RunTimeTicks), ' data-extra="' + i + '"')).join('') + '</div></section>';
    }
    const chapters = it.Chapters || [];
    if (chapters.length) {
      h += '<section class="row"><h3>Scenes</h3><div class="strip">' + chapters.map((c, i) =>
        wide(c.ImageTag ? Api.img(it.Id, 'Chapter', { index: i, maxWidth: 640, tag: c.ImageTag }) : '', chapName(c.Name) || 'Scene ' + (i + 1), c.StartPositionTicks ? chapClock(c.StartPositionTicks) : 'Start', ' data-chapter="' + i + '"')).join('') + '</div></section>';
    }
    if (sw) h += '<div class="swstory"></div>';
    if (data.similar.length) {
      h += '<section class="row"><h3>More Like This</h3><div class="strip">' + data.similar.map((s) =>
        '<button class="item more" data-film="' + esc(s.Id) + '"><div class="poster"' +
        (s.ImageTags && s.ImageTags.Primary ? ' style="background-image:url(\'' + esc(Api.img(s.Id, 'Primary', { maxHeight: 380, tag: s.ImageTags.Primary })) + '\')"' : '') +
        '></div><div class="nm">' + esc(s.Name) + '</div><div class="yr">' + esc(s.ProductionYear || '') + '</div></button>').join('') + '</div></section>';
    }
    // the rows below the picture (cast, Star Wars rows, scenes... often 100+ pictures) come a moment after the
    // picture part: built in the same go they cost the TV ~0.25 s of stutter as the page opened (round 13)
    clearTimeout(restTimer);
    inner.innerHTML = head;
    rest = { h, sw, it };
    const logo = $('.logo', inner);
    if (logo) logo.onerror = () => { logo.remove(); $('.title', inner).style.display = ''; };
    collect();
    if (later) restTimer = setTimeout(addRest, 700); else addRest();
  }
  function addRest() {
    clearTimeout(restTimer);
    const r = rest;
    if (!r || closed) return;
    rest = null;
    inner.insertAdjacentHTML('beforeend', r.h);
    stripTrim(inner, 10);
    collect();
    Sw.pictures(inner);
    if (r.sw) Sw.timeline().then((list) => {
      const box = $('.swstory', inner);
      if (closed || !box) return;
      box.innerHTML = Sw.storyHtml(Sw.filmNeighbours(r.it.Id, list));
      collect();
    });
  }
  function collect() {
    rows = [$$('.btn', inner)].concat($$('.strip', inner).map((s) => $$('.item', s)).filter((r) => r.length));
    last = rows.map((r, i) => last[i] || 0);
  }

  function showBackdrop() {
    const url = Film.bdUrl(data.item);
    if (!url) return;
    const e = Film.bitmap(url);
    // (app.css .film .bd::after: the same darkening, for the picture shown without a canvas)
    const draw = (bm) => Film.paint(bd, bm, Film.SHADES.film);
    const css = () => { $('.img', bd).style.backgroundImage = 'url(\'' + url + '\')'; };
    if (e.bm && draw(e.bm)) { bd.style.transition = 'none'; bd.classList.add('on'); return; }
    e.p.then((bm) => {
      if (closed) return;
      if (!draw(bm)) { const im = new Image(); im.onload = () => { if (!closed) { css(); bd.classList.add('on'); } }; im.src = url; return; }
      bd.classList.add('on');
    });
  }

  // rows: 0 = buttons (page at the top), 1.. = strips (page moved so the row sits near the top)
  function select(r, i) {
    const row = rows[r];
    if (!row || !row.length) return false;
    i = Math.max(0, Math.min(i, row.length - 1));
    last[r] = i;
    if (r > 0 && stripGrow(row[i])) collect();
    Focus.set(row[i]);
    el.classList.toggle('down', r > 0);
    const sec = r > 0 ? row[i].closest('.row') : null;
    inner.style.transform = sec ? 'translateY(' + (-(sec.offsetTop - 40)) + 'px)' : '';
    if (sec) {
      // the row slides only when the selection would go off the screen (then just far enough)
      const strip = row[i].parentNode, pad = strip.firstElementChild.offsetLeft, it = row[i];
      let x = +(strip.dataset.x || 0);
      if (it.offsetLeft + it.offsetWidth - x > strip.clientWidth - pad) x = it.offsetLeft + it.offsetWidth - (strip.clientWidth - pad);
      if (it.offsetLeft - x < pad) x = it.offsetLeft - pad;
      x = Math.max(0, x);
      strip.dataset.x = x;
      strip.style.transform = x ? 'translateX(' + (-x) + 'px)' : '';
    }
    return true;
  }
  function rowOf(elx) { return rows.findIndex((r) => r.indexOf(elx) >= 0); }

  async function press(b) {
    const it = data.item;
    if (b.dataset.act === 'play') { return Player.play(it, { start: resumeTicks(it), audio, sub, source }); }
    if (b.dataset.act === 'restart') { return Player.play(it, { start: 0, audio, sub, source }); }
    if (b.dataset.act === 'info') return mediaInfo();
    if (b.dataset.act === 'version') {
      const list = it.MediaSources || [], cur = source || (list[0] || {}).Id;
      const v = await UI.choose('Version', list.map((m) => ({ label: m.Name || m.Container || m.Id, value: m.Id, on: m.Id === cur })));
      if (v !== undefined && v !== cur) { source = v; audio = null; sub = null; }
      return;
    }
    if (b.dataset.chapter) { const c = (it.Chapters || [])[+b.dataset.chapter]; return Player.play(it, { start: (c && c.StartPositionTicks) || 0, audio, sub, source }); }
    if (b.dataset.extra) { const x = data.extras[+b.dataset.extra]; if (x) Player.play(x, {}); return; }
    if (b.dataset.act === 'audio') {
      const list = streams(it, 'Audio'), cur = audio != null ? audio : (((it.MediaSources || []).find((m) => m.Id === source) || (it.MediaSources || [])[0]) || {}).DefaultAudioStreamIndex;
      const v = await UI.choose('Audio', list.map((s) => ({ label: s.DisplayTitle || s.Language || ('Track ' + s.Index), value: s.Index, on: s.Index === cur })));
      if (v !== undefined) audio = v;
      return;
    }
    if (b.dataset.act === 'subs') {
      const list = streams(it, 'Subtitle'), cur = sub != null ? sub : (((it.MediaSources || []).find((m) => m.Id === source) || (it.MediaSources || [])[0]) || {}).DefaultSubtitleStreamIndex;
      const v = await UI.choose('Subtitles', [{ label: 'Off', value: -1, on: cur == null || cur < 0 }].concat(
        list.map((s) => ({ label: s.DisplayTitle || s.Language || ('Track ' + s.Index), value: s.Index, on: s.Index === cur }))));
      if (v !== undefined) sub = v;
      return;
    }
    if (b.dataset.act === 'crawl') return Sw.crawl((Sw.film(it) || {}).crawl);
    if (b.dataset.sw) {
      const [kind, slug] = b.dataset.sw.split(':'), l = Sw.list(Sw.film(it), kind);
      return Sw.card(l, Math.max(0, l.findIndex((e) => e.slug === slug)), it.Id, (e) => {
        const c = $('[data-sw="' + kind + ':' + e.slug + '"]', inner), r = rowOf(c);
        if (r >= 0) select(r, rows[r].indexOf(c));
      });
    }
    if (b.dataset.go) return Sw.open(b.dataset.go, !!b.dataset.series);
    if (b.dataset.film) return UI.push(FilmScreen(b.dataset.film));
    if (b.dataset.person) return UI.push(PersonScreen(b.dataset.person, b.dataset.pname));
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) press(b); });

  Film.load(id).then((d) => {
    if (closed) return;
    data = d;
    render(true);
    showBackdrop();
    if (!el.contains(document.activeElement) || document.activeElement === el) select(0, 0);
    UI.reveal(el);
  }).catch((e) => { UI.reveal(el); UI.toast('Could not load this film'); console.warn(e); });

  return {
    el,
    fade: 'wait', // (fades in once drawn with its backdrop - UI.reveal)
    first: () => rows[0] && rows[0][0] ? rows[0][0] : el,
    onKey(k) {
      if (rest && k === 'down') addRest(); // (Down before the rows came)
      const a = document.activeElement, r = rowOf(a);
      if (r < 0) return false;
      const i = rows[r].indexOf(a);
      if (k === 'left') { select(r, i - 1); return true; }
      if (k === 'right') { select(r, i + 1); return true; }
      if (k === 'down') { if (r + 1 < rows.length) select(r + 1, last[r + 1]); return true; }
      if (k === 'up') { if (r > 0) select(r - 1, r - 1 === 0 ? 0 : last[r - 1]); return true; }
      if (k === 'play' || k === 'playpause') { press($('.btn.play', inner)); return true; }
      return false;
    },
    // back from a player (however it was started: Play here, SyncPlay, the phone remote): the resume
    // point changed - fetch the film again and redraw its buttons
    onShow(back) {
      if (!back || !data || Player.closes() === closesSeen) return;
      closesSeen = Player.closes();
      Film.forget(id);
      Player.saved().then(() => Film.load(id)).then((d) => {
        if (closed) return;
        const a = document.activeElement, r0 = rowOf(a), i0 = r0 >= 0 ? rows[r0].indexOf(a) : 0;
        data = d; render();
        // (the same place again - a Scenes / Special Features play used to come back on Play)
        if (r0 <= 0 || !select(r0, i0)) select(0, 0);
      }).catch(() => {});
    },
    onClose() { closed = true; clearTimeout(restTimer); }
  };
}
