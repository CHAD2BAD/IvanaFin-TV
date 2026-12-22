// Music (IvanaFin OG's Spotify-TV-style Music on the Samsung, music-page.js): Home / Search / Your Library tabs
// at the top; Home = a hero for the selected album (title, artist, square cover top-right) + 8 shortcut
// cards, then Made for you mixes, Jump back in, Recently added, Albums, Artists. Album page: Play (accent),
// Shuffle, Radio, Like, the songs. Now Playing opens when a song is started; Back returns to where it was.
// Each page takes its colour from the cover (the commonest colour round its edge; the accent is its most
// vivid colour). Music stops when Music is left.
// Pages move with transforms (no scrolling - the TV is slow at it); card pictures are set only when near
// the screen (Albums alone is ~120 cards).

// ---- small helpers ----
function muSongs(n) { return n + (n === 1 ? ' song' : ' songs'); }
function muLen(ticks) { const s = Math.round((ticks || 0) / 1e7); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
function muLong(ticks) {
  const s = Math.round((ticks || 0) / 1e7), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? h + ' hr ' + m + ' min' : m + ' min ' + (s % 60) + ' sec';
}
function muShuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
function muCover(id, w, tag) { return id ? Api.img(id, 'Primary', { fillWidth: w, fillHeight: w, tag }) : ''; }
function muTint(id, tag) { return id ? Api.img(id, 'Primary', { maxWidth: 96, tag }) : ''; }
// a cover as a picture the TV decodes away from the screen (a CSS background picture is decoded as the page is
// drawn: Music Home's 8 shortcut covers added ~0.1 s to its opening stutter)
function muImg(u) { return u ? '<img decoding="async" alt="" src="' + esc(u) + '">' : ''; }
function muBg(u) { return u ? ' style="background-image:url(\'' + esc(u) + '\')"' : ''; }
const MU_EQ = '<span class="eqb"><span class="eq"><i></i><i></i><i></i><i></i></span></span>';

// ---- page colours from a picture (IvanaFin OG palette(), 2026-11-12/13 rules) ----
const MuPal = (() => {
  const BG = '#121212', DEFAULT = { edge: BG, acc: '#fa586a', ink: '#fff', wash: 'rgba(255,255,255,.09)' };
  const LIKED = { edge: 'hsl(252,48%,27%)', acc: 'hsl(252,90%,74%)', ink: '#111', wash: 'hsla(252,48%,34%,.62)' }; // Liked Songs: purple
  const done = {};
  function hueOf(r, g, b) {
    const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    if (!d) return 0;
    let h = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    return h < 0 ? h + 360 : h;
  }
  function read(p) {
    const px = [];
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i] / 255, g = p[i + 1] / 255, b = p[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0;
      px.push({ h: hueOf(r, g, b), s, score: s * (mx > 0.18 ? Math.min(1, mx * 1.3) : 0) * (mx > 0.97 && s < 0.08 ? 0 : 1) });
    }
    px.sort((a, b) => b.score - a.score);
    const top = px.slice(0, Math.max(8, Math.round(px.length * 0.12)));
    let sx = 0, sy = 0, ss = 0;
    top.forEach((q) => { sx += Math.cos(q.h * Math.PI / 180) * q.score; sy += Math.sin(q.h * Math.PI / 180) * q.score; ss += q.s; });
    const hue = Math.round((Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360), sat = ss / top.length;
    // the page colour: the commonest colour round the cover's edge (black counted apart)
    const buckets = {};
    let best = null, edgeN = 0, edgeDark = 0;
    for (let k = 0; k < 576; k++) {
      const ex = k % 24, ey = (k / 24) | 0;
      if (ex >= 2 && ex <= 21 && ey >= 2 && ey <= 21) continue;
      const R = p[k * 4], G = p[k * 4 + 1], B = p[k * 4 + 2];
      edgeN++;
      if (R < 39 && G < 39 && B < 39) { edgeDark++; continue; }
      const key = (R >> 5) + ',' + (G >> 5) + ',' + (B >> 5), bk = buckets[key] || (buckets[key] = { n: 0, r: 0, g: 0, b: 0 });
      bk.n++; bk.r += R; bk.g += G; bk.b += B;
      if (!best || bk.n > best.n) best = bk;
    }
    if (!best) best = { n: 1, r: 0, g: 0, b: 0 };
    let er = best.r / best.n / 255, eg = best.g / best.n / 255, eb = best.b / best.n / 255;
    const grey = () => Math.max(er, eg, eb) - Math.min(er, eg, eb) < 0.12 && edgeDark < edgeN * 0.6;
    // a light colourless edge: the cover's main hue (12 steps, each with its neighbours) if it fills 8%+
    if (grey()) {
      const hb = [];
      let hbest = null;
      for (let k = 0; k < 576; k++) {
        const R = p[k * 4], G = p[k * 4 + 1], B = p[k * 4 + 2], mx = Math.max(R, G, B), c = mx - Math.min(R, G, B);
        if (c < 51 || mx < 40) continue;
        const bin = Math.floor(hueOf(R, G, B) / 30) % 12, q = hb[bin] || (hb[bin] = { n: 0, r: 0, g: 0, b: 0 });
        q.n++; q.r += R; q.g += G; q.b += B;
      }
      for (let bi = 0; bi < 12; bi++) {
        const pool = { n: 0, r: 0, g: 0, b: 0 };
        [11, 0, 1].forEach((o) => { const q = hb[(bi + o) % 12]; if (q) { pool.n += q.n; pool.r += q.r; pool.g += q.g; pool.b += q.b; } });
        if (!hbest || pool.n > hbest.n) hbest = pool;
      }
      if (hbest && hbest.n >= 576 * 0.08) { er = hbest.r / hbest.n / 255; eg = hbest.g / hbest.n / 255; eb = hbest.b / hbest.n / 255; }
    }
    // still colourless but the whole cover leans one way (a faint tint, 60%+ agreeing)
    let tintHue = null;
    if (grey()) {
      let tx = 0, ty = 0, tw = 0, csum = 0;
      for (let k = 0; k < 576; k++) {
        const R = p[k * 4], G = p[k * 4 + 1], B = p[k * 4 + 2], c = Math.max(R, G, B) - Math.min(R, G, B);
        csum += c;
        if (c < 8) continue;
        const h = hueOf(R, G, B);
        tx += Math.cos(h * Math.PI / 180) * c; ty += Math.sin(h * Math.PI / 180) * c; tw += c;
      }
      if (tw && csum / 576 >= 7 && Math.sqrt(tx * tx + ty * ty) / tw >= 0.6) tintHue = Math.round((Math.atan2(ty, tx) * 180 / Math.PI + 360) % 360);
    }
    const emx = Math.max(er, eg, eb), emn = Math.min(er, eg, eb), el = (emx + emn) / 2;
    let ed = emx - emn, eh = Math.round(hueOf(er, eg, eb));
    if (tintHue !== null) { eh = tintHue; ed = Math.max(ed, 0.2); }
    const vivid = sat >= 0.14, as = Math.round(Math.max(0.55, Math.min(0.9, sat * 1.1)) * 100), yg = hue > 40 && hue < 170;
    const acc = vivid ? 'hsl(' + hue + ',' + as + '%,' + (yg ? 52 : 62) + '%)' : '#fff', ink = vivid && yg ? '#fff' : '#111';
    if (edgeDark >= edgeN * 0.6) return { edge: '#000', acc, ink, wash: 'rgba(34,34,34,.88)' };
    const eyg = eh > 40 && eh < 170 && ed > 0.12, nl = Math.max(0.14, Math.min(el, eyg ? 0.24 : 0.3));
    const es = Math.round(Math.min(0.75, ed / (1 - Math.abs(2 * nl - 1))) * 100), l2 = Math.round(nl * 100);
    return { edge: 'hsl(' + eh + ',' + es + '%,' + l2 + '%)', acc, ink, wash: 'hsla(' + eh + ',' + es + '%,' + Math.min(l2 + 8, 36) + '%,.7)' };
  }
  let pcx = null;
  function get(url) {
    if (!url) return Promise.resolve(DEFAULT);
    if (url === 'liked') return Promise.resolve(LIKED);
    if (done[url]) return done[url];
    return (done[url] = new Promise((resolve) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        try {
          // one small canvas kept in memory for all of them (willReadFrequently: not on the graphics chip - a new
          // canvas per cover cost ~0.02 s each to set up and read back, 8 of them as Music Home opened)
          if (!pcx) { const c = document.createElement('canvas'); c.width = c.height = 24; pcx = c.getContext('2d', { willReadFrequently: true }); }
          const x = pcx; x.clearRect(0, 0, 24, 24); x.drawImage(im, 0, 0, 24, 24);
          resolve(read(x.getImageData(0, 0, 24, 24).data));
        } catch (e) { resolve(DEFAULT); }
      };
      im.onerror = () => resolve(DEFAULT);
      im.src = url;
    }));
  }
  // the page's colours (the latest asked wins). A page's first colours are there at once: faded in from grey
  // (.mu's .7 s background transition) the TV redrew the whole page, its picture too, every frame of the fade
  // (artist page: 0.24-0.37 s stalls, 2026-12-11). Later changes (Music Home's header) still fade.
  function apply(el, url) {
    const mine = el.__tint = url || '';
    return get(url).then((p) => {
      if (el.__tint !== mine) return p;
      const first = !el.__painted;
      el.__painted = true;
      if (first) el.style.transition = 'none';
      el.style.setProperty('--mtc', p.edge); el.style.setProperty('--ma', p.acc); el.style.setProperty('--ma-ink', p.ink);
      if (first) requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = ''; }));
      return p;
    });
  }
  return { get, apply, DEFAULT };
})();

