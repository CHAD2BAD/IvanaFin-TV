// Home: Search / Discover / Settings pills, then the tiles filling the screen (libraries + Games; up to 4
// tiles 2 across, more 3 across - as IvanaFin OG).
// Drawn at once from the last start's tiles (saved), then brought up to date from the server.
// Each tile shows a random picture from its library; the next one is fetched while Home is shown and
// swapped in while Home is out of sight, so tiles change between visits without loading in view.
// Which tiles, in which order - the same rules and server settings as IvanaFin OG (home-grid.js), so the two
// always match: the user's library order (OrderedViews) and hidden libraries (MyMediaExcludes); never
// changed (a new user): the biggest Movies, Shows and Music library + a mixed one named "Other". Playlists
// and Live TV are never tiles. Games: display preferences CustomPrefs ivfGames = "1". Changed in Settings.
const HomeCfg = {
  dirty: false, // Settings changed the tiles: Home reads them again when it is shown
  async load() {
    const [r, u, prefs] = await Promise.all([Api.views(), Api.user(), Api.displayPrefs().catch(() => null)]);
    const conf = u.Configuration || {}, excl = conf.MyMediaExcludes || [];
    const all = (r.Items || []).filter((v) => v.CollectionType !== 'playlists' && v.CollectionType !== 'livetv');
    const changed = (conf.OrderedViews || []).length > 0 || excl.length > 0;
    const shown = changed ? all.filter((v) => excl.indexOf(v.Id) < 0) : await HomeCfg.defaultPicks(all);
    return { all, shown, changed, conf, prefs, games: !!(prefs && prefs.CustomPrefs && prefs.CustomPrefs.ivfGames === '1') };
  },
  async defaultPicks(views) {
    const biggest = async (type) => {
      const c = views.filter((v) => (v.CollectionType || '') === type);
      if (c.length <= 1) return c[0] || null;
      const n = await Promise.all(c.map((v) => Api.items({ ParentId: v.Id, Recursive: true, Limit: 0, EnableTotalRecordCount: true }).then((x) => x.TotalRecordCount || 0, () => 0)));
      return c[n.indexOf(Math.max.apply(null, n))];
    };
    const other = views.find((v) => !v.CollectionType && (v.Name || '').trim().toLowerCase() === 'other');
    return (await Promise.all([biggest('movies'), biggest('tvshows'), biggest('music')])).concat([other]).filter(Boolean);
  }
};
const GAMES_ART = ['1808500/library_hero.jpg', '2379780/library_hero.jpg', '1086940/library_hero.jpg',
  '2807960/library_hero.jpg', '1478500/library_hero.jpg', '311210/library_hero.jpg',
  '730/library_600x900_2x.jpg', '435150/library_hero.jpg', '2483190/library_hero.jpg',
  '553850/library_hero.jpg', '976730/library_600x900_2x.jpg', '686810/library_hero.jpg',
  '274170/library_hero.jpg', '219150/library_hero.jpg', '594650/library_hero.jpg',
  '1538550/library_hero.jpg', '3405340/library_hero.jpg', '1118520/library_hero.jpg',
  '1144200/library_hero.jpg', '252950/library_hero.jpg', '2075800/library_hero.jpg',
  '2001120/library_hero.jpg', '393380/library_hero.jpg', '489830/library_hero.jpg'];

function gamesPic(not) {
  let u;
  do { u = 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + GAMES_ART[Math.floor(Math.random() * GAMES_ART.length)]; } while (u === not);
  return u;
}

