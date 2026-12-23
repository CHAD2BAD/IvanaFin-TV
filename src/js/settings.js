// Settings (Home's Settings pill). IvanaFin OG opens Jellyfin's own settings pages; IvanaFin has its own:
//   Account   - who is signed in, Switch user (every user signed in on this TV is kept), Sign out
//   Home      - which libraries are tiles and their order, the Games tile
//   Playback  - audio language, the file's default audio track, next episode, Up next card, skip lengths,
//               video quality, intros / credits (skip automatically, ask, or leave them)
//   Subtitles - mode, language, size, look, position
//   About     - version and server
// Account also has Approve a device (Quick Connect: another device signs in as this user with a code).
// Languages, modes, next episode, Up next and skip lengths are saved on the server (the user's Jellyfin
// settings and display preferences - the same ones IvanaFin OG / Jellyfin use). Video quality, intros /
// credits and the subtitles' look are this TV's own (Jellyfin keeps those per device too).
const SET_SUB_MODES = [['Default', 'Default'], ['Smart', 'Smart'], ['OnlyForced', 'Only forced'], ['Always', 'Always'], ['None', 'None']];
// this TV's own settings (localStorage)
const IvfPrefs = {
  all() { return store('ivf2-prefs') || {}; },
  get(k, d) { const v = IvfPrefs.all()[k]; return v === undefined ? d : v; },
  set(k, v) { const a = IvfPrefs.all(); a[k] = v; store('ivf2-prefs', a); }
};
const SET_QUALITY = [[0, 'Auto'], [40e6, '40 Mbps'], [20e6, '20 Mbps'], [10e6, '10 Mbps'], [8e6, '8 Mbps'], [4e6, '4 Mbps']];
const SET_SEGMENT = [['AskToSkip', 'Ask to skip'], ['Skip', 'Skip automatically'], ['None', 'Leave them']];
const SET_SKIPS = [5, 10, 15, 20, 30, 60];
const SET_SUB_SIZE = [[0.8, 'Small'], [1, 'Normal'], [1.25, 'Large'], [1.5, 'Extra large']];
const SET_SUB_LOOK = [['shadow', 'Shadow'], ['box', 'Dark box'], ['outline', 'Outline']];
const SET_SUB_POS = [['bottom', 'Bottom'], ['raised', 'A little higher'], ['high', 'Higher']];
let setCultures = null;
function setLanguages() {
  if (!setCultures) setCultures = Api.get('Localization/Cultures').then((l) => (l || []).filter((c) => c.ThreeLetterISOLanguageName)
    .map((c) => ({ code: c.ThreeLetterISOLanguageName, name: c.DisplayName })).sort((a, b) => a.name.localeCompare(b.name)), (e) => { setCultures = null; throw e; });
  return setCultures;
}
function setAvatar(server, userId, tag, name) {
  const u = tag ? Api.url('Users/' + userId + '/Images/Primary', { tag, fillWidth: 240, fillHeight: 240, quality: 90 }, server) : '';
  return '<div class="av"' + (u ? ' style="background-image:url(\'' + esc(u) + '\')"' : '') + '>' + (u ? '' : esc((name || '?').charAt(0).toUpperCase())) + '</div>';
}
// a list screen: rows move with Up / Down (the list slides so the selected row stays in view)
function setList(el, list) {
  let y = 0;
  return function place(row) {
    if (!row) return;
    Focus.set(row);
    const H = el.clientHeight, m = H * 0.12, top = row.offsetTop, rows = list.querySelectorAll('.srow');
    // (the last row: the whole list, so the text under it - About - comes into view too)
    const bottom = row === rows[rows.length - 1] ? list.scrollHeight : top + row.offsetHeight;
    if (bottom - y > H - m) y = bottom - H + m;
    if (top - y < m) y = Math.max(0, top - m);
    list.style.transform = y ? 'translateY(' + (-y) + 'px)' : '';
  };
}

