// Discover (IvanaFin OG discover-page.js, TV sizes = Android's DiscoverPage): tabs Discover | Search | Request |
// Movies | TV Shows. The Discover tab: a header for the selected title (title, "year • 7.7★ • 94%🍅", 3-line
// overview, its backdrop top-right) over rows Trending / Popular Movies / Upcoming Movies / Popular TV Shows /
// Upcoming TV Shows - the selected row sits right under the header; Up / Down into a row lands on its first
// card (user 2026-11-11). Other tabs are poster grids. A title opens its page (DiscoverTitleScreen).
// Data: Seerr through Jellyfin Enhanced's proxy, as the signed-in user (no Seerr key in the app).
const DSC_IMG = 'https://image.tmdb.org/t/p/';
const DSC_TABS = ['Discover', 'Search', 'Request', 'Movies', 'TV Shows'];
const DSC_ROWS = [
  { title: 'Trending', path: 'discover/trending' },
  { title: 'Popular Movies', path: 'discover/movies', type: 'movie' },
  { title: 'Upcoming Movies', path: 'discover/movies/upcoming', type: 'movie' },
  { title: 'Popular TV Shows', path: 'discover/tv', type: 'tv' },
  { title: 'Upcoming TV Shows', path: 'discover/tv/upcoming', type: 'tv' }
];
const DSC_STATUS = { 2: 'Requested', 3: 'Processing', 4: 'Partly available', 5: 'Available' };

const Seerr = (() => {
  const ahead = {}, critics = {};
  // Enhanced keeps Seerr answers ~10 min and doesn't hear of a Cancel made through the helper: titles cancelled
  // here are remembered 15 min and their old request / download info dropped
  const cancelled = {};
  function dropCancelled(data) {
    const now = Date.now();
    Object.keys(cancelled).forEach((k) => { if (now - cancelled[k] > 900000) delete cancelled[k]; });
    if (!data || !Object.keys(cancelled).length) return data;
    const fix = (i, type) => {
      if (!i || !i.mediaInfo || !cancelled[(i.mediaType || type) + ':' + i.id]) return;
      if (i.mediaInfo.status === 4 || i.mediaInfo.status === 5) { i.mediaInfo.requests = []; i.mediaInfo.downloadStatus = []; } else delete i.mediaInfo;
    };
    fix(data, data.firstAirDate !== undefined || data.seasons ? 'tv' : 'movie');
    (data.results || []).forEach((i) => fix(i, i.firstAirDate !== undefined ? 'tv' : 'movie'));
    return data;
  }
  const get = (path, q) => Api.get('JellyfinEnhanced/jellyseerr/' + path, q).then(dropCancelled);
  const post = (path, body) => Api.post('JellyfinEnhanced/jellyseerr/' + path, null, body);
  function row(path) {
    const a = ahead[path];
    if (a && Date.now() - a.t < 60000) return a.p;
    const p = get(path, { page: 1 });
    ahead[path] = { p, t: Date.now() };
    p.catch(() => { if (ahead[path] && ahead[path].p === p) delete ahead[path]; });
    return p;
  }
  // the rows start loading when the Discover pill is selected on Home
  function prefetch() {
    DSC_ROWS.forEach((r, i) => row(r.path).then((res) => {
      if (i) return;
      const items = ((res && res.results) || []).filter((x) => x.posterPath);
      items.slice(0, 8).forEach((x) => { new Image().src = DSC_IMG + 'w342' + x.posterPath; });
      if (items[0] && items[0].backdropPath) new Image().src = DSC_IMG + 'w1280' + items[0].backdropPath;
      if (items[0]) critic(items[0]);
    }, () => {}));
  }
  const typeOf = (i, fb) => i.mediaType || fb || (i.firstAirDate || i.name ? 'tv' : 'movie');
  // the title's own TMDB number + Rotten Tomatoes critics score, once per title; done() when both answered
  function critic(item, done) {
    const type = typeOf(item), key = type + item.id;
    let c = critics[key];
    if (c) { if (done) { if (c.done) done(c); else c.waiting.push(done); } return; }
    c = critics[key] = { waiting: done ? [done] : [], left: 2 };
    const one = () => { if (--c.left > 0) return; c.done = true; c.waiting.forEach((f) => f(c)); c.waiting = []; };
    title(type, item.id).then((m) => { if (m && m.voteAverage != null) c.va = m.voteAverage; one(); }, one);
    get(type === 'movie' ? 'movie/' + item.id + '/ratingscombined' : 'tv/' + item.id + '/ratings').then((r) => {
      const rt = r && (r.rt || (r.criticsScore != null ? r : null));
      if (rt && rt.criticsScore != null) c.rt = rt.criticsScore;
      one();
    }, one);
  }
  // a title's details, kept 60 s: the header fetched them as its card was selected, so its page opens with
  // them at once (fresh = ask again, the page coming back / after a request)
  const titles = {};
  function title(type, id, fresh) {
    const k = type + ':' + id, t = titles[k];
    if (!fresh && t && Date.now() - t.t < 60000) return t.p;
    const p = get(type + '/' + id);
    titles[k] = { p, t: Date.now() };
    p.catch(() => { if (titles[k] && titles[k].p === p) delete titles[k]; });
    return p;
  }
  // the IvanaFin helper (jellyfin-web-custom/server/seerr-helper, :5056): a real Cancel (request + download)
  function helper(method, path, body) {
    let host = '';
    try { host = new URL(Api.auth.server).hostname; } catch (e) { /* */ }
    return fetch('http://' + host + ':5056' + path, {
      method, body: body ? JSON.stringify(body) : undefined,
      headers: { 'Authorization': 'MediaBrowser Token="' + Api.auth.token + '"', 'Content-Type': 'application/json' }
    }).then((r) => r.json().then((j) => { if (!r.ok) throw j; return j; }));
  }
  function markCancelled(type, id, on) { if (on) cancelled[type + ':' + id] = Date.now(); else delete cancelled[type + ':' + id]; }
  return { get, post, row, prefetch, critic, critics, typeOf, helper, markCancelled, title };
})();

