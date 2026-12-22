// Music's other pages (IvanaFin OG music-page.js): the album / playlist / Liked Songs page, the artist page,
// Your Library (Albums / Artists / Playlists, 7 across, each card washed with its cover's colour), Search
// (Browse all tiles until something is typed; then Artists, Albums, Songs) and a Browse tile's page.
// The tabs on top: Home / Search / Your Library always sit on Music Home (Back from a tab goes Home).

const MU_SORTS = [
  { label: 'Recents', by: 'DateCreated,SortName', order: 'Descending' },
  { label: 'Alphabetical', by: 'SortName', order: 'Ascending' },
  { label: 'Creator', by: 'AlbumArtist,SortName', order: 'Ascending' },
  { label: 'Release date', by: 'ProductionYear,SortName', order: 'Descending' }
];
const MU_DISCOGRAPHY = [['Albums', ['album', 'compile']], ['EPs & Singles', ['ep', 'single']], ['Mixtapes & More', ['mixtape']]];
function muHuePal(h) { return { edge: 'hsl(' + h + ',45%,22%)', acc: 'hsl(' + h + ',85%,66%)', ink: '#111', tile: 'hsl(' + h + ',62%,40%)' }; }
function muSetPal(el, p) { el.style.setProperty('--mtc', p.edge); el.style.setProperty('--ma', p.acc); el.style.setProperty('--ma-ink', p.ink); }