function SettingsScreen() {
  const el = document.createElement('div');
  el.className = 'screen set';
  el.innerHTML = '<div class="list"><h1>Settings</h1><div class="body"><p class="note">Loading…</p></div></div>';
  const list = $('.list', el), body = $('.body', el), place = setList(el, list);
  let conf = null, prefs = null, cfg = null, langs = [], closed = false;
  const onTop = () => !closed && (UI.top() || {}).el === el;

  const row = (act, label, value, extra) => '<button class="srow" data-act="' + act + '">' + (extra || '') + '<span class="sl">' + esc(label) + '</span>' +
    (value != null ? '<span class="sv">' + esc(value) + '</span>' : '') + icon(value === 'On' ? 'toggle_on' : value === 'Off' ? 'toggle_off' : 'chevron_right') + '</button>';
  const onOff = (b) => (b ? 'On' : 'Off');
  const pick = (list, v) => ((list.find((x) => x[0] === v) || list[0])[1]);
  const cp = () => (prefs && prefs.CustomPrefs) || {};
  const skipLen = (k, d) => ((+cp()[k] || d * 1000) / 1000) + ' s';
  // one of a list -> saved (local: this TV; else a Jellyfin display preference)
  async function chooseFrom(title, list, cur) {
    return UI.choose(title, list.map(([v, l]) => ({ label: l, value: v, on: v === cur })));
  }
  async function saveCustom(k, v) {
    const p = await Api.displayPrefs();
    p.CustomPrefs = Object.assign({}, p.CustomPrefs, { [k]: v });
    await Api.saveDisplayPrefs(p);
    prefs = p;
  }
  const LOCAL = { quality: ['Video quality', SET_QUALITY, 'maxBitrate', 0], intro: ['Intros', SET_SEGMENT, 'introAction', 'AskToSkip'], outro: ['Credits', SET_SEGMENT, 'outroAction', 'AskToSkip'],
    subsize: ['Subtitle size', SET_SUB_SIZE, 'subSize', 1], sublook: ['Subtitle look', SET_SUB_LOOK, 'subLook', 'shadow'], subpos: ['Subtitle position', SET_SUB_POS, 'subPos', 'bottom'] };
  const langName = (code) => !code ? 'Any' : ((langs.find((l) => l.code === code) || {}).name || code);
  // (the row last selected: Back from a page opened here finds nothing selected yet when the list is redrawn)
  let lastAct = null;
  el.addEventListener('focusin', (e) => { if (e.target.dataset && e.target.dataset.act) lastAct = e.target.dataset.act; });
  function draw() {
    const a = document.activeElement, at = (el.contains(a) && a.dataset && a.dataset.act) || lastAct;
    const others = Api.accounts().filter((a) => a.userId !== Api.auth.userId).length;
    const me = Api.accounts().find((a) => a.userId === Api.auth.userId) || {};
    body.innerHTML = '<h3>Account</h3>' +
      row('users', Api.auth.userName || '', others ? 'Switch user' : 'Add a user', setAvatar(Api.auth.server, Api.auth.userId, me.tag, Api.auth.userName)) +
      row('qc', 'Approve a device', 'Quick Connect') +
      row('signout', 'Sign out', null) +
      '<h3>Home</h3>' +
      row('tiles', 'Library tiles', cfg.shown.map((v) => v.Name).join(', ') || 'None') +
      row('games', 'Games tile', onOff(cfg.games)) +
      '<h3>Playback</h3>' +
      row('audio', 'Audio language', langName(conf.AudioLanguagePreference)) +
      row('defaudio', 'Always play the default audio track', onOff(conf.PlayDefaultAudioTrack)) +
      row('next', 'Play the next episode automatically', onOff(conf.EnableNextEpisodeAutoPlay !== false)) +
      row('upnext', 'Up next card at the end of an episode', onOff(String(cp().enableNextVideoInfoOverlay).toLowerCase() !== 'false')) +
      row('skipback', 'Skip back', skipLen('skipBackLength', 10)) +
      row('skipfwd', 'Skip forward', skipLen('skipForwardLength', 30)) +
      row('quality', 'Video quality', pick(SET_QUALITY, IvfPrefs.get('maxBitrate', 0))) +
      row('intro', 'Intros', pick(SET_SEGMENT, IvfPrefs.get('introAction', 'AskToSkip'))) +
      row('outro', 'Credits', pick(SET_SEGMENT, IvfPrefs.get('outroAction', 'AskToSkip'))) +
      '<h3>Subtitles</h3>' +
      row('submode', 'Subtitles', (SET_SUB_MODES.find((m) => m[0] === conf.SubtitleMode) || SET_SUB_MODES[0])[1]) +
      row('sublang', 'Subtitle language', langName(conf.SubtitleLanguagePreference)) +
      row('subsize', 'Size', pick(SET_SUB_SIZE, IvfPrefs.get('subSize', 1))) +
      row('sublook', 'Look', pick(SET_SUB_LOOK, IvfPrefs.get('subLook', 'shadow'))) +
      row('subpos', 'Position', pick(SET_SUB_POS, IvfPrefs.get('subPos', 'bottom'))) +
      (IS_ANDROID && Native.Update.on ? '<h3>App</h3>' + row('update', 'Updates', Native.Update.text()) : '') +
      '<h3>About</h3><div class="about">IvanaFin ' + esc(APP_VERSION) + '<br>' + esc(Api.auth.server || '') + '</div>';
    place($('[data-act="' + at + '"]', body) || $('.srow', body));
  }
  async function load() {
    cfg = await HomeCfg.load();
    conf = cfg.conf; prefs = cfg.prefs;
    langs = await setLanguages().catch(() => []);
    if (onTop()) draw(); // (else drawn when Back shows it again: drawing selects a row, and Library tiles on top lost its own)
  }
  // the user's Jellyfin settings: read fresh, change one thing, save
  async function saveConf(change) {
    const u = await Api.user(true), c = Object.assign({}, u.Configuration);
    change(c);
    await Api.saveConfig(c);
    conf = c;
  }
  async function chooseLang(title, cur) {
    if (!langs.length) { UI.toast('Couldn\'t read the languages'); return undefined; }
    // the common ones first (the full list starts with "Abkhazian, Achinese, ..."), then all the rest A-Z
    const top = ['eng', 'spa', 'fre', 'fra', 'ger', 'deu', 'ita', 'por', 'dut', 'nld', 'swe', 'nor', 'dan', 'fin', 'pol', 'rus', 'jpn', 'kor', 'chi', 'zho', 'hin', 'ara'];
    const rank = (l) => { const i = top.indexOf(l.code); return i < 0 ? 999 : i; };
    const first = langs.filter((l) => rank(l) < 999).sort((a, b) => rank(a) - rank(b)), rest = langs.filter((l) => rank(l) === 999);
    return UI.choose(title, [{ label: 'Any', value: '', on: !cur }].concat(first.concat(rest).map((l) => ({ label: l.name, value: l.code, on: l.code === cur }))));
  }
  async function press(b) {
    const act = b.dataset.act;
    try {
      if (act === 'users') return UI.push(UsersScreen());
      if (act === 'qc') return UI.push(ApproveScreen());
      if (act === 'update') {
        const U = Native.Update;
        if (U.state === 'checking' || U.state === 'loading') return;
        U.changed = () => { if (conf && onTop()) draw(); };
        if (U.state !== 'new') U.check(); //
        else if (await UI.choose('IvanaFin ' + U.version, [{ label: 'Download and install', value: 1 }, { label: 'Not now', value: 0 }])) U.install();
        if (!closed) draw();
        return;
      }
      if (LOCAL[act]) {
        const [t, list, k, d] = LOCAL[act], v = await chooseFrom(t, list, IvfPrefs.get(k, d));
        if (v !== undefined) { IvfPrefs.set(k, v); draw(); }
        return;
      }
      if (act === 'upnext') { await saveCustom('enableNextVideoInfoOverlay', String(cp().enableNextVideoInfoOverlay).toLowerCase() === 'false' ? 'True' : 'False'); return draw(); }
      if (act === 'skipback' || act === 'skipfwd') {
        const k = act === 'skipback' ? 'skipBackLength' : 'skipForwardLength', cur = (+cp()[k] || (act === 'skipback' ? 10000 : 30000)) / 1000;
        const v = await chooseFrom(act === 'skipback' ? 'Skip back' : 'Skip forward', SET_SKIPS.map((n) => [n, n + ' seconds']), cur);
        if (v !== undefined) { await saveCustom(k, String(v * 1000)); draw(); }
        return;
      }
      if (act === 'signout') {
        const v = await UI.choose('Sign out ' + (Api.auth.userName || '') + '?', [{ label: 'Sign out', value: true }, { label: 'Cancel', value: false }], 1);
        if (!v) return;
        Audio2.stop();
        Api.signOut();
        UI.reset(Api.accounts().length ? UsersScreen() : ConnectScreen());
        return;
      }
      if (act === 'tiles') return UI.push(TilesScreen(() => { HomeCfg.dirty = true; load(); }));
      if (act === 'games') {
        const p = await Api.displayPrefs();
        p.CustomPrefs = Object.assign({}, p.CustomPrefs, { ivfGames: cfg.games ? '0' : '1' });
        await Api.saveDisplayPrefs(p);
        cfg.games = !cfg.games; HomeCfg.dirty = true;
        return draw();
      }
      if (act === 'audio') { const v = await chooseLang('Audio language', conf.AudioLanguagePreference); if (v !== undefined) { await saveConf((c) => { c.AudioLanguagePreference = v || null; }); draw(); } return; }
      if (act === 'sublang') { const v = await chooseLang('Subtitle language', conf.SubtitleLanguagePreference); if (v !== undefined) { await saveConf((c) => { c.SubtitleLanguagePreference = v || null; }); draw(); } return; }
      if (act === 'submode') {
        const v = await UI.choose('Subtitles', SET_SUB_MODES.map((m) => ({ label: m[1], value: m[0], on: m[0] === conf.SubtitleMode })));
        if (v !== undefined) { await saveConf((c) => { c.SubtitleMode = v; }); draw(); }
        return;
      }
      if (act === 'defaudio') { await saveConf((c) => { c.PlayDefaultAudioTrack = !c.PlayDefaultAudioTrack; }); return draw(); }
      if (act === 'next') { await saveConf((c) => { c.EnableNextEpisodeAutoPlay = c.EnableNextEpisodeAutoPlay === false; }); return draw(); }
    } catch (e) { console.warn(e); UI.toast('Couldn\'t save that - try again'); }
  }

  load().catch((e) => { console.warn(e); body.innerHTML = '<p class="note">Couldn\'t read your settings.</p>'; });
  return {
    el,
    first: () => $('.srow', body) || el,
    onKey(k) {
      const rows = $$('.srow', body), i = rows.indexOf(document.activeElement);
      if (k === 'up' || k === 'down') { place(rows[i < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, i + (k === 'down' ? 1 : -1)))]); return true; }
      if (k === 'left' || k === 'right') return true;
      if (k === 'ok' && i >= 0) { press(rows[i]); return true; }
      return false;
    },
    onShow(back) { if (back && cfg) draw(); },
    onClose() { closed = true; }
  };
}

