// Now Playing (IvanaFin OG music-page.js): the cover's colours drifting behind, "Playing from", a big cover,
// title, artist (opens the artist page), the progress bar (hold Left / Right: skips faster the longer it's
// held; the song moves when you let go), Like, shuffle / previous / play / next / repeat, Lyrics.
// Below: Up next (OK plays a song; move it up / down or remove it) and About the artist.
// Lyrics (user 2026-11-13): in the space on the right, the line being sung bright; they stay on for the
// next songs. Screensaver: 60 s without a key, the controls fade and the cover drifts round the screen;
// the first key only wakes it.
let npLyricsOn = !!store('ivf2-np-lyrics');

function NowPlayingScreen() {
  const el = document.createElement('div');
  el.className = 'screen mu np';
  function b(act, ic, cls) { return '<button class="fx ic' + (cls ? ' ' + cls : '') + '" data-np="' + act + '">' + icon(ic) + '</button>'; }
  el.innerHTML = '<div class="npbg"><div class="tiny"></div><canvas class="bl b1" width="128" height="128"></canvas><canvas class="bl b2" width="128" height="128"></canvas></div><div class="nps"><div class="npin">' +
    '<div class="npt"><span class="lg">' + icon('album') + '</span><div><div class="k"></div><div class="al"></div></div></div>' +
    '<div class="npli"><div class="lli"></div></div>' +
    '<div class="npm"><span class="c"></span><div class="tx"><div class="n"></div><button class="fx a" data-np="artist"></button></div></div>' +
    '<div class="npp"><button class="fx npbar" data-np="seek"><i><b></b></i><span class="bub"></span></button><div class="nptm"><span class="t0">-:--</span><span class="t1">-:--</span></div></div>' +
    '<div class="npc">' + b('fav', 'favorite_border', 'hf') + '<div class="pill">' + b('shuffle', 'shuffle') + b('prev', 'skip_previous') +
    b('pp', 'play_arrow', 'big') + b('next', 'skip_next') + b('repeat', 'repeat') + '</div>' + b('lyrics', 'mic', 'lyb') + '</div>' +
    '<section class="npq"><h2>Up next</h2><div class="ql"></div></section>' +
    '<section class="npab"><h2>About the artist</h2><button class="fx abc" data-np="about"><div class="tx"><div class="an"></div><div class="ao"></div></div></button></section>' +
    '</div></div>' +
    '<div class="npss"><span class="c"></span><div class="tx"><div class="n"></div><div class="a"></div><i><b></b></i><div class="tm"></div></div></div>';
  const nps = $('.nps', el), bar = $('.npbar', el), fill = $('.npbar b', el), pp = () => $('[data-np="pp"]', el);
  let unsub = null, shownId = null, artistId = null, ty = 0, lastKey = Date.now(), ssTimer = 0, scrub = null, scrubT = 0;
  let lyr = { id: null, lines: [], synced: false, cur: -2 };
  el.classList.toggle('lyi', npLyricsOn);

  // a soft round glow behind the page: painted small (128: by the processor, no first-time graphics set-up), the TV stretches it (as a CSS gradient each one was
  // drawn 1600 px wide as the page opened, again when the cover's colours came: ~0.1 s, 2026-12-12)
  function glow(c, colour) {
    if (c.colour === colour) return;
    c.colour = colour;
    const x = c.getContext('2d'), r = c.width / 2, g = x.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalCompositeOperation = 'copy'; x.fillStyle = colour; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
  }

  // ---- the song ----
  function track() {
    const t = Audio2.track;
    if (!t) return;
    const f = Audio2.from;
    $('.npt .k', el).textContent = f && f.k ? 'PLAYING FROM ' + f.k : 'NOW PLAYING';
    $('.npt .al', el).textContent = (f && f.n) || t.Album || '';
    const who = (t.Artists || []).join(', ') || t.AlbumArtist || '';
    $('.npm .n', el).textContent = $('.npss .n', el).textContent = t.Name || '';
    $('.npm .a', el).textContent = $('.npss .a', el).textContent = who;
    const fav = t.UserData && t.UserData.IsFavorite, hf = $('[data-np="fav"]', el);
    hf.classList.toggle('on', !!fav); $('.mi', hf).textContent = fav ? 'favorite' : 'favorite_border';
    if (npLyricsOn) loadLyrics();
    if (shownId === t.AlbumId) return;
    shownId = t.AlbumId;
    const c = 'url("' + muCover(t.AlbumId, 480) + '")';
    $('.npm .c', el).style.backgroundImage = $('.npss .c', el).style.backgroundImage = c;
    $('.tiny', el).style.backgroundImage = 'url("' + Api.img(t.AlbumId, 'Primary', { maxWidth: 64 }) + '")';
    MuPal.get(muTint(t.AlbumId)).then((p) => {
      glow($('.b1', el), p.acc); glow($('.b2', el), p.wash);
      el.style.setProperty('--npe', p.edge);
      el.style.setProperty('--ma', p.acc); el.style.setProperty('--ma-ink', p.ink);
    });
    const aid = (t.ArtistItems && t.ArtistItems[0] && t.ArtistItems[0].Id) || (t.AlbumArtists && t.AlbumArtists[0] && t.AlbumArtists[0].Id);
    if (aid !== artistId) {
      artistId = aid;
      const sec = $('.npab', el);
      sec.style.display = 'none';
      if (aid) Api.item(aid).then((a) => {
        if (artistId !== aid) return;
        sec.style.display = '';
        const back = a.BackdropImageTags && a.BackdropImageTags.length;
        $('.abc', el).style.backgroundImage = 'url("' + (back ? Api.img(a.Id, 'Backdrop', { maxWidth: 900, tag: a.BackdropImageTags[0] }) : muCover(a.Id, 600)) + '")';
        $('.abc .an', el).textContent = a.Name || '';
        $('.abc .ao', el).textContent = a.Overview || '';
      }, () => {});
    }
  }
  function state() {
    $('.mi', pp()).textContent = Audio2.paused ? 'play_arrow' : 'pause';
    $('[data-np="shuffle"]', el).classList.toggle('act', Audio2.shuffle);
    const r = $('[data-np="repeat"]', el);
    r.classList.toggle('act', Audio2.repeat !== 'off');
    $('.mi', r).textContent = Audio2.repeat === 'one' ? 'repeat_one' : 'repeat';
    $('[data-np="lyrics"]', el).classList.toggle('act', npLyricsOn);
  }
  function time() {
    const d = Audio2.duration(), t = scrub ? scrub.to : Audio2.time, f = d ? Math.min(1, t / d) : 0;
    fill.style.transform = 'scaleX(' + f + ')';
    $('.npss i b', el).style.transform = 'scaleX(' + f + ')';
    $('.t0', el).textContent = muLen(t * 1e7);
    $('.t1', el).textContent = d ? muLen(d * 1e7) : '-:--';
    $('.npss .tm', el).textContent = muLen(t * 1e7) + ' / ' + (d ? muLen(d * 1e7) : '-:--');
    if (npLyricsOn) lyricsAt(Audio2.time);
  }

  // ---- Up next ----
  function queue() {
    const sec = $('.npq', el), list = Audio2.upNext.slice(0, 20), shuf = Audio2.shuffle;
    const a = document.activeElement, had = sec.contains(a) ? [+a.closest('.qr').dataset.n, $$('.fx', a.closest('.qr')).indexOf(a)] : null;
    sec.style.display = list.length ? '' : 'none';
    $('.ql', sec).innerHTML = list.map((t, n) => {
      const qb = (act, ic) => '<button class="fx qb" data-np="' + act + '">' + icon(ic) + '</button>';
      return '<div class="qr" data-n="' + n + '"><button class="fx qm" data-np="qplay"><span class="qx"><span class="qt">' + esc(t.Name) + '</span>' +
        '<span class="qa">' + esc((t.Artists || []).join(', ') || t.AlbumArtist || '') + '</span></span><span class="qd">' + (t.RunTimeTicks ? muLen(t.RunTimeTicks) : '') + '</span></button>' +
        (!shuf && n > 0 ? qb('qup', 'arrow_upward') : '<span class="qb"></span>') +
        (!shuf && n < list.length - 1 ? qb('qdn', 'arrow_downward') : '<span class="qb"></span>') + qb('qrm', 'close') + '</div>';
    }).join('');
    if (had) {
      const rows = $$('.qr', sec), r = rows[Math.min(had[0], rows.length - 1)];
      if (r) { const xs = $$('.fx', r); select(xs[Math.min(had[1], xs.length - 1)]); } else select(pp());
    }
  }

  // ---- lyrics (from the server: the LrcLib plugin fetches them) ----
  function loadLyrics() {
    const t = Audio2.track;
    if (!t || lyr.id === t.Id) return;
    const box = $('.lli', el);
    lyr = { id: t.Id, lines: [], synced: false, cur: -2 };
    box.innerHTML = ''; box.style.transform = '';
    Api.get('Audio/' + t.Id + '/Lyrics').then((r) => {
      if (lyr.id !== t.Id) return;
      lyr.lines = (r && r.Lyrics) || [];
      lyr.offset = (r && r.Metadata && r.Metadata.Offset) || 0;
      lyr.synced = lyr.lines.some((l) => l.Start != null);
      drawLyrics();
    }, () => { if (lyr.id === t.Id) drawLyrics(); });
  }
  function drawLyrics() {
    $('.lli', el).innerHTML = lyr.lines.length
      ? lyr.lines.map((l, i) => '<p class="lnn' + (lyr.synced ? '' : ' on') + '" data-i="' + i + '">' + (esc(l.Text) || '♪') + '</p>').join('')
      : '<div class="none">No lyrics for this song</div>';
    lyr.cur = -2;
    lyricsAt(Audio2.time);
  }
  function lyricsAt(sec) {
    const box = $('.lli', el), panel = $('.npli', el);
    if (!lyr.lines.length) return;
    if (!lyr.synced) { // plain lyrics move down slowly with the song
      const d = Audio2.duration(), over = box.offsetHeight - panel.offsetHeight;
      if (d && over > 0) box.style.transform = 'translateY(' + (-Math.round(over * Math.min(1, sec / d))) + 'px)';
      return;
    }
    const t = sec * 1e7 + (lyr.offset || 0);
    let cur = -1;
    lyr.lines.forEach((l, i) => { if (l.Start != null && l.Start <= t) cur = i; });
    if (cur === lyr.cur) return;
    lyr.cur = cur;
    const ps = $$('.lnn', box);
    ps.forEach((p, i) => { p.classList.toggle('on', i === cur); p.classList.toggle('past', i < cur); });
    const target = ps[Math.max(0, cur)], y = target ? target.offsetTop - panel.offsetHeight * 0.33 : 0;
    box.style.transform = 'translateY(' + (-Math.max(0, Math.round(y))) + 'px)';
  }
  function toggleLyrics() {
    npLyricsOn = !npLyricsOn;
    store('ivf2-np-lyrics', npLyricsOn);
    el.classList.toggle('lyi', npLyricsOn);
    state();
    if (npLyricsOn) { lyr.id = null; loadLyrics(); }
  }

  // ---- holding Left / Right on the bar ----
  function scrubKey(dir) {
    const d = Audio2.duration();
    if (!d) return;
    const now = Date.now();
    if (!scrub || now - scrub.last > 600) scrub = { to: Audio2.time, n: 0 };
    scrub.n++;
    const step = scrub.n === 1 ? 10 : scrub.n < 10 ? 5 : scrub.n < 25 ? 10 : 20;
    scrub.to = Math.max(0, Math.min(d - 1, scrub.to + dir * step));
    scrub.last = now;
    const bub = $('.bub', bar);
    bar.classList.add('scr');
    bub.style.left = (scrub.to / d * 100) + '%'; bub.textContent = muLen(scrub.to * 1e7);
    time();
    clearTimeout(scrubT); scrubT = setTimeout(scrubDone, 500);
  }
  function scrubDone() {
    if (!scrub) return;
    const to = scrub.to;
    scrub = null;
    Audio2.seek(to);
    setTimeout(() => { if (!scrub) bar.classList.remove('scr'); }, 1200); // (the time stays a moment, to read where it landed)
  }

  // ---- moving the selection ----
  function rows() {
    const r = [[$('.npm .a', el)], [bar], $$('.npc .fx', el)];
    $$('.npq .qr', el).forEach((q) => r.push($$('.fx', q)));
    r.push([$('.abc', el)]);
    return r.filter((x) => x[0] && x[0].offsetParent !== null);
  }
  function select(x) {
    if (!x) return;
    Focus.set(x);
    // the page moves only for Up next and About the artist
    const H = window.innerHeight, top = $('.npq', el), first = top.style.display === 'none' ? $('.npab', el) : top;
    let t = 0;
    if (first.contains(x) || $('.npab', el).contains(x)) { // (About the artist too: it was selected out of sight)
      const nr = nps.getBoundingClientRect(), b = (x.closest('.qr') || x).getBoundingClientRect();
      const y0 = b.top - nr.top, y1 = b.bottom - nr.top;
      t = ty;
      if (y1 - t > H * 0.9) t = y1 - H * 0.9;
      if (y0 - t < H * 0.15) t = y0 - H * 0.15;
      t = Math.max(0, t);
    }
    if (t !== ty) { ty = t; nps.style.transform = t ? 'translateY(' + (-t) + 'px)' : ''; }
  }
  function move(k, a) {
    const rs = rows();
    const r = rs.findIndex((x) => x.indexOf(a) >= 0);
    if (r < 0) { select(pp()); return; }
    const i = rs[r].indexOf(a);
    if (k === 'left') { if (i > 0) select(rs[r][i - 1]); return; }
    if (k === 'right') { if (i + 1 < rs[r].length) select(rs[r][i + 1]); return; }
    const n = r + (k === 'up' ? -1 : 1);
    if (n < 0 || n >= rs.length) return;
    const to = rs[n];
    if (to.indexOf(pp()) >= 0) select(pp()); // (the controls: back to Play / Pause)
    else if (to[0].classList.contains('qm') && rs[r][0].classList.contains('qm')) select(to[Math.min(i, to.length - 1)]);
    else select(to[0]);
  }

  // ---- buttons ----
  function act(a, btn) {
    if (a === 'pp' || a === 'seek') Audio2.playPause();
    else if (a === 'next') Audio2.next();
    else if (a === 'prev') Audio2.prev();
    else if (a === 'shuffle') Audio2.toggleShuffle();
    else if (a === 'repeat') Audio2.cycleRepeat();
    else if (a === 'lyrics') toggleLyrics();
    else if (a === 'fav') {
      const t = Audio2.track;
      if (!t) return;
      const on = !btn.classList.contains('on');
      t.UserData = t.UserData || {}; t.UserData.IsFavorite = on;
      track();
      Music.setFav(t.Id, on).catch(() => UI.toast('Could not change the favourite'));
    } else if ((a === 'artist' || a === 'about') && artistId) UI.push(ArtistScreen(artistId));
    else if (a === 'qplay' || a === 'qup' || a === 'qdn' || a === 'qrm') {
      const n = +btn.closest('.qr').dataset.n;
      if (a === 'qplay') { Audio2.playUpNext(n); select(pp()); }
      else if (a === 'qrm') Audio2.removeUpNext(n);
      else Audio2.moveUpNext(n, a === 'qup' ? -1 : 1);
    }
  }

  function changed(what) {
    if (!Audio2.active) { if (UI.top() && UI.top().el === el) UI.pop(); return; }
    if (what === 'time') return time();
    if (what === 'queue') return queue();
    track(); state(); time();
  }
  function screensaver() {
    if (UI.top() && UI.top().el === el && !el.classList.contains('ss') && Date.now() - lastKey > 60000) el.classList.add('ss');
  }
  return {
    el, nowPlaying: true,
    first: pp,
    onShow() {
      if (!unsub) unsub = Audio2.on(changed);
      shownId = null; lastKey = Date.now();
      changed('track'); queue();
      if (!ssTimer) ssTimer = setInterval(screensaver, 1000);
    },
    onHide() { if (unsub) { unsub(); unsub = null; } clearInterval(ssTimer); ssTimer = 0; el.classList.remove('ss'); },
    onClose() { if (unsub) { unsub(); unsub = null; } clearInterval(ssTimer); clearTimeout(scrubT); },
    onKey(k) {
      lastKey = Date.now();
      if (el.classList.contains('ss')) { el.classList.remove('ss'); return true; } // (the first key only wakes it)
      const a = document.activeElement;
      if (Audio2.mediaKey(k)) return true;
      if (k === 'next') { Audio2.next(); return true; }
      if (k === 'prev') { Audio2.prev(); return true; }
      if (k === 'ff') { Audio2.seek(Audio2.time + 10); return true; }
      if (k === 'rw') { Audio2.seek(Audio2.time - 10); return true; }
      if ((k === 'right' || k === 'left') && a === bar) { scrubKey(k === 'right' ? 1 : -1); return true; }
      if (k === 'ok' && a && a.dataset.np) { act(a.dataset.np, a); return true; }
      if (k === 'left' || k === 'right' || k === 'up' || k === 'down') { move(k, a); return true; }
      return false;
    }
  };
}