// a random picture for a library tile
async function tilePicture(view) {
  const base = { ParentId: view.id, Recursive: true, SortBy: 'Random', Limit: 1, EnableUserData: false, EnableTotalRecordCount: false };
  if (view.type === 'music') {
    const r = await Api.items(Object.assign({}, base, { IncludeItemTypes: 'MusicAlbum', ImageTypes: 'Primary' }));
    const i = r.Items[0];
    return i ? Api.img(i.Id, 'Primary', { fillWidth: 600, fillHeight: 600, tag: i.ImageTags.Primary }) : null;
  }
  if (view.type === 'homevideos' || view.type === 'photos') {
    const r = await Api.items(Object.assign({}, base, { IncludeItemTypes: 'Photo', ImageTypes: 'Primary' }));
    const i = r.Items[0];
    if (i) return Api.img(i.Id, 'Primary', { fillWidth: 800, fillHeight: 600, tag: i.ImageTags.Primary });
  }
  let r = await Api.items(Object.assign({}, base, { IncludeItemTypes: 'Movie,Series', ImageTypes: 'Backdrop' }));
  if (!r.Items.length) r = await Api.items(Object.assign({}, base, { ImageTypes: 'Backdrop' }));
  const i = r.Items[0];
  return i ? Api.img(i.Id, 'Backdrop', { fillWidth: 800, tag: i.BackdropImageTags[0] }) : null;
}

