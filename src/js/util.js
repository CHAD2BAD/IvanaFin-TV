'use strict';
// Small helpers shared by every screen.
const IS_TIZEN = typeof window.tizen !== 'undefined';
const IS_WEBOS = !IS_TIZEN && (typeof window.PalmSystem !== 'undefined' || typeof window.webOSSystem !== 'undefined');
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