// ---- data ----
const Music = (() => {
  let libId = store('ivf2-music-lib'), home = null, homeAt = 0, homeP = null;
  const albums = {}, radios = {};
  const ALBUM_Q = { IncludeItemTypes: 'MusicAlbum', Recursive: true, Fields: 'ChildCount,ProviderIds', ImageTypeLimit: 1, EnableImageTypes: 'Primary' };
  const items = (q) => Api.items(q).then((r) => (r && r.Items) || [], () => []);

  function setLibrary(id) { if (id && id !== libId) { libId = id; store('ivf2-music-lib', id); home = null; } }
  async function library() {
    if (libId) return libId;
    const v = ((await Api.views()).Items || []).find((x) => x.CollectionType === 'music');
    if (v) setLibrary(v.Id);
    return libId;
  }
  function albumType(a) {
    const t = a.ProviderIds && a.ProviderIds.IvfType;
    if (t) return t;
    const n = a.ChildCount, min = (a.RunTimeTicks || 0) / 600000000;
    return n && a.RunTimeTicks && min < 30 ? (n <= 3 ? 'single' : n <= 6 ? 'ep' : 'album') : 'album';
  }
  // Made for you (as IvanaFin OG / Android): On Repeat, Forgotten Favourites, a mix per decade, Mixtapes
  function mixes(played, all) {
    const now = Date.now(), DAY = 864e5, out = [];
    const lp = (t) => (t.UserData && t.UserData.LastPlayedDate ? Date.parse(t.UserData.LastPlayedDate) : 0);
    const pc = (t) => (t.UserData && t.UserData.PlayCount) || 0;
    const covers = (list) => { const s = {}, c = []; list.forEach((t) => { if (t.AlbumId && !s[t.AlbumId] && c.length < 4) { s[t.AlbumId] = 1; c.push(t.AlbumId); } }); return c; };
    const rep = played.filter((t) => lp(t) > now - 30 * DAY).sort((x, y) => pc(y) - pc(x)).slice(0, 25);
    if (rep.length >= 5) out.push({ key: 'repeat', name: 'On Repeat', sub: 'Your top songs', covers: covers(rep), songs: rep });
    const fg = played.filter((t) => pc(t) >= 3 && lp(t) && lp(t) < now - 90 * DAY).sort((x, y) => pc(y) - pc(x)).slice(0, 25);
    if (fg.length >= 5) out.push({ key: 'forgotten', name: 'Forgotten Favourites', sub: 'Loved, then left', covers: covers(fg), songs: fg });
    const decs = {};
    all.forEach((a) => { if (albumType(a) !== 'mixtape' && a.ProductionYear) { const d = Math.floor(a.ProductionYear / 10) * 10; (decs[d] = decs[d] || []).push(a); } });
    Object.keys(decs).sort().forEach((d) => {
      const al = decs[d];
      if (al.length >= 2) out.push({ key: 'era' + d, name: d + 's Mix', sub: al.length + ' albums', covers: muShuffle(al).slice(0, 4).map((a) => a.Id), albumIds: al.map((a) => a.Id) });
    });
    const tapes = all.filter((a) => albumType(a) === 'mixtape');
    if (tapes.length >= 2) out.push({ key: 'tapes', name: 'Mixtapes Mix', sub: tapes.length + ' mixtapes', covers: muShuffle(tapes).slice(0, 4).map((a) => a.Id), albumIds: tapes.map((a) => a.Id) });
    return out;
  }
  async function loadHome() {
    const id = await library();
    if (!id) return { all: [], picks: [], jump: [], added: [], artists: [], mixes: [] };
    const q = (extra) => Object.assign({ ParentId: id }, ALBUM_Q, extra);
    const [played, added, all, artists, liked] = await Promise.all([
      items({ ParentId: id, IncludeItemTypes: 'Audio', Recursive: true, Filters: 'IsPlayed', SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: 1500, EnableImages: false }),
      items(q({ SortBy: 'DateCreated,SortName', SortOrder: 'Descending', Limit: 24 })),
      items(q({ SortBy: 'SortName', SortOrder: 'Ascending' })),
      Api.get('Artists/AlbumArtists', { ParentId: id, userId: Api.auth.userId, SortBy: 'SortName', ImageTypeLimit: 1, EnableImageTypes: 'Primary,Backdrop' }).then((r) => (r && r.Items) || [], () => []),
      Api.items({ ParentId: id, IncludeItemTypes: 'Audio', Recursive: true, Filters: 'IsFavorite', Limit: 1 }).then((r) => (r && r.TotalRecordCount) || 0, () => 0)
    ]);
    const byId = {}, jump = [], seen = {};
    all.forEach((a) => { byId[a.Id] = a; });
    played.forEach((t) => { if (t.AlbumId && !seen[t.AlbumId] && byId[t.AlbumId] && jump.length < 20) { seen[t.AlbumId] = 1; jump.push(byId[t.AlbumId]); } });
    const h = { all, jump, added, artists, liked, mixes: mixes(played, all) };
    // the era mixes' songs are picked now: on the Samsung a song must start inside the key press
    h.mixes.forEach((m) => {
      if (m.albumIds) items({ ParentId: id, AlbumIds: m.albumIds.join(','), IncludeItemTypes: 'Audio', Recursive: true, SortBy: 'Random', Limit: 60, EnableImages: false }).then((t) => { m.songs = t; });
    });
    return h;
  }
  // Home's data: kept 10 minutes; the 8 shortcuts are a new random pick each time Music opens
  function getHome() {
    if (home && Date.now() - homeAt < 600000) return Promise.resolve(pick(home));
    if (!homeP) homeP = loadHome().then((h) => { home = h; homeAt = Date.now(); homeP = null; return h; }, (e) => { homeP = null; throw e; });
    return homeP.then(pick);
  }
  function pick(h) { h.picks = muShuffle(h.all).slice(0, 8); return h; }
  function prefetchHome() { if (!(home && Date.now() - homeAt < 600000) && !homeP) getHome().catch(() => {}); }

  // kept 1 minute
  function cached(key, load) {
    const c = albums[key];
    if (c && Date.now() - c.at < 60000) return c.p;
    const p = load();
    albums[key] = { at: Date.now(), p };
    p.catch(() => { delete albums[key]; });
    return p;
  }
  // a playlist, or Liked Songs (id null): { item, tracks, more: [] }
  function list(id) {
    return cached('list:' + id, async () => {
      if (!id) {
        const tracks = await items({ ParentId: await library(), IncludeItemTypes: 'Audio', Recursive: true, Filters: 'IsFavorite', SortBy: 'AlbumArtist,Album,ParentIndexNumber,IndexNumber', Fields: 'RunTimeTicks,ArtistItems' });
        return { item: null, tracks, more: [] };
      }
      const [item, tracks] = await Promise.all([Api.item(id), items({ ParentId: id, Fields: 'RunTimeTicks,ArtistItems' })]);
      return { item, tracks: tracks.filter((t) => t.Type === 'Audio'), more: [] };
    });
  }
  // an artist: { item, albums, count, popular (IvfPopular ids, in order), songs (newest album first, for Play) }
  function artist(id) {
    return cached('artist:' + id, async () => {
      const a = await Api.item(id);
      const pop = ((a.ProviderIds && a.ProviderIds.IvfPopular) || '').split(',').filter(Boolean);
      const [albs, count, popular, songs] = await Promise.all([
        items({ AlbumArtistIds: id, IncludeItemTypes: 'MusicAlbum', Recursive: true, SortBy: 'ProductionYear,SortName', SortOrder: 'Descending', Fields: 'ChildCount,ProviderIds' }),
        Api.items({ AlbumArtistIds: id, IncludeItemTypes: 'Audio', Recursive: true, Limit: 0 }).then((r) => r.TotalRecordCount || 0, () => 0),
        pop.length ? items({ Ids: pop.join(','), Fields: 'RunTimeTicks,ArtistItems' }).then((l) => { const by = {}; l.forEach((x) => { by[x.Id] = x; }); return pop.map((p) => by[p]).filter(Boolean); }) : [],
        items({ AlbumArtistIds: id, IncludeItemTypes: 'Audio', Recursive: true, Limit: 200, SortBy: 'ProductionYear,Album,ParentIndexNumber,IndexNumber', SortOrder: 'Descending,Ascending,Ascending,Ascending', Fields: 'RunTimeTicks,ArtistItems' })
      ]);
      // no songs under this very name (Czarface: his songs say "Czarface & MF DOOM"): those of his albums, else those
      // he is on - Play and Shuffle did nothing
      if (!songs.length) {
        const q = { IncludeItemTypes: 'Audio', Recursive: true, Limit: 200, SortBy: 'ProductionYear,Album,ParentIndexNumber,IndexNumber', SortOrder: 'Descending,Ascending,Ascending,Ascending', Fields: 'RunTimeTicks,ArtistItems' };
        const more = await items(Object.assign(q, albs.length ? { AlbumIds: albs.map((x) => x.Id).join(',') } : { ArtistIds: id })).catch(() => []);
        return { item: a, albums: albs, count: more.length, popular, songs: more };
      }
      return { item: a, albums: albs, count, popular, songs };
    });
  }
  // Your Library
  function libraryItems(mode, sort) {
    return library().then((id) => {
      if (mode === 'playlists') return items({ IncludeItemTypes: 'Playlist', Recursive: true, SortBy: 'SortName', Fields: 'ChildCount' }).then((l) => l.filter((x) => !x.MediaType || x.MediaType === 'Audio' || x.MediaType === 'Unknown'));
      if (mode === 'artists') return getHome().then((h) => h.artists);
      return items(Object.assign({ ParentId: id }, ALBUM_Q, { SortBy: sort.by, SortOrder: sort.order }));
    });
  }
  // Search: names only in Jellyfin, so a matched artist's own albums and songs are added after the matches
  async function search(term) {
    const id = await library();
    const [albs, arts, songs] = await Promise.all([
      items(Object.assign({ ParentId: id }, ALBUM_Q, { SearchTerm: term, Limit: 30 })),
      Api.get('Artists/AlbumArtists', { ParentId: id, userId: Api.auth.userId, SearchTerm: term, Limit: 20, ImageTypeLimit: 1, EnableImageTypes: 'Primary,Backdrop' }).then((r) => (r && r.Items) || [], () => []),
      items({ ParentId: id, IncludeItemTypes: 'Audio', Recursive: true, SearchTerm: term, Limit: 30, Fields: 'RunTimeTicks,ArtistItems' })
    ]);
    const ids = arts.slice(0, 3).map((x) => x.Id).join(',');
    if (!ids) return { albums: albs, artists: arts, songs };
    const [a2, s2] = await Promise.all([
      items(Object.assign({ ParentId: id }, ALBUM_Q, { AlbumArtistIds: ids, Limit: 30 })),
      items({ ParentId: id, IncludeItemTypes: 'Audio', Recursive: true, ArtistIds: ids, SortBy: 'PlayCount,SortName', SortOrder: 'Descending', Limit: 30, Fields: 'RunTimeTicks,ArtistItems' })
    ]);
    const add = (l, more) => { const seen = {}; l.forEach((i) => { seen[i.Id] = 1; }); return l.concat(more.filter((i) => !seen[i.Id] && (seen[i.Id] = 1))).slice(0, 30); };
    return { albums: add(albs, a2), artists: arts, songs: add(songs, s2) };
  }
  // an album: { item, tracks, more }
  function album(id) {
    return cached(id, async () => {
      const item = await Api.item(id);
      const artist = (item.AlbumArtists || [])[0];
      const [tracks, more] = await Promise.all([
        items({ ParentId: id, SortBy: 'ParentIndexNumber,IndexNumber,SortName', Fields: 'RunTimeTicks,ArtistItems' }),
        artist ? items({ AlbumArtistIds: artist.Id, IncludeItemTypes: 'MusicAlbum', Recursive: true, SortBy: 'ProductionYear,SortName', SortOrder: 'Descending', Limit: 30, Fields: 'ChildCount' }) : []
      ]);
      return { item, tracks: tracks.filter((t) => t.Type === 'Audio'), more: more.filter((a) => a.Id !== id) };
    });
  }
  // Radio: Jellyfin's Instant Mix (fetched with the page - the song must start inside the key press)
  function radio(id) {
    if (!radios[id]) radios[id] = Api.get('Items/' + id + '/InstantMix', { userId: Api.auth.userId, limit: 50 }).then((r) => (r && r.Items) || [], () => { delete radios[id]; return []; });
    return radios[id];
  }
  function setFav(id, on) {
    const path = 'Users/' + Api.auth.userId + '/FavoriteItems/' + id;
    return on ? Api.post(path) : Api.del(path);
  }
  return { setLibrary, getHome, prefetchHome, album, list, artist, libraryItems, search, radio, setFav, albumType, get cachedHome() { return home; } };
})();