// a song list: number (or place in the list), name, artists (+ album), length
function muTrackRows(tracks, opts) {
  opts = opts || {};
  const discs = {};
  tracks.forEach((t) => { discs[t.ParentIndexNumber || 1] = 1; });
  const multi = !opts.list && Object.keys(discs).length > 1;
  let lastDisc = null, h = '';
  tracks.forEach((t, i) => {
    const disc = t.ParentIndexNumber || 1;
    if (multi && disc !== lastDisc) { h += '<div class="disc">' + icon('album') + '<span>Disc ' + disc + '</span></div>'; lastDisc = disc; }
    const who = esc((t.Artists || []).join(', ') || t.AlbumArtist || '');
    const sub = opts.albumOnly ? esc(t.Album || '') : who + (opts.list && t.Album ? ' • ' + esc(t.Album) : '');
    h += '<div class="fx tr" tabindex="0" data-i="' + i + '" data-id="' + t.Id + '"><span class="n"><span class="num">' + (opts.list ? i + 1 : (t.IndexNumber || i + 1)) + '</span>' +
      '<span class="pl mi">play_arrow</span><span class="eq"><i></i><i></i><i></i><i></i></span></span>' +
      '<span class="nm"><span class="a">' + esc(t.Name) + '</span><span class="b">' + sub + '</span></span>' +
      '<span class="t"><span>' + muLen(t.RunTimeTicks) + '</span><button class="fx ib tmore" tabindex="-1">' + icon('more_horiz') + '</button></span></div>';
  });
  return h;
}
// a song's "..." (Right from its row)
async function muSongMenu(t) {
  if (!t) return;
  const fav = t.UserData && t.UserData.IsFavorite;
  const ar = (t.ArtistItems && t.ArtistItems[0]) || (t.AlbumArtists && t.AlbumArtists[0]);
  const opts = [{ label: 'Play next', value: 'next' }, { label: 'Add to queue', value: 'queue' },
    { label: fav ? 'Remove from Liked Songs' : 'Add to Liked Songs', value: 'fav' }, { label: 'Add to playlist…', value: 'pl' }];
  if (t.AlbumId && (UI.top() || {}).albumId !== t.AlbumId) opts.push({ label: 'Go to album', value: 'album' });
  if (ar) opts.push({ label: 'Go to artist', value: 'artist' });
  const v = await UI.choose(t.Name, opts, 0);
  if (v === 'next' || v === 'queue') { Audio2.add(t, v === 'next'); UI.toast(v === 'next' ? 'Plays next' : 'Added to the queue'); }
  else if (v === 'fav') {
    t.UserData = t.UserData || {}; t.UserData.IsFavorite = !fav;
    Music.setFav(t.Id, !fav).then(() => UI.toast(fav ? 'Removed from Liked Songs' : 'Added to Liked Songs'), () => UI.toast('Could not change Liked Songs'));
  } else if (v === 'pl') {
    const pls = await Music.libraryItems('playlists').catch(() => []);
    if (!pls.length) { UI.toast('No playlists yet'); return; }
    const p = await UI.choose('Add to playlist', pls.map((x) => ({ label: x.Name, value: x.Id })), 0);
    if (p === undefined) return;
    Api.post('Playlists/' + p + '/Items', { ids: t.Id, userId: Api.auth.userId }).then(() => UI.toast('Added to ' + pls.find((x) => x.Id === p).Name), () => UI.toast('Could not add it'));
  } else if (v === 'album') UI.push(AlbumScreen(t.AlbumId));
  else if (v === 'artist') UI.push(ArtistScreen(ar.Id));
}
// cards with the name under the picture (discography, grids)
function muDiscCard(a) {
  return '<button class="fx cd" data-k="album:' + a.Id + '" data-album="' + a.Id + '"><span class="p" data-bg="' + esc(muCover(a.Id, 240, a.ImageTags && a.ImageTags.Primary)) + '">' + MU_EQ + '</span>' +
    '<span class="ln">' + esc(a.Name) + '</span><span class="ls">' + (a.ProductionYear || '') + '</span></button>';
}
function muGridCard(a) {
  const tag = a.ImageTags && a.ImageTags.Primary;
  return '<button class="fx cd" data-k="album:' + a.Id + '" data-album="' + a.Id + '" data-tint="' + esc(muTint(a.Id, tag)) + '"><span class="p" data-bg="' + esc(muCover(a.Id, 240, tag)) + '">' + MU_EQ + '</span>' +
    '<span class="ln">' + esc(a.Name) + '</span><span class="ls">' + (a.ProductionYear ? a.ProductionYear + ' • ' : '') + esc(a.AlbumArtist || 'Album') + '</span></button>';
}
function muGridArtist(a) {
  const tag = a.ImageTags && a.ImageTags.Primary;
  return '<button class="fx cd ar" data-k="artist:' + a.Id + '"' + (tag ? ' data-tint="' + esc(muTint(a.Id, tag)) + '"' : '') + '><span class="p' + (tag ? '" data-bg="' + esc(muCover(a.Id, 240, tag)) + '"' : ' ni"') + '>' + (tag ? '' : icon('person')) + '</span>' +
    '<span class="ln">' + esc(a.Name) + '</span><span class="ls">Artist</span></button>';
}
function muGridPlaylist(a) {
  return '<button class="fx cd" data-k="playlist:' + a.Id + '" data-tint="' + esc(muTint(a.Id)) + '"><span class="p" data-bg="' + esc(muCover(a.Id, 240)) + '"></span>' +
    '<span class="ln">' + esc(a.Name) + '</span><span class="ls">Playlist' + (a.ChildCount ? ' • ' + muSongs(a.ChildCount) : '') + '</span></button>';
}
function muLikedCard(n) {
  return '<button class="fx cd" data-k="liked:"><span class="p liked">' + icon('favorite') + '</span><span class="ln">Liked Songs</span><span class="ls">Playlist • ' + muSongs(n) + '</span></button>';
}

// opening a card from any Music page
function muOpen(k) {
  const i = k.indexOf(':'), kind = k.slice(0, i), id = k.slice(i + 1);
  if (kind === 'album') return UI.push(AlbumScreen(id));
  if (kind === 'artist') return UI.push(ArtistScreen(id));
  if (kind === 'playlist') return UI.push(AlbumScreen(id, 'playlist'));
  if (kind === 'liked') return UI.push(AlbumScreen(null, 'liked'));
  if (kind === 'browse') return UI.push(MuBrowseScreen(id));
  if (kind === 'mix') {
    const h = Music.cachedHome, m = h && h.mixes.find((x) => x.key === id);
    if (!m || !m.songs || !m.songs.length) return UI.toast('This mix is still loading');
    muPlay(muShuffle(m.songs), 0, { k: 'MIX', n: m.name, id: 'mix:' + id });
  }
}
// the tabs: Search and Your Library open on top of Music Home
function muTab(which) {
  const t = UI.top();
  if (t && t.tab === which) return;
  while (UI.top() && !UI.top().musicHome) UI.pop();
  if (which === 'home') { if (UI.top()) UI.top().toTop(); return; }
  UI.push(which === 'search' ? MuSearchScreen() : MuLibraryScreen());
}
// Play on a page: pause / carry on if this list is what's playing
function muPlayOrPause(key, tracks, from) {
  if (Audio2.active && Audio2.from && Audio2.from.id === key) { Audio2.playPause(); return; }
  muPlay(tracks, 0, from);
}

