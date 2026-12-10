// Moving the selection with the remote's arrows: the nearest selectable thing in that direction.
// Screens with a regular layout (grids, rows) do their own moving and only fall back to this.
const Focus = (() => {
  function selectable(root) {
    return $$('button, input, [tabindex="0"]', root).filter((el) => !el.disabled && el.offsetParent !== null);
  }
  function move(dir, root, from) {
    from = from || document.activeElement;
    const list = selectable(root);
    if (!from || list.indexOf(from) < 0) { if (list[0]) set(list[0]); return !!list[0]; }
    const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of list) {
      if (el === from) continue;
      const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      let main, side;
      if (dir === 'left') { if (b.right > a.left + 1) continue; main = -dx; side = Math.abs(dy); }
      else if (dir === 'right') { if (b.left < a.right - 1) continue; main = dx; side = Math.abs(dy); }
      else if (dir === 'up') { if (b.bottom > a.top + 1) continue; main = -dy; side = Math.abs(dx); }
      else { if (b.top < a.bottom - 1) continue; main = dy; side = Math.abs(dx); }
      const score = main + side * 2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) set(best);
    return !!best;
  }
  // select without the browser scrolling anything (the screens place themselves)
  function set(el) { if (el) el.focus({ preventScroll: true }); }
  return { move, set, selectable };
})();