// ---- the frame every Music page shares: tabs on top, the page moved with the selection ----
function muTop() {
  return '<div class="top nr"><div class="mslot"><button class="fx mini"><span class="c"></span><span class="tx"><span class="n"></span><span class="a"></span></span>' +
    '<span class="pp">' + icon('play_arrow') + '</span></button></div><nav class="nav">' +
    '<button class="fx nv" data-nav="home">' + icon('home') + '<span>Home</span></button>' +
    '<button class="fx nv" data-nav="search">' + icon('search') + '<span>Search</span></button>' +
    '<button class="fx nv" data-nav="library">' + icon('library_music') + '<span>Your Library</span></button></nav><div class="mslot"></div></div>';
}
// rows: each .nr is a row of .fx (.g4: rows of 4; .col: each .fx its own row; .strip: slides sideways)
function MuPage(el, pg, more) {
  let rows = [], last = [], ty = 0;
  function collect() {
    rows = [];
    $$('.nr', pg).forEach((r) => {
      const xs = $$('.fx', r).filter((x) => x.offsetParent !== null);
      if (!xs.length) return;
      if (r.classList.contains('col')) xs.forEach((x) => { if (!x.parentElement.closest('.fx')) rows.push({ els: [x].concat($('.fx', x)), box: x }); });
      else if (r.dataset.cols) { const n = +r.dataset.cols; for (let i = 0; i < xs.length; i += n) rows.push({ els: xs.slice(i, i + n), box: xs[i] }); }
      else rows.push({ els: xs, box: r.closest('.row') || r, strip: r.classList.contains('strip') ? r : null });
    });
    last = rows.map(() => 0);
  }
  function at(a) { for (let r = 0; r < rows.length; r++) { const i = rows[r].els.indexOf(a); if (i >= 0) return [r, i]; } return [-1, -1]; }
  function select(r, i) {
    const row = rows[r];
    if (!row) return false;
    i = Math.max(0, Math.min(i, row.els.length - 1));
    last[r] = i;
    const x = row.els[i];
    growGrid(row);
    Focus.set(x);
    // up and down: the page moves only as far as needed (to the very top for the first screen)
    const H = window.innerHeight, pr = pg.getBoundingClientRect(), b = row.box.getBoundingClientRect();
    const top = b.top - pr.top, bottom = b.bottom - pr.top;
    let t = ty;
    if (bottom <= H * 0.92) t = 0;
    else {
      if (bottom - t > H * 0.92) t = bottom - H * 0.92;
      if (top - t < H * 0.12) t = top - H * 0.12;
    }
    if (t !== ty) { ty = t; pg.style.transform = t ? 'translateY(' + (-t) + 'px)' : ''; el.classList.toggle('down', t > 0); }
    const s = row.strip;
    if (s && s.dataset.more && i >= row.els.length - 10) {
      const m = MU_MORE[s.dataset.more];
      if (m) {
        $('.in', s).insertAdjacentHTML('beforeend', m.items.slice(m.n, m.n + MU_BATCH).map(m.card).join(''));
        m.n += MU_BATCH;
        row.els = $$('.fx', s);
        if (more) more();
      }
      if (!m || m.n >= m.items.length) { delete MU_MORE[s.dataset.more]; s.removeAttribute('data-more'); }
    }
    if (s) {
      const f0 = $('.fx', s), pad = f0 ? f0.offsetLeft : 0; // (the row's side margin: the last card was flush with the screen's edge, its ring cut)
      let sx = +(s.dataset.x || 0);
      if (x.offsetLeft + x.offsetWidth - sx > s.clientWidth - pad) sx = x.offsetLeft + x.offsetWidth - (s.clientWidth - pad);
      if (x.offsetLeft - sx < pad) sx = x.offsetLeft - pad;
      sx = Math.max(0, sx);
      s.dataset.x = sx;
      $('.in', s).style.transform = sx ? 'translateX(' + (-sx) + 'px)' : '';
    }
    paint();
    return true;
  }
  // a long grid (muGrid): 4 more rows once the selection is 2 rows from its end
  function growGrid(row) {
    const g = !row.strip && row.box.closest && row.box.closest('.gd[data-more]');
    if (!g) return;
    const gr = rows.filter((q) => q.box.closest && q.box.closest('.gd') === g);
    if (gr.indexOf(row) < gr.length - 2) return;
    const m = MU_MORE[g.dataset.more];
    if (m) {
      g.insertAdjacentHTML('beforeend', m.items.slice(m.n, m.n + MU_GRID_STEP).join(''));
      m.n += MU_GRID_STEP;
      const keep = last;
      collect();
      last = rows.map((q, j) => keep[j] || 0);
      if (more) more();
    }
    if (!m || m.n >= m.items.length) { delete MU_MORE[g.dataset.more]; g.removeAttribute('data-more'); }
  }
  // card pictures only when near the screen; the ones that come into view together are put in together, once
  // decoded, with their cards' colours: one by one, as each arrived, the TV redrew the page for each (Your
  // Library: ~0.12 s frames for over a second, 2026-12-11). A picture slower than 0.6 s is put in as it comes.
  function show(list) {
    if (!list.length) return;
    let done = false;
    const waits = [], jobs = list.map((c) => {
      const j = { c };
      if (c.dataset.bg) {
        j.bg = c.dataset.bg; c.removeAttribute('data-bg');
        const im = new Image(); im.src = j.bg;
        waits.push(im.decode ? im.decode().catch(() => {}) : new Promise((r) => { im.onload = im.onerror = r; }));
      }
      const card = c.closest('[data-tint]');
      if (card) {
        const u = card.dataset.tint; card.removeAttribute('data-tint'); j.card = card;
        waits.push(MuPal.get(u).then((p) => { j.wash = p.wash; if (done && p.wash) card.style.setProperty('--sct', p.wash); }, () => {}));
      }
      return j;
    });
    Promise.race([Promise.all(waits), sleep(600)]).then(() => requestAnimationFrame(() => {
      done = true;
      jobs.forEach((j) => { if (j.bg) j.c.style.backgroundImage = 'url("' + j.bg + '")'; if (j.card && j.wash) j.card.style.setProperty('--sct', j.wash); });
    }));
  }
  function paint() {
    const H = window.innerHeight, W = window.innerWidth, todo = [];
    $$('.gd', pg).forEach((g) => {
      const g0 = g.offsetTop;
      for (const c of $$('.cd', g)) {
        if (g0 + c.offsetTop - ty > H * 1.6) break;
        const p = $('.p', c);
        if (p && (p.dataset.bg || c.dataset.tint)) todo.push(p);
      }
    });
    $$('.strip', pg).forEach((s) => {
      const sec = s.closest('.row') || s;
      if (sec.offsetTop - ty > H * 1.6) return;
      const lim = +(s.dataset.x || 0) + W * 1.4;
      for (const c of $$('[data-bg]', s)) {
        if (c.closest('.fx').offsetLeft > lim) break;
        todo.push(c);
      }
    });
    show(todo);
  }
  function key(k) {
    const a = document.activeElement, [r, i] = at(a);
    if (r < 0) { if (k === 'up' || k === 'down' || k === 'left' || k === 'right') { select(0, 0); return true; } return false; }
    if (k === 'left') { if (i > 0) select(r, i - 1); return true; }
    if (k === 'right') { if (i + 1 < rows[r].els.length) select(r, i + 1); return true; }
    if (k !== 'up' && k !== 'down') return false;
    const n = r + (k === 'up' ? -1 : 1);
    if (n < 0 || n >= rows.length) return true;
    if (rows[n].strip) return select(n, last[n]);
    // the item nearest across
    const ax = a.getBoundingClientRect(), cx = ax.left + ax.width / 2;
    let best = 0, bd = Infinity;
    rows[n].els.forEach((x, j) => { const b = x.getBoundingClientRect(), d = Math.abs(b.left + b.width / 2 - cx); if (d < bd) { bd = d; best = j; } });
    return select(n, best);
  }
  // a tall item (an opened About text): Down / Up first move the page through it
  function nudge(k, x) {
    const H = window.innerHeight, b = x.getBoundingClientRect();
    let d = 0;
    if (k === 'down' && b.bottom > H * 0.92) d = Math.min(H * 0.4, b.bottom - H * 0.92);
    if (k === 'up' && b.top < H * 0.12) d = -Math.min(H * 0.4, H * 0.12 - b.top);
    if (!d) return false;
    ty += d; pg.style.transform = 'translateY(' + (-ty) + 'px)'; el.classList.toggle('down', ty > 0);
    return true;
  }
  function selectEl(x) { collect(); const [r, i] = at(x); if (r >= 0) select(r, i); else Focus.set(x); }
  return { collect, key, select, selectEl, paint, nudge, reset() { ty = 0; pg.style.transform = ''; el.classList.remove('down'); } };
}

