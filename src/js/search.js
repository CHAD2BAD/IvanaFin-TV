// Search (IvanaFin OG's Samsung search page = Android's SearchPage): a centred 280dp search box with a round
// filter button beside it, then one row per kind of result - Movies, TV Shows, Episodes, Collections,
// People - row name (22) over 115dp posters (title 14 semi-bold, 2 lines + year 12), 16dp apart.
// The filter chooses which kinds are searched (remembered on this TV). The box is selected when Search
// opens, and the TV's keyboard comes up only when OK is pressed on it (user 2026-12-03: not just by
// selecting it - so the box itself takes the selection, the text field inside only while typing); results
// come 0.4 s after typing stops, or at once on the keyboard's Done (which selects the box again). Remote: Up/Down between the box and the rows (back to the item last selected in a row), Left/Right
// along a row. A film opens its page, a show its page, an episode its show on that episode.
const SEARCH_KINDS = [
  { type: 'Movie', title: 'Movies' },
  { type: 'Series', title: 'TV Shows' },
  { type: 'Episode', title: 'Episodes' },
  { type: 'BoxSet', title: 'Collections' },
  { type: 'Person', title: 'People' }
];
// music tags turn every song credit into a "person" ("A ft B", "A & B"): pictureless credit-list names go
const SEARCH_CREDIT = /\b(feat|ft)\b\.?|[;&,()\[\]]|\swith\s|\sx\s/i;

