// A person's page (IvanaFin OG = Jellyfin's own person page on the TV, measured on the S90D 2026-12-06, px / 2 = dp):
// big photo on the left; on the right the name (centred), a favourite button, "Go to More with <name>, not in
// the library" (only with Seerr), the biography; then the rows Movies, Shows and More with <name> (Seerr
// titles that are not on the server). Remote: Up / Down between the buttons and rows, Left / Right along a row.
function PersonScreen(pid, name) {
  const el = document.createElement('div');
  el.className = 'screen pperson';
  el.innerHTML = '<div class="inner"><div class="top"><div class="photo"></div><div class="side"><h1 class="nm">' + esc(name || '') +
    '</h1><div class="btns"></div><div class="jump"></div><div class="life"></div><div class="ov"></div></div></div><div class="rows"></div></div>';
  const inner = $('.inner', el), rowsBox = $('.rows', inner);
  let person = null, rows = [], last = [], closed = false, fav = false;
  const seerrItems = [];

  function card(img, title, sub, attrs) {
    return '<button class="pc"' + attrs + '><div class="poster"' + (img ? ' style="background-image:url(\'' + esc(img) + '\')"' : '') + '></div>' +
      '<div class="t">' + esc(title) + '</div>' + (sub ? '<div class="s">' + esc(sub) + '</div>' : '') + '</button>';
  }
  function section(cls, title, cards) {
    return cards ? '<section class="row ' + cls + '"><h3>' + esc(title) + '</h3><div class="strip">' + cards + '</div></section>' : '';
  }
  const libCards = (items) => items.map((it) => card(it.ImageTags && it.ImageTags.Primary ? Api.img(it.Id, 'Primary', { maxHeight: 420, tag: it.ImageTags.Primary }) : '',
    it.Name, it.ProductionYear || '', ' data-id="' + esc(it.Id) + '" data-series="' + (it.Type === 'Series' ? 1 : '') + '"')).join('');

  function dateText(d) {
    if (!d) return '';
    const x = new Date(d);
    return isNaN(x) ? '' : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  function drawTop() {
    const p = person;
    $('.nm', inner).textContent = p.Name || name || '';
    if (p.ImageTags && p.ImageTags.Primary) $('.photo', inner).style.backgroundImage = 'url(\'' + Api.img(p.Id, 'Primary', { maxHeight: 700, tag: p.ImageTags.Primary }) + '\')';
    else $('.photo', inner).innerHTML = '<i>' + esc((p.Name || '?').split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('')) + '</i>';
    const born = dateText(p.PremiereDate), died = dateText(p.EndDate), place = (p.ProductionLocations || [])[0];
    $('.life', inner).innerHTML = [born ? 'Born: ' + esc(born) + (place ? ' · ' + esc(place) : '') : '', died ? 'Died: ' + esc(died) : ''].filter(Boolean).map((l) => '<div>' + l + '</div>').join('');
    $('.ov', inner).innerHTML = (p.Overview || '').split(/\n+/).filter(Boolean).map((t) => '<p>' + esc(t) + '</p>').join('');
    fav = !!(p.UserData && p.UserData.IsFavorite);
    $('.btns', inner).innerHTML = '<button class="rb fav" data-act="fav">' + icon('favorite_border') + '</button>';
    favIcon();
  }
  function favIcon() { const b = $('.fav', inner); if (!b) return; $('.mi', b).textContent = fav ? 'favorite' : 'favorite_border'; b.classList.toggle('on', fav); }
  async function toggleFav() {
    const was = fav; fav = !fav; favIcon();
    try { await (was ? Api.del('UserFavoriteItems/' + pid, { userId: Api.auth.userId }) : Api.post('UserFavoriteItems/' + pid, { userId: Api.auth.userId })); } catch (e) {
      try { await (was ? Api.del('Users/' + Api.auth.userId + '/FavoriteItems/' + pid) : Api.post('Users/' + Api.auth.userId + '/FavoriteItems/' + pid)); } catch (e2) { fav = was; favIcon(); UI.toast('Could not change favourites'); }
    }
  }

  function collect() {
    rows = [$$('.btns button', inner), $$('.jump button', inner)].concat($$('.strip', inner).map((s) => $$('.pc', s))).filter((r) => r.length);
    last = rows.map((r, i) => last[i] || 0);
  }
  function select(r, i) {
    const row = rows[r];
    if (!row || !row.length) return;
    i = Math.max(0, Math.min(i, row.length - 1));
    last[r] = i;
    Focus.set(row[i]);
    const sec = row[i].closest('.row');
    inner.style.transform = sec ? 'translateY(' + (-(sec.offsetTop - window.innerWidth / 960 * 30)) + 'px)' : '';
    if (sec) {
      const strip = row[i].parentNode, pad = strip.firstElementChild.offsetLeft, it = row[i];
      let x = +(strip.dataset.x || 0);
      if (it.offsetLeft + it.offsetWidth - x > strip.clientWidth - 40) x = it.offsetLeft + it.offsetWidth - (strip.clientWidth - 40);
      if (it.offsetLeft - x < pad) x = it.offsetLeft - pad;
      x = Math.max(0, x);
      strip.dataset.x = x;
      strip.style.transform = x ? 'translateX(' + (-x) + 'px)' : '';
    }
  }
  const rowOf = (x) => rows.findIndex((r) => r.indexOf(x) >= 0);

  function press(b) {
    if (b.dataset.act === 'fav') return toggleFav();
    if (b.dataset.act === 'jump') { const r = rows.findIndex((row) => row[0] && row[0].closest('.seerr')); if (r >= 0) select(r, 0); return; }
    if (b.dataset.id) return UI.push(b.dataset.series ? ShowScreen(b.dataset.id) : FilmScreen(b.dataset.id));
    if (b.dataset.i) { const it = seerrItems[+b.dataset.i]; if (it) UI.push(DiscoverTitleScreen(it.id, it.mediaType)); }
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) press(b); });

  const q = (type) => Api.items({ PersonIds: pid, IncludeItemTypes: type, Recursive: true, SortBy: 'PremiereDate,SortName', SortOrder: 'Descending', Fields: 'PrimaryImageAspectRatio', EnableUserData: false }).catch(() => ({ Items: [] }));
  Promise.all([Api.item(pid), q('Movie'), q('Series')]).then(([p, mv, sh]) => {
    if (closed) return;
    person = p;
    drawTop();
    rowsBox.innerHTML = section('movies', 'Movies', libCards(mv.Items || [])) + section('shows', 'Shows', libCards(sh.Items || []));
    collect();
    if (!el.contains(document.activeElement) || document.activeElement === el) select(0, 0);
    // More with <name>: Seerr's list of their work, without what is on the server already
    const tmdb = p.ProviderIds && (p.ProviderIds.Tmdb || p.ProviderIds.tmdb);
    if (!tmdb || typeof Seerr === 'undefined') return;
    Seerr.get('person/' + tmdb + '/combined_credits').then((r) => {
      if (closed) return;
      const seen = {};
      const list = ((r && r.cast) || []).concat((r && r.crew) || []).filter((i) => {
        const k = (i.mediaType || '') + ':' + i.id;
        // (not talk shows and the like, where they appear as themselves)
        return i.posterPath && (i.mediaType === 'movie' || i.mediaType === 'tv') && !/^(self|herself|himself|themselves)\b/i.test(i.character || '') && !(i.mediaInfo && i.mediaInfo.status === 5) && !seen[k] && (seen[k] = 1);
      }).sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, 30);
      if (!list.length) return;
      const nm = p.Name || name || '';
      rowsBox.insertAdjacentHTML('beforeend', section('seerr', 'More with ' + nm, list.map((i) => {
        const n = seerrItems.push(i) - 1, y = (i.releaseDate || i.firstAirDate || '').slice(0, 4);
        return card(DSC_IMG + 'w342' + i.posterPath, i.title || i.name || '', y, ' data-i="' + n + '"');
      }).join('')));
      $('.jump', inner).innerHTML = '<button class="pill" data-act="jump">Go to More with ' + esc(nm) + ', not in the library</button>';
      const a = document.activeElement, r0 = rowOf(a), i0 = r0 >= 0 ? rows[r0].indexOf(a) : 0;
      collect();
      const r1 = rowOf(a);
      if (r1 >= 0) last[r1] = i0;
    }, () => {});
  }).catch(() => { if (!closed) UI.toast('Could not load this person'); });

  return {
    el,
    first: () => (rows[0] && rows[0][0]) || el,
    onKey(k) {
      const a = document.activeElement, r = rowOf(a);
      if (r < 0) return false;
      const i = rows[r].indexOf(a);
      if (k === 'left') { select(r, i - 1); return true; }
      if (k === 'right') { select(r, i + 1); return true; }
      if (k === 'down') { if (r + 1 < rows.length) select(r + 1, last[r + 1]); return true; }
      if (k === 'up') { if (r > 0) select(r - 1, last[r - 1]); return true; }
      return false;
    },
    onClose() { closed = true; }
  };
}

// Cast & Crew of a film / show: one card per person, several roles joined (as IvanaFin OG: Lauren Tom x3 in Batman Beyond)
function castOf(list, max) {
  const by = {}, out = [];
  (list || []).forEach((p) => {
    const k = p.Id || p.Name;
    if (by[k]) { if (p.Role && (by[k].Role || '').split(' / ').indexOf(p.Role) < 0) by[k].Role = by[k].Role ? by[k].Role + ' / ' + p.Role : p.Role; return; }
    by[k] = Object.assign({}, p); out.push(by[k]);
  });
  return out.slice(0, max || 40);
}