// the shared parts of every Music page: the mini player, playing marks, media keys, tabs
function muScreen(cls) {
  const el = document.createElement('div');
  el.className = 'screen mu ' + cls;
  el.innerHTML = '<div class="pg"></div>';
  const pg = $('.pg', el), nav = MuPage(el, pg, () => marks());
  let unsub = null, preT = 0;
  // an album / artist starts loading while its card stays selected (Music Home does its own)
  el.addEventListener('focusin', (e) => {
    const c = e.target.closest && e.target.closest('[data-k]');
    clearTimeout(preT);
    if (c && cls !== 'mhome') preT = setTimeout(() => muPrefetch(c.dataset.k), 300);
  });
  function mini() {
    const m = $('.mini', pg);
    if (!m) return;
    const t = Audio2.track;
    m.classList.toggle('off', !t);
    if (!t) return;
    $('.n', m).textContent = t.Name || '';
    $('.a', m).textContent = (t.Artists || []).join(', ') || t.AlbumArtist || '';
    const c = muCover(t.AlbumId, 80);
    if ($('.c', m).dataset.u !== c) { $('.c', m).dataset.u = c; $('.c', m).style.backgroundImage = c ? 'url("' + c + '")' : ''; }
    $('.pp .mi', m).textContent = Audio2.paused ? 'play_arrow' : 'pause';
    MuPal.get(muTint(t.AlbumId)).then((p) => m.style.setProperty('--mc', p.wash || ''));
  }
  // the playing album / song marked (moving bars)
  function marks() {
    const t = Audio2.track;
    el.classList.toggle('paused', Audio2.paused);
    $$('.on[data-album], .on[data-id]', pg).forEach((x) => x.classList.remove('on'));
    if (!t) return;
    $$('[data-album="' + t.AlbumId + '"], [data-id="' + t.Id + '"]', pg).forEach((x) => x.classList.add('on'));
  }
  function changed(what) { if (what !== 'time') { mini(); marks(); } }
  const s = {
    el, pg, nav,
    onShow() { if (!unsub) unsub = Audio2.on(changed); mini(); marks(); nav.collect(); },
    onHide() { clearTimeout(preT); if (unsub) { unsub(); unsub = null; } },
    // keys every Music page knows; the page's own keys first (return true to stop here)
    keys(k) {
      if (Audio2.mediaKey(k)) return true;
      if (k === 'ff') { Audio2.seek(Audio2.time + 10); return true; }
      if (k === 'rw') { Audio2.seek(Audio2.time - 10); return true; }
      if (k === 'next') { Audio2.next(); return true; }
      if (k === 'prev') { Audio2.prev(); return true; }
      const a = document.activeElement;
      if (k === 'ok' && a && a.classList.contains('mini')) { UI.push(NowPlayingScreen()); return true; }
      if (k === 'ok' && a && a.dataset.nav) { muTab(a.dataset.nav); return true; }
      if (k === 'ok' && a && a.dataset.k) { muOpen(a.dataset.k); return true; }
      if (k === 'ok' && a && a.dataset.artist) { UI.push(ArtistScreen(a.dataset.artist)); return true; }
      if (k === 'ok' && a && a.classList.contains('tmore') && s.tracks) { muSongMenu(s.tracks[+a.closest('.tr').dataset.i]); return true; }
      if (k === 'ok' && a && a.classList.contains('tr') && s.tracks) { muPlay(s.tracks, +a.dataset.i, s.from && s.from()); return true; }
      return nav.key(k);
    },
    marks, mini
  };
  return s;
}
// start songs and show Now Playing (synchronously: the TV's sound must start inside the key press)
function muPlay(tracks, start, from, opts) {
  if (!tracks || !tracks.length) return;
  Audio2.play(tracks, start, from, opts);
  if (!(UI.top() && UI.top().nowPlaying)) UI.push(NowPlayingScreen());
}

