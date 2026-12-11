// A library: posters 5 across, title + year under each. The first posters are fetched while the Home tile
// is selected (Library.prefetch), so the library opens with its pictures. Posters load a little ahead of
// the scrolling and stay loaded (no emptying and reloading as they leave the screen).
// A library that is mostly Star Wars (3+ titles and 75%+ of the first page have a timeline place, as in
// IvanaFin OG sw-timeline.js) gets the "Order: Release date / Star Wars timeline" button above the posters;
// timeline order puts the in-universe year under each poster, titles without one at the end in release
// order. What each library was found to be is kept on the TV, so the button is there from the first frame.
const Library = (() => {
  const cache = {}; // library id -> { t, p: Promise(first page) }
  const keep = [];
  const PAGE = 60;
  const SWKEY = 'ivf2-sw-libs', MODEKEY = 'ivf2-sw-sort';
  const swLibs = (() => { try { return JSON.parse(localStorage.getItem(SWKEY) || '{}') || {}; } catch (e) { return {}; } })();
  function isSw(id) { return swLibs[id]; } // true / false / undefined (not known yet)
  function setSw(id, v) { if (swLibs[id] === v) return; swLibs[id] = v; try { localStorage.setItem(SWKEY, JSON.stringify(swLibs)); } catch (e) {} }
  function swCheck(items) { const n = items.filter((x) => Sw.place(x)).length; return n >= 3 && n >= items.length * 0.75; }
  const swMode = () => { try { return localStorage.getItem(MODEKEY) === 'timeline' ? 'timeline' : 'release'; } catch (e) { return 'release'; } };
  const setSwMode = (m) => { try { localStorage.setItem(MODEKEY, m); } catch (e) {} };
  // the order for a Star Wars library: release date, or the timeline (titles without a place after, by release)
  function swSort(items, mode) {
    const rel = (x) => { const t = x.PremiereDate ? Date.parse(x.PremiereDate) : NaN; return t === t ? t : Infinity; };
    const byRel = (a, b) => rel(a) - rel(b) || (a.SortName || a.Name || '').localeCompare(b.SortName || b.Name || '');
    if (mode !== 'timeline') return items.slice().sort(byRel);
    return items.slice().sort((a, b) => {
      const pa = Sw.place(a), pb = Sw.place(b);
      if (pa && pb) return pa.k - pb.k || byRel(a, b);
      if (pa) return -1;
      if (pb) return 1;
      return byRel(a, b);
    });
  }

  function query(view, start, limit) {
    const q = {
      ParentId: view.id, SortBy: 'SortName', SortOrder: 'Ascending', StartIndex: start, Limit: limit,
      Fields: 'PrimaryImageAspectRatio,ProviderIds,PremiereDate', EnableImageTypes: 'Primary', ImageTypeLimit: 1, EnableTotalRecordCount: true
    };
    if (view.type === 'movies') Object.assign(q, { Recursive: true, IncludeItemTypes: 'Movie' });
    else if (view.type === 'tvshows') Object.assign(q, { Recursive: true, IncludeItemTypes: 'Series' });
    else if (view.type === 'boxsets') Object.assign(q, { Recursive: true, IncludeItemTypes: 'BoxSet' });
    else if (view.type !== 'boxset' && view.type !== 'folder') Object.assign(q, { Recursive: true, IncludeItemTypes: 'Movie,Series,BoxSet,Video' });
    return Api.items(q);
  }
  function poster(it) {
    const tag = it.ImageTags && it.ImageTags.Primary;
    return tag ? Api.img(it.Id, 'Primary', { fillHeight: 480, fillWidth: 320, quality: 96, tag }) : '';
  }
  function first(view) {
    const c = cache[view.id];
    if (c && Date.now() - c.t < 60000) return c.p;
    // a Star Wars library: all of it at once (it is sorted here, not by the server)
    const p = query(view, 0, isSw(view.id) ? 1000 : PAGE);
    cache[view.id] = { t: Date.now(), p };
    p.catch(() => { delete cache[view.id]; });
    return p;
  }
  // Home tile selected for a moment: fetch the first posters (3 rows) now
  function prefetch(view) {
    Promise.all([first(view), isSw(view.id) ? Sw.ready() : null]).then(([r]) => {
      (isSw(view.id) ? swSort(r.Items, swMode()) : r.Items).slice(0, 15).forEach((it) => { const u = poster(it); if (u) { const im = new Image(); im.src = u; keep.push(im); } });
      while (keep.length > 45) keep.shift();
    }).catch(() => {});
  }
  return { first, query, poster, prefetch, PAGE, isSw, setSw, swCheck, swMode, setSwMode, swSort };
})();

