// The video player: asks the server how to play the film on this TV (PlaybackInfo with the TV's device
// profile), plays the file as it is when the TV can, otherwise the server's converted stream (HLS), and
// reports the position back (resume points, "Continue watching").
// Remote: OK / Play / Pause = pause or play, Left / Right = 10 s back / on, Rewind / Fast-forward = 30 s,
// Up / Down = show the bar, Back / Stop = stop.
const Player = (() => {
  // Samsung 2024 (Tizen 9): no DTS / TrueHD (Samsung dropped DTS in 2018); the server converts those
  const PROFILE = {
    MaxStreamingBitrate: 120000000, MaxStaticBitrate: 120000000, MusicStreamingTranscodingBitrate: 384000,
    DirectPlayProfiles: [
      { Container: 'mp4,m4v,mov', Type: 'Video', VideoCodec: 'h264,hevc,av1,vp9', AudioCodec: 'aac,mp3,ac3,eac3,flac,opus,alac' },
      { Container: 'mkv', Type: 'Video', VideoCodec: 'h264,hevc,av1,vp9', AudioCodec: 'aac,mp3,ac3,eac3,flac,opus,vorbis,pcm_s16le,pcm_s24le' },
      { Container: 'ts,mpegts,m2ts', Type: 'Video', VideoCodec: 'h264,hevc', AudioCodec: 'aac,mp3,ac3,eac3' },
      { Container: 'webm', Type: 'Video', VideoCodec: 'vp8,vp9,av1', AudioCodec: 'opus,vorbis' }
    ],
    TranscodingProfiles: [
      { Container: 'ts', Type: 'Video', VideoCodec: 'hevc,h264', AudioCodec: 'aac,ac3,eac3', Protocol: 'hls', Context: 'Streaming',
        // (BreakOnNonKeyFrames off, as jellyfin-web for TVs with their own HLS: with the picture copied, cuts
        // between key frames made Alien stutter at every segment)
        MaxAudioChannels: '6', MinSegments: 1, BreakOnNonKeyFrames: false }
    ],
    ContainerProfiles: [],
    CodecProfiles: [
      { Type: 'Video', Codec: 'h264', Conditions: [{ Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '52' }] }
    ],
    // text subtitles come as a separate file, fetched as WebVTT (the server converts SRT / ASS; asked for as
    // .vtt below). With only vtt listed, a converted film's ASS / SRT came as "Encode" (burn in) while the
    // picture was copied - so no subtitles at all (Aliens, 2026-12-06). Picture subtitles (PGS) are burnt in.
    SubtitleProfiles: ['vtt', 'srt', 'subrip', 'ass', 'ssa'].map((f) => ({ Format: f, Method: 'External' }))
  };

  // The TV cannot play DTS or TrueHD, so the server converts that sound on the fly (slower start and skipping).
  // When the file also has a track the TV can play (AC3 / E-AC3 / AAC...), in English if there is English,
  // that one is used instead - never an extra (commentary, score...) and never fewer channels (surround stays
  // surround). Same rules as IvanaFin OG (playback-tweaks.js); a track picked by hand is always kept.
  // (Android plays them all)
  if (IS_ANDROID) Native.profile(PROFILE);
  const UNPLAYABLE = IS_ANDROID ? {} : { dts: 1, truehd: 1, mlp: 1 };
  function pickAudio(streams) {
    const auds = streams.filter((x) => x.Type === 'Audio');
    if (!auds.length) return null;
    const eng = auds.filter((x) => x.Language === 'eng'), pool = eng.length ? eng : auds;
    const chosen = pool.find((x) => x.IsDefault) || pool[0];
    if (!UNPLAYABLE[(chosen.Codec || '').toLowerCase()]) return null;
    const EXTRA = /commentary|isolated|score|audio description|descriptive|visually impaired|\bsfx\b|effects|audience|workprint|karaoke/i;
    const ok = pool.filter((x) => !UNPLAYABLE[(x.Codec || '').toLowerCase()] && !EXTRA.test((x.Title || '') + ' ' + (x.DisplayTitle || '')) &&
      (x.Channels || 0) >= Math.min(chosen.Channels || 2, 6));
    if (!ok.length) return null;
    const words = (x) => ((x.Title || '') + ' ' + (x.DisplayTitle || '')).toLowerCase().replace(/[^a-z0-9.]+/g, ' ').split(' ')
      .filter((w) => w.length > 2 && !/^(dts|dolby|digital|plus|truehd|ac3|eac3|aac|flac|pcm|english|eng|kbps|khz|default)$/.test(w));
    const target = words(chosen), score = (x) => { const w = words(x); return target.filter((t) => w.indexOf(t) >= 0).length; };
    const order = new Map(ok.map((x, i) => [x, i]));
    ok.sort((a, b) => ((b.Channels === chosen.Channels) - (a.Channels === chosen.Channels)) || (score(b) - score(a)) ||
      ((b.Channels || 0) - (a.Channels || 0)) || (order.get(a) - order.get(b)));
    return ok[0].Index;
  }

  const screenSaver = Platform.screenSaver;

  async function info(item, o, noDirect) {
    const body = {
      UserId: Api.auth.userId, DeviceProfile: PROFILE, MaxStreamingBitrate: PROFILE.MaxStreamingBitrate,
      AutoOpenLiveStream: true, EnableDirectPlay: !noDirect, EnableDirectStream: !noDirect, EnableTranscoding: true, AllowVideoStreamCopy: true, AllowAudioStreamCopy: true
    };
    if (o.maxBitrate) body.MaxStreamingBitrate = o.maxBitrate; // (Settings > Quality in the player)
    if (o.source) body.MediaSourceId = o.source; // (the film page's Version)
    if (o.audio != null) body.AudioStreamIndex = o.audio;
    if (o.sub != null) body.SubtitleStreamIndex = o.sub;
    return Api.post('Items/' + item.Id + '/PlaybackInfo', { userId: Api.auth.userId }, body);
  }

  // the last stop report: pages refresh after it (asked at once, the server still had the old resume
  // point and no next episode - 2026-12-03)
  let saved = Promise.resolve();
  let active = null; // the open player's controls (for the phone remote and SyncPlay)
  let closes = 0; // players closed so far: a page behind compares it to know its resume point may have changed
  // (the user's "play next episode automatically" setting - Settings > Playback - is read as it starts)
  function play(item, o) {
    o = o || {};
    if (o.maxBitrate == null && typeof IvfPrefs !== 'undefined' && IvfPrefs.get('maxBitrate', 0)) o.maxBitrate = IvfPrefs.get('maxBitrate', 0); // (Settings > Video quality)
    if (!o.sync && typeof SyncPlay !== 'undefined' && SyncPlay.inGroup()) { SyncPlay.playHere(item, o); return; }
    if (o.queue && o.queue.length) Api.user().then((u) => { o.autoNext = (u.Configuration || {}).EnableNextEpisodeAutoPlay !== false; }, () => {});
    UI.push(PlayerScreen(item, o));
  }
  // an episode: 'Show · S1:E2 · Title'
  function title(it) {
    if (it.Type !== 'Episode') return (it.Name || '') + (it.ProductionYear ? ' (' + it.ProductionYear + ')' : '');
    const se = (it.ParentIndexNumber != null ? 'S' + it.ParentIndexNumber : '') + (it.IndexNumber != null ? ':E' + it.IndexNumber : '');
    return [it.SeriesName, se, it.Name].filter(Boolean).join('  ·  ');
  }

  // IvanaFin OG's player (Jellyfin's, as on the Samsung app): a Back arrow at the top left, the film's logo
  // (or the show's, with the episode under it) next to it, top left; at the bottom the time bar, then
  // [previous episode] [previous chapter] [back 10 s] [play / pause] [on 30 s] [next chapter] [next episode]
  // in the middle and [favourite] [subtitles] [audio] [settings] on the right - each only when it applies.
  // Paused: everything stays on screen. Playing: it fades 4 s after the last key.
  // Remote with the controls hidden: OK = pause / play, Left / Right = 10 s back / on (the time bar is
  // selected, so more Left / Right keep moving), Up / Down = the controls. Back / Stop = stop.
  function PlayerScreen(item, o) {
    const el = document.createElement('div');
    el.className = 'screen player loading';
    const B = (a, ic, cls) => '<button class="pb' + (cls ? ' ' + cls : '') + '" data-a="' + a + '"' + (cls === 'gone' || /\bgone\b/.test(cls || '') ? ' hidden' : '') + '>' + icon(ic) + '</button>';
    // (layout and sizes measured from IvanaFin OG's player, 2026-12-06: buttons row with "Ends at" first,
    // then 0:12 | time bar with chapter ticks | -2:34:14; clock top right; Jellyfin's rounded filled icons)
    el.innerHTML = '<video preload="auto"></video><div class="spin"></div>' +
      '<button class="skipb" hidden><span class="t"></span>' + icon('skip_next') + '</button>' +
      '<div class="upn" hidden><div class="uh">Next Episode Playing in <span class="cd"></span></div><h3 class="ut"></h3><div class="ui"></div>' +
      '<div class="ub"><button class="ubtn" data-u="now">Start Now</button><button class="ubtn" data-u="hide">Hide</button></div></div>' +
      '<div class="osd"><div class="otop">' + B('back', 'arrow_back') + '<div class="brand"><img class="logo" alt="" hidden><div class="ptitle">' + esc(title(item)) + '</div><div class="psub"></div></div>' + B('sync', 'groups') + '<div class="now"></div></div>' +
      '<div class="obot"><div class="ctrls"><div class="cm">' +
      B('prev', 'skip_previous', 'gone') + B('prevch', 'undo', 'gone') + B('rw', 'fast_rewind') + B('pp', 'pause', 'big') + B('ff', 'fast_forward') +
      B('nextch', 'redo', 'gone') + B('next', 'skip_next', 'gone') + '<span class="ends"></span></div><div class="cr">' +
      B('fav', 'favorite', 'gone') + B('subs', 'closed_caption', 'gone') + B('audio', 'audiotrack', 'gone') + B('settings', 'settings') + '</div></div>' +
      '<div class="srow"><span class="cur">0:00</span><button class="seek"><div class="tp" hidden><b></b></div><div class="bar"><div class="ticks"></div><div class="fill"></div></div></button><span class="end"></span></div>' +
      '</div></div>';
    const video = IS_ANDROID ? Native.video($('video', el)) : $('video', el), fill = $('.fill', el), cur = $('.cur', el), end = $('.end', el), ends = $('.ends', el), now = $('.now', el), ticks = $('.ticks', el);
    const btn = (a) => $('[data-a="' + a + '"]', el), seekBar = $('.seek', el);
    let src = null, session = '', method = '', closed = false, triedTranscode = false, reportTimer = 0, osdTimer = 0, subUrl = null;
    let full = null, chapters = [], prevEp = null, nextEp = null, fav = false;
    const startSec = (o.start || 0) / 1e7;
    const P = (k, d) => (typeof IvfPrefs !== 'undefined' ? IvfPrefs.get(k, d) : d);
    let pendingSeek = startSec > 0 ? startSec : 0;
    // SyncPlay (o.sync = { pid: the group's playlist item }): loads paused, says Ready, plays when the group does
    const sync = o.sync || null;
    let hold = null, syncReady = false, syncSeeking = false, readyAfterSeek = false, buffering = false, bufTimer = 0, syncSeekTimer = 0, playAtTimer = 0;
    if (sync) o.autoNext = false; // (the group's queue decides what comes next)
    const duration = () => (isFinite(video.duration) && video.duration > 0 ? video.duration : (item.RunTimeTicks || 0) / 1e7);
    const show = (a, on) => { const b = btn(a); if (b) b.hidden = !on; };

    function report(kind) {
      if (!src) return;
      const body = {
        ItemId: item.Id, MediaSourceId: src.Id, PlaySessionId: session, PositionTicks: Math.floor(video.currentTime * 1e7),
        IsPaused: video.paused, IsMuted: false, CanSeek: true, PlayMethod: method, VolumeLevel: 100,
        AudioStreamIndex: o.audio != null ? o.audio : (src.DefaultAudioStreamIndex != null ? src.DefaultAudioStreamIndex : undefined), SubtitleStreamIndex: o.sub != null ? o.sub : -1
      };
      const path = kind === 'start' ? 'Sessions/Playing' : kind === 'stop' ? 'Sessions/Playing/Stopped' : 'Sessions/Playing/Progress';
      return Api.post(path, null, body).catch(() => {});
    }

    async function start(noDirect) {
      const r = await info(item, o, noDirect);
      if (closed) return;
      src = r.MediaSources && r.MediaSources[0];
      session = r.PlaySessionId;
      if (!src) throw new Error(r.ErrorCode || 'nothing to play');
      if (IS_ANDROID) Native.textSubs(item, src);
      // the TV's video element cannot switch audio tracks (audioTracks is empty): it plays the file's first
      // one. Another track (picked, or the server's default - e.g. because the first is TrueHD) means the
      // server's repackaged stream (HLS, picture and sound copied). Decided here: this server's own
      // direct-play answer ignores the asked track and goes by the track last played (2026-12-03).
      const audios = (src.MediaStreams || []).filter((x) => x.Type === 'Audio');
      if (o.audio == null && !o.autoAudioDone) {
        o.autoAudioDone = true;
        const better = pickAudio(src.MediaStreams || []);
        if (better != null && better !== src.DefaultAudioStreamIndex) { o.audio = better; return start(noDirect); }
      }
      const want = o.audio != null ? o.audio : src.DefaultAudioStreamIndex;
      // (Android's player can switch)
      if (!IS_ANDROID && !noDirect && audios.length > 1 && want != null && want !== audios[0].Index) return start(true);
      let url;
      if (src.SupportsDirectPlay || (src.SupportsDirectStream && !src.TranscodingUrl)) {
        method = src.SupportsDirectPlay ? 'DirectPlay' : 'DirectStream';
        url = Api.url('Videos/' + item.Id + '/stream' + (src.Container ? '.' + src.Container.split(',')[0] : ''), {
          static: true, MediaSourceId: src.Id, PlaySessionId: session, DeviceId: Api.deviceId, api_key: Api.auth.token, Tag: src.ETag });
      } else if (src.TranscodingUrl) {
        method = 'Transcode';
        url = Api.auth.server + src.TranscodingUrl;
        if (want != null) url = /[?&]AudioStreamIndex=/i.test(url) ? url.replace(/([?&]AudioStreamIndex=)\d+/i, '$1' + want) : url + '&AudioStreamIndex=' + want;
      } else throw new Error('this TV cannot play this file');
      // subtitles delivered as a WebVTT file: loaded as text, shown by the video element
      loadSubs();
      show('subs', (src.MediaStreams || []).some((x) => x.Type === 'Subtitle'));
      show('audio', audios.length > 1);
      if (IS_ANDROID) { Native.tracks(video, src, method !== 'Transcode', want, o.sub); video._start = pendingSeek; }
      video.src = url;
      video.play().catch(() => {});
    }
    function loadSubs() {
      const s = o.sub != null && o.sub >= 0 && (src.MediaStreams || []).find((x) => x.Index === o.sub);
      if (!s || s.DeliveryMethod !== 'External' || !s.DeliveryUrl) return;
      if (!IS_ANDROID || method === 'Transcode' || !Native.inFile(s)) { addSubs(s); return; }
      // Android's player reads them from the film; only if it can't: from the server
      subStyle();
      video._noSubs = () => { if (!closed && o.sub === s.Index) addSubs(s); };
    }
    function dropSubs() {
      $$('track', video).forEach((t) => t.remove());
      if (subUrl) { URL.revokeObjectURL(subUrl); subUrl = null; }
    }
    // Settings > Subtitles > Size / Look, for the TV's own subtitle drawing (::cue)
    function subStyle() {
      let st = document.getElementById('ivf-cue');
      if (!st) { st = document.createElement('style'); st.id = 'ivf-cue'; document.head.appendChild(st); }
      const px = Math.round(window.innerHeight * 0.045 * P('subSize', 1)), look = P('subLook', 'shadow');
      st.textContent = '.player video::cue, .player .nsub span { font-family: Roboto, sans-serif; font-size: ' + px + 'px; line-height: 1.25; color: #fff; ' +
        (look === 'box' ? 'background: rgba(0,0,0,.75); text-shadow: none;' : look === 'outline' ? 'background: transparent; text-shadow: -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000;'
          : 'background: transparent; text-shadow: 0 0 6px #000, 0 2px 4px #000, 0 0 2px #000;') + ' }';
    }
    async function addSubs(s) {
      // subtitles inside the film file: the first time, the server reads through the whole file to get
      // them out (Alien: 83 s), then keeps a copy - say so rather than show nothing
      const slow = setTimeout(() => { if (!closed) UI.toast('The server is preparing the subtitles - they will appear in a minute or two'); }, 4000);
      try {
        const u = (/^https?:/i.test(s.DeliveryUrl) ? s.DeliveryUrl : Api.auth.server + s.DeliveryUrl).replace(/\/Stream\.(srt|subrip|ass|ssa)(\?|$)/i, '/Stream.vtt$2');
        const text = await (await fetch(u, { headers: { 'Authorization': Api.header(Api.auth.token) } })).text();
        clearTimeout(slow);
        if (closed || o.sub !== s.Index) return;
        subUrl = URL.createObjectURL(new Blob([text], { type: 'text/vtt' }));
        const t = document.createElement('track');
        t.kind = 'subtitles'; t.srclang = s.Language || 'und'; t.src = subUrl; t.default = true;
        subStyle();
        // Settings > Subtitles > Position: lines up from the bottom
        const line = { raised: -3, high: -5 }[P('subPos', 'bottom')];
        if (line) t.addEventListener('load', () => { Array.from(t.track.cues || []).forEach((c) => { c.snapToLines = true; c.line = line; }); });
        video.appendChild(t);
        t.track.mode = 'showing';
      } catch (e) { clearTimeout(slow); if (!closed) UI.toast('Subtitles could not be loaded'); }
    }
    // another audio / subtitle track or quality: the same film again from where it is
    function restart(change) {
      Object.assign(o, change);
      // Android: other subtitles without stopping the film (unless the server has to draw them into the picture)
      if (IS_ANDROID && src && method !== 'Transcode' && 'sub' in change && Object.keys(change).length === 1) {
        const s = (src.MediaStreams || []).find((x) => x.Index === o.sub);
        if (!s || s.DeliveryMethod === 'External' || s.DeliveryMethod === 'Embed') {
          dropSubs(); video._noSubs = null;
          Native.setSubs(src, o.sub);
          loadSubs();
          report('progress');
          return;
        }
      }
      const at = video.currentTime || pendingSeek || startSec;
      report('stop');
      clearInterval(reportTimer); reportTimer = 0;
      dropSubs();
      pendingSeek = at; triedTranscode = false;
      el.classList.add('loading');
      video.pause(); video.removeAttribute('src'); video.load();
      start(!!o.maxBitrate).catch((e) => { UI.toast('Cannot play: ' + e.message); });
    }

    // ---- what the full item adds: logo, chapters, favourite; an episode's neighbours ----
    Api.item(item.Id).then((it) => {
      if (closed) return;
      full = it;
      const lg = it.ImageTags && it.ImageTags.Logo ? { id: it.Id, tag: it.ImageTags.Logo } : it.ParentLogoItemId ? { id: it.ParentLogoItemId, tag: it.ParentLogoImageTag } : null;
      if (lg) {
        const im = $('.logo', el);
        im.onload = () => {
          im.hidden = false; $('.ptitle', el).hidden = true;
          if (it.Type === 'Episode') {
            const se = (it.ParentIndexNumber != null ? 'S' + it.ParentIndexNumber + ':' : '') + (it.IndexNumber != null ? 'E' + it.IndexNumber : '');
            $('.psub', el).textContent = (se ? se + ' · ' : '') + (it.Name || '');
          }
        };
        im.src = Api.img(lg.id, 'Logo', { maxWidth: 600, tag: lg.tag });
      }
      // skip previews (the server's trickplay pictures, where it makes them): the 320-wide set if there is one
      const tps = it.Trickplay && (it.Trickplay[it.Id] || Object.keys(it.Trickplay).map((k) => it.Trickplay[k])[0]);
      if (tps) { const ws = Object.keys(tps).map(Number).sort((a, b) => a - b), w = ws.find((x) => x >= 320) || ws[ws.length - 1]; if (w) trick = { w, i: tps[w] }; }
      chapters = (it.Chapters || []).map((c) => c.StartPositionTicks / 1e7).filter((t) => t >= 0).sort((a, b) => a - b);
      show('prevch', chapters.length > 1); show('nextch', chapters.length > 1);
      drawTicks();
      fav = !!(it.UserData && it.UserData.IsFavorite);
      favIcon(); show('fav', true);
    }).catch(() => {});
    if (item.Type === 'Episode' && item.SeriesId) {
      Api.get('Shows/' + item.SeriesId + '/Episodes', { userId: Api.auth.userId, EnableUserData: true, EnableImages: false }).then((r) => {
        if (closed) return;
        const sp = item.ParentIndexNumber === 0;
        const list = (r.Items || []).filter((e) => (e.ParentIndexNumber === 0) === sp);
        const i = list.findIndex((e) => e.Id === item.Id);
        if (i < 0) return;
        prevEp = list[i - 1] || null; nextEp = list[i + 1] || null;
        if (!o.queue) o.queue = list.slice(i + 1);
        show('prev', !!prevEp); show('next', !!nextEp);
      }).catch(() => {});
    }
    // ---- skip previews: a picture of where the time bar points, in a dark box just above it (IvanaFin OG) ----
    let trick = null, tpTimer = 0;
    const tp = $('.tp', el);
    function preview(t) {
      if (!trick || !ON()) return;
      const I = trick.i, per = I.TileWidth * I.TileHeight, idx = Math.max(0, Math.min(I.ThumbnailCount - 1, Math.floor(t * 1000 / I.Interval)));
      const sheet = Math.floor(idx / per), n = idx % per, dp = window.innerWidth / 960, W = 160 * dp, H = W * I.Height / I.Width;
      tp.style.width = W + 'px'; tp.style.height = H + 'px';
      tp.style.backgroundImage = 'url("' + Api.url('Videos/' + item.Id + '/Trickplay/' + trick.w + '/' + sheet + '.jpg', { MediaSourceId: (src && src.Id) || item.Id, ApiKey: Api.auth.token }) + '")';
      tp.style.backgroundSize = (W * I.TileWidth) + 'px ' + (H * I.TileHeight) + 'px';
      tp.style.backgroundPosition = (-(n % I.TileWidth) * W) + 'px ' + (-Math.floor(n / I.TileWidth) * H) + 'px';
      $('b', tp).textContent = clock(t);
      const bw = seekBar.clientWidth, d = duration(), x = d ? t / d * bw : 0;
      tp.style.left = Math.max(0, Math.min(bw - W, x - W / 2)) + 'px';
      tp.hidden = false;
      clearTimeout(tpTimer); tpTimer = setTimeout(() => { tp.hidden = true; }, 1500);
    }
    function favIcon() { btn('fav').classList.toggle('on', fav); }
    // chapter ticks above the time bar (passed ones light, the rest faint), as IvanaFin OG
    let tickEls = [], ticksFor = 0, passed = -1;
    function drawTicks() {
      const d = duration();
      if (!d || !chapters.length || ticksFor === d) return;
      ticksFor = d; passed = -1;
      ticks.innerHTML = chapters.filter((t) => t > 0 && t < d).map((t) => '<i style="left:' + (t / d * 100) + '%"></i>').join('');
      tickEls = $$('i', ticks);
    }
    async function toggleFav() {
      const was = fav;
      fav = !fav; favIcon();
      const path = 'UserFavoriteItems/' + item.Id, q = { userId: Api.auth.userId };
      try { await (was ? Api.del(path, q) : Api.post(path, q)); } catch (e) {
        try { await (was ? Api.del('Users/' + Api.auth.userId + '/FavoriteItems/' + item.Id) : Api.post('Users/' + Api.auth.userId + '/FavoriteItems/' + item.Id)); } catch (e2) { fav = was; favIcon(); UI.toast('Could not change favourites'); }
      }
    }
    // another episode of the show, from where it was left
    function goEp(n) {
      if (!n || closed) return;
      if (sync && ctl.pid) { SyncPlay.request(n === prevEp ? 'PreviousItem' : 'NextItem', { PlaylistItemId: ctl.pid }); return; }
      saved = report('stop') || saved;
      UI.pop();
      const u = n.UserData || {};
      play(n, { start: u.Played ? 0 : (u.PlaybackPositionTicks || 0), queue: n === nextEp ? (o.queue || []).slice(1) : undefined });
    }
    function chapter(dir) {
      const t = video.currentTime;
      const c = dir < 0 ? chapters.filter((x) => x < t - 3).pop() : chapters.find((x) => x > t + 1);
      if (c != null) seekTo(c);
    }

    // ---- the controls ----
    const ON = () => el.classList.contains('osd-on');
    function showOsd(focus) {
      tick();
      el.classList.add('osd-on');
      if (focus && !el.contains(document.activeElement)) Focus.set(focus);
      else if (focus) Focus.set(focus);
      else if (!document.activeElement || !document.activeElement.closest || !document.activeElement.closest('.osd')) Focus.set(btn('pp'));
      clearTimeout(osdTimer);
      osdTimer = setTimeout(hideOsd, 4000);
    }
    function hideOsd() {
      // (not while paused, nor while a list from the controls is open)
      if (video.paused || closed || UI.top() !== screen || !el.contains(document.activeElement)) { if (!video.paused) osdTimer = setTimeout(hideOsd, 4000); return; }
      el.classList.remove('osd-on');
      if (upOn) Focus.set($('[data-u="now"]', upn));
      else if (skipShown()) { Focus.set(skipB); clearTimeout(skipTimer); skipTimer = setTimeout(() => { if (!ON()) hideSkip(); }, 8000); }
      else Focus.set(el);
    }
    // ---- Skip Intro / Up next (IvanaFin OG = Jellyfin's player with Intro Skipper's markers, 2026-12-06):
    // Intro (and credits with no next episode): a "Skip Intro" pill bottom-left for 8 s (stays while the controls
    // are up); credits of an episode with a next one - or, without a credits marker, the last 30-40 s - the
    // "Next Episode Playing in N Seconds" card bottom-right (Start Now / Hide)
    let segs = [], seg = null, skipTimer = 0, upOn = false, upDone = false, overlay = true;
    const skipB = $('.skipb', el), upn = $('.upn', el), cd = $('.cd', upn);
    Api.get('MediaSegments/' + item.Id).then((r) => { segs = ((r && r.Items) || []).filter((x) => x.EndTicks - x.StartTicks >= 3e7 && (x.Type === 'Intro' || x.Type === 'Outro')); }).catch(() => {});
    let skipBack = 10, skipFwd = 30;
    Api.displayPrefs().then((p) => {
      const c = (p && p.CustomPrefs) || {}, v = c.enableNextVideoInfoOverlay;
      overlay = v == null || String(v).toLowerCase() !== 'false';
      if (+c.skipBackLength > 0) skipBack = +c.skipBackLength / 1000;
      if (+c.skipForwardLength > 0) skipFwd = +c.skipForwardLength / 1000;
    }).catch(() => {});
    const nextUp = () => (o.queue && o.queue[0]) || nextEp;
    const skipShown = () => !skipB.hidden;
    function showSkip(sg) {
      seg = sg;
      $('.t', skipB).textContent = 'Skip ' + (sg.Type === 'Outro' ? 'Outro' : 'Intro');
      skipB.hidden = false;
      if (!ON()) Focus.set(skipB);
      clearTimeout(skipTimer);
      skipTimer = setTimeout(() => { if (!ON()) hideSkip(); }, 8000);
    }
    function hideSkip() {
      clearTimeout(skipTimer);
      if (skipB.hidden) return;
      const had = document.activeElement === skipB;
      skipB.hidden = true;
      if (had) Focus.set(ON() ? btn('pp') : el);
    }
    function doSkip() { const sg = seg; hideSkip(); doSkipSeg(sg); }
    function doSkipSeg(sg) {
      if (!sg) return;
      if (sg.EndTicks / 1e7 >= duration() - 2) { const n = nextUp(); return n ? goNext(n) : stop(); }
      seekTo(sg.EndTicks / 1e7);
    }
    function showUp(n) {
      upOn = true; upDone = true;
      const se = (n.ParentIndexNumber != null ? 'S' + n.ParentIndexNumber : '') + (n.IndexNumber != null ? ':E' + n.IndexNumber : '');
      $('.ut', upn).textContent = [n.SeriesName || item.SeriesName, se, n.Name].filter(Boolean).join(' - ');
      $('.ui', upn).innerHTML = [n.RunTimeTicks ? '<span>' + runtime(n.RunTimeTicks) + '</span>' : '',
        n.CommunityRating ? '<span>' + icon('star') + n.CommunityRating.toFixed(1) + '</span>' : '',
        n.RunTimeTicks ? '<span class="ea"></span>' : ''].join('');
      upn.hidden = false;
      upCount();
      if (!ON() || !el.contains(document.activeElement) || document.activeElement === el) Focus.set($('[data-u="now"]', upn));
    }
    function upCount() {
      const left = Math.max(0, Math.round(duration() - video.currentTime)), n = nextUp();
      cd.textContent = left + (left === 1 ? ' Second' : ' Seconds');
      const ea = $('.ea', upn);
      if (ea && n) ea.textContent = 'Ends at ' + endsAt(left * 1e7 + n.RunTimeTicks);
    }
    function hideUp() {
      if (!upOn) return;
      const had = upn.contains(document.activeElement);
      upOn = false; upn.hidden = true;
      if (had) Focus.set(ON() ? btn('pp') : el);
    }
    function goNext(n) {
      hideUp();
      if (sync && ctl.pid) { SyncPlay.request('NextItem', { PlaylistItemId: ctl.pid }); return; }
      saved = report('stop') || saved;
      UI.pop();
      const u = n.UserData || {};
      play(n, { start: u.Played ? 0 : (u.PlaybackPositionTicks || 0), queue: o.queue && o.queue[0] === n ? o.queue.slice(1) : (n === nextEp ? (o.queue || []).slice(1) : undefined) });
    }
    // checked as the film plays (timeupdate)
    function markers() {
      const t = video.currentTime, ticks = t * 1e7, d = duration();
      const inSeg = segs.find((x) => ticks >= x.StartTicks && ticks < x.EndTicks - 1e7);
      const n = item.Type === 'Episode' && overlay && o.autoNext !== false ? nextUp() : null;
      // Up next: at the credits marker, else 40 s (50 min+), 35 s (40 min+) or 30 s before the end
      if (n && !upDone && d >= 600) {
        const outro = segs.find((x) => x.Type === 'Outro');
        const at = outro ? outro.StartTicks / 1e7 : d - (d >= 3000 ? 40 : d >= 2400 ? 35 : 30);
        if (t >= at && d - t >= (outro ? 3 : 20)) { hideSkip(); showUp(n); }
      }
      if (upOn) { if (t < (segs.find((x) => x.Type === 'Outro') || { StartTicks: (d - 45) * 1e7 }).StartTicks / 1e7 - 5) { hideUp(); upDone = false; } else upCount(); }
      if (inSeg && inSeg !== seg && !upOn && !(inSeg.Type === 'Outro' && n)) {
        // Settings > Intros / Credits: ask (the pill), skip straight away, or leave them
        const act = P(inSeg.Type === 'Outro' ? 'outroAction' : 'introAction', 'AskToSkip');
        if (act === 'None') seg = inSeg;
        else if (act === 'Skip') { seg = inSeg; UI.toast(inSeg.Type === 'Outro' ? 'Skipped the credits' : 'Skipped the intro'); doSkipSeg(inSeg); }
        else showSkip(inSeg);
      }
      else if (!inSeg && seg) { seg = null; hideSkip(); }
    }
    upn.addEventListener('click', (e) => { const b = e.target.closest('.ubtn'); if (!b) return; if (b.dataset.u === 'now') { const n = nextUp(); if (n) goNext(n); } else hideUp(); });
    skipB.addEventListener('click', (e) => { e.stopPropagation(); doSkip(); });

    function ppIcon() { $('.mi', btn('pp')).textContent = video.paused ? 'play_arrow' : 'pause'; }
    function toggle() {
      if (sync && ctl.pid) { SyncPlay.request(video.paused ? 'Unpause' : 'Pause'); return; }
      if (video.paused) video.play().catch(() => {}); else video.pause();
      report('progress');
    }
    function tick() { now.textContent = endsAt(0); }
    function seekTo(t) {
      const d = duration();
      t = Math.max(0, Math.min(d ? d - 1 : Infinity, t));
      pendingSeek = t;
      preview(t);
      update(t);
      if (sync && ctl.pid) {
        clearTimeout(syncSeekTimer);
        syncSeekTimer = setTimeout(() => {
          SyncPlay.request('Seek', { PositionTicks: Math.round(t * 1e7) });
          setTimeout(() => { if (pendingSeek === t) pendingSeek = 0; }, 6000);
        }, 600);
        return;
      }
      video.currentTime = t;
    }
    // a seek the group asked for (no request back)
    function localSeek(t) { syncSeeking = true; pendingSeek = 0; video.currentTime = Math.max(0, t); update(t); }
    const seekBy = (sec) => seekTo((pendingSeek || video.currentTime) + sec);
    function update(t) {
      const d = duration();
      t = t == null ? video.currentTime : t;
      fill.style.width = d ? Math.min(100, t / d * 100) + '%' : '0';
      cur.textContent = clock(t);
      end.textContent = d ? '-' + clock(d - t) : '';
      ends.textContent = d ? 'Ends at ' + endsAt((d - t) * 1e7 / (video.playbackRate || 1)) : '';
      if (tickEls.length) {
        const n = chapters.filter((c) => c > 0 && c <= t).length;
        if (n !== passed) { passed = n; tickEls.forEach((x, i) => x.classList.toggle('on', i < n)); }
      } else drawTicks();
    }
    function stop(quiet) {
      if (closed) return;
      if (sync && ctl.pid && quiet !== true) SyncPlay.request('Stop');
      saved = report('stop') || saved;
      UI.pop();
    }
    async function settings() {
      const v = await UI.choose('Settings', [
        { label: 'Quality', value: 'q' }, { label: 'Playback speed', value: 's' }, { label: 'Aspect ratio', value: 'a' }, { label: 'Playback info', value: 'i' }]);
      if (v === 'q') {
        const Q = [[0, 'Auto'], [40e6, '40 Mbps'], [20e6, '20 Mbps'], [10e6, '10 Mbps'], [8e6, '8 Mbps'], [4e6, '4 Mbps'], [2e6, '2 Mbps']];
        const q = await UI.choose('Quality', Q.map(([b, l]) => ({ label: l, value: b, on: (o.maxBitrate || 0) === b })));
        if (q !== undefined && q !== (o.maxBitrate || 0)) restart({ maxBitrate: q || undefined });
      } else if (v === 's') {
        const s = await UI.choose('Playback speed', [0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => ({ label: r === 1 ? 'Normal' : r + '×', value: r, on: video.playbackRate === r })));
        if (s !== undefined) video.playbackRate = s;
      } else if (v === 'a') {
        const fit = video.style.objectFit || 'contain';
        const a = await UI.choose('Aspect ratio', [['contain', 'Auto'], ['cover', 'Cover'], ['fill', 'Fill']].map(([f, l]) => ({ label: l, value: f, on: fit === f })));
        if (a !== undefined) video.style.objectFit = a;
      } else if (v === 'i') {
        const vs = (src.MediaStreams || []).find((x) => x.Type === 'Video') || {};
        const as = (src.MediaStreams || []).find((x) => x.Type === 'Audio' && x.Index === (o.audio != null ? o.audio : src.DefaultAudioStreamIndex)) || {};
        await UI.choose('Playback info', [
          'Play method: ' + ({ DirectPlay: 'Direct playing', DirectStream: 'Direct streaming', Transcode: 'Converted by the server' }[method] || method),
          'Container: ' + (src.Container || '?'),
          'Video: ' + [(vs.Codec || '').toUpperCase(), vs.Width && vs.Height ? vs.Width + '×' + vs.Height : '', vs.VideoRangeType || ''].filter(Boolean).join(' · '),
          'Audio: ' + (as.DisplayTitle || as.Codec || '?'),
          'Bitrate: ' + (src.Bitrate ? Math.round(src.Bitrate / 1e5) / 10 + ' Mbps' : '?')
        ].map((l) => ({ label: l, value: null })));
      }
    }
    async function press(a) {
      if (a === 'back') return stop();
      if (a === 'pp') return toggle();
      if (a === 'rw') return seekBy(-skipBack);
      if (a === 'ff') return seekBy(skipFwd);
      if (a === 'prevch' || a === 'nextch') return chapter(a === 'prevch' ? -1 : 1);
      if (a === 'prev') return goEp(prevEp);
      if (a === 'next') return goEp(nextEp);
      if (a === 'fav') return toggleFav();
      if (a === 'settings') return settings();
      if (a === 'sync') return SyncPlay.menu();
      const list = (src && src.MediaStreams) || [];
      if (a === 'audio') {
        const cur0 = o.audio != null ? o.audio : src.DefaultAudioStreamIndex;
        const v = await UI.choose('Audio', list.filter((s) => s.Type === 'Audio').map((s) => ({ label: s.DisplayTitle || s.Language || ('Track ' + s.Index), value: s.Index, on: s.Index === cur0 })));
        if (v !== undefined && v !== cur0) restart({ audio: v });
      }
      if (a === 'subs') {
        const cur0 = o.sub != null ? o.sub : -1;
        const v = await UI.choose('Subtitles', [{ label: 'Off', value: -1, on: cur0 < 0 }].concat(
          list.filter((s) => s.Type === 'Subtitle').map((s) => ({ label: s.DisplayTitle || s.Language || ('Track ' + s.Index), value: s.Index, on: s.Index === cur0 }))));
        if (v !== undefined && v !== cur0) restart({ sub: v });
      }
    }
    // the rows the remote moves through: Back arrow / buttons / time bar (into the buttons = play / pause)
    function rows() { return [[btn('back'), btn('sync')]].concat(skipShown() ? [[skipB]] : [], upOn ? [$$('.ubtn', upn)] : [], [$$('.ctrls .pb', el).filter((b) => !b.hidden), [seekBar]]); }
    function move(k) {
      const a = document.activeElement, R = rows();
      const r = R.findIndex((row) => row.includes(a));
      if (r < 0) return Focus.set(btn('pp'));
      const i = R[r].indexOf(a);
      if (k === 'left' || k === 'right') {
        if (a === seekBar) return seekBy(k === 'left' ? -10 : 10);
        const n = R[r][i + (k === 'right' ? 1 : -1)];
        if (n) Focus.set(n);
        return;
      }
      const to = r + (k === 'down' ? 1 : -1);
      if (to < 0 || to >= R.length) return;
      Focus.set(R[to].includes(btn('pp')) ? btn('pp') : R[to][0]);
    }

    video.addEventListener('loadedmetadata', () => {
      if (pendingSeek && !((method === 'Transcode' || IS_ANDROID) && video.currentTime >= pendingSeek - 2)) video.currentTime = pendingSeek;
    });
    video.addEventListener('playing', () => {
      el.classList.remove('loading'); pendingSeek = 0; ppIcon();
      syncSeeking = false; clearTimeout(bufTimer);
      if (sync && ctl.pid) {
        // first frame: hold here until the whole group is ready
        if (!syncReady) { syncReady = true; video.pause(); SyncPlay.ready(ctl, false); }
        else if (buffering) { buffering = false; SyncPlay.ready(ctl, true); }
      }
      if (!reportTimer) { report('start'); reportTimer = setInterval(() => report('progress'), 10000); }
      clearTimeout(osdTimer); osdTimer = setTimeout(hideOsd, 4000);
    });
    video.addEventListener('waiting', () => {
      el.classList.add('loading');
      // stalled in a group: the others wait (only for a real stall, not one we made by skipping)
      if (sync && ctl.pid && syncReady && !syncSeeking && !video.paused) { clearTimeout(bufTimer); bufTimer = setTimeout(() => { buffering = true; SyncPlay.buffering(ctl); }, 1000); }
    });
    video.addEventListener('seeked', () => {
      pendingSeek = 0;
      if (readyAfterSeek) { readyAfterSeek = false; SyncPlay.ready(ctl, false); }
      if (hold && sync) {
        const h = hold, at = h.when + (h.target - h.pos) * 1000, wait = at - Date.now();
        if (wait > 100) { hold = null; playAtTimer = setTimeout(() => { video.play().catch(() => {}); }, wait); }
        else if (h.tries < 3) ctl.syncCatchUp(h.when, h.pos, h.tries);
        else { hold = null; video.play().catch(() => {}); }
      }
      if (!video.paused) syncSeeking = false; if (reportTimer) report('progress'); });
    video.addEventListener('timeupdate', () => { if (!pendingSeek) { update(); markers(); if (sync && ctl.pid && syncReady && !video.paused && !syncSeeking) SyncPlay.drift(ctl); } });
    // paused: the controls come up and stay
    video.addEventListener('pause', () => { ppIcon(); if (reportTimer && !closed) report('progress'); if (!closed && !video.ended && !(sync && hold)) showOsd(el.contains(document.activeElement) && document.activeElement !== el ? null : btn('pp')); });
    // an episode ended: straight on to the next one of the show (o.queue, from the show page)
    video.addEventListener('ended', () => {
      if (sync && ctl.pid) { if (SyncPlay.hasNext()) SyncPlay.request('NextItem', { PlaylistItemId: ctl.pid }); else stop(true); return; }
      const q = o.queue || [];
      if (closed || !q.length || o.autoNext === false) return stop();
      saved = report('stop') || saved;
      UI.pop();
      const n = q[0], u = n.UserData || {};
      play(n, { start: u.Played ? 0 : (u.PlaybackPositionTicks || 0), queue: q.slice(1) });
    });
    video.addEventListener('error', () => {
      if (closed) return;
      // the TV could not play the file as it is: once more, converted by the server
      if (!triedTranscode && method !== 'Transcode') {
        triedTranscode = true; pendingSeek = pendingSeek || video.currentTime || startSec;
        start(true).catch((e) => { UI.toast('Cannot play: ' + e.message); UI.pop(); });
        return;
      }
      UI.toast('This film could not be played'); stop();
    });
    el.addEventListener('click', (e) => { const b = e.target.closest('.pb'); if (b) { press(b.dataset.a); showOsd(b); } else if (e.target.closest('.seek')) { toggle(); showOsd(seekBar); } });

    screenSaver(false);
    tick(); const clockTimer = setInterval(tick, 10000);
    start(false).catch((e) => { UI.toast('Cannot play: ' + e.message); setTimeout(() => { if (!closed) UI.pop(); }, 0); });

    const ctl = {
      item,
      pid: sync ? sync.pid : null,
      stop,
      time: () => video.currentTime || 0,
      get paused() { return video.paused; },
      // the group's commands: play at a moment (TV clock), pause at a position, seek (then Ready), skip to catch up
      syncPlayAt(when, pos) {
        clearTimeout(playAtTimer); hold = null;
        const lead = when - Date.now();
        if (lead > 150) {
          if (Math.abs(video.currentTime - pos) > 0.05) localSeek(pos);
          playAtTimer = setTimeout(() => { video.play().catch(() => {}); }, lead);
        } else ctl.syncCatchUp(when, pos);
      },
      // the group's moment has passed: wait 2 s further on, paused, and start when the group gets there
      syncCatchUp(when, pos, tries) {
        clearTimeout(playAtTimer);
        const target = pos + (Date.now() - when) / 1000 + 2;
        hold = { when, pos, target, tries: (tries || 0) + 1 };
        video.pause(); localSeek(target);
      },
      syncPause(pos) { clearTimeout(playAtTimer); hold = null; video.pause(); if (Math.abs(video.currentTime - pos) > 0.05) localSeek(pos); },
      syncSeek(pos) {
        clearTimeout(playAtTimer); hold = null; video.pause();
        if (Math.abs(video.currentTime - pos) < 0.1) { SyncPlay.ready(ctl, false); return; }
        readyAfterSeek = true; localSeek(pos);
      },

      pause() { if (!video.paused) toggle(); showOsd(); },
      unpause() { if (video.paused) toggle(); },
      playPause() { toggle(); if (video.paused) showOsd(); },
      seek(t) { seekTo(t); },
      skip(dir) { seekBy(dir < 0 ? -skipBack : skipFwd); },
      next() { const n = nextUp(); if (n) goNext(n); },
      prev() { if (video.currentTime > 10 || !prevEp) seekTo(0); else goEp(prevEp); },
      setAudio(i) { const cur0 = o.audio != null ? o.audio : src && src.DefaultAudioStreamIndex; if (i !== cur0) restart({ audio: i }); },
      setSub(i) { const ok = i < 0 || ((src && src.MediaStreams) || []).some((x) => x.Index === i && x.Type === 'Subtitle'); if (ok && i !== (o.sub != null ? o.sub : -1)) restart({ sub: i }); },
      addToQueue(list, next) { o.queue = next ? list.concat(o.queue || []) : (o.queue || []).concat(list); }
    };
    active = ctl;
    if (sync) SyncPlay.attach(ctl);
    const screen = {
      el,
      fade: false, // (the film starts at once)
      first: () => el,
      onShow() { el.classList.add('osd-on'); Focus.set(btn('pp')); clearTimeout(osdTimer); osdTimer = setTimeout(hideOsd, 4000); },
      onKey(k) {
        if (k === 'back' || k === 'stop') { stop(); return true; }
        // the remote's own play / pause / skip keys work whatever is selected
        if (k === 'playpause') { toggle(); showOsd(); return true; }
        if (k === 'play') { if (video.paused) toggle(); showOsd(); return true; }
        if (k === 'pause') { if (!video.paused) toggle(); showOsd(); return true; }
        if (k === 'rw' || k === 'ff') { seekBy(k === 'rw' ? -skipBack : skipFwd); showOsd(seekBar); return true; }
        const a0 = document.activeElement;
        if (upOn && upn.contains(a0)) {
          const bs = $$('.ubtn', upn), i = bs.indexOf(a0);
          if (k === 'left' || k === 'right') Focus.set(bs[Math.max(0, Math.min(bs.length - 1, i + (k === 'right' ? 1 : -1)))]);
          else if (k === 'ok') a0.click();
          else if (k === 'back') hideUp();
          else showOsd(btn('pp'));
          return true;
        }
        if (k === 'ok' && a0 === skipB) { doSkip(); return true; }
        if (!ON() && a0 === skipB && k !== 'back') { showOsd(btn('pp')); return true; }
        if (!ON()) {
          if (k === 'ok') { toggle(); showOsd(btn('pp')); }
          else if (k === 'left' || k === 'right') { seekBy(k === 'left' ? -10 : 10); showOsd(seekBar); }
          else showOsd(btn('pp'));
          return true;
        }
        if (k === 'ok') {
          const a = document.activeElement;
          if (a === seekBar) toggle();
          else if (a && a.dataset && a.dataset.a) press(a.dataset.a);
          else toggle();
        } else move(k);
        showOsd(document.activeElement);
        return true;
      },
      onClose() {
        closed = true; closes++;
        if (active === ctl) active = null;
        if (sync) SyncPlay.detach(ctl);
        clearTimeout(bufTimer); clearTimeout(syncSeekTimer); clearTimeout(playAtTimer);
        clearInterval(reportTimer); clearTimeout(osdTimer); clearInterval(clockTimer); clearTimeout(skipTimer); clearTimeout(tpTimer);
        video.pause(); video.removeAttribute('src'); video.load();
        if (IS_ANDROID) Native.close();
        if (subUrl) URL.revokeObjectURL(subUrl);
        screenSaver(true);
      }
    };
    return screen;
  }

  return { play, PROFILE, saved: () => saved, current: () => active, closes: () => closes };
})();
