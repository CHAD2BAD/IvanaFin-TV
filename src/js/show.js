// Show page (IvanaFin OG's TV show page, 2026-11-14 layout): the show's backdrop fills the screen, darkened
// towards the bottom; logo (or name) at the top, info line, [Season N ▾] [▶ Play Next Episode] pills (no
// Season pill when there is only one season), the season's description, its episodes 4 across (16:9
// picture, "N. Title", full description, "46m ★ 8.2 Ends at 00:44"), then Cast & Crew.
// Remote: Down from the pills -> episode 1; Up from the top row of episodes -> Season (else Play Next);
// Down from the last row -> Cast & Crew. The page moves (translateY) so the selection stays on screen.
// A show's data is fetched while its poster is selected in the library (Show.prefetch), like films.
const Show = (() => {
  const cache = {}; // id -> { t, p }
  const picked = {}; // show id -> season id the user chose this run
  const keep = [];

  function load(id) {
    const c = cache[id];
    if (c && Date.now() - c.t < 15000) return c.p;
    const uid = Api.auth.userId;
    const p = Promise.all([
      Api.item(id),
      Api.get('Shows/' + id + '/Seasons', { userId: uid, Fields: 'Overview' }),
      Api.get('Shows/NextUp', { SeriesId: id, UserId: uid, Limit: 1, EnableUserData: true, DisableFirstEpisode: false }).catch(() => ({ Items: [] })),
      Api.get('Shows/' + id + '/Episodes', { userId: uid, Fields: 'Overview', EnableUserData: true })
    ]).then(([series, seasons, next, eps]) => {
      const d = { series, seasons: seasons.Items || [], episodes: eps.Items || [], nextUp: (next.Items || [])[0] || null };
      // no next episode from the server: the one after the last watched (Specials aside), else the first
      // of the season that opens - Play Next Episode is always there, as in IvanaFin OG
      if (!d.nextUp) {
        const reg = d.episodes.filter((e) => e.ParentIndexNumber !== 0);
        let last = -1;
        reg.forEach((e, i) => { if (e.UserData && e.UserData.Played) last = i; });
        d.nextUp = reg[last + 1] || null;
        if (!d.nextUp) { const sid = startSeason(d); d.nextUp = d.episodes.find((e) => e.SeasonId === sid) || null; }
      }
      // an episode left part-way, more recently than any was finished: that one, from where it stopped (the
      // server's next up only follows finished episodes - round 13 tester: Play started S1:E1 after E5 was stopped)
      const when = (e) => Date.parse((e.UserData || {}).LastPlayedDate || '') || 0;
      let part = null, done = 0;
      d.episodes.forEach((e) => {
        const u = e.UserData || {};
        if (u.Played) done = Math.max(done, when(e));
        else if (u.PlaybackPositionTicks > 0 && (!part || when(e) > when(part))) part = e;
      });
      if (part && when(part) >= done && when(part) > 0) d.nextUp = part;
      const bu = Film.bdUrl(series);
      const lu = Film.logoUrl(series); if (lu) { const im = new Image(); im.src = lu; keep.push(im); while (keep.length > 6) keep.shift(); }
      // the first episode pictures of the season that will open
      const sid = startSeason(d);
      d.episodes.filter((e) => e.SeasonId === sid).slice(0, 8).forEach((e) => { const u = epImg(e, series); if (u) { const im = new Image(); im.src = u; keep.push(im); } });
      while (keep.length > 20) keep.shift();
      return Film.withBackdrop(bu, d);
    });
    cache[id] = { t: Date.now(), p };
    p.catch(() => { if (cache[id] && cache[id].p === p) delete cache[id]; });
    return p;
  }
  function forget(id) { delete cache[id]; }

  // the season that opens: the one picked earlier this run, else the next episode's, else the first regular one
  function startSeason(d) {
    const has = (sid) => d.seasons.some((s) => s.Id === sid);
    const p = picked[d.series.Id];
    if (p && has(p)) return p;
    if (d.nextUp && has(d.nextUp.SeasonId)) return d.nextUp.SeasonId;
    const regular = d.seasons.find((s) => s.IndexNumber > 0);
    return (regular || d.seasons[0] || {}).Id;
  }
  function epImg(ep, series) {
    if (ep.ImageTags && ep.ImageTags.Primary) return Api.img(ep.Id, 'Primary', { fillWidth: 480, quality: 90, tag: ep.ImageTags.Primary });
    const t = series.BackdropImageTags && series.BackdropImageTags[0];
    return t ? Api.img(series.Id, 'Backdrop', { index: 0, fillWidth: 480, quality: 90, tag: t }) : '';
  }
  // the episodes to play one after another from ep: the rest of the show, in order (Specials left out
  // unless ep is one)
  function queueFrom(d, ep) {
    const order = d.episodes.filter((e) => (ep.ParentIndexNumber === 0) === (e.ParentIndexNumber === 0));
    const i = order.findIndex((e) => e.Id === ep.Id);
    return i >= 0 ? order.slice(i + 1) : [];
  }
  return { prefetch: load, load, forget, startSeason, epImg, queueFrom, pick: (showId, sid) => { picked[showId] = sid; } };
})();

