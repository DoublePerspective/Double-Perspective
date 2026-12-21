'use strict';
/* Zenith & Zero: ask for a Google Play rating after a few wins.
   Counts real wins (not losses) on this phone; on the 3rd, 10th and 25th win it asks Google Play to show its
   own in-app rating card, once the player has closed the victory card. Google decides whether the card
   actually appears (it limits how often), so this never nags. Android app only; needs AndroidApp.requestReview. */
(() => {
  const A = window.AndroidApp, W = window.ZZWin;
  if (!A || typeof A.requestReview !== 'function' || !W || W.__zzRate) return;
  W.__zzRate = true;
  const KEY = 'zz-rate', AT = [3, 10, 25];
  const orig = W.show;
  W.show = function (opts = {}) {
    const ok = orig.call(W, opts);
    if (ok && opts.won !== false) {
      let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
      s.n = (s.n || 0) + 1;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
      if (AT.includes(s.n) && W.dialog) {
        W.dialog.addEventListener('close', () => setTimeout(() => { try { A.requestReview(); } catch (e) {} }, 700), { once: true });
      }
    }
    return ok;
  };
})();