// a backdrop drawn on a canvas in box (the last child, over its CSS picture div) with its fades painted in:
// h / v = [[where 0..1, opacity], ...] left to right / top to bottom, intersected like the CSS masks they replace
// (app.css .dsc .bd > div, .dtl .bd .img). A masked CSS picture cost the TV 0.2-0.4 s to draw every time one
// showed (round 13); the bitmap is decoded away from the screen (Film.bitmap). right: anchored top right, else
// centred (ay: where it sits up/down, 0..1, default the middle). shade: a top-to-bottom darkening painted on
// the picture first, [[where, black opacity], ...]. false = not drawn (use the CSS picture).
// every set of fades painted with it (each its own drawing program on the TV - Film.warm sets them all up)
const DSC_FADES = {
  hero: [[[0, 0], [0.15, 0.15], [0.32, 0.5], [0.5, 0.85], [0.65, 1]], [[0.4, 1], [1, 0]]],
  title: [[[0, 0], [0.6, 1]], [[0, 1], [1, 0]], true],
  artist: [[[0, 0], [0.5, 1]], [[0, 1], [0.45, 1], [1, 0]], false, 0.3, [[0, 0.75], [0.27, 0.35], [0.6, 0]]]
};
function dscCanvas(box, bm, h, v, right, ay, shade) {
  if (!bm || !bm.width) return false;
  try {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return false;
    let c = box.querySelector('canvas');
    if (!c) { c = document.createElement('canvas'); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; box.appendChild(c); }
    c.width = W; c.height = H;
    const x = c.getContext('2d'), s = Math.max(W / bm.width, H / bm.height), dw = bm.width * s, dh = bm.height * s;
    x.drawImage(bm, right ? W - dw : (W - dw) / 2, right ? 0 : (H - dh) * (ay == null ? 0.5 : ay), dw, dh);
    if (shade) { const g = x.createLinearGradient(0, 0, 0, H); shade.forEach((p) => g.addColorStop(p[0], 'rgba(0,0,0,' + p[1] + ')')); x.fillStyle = g; x.fillRect(0, 0, W, H); }
    x.globalCompositeOperation = 'destination-in';
    [[h, W, 0], [v, 0, H]].forEach(([st, gx, gy]) => {
      const g = x.createLinearGradient(0, 0, gx, gy);
      st.forEach((p) => g.addColorStop(p[0], 'rgba(0,0,0,' + p[1] + ')'));
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    });
    return true;
  } catch (e) { return false; }
}
function dscTitle(i) { return i.title || i.name || ''; }
function dscYear(i) { const d = i.releaseDate || i.firstAirDate || ''; return d ? d.slice(0, 4) : ''; }
function dscTomato(fresh) {
  return '<svg class="tomato" viewBox="0 0 24 24" aria-hidden="true">' + (fresh
    ? '<circle cx="12" cy="13.5" r="9" fill="#fa320a"/><path d="M8 4.5l2.5 2L12 3.5l1.5 3L16 4.5l-1 3.5H9z" fill="#00912d"/>'
    : '<path d="M12 2.5l2.2 4.8 5.3-1.6-2.4 5 4.4 3.1-5.3 1.1.6 5.4-4.8-2.6-4.8 2.6.6-5.4-5.3-1.1 4.4-3.1-2.4-5 5.3 1.6z" fill="#0ac55a"/>') + '</svg>';
}
// a poster card; items are kept in [store] by index
function dscCard(item, fb, store, status) {
  const i = store.push(Object.assign({ mediaType: Seerr.typeOf(item, fb) }, item)) - 1, y = dscYear(item);
  return '<button class="dcard" data-i="' + i + '"><div class="poster"' + (item.posterPath ? ' data-bg="' + DSC_IMG + 'w342' + item.posterPath + '"' : '') + '>' +
    (status ? '<span class="status">' + esc(status) + '</span>' : '') + '</div><div class="name">' + esc(dscTitle(item)) + '</div>' + (y ? '<div class="year">' + y + '</div>' : '') + '</button>';
}
// card pictures only when near the screen
function dscPaint(scope, limitX, limitY) {
  for (const p of $$('[data-bg]', scope)) {
    const c = p.parentNode, r = c.getBoundingClientRect();
    if (r.left > limitX || r.top > limitY) continue;
    p.style.backgroundImage = 'url("' + p.dataset.bg + '")';
    p.removeAttribute('data-bg');
  }
}
// slide a strip so card x shows (and back to the start for the first card)
function dscStrip(x) {
  const s = x.parentNode, pad = s.firstElementChild.offsetLeft, W = s.parentNode.clientWidth;
  let sx = +(s.dataset.x || 0);
  if (x.offsetLeft + x.offsetWidth - sx > W - pad) sx = x.offsetLeft + x.offsetWidth - (W - pad);
  if (x.offsetLeft - sx < pad) sx = x.offsetLeft - pad;
  sx = Math.max(0, sx);
  s.dataset.x = sx;
  s.style.transform = sx ? 'translateX(' + (-sx) + 'px)' : '';
}