function HomeScreen() {
  const el = document.createElement('div');
  el.className = 'screen home';
  el.innerHTML = '<div class="bar"><button class="pill" data-act="search">' + icon('search') + 'Search</button>' +
    '<button class="pill" data-act="discover">' + icon('explore') + 'Discover</button>' +
    '<button class="pill" data-act="sync">' + icon('groups') + 'SyncPlay</button>' +
    '<button class="pill" data-act="settings">' + icon('settings') + 'Settings</button></div><div class="grid"></div>';
  const grid = $('.grid', el);
  const SAVE_KEY = 'ivf2-home-' + Api.auth.userId; // (each user's own tiles)
  let tiles = (store(SAVE_KEY) || []).filter((t) => t.act !== 'discover'); // [{ key, name, act?, id?, type?, pic }]
  const next = {}; // key -> next picture, already downloaded
  const keep = []; // (downloaded pictures kept in memory)

  function draw() {
    const focusKey = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.key;
    const wasEmpty = !grid.children.length;
    grid.style.gridTemplateColumns = 'repeat(' + (tiles.length <= 1 ? 1 : tiles.length <= 4 ? 2 : 3) + ', minmax(0, 1fr))';
    grid.innerHTML = tiles.map((t) => '<button class="tile" data-key="' + esc(t.key) + '">' +
      '<div class="pic"' + (t.pic ? ' style="background-image:url(\'' + esc(t.pic) + '\')"' : '') + '></div>' +
      (t.pic ? '<div class="shade"></div>' : '') + '<div class="name">' + esc(t.name) + '</div></button>').join('');
    fitNames();
    markReady();
    if (focusKey) Focus.set($('.tile[data-key="' + focusKey + '"]', grid));
    // first start: nothing to select until now - the first tile, as on later starts
    else if (wasEmpty && !el.classList.contains('off') && (!el.contains(document.activeElement) || document.activeElement === $('.pill', el))) Focus.set($('.tile', grid));
  }
  // (speed measurements: when Home first shows with every tile picture loaded - window.__ivf2HomeReady, ms
  // since the app started)
  function markReady() {
    if (window.__ivf2HomeReady || !tiles.length || tiles.some((t) => !t.pic)) return;
    Promise.all(tiles.map((t) => new Promise((r) => { const im = new Image(); im.onload = im.onerror = r; im.src = t.pic; })))
      .then(() => requestAnimationFrame(() => { if (!window.__ivf2HomeReady) window.__ivf2HomeReady = Math.round(performance.now()); }));
  }
  // tile names never split a word: shrink a name until it fits (all measured first, then all set)
  function fitNames() {
    const names = $$('.name', grid);
    names.forEach((n) => { n.style.fontSize = ''; });
    const scales = names.map((n) => (n.scrollWidth > n.clientWidth + 1 ? Math.max(0.4, n.clientWidth / n.scrollWidth * 0.98) : 1));
    names.forEach((n, i) => { if (scales[i] < 1) n.style.fontSize = 'calc(var(--dp) * ' + (45 * scales[i]).toFixed(1) + ')'; });
  }

  async function refresh() {
    const cfg = await HomeCfg.load();
    const list = cfg.shown.map((v) => ({ key: v.Id, id: v.Id, name: v.Name, type: v.CollectionType || '' }));
    if (cfg.games) list.push({ key: 'games', name: 'Games', act: 'games' });
    const old = {};
    tiles.forEach((t) => { old[t.key] = t; });
    const fresh = list.map((t) => Object.assign(t, { pic: old[t.key] && old[t.key].pic }));
    const changed = JSON.stringify(fresh.map((t) => t.key + t.name)) !== JSON.stringify(tiles.map((t) => t.key + t.name));
    tiles = fresh;
    // first start: no saved pictures - fetch them now and show them
    const missing = tiles.filter((t) => !t.pic);
    await Promise.all(missing.map(async (t) => { t.pic = t.act === 'games' ? gamesPic() : t.act ? null : await tilePicture(t).catch(() => null); }));
    if (changed || missing.length) { if (!tiles.length) grid.innerHTML = ''; draw(); }
    save();
    prepareNext();
  }
  function save() { store(SAVE_KEY, tiles.map((t) => ({ key: t.key, name: t.name, act: t.act, id: t.id, type: t.type, pic: t.pic }))); }

  // the next pictures, downloaded and decoded now, shown after leaving Home
  function prepareNext() {
    tiles.forEach(async (t) => {
      if (t.act === 'discover' || next[t.key]) return;
      const u = t.act === 'games' ? gamesPic(t.pic) : await tilePicture(t).catch(() => null);
      if (!u || u === t.pic) return;
      const im = new Image();
      im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { next[t.key] = u; }); };
      im.src = u; keep.push(im);
      if (keep.length > 30) keep.shift();
    });
  }
  function swapPictures() {
    let any = false;
    tiles.forEach((t) => {
      if (!next[t.key]) return;
      t.pic = next[t.key]; delete next[t.key]; any = true;
      const p = $('.tile[data-key="' + t.key + '"] .pic', grid);
      if (p) p.style.backgroundImage = 'url(\'' + t.pic + '\')';
    });
    if (any) save();
  }

  // a library selected for a moment: its first posters are fetched now, so it opens with pictures
  let warmTimer = 0;
  function warm(t) {
    clearTimeout(warmTimer);
    if (!t || !t.id) return;
    warmTimer = setTimeout(() => (t.type === 'music' ? (Music.setLibrary(t.id), Music.prefetchHome()) : Library.prefetch(t)), 300);
  }

  function press(btn) {
    if (btn.dataset.act === 'search') return UI.push(SearchScreen());
    if (btn.dataset.act === 'settings') return UI.push(SettingsScreen());
    if (btn.dataset.act === 'sync') return SyncPlay.menu();
    if (btn.dataset.act === 'discover') return UI.push(DiscoverScreen());
    const t = tiles.find((x) => x.key === btn.dataset.key);
    if (!t) return;
    if (t.act === 'games') return openGames();
    if (t.type === 'music') return UI.push(MusicScreen(t));
    UI.push(LibraryScreen(t));
  }
  function openGames() {
    if (!Platform.launchMoonlight(() => UI.toast('Games needs the Moonlight app on this TV'))) UI.toast('Games open the Moonlight app on the TV');
  }

  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) press(b); });
  el.addEventListener('focusin', (e) => {
    if (e.target.dataset && e.target.dataset.act === 'discover') { clearTimeout(warmTimer); warmTimer = setTimeout(() => Seerr.prefetch(), 250); return; }
    const b = e.target.closest('.tile'); warm(b && tiles.find((x) => x.key === b.dataset.key)); });

  if (tiles.length) draw();
  refresh().catch((e) => { console.warn('home', e); if (!tiles.length) UI.toast('Could not reach the server'); });

  return {
    el,
    first: () => $('.tile', grid) || $('.pill', el),
    onHide() { swapPictures(); },
    onShow(back) {
      if (!back) return;
      prepareNext();
      if (HomeCfg.dirty) { HomeCfg.dirty = false; refresh().catch(() => {}); }
    }
  };
}
