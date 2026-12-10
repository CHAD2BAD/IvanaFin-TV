// Sign-in: the server's address, then a Quick Connect code to approve on another device.
// opts.server: straight to the code for that server; opts.add: adding another user (start again as them)
function ConnectScreen(opts) {
  opts = opts || {};
  const el = document.createElement('div');
  el.className = 'screen cn';
  let poll = 0, closed = false;

  function askServer(msg) {
    clearTimeout(poll);
    el.innerHTML = '<h1>IvanaFin</h1><p>Your Jellyfin server\'s address</p>' +
      '<input type="text" id="cn-addr" placeholder="e.g. 192.168.0.10" value="' + esc(Api.auth.server || '') + '" autocomplete="off" spellcheck="false">' +
      '<button class="pill" id="cn-go">' + icon('arrow_forward') + 'Connect</button><div class="err">' + esc(msg || '') + '</div>';
    $('#cn-go', el).onclick = connect;
    Focus.set($('#cn-addr', el));
  }

  async function connect() {
    const err = $('.err', el), text = $('#cn-addr', el).value;
    err.textContent = 'Looking for the server…';
    try {
      const { server } = await Api.findServer(text);
      const qc = await Api.quickConnectStart(server);
      showCode(server, qc);
    } catch (e) { err.textContent = e.message; }
  }

  function showCode(server, qc) {
    el.innerHTML = '<h1>Sign in with Quick Connect</h1>' +
      '<p>On a phone or computer signed in to Jellyfin, open your profile, choose Quick Connect and enter this code:</p>' +
      '<div class="code">' + esc(qc.Code) + '</div><p class="err"></p>' +
      '<button class="pill" id="cn-back">' + icon('arrow_back') + 'Change server</button>';
    $('#cn-back', el).onclick = () => askServer();
    Focus.set($('#cn-back', el));
    const started = Date.now();
    (async function check() {
      if (closed) return;
      try {
        if (await Api.quickConnectCheck(server, qc.Secret)) {
          await Api.quickConnectFinish(server, qc.Secret);
          if (opts.add) { Audio2.stop(); location.reload(); } else { UI.reset(HomeScreen()); Remote.check(); }
          return;
        }
      } catch (e) { $('.err', el) && ($('.err', el).textContent = e.message); }
      if (Date.now() - started > 9 * 60000) { askServer('The code ran out - connect again for a new one'); return; }
      poll = setTimeout(check, 2500);
    })();
  }

  if (opts.server) Api.quickConnectStart(opts.server).then((qc) => { if (!closed) showCode(opts.server, qc); }, (e) => askServer(e.message));
  else askServer();
  return {
    el,
    first: () => $('input, button', el),
    onKey(k) {
      // OK in the address box (or Done on the TV's keyboard) connects
      if (k === 'ok' && document.activeElement && document.activeElement.id === 'cn-addr') { connect(); return true; }
      return false;
    },
    onClose() { closed = true; clearTimeout(poll); }
  };
}