// ---- cards ----
function muAlbumCard(a) {
  return '<button class="fx cd" data-k="album:' + a.Id + '" data-album="' + a.Id + '"><span class="p" data-bg="' + esc(muCover(a.Id, 240, a.ImageTags && a.ImageTags.Primary)) + '">' + MU_EQ + '</span>' +
    '<span class="o"><span>' + esc(a.Name) + '</span></span></button>';
}
function muArtistCard(a) {
  const p = a.ImageTags && a.ImageTags.Primary ? muCover(a.Id, 240, a.ImageTags.Primary) : '';
  return '<button class="fx cd ar" data-k="artist:' + a.Id + '"><span class="p' + (p ? '" data-bg="' + esc(p) + '"' : ' ni"') + '>' + (p ? '' : icon('person')) + '</span><span class="o"><span>' + esc(a.Name) + '</span></span></button>';
}
function muMixCard(m) {
  let cells = '';
  for (let i = 0; i < 4; i++) { const id = m.covers[i] || m.covers[i % Math.max(1, m.covers.length)]; cells += '<i' + (id ? ' data-bg="' + esc(muCover(id, 120)) + '"' : '') + '></i>'; }
  return '<button class="fx cd mx" data-k="mix:' + m.key + '"><span class="p">' + cells + '<span class="mt">' + esc(m.name) + '</span></span><span class="ls">' + esc(m.sub) + '</span></button>';
}
function muRow(title, html, more) { return html ? '<section class="row"><h2>' + esc(title) + '</h2><div class="strip nr"' + (more ? ' data-more="' + more + '"' : '') + '><div class="in">' + html + '</div></div></section>' : ''; }
// a row of every album / artist: its first cards now, the rest a batch at a time as the selection nears its end
// (MuPage.select) - all of them at once (~1,500 elements) stalled the TV ~0.2 s (round 13)
const MU_MORE = {}, MU_BATCH = 24;
let muMoreN = 0;
// a grid of cards (Your Library, Browse): 5 rows of 7 to start with, 4 more rows at a time as the selection
// nears the end (MuPage growGrid) - 116 albums at once stalled the TV ~0.4 s (2026-12-11)
const MU_GRID_FIRST = 35, MU_GRID_STEP = 28;
function muGrid(cards) {
  if (cards.length <= MU_GRID_FIRST + 14) return '<div class="gd nr" data-cols="7">' + cards.join('') + '</div>';
  const k = ++muMoreN;
  MU_MORE[k] = { items: cards, n: MU_GRID_FIRST };
  return '<div class="gd nr" data-cols="7" data-more="' + k + '">' + cards.slice(0, MU_GRID_FIRST).join('') + '</div>';
}
function muLongRow(title, items, card) {
  if (items.length <= MU_BATCH * 1.5) return muRow(title, items.map(card).join(''));
  const k = ++muMoreN;
  MU_MORE[k] = { items, card, n: MU_BATCH };
  return muRow(title, items.slice(0, MU_BATCH).map(card).join(''), k);
}
function muHero(h, label) {
  return '<div class="hart' + (h.sq ? ' sq' : '') + (h.liked ? ' liked' : '') + '"' + muBg(h.art) + '>' + (h.liked ? icon('favorite') : '') + '</div><div class="hero">' + (label ? '<div class="hk2">' + label + '</div>' : '') +
    '<h1 class="ht">' + esc(h.title) + '</h1><div class="hm">' + h.meta + '</div></div>';
}
function muAlbumHero(a) {
  const aa = (a.AlbumArtists || [])[0], av = aa ? '<span class="av"' + muBg(muCover(aa.Id, 48)) + '></span>' : '';
  const bits = [esc(a.AlbumArtist || (aa && aa.Name) || ''), 'Album'];
  if (a.ChildCount) bits.push(muSongs(a.ChildCount));
  const tag = a.ImageTags && a.ImageTags.Primary;
  return { title: a.Name, meta: av + bits.filter(Boolean).join(' • '), art: muCover(a.Id, 480, tag), sq: true, tint: muTint(a.Id, tag) };
}
function muArtistHero(a) {
  const back = a.BackdropImageTags && a.BackdropImageTags.length;
  const art = back ? Api.img(a.Id, 'Backdrop', { maxWidth: 1280, tag: a.BackdropImageTags[0] }) : a.ImageTags && a.ImageTags.Primary ? Api.img(a.Id, 'Primary', { maxWidth: 1000, tag: a.ImageTags.Primary }) : '';
  const tint = back ? Api.img(a.Id, 'Backdrop', { maxWidth: 96, tag: a.BackdropImageTags[0] }) : muTint(a.Id, a.ImageTags && a.ImageTags.Primary);
  return { title: a.Name, meta: '<span class="av"' + muBg(muCover(a.Id, 48)) + '></span>Artist', art, tint };
}

