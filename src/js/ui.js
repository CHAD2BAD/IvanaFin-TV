// The screen stack, the remote's keys, short messages and the choose dialog.
// A screen = { el, onKey(key, e) -> true if handled, onShow(back), onHide(), onClose(), first() -> element }.
// Screens underneath stay built (hidden), so Back shows them again at once, as they were.
const UI = (() => {
  const app = document.getElementById('app');
  const stack = [];
  let dialog = null;

  function top() { return stack[stack.length - 1]; }
  function push(scr) {
    const prev = top();
    // Every page opened on top of another starts black and fades in once drawn (reveal) - not the first screen
    // (start-up, sign-in, user switch) and not one with fade: false (the player). Drawn = the selection is on
    // something in it (pages select their first card / button once their content is in), or UI.reveal(el), or
    // 0.7 s at most (2.5 s for fade: 'wait' - film / show pages, which reveal themselves once the backdrop is in).
    // (Fading in over the page before showed that page through it - the library "flashed", 2026-12-10)
    const fade = !!prev && scr.fade !== false;
    if (prev) { prev.lastFocus = document.activeElement; prev.el.classList.add('off'); prev.onHide && prev.onHide(); }
    stack.push(scr);
    if (fade) {
      scr.el.classList.add('fade');
      scr.fadeTimer = setTimeout(() => reveal(scr.el), scr.fade === 'wait' ? 2500 : 700);
      if (scr.fade !== 'wait') scr.el.addEventListener('focusin', scr.fadeFocus = (e) => { if (e.target !== scr.el) reveal(scr.el); });
    }
    if (!scr.el.parentNode) app.appendChild(scr.el);
    scr.el.classList.remove('off');
    scr.onShow && scr.onShow(false);
    if (!scr.el.contains(document.activeElement)) Focus.set(scr.first ? scr.first() : Focus.selectable(scr.el)[0]);
    if (fade && scr.fade !== 'wait' && scr.el.contains(document.activeElement) && document.activeElement !== scr.el) reveal(scr.el);
  }
  // a fading screen is drawn: fade it in from black (.35 s, app.css .screen.fade)
  function reveal(el) {
    const scr = stack.find((s) => s.el === el);
    if (!scr || !el.classList.contains('fade') || scr.revealed) return;
    scr.revealed = true;
    clearTimeout(scr.fadeTimer);
    if (scr.fadeFocus) el.removeEventListener('focusin', scr.fadeFocus);
    // at once (waiting two frames for the page to be painted cost ~0.1 s on the TV - the fade runs while
    // the TV draws the page anyway)
    void el.offsetWidth; // (the see-through start counts, so the change to .in is a transition)
    el.classList.add('in');
    // done when the fade says so (the TV starts it only once the page is drawn, so a fixed time cut it short)
    let t = 0;
    const done = (e) => { if (e && e.target !== el) return; clearTimeout(t); el.removeEventListener('transitionend', done); el.classList.remove('fade', 'in'); };
    el.addEventListener('transitionend', done);
    t = setTimeout(done, 800);
  }
  function pop() {
    if (stack.length < 2) { exit(); return; }
    const scr = stack.pop();
    scr.onHide && scr.onHide();
    scr.onClose && scr.onClose();
    scr.el.remove();
    const prev = top();
    prev.el.classList.remove('off');
    prev.onShow && prev.onShow(true);
    Focus.set(prev.lastFocus && prev.el.contains(prev.lastFocus) ? prev.lastFocus : (prev.first ? prev.first() : Focus.selectable(prev.el)[0]));
  }
  // start again from this screen (sign-in -> Home)
  function reset(scr) {
    while (stack.length) { const s = stack.pop(); s.onHide && s.onHide(); s.onClose && s.onClose(); s.el.remove(); }
    push(scr);
  }
  function exit() {
    Platform.exit();
  }

  let toastTimer = 0;
  function toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2500);
  }

  // choose one of a list: items = [{ label, value, on }] -> Promise(value | undefined)
  // (at: the option selected first, else the one that is on)
  function choose(title, items, at) {
    return new Promise((resolve) => {
      const prevFocus = document.activeElement, prevDialog = dialog;
      const el = document.createElement('div');
      el.className = 'dlg';
      el.innerHTML = '<div class="box"><h2>' + esc(title) + '</h2>' + items.map((it, i) =>
        '<button class="opt" data-i="' + i + '">' + icon(it.on ? 'check' : '') + '<span>' + esc(it.label) + '</span></button>').join('') + '</div>';
      document.body.appendChild(el);
      const opts = $$('.opt', el);
      dialog = {
        key(k) {
          const i = opts.indexOf(document.activeElement);
          if (k === 'up') Focus.set(opts[Math.max(0, i - 1)]);
          else if (k === 'down') Focus.set(opts[Math.min(opts.length - 1, i + 1)]);
          else if (k === 'ok') close(items[i] && items[i].value, true);
          else if (k === 'back') close(undefined, false);
          const b = el.querySelector('.box'), a = document.activeElement;
          if (a && a.offsetTop + a.offsetHeight > b.scrollTop + b.clientHeight) b.scrollTop = a.offsetTop + a.offsetHeight - b.clientHeight;
          if (a && a.offsetTop < b.scrollTop) b.scrollTop = a.offsetTop;
        }
      };
      function close(v, picked) { dialog = prevDialog; el.remove(); Focus.set(prevFocus); resolve(picked ? v : undefined); }
      Focus.set(opts[at != null ? at : Math.max(0, items.findIndex((it) => it.on))] || opts[0]);
    });
  }

  // a box of text to read (Media Information): Up / Down scroll it, OK / Back close it
  function info(title, html) {
    const prevFocus = document.activeElement, prevDialog = dialog;
    const el = document.createElement('div');
    el.className = 'dlg';
    el.innerHTML = '<div class="box info"><h2>' + esc(title) + '</h2><div class="txt">' + html + '</div></div>';
    document.body.appendChild(el);
    const txt = $('.txt', el);
    dialog = {
      key(k) {
        if (k === 'down') txt.scrollTop += txt.clientHeight * 0.6;
        else if (k === 'up') txt.scrollTop -= txt.clientHeight * 0.6;
        else if (k === 'ok' || k === 'back') { dialog = prevDialog; el.remove(); Focus.set(prevFocus); }
      }
    };
  }

  // a box over the page that takes every key until closed: returns close()
  function modal(key) {
    const m = { key };
    dialog = m;
    return () => { if (dialog === m) dialog = null; };
  }

  document.addEventListener('keydown', (e) => {
    const k = KEY[e.keyCode];
    if (!k) return;
    // typing in a text box: arrows/OK/Back still move on, other keys type
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && (e.keyCode === 8 || e.keyCode === 32)) return;
    // the remote's OK on a text box opens the TV's keyboard (Samsung does that itself - stopping the key
    // stopped the keyboard; the keyboard's Done comes back as 65376 = ok)
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && e.keyCode === 13 && IS_TIZEN && !dialog) return;
    e.preventDefault();
    key(k, e);
  });
  // a key, from the remote or sent from a phone (Jellyfin's remote control: MoveUp, Select, Back...)
  function key(k, e) {
    if (dialog) { dialog.key(k); return; }
    const scr = top();
    if (!scr) return;
    if (scr.onKey && scr.onKey(k, e || {})) return;
    if (k === 'back') { pop(); return; }
    if (k === 'up' || k === 'down' || k === 'left' || k === 'right') Focus.move(k, scr.el);
    else if (k === 'ok' && document.activeElement && document.activeElement.click) document.activeElement.click();
  }
  // shut open lists / boxes (something sent from a phone takes over the screen)
  function closeDialogs() { for (let i = 0; dialog && i < 5; i++) dialog.key('back'); }

  return { push, reveal, pop, reset, top, toast, choose, info, modal, exit, key, closeDialogs, stackSize: () => stack.length };
})();
