// Remote control from a phone or another Jellyfin app, as IvanaFin OG (jellyfin-web): the TV tells the server
// what it can do and keeps a live connection (WebSocket) open, so it shows up under "Play on" in the Jellyfin
// apps; what comes in is acted on here - play something, pause / seek / stop / next, change the audio or
// subtitle track, move around the menus, open a page, show a message. SyncPlay's messages come through here too.
const Remote = (() => {
  const COMMANDS = ['MoveUp', 'MoveDown', 'MoveLeft', 'MoveRight', 'Select', 'Back', 'GoHome', 'GoToSettings', 'GoToSearch',
    'DisplayContent', 'DisplayMessage', 'SetAudioStreamIndex', 'SetSubtitleStreamIndex', 'SetRepeatMode', 'SetShuffleQueue', 'PlayState', 'PlayNext', 'PlayMediaSource'];
  let ws = null, forToken = '', keepTimer = 0, retryTimer = 0, retries = 0;
  const listeners = {}; // MessageType -> [f(Data)] (SyncPlay)

  function on(type, f) { (listeners[type] = listeners[type] || []).push(f); }
  function send(type, data) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(data === undefined ? { MessageType: type } : { MessageType: type, Data: data })); }

  function shut() {
    clearInterval(keepTimer); keepTimer = 0; clearTimeout(retryTimer);
    if (ws) { ws.onclose = ws.onmessage = ws.onerror = null; try { ws.close(); } catch (e) { /* */ } ws = null; }
  }
  // (this server refuses the old api_key= here: ApiKey=)
  // (called at start and every 30 s: connects when signed in, again after a drop or another user)
  function check() {
    if (!Api.signedIn()) { forToken = ''; return shut(); }
    if (ws && forToken === Api.auth.token && ws.readyState <= 1) return;
    shut();
    forToken = Api.auth.token;
    Api.post('Sessions/Capabilities/Full', null, {
      PlayableMediaTypes: ['Audio', 'Video'], SupportedCommands: COMMANDS, SupportsMediaControl: true, SupportsPersistentIdentifier: true
    }).catch(() => {});
    try {
      ws = new WebSocket(Api.auth.server.replace(/^http/i, 'ws') + '/socket?ApiKey=' + encodeURIComponent(Api.auth.token) + '&deviceId=' + encodeURIComponent(Api.deviceId));
    } catch (e) { ws = null; return; }
    ws.onopen = () => { retries = 0; (listeners.open || []).forEach((f) => f()); };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } handle(m.MessageType, m.Data); };
    ws.onclose = () => { ws = null; clearInterval(keepTimer); keepTimer = 0; retryTimer = setTimeout(check, Math.min(30000, 2000 * ++retries)); };
  }

  function handle(type, d) {
    (listeners[type] || []).forEach((f) => { try { f(d); } catch (e) { console.error(e); } });
    if (type === 'ForceKeepAlive') { clearInterval(keepTimer); keepTimer = setInterval(() => send('KeepAlive'), Math.max(5, (+d || 60) * 0.5) * 1000); send('KeepAlive'); return; }
    if (type === 'Play') return playCmd(d).catch((e) => UI.toast('Could not play that: ' + e.message));
    if (type === 'Playstate') return playstate(d || {});
    if (type === 'GeneralCommand') return general(d || {});
  }

  // ---- Play: start these items here (PlayNow / PlayShuffle), or add them after / at the end (PlayNext / PlayLast) ----
  async function playCmd(d) {
    const ids = (d && d.ItemIds) || [];
    if (!ids.length) return;
    const r = await Api.items({ Ids: ids.join(','), Fields: 'MediaSources,Chapters', EnableUserData: true });
    const by = {};
    (r.Items || []).forEach((x) => { by[x.Id] = x; });
    let list = ids.map((id) => by[id]).filter(Boolean);
    // a folder (season, album, playlist...): what is in it
    if (list.length === 1 && list[0].IsFolder) {
      const f = list[0];
      const q = f.Type === 'Series' || f.Type === 'Season' ? { ParentId: f.Id, Recursive: true, IncludeItemTypes: 'Episode', SortBy: 'ParentIndexNumber,IndexNumber,SortName' }
        : { ParentId: f.Id, Recursive: true, MediaTypes: 'Audio,Video', SortBy: f.Type === 'Playlist' ? '' : 'ParentIndexNumber,IndexNumber,SortName' };
      list = ((await Api.items(Object.assign(q, { Fields: 'MediaSources', EnableUserData: true }))).Items || []);
    }
    if (!list.length) return;
    const cmd = d.PlayCommand || 'PlayNow';
    if (cmd === 'PlayNext' || cmd === 'PlayLast') {
      const p = Player.current();
      if (p && list[0].MediaType !== 'Audio') { p.addToQueue(list, cmd === 'PlayNext'); UI.toast(list.length === 1 ? 'Added to the queue: ' + list[0].Name : list.length + ' added to the queue'); return; }
      if (Audio2.active && list[0].MediaType === 'Audio') { (cmd === 'PlayNext' ? list.slice().reverse() : list).forEach((t) => Audio2.add(t, cmd === 'PlayNext')); UI.toast('Added to Up next'); return; }
    }
    let at = Math.max(0, Math.min(list.length - 1, d.StartIndex || 0));
    UI.closeDialogs();
    if (list[at].MediaType === 'Audio') {
      const songs = list.filter((x) => x.MediaType === 'Audio');
      at = Math.max(0, songs.indexOf(list[at]));
      if (Player.current()) Player.current().stop();
      muPlay(songs, at, null, { shuffle: cmd === 'PlayShuffle' });
      return;
    }
    let vids = list.filter((x) => x.MediaType === 'Video');
    at = Math.max(0, vids.indexOf(list[at]));
    if (cmd === 'PlayShuffle') { vids = vids.slice().sort(() => Math.random() - 0.5); at = 0; }
    Audio2.stop();
    if (Player.current()) Player.current().stop();
    const o = { start: d.StartPositionTicks || 0, queue: vids.length > 1 ? vids.slice(at + 1) : undefined };
    if (d.MediaSourceId && d.MediaSourceId !== vids[at].Id) o.source = d.MediaSourceId;
    if (d.AudioStreamIndex != null) o.audio = d.AudioStreamIndex;
    if (d.SubtitleStreamIndex != null) o.sub = d.SubtitleStreamIndex;
    Player.play(vids[at], o);
  }

  // ---- Playstate: pause / play / stop / seek / next / previous of what is playing ----
  function playstate(d) {
    const c = d.Command, p = Player.current();
    if (p) {
      if (c === 'Stop') p.stop();
      else if (c === 'Pause') p.pause();
      else if (c === 'Unpause') p.unpause();
      else if (c === 'PlayPause') p.playPause();
      else if (c === 'Seek') p.seek((d.SeekPositionTicks || 0) / 1e7);
      else if (c === 'NextTrack') p.next();
      else if (c === 'PreviousTrack') p.prev();
      else if (c === 'Rewind') p.skip(-1);
      else if (c === 'FastForward') p.skip(1);
      return;
    }
    if (!Audio2.active) return;
    if (c === 'Stop') Audio2.stop();
    else if (c === 'Pause') { if (!Audio2.paused) Audio2.playPause(); }
    else if (c === 'Unpause') { if (Audio2.paused) Audio2.playPause(); }
    else if (c === 'PlayPause') Audio2.playPause();
    else if (c === 'Seek') Audio2.seek((d.SeekPositionTicks || 0) / 1e7);
    else if (c === 'NextTrack') Audio2.next();
    else if (c === 'PreviousTrack') Audio2.prev();
    else if (c === 'Rewind') Audio2.seek(Audio2.time - 10);
    else if (c === 'FastForward') Audio2.seek(Audio2.time + 30);
  }

  // ---- GeneralCommand: keys, pages, messages, tracks ----
  const KEYS = { MoveUp: 'up', MoveDown: 'down', MoveLeft: 'left', MoveRight: 'right', Select: 'ok', Back: 'back' };
  function general(d) {
    const n = d.Name, a = d.Arguments || {}, p = Player.current();
    if (KEYS[n]) return UI.key(KEYS[n]);
    if (n === 'DisplayMessage') return UI.toast([a.Header, a.Text].filter(Boolean).join(': '));
    if (n === 'SetAudioStreamIndex') { if (p) p.setAudio(+a.Index); return; }
    if (n === 'SetSubtitleStreamIndex') { if (p) p.setSub(+a.Index); return; }
    if (n === 'GoHome') { UI.closeDialogs(); if (p) p.stop(); while (UI.stackSize() > 1) UI.pop(); return; }
    if (n === 'GoToSettings') { UI.closeDialogs(); return UI.push(SettingsScreen()); }
    if (n === 'GoToSearch') { UI.closeDialogs(); return UI.push(SearchScreen()); }
    if (n === 'DisplayContent') return display(a.ItemId, a.ItemType);
    if (n === 'SetRepeatMode' && Audio2.active) {
      const want = { RepeatNone: 'off', RepeatAll: 'all', RepeatOne: 'one' }[a.RepeatMode];
      for (let i = 0; want && Audio2.repeat !== want && i < 3; i++) Audio2.cycleRepeat();
      return;
    }
    if (n === 'SetShuffleQueue' && Audio2.active) { if ((a.ShuffleMode === 'Shuffle') !== Audio2.shuffle) Audio2.toggleShuffle(); }
  }
  // open an item's page (the phone's "show on the TV")
  async function display(id, type) {
    if (!id) return;
    const it = type ? { Id: id, Type: type } : await Api.item(id);
    const t = it.Type;
    let scr = null;
    if (t === 'Movie') scr = FilmScreen(id);
    else if (t === 'Series') scr = ShowScreen(id);
    else if (t === 'Season' || t === 'Episode') {
      const full = it.SeriesId ? it : await Api.item(id);
      scr = ShowScreen(full.SeriesId, t === 'Season' ? { seasonId: id } : { seasonId: full.SeasonId, episodeId: id });
    } else if (t === 'Person') scr = PersonScreen(id, it.Name);
    else if (t === 'MusicAlbum') scr = AlbumScreen(id);
    else if (t === 'MusicArtist') scr = ArtistScreen(id);
    if (!scr) return;
    UI.closeDialogs();
    if (Player.current()) Player.current().stop();
    UI.push(scr);
  }

  return { check, on, send, get connected() { return !!(ws && ws.readyState === 1); } };
})();