// a page's data and first pictures fetched ahead (its card selected a moment): the first open of an artist
// stalled ~0.2 s on them, a second open ~0.05 s (2026-12-11)
function muPrefetch(k) {
  const img = (u) => { if (u) { const im = new Image(); im.src = u; } };
  if (k.startsWith('album:')) Music.album(k.slice(6)).then((d) => img(muAlbumHero(d.item).art), () => {});
  else if (k.startsWith('artist:')) Music.artist(k.slice(7)).then((d) => {
    const art = muArtistHero(d.item).art;
    if (art) Film.bitmap(art);
    d.albums.slice(0, 8).forEach((a) => img(muCover(a.Id, 240, a.ImageTags && a.ImageTags.Primary)));
  }, () => {});
}

// ---- Music Home ----
function MusicScreen(view, ahead) {
  if (view && view.id) Music.setLibrary(view.id);
  const s = muScreen('mhome'), { el, pg, nav } = s;
  if (ahead) el.classList.add('pre', 'hid'); // (built ahead, hidden - see MuPre)
  let data = null, heroKey = null, heroTimer = 0, lastFocus = 0, pre = 0, rest = '', restTimer = 0, restCancel = null;
  const heroes = {};
  pg.innerHTML = muTop() + '<div class="loading">' + icon('music_note') + '</div>';
  nav.collect();

  function draw(h) {
    data = h;
    h.picks.forEach((a) => { heroes['album:' + a.Id] = muAlbumHero(a); });
    const first = h.picks[0] ? heroes['album:' + h.picks[0].Id] : { title: 'Music', meta: '', art: '' };
    heroKey = h.picks[0] ? 'album:' + h.picks[0].Id : null;
    pg.innerHTML = muTop() + muHero(first) +
      '<div class="sg nr" data-cols="4">' + h.picks.map((a) => '<button class="fx sc" data-k="album:' + a.Id + '" data-album="' + a.Id + '"><span class="c">' + muImg(muCover(a.Id, 120, a.ImageTags && a.ImageTags.Primary)) + '</span>' +
        '<span class="n">' + esc(a.Name) + '</span>' + MU_EQ + '</button>').join('') + '</div>' +
      muRow('Made for you', h.mixes.map(muMixCard).join(''));
    // the rows further down (~1,500 elements with every album and artist) come a moment later: built with the
    // rest they made opening Music stutter ~0.2 s on the TV (round 13). Down before then adds them at once.
    clearTimeout(restTimer);
    rest = muRow('Jump back in', h.jump.map(muAlbumCard).join('')) +
      muRow('Recently added', h.added.map(muAlbumCard).join('')) +
      muLongRow('Albums', h.all, muAlbumCard) +
      muLongRow('Artists', h.artists, muArtistCard);
    // (built ahead: the rest goes in too, while Home is still - then opening adds nothing)
    if (el.classList.contains('pre')) restCancel = UI.whenIdle(addRest, 400); else restTimer = setTimeout(addRest, 700);
    MuPal.apply(el, first.tint);
    // each shortcut card washed with its own cover's colour
    $$('.sc', pg).forEach((c) => {
      const a = h.picks.find((x) => 'album:' + x.Id === c.dataset.k);
      if (a) MuPal.get(muTint(a.Id, a.ImageTags && a.ImageTags.Primary)).then((p) => c.style.setProperty('--sct', p.wash));
    });
    s.marks(); s.mini();
    nav.reset();
    nav.collect();
    nav.paint();
    const sc = $('.sc', pg), a = document.activeElement;
    if (!el.classList.contains('pre') && (!el.contains(a) || (a.dataset && a.dataset.nav === 'home'))) nav.selectEl(sc || $('.nv', pg));
    window.__ivf2MusicReady = performance.now();
  }
  function addRest() {
    clearTimeout(restTimer); if (restCancel) { restCancel(); restCancel = null; }
    if (!rest) return;
    if (!el.isConnected) return; // (built ahead, then thrown away)
    if (el.classList.contains('off')) { restTimer = setTimeout(addRest, 700); return; } // (hidden: nothing can be measured - later)
    pg.insertAdjacentHTML('beforeend', rest);
    rest = '';
    // built ahead: last, its pictures painted (drawn under Home) - each step once the remote is still again
    if (el.classList.contains('hid')) restCancel = UI.whenIdle(() => { restCancel = null; el.classList.remove('hid'); }, 400);
    s.marks();
    nav.collect();
    nav.paint();
  }
  function heroFor(k) {
    if (heroes[k]) return heroes[k];
    if (!data) return null;
    const [kind, id] = k.split(':');
    if (kind === 'album') { const a = data.all.find((x) => x.Id === id) || data.jump.find((x) => x.Id === id) || data.added.find((x) => x.Id === id); return a ? (heroes[k] = muAlbumHero(a)) : null; }
    if (kind === 'artist') { const a = data.artists.find((x) => x.Id === id); return a ? (heroes[k] = muArtistHero(a)) : null; }
    if (kind === 'mix') {
      const m = data.mixes.find((x) => x.key === id), c0 = m && m.covers[0];
      return m ? (heroes[k] = { title: m.name, meta: 'Mix • ' + esc(m.sub), art: muCover(c0, 480), sq: true, tint: muTint(c0) }) : null;
    }
    return null;
  }
  // the hero shows the selected card (after a moment, so quick moves don't redraw it each time)
  function showHero(k) {
    if (k === heroKey) return;
    const h = heroFor(k);
    if (!h) return;
    heroKey = k;
    const art = $('.hart', pg);
    art.className = 'hart' + (h.sq ? ' sq' : '');
    art.style.backgroundImage = h.art ? 'url("' + h.art + '")' : '';
    $('.ht', pg).textContent = h.title;
    $('.hm', pg).innerHTML = h.meta;
    MuPal.apply(el, h.tint);
  }
  el.addEventListener('focusin', (e) => {
    const c = e.target.closest && e.target.closest('[data-k]');
    clearTimeout(heroTimer); clearTimeout(pre);
    if (!c) return;
    // (while a key is held: once it stops - each change fades the whole page's colour = a full redraw every frame;
    // holding Right ran ~50 fps with 0.08-0.1 s stalls, 2026-12-11)
    const now = Date.now(), held = now - lastFocus < 300;
    lastFocus = now;
    heroTimer = setTimeout(() => showHero(c.dataset.k), held ? 350 : 120);
    if (c.dataset.k.startsWith('album:')) pre = setTimeout(() => Music.album(c.dataset.k.slice(6)).catch(() => {}), 300);
  });
  function load() {
    Music.getHome().then(draw, () => { $('.loading', pg).textContent = 'Could not load Music'; });
  }
  load();
  return Object.assign(s, {
    musicHome: true,
    first: () => $('.sc', pg) || $('.nv', pg),
    toTop() { nav.reset(); const sc = $('.sc', pg); if (sc) nav.selectEl(sc); },
    onKey(k) { if (rest && k === 'down') addRest(); return s.keys(k); },
    onClose() { clearTimeout(heroTimer); clearTimeout(pre); clearTimeout(restTimer); if (restCancel) restCancel(); Audio2.stop(); s.onHide(); UI.ahead.closed('music'); },
    discard() { clearTimeout(heroTimer); clearTimeout(pre); clearTimeout(restTimer); if (restCancel) restCancel(); el.remove(); }
  });
}
// Music Home built ahead while its tile on Home stays selected (UI.ahead) - the user too in the key: switching
// user must never open the one before's Music
const MuPre = (() => {
  const keyOf = (view) => 'music:' + Api.auth.userId + ':' + view.id;
  return {
    build: (view) => UI.ahead.build(keyOf(view), () => MusicScreen(view, true), 5 * 60000),
    take: (view) => UI.ahead.take(keyOf(view), () => MusicScreen(view))
  };
})();