const SEARCH_FIRST = 10;
function SearchScreen() {
  const el = document.createElement('div');
  el.className = 'screen search';
  el.innerHTML = '<div class="top"><span class="mic"></span><div class="box" tabindex="0">' + icon('search') +
    '<input type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" tabindex="-1" placeholder="Search your library"></div>' +
    '<button class="filter">' + icon('tune') + '</button></div><div class="res"><div class="inner"></div></div>';
  const input = $('input', el), box = $('.box', el), filter = $('.filter', el), inner = $('.inner', el);
  const enabled = store('ivf2-search-kinds') || {};
  SEARCH_KINDS.forEach((k) => { if (enabled[k.type] === undefined) enabled[k.type] = true; });
  let rows = [[box, filter]], last = [0], items = [], more = [], query = null, timer = 0, token = 0, closed = false;

  function img(it, wide) {
    const t = it.ImageTags || {};
    if (it.Type === 'Person') { const tag = it.PrimaryImageTag || t.Primary; return tag ? Api.img(it.Id, 'Primary', { fillWidth: 240, fillHeight: 240, quality: 90, tag }) : ''; }
    if (wide && t.Primary) return Api.img(it.Id, 'Primary', { maxWidth: 480, tag: t.Primary });
    if (t.Primary) return Api.img(it.Id, 'Primary', { maxHeight: 380, tag: t.Primary });
    if (it.SeriesPrimaryImageTag) return Api.img(it.SeriesId, 'Primary', { maxHeight: 380, tag: it.SeriesPrimaryImageTag });
    return '';
  }
  function sub(it) {
    if (it.Type === 'Series') return it.ProductionYear ? it.ProductionYear + (it.EndDate ? ' - ' + it.EndDate.slice(0, 4) : it.Status === 'Continuing' ? ' - Present' : '') : '';
    if (it.Type === 'Episode') return (it.SeriesName || '') + (it.ParentIndexNumber != null ? ' · S' + it.ParentIndexNumber + ':E' + (it.IndexNumber || '') : '');
    if (it.Type === 'Person') return '';
    return it.ProductionYear ? String(it.ProductionYear) : '';
  }
  function card(it) {
    const wide = it.Type === 'Episode', pic = img(it, wide), i = items.push(it) - 1;
    return '<button class="card2' + (wide ? ' wide' : '') + (it.Type === 'Person' ? ' person' : '') + '" data-i="' + i + '">' +
      '<div class="pic"' + (pic ? ' style="background-image:url(\'' + esc(pic) + '\')"' : '') + '>' +
      (!pic && it.Type === 'Person' ? '<i>' + esc((it.Name || '?').charAt(0)) + '</i>' : '') + '</div>' + // (no photo: the first letter, as the film page's cast)
      '<div class="t">' + esc(it.Name) + '</div><div class="s">' + esc(sub(it)) + '</div></button>';
  }

  async function run() {
    const q = input.value.trim();
    if (q === query) return;
    query = q;
    const t = ++token;
    if (!q) { draw(''); return; }
    const kinds = SEARCH_KINDS.filter((k) => enabled[k.type]);
    if (!kinds.length) { draw('<div class="msg">Nothing is chosen in the filter (the button beside the box)</div>'); return; }
    draw('<div class="msg">Searching…</div>');
    const uid = Api.auth.userId;
    const res = await Promise.all(kinds.map((k) => (k.type === 'Person'
      ? Api.get('Persons', { searchTerm: q, userId: uid, limit: 50, fields: 'PrimaryImageAspectRatio' })
      : Api.items({ searchTerm: q, IncludeItemTypes: k.type, Recursive: true, Limit: 50, Fields: 'PrimaryImageAspectRatio,ProductionYear', EnableTotalRecordCount: false })
    ).then((r) => ({ k, items: (r && r.Items) || [] }), () => ({ k, items: [] }))));
    if (t !== token || closed) return;
    res.forEach((r) => {
      if (r.k.type === 'Person') r.items = r.items.filter((p) => p.PrimaryImageTag || (p.ImageTags && p.ImageTags.Primary) || !SEARCH_CREDIT.test(p.Name || ''));
      // one card per film / show: an IMAX or other copy is its own item
      const seen = {};
      r.items = r.items.filter((it) => { if (it.Type !== 'Movie' && it.Type !== 'Series') return true; const key = (it.Name || '').toLowerCase() + '|' + (it.ProductionYear || ''); if (seen[key]) return false; seen[key] = 1; return true; });
    });
    items = [];
    const found = res.filter((r) => r.items.length);
    // 10 cards a row to start with (7 fit on the screen), more as the selection nears the end of a row: all
    // of them at once (up to 250) stalled the TV ~0.3-0.5 s as the results came (2026-12-11)
    const pend = found.map((r) => r.items.slice(SEARCH_FIRST));
    draw(found.length ? found.map((r) => '<section class="row"><h3>' + esc(r.k.title) + '</h3><div class="strip">' + r.items.slice(0, SEARCH_FIRST).map(card).join('') + '</div></section>').join('')
      : '<div class="msg">No results' + (kinds.length < SEARCH_KINDS.length ? ' - some kinds are turned off in the filter (the button beside the box)' : '') + '</div>');
    more = [[]].concat(pend);
  }
  function draw(html) {
    inner.innerHTML = html;
    inner.style.transform = '';
    rows = [[box, filter]].concat($$('.strip', inner).map((s) => $$('.card2', s)));
    last = rows.map(() => 0);
    more = [];
  }

  function select(r, i) {
    let row = rows[r];
    if (!row || !row.length) return false;
    i = Math.max(0, Math.min(i, row.length - 1));
    if (more[r] && more[r].length && i >= row.length - 3) {
      row[0].parentNode.insertAdjacentHTML('beforeend', more[r].splice(0, 12).map(card).join(''));
      row = rows[r] = $$('.card2', row[0].parentNode);
    }
    last[r] = i;
    const x = row[i];
    if (document.activeElement === input) input.blur(); // (closes the TV's keyboard)
    Focus.set(x);
    if (r === 0) { inner.style.transform = ''; return true; }
    // the page moves so the row sits at the top of the results; the row slides only as far as needed
    const sec = x.closest('.row');
    inner.style.transform = 'translateY(' + (-(sec.offsetTop - $$('.row', inner)[0].offsetTop)) + 'px)';
    const strip = x.parentNode, pad = strip.firstElementChild.offsetLeft;
    let sx = +(strip.dataset.x || 0);
    if (x.offsetLeft + x.offsetWidth - sx > strip.clientWidth - pad / 2) sx = x.offsetLeft + x.offsetWidth - (strip.clientWidth - pad / 2);
    if (x.offsetLeft - sx < pad) sx = x.offsetLeft - pad;
    sx = Math.max(0, sx);
    strip.dataset.x = sx;
    strip.style.transform = sx ? 'translateX(' + (-sx) + 'px)' : '';
    return true;
  }
  const rowOf = (x) => rows.findIndex((r) => r.indexOf(x === input ? box : x) >= 0);

  async function openFilter() {
    let at = 0;
    for (;;) {
      const v = await UI.choose('Search for', SEARCH_KINDS.map((k) => ({ label: k.title, value: k.type, on: enabled[k.type] })), at);
      if (v === undefined) break;
      enabled[v] = !enabled[v];
      store('ivf2-search-kinds', enabled);
      at = SEARCH_KINDS.findIndex((k) => k.type === v);
    }
    query = null; // search again with the new kinds
    run();
  }

  function open(it) {
    if (it.Type === 'Movie' || it.Type === 'Video') return UI.push(FilmScreen(it.Id));
    if (it.Type === 'Series') return UI.push(ShowScreen(it.Id));
    if (it.Type === 'Episode') return UI.push(ShowScreen(it.SeriesId, { seasonId: it.SeasonId, episodeId: it.Id }));
    if (it.Type === 'BoxSet') return UI.push(LibraryScreen({ id: it.Id, name: it.Name, type: 'boxset' }));
    if (it.Type === 'Person') return UI.push(PersonScreen(it.Id, it.Name));
  }

  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 400); });
  el.addEventListener('click', (e) => {
    if (e.target === box) { input.focus(); return; } // (a mouse click on the box)
    if (e.target.closest('.filter')) return openFilter();
    const c = e.target.closest('.card2');
    if (c) open(items[+c.dataset.i]);
  });
  // films and shows start loading while selected, as in the library
  let pre = 0;
  el.addEventListener('focusin', (e) => {
    const c = e.target.closest && e.target.closest('.card2'), it = c && items[+c.dataset.i];
    clearTimeout(pre);
    if (it && it.Type === 'Movie') pre = setTimeout(() => Film.prefetch(it.Id), 300);
    else if (it && it.Type === 'Series') pre = setTimeout(() => Show.prefetch(it.Id), 300);
  });

  return {
    el,
    first: () => box,
    onKey(k, e) {
      const a = document.activeElement, r = rowOf(a);
      // OK on the box: start typing (focusing the text field brings up the TV's keyboard)
      if (a === box && k === 'ok') { input.focus(); return true; }
      // the keyboard's Done (65376), or Enter on a computer: search now, the box selected again
      if (a === input && k === 'ok') { clearTimeout(timer); run(); Focus.set(box); return true; }
      if (r < 0) { if (k === 'up' || k === 'down' || k === 'left' || k === 'right') { select(0, 0); return true; } return false; }
      const i = rows[r].indexOf(a === input ? box : a);
      if (k === 'left') { select(r, i - 1); return true; }
      if (k === 'right') { select(r, i + 1); return true; }
      if (k === 'down') { if (r + 1 < rows.length) select(r + 1, last[r + 1]); return true; }
      if (k === 'up') { if (r > 0) select(r - 1, r - 1 === 0 ? 0 : last[r - 1]); return true; }
      return false;
    },
    onClose() { closed = true; clearTimeout(timer); clearTimeout(pre); }
  };
}
