'use strict';
/* Zenith & Zero: smoother play on a zoomed board.
   - Pinch with two fingers to zoom in or out, around the spot between your fingers.
   - Drag with two fingers to move the board, in every game.
   - Tap games (Sudoku, Crossword, Mahjong, Solitaire): when zoomed, a one-finger swipe moves the board;
     a tap still plays.
   - Drag games (Word Search, Nonograms): one finger still selects / paints; when the finger nears the
     edge of the view, the board slides along so the selection can continue.
   The Move board button keeps working as before. Only touch input is affected. */
(() => {
  if (window.__zzPan) return; window.__zzPan = true;
  const game = () => (document.body && document.body.dataset.zzGame) || '';
  const dragGame = () => game() === 'wordsearch' || game() === 'nonograms';
  const viewport = () => document.querySelector('.zz-zoom-viewport') || document.getElementById('viewport');
  const board = () => document.getElementById('board');
  const zoomed = v => v && (v.scrollWidth > v.clientWidth + 2 || v.scrollHeight > v.clientHeight + 2);
  const panMode = v => v.classList.contains('zz-pan-mode') || v.classList.contains('pan-mode');
  const zGet = () => window.ZZBoardZoom ? window.ZZBoardZoom.get() : window.NonogramZoom ? window.NonogramZoom() : 1;
  const zSet = n => window.ZZBoardZoom ? window.ZZBoardZoom.set(n) : window.NonogramSetZoom && window.NonogramSetZoom(n);
  const zMin = () => window.ZZBoardZoom ? 1 : .4;

  const pts = new Map();
  let mode = null, v = null, first = null, start = null, last = null, vel = { x: 0, y: 0 }, pinch = null;
  let passing = false, noClickUntil = 0, raf = 0, glide = 0;

  const send = (el, type, x, y, id) => {
    passing = true;
    try { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: id, isPrimary: true, pointerType: 'touch', button: 0, buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1 })); }
    finally { passing = false; }
  };
  const stopAll = e => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  const mid = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };

  function edgeLoop() {
    raf = 0; if (mode !== 'game' || !v || !last) return;
    const r = v.getBoundingClientRect(), E = 44, M = 12;
    const sp = (d) => d < E ? Math.ceil((1 - d / E) * M) : 0;
    const dx = -sp(last.x - r.left) + sp(r.right - last.x), dy = -sp(last.y - r.top) + sp(r.bottom - last.y);
    if ((dx || dy) && Math.hypot(last.x - start.x, last.y - start.y) > 14) {
      const sl = v.scrollLeft, st = v.scrollTop; v.scrollLeft += dx; v.scrollTop += dy;
      if (v.scrollLeft !== sl || v.scrollTop !== st) { const b = board(); if (b) send(b, 'pointermove', last.x, last.y, first); }
    }
    raf = requestAnimationFrame(edgeLoop);
  }
  function momentum() {
    cancelAnimationFrame(glide);
    let { x, y } = vel; const el = v;
    const step = () => { if (!el || (Math.abs(x) < .3 && Math.abs(y) < .3)) return; el.scrollLeft -= x; el.scrollTop -= y; x *= .92; y *= .92; glide = requestAnimationFrame(step); };
    glide = requestAnimationFrame(step);
  }

  document.addEventListener('pointerdown', e => {
    if (passing || e.pointerType !== 'touch') return;
    const vp = viewport(); if (!vp || !vp.contains(e.target)) return;
    cancelAnimationFrame(glide);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      // second finger: pinch / two-finger pan; cancel whatever the first finger began in the game
      if (mode === 'game') { const b = board(); if (b) send(b, 'pointercancel', last.x, last.y, first); }
      mode = 'pinch'; v = vp;
      const m = mid(), r = v.getBoundingClientRect(), z = zGet();
      pinch = { d: dist(), z, cx: (v.scrollLeft + m.x - r.left) / z, cy: (v.scrollTop + m.y - r.top) / z };
      stopAll(e); return;
    }
    if (pts.size > 2) { stopAll(e); return; }
    v = vp; first = e.pointerId; start = last = { x: e.clientX, y: e.clientY, t: e.timeStamp, target: e.target }; vel = { x: 0, y: 0 };
    if (!zoomed(v)) { mode = 'free'; return; }               // not zoomed: the game plays as always
    if (panMode(v)) { mode = 'pan'; stopAll(e); return; }      // Move board is on: one finger moves
    if (dragGame()) { mode = 'game'; if (!raf) raf = requestAnimationFrame(edgeLoop); return; }
    mode = 'maybe'; e.stopImmediatePropagation();               // tap game: wait to see if it is a tap or a swipe
  }, true);

  document.addEventListener('pointermove', e => {
    if (passing || e.pointerType !== 'touch' || !pts.has(e.pointerId)) return;
    const p = { x: e.clientX, y: e.clientY }; pts.set(e.pointerId, p);
    if (mode === 'pinch' && pts.size === 2) {
      const m = mid(), r = v.getBoundingClientRect();
      const z = Math.max(zMin(), Math.min(3, pinch.z * dist() / pinch.d));
      if (Math.abs(z - zGet()) >= .01) zSet(z);
      const nz = zGet(); v.scrollLeft = pinch.cx * nz - (m.x - r.left); v.scrollTop = pinch.cy * nz - (m.y - r.top);
      stopAll(e); return;
    }
    if (mode === 'pinch' || mode === 'after') { stopAll(e); return; }
    if (e.pointerId !== first) return;
    if (mode === 'maybe' && Math.hypot(p.x - start.x, p.y - start.y) > 9) mode = 'pan';
    if (mode === 'pan') {
      const dx = p.x - last.x, dy = p.y - last.y, dt = Math.max(1, e.timeStamp - last.t);
      v.scrollLeft -= dx; v.scrollTop -= dy; vel = { x: dx * 16 / dt, y: dy * 16 / dt };
      last = { ...p, t: e.timeStamp, target: last.target }; stopAll(e); return;
    }
    if (mode === 'maybe') { e.stopImmediatePropagation(); return; }
    last = { ...p, t: e.timeStamp, target: last.target };
  }, true);

  const up = e => {
    if (passing || e.pointerType !== 'touch' || !pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (mode === 'pinch' || mode === 'after') {
      mode = pts.size ? 'after' : null; noClickUntil = e.timeStamp + 450; stopAll(e); return;
    }
    if (e.pointerId !== first) return;
    if (mode === 'maybe') {
      // it was a tap: give the game the press it was waiting for, then let the release and click through
      mode = null; if (e.type === 'pointerup') send(start.target, 'pointerdown', start.x, start.y, e.pointerId);
      return;
    }
    if (mode === 'pan') { mode = null; noClickUntil = e.timeStamp + 450; if (e.type === 'pointerup') momentum(); stopAll(e); return; }
    mode = null; cancelAnimationFrame(raf); raf = 0;
  };
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  document.addEventListener('click', e => { if (e.timeStamp < noClickUntil && viewport() && viewport().contains(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  // the browser must not scroll on its own inside the board; we do it
  const st = document.createElement('style');
  st.textContent = '.zz-zoom-viewport,#viewport,.zz-zoom-viewport *,#viewport *{touch-action:none!important}';
  (document.head || document.documentElement).append(st);
})();