// ---- album / playlist / Liked Songs ----
function AlbumScreen(id, kind) {
  kind = kind || 'album';
  const s = muScreen('malbum'), { el, pg, nav } = s, list = kind !== 'album', key = kind + ':' + (id || '');
  s.albumId = list ? null : id; // (its songs' "..." menu: no "Go to album")
  let data = null, radio = null, name = '';
  pg.innerHTML = muTop() + '<div class="loading">' + icon(list ? 'queue_music' : 'album') + '</div>';
  nav.collect();
  function draw(d) {
    data = d;
    const it = d.item, tracks = d.tracks;
    let total = 0, h;
    tracks.forEach((x) => { total += x.RunTimeTicks || 0; });
    const count = muSongs(tracks.length) + (total ? ', ' + muLong(total) : '');
    if (kind === 'liked') h = { title: 'Liked Songs', meta: '<span class="av liked"></span>Playlist • ' + count, liked: true, tint: 'liked' };
    else if (kind === 'playlist') h = { title: it.Name, meta: 'Playlist • ' + count, art: muCover(id, 480), sq: true, tint: muTint(id) };
    else {
      h = muAlbumHero(it);
      const aa = (it.AlbumArtists || [])[0], who = esc(it.AlbumArtist || (aa && aa.Name) || '');
      h.meta = (aa ? '<button class="fx arl" data-artist="' + aa.Id + '"><span class="av"' + muBg(muCover(aa.Id, 48)) + '></span>' + who + '</button>' : '') +
        [aa ? '' : who, it.ProductionYear || '', count].filter(Boolean).join(' • ').replace(/^/, aa ? '• ' : '');
    }
    name = h.title;
    const fav = it && it.UserData && it.UserData.IsFavorite;
    pg.innerHTML = muTop() + muHero(h, list ? 'Playlist' : 'Album').replace('<div class="hm">', '<div class="hm nr">') +
      '<div class="acts nr"><button class="fx bt pri" data-act="play">' + icon('play_arrow') + '<span>Play</span></button>' +
      '<button class="fx bt" data-act="shuffle">' + icon('shuffle') + '<span>Shuffle</span></button>' +
      (list ? '' : '<button class="fx bt rd" data-act="radio">' + icon('radio') + '</button>' +
        '<button class="fx bt rd fav' + (fav ? ' on' : '') + '" data-act="fav">' + icon(fav ? 'favorite' : 'favorite_border') + '</button>') + '</div>' +
      '<div class="tl nr col">' + (tracks.length ? muTrackRows(tracks, { list }) :
        '<div class="empty">' + (kind === 'liked' ? 'Songs you like will appear here. Select the heart on Now Playing.' : 'No songs') + '</div>') + '</div>' +
      (d.more.length ? muRow('More by ' + (it.AlbumArtist || ''), d.more.map(muAlbumCard).join('')) : '');
    MuPal.apply(el, h.tint);
    s.tracks = tracks;
    s.marks(); s.mini();
    nav.collect(); nav.paint();
    nav.selectEl($('.bt.pri', pg));
    if (!list) { radio = Music.radio(id); radio.then((r) => { radio = r; }); }
  }
  (list ? Music.list(id) : Music.album(id)).then(draw, () => { $('.loading', pg).textContent = 'Could not load this ' + (list ? 'playlist' : 'album'); });
  s.from = () => ({ k: list ? 'PLAYLIST' : 'ALBUM', n: name, id: key });
  function act(a, b) {
    if (a === 'play') muPlayOrPause(key, data.tracks, s.from());
    else if (a === 'shuffle') muPlay(data.tracks, Math.floor(Math.random() * data.tracks.length), s.from(), { shuffle: true });
    else if (a === 'radio') {
      if (!Array.isArray(radio) || !radio.length) { UI.toast(Array.isArray(radio) ? 'No radio for this album' : 'Radio is still loading'); return; }
      muPlay(radio, 0, { k: 'RADIO', n: name, id: 'radio:' + id });
    } else if (a === 'fav') {
      const on = !b.classList.contains('on');
      b.classList.toggle('on', on); $('.mi', b).textContent = on ? 'favorite' : 'favorite_border';
      if (data.item.UserData) data.item.UserData.IsFavorite = on;
      Music.setFav(id, on).catch(() => UI.toast('Could not change the favourite'));
    }
  }
  return Object.assign(s, {
    first: () => $('.bt.pri', pg) || $('.nv', pg),
    onKey(k) {
      const a = document.activeElement;
      if (k === 'ok' && a && data && a.dataset.act) { act(a.dataset.act, a); return true; }
      return s.keys(k);
    },
    onClose() { s.onHide(); }
  });
}