// Library tiles: OK on a library = show / hide it, move it up or down. Saved as the user's Jellyfin
// "My media" order and ticks (OrderedViews / MyMediaExcludes), as Jellyfin's own Settings > Home does.
function TilesScreen(changed) {
  const el = document.createElement('div');
  el.className = 'screen set';
  el.innerHTML = '<div class="list"><h1>Library tiles</h1><p class="note">The libraries shown on Home, in this order. OK on one to show or hide it, or move it.</p><div class="body"><p class="note">Loading…</p></div></div>';
  const list = $('.list', el), body = $('.body', el), place = setList(el, list);
  let views = [], hidden = {}, closed = false, keepGames = false;
  function draw(at) {
    body.innerHTML = views.map((v, i) => '<button class="srow" data-i="' + i + '">' + icon(hidden[v.Id] ? 'check_box_outline_blank' : 'check_box') +
      '<span class="sl">' + esc(v.Name) + '</span><span class="sv">' + (hidden[v.Id] ? 'Hidden' : 'On Home') + '</span></button>').join('');
    place($$('.srow', body)[at || 0]);
  }
  async function save() {
    const u = await Api.user(true), c = Object.assign({}, u.Configuration);
    const ids = views.map((v) => v.Id);
    c.OrderedViews = ids.concat((c.OrderedViews || []).filter((id) => ids.indexOf(id) < 0));
    c.MyMediaExcludes = ids.filter((id) => hidden[id]);
    if (keepGames) {
      const p = await Api.displayPrefs();
      p.CustomPrefs = Object.assign({}, p.CustomPrefs, { ivfGames: '1' });
      await Api.saveDisplayPrefs(p);
      keepGames = false;
    }
    await Api.saveConfig(c);
    changed();
  }
  HomeCfg.load().then((cfg) => {
    if (closed) return;
    // (never changed: the tiles were Home's own picks - the rest start hidden, so Home looks the same)
    // (and Games was there only as a new user's tile: saved with the first change, so it stays)
    keepGames = cfg.games && !cfg.changed;
    const shownIds = cfg.shown.map((v) => v.Id);
    views = cfg.shown.concat(cfg.all.filter((v) => shownIds.indexOf(v.Id) < 0));
    views.forEach((v) => { if (shownIds.indexOf(v.Id) < 0) hidden[v.Id] = true; });
    draw(0);
  }).catch(() => { body.innerHTML = '<p class="note">Couldn\'t read your libraries.</p>'; });
  async function press(i) {
    const v = views[i];
    const opts = [{ label: hidden[v.Id] ? 'Show on Home' : 'Hide from Home', value: 'toggle' }];
    if (i > 0) opts.push({ label: 'Move up', value: 'up' });
    if (i < views.length - 1) opts.push({ label: 'Move down', value: 'down' });
    const a = await UI.choose(v.Name, opts, 0);
    if (a === undefined) return;
    let at = i;
    if (a === 'toggle') hidden[v.Id] = !hidden[v.Id];
    else { at = i + (a === 'up' ? -1 : 1); views.splice(i, 1); views.splice(at, 0, v); }
    if (!views.some((x) => !hidden[x.Id])) { hidden[v.Id] = false; UI.toast('Keep at least one library on Home'); }
    draw(at);
    try { await save(); } catch (e) { UI.toast('Couldn\'t save that - try again'); }
  }
  return {
    el,
    first: () => $('.srow', body) || el,
    onKey(k) {
      const rows = $$('.srow', body), i = rows.indexOf(document.activeElement);
      if (k === 'up' || k === 'down') { place(rows[i < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, i + (k === 'down' ? 1 : -1)))]); return true; }
      if (k === 'left' || k === 'right') return true;
      if (k === 'ok' && i >= 0) { press(i); return true; }
      return false;
    },
    onClose() { closed = true; }
  };
}