// opts: { seasonId, episodeId } - open on that season with that episode selected (an episode from Search)
function ShowScreen(id, opts) {
  opts = opts || {};
  const el = document.createElement('div');
  el.className = 'screen show';
  el.innerHTML = '<div class="bd"><div class="img"></div></div><div class="scroll"><div class="inner"></div></div>';
  const bd = $('.bd', el), inner = $('.inner', el);
  const COLS = 4;
  let d = null, seasonId = null, closed = false, closesSeen = Player.closes(), y = 0;
  let lastEp = 0, lastStrip = 0, lastKind = 'next', swFor = null, rest = null, restTimer = 0;

  const seasonName = (s) => s.Name || (s.IndexNumber === 0 ? 'Specials' : 'Season ' + s.IndexNumber);
  const resumeTicks = (ep) => { const u = ep.UserData || {}; return u.Played ? 0 : (u.PlaybackPositionTicks || 0); };

  function quickLine(s) {
    const bits = [];
    if (s.ProductionYear) bits.push(esc(s.ProductionYear));
    if (s.OfficialRating) bits.push(esc(s.OfficialRating));
    if (s.CommunityRating) bits.push(s.CommunityRating.toFixed(1) + '<span class="star">★</span>');
    return bits.join('<span class="dot">●</span>');
  }
  function epHtml(ep, i) {
    const u = ep.UserData || {}, img = Show.epImg(ep, d.series);
    const pct = !u.Played && u.PlayedPercentage ? Math.max(2, Math.min(100, u.PlayedPercentage)) : 0;
    const meta = [];
    if (ep.RunTimeTicks) meta.push('<span>' + runtime(ep.RunTimeTicks) + '</span>');
    if (ep.CommunityRating) meta.push('<span>' + icon('star') + ep.CommunityRating.toFixed(1) + '</span>');
    if (ep.RunTimeTicks) meta.push('<span>Ends at ' + endsAt(ep.RunTimeTicks - resumeTicks(ep)) + '</span>');
    return '<button class="ep" data-i="' + i + '"><div class="pic"' + (img ? ' style="background-image:url(\'' + esc(img) + '\')"' : '') + '>' +
      (pct ? '<div class="prog"><div style="width:' + pct + '%"></div></div>' : '') + (u.Played ? '<div class="seen">' + icon('check') + '</div>' : '') + '</div>' +
      '<div class="et">' + esc((ep.IndexNumber != null ? ep.IndexNumber + '. ' : '') + (ep.Name || '')) + '</div>' +
      (ep.Overview ? '<div class="eo">' + esc(ep.Overview) + '</div>' : '') +
      (meta.length ? '<div class="em">' + meta.join('') + '</div>' : '') + '</button>';
  }
  // the button says which episode it plays ("Resume S1:E2") - it can be of another season than the one shown
  function nextLabel(e) {
    const n = e.ParentIndexNumber != null && e.IndexNumber != null ? 'S' + e.ParentIndexNumber + ':E' + e.IndexNumber : 'Episode';
    return (resumeTicks(e) ? 'Resume ' : 'Play Next ') + n;
  }
  const seasonEps = () => d.episodes.filter((e) => e.SeasonId === seasonId);

  // later: only the part on screen as the page opens (head + the first row of episodes); the other episodes,
  // Star Wars rows and Cast & Crew come 0.7 s later, or at once on Down - built in the same go they cost the TV
  // ~0.2 s more stutter as the page opened (2026-12-11; the film page does the same)
  function render(later) {
    const s = d.series, lu = Film.logoUrl(s);
    clearTimeout(restTimer); rest = null;
    inner.innerHTML = '<div class="head">' +
      (lu ? '<img class="logo" alt="" src="' + esc(lu) + '"><h1 class="title" style="display:none">' + esc(s.Name) + '</h1>' : '<h1 class="title">' + esc(s.Name) + '</h1>') +
      '<div class="quick"></div>' +
      ((d.seasons.length > 1 || d.nextUp) ? '<div class="pills">' +
        (d.seasons.length > 1 ? '<button class="pill2 season"><span class="sl"></span>' + icon('arrow_drop_down') + '</button>' : '') +
        (d.nextUp ? '<button class="pill2 next">' + icon('play_arrow') + '<span>' + nextLabel(d.nextUp) + '</span></button>' : '') + '</div>' : '') +
      '</div><p class="sov"></p><div class="eps"></div><div class="swrows"></div><div class="cast"></div>';
    const cast = ((s.People || []).length ? '<section class="row"><h3>Cast &amp; Crew</h3><div class="strip">' + castOf(s.People, 40).map((p, i) =>
        '<button class="item person" data-person="' + esc(p.Id) + '" data-pname="' + esc(p.Name) + '"><div class="face"' +
        (p.PrimaryImageTag ? ' style="background-image:url(\'' + esc(Api.img(p.Id, 'Primary', { fillWidth: 240, fillHeight: 240, quality: 90, tag: p.PrimaryImageTag })) + '\')"' : '') +
        '>' + (p.PrimaryImageTag ? '' : '<i>' + esc((p.Name || '?').charAt(0)) + '</i>') + '</div>' +
        '<div class="nm">' + esc(p.Name) + '</div><div class="rl">' + esc(p.Role || p.Type || '') + '</div></button>').join('') + '</div></section>' : '');
    const logo = $('.logo', inner);
    if (logo) logo.onerror = () => { logo.remove(); $('.title', inner).style.display = ''; };
    swFor = null;
    if (!later) { $('.cast', inner).innerHTML = cast; stripTrim($('.cast', inner), 10); drawSeason(); return; }
    rest = { cast };
    drawSeason(COLS);
    restTimer = setTimeout(addRest, 700);
  }
  function addRest() {
    clearTimeout(restTimer);
    const r = rest;
    if (!r || closed) return;
    rest = null;
    const box = $('.eps', inner), have = box.children.length;
    box.insertAdjacentHTML('beforeend', seasonEps().slice(have).map((ep, i) => epHtml(ep, have + i)).join(''));
    drawSw();
    $('.cast', inner).innerHTML = r.cast;
    stripTrim($('.cast', inner), 10);
  }
  // only: just the first episodes (render's first part - Star Wars rows wait for addRest too)
  function drawSeason(only) {
    const season = d.seasons.find((x) => x.Id === seasonId) || {};
    // Star Wars: this season's year first on the info line, its planets / characters / ships, story order
    const sw = Sw.season(seasonId, d.series), q = quickLine(d.series);
    $('.quick', inner).innerHTML = (sw && sw.year ? esc(sw.year) + (q ? '<span class="dot">●</span>' : '') : '') + q;
    const sl = $('.sl', inner); if (sl) sl.textContent = seasonName(season);
    const sov = $('.sov', inner);
    sov.textContent = season.Overview || '';
    sov.style.display = season.Overview ? '' : 'none';
    $('.eps', inner).innerHTML = (only ? seasonEps().slice(0, only) : seasonEps()).map(epHtml).join('');
    if (!only) drawSw();
  }
  function drawSw() {
    const sw = Sw.season(seasonId, d.series);
    if (swFor !== seasonId) {
      swFor = seasonId;
      $('.swrows', inner).innerHTML = sw ? Sw.rowsHtml(sw) + '<div class="swstory"></div>' : '';
      Sw.pictures($('.swrows', inner));
      if (sw) Sw.timeline().then((list) => {
        const box = $('.swstory', inner);
        if (closed || swFor !== seasonId || !box) return;
        box.innerHTML = Sw.storyHtml(Sw.seasonNeighbours(d.series.Id, sw.k, list));
      });
    }
  }

  // -- selection + page movement ----------------------------------------------------------------------
  const pills = () => $$('.pill2', inner), eps = () => $$('.ep', inner);
  const strips = () => $$('.strip', inner).map((x) => $$('.item', x)).filter((r) => r.length);
  const stripOf = (x) => strips().findIndex((r) => r.indexOf(x) >= 0);
  function offTop(x) { let t = 0; while (x && x !== inner) { t += x.offsetTop; x = x.offsetParent; } return t; }
  function moveTo(ny) {
    y = Math.max(0, Math.round(ny));
    inner.style.transform = y ? 'translateY(' + (-y) + 'px)' : '';
    el.classList.toggle('down', y > 0);
  }
  function select(x) {
    if (!x) return false;
    if (x.closest('.strip')) stripGrow(x);
    Focus.set(x);
    const H = el.clientHeight, m = H * 0.06;
    if (x.classList.contains('pill2')) { lastKind = x.classList.contains('season') ? 'season' : 'next'; moveTo(0); return true; }
    if (x.classList.contains('ep')) { lastKind = 'ep'; lastEp = eps().indexOf(x); }
    const person = !!x.closest('.strip');
    if (person) { lastKind = 'cast'; lastStrip = stripOf(x); x.parentNode.dataset.last = $$('.item', x.parentNode).indexOf(x); }
    const top = person ? offTop(x.closest('.row')) : offTop(x), bottom = offTop(x) + x.offsetHeight;
    let ny = y;
    if (bottom > ny + H - m) ny = bottom - H + m;
    if (top < ny + m) ny = top - m;
    moveTo(ny);
    if (person) {
      // the row slides only when the selection would go off the screen (then just far enough)
      const strip = x.parentNode, pad = strip.firstElementChild.offsetLeft;
      let sx = +(strip.dataset.x || 0);
      if (x.offsetLeft + x.offsetWidth - sx > strip.clientWidth - pad) sx = x.offsetLeft + x.offsetWidth - (strip.clientWidth - pad);
      if (x.offsetLeft - sx < pad) sx = x.offsetLeft - pad;
      sx = Math.max(0, sx);
      strip.dataset.x = sx;
      strip.style.transform = sx ? 'translateX(' + (-sx) + 'px)' : '';
    }
    return true;
  }
  // where the selection goes when the page opens or comes back: what was selected, else Play Next Episode
  function home() {
    const e = eps(), S = strips(), p = pills();
    if (lastKind === 'ep' && e.length) return e[Math.min(lastEp, e.length - 1)];
    if (lastKind === 'cast' && S.length) return stripItem(S[Math.min(lastStrip, S.length - 1)]);
    if (lastKind === 'season' && $('.season', inner)) return $('.season', inner);
    return $('.next', inner) || p[0] || e[0] || (S[0] && S[0][0]);
  }
  // a row's item that was selected last (else its first)
  function stripItem(r) { return r[Math.min(+(r[0].parentNode.dataset.last || 0), r.length - 1)]; }

  function key(k) {
    const a = document.activeElement, P = pills(), E = eps(), S = strips();
    const topBtn = $('.season', inner) || $('.next', inner);
    const lastRowStart = E.length ? Math.floor((E.length - 1) / COLS) * COLS : 0;
    const castItem = S[0] && stripItem(S[0]);
    let i, r, t = null;
    if ((i = P.indexOf(a)) >= 0) {
      if (k === 'left') t = P[i - 1]; else if (k === 'right') t = P[i + 1];
      else if (k === 'down') t = E[0] || castItem;
    } else if ((i = E.indexOf(a)) >= 0) {
      const col = i % COLS;
      if (k === 'left') t = col > 0 ? E[i - 1] : null;
      else if (k === 'right') t = col < COLS - 1 ? E[i + 1] : null;
      else if (k === 'up') t = i >= COLS ? E[i - COLS] : topBtn;
      else if (k === 'down') t = E[i + COLS] || (i < lastRowStart ? E[E.length - 1] : castItem);
    } else if ((r = stripOf(a)) >= 0) {
      const C = S[r];
      i = C.indexOf(a);
      if (k === 'left') t = C[i - 1]; else if (k === 'right') t = C[i + 1];
      else if (k === 'down') t = S[r + 1] && stripItem(S[r + 1]);
      else if (k === 'up') t = r > 0 ? stripItem(S[r - 1]) : E.length ? (lastEp >= lastRowStart && E[lastEp] ? E[lastEp] : E[lastRowStart]) : topBtn;
    } else t = home();
    if (t) select(t);
    return true;
  }

  // -- actions -----------------------------------------------------------------------------------------
  function playEp(ep) {
    Player.play(ep, { start: resumeTicks(ep), queue: Show.queueFrom(d, ep) });
  }
  async function press(b) {
    if (b.classList.contains('next')) return playEp(d.nextUp);
    if (b.classList.contains('season')) {
      const list = d.seasons.filter((s) => s.IndexNumber !== 0).concat(d.seasons.filter((s) => s.IndexNumber === 0)); // Specials last
      const v = await UI.choose(d.series.Name, list.map((s) => ({ label: seasonName(s), value: s.Id, on: s.Id === seasonId })));
      if (v !== undefined && v !== seasonId) { addRest(); seasonId = v; Show.pick(d.series.Id, v); lastEp = 0; drawSeason(); }
      return;
    }
    if (b.classList.contains('ep')) return playEp(seasonEps()[+b.dataset.i]);
    if (b.dataset.sw) {
      const [kind, slug] = b.dataset.sw.split(':'), sw = Sw.season(seasonId, d.series), l = Sw.list(sw, kind);
      return Sw.card(l, Math.max(0, l.findIndex((e) => e.slug === slug)), d.series.Id, (e) => select($('[data-sw="' + kind + ':' + e.slug + '"]', inner)));
    }
    if (b.dataset.go) return Sw.open(b.dataset.go, !!b.dataset.series);
    if (b.dataset.person) return UI.push(PersonScreen(b.dataset.person, b.dataset.pname));
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) press(b); });
  // remember what is selected, however it got there (comes back selected after the player / a dialog)
  el.addEventListener('focusin', (e) => {
    const x = e.target;
    if (!x.classList) return;
    if (x.classList.contains('ep')) { lastKind = 'ep'; lastEp = eps().indexOf(x); }
    else if (x.closest('.strip')) { lastKind = 'cast'; lastStrip = stripOf(x); x.parentNode.dataset.last = $$('.item', x.parentNode).indexOf(x); }
    else if (x.classList.contains('pill2')) lastKind = x.classList.contains('season') ? 'season' : 'next';
  });

  function showBackdrop() {
    const url = Film.bdUrl(d.series);
    if (!url) return;
    const e = Film.bitmap(url);
    // (app.css .show .bd::after: the same darkening, for the picture shown without a canvas)
    const draw = (bm) => Film.paint(bd, bm, Film.SHADES.show);
    if (e.bm && draw(e.bm)) { bd.style.transition = 'none'; bd.classList.add('on'); return; }
    e.p.then((bm) => {
      if (closed) return;
      if (!draw(bm)) { const im = new Image(); im.onload = () => { if (!closed) { $('.img', bd).style.backgroundImage = 'url(\'' + url + '\')'; bd.classList.add('on'); } }; im.src = url; return; }
      bd.classList.add('on');
    });
  }

  Promise.all([Show.load(id), Sw.ready()]).then(([data]) => {
    if (closed) return;
    d = data; seasonId = Show.startSeason(d);
    if (opts.seasonId && d.seasons.some((s) => s.Id === opts.seasonId)) seasonId = opts.seasonId;
    if (opts.episodeId) { const i = seasonEps().findIndex((e) => e.Id === opts.episodeId); if (i >= 0) { lastKind = 'ep'; lastEp = i; } }
    render(!(lastKind === 'ep' && lastEp >= COLS)); showBackdrop();
    if (!el.contains(document.activeElement) || document.activeElement === el) select(home());
    UI.reveal(el);
  }).catch((e) => { UI.reveal(el); UI.toast('Could not load this show'); console.warn(e); });

  return {
    el,
    fade: 'wait', // (fades in once drawn with its backdrop - UI.reveal)
    first: () => (d && home()) || el,
    onKey(k) {
      if (!d) return false;
      if (rest && k === 'down') addRest(); // (Down before the rest came)
      if (k === 'left' || k === 'right' || k === 'up' || k === 'down') return key(k);
      if (k === 'play' || k === 'playpause') {
        const a = document.activeElement;
        if (a && a.classList.contains('ep')) press(a); else if (d.nextUp) playEp(d.nextUp);
        return true;
      }
      return false;
    },
    // back from the player: progress, watched ticks and the next episode changed - fetch again, redraw in place
    onShow(back) {
      if (!back || !d || Player.closes() === closesSeen) return;
      // (an episode that ended goes straight on to the next one: the player is back on top at once)
      setTimeout(() => { if (!closed && UI.top() && UI.top().el === el) refresh(); }, 0);
    },
    onClose() { closed = true; clearTimeout(restTimer); }
  };
  function refresh() {
    closesSeen = Player.closes();
    Show.forget(id);
    Player.saved().then(() => Show.load(id)).then((nd) => {
      if (closed) return;
      const kind = lastKind, yy = y;
      d = nd;
      if (!d.seasons.some((s) => s.Id === seasonId)) seasonId = Show.startSeason(d);
      render(); lastKind = kind; moveTo(yy);
      select(home());
    }).catch(() => {});
  }
}
