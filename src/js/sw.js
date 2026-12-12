// Star Wars extras (IvanaFin OG sw-card.js + movie-page.js / series-page.js): for Star Wars films and show
// seasons - the in-universe year first on the info line, Featured Planets / Characters / Starships &
// Vehicles rows (OK = an info card: picture, facts, bio, "Also in" links; Left / Right step through the row),
// In Story Order (the titles just before and after on the Star Wars timeline) and the Opening Crawl.
// Data: sw-planets.js (a copy of jellyfin-web-custom/scripts/sw-planets.js, built there from
// data/sw-planets-src - refresh the copy when that changes), loaded the first time it is needed. A title is
// found by this server's item id, else by its TMDB id (any server). Pictures: GitHub copies.
const Sw = (() => {
  let data = null, loading = null, idx = null;
  const KINDS = {
    planet: { set: 'planets', row: 'Featured Planets', sub: 'region', more: 'planets', facts: [['Region', 'region'], ['Climate', 'climate'], ['Terrain', 'terrain']] },
    char: { set: 'chars', row: 'Characters', sub: '', more: 'characters', facts: [['Species', 'species'], ['Homeworld', 'homeworld'], ['Allegiance', 'side']] },
    ship: { set: 'ships', row: 'Starships & Vehicles', sub: 'type', more: 'starships', facts: [['Type', 'type'], ['Maker', 'maker'], ['Length', 'length']] }
  };

  function ready() {
    if (data) return Promise.resolve(data);
    if (!loading) loading = new Promise((res) => {
      const s = document.createElement('script');
      s.src = 'sw-planets.js';
      s.onload = () => { data = window.IvfSwPlanets || {}; res(data); };
      s.onerror = () => { data = {}; res(data); };
      document.head.appendChild(s);
    });
    return loading;
  }
  const D = () => data || {};
  const hex = (id) => String(id || '').replace(/-/g, '').toLowerCase();
  const tmdbOf = (it) => (it && it.ProviderIds && (it.ProviderIds.Tmdb || it.ProviderIds.tmdb)) || '';
  function film(item) {
    const f = D().films || {};
    if (!item) return null;
    return f[hex(item.Id)] || f[(D().tmdbFilms || {})[tmdbOf(item)]] || null;
  }
  function season(seasonId, series) {
    return (seasonId && (D().seasons || {})[hex(seasonId)]) || (series && (D().shows || {})[tmdbOf(series)]) || null;
  }
  // a title's place on the timeline: its SwTimeline / SwYear ids, else the bundled timeline by TMDB id
  function place(item) {
    const p = item && item.ProviderIds, k = p && parseFloat(p.SwTimeline);
    if (k === k) return { k, year: p.SwYear || '' };
    const t = (D().timeline || {})[tmdbOf(item)];
    return t ? { k: t.k, year: t.year || '' } : null;
  }
  // every film and show on this server, with its timeline place (for story order and "Also in")
  function index() {
    if (idx && Date.now() - idx.t < 600000) return idx.p;
    const p = Api.get('Users/' + Api.auth.userId + '/Items', {
      Recursive: true, IncludeItemTypes: 'Movie,Series', Fields: 'ProviderIds', ImageTypeLimit: 1, EnableImageTypes: 'Primary', EnableUserData: false
    }).then((r) => {
      const list = ((r && r.Items) || []).map((x) => {
        const pl = place(x);
        return { id: x.Id, name: x.Name, k: pl ? pl.k : NaN, year: pl ? pl.year : '', tag: x.ImageTags && x.ImageTags.Primary, series: x.Type === 'Series', tmdb: tmdbOf(x) };
      });
      idx.list = list;
      return list;
    }).catch(() => { idx = null; return []; });
    idx = { t: Date.now(), p, list: null };
    return p;
  }
  const timeline = () => index().then((list) => list.filter((x) => x.k === x.k).sort((a, b) => a.k - b.k));
  // copies of one film (35mm, extended, novel-named edits) sit within 0.05 of each other: one entry each
  function groups(list) {
    const g = [];
    list.forEach((x) => { const last = g[g.length - 1]; if (last && x.k - last[0].k <= 0.05) last.push(x); else g.push([x]); });
    return g;
  }
  function filmNeighbours(id, list) {
    const g = groups(list), at = g.findIndex((x) => x.some((y) => hex(y.id) === hex(id)));
    if (at < 0) return null;
    return { before: at > 0 ? g[at - 1][0] : null, after: at < g.length - 1 ? g[at + 1][0] : null };
  }
  // a season: the titles either side of its place (the show itself left out)
  function seasonNeighbours(seriesId, k, list) {
    let before = null, after = null;
    groups(list.filter((x) => hex(x.id) !== hex(seriesId))).forEach((g) => { if (g[0].k <= k) before = g[0]; else if (!after) after = g[0]; });
    return { before, after };
  }
  // an "Also in" link: this server's copy (by id, else TMDB id), else just the name
  function resolve(link) {
    const list = idx && idx.list;
    if (!list) return { name: link.name, id: null };
    if (link.id && list.some((x) => hex(x.id) === hex(link.id))) return link;
    const same = link.tmdb ? list.filter((y) => y.tmdb === link.tmdb) : [];
    const x = same.find((y) => !!y.series === !!link.series) || (link.tmdb && (D().shows || {})[link.tmdb] ? same[0] : null);
    return x ? { name: x.name, id: x.id, series: x.series } : { name: link.name, id: null };
  }

  // the planets / characters / ships of a film or season entry
  function list(entry, kind) {
    const refs = entry ? (kind === 'planet' ? entry.planets : kind === 'ship' ? entry.ships : entry.chars) : null;
    const set = D()[KINDS[kind].set] || {};
    return (refs || []).map((r) => {
      const slug = typeof r === 'string' ? r : r.id, e = set[slug];
      return e ? Object.assign({ kind, slug }, e, r.as ? { name: r.as } : {}, r.image ? { image: r.image } : {}) : null;
    }).filter(Boolean);
  }
  const bg = (u) => u ? ' style="background-image:url(\'' + esc(u) + '\')"' : '';
  // Android: these pictures (600 px, shown at ~200) decoded by the drawing thread as Down brought two rows of them into
  // view stopped the page for 0.3-0.44 s on a Fire TV stick. So pictures() makes them ready beforehand, one by one, away
  // from the screen, and draws each at its own size on a small canvas (kept in ordinary memory: part of the page, not a
  // layer of its own).
  const rowBg = (u) => !IS_ANDROID ? bg(u) : u ? ' data-pic="' + esc(u) + '"' : '';
  async function pictures(box) {
    if (!IS_ANDROID) return;
    const todo = $$('[data-pic]', box), first = { face: 0, pic: 0 };
    const work = async () => {
      for (let p; (p = todo.shift());) {
        const u = p.dataset.pic;
        p.removeAttribute('data-pic');
        try {
          const r = await fetch(u);
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const bm = await createImageBitmap(await r.blob());
          if (!p.isConnected) { bm.close(); return; }
          const kind = p.classList.contains('face') ? 'face' : 'pic';
          const w = first[kind] || (first[kind] = Math.round(p.offsetWidth * 1.1)), h = kind === 'face' ? w : Math.round(w * 9 / 16);
          const cs = getComputedStyle(p), s = Math[cs.backgroundSize === 'contain' ? 'min' : 'max'](w / bm.width, h / bm.height), dw = bm.width * s, dh = bm.height * s;
          const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
          c.width = w; c.height = h;
          x.imageSmoothingQuality = 'medium';
          x.drawImage(bm, (w - dw) / 2, p.parentNode.classList.contains('sw-char') ? 0 : (h - dh) / 2, dw, dh);
          bm.close();
          p.appendChild(c);
        } catch (e) { p.style.backgroundImage = 'url(\'' + u + '\')'; }
      }
    };
    await Promise.all([work(), work()]);
  }
  function rowHtml(entry, kind) {
    const l = list(entry, kind), K = KINDS[kind];
    if (!l.length) return '';
    return '<section class="row sw"><h3>' + esc(K.row) + '</h3><div class="strip">' + l.map((e) => kind === 'ship'
      ? '<button class="item wide sw-ship" data-sw="ship:' + esc(e.slug) + '"><div class="pic"' + rowBg(e.image) + '></div><div class="band"><div class="t">' + esc(e.name) + '</div><div class="s">' + esc(e.type || '') + '</div></div></button>'
      : '<button class="item person sw-' + kind + '" data-sw="' + kind + ':' + esc(e.slug) + '"><div class="face"' + rowBg(e.image) + '></div><div class="nm">' + esc(e.name) + '</div>' +
        (K.sub ? '<div class="rl">' + esc(e[K.sub] || '') + '</div>' : '') + '</button>').join('') + '</div></section>';
  }
  const rowsHtml = (entry) => entry ? rowHtml(entry, 'planet') + rowHtml(entry, 'char') + rowHtml(entry, 'ship') : '';
  function storyHtml(nb) {
    if (!nb || (!nb.before && !nb.after)) return '';
    const card = (x, label) => '<button class="item more sw-story" data-go="' + esc(x.id) + '"' + (x.series ? ' data-series="1"' : '') + '><div class="poster"' +
      bg(x.tag ? Api.img(x.id, 'Primary', { maxHeight: 380, tag: x.tag }) : '') + '></div><div class="nm">' + esc(x.name) + '</div><div class="rl">' + label + (x.year ? ' · ' + esc(x.year) : '') + '</div></button>';
    return '<section class="row sw"><h3>In Story Order</h3><div class="strip">' + (nb.before ? card(nb.before, 'Before') : '') + (nb.after ? card(nb.after, 'After') : '') + '</div></section>';
  }
  // OK on a story card or an "Also in" link
  function open(id, series) { UI.push(series ? ShowScreen(id) : FilmScreen(id)); }

  // ---- the info card: Left / Right = the rest of the row, Down = "Also in" links, Back closes ----
  // onClose(entry) gets the one last shown, so the row can select it
  function card(entries, at, currentId, onClose) {
    index();
    const el = document.createElement('div');
    el.className = 'swc';
    el.innerHTML = '<div class="swc-box"></div>';
    document.body.appendChild(el);
    const box = el.firstChild, from = document.activeElement;
    let i = at;
    let plH = 0;
    function show(n) {
      if (n < 0 || n >= entries.length) return;
      i = n;
      box.innerHTML = html(entries[n]);
      if (plH) $('.pl', box).style.minHeight = plH + 'px';
      Focus.set($('.pl', box));
    }
    // every entry of the list as tall as the tallest, so the card keeps its size going ◀ ▶ (measured once, hidden)
    function measure() {
      if (entries.length < 2 || !el.isConnected) return;
      const m = document.createElement('div');
      m.className = 'swc-box';
      m.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;max-height:none';
      m.innerHTML = entries.map(html).join('');
      el.appendChild(m);
      plH = Math.min(window.innerHeight * 0.92, Math.max.apply(null, $$('.pl', m).map((p) => p.offsetHeight)));
      m.remove();
      const p = $('.pl', box);
      if (p) p.style.minHeight = plH + 'px';
    }
    function html(e) {
      const K = KINDS[e.kind], many = entries.length > 1;
      const seen = (e.seenIn || []).map(resolve).filter((s) => !s.id || hex(s.id) !== hex(currentId));
      return '<div class="pl ' + e.kind + '" tabindex="-1"><div class="pl-img"' + bg(e.image) + '></div><div class="pl-txt">' +
        '<div class="pl-name">' + esc(e.name) + '</div><dl class="pl-facts">' + K.facts.map((f) => e[f[1]] ? '<dt>' + f[0] + '</dt><dd>' + esc(e[f[1]]) + '</dd>' : '').join('') + '</dl>' +
        '<div class="pl-bio">' + esc(e.bio || '') + '</div>' +
        (seen.length ? '<div class="pl-seen">Also in: ' + seen.map((s) => s.id ? '<button class="pl-link" data-go="' + esc(s.id) + '"' + (s.series ? ' data-series="1"' : '') + '>' + esc(s.name) + '</button>' : '<span>' + esc(s.name) + '</span>').join('') + '</div>' : '') +
        '<div class="pl-foot"><span>' + (many ? '◀ ▶ more ' + K.more : '') + (seen.some((s) => s.id) ? (many ? ' · ' : '') + '▼ also in' : '') + '</span><span>Picture: Wookieepedia</span></div></div></div>';
    }
    function close(go) {
      closeKeys();
      el.remove();
      if (go) return open(go.dataset.go, !!go.dataset.series);
      if (from && document.contains(from)) Focus.set(from);
      if (onClose) onClose(entries[i]);
    }
    const closeKeys = UI.modal((k) => {
      const links = $$('.pl-link', box), li = links.indexOf(document.activeElement);
      if (k === 'back') return close();
      if (li >= 0) {
        if (k === 'up') Focus.set($('.pl', box));
        else if (k === 'left' && links[li - 1]) Focus.set(links[li - 1]);
        else if (k === 'right' && links[li + 1]) Focus.set(links[li + 1]);
        else if (k === 'ok') close(links[li]);
        return;
      }
      if (k === 'left' || k === 'right') show(i + (k === 'right' ? 1 : -1));
      else if (k === 'down' && links.length) Focus.set(links[0]);
    });
    show(i);
    measure();
    // "Also in" needs the server's list: draw again once it is there
    if (!(idx && idx.list)) index().then(() => { if (el.parentNode) { show(i); measure(); } });
  }

  // ---- the opening crawl: starfield, the blue intro, then the yellow text receding into space ----
  function crawl(c) {
    if (!c) return;
    const el = document.createElement('div');
    el.className = 'crawl';
    el.innerHTML = '<div class="intro">A long time ago in a galaxy far,<br>far away....</div><div class="view"><div class="text"><div class="ep">' + esc(c.episode) + '</div>' +
      '<div class="ti">' + esc(c.title) + '</div>' + c.text.map((p) => '<p>' + esc(p) + '</p>').join('') + '</div></div>';
    document.body.appendChild(el);
    const from = document.activeElement;
    const closeKeys = UI.modal((k) => {
      if (k !== 'back' && k !== 'ok') return;
      closeKeys(); el.remove();
      if (from && document.contains(from)) Focus.set(from);
    });
  }

  return { ready, film, season, place, index, timeline, filmNeighbours, seasonNeighbours, list, rowsHtml, pictures, storyHtml, card, crawl, open };
})();
