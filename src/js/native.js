// Android TV / Fire TV: the app runs in a WebView and Android's own player (ExoPlayer) shows the film behind the page
// (android/, MainActivity + VideoPlayer). Native.video(el) makes the player page's <video> element drive it: same
// properties, methods and events, so player.js is the same on every TV. Not used on Samsung / LG.
const Native = !IS_ANDROID ? null : (() => {
  const A = window.IvfAndroid, info = JSON.parse(A.info());
  const PICTURE = ['h264', 'hevc', 'av1', 'vp9', 'vp8', 'mpeg2video', 'mpeg4', 'vc1'];
  let cur = null, gen = 0;

  // what this device can play -> the device profile for the server (changes player.js's PROFILE)
  function profile(P) {
    const c = info.codecs, has = (n) => !!c[n], list = PICTURE.filter(has);
    const sound = 'aac,mp3,mp2,ac3,eac3,dts,dca,truehd,mlp,flac,alac,opus,vorbis,pcm_s16le,pcm_s24le,pcm_s32le,pcm_f32le,pcm_u8,pcm_s16be,pcm_s24be,pcm_mulaw,pcm_alaw';
    P.DirectPlayProfiles = [{ Container: 'mp4,m4v,mov,mkv,webm,ts,mpegts,m2ts,avi,mpg,mpeg', Type: 'Video', VideoCodec: list.join(','), AudioCodec: sound }];
    P.CodecProfiles = list.map((n) => {
      const most = String(Math.max(c[n].w, c[n].h)), le = (p, v) => ({ Condition: 'LessThanEqual', Property: p, Value: v, IsRequired: false });
      const L = [le('Width', most), le('Height', most)];
      // (Fire TV sticks play 10-bit H.264 though they don't say so)
      if ((n === 'h264' || n === 'hevc') && !c[n].ten && !(n === 'h264' && info.name === 'Fire TV')) L.push(le('VideoBitDepth', '8'));
      // Dolby Vision without an ordinary HDR layer needs a Dolby Vision decoder
      if (n === 'hevc' && !has('dv')) L.push({ Condition: 'NotEquals', Property: 'VideoRangeType', Value: 'DOVI', IsRequired: false });
      return { Type: 'Video', Codec: n, Conditions: L };
    });
    if (!has('hevc')) P.TranscodingProfiles.forEach((t) => { t.VideoCodec = 'h264'; });
    // picture subtitles are drawn here instead of burnt in by the server
    P.SubtitleProfiles = P.SubtitleProfiles.concat(['pgssub', 'pgs', 'dvdsub', 'vobsub'].map((f) => ({ Format: f, Method: 'Embed' })));
  }

  // As soon as the profile has one "Embed" (the picture subtitles), the server says it for the text ones too (checked
  // 2026-12-12): those are fetched as WebVTT like on the other TVs
  function textSubs(item, src) {
    (src.MediaStreams || []).forEach((x) => {
      if (x.Type !== 'Subtitle' || !x.IsTextSubtitleStream || x.DeliveryMethod === 'External') return;
      x.DeliveryMethod = 'External';
      x.DeliveryUrl = '/Videos/' + item.Id + '/' + src.Id + '/Subtitles/' + x.Index + '/0/Stream.vtt';
    });
  }

  // Written subtitles inside the film file: the player reads them as the film goes, so they are there at once (the
  // server first has to read through the whole file: 2 min for The Matrix). Not while the server converts the film.
  const inFile = (x) => !x.IsExternal && x.IsTextSubtitleStream && /^(subrip|srt|ass|ssa|mov_text|webvtt|vtt|text)$/i.test(x.Codec || '');

  // the subtitles to show, for VideoPlayer.wantSubs
  function wantSubs(src, sub) {
    const su = (src.MediaStreams || []).filter((x) => !x.IsExternal && x.Type === 'Subtitle');
    const s = su.find((x) => x.Index === sub && (x.DeliveryMethod === 'Embed' || inFile(x)));
    return { subs: s ? su.indexOf(s) : -1, subsId: s ? String(s.Index + 1) : '', subsCount: su.length, text: !!(s && s.IsTextSubtitleStream) };
  }

  // which of the file's tracks to play: src = the server's MediaSource, direct = the file itself (not converted)
  function tracks(v, src, direct, audio, sub) {
    const inside = (src.MediaStreams || []).filter((x) => !x.IsExternal), of = (t) => inside.filter((x) => x.Type === t);
    const vs = of('Video')[0] || {}, au = of('Audio');
    const T = { hls: !direct, noDv: /HDR10Plus|WithEL/i.test(vs.VideoRangeType || '') };
    if (direct) {
      T.ts = /(^|,)(ts|mpegts|m2ts)(,|$)/.test(src.Container || '');
      // (Matroska numbers its tracks from 1, the server from 0)
      Object.assign(T, { audio: au.findIndex((x) => x.Index === audio), audioId: String(audio + 1), audios: au.length }, wantSubs(src, sub));
    }
    v._tracks = T;
  }

  function video(v) {
    const s = { src: '', pos: 0, at: 0, run: false, paused: true, ended: false, seeking: false, dur: NaN, rate: 1, muted: false, error: null, gen: 0, timer: 0, subTimer: 0 };
    let me = null;
    const fire = (n) => setTimeout(() => { if (cur === me) v.dispatchEvent(new Event(n)); }, 0);
    const time = () => { const t = s.pos + (s.run ? (performance.now() - s.at) / 1000 * s.rate : 0); return isFinite(s.dur) ? Math.min(t, s.dur) : t; };
    const hold = () => { s.pos = time(); s.at = performance.now(); s.run = false; clearInterval(s.timer); s.timer = 0; };
    const prop = (n, get, set) => Object.defineProperty(v, n, { configurable: true, get, set: set || (() => {}) });
    prop('src', () => s.src, (url) => {
      hold();
      show([]);
      Object.assign(s, { src: url, pos: v._start || 0, paused: true, ended: false, seeking: false, dur: NaN, error: null, gen: ++gen });
      A.load(s.gen, JSON.stringify(Object.assign({ url, start: Math.round((v._start || 0) * 1000), rate: s.rate }, v._tracks || {})));
      fire('loadstart');
    });
    prop('currentTime', time, (t) => {
      hold();
      s.pos = Math.max(0, t); s.seeking = true; s.ended = false;
      A.seek(s.pos * 1000);
      fire('seeking');
    });
    prop('duration', () => s.dur);
    prop('paused', () => s.paused);
    prop('ended', () => s.ended);
    prop('error', () => s.error);
    prop('seeking', () => s.seeking);
    prop('muted', () => s.muted, (m) => { s.muted = !!m; A.mute(s.muted); });
    prop('playbackRate', () => s.rate, (r) => { s.pos = time(); s.at = performance.now(); s.rate = r; A.rate(r); });
    v.play = () => { s.paused = false; s.ended = false; A.play(); return Promise.resolve(); };
    v.pause = () => { if (s.paused) return; hold(); s.paused = true; A.pause(); fire('pause'); };
    v.load = () => {};
    v.removeAttribute = (n) => {
      if (n !== 'src') { Element.prototype.removeAttribute.call(v, n); return; }
      hold(); s.src = ''; s.gen = 0; s.paused = true; A.stop();
    };
    // Settings > Aspect ratio (video.style.objectFit)
    const fitWatch = new MutationObserver(() => A.fit(v.style.objectFit || 'contain'));
    fitWatch.observe(v, { attributes: true, attributeFilter: ['style'] });

    me = {
      on(g, what, pos, dur, detail) {
        if (g !== s.gen || !s.gen) return; // (about a film already closed or started again)
        if (dur > 0) s.dur = dur / 1000;
        const sync = () => { s.pos = pos / 1000; s.at = performance.now(); };
        if (what === 'time') { if (!s.seeking && s.run) sync(); } //
        else if (what === 'meta') { if (!s.seeking) sync(); fire('loadedmetadata'); fire('canplay'); } //
        else if (what === 'waiting') { hold(); fire('waiting'); } //
        else if (what === 'seeked') { s.seeking = false; sync(); fire('seeked'); } //
        else if (what === 'playing') {
          s.paused = false; s.seeking = false; sync(); s.run = true;
          clearInterval(s.timer);
          s.timer = setInterval(() => { if (cur === me) v.dispatchEvent(new Event('timeupdate')); }, 250);
          fire('playing');
        } //
        else if (what === 'ended') { hold(); s.ended = true; s.paused = true; if (isFinite(s.dur)) s.pos = s.dur; fire('ended'); } //
        else if (what === 'off') { if (!s.paused) { hold(); s.paused = true; fire('pause'); } } //
        else if (what === 'on') { s.paused = false; } //
        else if (what === 'error') { hold(); s.error = { code: 4, message: detail }; console.error('player: ' + detail); fire('error'); } //
        else if (what === 'cues') show(JSON.parse(detail)); //
        else if (what === 'nosubs') { if (v._noSubs) v._noSubs(); } //
        else if (what === 'tracks') console.error('player tracks: ' + detail);
      },
      close() { hold(); clearInterval(s.subTimer); fitWatch.disconnect(); cur = null; document.documentElement.classList.remove('nv'); A.close(); }
    };
    const show = subtitles(v, s);
    if (cur) cur.close();
    cur = me;
    document.documentElement.classList.add('nv'); // (the page is see-through: app.css)
    A.fit('contain');
    A.mute(false);
    A.open();
    return v;
  }

  // Text subtitles: the browser reads the track (<track>, added by player.js) but would show it at its own video's
  // time, which never moves - so the lines are drawn here, where the Samsung draws them.
  function subtitles(v, s) {
    const box = document.createElement('div');
    box.className = 'nsub';
    v.parentNode.insertBefore(box, v.nextSibling);
    let shown = [];
    // the lines on screen: [fill(span)]; line = VTTCue.line, -3 = raised to the third line from the bottom
    function draw(fills, line) {
      box.textContent = '';
      fills.forEach((fill) => {
        const p = document.createElement('div'), x = document.createElement('span');
        fill(x);
        p.appendChild(x);
        box.appendChild(p);
      });
      if (!fills.length) return;
      // never off the screen
      const lh = parseFloat(getComputedStyle(box.firstChild.firstChild).lineHeight) || 0;
      box.style.bottom = typeof line === 'number' && line < 0 ? Math.max(0, -line * lh - box.offsetHeight) + 'px' : '0';
    }
    s.subTimer = setInterval(() => {
      const t = v.querySelector('track'), cues = (t && t.track && t.track.cues) || [], now = v.currentTime, on = [];
      for (let i = 0; i < cues.length; i++) { const c = cues[i]; if (c.startTime > now) break; if (c.endTime > now) on.push(c); }
      if (on.length === shown.length && on.every((c, i) => c === shown[i])) return;
      shown = on;
      draw(on.map((c) => (x) => x.appendChild(c.getCueAsHTML())), on.length && on[0].line);
    }, 100);
    // read from the file by the player (VideoPlayer.html: the text is escaped, with only <i> <b> <u>)
    return (lines) => draw(lines.map((h) => (x) => { x.innerHTML = h; }), { raised: -3, high: -5 }[IvfPrefs.get('subPos', 'bottom')]);
  }

  window.__nv = (...a) => { if (cur) cur.on(...a); };
  // Back and the media keys (MainActivity)
  window.__nk = (code) => {
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'keyCode', { get: () => code });
    (document.activeElement || document.body).dispatchEvent(e);
  };
  // another app in front: the film stops (its place is saved), the music pauses
  window.__nbg = () => { const c = Player.current(); if (c) c.stop(true); if (Audio2.active && !Audio2.paused) Audio2.playPause(); };
  // no screen saver over playing music (Now Playing has its own)
  ['playing', 'pause', 'ended', 'emptied'].forEach((n) => document.addEventListener(n, (e) => { if (e.target.tagName === 'AUDIO') A.keepAwake('audio', n === 'playing'); }, true));

  // ---- newer versions (Updater.kt; not in the test app) ----
  const Update = { on: A.updates(), state: '', version: '', percent: 0, changed: null, quiet: true,
    check(quiet) { Update.quiet = !!quiet; Update.state = 'checking'; A.updateCheck(); },
    install() { Update.quiet = false; Update.state = 'loading'; Update.percent = 0; A.updateInstall(); },
    text: () => ({ checking: 'Checking...', none: 'Up to date', new: Update.version + ' is available', loading: 'Downloading ' + Update.percent + '%', asking: 'Installing...', error: 'Could not update' })[Update.state] || 'Check now' };
  window.__nu = (r) => {
    Update.state = r.state; Update.version = r.version; Update.percent = r.percent;
    if (r.state === 'new' || r.state === 'none') store('ivf-update-check', Date.now()); // (looked, for today)
    if (r.state === 'error') console.error('update: ' + r.message);
    if (Update.quiet && r.state === 'new' && !Player.current()) UI.toast('IvanaFin ' + r.version + ' is available: Settings > Updates');
    if (Update.changed) Update.changed();
  };
  // a while after the start, at most twice a day
  if (Update.on) setTimeout(() => { if (Date.now() - (store('ivf-update-check') || 0) > 12 * 3600e3) Update.check(true); }, 15000);

  return { info, profile, textSubs, inFile, Update, setSubs: (src, sub) => A.subs(JSON.stringify(wantSubs(src, sub))), tracks, video, close: () => { if (cur) cur.close(); } };
})();
