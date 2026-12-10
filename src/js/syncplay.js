// SyncPlay: watch together with other Jellyfin apps, in step (IvanaFin OG = jellyfin-web's SyncPlay). The groups
// button (Home, and top right in the player) joins / makes / leaves a group. In a group the server runs the
// shared queue: playing something here asks the server (SetNewQueue) and everyone starts it; pause, play, seek,
// stop and next go to the group and come back as commands with a time to act at (server time - the clocks are
// compared with GetUtcTime). The player loads paused, says Ready, and starts when the server says Unpause;
// it says Buffering when it stalls. Starting late (joining a group that is playing) or more than 0.75 s out of
// step: it jumps 2 s on, waits there paused and starts at the moment the group gets there. (Playing faster /
// slower to catch up, as jellyfin-web does, stalls the S90D's picture at every change - tried 2026-12-06.)
const SyncPlay = (() => {
  let group = null, offset = 0, rtt = 0, pingTimer = 0, queue = null, last = null, player = null, lastFix = 0, cleared = false;
  const subs = [];
  const emit = () => subs.forEach((f) => { try { f(); } catch (e) { /* a closed screen */ } });
  const fixIso = (s) => String(s || '').replace(/(\.\d{3})\d+/, '$1');
  const toLocal = (iso) => Date.parse(fixIso(iso)) - offset; // a server time -> this TV's clock (ms)
  const nowIso = () => new Date(Date.now() + offset).toISOString();
  const request = (name, body) => Api.post('SyncPlay/' + name, null, body || {}).catch((e) => { console.warn('SyncPlay ' + name, e); });

  // ---- clocks: the server's time against the TV's (NTP-style; the best of a few tries) ----
  async function measure() {
    const t0 = Date.now(), r = await Api.get('GetUtcTime'), t3 = Date.now();
    const t1 = Date.parse(fixIso(r.RequestReceptionTime)), t2 = Date.parse(fixIso(r.ResponseTransmissionTime));
    return { offset: ((t1 - t0) + (t2 - t3)) / 2, rtt: (t3 - t0) - (t2 - t1) };
  }
  async function timeSync(n) {
    let best = null;
    for (let i = 0; i < (n || 1); i++) { try { const m = await measure(); if (!best || m.rtt < best.rtt) best = m; } catch (e) { /* try again */ } }
    if (best) { offset = best.offset; rtt = best.rtt; }
  }

  // ---- what the server sends ----
  Remote.on('open', () => {
    // a fresh start of the app: no group left over from last time (the server would wait for this TV)
    if (!cleared) { cleared = true; request('Leave'); }
  });
  Remote.on('SyncPlayGroupUpdate', (u) => {
    const d = u && u.Data;
    switch (u && u.Type) {
      case 'GroupJoined':
        group = d; emit();
        UI.toast('Joined the SyncPlay group "' + (d.GroupName || '') + '"');
        timeSync(5);
        clearInterval(pingTimer);
        pingTimer = setInterval(() => { timeSync(1).then(() => request('Ping', { Ping: Math.round(rtt) })); }, 30000);
        // made a group while watching something: the group takes it on, from here
        setTimeout(() => {
          const p = Player.current();
          if (group && p && !p.pid && !(queue && queue.Playlist && queue.Playlist.length)) {
            request('SetNewQueue', { PlayingQueue: [p.item.Id], PlayingItemPosition: 0, StartPositionTicks: Math.round(p.time() * 1e7) });
          }
        }, 1500);
        break;
      case 'UserJoined': UI.toast(d + ' joined the group'); break;
      case 'UserLeft': UI.toast(d + ' left the group'); break;
      case 'GroupLeft': case 'NotInGroup': case 'GroupDoesNotExist':
        if (group) UI.toast(u.Type === 'GroupDoesNotExist' ? 'That SyncPlay group no longer exists' : 'Left the SyncPlay group');
        left();
        break;
      case 'CreateGroupDenied': case 'JoinGroupDenied': UI.toast('This user is not allowed to use SyncPlay'); break;
      case 'LibraryAccessDenied': UI.toast('Someone in the group cannot see this title'); break;
      case 'PlayQueue': playQueue(d); break;
    }
  });
  Remote.on('SyncPlayCommand', (c) => {
    if (!group || !c) return;
    last = c;
    const p = player;
    if (!p || (c.PlaylistItemId && p.pid !== c.PlaylistItemId)) return;
    const when = toLocal(c.When), pos = (c.PositionTicks || 0) / 1e7;
    if (c.Command === 'Unpause') p.syncPlayAt(when, pos);
    else if (c.Command === 'Pause') p.syncPause(pos);
    else if (c.Command === 'Seek') p.syncSeek(pos);
    else if (c.Command === 'Stop') p.stop(true);
  });
  function left() {
    group = null; queue = null; last = null; clearInterval(pingTimer); pingTimer = 0;
    if (player) player.pid = null; // (a film playing goes on, on its own)
    player = null;
    emit();
  }

  // the group's queue changed: start its current item here (unless that is what is playing)
  function playQueue(q) {
    queue = q;
    const cur = q && q.Playlist && q.Playlist[q.PlayingItemIndex];
    if (!cur) { if (player) player.stop(true); return; }
    if (player && player.pid === cur.PlaylistItemId) return;
    Api.item(cur.ItemId).then((it) => {
      if (!group || queue !== q) return;
      UI.closeDialogs();
      Audio2.stop();
      if (Player.current()) Player.current().stop(true);
      Player.play(it, { start: q.StartPositionTicks || 0, sync: { pid: cur.PlaylistItemId }, queue: [] });
    }, () => UI.toast('Could not load what the group is playing'));
  }

  // ---- from the player ----
  function attach(p) { player = p; lastFix = 0; }
  function detach(p) { if (player === p) player = null; }
  const state = (p, playing) => ({ When: nowIso(), PositionTicks: Math.round(p.time() * 1e7), IsPlaying: playing, PlaylistItemId: p.pid });
  function ready(p, playing) { if (group && p.pid) request('Ready', state(p, !!playing)); }
  function buffering(p) { if (group && p.pid) request('Buffering', state(p, true)); }
  // checked as it plays: where the group is now, against here (at most every 15 s). The S90D's video time reads
  // a steady 0.4-0.65 s ahead after every start, even one from a still picture (its picture pipeline): that
  // steady part is learnt (bias, kept on the TV) and only drift beyond it is corrected.
  let bias = +(store('ivf2-sync-bias') || 0), sampled = null;
  function drift(p) {
    if (!last || last.Command !== 'Unpause' || last.PlaylistItemId !== p.pid) return;
    const t0 = toLocal(last.When), now = Date.now();
    if (now - t0 < 3000 || now < lastFix) return;
    const ahead = p.time() - (last.PositionTicks / 1e7 + (now - t0) / 1000);
    if (sampled !== last && Math.abs(ahead) < 1.5) { sampled = last; bias = bias ? bias * 0.7 + ahead * 0.3 : ahead; store('ivf2-sync-bias', Math.round(bias * 1000) / 1000); }
    if (Math.abs(ahead - bias) > 0.75) { lastFix = now + 15000; p.syncCatchUp(t0, last.PositionTicks / 1e7); }
  }
  const hasNext = () => !!(queue && queue.Playlist && queue.PlayingItemIndex < queue.Playlist.length - 1);
  // something chosen to play while in a group: the whole group plays it
  function playHere(item, o) {
    const ids = [item.Id].concat(((o && o.queue) || []).map((x) => x.Id));
    request('SetNewQueue', { PlayingQueue: ids, PlayingItemPosition: 0, StartPositionTicks: (o && o.start) || 0 });
  }

  // ---- the groups button ----
  async function menu() {
    if (group) {
      const v = await UI.choose('SyncPlay: ' + (group.GroupName || ''), [
        { label: 'Leave the group', value: 'leave' },
        { label: 'In it: ' + (group.Participants || []).join(', '), value: null }]);
      if (v === 'leave') request('Leave');
      return;
    }
    let list = [];
    try { list = (await Api.get('SyncPlay/List')) || []; } catch (e) { UI.toast('SyncPlay is not available'); return; }
    const v = await UI.choose('SyncPlay', list.map((g) => ({ label: 'Join ' + g.GroupName + (g.Participants && g.Participants.length ? ' (' + g.Participants.join(', ') + ')' : ''), value: g.GroupId }))
      .concat([{ label: 'New group', value: '+' }]));
    if (v === '+') request('New', { GroupName: (Api.auth.userName || 'IvanaFin') + '\'s group' });
    else if (v) request('Join', { GroupId: v });
  }

  return {
    menu, attach, detach, ready, buffering, drift, hasNext, playHere, request,
    inGroup: () => !!group, get group() { return group; },
    // (for testing: how far this TV is from where the group should be, in s; + = ahead)
    debug() { const p = player; if (!p || !last) return null; return { offset, rtt, bias, cmd: last.Command, ahead: p.time() - (last.PositionTicks / 1e7 + (Date.now() - toLocal(last.When)) / 1000) }; }, on: (f) => { subs.push(f); return () => { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); }; }
  };
})();