// "2 albums • 1 single": each kind counted on its own (as the discography rows split them), not every release as "albums"
function muReleases(albums) {
  const n = {};
  albums.forEach((al) => { const t = Music.albumType(al) === 'compile' ? 'album' : Music.albumType(al); n[t] = (n[t] || 0) + 1; });
  const parts = [['album', 'album', 'albums'], ['ep', 'EP', 'EPs'], ['single', 'single', 'singles'], ['mixtape', 'mixtape', 'mixtapes']]
    .filter((w) => n[w[0]]).map((w) => n[w[0]] + ' ' + (n[w[0]] === 1 ? w[1] : w[2]));
  return parts.length ? parts.join(' • ') : '0 albums';
}

// ---- artist page: Play / Shuffle / Radio, Popular (5, See more), the discography, About ----
function ArtistScreen(id) {
  const s = muScreen('martist'), { el, pg, nav } = s, key = 'artist:' + id;
  let data = null, radio = null;
  pg.innerHTML = muTop() + '<div class="loading">' + icon('person') + '</div>';
  nav.collect();
  function draw(d) {
    data = d;
    const a = d.item, h = muArtistHero(a), art = h.art;
    h.art = ''; // (painted on a canvas below)
    h.meta = h.meta.replace('Artist', muReleases(d.albums) + (d.count ? ' • ' + muSongs(d.count) : ''));
    let html = muTop() + muHero(h, 'Artist') +
      '<div class="acts nr"><button class="fx bt pri" data-act="play">' + icon('play_arrow') + '<span>Play</span></button>' +
      '<button class="fx bt" data-act="shuffle">' + icon('shuffle') + '<span>Shuffle</span></button>' +
      '<button class="fx bt" data-act="radio">' + icon('radio') + '<span>Radio</span></button></div>';
    if (d.popular.length) {
      html += '<section class="pop' + (d.popular.length > 5 ? ' cl' : '') + '"><h2>Popular</h2><div class="tl nr col">' + muTrackRows(d.popular, { list: true, albumOnly: true }) + '</div>' +
        (d.popular.length > 5 ? '<div class="nr"><button class="fx bt sm" data-act="more">' + icon('expand_more') + '<span>See more</span></button></div>' : '') + '</section>';
    }
    MU_DISCOGRAPHY.forEach((g) => { html += muRow(g[0], d.albums.filter((al) => g[1].indexOf(Music.albumType(al)) >= 0).map(muDiscCard).join('')); });
    if (a.Overview) {
      const p = a.ImageTags && a.ImageTags.Primary ? Api.img(a.Id, 'Primary', { maxWidth: 400, tag: a.ImageTags.Primary }) : '';
      html += '<section class="about nr"><h2>About</h2><button class="fx abt" data-act="about"><span class="ph"' + muBg(p) + '></span>' +
        '<span class="tx"><span class="an">' + esc(a.Name) + '</span><span class="ao">' + esc(a.Overview) + '</span><span class="rm">Read more</span></span></button></section>';
    }
    pg.innerHTML = html;
    // the picture with its fades and top shading painted on a canvas: as a CSS picture under a two-gradient mask
    // the TV stalled ~0.2 s drawing the page (2026-12-11, like Discover's backdrops - dscCanvas)
    const hart = $('.hart', pg);
    if (art && hart) {
      const e = Film.bitmap(art);
      const put = (bm) => {
        if (!hart.isConnected) return;
        if (dscCanvas(hart, bm, ...DSC_FADES.artist)) hart.classList.add('cv');
        else hart.style.backgroundImage = 'url("' + art + '")';
      };
      if (e.bm) put(e.bm); else e.p.then(put);
    }
    MuPal.apply(el, h.tint);
    s.tracks = d.popular;
    s.marks(); s.mini();
    nav.collect(); nav.paint();
    nav.selectEl($('.bt.pri', pg));
    radio = Music.radio(id); radio.then((r) => { radio = r; });
  }
  Music.artist(id).then(draw, () => { $('.loading', pg).textContent = 'Could not load this artist'; });
  s.from = () => ({ k: 'ARTIST', n: data.item.Name, id: key });
  function act(a, b) {
    if (a === 'play') muPlayOrPause(key, data.songs, s.from());
    else if (a === 'shuffle') muPlay(muShuffle(data.songs), 0, s.from());
    else if (a === 'radio') {
      if (!Array.isArray(radio) || !radio.length) { UI.toast(Array.isArray(radio) ? 'No radio for this artist' : 'Radio is still loading'); return; }
      muPlay(radio, 0, { k: 'RADIO', n: data.item.Name, id: 'radio:' + id });
    } else if (a === 'more') {
      const open = $('.pop', pg).classList.toggle('cl') === false;
      $('.mi', b).textContent = open ? 'expand_less' : 'expand_more';
      $('span:last-child', b).textContent = open ? 'Show less' : 'See more';
      nav.selectEl(b);
    } else if (a === 'about') { b.classList.toggle('open'); nav.selectEl(b); }
  }
  return Object.assign(s, {
    first: () => $('.bt.pri', pg) || $('.nv', pg),
    onKey(k) {
      const a = document.activeElement;
      if (k === 'ok' && a && data && a.dataset.act) { act(a.dataset.act, a); return true; }
      if ((k === 'down' || k === 'up') && a && a.classList.contains('abt') && a.classList.contains('open') && nav.nudge(k, a)) return true;
      return s.keys(k);
    },
    onClose() { s.onHide(); }
  });
}

