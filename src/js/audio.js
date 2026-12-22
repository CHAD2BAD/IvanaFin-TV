// Music's own player: one <audio> element, a queue of songs, shuffle / repeat, and reports to the server
// (play counts, "Jump back in"). Songs come from Jellyfin's universal audio address: the server sends the
// file itself when the TV can play it, else AAC in HLS. Samsung never plays FLAC in <audio> (stuck at
// readyState 1 - IvanaFin OG round 12), so on the TV FLAC is always turned into AAC by the server.
// Samsung only lets sound start inside the key press itself: play() is called straight from the key
// handler, never after a server request (the songs must already be known).
const Audio2 = (() => {
  const audio = document.createElement('audio');
  audio.preload = 'auto';
  document.body.appendChild(audio);
  const CONTAINERS = 'mp3,aac,m4a|aac,m4b|aac,opus,webm|opus,ogg|vorbis,wav' + (IS_TIZEN ? '' : ',flac');
  let queue = [], order = [], pos = -1, from = null, shuffle = false, repeat = 'off', session = '', timer = 0, started = false;
  const subs = [];

  function emit(what) { subs.forEach((f) => { try { f(what); } catch (e) { /* a closed screen */ } }); }
  function on(f) { subs.push(f); return () => { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); }; }
  function streamUrl(t) {
    return Api.url('Audio/' + t.Id + '/universal', {
      UserId: Api.auth.userId, DeviceId: Api.deviceId, ApiKey: Api.auth.token, PlaySessionId: session, // (this server refuses api_key here: 401)
      MaxStreamingBitrate: 140000000, Container: CONTAINERS, TranscodingContainer: 'ts', TranscodingProtocol: 'hls',
      AudioCodec: 'aac', EnableRedirection: true, EnableRemoteMedia: false, StartTimeTicks: 0
    });
  }
  function current() { return pos >= 0 ? queue[order[pos]] : null; }
  function report(kind, t) {
    t = t || current();
    if (!t) return Promise.resolve();
    const path = kind === 'start' ? 'Sessions/Playing' : kind === 'stop' ? 'Sessions/Playing/Stopped' : 'Sessions/Playing/Progress';
    return Api.post(path, null, {
      ItemId: t.Id, PlaySessionId: t.session, PositionTicks: Math.floor((audio.currentTime || 0) * 1e7), IsPaused: audio.paused,
      CanSeek: true, PlayMethod: 'DirectPlay', QueueableMediaTypes: ['Audio'], MediaSourceId: t.Id
    }).catch(() => {});
  }
  function endTrack() {
    clearInterval(timer); timer = 0;
    const t = current();
    if (t && started) report('stop', t);
    started = false;
  }
  // start song [i] of the queue order (synchronously - see the top)
  function go(i) {
    endTrack();
    pos = i;
    const t = current();
    session = 'ivf2a-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    t.session = session;
    audio.src = streamUrl(t);
    const p = audio.play();
    if (p && p.catch) p.catch(() => {});
    emit('track');
    emit('queue');
  }
  // tracks = song items (Id, Name, Artists, Album, AlbumId, RunTimeTicks...); src = { k: 'ALBUM', n: name, id }
  function play(tracks, start, src, opts) {
    if (!tracks || !tracks.length) return;
    queue = tracks.slice();
    from = src || null;
    shuffle = !!(opts && opts.shuffle);
    go(makeOrder(start || 0));
  }
  // the play order; returns where song [first] is in it
  function makeOrder(first) {
    order = queue.map((x, i) => i);
    if (!shuffle) return first;
    {
      order.splice(first, 1);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), x = order[i]; order[i] = order[j]; order[j] = x; }
      order.unshift(first);
    }
    return 0;
  }
  function toggleShuffle() {
    if (!queue.length) return;
    const cur = order[pos];
    shuffle = !shuffle;
    pos = makeOrder(cur);
    emit('mode'); emit('queue');
  }
  function cycleRepeat() { repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off'; emit('mode'); }
  function next(auto) {
    if (!queue.length) return;
    if (auto && repeat === 'one') { audio.currentTime = 0; audio.play(); return; }
    if (pos + 1 < order.length) go(pos + 1);
    else if (repeat === 'all' || !auto) go(0); else { endTrack(); audio.pause(); audio.currentTime = 0; emit('state'); }
  }
  function prev() {
    if (!queue.length) return;
    if (audio.currentTime > 3 || pos === 0) { audio.currentTime = 0; emit('time'); return; }
    go(pos - 1);
  }
  function playPause() {
    if (!current()) return;
    if (audio.paused) { const p = audio.play(); if (p && p.catch) p.catch(() => {}); } else audio.pause();
  }
  // the remote's Play / Pause / Stop keys (Play only plays, Pause and Stop only pause)
  function mediaKey(k) {
    if (k !== 'playpause' && k !== 'play' && k !== 'pause' && k !== 'stop') return false;
    if (k === 'playpause' || (k === 'play') === audio.paused) playPause();
    return true;
  }
  function seek(sec) {
    if (!current()) return;
    const d = duration();
    audio.currentTime = Math.max(0, d ? Math.min(sec, d - 0.5) : sec);
    emit('time');
  }
  function duration() {
    const t = current();
    return isFinite(audio.duration) && audio.duration > 0 ? audio.duration : t && t.RunTimeTicks ? t.RunTimeTicks / 1e7 : 0;
  }
  // Up next: [n] = the n-th song after the one playing
  function playUpNext(n) { if (pos + 1 + n < order.length) go(pos + 1 + n); }
  function moveUpNext(n, by) {
    const a = pos + 1 + n, b = a + by;
    if (b <= pos || b >= order.length || a >= order.length) return;
    const x = order[a]; order[a] = order[b]; order[b] = x;
    emit('queue');
  }
  function removeUpNext(n) { const a = pos + 1 + n; if (a < order.length) { order.splice(a, 1); emit('queue'); } }
  // a song from a "..." menu: straight after this one, or at the end
  function add(t, next) {
    if (!current()) { play([t], 0, null); return; }
    queue.push(t);
    order.splice(next ? pos + 1 : order.length, 0, queue.length - 1);
    emit('queue');
  }
  function stop() {
    endTrack();
    audio.pause();
    audio.removeAttribute('src');
    try { audio.load(); } catch (e) { /* */ }
    queue = []; order = []; pos = -1; from = null;
    emit('track');
  }

  audio.addEventListener('playing', () => {
    if (!started) { started = true; report('start'); }
    if (!timer) timer = setInterval(() => report('progress'), 10000);
    emit('state');
  });
  audio.addEventListener('pause', () => { if (started) report('progress'); emit('state'); });
  audio.addEventListener('ended', () => next(true));
  audio.addEventListener('timeupdate', () => emit('time'));
  audio.addEventListener('error', () => { if (current()) { UI.toast('This song could not be played'); setTimeout(() => next(true), 1500); } });

  return {
    on, play, next, prev, playUpNext, moveUpNext, removeUpNext, add, playPause, mediaKey, seek, stop, toggleShuffle, cycleRepeat, duration,
    get track() { return current(); }, get from() { return from; }, get paused() { return audio.paused; },
    get time() { return audio.currentTime || 0; }, get shuffle() { return shuffle; }, get repeat() { return repeat; },
    get upNext() { return order.slice(pos + 1).map((i) => queue[i]); },
    get active() { return pos >= 0; }
  };
})();