// Who's watching: every user signed in on this TV (OK = switch to them at once) + Add a user
function UsersScreen() {
  const el = document.createElement('div');
  el.className = 'screen set users';
  const accs = Api.accounts();
  el.innerHTML = '<h1>Who\'s watching?</h1><div class="people">' + accs.map((a, i) =>
    '<button class="who" data-i="' + i + '">' + setAvatar(a.server, a.userId, a.tag, a.userName) + '<span class="nm">' + esc(a.userName) + '</span>' +
    (a.userId === Api.auth.userId ? '<span class="cur">Signed in</span>' : '') + '</button>').join('') +
    '<button class="who add">' + '<div class="av">' + icon('add') + '</div><span class="nm">Add a user</span></button></div>';
  async function press(b) {
    if (b.classList.contains('add')) return UI.push(AddUserScreen(Api.auth.server || (accs[0] && accs[0].server)));
    const a = accs[+b.dataset.i];
    if (a.userId === Api.auth.userId && Api.signedIn()) return UI.stackSize() > 1 ? UI.pop() : UI.reset(HomeScreen());
    const prev = Api.signedIn() ? Api.accounts().find((x) => x.userId === Api.auth.userId) : null;
    Api.use(a);
    try { await Api.user(true); } catch (e) {
      // its sign-in ran out (the server answered 401 and the account was forgotten): back to who it was
      if (prev) Api.use(prev);
      UI.toast(a.userName + ' needs to sign in again');
      return UI.push(AddUserScreen(a.server, a.userName));
    }
    Audio2.stop();
    location.reload(); // start again as this user (nothing of the last user's kept in memory)
  }
  return {
    el,
    first: () => $('.who', el),
    onKey(k) {
      const b = $$('.who', el), i = b.indexOf(document.activeElement);
      if (k === 'left' || k === 'right') { Focus.set(b[Math.max(0, Math.min(b.length - 1, i + (k === 'right' ? 1 : -1)))]); return true; }
      if (k === 'up' || k === 'down') return true;
      if (k === 'ok' && i >= 0) { press(b[i]); return true; }
      // signed out with other users kept: Back leaves the app (there is nothing underneath)
      return false;
    }
  };
}