// ---- Your Library ----
function MuLibraryScreen() {
  const s = muScreen('mlib'), { el, pg, nav } = s;
  let mode = store('ivf2-music-libmode') || 'albums', token = 0;
  const sortIdx = () => { const i = store('ivf2-music-sort'); return typeof i === 'number' && i >= 0 && i < MU_SORTS.length ? i : 0; };
  function head(n) {
    const noun = mode === 'playlists' ? 'playlist' : mode === 'albums' ? 'album' : 'artist';
    const chip = (m, t) => '<button class="fx chip' + (mode === m ? ' on' : '') + '" data-lib="' + m + '">' + t + '</button>';
    return '<div class="lt nr"><h1>Your Library</h1><span class="cnt">' + (n == null ? '' : n + ' ' + noun + (n === 1 ? '' : 's')) + '</span>' +
      chip('albums', 'Albums') + chip('artists', 'Artists') + chip('playlists', 'Playlists') +
      (mode === 'albums' ? '<button class="fx chip sort" data-lib="sort">' + icon('swap_vert') + esc(MU_SORTS[sortIdx()].label) + '</button>' : '') + '</div>';
  }
  async function draw(focusLib) {
    const t = ++token, sort = MU_SORTS[sortIdx()];
    pg.innerHTML = muTop() + head(null) + '<div class="loading">' + icon('library_music') + '</div>';
    nav.reset(); nav.collect();
    nav.selectEl($('[data-lib="' + (focusLib || mode) + '"]', pg));
    let items = await Music.libraryItems(mode, sort).catch(() => null);
    if (t !== token) return;
    if (!items) { $('.loading', pg).textContent = 'Could not load Your Library'; return; }
    if (mode === 'albums' && sort.label === 'Alphabetical') {
      const az = (a) => (a.Name || '').replace(/^(the|a|an)\s+/i, '').toLowerCase();
      items = items.slice().sort((x, y) => az(x).localeCompare(az(y)));
    }
    const h = mode === 'playlists' ? await Music.getHome().catch(() => null) : null;
    if (t !== token) return;
    const liked = h && h.liked ? muLikedCard(h.liked) : '';
    pg.innerHTML = muTop() + head(items.length + (liked ? 1 : 0)) + // (Liked Songs is one of the tiles)
      (mode === 'playlists' && !items.length && !liked ? '<div class="empty">No playlists yet</div>' : '') +
      muGrid((liked ? [liked] : []).concat(items.map(mode === 'albums' ? muGridCard : mode === 'playlists' ? muGridPlaylist : muGridArtist)));
    s.marks(); s.mini();
    nav.collect(); nav.paint();
    nav.selectEl($('[data-lib="' + (focusLib || mode) + '"]', pg));
  }
  async function choose(b) {
    const l = b.dataset.lib;
    if (l === 'sort') {
      const v = await UI.choose('Sort by', MU_SORTS.map((x, i) => ({ label: x.label, value: i, on: i === sortIdx() })));
      if (v === undefined) return;
      store('ivf2-music-sort', v);
      draw('sort');
      return;
    }
    if (l === mode) return;
    mode = l; store('ivf2-music-libmode', l);
    draw();
  }
  draw();
  return Object.assign(s, {
    tab: 'library',
    first: () => $('[data-lib="' + mode + '"]', pg),
    onKey(k) {
      const a = document.activeElement;
      if (k === 'ok' && a && a.dataset.lib) { choose(a); return true; }
      return s.keys(k);
    },
    onClose() { token++; s.onHide(); }
  });
}

