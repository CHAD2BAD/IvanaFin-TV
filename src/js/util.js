'use strict';
// Small helpers shared by every screen.
const IS_TIZEN = typeof window.tizen !== 'undefined';
const IS_WEBOS = !IS_TIZEN && (typeof window.PalmSystem !== 'undefined' || typeof window.webOSSystem !== 'undefined');
const IS_ANDROID = !IS_TIZEN && !IS_WEBOS && typeof window.IvfAndroid !== 'undefined'; // (Fire TV / Android TV: native.js)
const APP_VERSION = '0.1.0';

function $(sel, el) { return (el || document).querySelector(sel); }
function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
function esc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function icon(name) { return '<span class="mi" aria-hidden="true">' + name + '</span>'; }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function store(key, val) {
  try {
    if (val === undefined) { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; }
    if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val));
  } catch (e) { return null; }
}

// A long row of cards built a few at a time: the first ones now, the rest kept on the row (strip._more) and
// added 12 at a time as the selection nears its end - 40+ pictures at once stalled the TV ~0.15-0.3 s
function stripGrow(x) {
  const s = x && x.parentNode, m = s && s._more;
  if (!m || !m.length || Array.prototype.indexOf.call(s.children, x) < s.children.length - 3) return false;
  s.insertAdjacentHTML('beforeend', m.splice(0, 12).join(''));
  return true;
}

// the same for rows just built whole: cards past the first `keep` taken out again at once (before the TV has
// styled or drawn them - nearly free) and kept for stripGrow. Not Star Wars rows (their info card selects
// its cards by name).
function stripTrim(box, keep) {
  $$('.strip', box).forEach((s) => {
    const k = s.children;
    if (k.length <= keep + 4 || s.querySelector('[data-sw]')) return;
    const more = [];
    while (k.length > keep) { more.unshift(k[k.length - 1].outerHTML); k[k.length - 1].remove(); }
    s._more = more.concat(s._more || []);
  });
}

// The TV loads its language data the first time a date is written out or words are sorted (~70 ms and ~100 ms
// on the S90D - the first Discover title after a start stalled 0.34 s): done once while Home stands still.
let textWarmed = false;
function warmText() {
  if (textWarmed) return;
  textWarmed = true;
  try { new Date(0).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { /* */ }
  try { 'a'.localeCompare('b'); } catch (e) { /* */ }
}

// "2h 32m"
function runtime(ticks) {
  if (!ticks) return '';
  const m = Math.round(ticks / 600000000), h = Math.floor(m / 60);
  return h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
}
// "19:44" (when a film started now would end)
function endsAt(ticksLeft) {
  const d = new Date(Date.now() + ticksLeft / 10000);
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}
// "1:02:03" / "4:05"
function clock(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + s).slice(-2);
}

// Remote control keys (Samsung key codes, plus the PC keyboard for testing in a browser)
const KEY = {
  37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok',
  10009: 'back', 461: 'back', 8: 'back', 27: 'back', // (Samsung, LG, computer)
  65376: 'ok', // "Done" on the TV's on-screen keyboard
  415: 'play', 19: 'pause', 10252: 'playpause', 413: 'stop', 417: 'ff', 412: 'rw',
  32: 'playpause', 10233: 'next', 10232: 'prev'
};