// Add a user: the server's users (those not hidden) -> password; or type a name; or Quick Connect
// Approve a device: another device chooses Quick Connect and shows a code; typed here, it signs in as this
// user (Jellyfin's Settings > Quick Connect, as in IvanaFin OG)
function ApproveScreen() {
  const el = document.createElement('div');
  el.className = 'screen set users';
  el.innerHTML = '<h1>Approve a device</h1><p class="note">On the other device choose Quick Connect, then type the code it shows here.</p>' +
    '<div class="form"><input type="text" id="qc-code" placeholder="Code" autocomplete="off" spellcheck="false" inputmode="numeric" maxlength="10">' +
    '<button class="pill" id="qc-go">' + icon('check') + 'Approve</button><div class="err"></div></div>';
  const input = $('#qc-code', el), err = $('.err', el);
  async function approve() {
    const code = input.value.replace(/\s+/g, '');
    if (!code) { err.textContent = 'Type the code first'; Focus.set(input); return; }
    err.textContent = 'Approving…';
    try {
      await Api.post('QuickConnect/Authorize', { code, userId: Api.auth.userId });
      err.textContent = 'Approved - the other device is signing in as ' + (Api.auth.userName || 'you');
      input.value = '';
    } catch (e) {
      err.textContent = /HTTP (400|404)/.test(e.message) ? 'That code wasn\'t found - check it and try again' : /HTTP 401|HTTP 403/.test(e.message) ? 'Quick Connect is turned off on the server' : 'Couldn\'t approve: ' + e.message;
    }
  }
  return {
    el,
    first: () => input,
    onKey(k) {
      const a = document.activeElement;
      if (a === input && k === 'ok') { Focus.set($('#qc-go', el)); return true; }
      if (a && a.id === 'qc-go' && k === 'ok') { approve(); return true; }
      if (k === 'up' || k === 'down') { Focus.set(a === input ? $('#qc-go', el) : input); return true; }
      return false;
    }
  };
}