// ---- Search ----
function muBrowseLists(h) {
  const all = h.all, L = [];
  if (h.liked) L.push({ k: 'liked', name: 'Liked Songs', hue: 262, liked: true });
  if (h.added.length) L.push({ k: 'recent', name: 'Recently added', hue: 14, items: h.added });
  const decs = {}, dhues = [158, 200, 330, 40, 280];
  all.forEach((a) => { if (a.ProductionYear) { const d = Math.floor(a.ProductionYear / 10) * 10; (decs[d] = decs[d] || []).push(a); } });
  Object.keys(decs).sort().forEach((d, i) => L.push({ k: 'd' + d, name: d + 's', hue: dhues[i % dhues.length], items: decs[d] }));
  [['album', 'Albums', 4, ['album', 'compile']], ['ep', 'EPs & Singles', 186, ['ep', 'single']], ['mix', 'Mixtapes & More', 300, ['mixtape']]].forEach((t) => {
    const it = all.filter((a) => t[3].indexOf(Music.albumType(a)) >= 0);
    if (it.length) L.push({ k: 't' + t[0], name: t[1], hue: t[2], items: it });
  });
  if (h.artists.length) L.push({ k: 'artists', name: 'Artists', hue: 96, artists: h.artists });
  return L;
}
function muBrowseAll(h) {
  const used = {};
  return '<div class="bwh">Browse all</div><div class="bwg nr" data-cols="5">' + muBrowseLists(h).map((b) => {
    let c = '', cls = 'p', pic = '';
    if (b.liked) { cls += ' liked'; c = icon('favorite'); }
    else if (b.items) {
      // each tile a different cover (the newest not shown yet, by another artist where there's a choice)
      const by = b.items.filter((a) => a.ImageTags && a.ImageTags.Primary).sort((x, y) => (y.ProductionYear || 0) - (x.ProductionYear || 0));
      const fresh = by.filter((a) => !used[a.Id] && !used[a.ImageTags.Primary]);
      const a0 = fresh.filter((a) => !used['ar:' + (a.AlbumArtist || '')])[0] || fresh[0] || by[0];
      if (a0) { used[a0.Id] = used[a0.ImageTags.Primary] = used['ar:' + (a0.AlbumArtist || '')] = 1; pic = muCover(a0.Id, 160, a0.ImageTags.Primary); }
    } else if (b.artists) { cls += ' ar'; const a = b.artists.find((x) => x.ImageTags && x.ImageTags.Primary); pic = a ? muCover(a.Id, 160, a.ImageTags.Primary) : ''; }
    return '<button class="fx bw" data-k="' + (b.liked ? 'liked:' : 'browse:' + b.k) + '" style="--bwc:' + muHuePal(b.hue).tile + '"><span>' + esc(b.name) + '</span><span class="' + cls + '"' + muBg(pic) + '>' + c + '</span></button>';
  }).join('') + '</div>';
}
function MuSearchScreen() {
  const s = muScreen('msearch'), { el, pg, nav } = s;
  pg.innerHTML = muTop() + '<div class="nr"><div class="fx sbox" tabindex="0">' + icon('search') +
    '<input type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" tabindex="-1" placeholder="What do you want to listen to?"></div></div><div class="sres"></div>';
  const box = $('.sbox', pg), input = $('input', pg), out = $('.sres', pg);
  let timer = 0, token = 0, query = null;
  muSetPal(el, muHuePal(230));
  function done(html) {
    out.innerHTML = html;
    s.marks(); s.mini();
    nav.collect(); nav.paint();
  }
  async function run() {
    const q = input.value.trim();
    if (q === query) return;
    query = q;
    const t = ++token;
    if (!q) { const h = await Music.getHome().catch(() => null); if (t === token) done(h ? muBrowseAll(h) : ''); return; }
    done('<div class="empty">Searching…</div>');
    const r = await Music.search(q).catch(() => null);
    if (t !== token) return;
    if (!r) { done('<div class="empty">Search failed</div>'); return; }
    s.tracks = r.songs;
    const html = muRow('Artists', r.artists.map(muArtistCard).join('')) + muRow('Albums', r.albums.map(muAlbumCard).join('')) +
      (r.songs.length ? '<section class="row"><h2>Songs</h2><div class="tl nr col">' + muTrackRows(r.songs, { list: true }) + '</div></section>' : '');
    done(html || '<div class="empty">No results for "' + esc(q) + '"</div>');
  }
  s.from = () => ({ k: 'SEARCH', n: query || '', id: 'search:' + query });
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 400); });
  input.addEventListener('focus', () => box.classList.add('fo'));
  input.addEventListener('blur', () => box.classList.remove('fo'));
  run();
  nav.collect();
  return Object.assign(s, {
    tab: 'search',
    first: () => box,
    onKey(k) {
      const a = document.activeElement;
      // OK on the box: type (the TV's keyboard comes up); the keyboard's Done: search now, the box selected
      if (a === box && k === 'ok') { input.focus(); return true; }
      if (a === input) {
        if (k === 'ok') { clearTimeout(timer); run(); nav.selectEl(box); return true; }
        if (k === 'up' || k === 'down') { input.blur(); nav.selectEl(box); return s.keys(k); }
        if (k === 'back') { input.blur(); nav.selectEl(box); return true; }
        return false;
      }
      return s.keys(k);
    },
    onClose() { token++; clearTimeout(timer); s.onHide(); }
  });
}
// a Browse tile's page: its albums (newest first) or artists
function MuBrowseScreen(k) {
  const s = muScreen('mbrowse'), { el, pg, nav } = s;
  pg.innerHTML = muTop() + '<div class="loading">' + icon('category') + '</div>';
  nav.collect();
  Music.getHome().then((h) => {
    const b = muBrowseLists(h).find((x) => x.k === k);
    if (!b) { $('.loading', pg).textContent = 'Nothing here'; return; }
    muSetPal(el, muHuePal(b.hue));
    const list = b.artists ? b.artists.map(muGridArtist) : b.items.slice().sort((x, y) => (y.ProductionYear || 0) - (x.ProductionYear || 0)).map(muGridCard);
    pg.innerHTML = muTop() + '<div class="bvh"><div class="k">' + (b.artists ? 'Artists' : 'Collection') + '</div><h1>' + esc(b.name) + '</h1>' +
      '<div class="k">' + list.length + (b.artists ? (list.length === 1 ? ' artist' : ' artists') : (list.length === 1 ? ' album' : ' albums')) + '</div></div>' +
      muGrid(list);
    s.marks(); s.mini();
    nav.collect(); nav.paint();
    nav.selectEl($('.gd .cd', pg));
  }, () => { $('.loading', pg).textContent = 'Could not load this'; });
  return Object.assign(s, {
    first: () => $('.gd .cd', pg) || $('.nv', pg),
    onKey(k) { return s.keys(k); },
    onClose() { s.onHide(); }
  });
}