function DiscoverScreen(ahead) {
  const el = document.createElement('div');
  el.className = 'screen dsc' + (ahead ? ' pre hid' : ''); // (built ahead, hidden - see DscPre)
  el.innerHTML = '<div class="bd"><div></div></div><div class="tabs">' + DSC_TABS.map((t, i) => '<button class="tab" data-tab="' + i + '">' + esc(t) + '</button>').join('') + '</div><div class="body"></div>';
  const tabs = $$('.tab', el), body = $('.body', el), bd = $('.bd', el), items = [], cache = {};
  let tab = 0, heroFor = null, heroTimer = 0, lastPick = 0, closed = false, laterCancel = null, unhideCancel = null;

  // ---- the Discover tab ----
  function buildDiscover() {
    const c = document.createElement('div');
    c.className = 'dc rowsview';
    c.innerHTML = '<div class="hero"></div><div class="rows"><div class="rin">' + DSC_ROWS.map((r) => '<section class="drow"><h3>' + esc(r.title) + '</h3><div class="sw"><div class="strip"></div></div></section>').join('') + '</div></div>';
    const secs = $$('.drow', c);
    // Only the first row is on screen at first: the others are built 0.8 s later, after the fade (or at once on
    // Down) - building all five rows (~100 cards) and their posters as the page opened stalled the TV ~0.23 s
    const t0 = Date.now(), later = [];
    let laterTimer = 0;
    function fill(ri, res) {
      if (closed) return;
      const r = DSC_ROWS[ri], list = ((res && res.results) || []).filter((x) => x.posterPath);
      $('.strip', secs[ri]).innerHTML = list.map((x) => dscCard(x, r.type, items)).join('');
      list.slice(0, 4).forEach((x) => Seerr.critic(x));
      dscPaint(secs[ri], window.innerWidth * 1.3, ri ? window.innerHeight * 1.2 : window.innerHeight);
      if (ri === 0 && list[0] && !heroFor) showHero(items[+$('.dcard', secs[0]).dataset.i]);
    }
    c._fillRest = () => {
      clearTimeout(laterTimer); laterTimer = 0;
      if (laterCancel) { laterCancel(); laterCancel = null; }
      later.splice(0).forEach((f) => f());
      // built ahead: last, its pictures painted (drawn under Home) - once the remote is still again
      if (el.classList.contains('hid')) { if (unhideCancel) unhideCancel(); unhideCancel = UI.whenIdle(() => { unhideCancel = null; el.classList.remove('hid'); }, 400); }
    };
    DSC_ROWS.forEach((r, ri) => Seerr.row(r.path).then((res) => {
      const pre = el.classList.contains('pre');
      if (!ri || (!pre && Date.now() - t0 > 800)) { fill(ri, res); return; }
      later.push(() => fill(ri, res));
      // (built ahead: the other rows once the remote is still)
      if (pre) { if (!laterCancel) laterCancel = UI.whenIdle(() => { laterCancel = null; c._fillRest(); }, 400); }
      else if (!laterTimer) laterTimer = setTimeout(c._fillRest, Math.max(0, 800 - (Date.now() - t0)));
    }, () => { $('.strip', secs[ri]).innerHTML = '<div class="msg">Couldn\'t load this row.</div>'; }));
    c._rowOf = (card) => secs.indexOf(card.closest('.drow'));
    c._place = (card) => { // the row right under the header
      const sec = card.closest('.drow');
      $('.rin', c).style.transform = 'translateY(' + (-sec.offsetTop) + 'px)';
      dscStrip(card);
      dscPaint(c, window.innerWidth * 1.3, window.innerHeight * 1.3);
    };
    c._move = (k, card) => {
      const r = secs.indexOf(card.closest('.drow')), cards = $$('.dcard', card.parentNode), i = cards.indexOf(card);
      if (k === 'left' && i > 0) return pick(cards[i - 1]);
      if (k === 'right' && i + 1 < cards.length) return pick(cards[i + 1]);
      if (k === 'up' && r === 0) return Focus.set(tabs[tab]);
      if (k === 'up' || k === 'down') {
        c._fillRest();
        let n = r + (k === 'up' ? -1 : 1);
        while (n >= 0 && n < secs.length && !$('.dcard', secs[n])) n += k === 'up' ? -1 : 1;
        if (n < 0 || n >= secs.length) return;
        const s = $('.strip', secs[n]); s.dataset.x = 0; s.style.transform = ''; // (lands on the first card, the row back at its start)
        pick($('.dcard', secs[n]));
      }
    };
    c._first = () => $('.dcard', c);
    return c;
  }
  // the header: the selected title
  function heroSub(item) {
    const bits = [], y = dscYear(item), c = Seerr.critics[item.mediaType + item.id] || {};
    if (y) bits.push(y);
    const va = c.va != null ? c.va : item.voteAverage;
    if (va) bits.push(va.toFixed(1) + '★');
    if (c.rt != null) bits.push(c.rt + '%' + dscTomato(c.rt >= 60));
    return bits.join('<span class="dot">•</span>');
  }
  function showHero(item) {
    const hero = cache[0] && $('.hero', cache[0]);
    if (!hero || !item || heroFor === item) return;
    heroFor = item;
    hero.innerHTML = '<h2>' + esc(dscTitle(item)) + '</h2><div class="sub"></div>' + (item.overview ? '<div class="ov">' + esc(item.overview) + '</div>' : '');
    const sub = $('.sub', hero);
    // the "year • 7.7★ • 94%" line waits (up to 0.8 s) for the ratings, so it appears whole
    const c = Seerr.critics[item.mediaType + item.id];
    if (!(c && c.done)) { sub.style.visibility = 'hidden'; setTimeout(() => { if (heroFor === item) sub.style.visibility = ''; }, 800); }
    sub.innerHTML = heroSub(item);
    Seerr.critic(item, () => { if (heroFor === item) { sub.innerHTML = heroSub(item); sub.style.visibility = ''; } });
    const url = item.backdropPath ? DSC_IMG + 'w1280' + item.backdropPath : '';
    if (!url) { bd.classList.remove('on'); return; }
    const e = Film.bitmap(url);
    const done = (bm) => {
      if (heroFor !== item) return;
      // (backgroundImage marks "has a picture" - line below in the tab switch; with the canvas it is "none")
      if (dscCanvas(bd, bm, ...DSC_FADES.hero)) bd.firstChild.style.backgroundImage = 'none';
      else { const cv = $('canvas', bd); if (cv) cv.remove(); bd.firstChild.style.backgroundImage = 'url("' + url + '")'; }
      bd.classList.toggle('on', tab === 0);
    };
    if (e.bm) done(e.bm); else e.p.then(done);
  }

  // ---- grids: Movies, TV Shows, Search results, your requests ----
  function gridNav(c, wrap) {
    let ty = 0;
    c._place = (card) => {
      const H = window.innerHeight, top = card.offsetTop, bottom = top + card.offsetHeight, vis = wrap.clientHeight;
      if (bottom - ty > vis - H * 0.03) ty = bottom - vis + H * 0.03;
      if (top - ty < H * 0.02) ty = Math.max(0, top - H * 0.02);
      $('.gin', c).style.transform = ty ? 'translateY(' + (-ty) + 'px)' : '';
      dscPaint(c, window.innerWidth, H * 1.6);
      if (c._near) c._near(card);
    };
    c._move = (k, card) => {
      const cards = $$('.dcard', c), i = cards.indexOf(card);
      let cols = 1;
      while (cols < cards.length && cards[cols].offsetTop === cards[0].offsetTop) cols++;
      if (k === 'left' && i % cols > 0) return pick(cards[i - 1]);
      if (k === 'right' && i % cols < cols - 1 && i + 1 < cards.length) return pick(cards[i + 1]);
      if (k === 'down' && i + cols < cards.length) return pick(cards[i + cols]);
      if (k === 'down' && Math.floor(i / cols) < Math.floor((cards.length - 1) / cols)) return pick(cards[cards.length - 1]);
      if (k === 'up') { if (i - cols >= 0) return pick(cards[i - cols]); Focus.set($('.sbox', c) || tabs[tab]); }
    };
    c._first = () => $('.dcard', c);
    c._reset = () => { ty = 0; $('.gin', c).style.transform = ''; };
  }
  function buildGrid(path, type) {
    const c = document.createElement('div');
    c.className = 'dc gridview';
    c.innerHTML = '<div class="gw"><div class="gin"><div class="grid"></div><div class="msg">Loading…</div></div></div>';
    const grid = $('.grid', c), msg = $('.msg', c), seen = {};
    let page = 0, total = 1, busy = false;
    function more() {
      if (busy || page >= total) return;
      busy = true;
      Seerr.get(path, { page: page + 1 }).then((res) => {
        page = res.page || page + 1; total = res.totalPages || page;
        const list = ((res && res.results) || []).filter((x) => x.posterPath && !seen[x.id] && (seen[x.id] = 1));
        grid.insertAdjacentHTML('beforeend', list.map((x) => dscCard(x, type, items)).join(''));
        msg.remove();
        dscPaint(c, window.innerWidth, window.innerHeight * 1.6);
        busy = false;
      }, () => { busy = false; msg.textContent = 'Couldn\'t load this.'; });
    }
    gridNav(c, $('.gw', c));
    c._near = (card) => { const cards = $$('.dcard', c); if (cards.indexOf(card) > cards.length - 15) more(); };
    more();
    return c;
  }
  function buildSearch() {
    const c = document.createElement('div');
    c.className = 'dc gridview search';
    c.innerHTML = '<div class="sbx"><div class="sbox" tabindex="0">' + icon('search') + '<input type="search" autocomplete="off" spellcheck="false" tabindex="-1" placeholder="Search for films and TV shows"></div></div>' +
      '<div class="gw"><div class="gin"><div class="grid"></div></div></div>';
    const input = $('input', c), grid = $('.grid', c);
    let timer = 0, last = '', tok = 0;
    c._run = () => {
      const q = input.value.trim();
      if (q === last) return;
      last = q;
      const t = ++tok;
      c._reset();
      if (!q) { grid.innerHTML = ''; return; }
      Seerr.get('search', { query: q, page: 1 }).then((res) => {
        if (t !== tok) return;
        const list = ((res && res.results) || []).filter((x) => (x.mediaType === 'movie' || x.mediaType === 'tv') && x.posterPath);
        grid.innerHTML = list.length ? list.map((x) => dscCard(x, null, items)).join('') : '<div class="msg">Nothing found for “' + esc(q) + '”.</div>';
        dscPaint(c, window.innerWidth, window.innerHeight * 1.6);
      }, () => { if (t === tok) grid.innerHTML = '<div class="msg">Search failed.</div>'; });
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(c._run, 400); });
    gridNav(c, $('.gw', c));
    c._input = input;
    return c;
  }
  function buildRequests() {
    const c = document.createElement('div');
    c.className = 'dc gridview';
    c.innerHTML = '<div class="gw"><div class="gin"><div class="msg">Loading your requests…</div><div class="grid"></div></div></div>';
    const grid = $('.grid', c), msg = $('.msg', c);
    gridNav(c, $('.gw', c));
    Seerr.get('request', { take: 60, skip: 0, filter: 'all', sort: 'added' }).then((res) => {
      const reqs = (res && res.results) || [];
      if (!reqs.length) { msg.textContent = 'No requests yet. Find something in Discover or Search and press Request.'; return; }
      return Promise.all(reqs.map((r) => {
        const m = r.media || {}, type = m.mediaType || r.type;
        return Seerr.get(type + '/' + m.tmdbId).then((det) => ({ item: Object.assign(det, { mediaType: type }), status: DSC_STATUS[m.status] || (r.status === 3 ? 'Declined' : 'Requested') }), () => null);
      })).then((rows) => {
        rows = rows.filter((x) => x && x.item && x.item.posterPath);
        msg.remove();
        grid.innerHTML = rows.map((x) => dscCard(x.item, x.item.mediaType, items, x.status)).join('');
        dscPaint(c, window.innerWidth, window.innerHeight * 1.6);
      });
    }, () => { msg.textContent = 'Couldn\'t load your requests.'; });
    return c;
  }
  function content(i) {
    return cache[i] || (cache[i] = i === 0 ? buildDiscover() : i === 1 ? buildSearch() : i === 2 ? buildRequests()
      : buildGrid(i === 3 ? 'discover/movies' : 'discover/tv', i === 3 ? 'movie' : 'tv'));
  }
  function selectTab(i) {
    tab = i;
    tabs.forEach((b, bi) => b.classList.toggle('sel', bi === i));
    const c = content(i);
    if (body.firstChild !== c) { body.innerHTML = ''; body.appendChild(c); }
    bd.classList.toggle('on', i === 0 && !!heroFor && !!bd.firstChild.style.backgroundImage);
  }
  function pick(card) {
    if (!card) return;
    Focus.set(card);
    const c = cache[tab];
    if (c && c._place) c._place(card);
    const it = items[+card.dataset.i];
    // the hero follows the card - but not while a key is held (each hero change cost the TV a full redraw +
    // a big canvas upload: holding Right ran ~36 fps, 2026-12-11): then once the keys stop
    const now = Date.now(), held = now - lastPick < 300;
    lastPick = now;
    if (tab === 0 && it) { clearTimeout(heroTimer); heroTimer = setTimeout(() => showHero(it), held ? 350 : 90); }
    // the titles either side: their ratings ready before you get there
    let n = card, p = card;
    for (let k = 0; k < 3; k++) {
      n = n && n.nextElementSibling; p = p && p.previousElementSibling;
      if (n && items[+n.dataset.i]) Seerr.critic(items[+n.dataset.i]);
      if (p && items[+p.dataset.i]) Seerr.critic(items[+p.dataset.i]);
    }
  }
  selectTab(0);

  return {
    el,
    first: () => tabs[0],
    onShow(back) { if (back && heroFor && tab === 0) bd.classList.add('on'); },
    onKey(k) {
      const a = document.activeElement, c = cache[tab];
      const ti = tabs.indexOf(a);
      if (ti >= 0) {
        if (k === 'left' && ti > 0) { Focus.set(tabs[ti - 1]); selectTab(ti - 1); return true; }
        if (k === 'right' && ti < tabs.length - 1) { Focus.set(tabs[ti + 1]); selectTab(ti + 1); return true; }
        if (k === 'down' || k === 'ok') { const f = (c._input && $('.sbox', c)) || c._first(); if (f) { if (f.classList.contains('dcard')) pick(f); else Focus.set(f); } return true; }
        if (k === 'up' || k === 'left' || k === 'right') return true;
        return false;
      }
      // the search box: OK brings up the TV's keyboard; its Done searches and selects the box again
      if (c._input && a === $('.sbox', c)) {
        if (k === 'ok') { c._input.focus(); return true; }
        if (k === 'down') { const f = c._first(); if (f) pick(f); return true; }
        if (k === 'up') { Focus.set(tabs[tab]); return true; }
        if (k === 'back') { Focus.set(tabs[tab]); return true; }
        return k === 'left' || k === 'right';
      }
      if (c._input && a === c._input) {
        if (k === 'ok') { c._run(); Focus.set($('.sbox', c)); return true; }
        if (k === 'down') { c._run(); const f = c._first(); Focus.set($('.sbox', c)); if (f) pick(f); return true; }
        if (k === 'up' || k === 'back') { Focus.set($('.sbox', c)); return true; }
        return false;
      }
      if (a && a.classList.contains('dcard')) {
        if (k === 'ok') { const it = items[+a.dataset.i]; if (it) UI.push(DiscoverTitleScreen(it.id, it.mediaType)); return true; }
        if (k === 'back') { Focus.set(tabs[tab]); return true; }
        if (k === 'left' || k === 'right' || k === 'up' || k === 'down') { c._move(k, a); return true; }
      }
      if (k === 'left' || k === 'right' || k === 'up' || k === 'down') { Focus.set(tabs[tab]); return true; }
      return false;
    },
    onClose() { closed = true; clearTimeout(heroTimer); if (laterCancel) laterCancel(); if (unhideCancel) unhideCancel(); UI.ahead.closed('discover'); },
    discard() { closed = true; clearTimeout(heroTimer); if (laterCancel) laterCancel(); if (unhideCancel) unhideCancel(); el.remove(); }
  };
}
// Discover built ahead while its button on Home stays selected (UI.ahead)
const DscPre = {
  build: () => UI.ahead.build('discover:' + Api.auth.userId, () => DiscoverScreen(true), 3 * 60000),
  take: () => UI.ahead.take('discover:' + Api.auth.userId, () => DiscoverScreen())
};