function AddUserScreen(server, name) {
  const el = document.createElement('div');
  el.className = 'screen set users';
  let closed = false;
  function pick(users) {
    el.innerHTML = '<h1>Add a user</h1><div class="people">' + users.map((u, i) =>
      '<button class="who" data-i="' + i + '">' + setAvatar(server, u.Id, u.PrimaryImageTag, u.Name) + '<span class="nm">' + esc(u.Name) + '</span></button>').join('') +
      '</div><div class="pills"><button class="pill" data-act="name">' + icon('keyboard') + 'Type a user name</button>' +
      '<button class="pill" data-act="qc">' + icon('qr_code') + 'Quick Connect</button></div>';
    el._users = users;
    Focus.set($('.who', el) || $('.pill', el));
  }
  function password(u) {
    el.innerHTML = '<h1>' + (u ? esc(u) : 'Sign in') + '</h1><div class="form">' +
      (u ? '' : '<input type="text" id="au-name" placeholder="User name" autocomplete="off" spellcheck="false">') +
      '<input type="password" id="au-pw" placeholder="Password" autocomplete="off">' +
      '<button class="pill" id="au-go">' + icon('login') + 'Sign in</button><div class="err"></div></div>';
    el._name = u;
    Focus.set($('input', el));
  }
  async function signIn() {
    const n = el._name || ($('#au-name', el) || {}).value || '', err = $('.err', el);
    if (!n.trim()) { err.textContent = 'Enter the user name'; return; }
    err.textContent = 'Signing in…';
    try {
      await Api.signIn(server, n.trim(), $('#au-pw', el).value);
      Audio2.stop();
      location.reload();
    } catch (e) { err.textContent = /HTTP 401/.test(e.message) ? 'Wrong user name or password' : 'Couldn\'t sign in: ' + e.message; }
  }
  el.innerHTML = '<h1>Add a user</h1><p class="note">Loading…</p>';
  if (name) password(name);
  else Api.publicUsers(server).then((l) => { if (!closed) pick(l || []); }, () => { if (!closed) pick([]); });
  return {
    el,
    first: () => $('button, input', el) || el,
    onKey(k) {
      const a = document.activeElement;
      if (a && a.tagName === 'INPUT') {
        if (k === 'ok') { const ins = $$('input', el), i = ins.indexOf(a); if (ins[i + 1]) Focus.set(ins[i + 1]); else Focus.set($('#au-go', el)); return true; }
        return false;
      }
      if (k === 'ok' && a) {
        if (a.id === 'au-go') { signIn(); return true; }
        if (a.classList.contains('who')) { password(el._users[+a.dataset.i].Name); return true; }
        if (a.dataset.act === 'name') { password(null); return true; }
        if (a.dataset.act === 'qc') { UI.push(ConnectScreen({ server, add: true })); return true; }
      }
      return false;
    },
    onClose() { closed = true; }
  };
}