function LibraryScreen(view, ahead) {
  const COLS = 5;
  const el = document.createElement('div');
  el.className = 'screen lib' + (ahead ? ' pre hid' : ''); // (built ahead, hidden - UI.ahead, LibPre)
  // built ahead: nothing selected (Home has the selection) and the rest of the library only once it is shown
  const shown = () => !el.classList.contains('pre');
  let unhideCancel = null;
  function drawn() { if (el.classList.contains('hid')) unhideCancel = UI.whenIdle(() => { unhideCancel = null; el.classList.remove('hid'); }, 400); }
  el.innerHTML = '<div class="scroll"><div class="move"><div class="grid"></div></div></div>';
  const scroller = $('.scroll', el), move = $('.move', el);
  let grid = $('.grid', el);
  let items = [], total = 0, loading = false, closed = false;
  let sw = false, swBtn = null, all = null, onBtn = false; // Star Wars library: the order button, every title, the user went up to it

  // pictures: set as a card comes within ~1.5 screens of view; never taken away again
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const img = en.target;
      io.unobserve(img);
      if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
    });
  }, { root: scroller, rootMargin: '1600px 0px' });

  function cardHtml(it, i) {
    const u = Library.poster(it);
    let y = it.ProductionYear || '';
    if (sw && Library.swMode() === 'timeline') { const p = Sw.place(it); y = p ? p.year || '' : 'Not in the timeline'; }
    return '<button class="card" data-i="' + i + '"><div class="poster">' + (u ? '<img decoding="async" alt="" data-src="' + esc(u) + '">' : '') + '</div>' +
      '<div class="t">' + esc(it.Name) + '</div><div class="y">' + esc(y) + '</div></button>';
  }
  function add(list) {
    const start = items.length;
    items = items.concat(list);
    grid.insertAdjacentHTML('beforeend', list.map((it, k) => cardHtml(it, start + k)).join(''));
    $$('img[data-src]', grid).forEach((im) => io.observe(im));
  }
  async function loadRest() {
    if (loading || items.length >= total || closed) return;
    loading = true;
    try {
      const r = await Library.query(view, items.length, 200);
      if (closed) return;
      add(r.Items);
    } finally { loading = false; }
    if (items.length < total) loadRest();
  }

  // keep the selected row in view: its top just under the top edge
  let y = 0, lastCol = 0;
  function place(card) {
    const top = Math.max(0, card.offsetTop - grid.firstElementChild.offsetTop);
    if (top !== y) { y = top; move.style.transform = 'translateY(' + (-y) + 'px)'; }
  }
  function select(i) {
    const c = grid.children[i];
    if (!c) return false;
    Focus.set(c); place(c);
    return true;
  }

  let filmTimer = 0;
  el.addEventListener('focusin', (e) => {
    const c = e.target.closest('.card'), it = c && items[+c.dataset.i];
    clearTimeout(filmTimer);
    if (it && it.Type === 'Movie') filmTimer = setTimeout(() => Film.prefetch(it.Id), 300);
    else if (it && it.Type === 'Series') filmTimer = setTimeout(() => Show.prefetch(it.Id), 300);
  });
  el.addEventListener('click', (e) => {
    const c = e.target.closest('.card'), it = c && items[+c.dataset.i];
    if (!it) return;
    if (it.Type === 'Movie' || it.Type === 'Video') UI.push(FilmScreen(it.Id));
    else if (it.Type === 'BoxSet') UI.push(LibraryScreen({ id: it.Id, name: it.Name, type: 'boxset' }));
    else if (it.Type === 'Series') UI.push(ShowScreen(it.Id));
  });

  // ---- Star Wars library: the order button, and the whole list drawn again in the chosen order ----
  function swBar() {
    if (swBtn) return;
    move.insertAdjacentHTML('afterbegin', '<div class="swbar"><button class="pill swsort">' + icon('sort') + '<span class="lbl"></span></button></div>');
    swBtn = $('.swsort', move);
    swLabel();
  }
  const swLabel = () => { $('.lbl', swBtn).textContent = 'Order: ' + (Library.swMode() === 'timeline' ? 'Star Wars timeline' : 'Release date'); };
  function swDraw(keepId) {
    io.disconnect();
    items = [];
    grid.innerHTML = '';
    add(Library.swSort(all, Library.swMode()));
    total = items.length;
    const at = keepId ? Math.max(0, items.findIndex((x) => x.Id === keepId)) : 0;
    if (shown() && (!onBtn || !swBtn.contains(document.activeElement) || keepId)) select(at); // (the page opens on the first poster, not the button)
  }
  async function swAll(first) {
    // every title (the first page may be only part of it)
    let list = first.Items;
    const n = first.TotalRecordCount || list.length;
    if (list.length < n) list = list.concat((await Library.query(view, list.length, 1000)).Items);
    return list;
  }
  el.addEventListener('click', (e) => {
    if (!e.target.closest('.swsort') || !all) return;
    Library.setSwMode(Library.swMode() === 'timeline' ? 'release' : 'timeline');
    swLabel();
    swDraw();
    Focus.set(swBtn);
  }, true);

  const known = Library.isSw(view.id);
  if (known) { sw = true; swBar(); }
  Promise.all([Library.first(view), Sw.ready()]).then(async ([r]) => {
    if (closed) return;
    const isSw = view.type !== 'boxset' && view.type !== 'folder' && Library.swCheck(r.Items);
    Library.setSw(view.id, isSw);
    if (isSw) {
      sw = true; swBar();
      all = await swAll(r);
      if (closed) return;
      swDraw();
      drawn();
      return;
    }
    if (known) { sw = false; $('.swbar', move).remove(); swBtn = null; } // (it was a Star Wars library before)
    total = r.TotalRecordCount || r.Items.length;
    add(r.Items);
    if (!r.Items.length) grid.outerHTML = '<div class="empty">Nothing here yet</div>';
    else if (shown() && !grid.contains(document.activeElement)) select(0);
    drawn();
    if (shown()) loadRest();
  }).catch((e) => { UI.toast('Could not load ' + view.name); console.warn(e); });

  return {
    el,
    first: () => grid.children[0] || swBtn || el,
    onKey(k) {
      if (swBtn && document.activeElement === swBtn) {
        if (k === 'down') { onBtn = false; const c = grid.children[lastCol]; if (c) select(lastCol); else select(0); }
        return k === 'up' || k === 'down' || k === 'left' || k === 'right';
      }
      const c = document.activeElement && document.activeElement.closest && document.activeElement.closest('.card');
      if (!c) return false;
      const i = +c.dataset.i, n = grid.children.length;
      if (k === 'right') { if ((i + 1) % COLS && i + 1 < n) select(i + 1); return true; }
      if (k === 'left') { if (i % COLS) select(i - 1); return true; }
      if (k === 'down') { if (i + COLS < n) select(i + COLS); else if (Math.floor(i / COLS) < Math.floor((n - 1) / COLS)) select(n - 1); return true; }
      if (k === 'up') { if (i >= COLS) select(i - COLS); else if (swBtn) { lastCol = i; onBtn = true; Focus.set(swBtn); } return true; }
      return false;
    },
    // (Back from a film: the grid kept its place while hidden, and the film's poster is selected again)
    onClose() { closed = true; io.disconnect(); if (unhideCancel) unhideCancel(); UI.ahead.closed('lib'); },
    discard() { closed = true; io.disconnect(); if (unhideCancel) unhideCancel(); el.remove(); },
    activate() { loadRest(); }
  };
}
// a library built ahead while its tile on Home stays selected (UI.ahead)
const LibPre = (() => {
  const keyOf = (view) => 'lib:' + Api.auth.userId + ':' + view.id;
  return {
    build: (view) => UI.ahead.build(keyOf(view), () => LibraryScreen(view, true), 3 * 60000),
    take: (view) => UI.ahead.take(keyOf(view), () => LibraryScreen(view))
  };
})();
