// Talks to the Jellyfin server directly (its REST API) - no jellyfin-web.
const Api = (() => {
  const AUTH_KEY = 'ivf2-auth';
  let auth = store(AUTH_KEY) || {}; // { server, token, userId, userName }
  let deviceId = store('ivf2-device');
  if (!deviceId) { deviceId = 'ivf2-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); store('ivf2-device', deviceId); }

  function header(token) {
    let h = 'MediaBrowser Client="IvanaFin", Device="' + Platform.name + '", DeviceId="' + deviceId + '", Version="' + APP_VERSION + '"';
    if (token) h += ', Token="' + token + '"';
    return h;
  }
  function qs(q) {
    if (!q) return '';
    const p = [];
    for (const k in q) if (q[k] !== undefined && q[k] !== null && q[k] !== '') p.push(encodeURIComponent(k) + '=' + encodeURIComponent(q[k]));
    return p.length ? '?' + p.join('&') : '';
  }
  function url(path, q, server) { return (server || auth.server) + '/' + path.replace(/^\//, '') + qs(q); }

  async function req(method, path, q, body, opts) {
    opts = opts || {};
    const r = await fetch(url(path, q, opts.server), {
      method,
      headers: Object.assign({ 'Authorization': header(opts.noAuth ? null : auth.token) }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
      signal: opts.signal
    });
    if (r.status === 401 && !opts.noAuth) { signOut(); throw new Error('signed out'); }
    if (!r.ok) throw new Error(method + ' ' + path + ': HTTP ' + r.status);
    if (r.status === 204) return null;
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  const get = (p, q, o) => req('GET', p, q, null, o);
  const post = (p, q, b, o) => req('POST', p, q, b, o);
  const del = (p, q, o) => req('DELETE', p, q, null, o);

  function signedIn() { return !!(auth.server && auth.token && auth.userId); }

  // ---- accounts: every user signed in on this TV is kept, so switching user needs no new sign-in ----
  const ACC_KEY = 'ivf2-accounts';
  const accounts = () => (store(ACC_KEY) || []).filter((a) => a && a.token && a.userId);
  function remember(a) {
    const list = accounts().filter((x) => !(x.userId === a.userId && x.server === a.server));
    list.unshift({ server: a.server, token: a.token, userId: a.userId, userName: a.userName, tag: a.tag || null });
    store(ACC_KEY, list);
  }
  if (signedIn() && !accounts().some((a) => a.userId === auth.userId)) remember(auth);
  function use(a) { auth = { server: a.server, token: a.token, userId: a.userId, userName: a.userName }; store(AUTH_KEY, auth); remember(a); me = null; }
  function forget(a) { store(ACC_KEY, accounts().filter((x) => !(x.userId === a.userId && x.server === a.server))); }
  // sign out of this user (the server forgets its token too); other saved users stay
  function signOut() {
    const old = auth;
    if (old.token) fetch(url('Sessions/Logout'), { method: 'POST', headers: { Authorization: header(old.token) } }).catch(() => {});
    forget(old);
    auth = { server: old.server }; store(AUTH_KEY, auth); me = null;
  }
  // a signed-in user's answer from the server -> the current account
  function signedInAs(server, r) {
    auth = { server, token: r.AccessToken, userId: r.User.Id, userName: r.User.Name };
    store(AUTH_KEY, auth);
    remember(Object.assign({ tag: r.User.PrimaryImageTag }, auth));
    me = null;
    return auth;
  }
  async function signIn(server, name, pw) {
    return signedInAs(server, await post('Users/AuthenticateByName', null, { Username: name, Pw: pw || '' }, { server, noAuth: true }));
  }
  const publicUsers = (server) => get('Users/Public', null, { server, noAuth: true });
  // the signed-in user (with its settings), asked once
  let me = null;
  function user(fresh) { if (!me || fresh) { me = get('Users/' + auth.userId); me.catch(() => { me = null; }); } return me; }
  async function saveConfig(cfg) {
    await post('Users/Configuration', { userId: auth.userId }, cfg);
    me = null;
  }
  async function displayPrefs() { return get('DisplayPreferences/usersettings', { userId: auth.userId, client: 'emby' }); }
  async function saveDisplayPrefs(p) { await post('DisplayPreferences/usersettings', { userId: auth.userId, client: 'emby' }, p); }

  // "192.168.0.5", "jelly.example.com:8096" -> a full address; tries https, then http
  async function findServer(text) {
    let s = text.trim().replace(/\/+$/, '');
    if (!s) throw new Error('Enter the server address');
    const tries = /^https?:\/\//i.test(s) ? [s] : /:\d+$/.test(s) ? ['http://' + s, 'https://' + s] : ['http://' + s + ':8096', 'https://' + s, 'http://' + s];
    for (const t of tries) {
      try {
        const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 5000);
        const info = await get('System/Info/Public', null, { server: t, noAuth: true, signal: ctl.signal });
        clearTimeout(timer);
        if (info && info.Id) return { server: t, info };
      } catch (e) { /* next */ }
    }
    throw new Error('No Jellyfin server found at ' + text);
  }

  // Quick Connect: the TV shows a code, the user approves it on another device signed in to Jellyfin
  async function quickConnectStart(server) {
    const enabled = await get('QuickConnect/Enabled', null, { server, noAuth: true });
    if (!enabled) throw new Error('Quick Connect is switched off on this server');
    return post('QuickConnect/Initiate', null, null, { server, noAuth: true }); // { Code, Secret }
  }
  async function quickConnectCheck(server, secret) {
    const r = await get('QuickConnect/Connect', { secret }, { server, noAuth: true });
    return !!(r && r.Authenticated);
  }
  async function quickConnectFinish(server, secret) {
    return signedInAs(server, await post('Users/AuthenticateWithQuickConnect', null, { Secret: secret }, { server, noAuth: true }));
  }

  // picture address (server resizes it). opts: { maxHeight, fillWidth, fillHeight, quality, tag, index }
  function img(id, type, opts) {
    opts = Object.assign({ quality: 90 }, opts || {});
    const idx = opts.index != null ? '/' + opts.index : '';
    delete opts.index;
    return url('Items/' + id + '/Images/' + type + idx, opts);
  }

  return {
    get auth() { return auth; }, deviceId, header, url, get, post, del, signedIn, signOut, accounts, use, forget, signIn, publicUsers, user, saveConfig, displayPrefs, saveDisplayPrefs,
    findServer, quickConnectStart, quickConnectCheck, quickConnectFinish, img,
    views: () => get('Users/' + auth.userId + '/Views'),
    items: (q) => get('Users/' + auth.userId + '/Items', q),
    item: (id) => get('Users/' + auth.userId + '/Items/' + id),
    similar: (id, limit) => get('Items/' + id + '/Similar', { userId: auth.userId, limit: limit || 12, fields: 'PrimaryImageAspectRatio' })
  };
})();
