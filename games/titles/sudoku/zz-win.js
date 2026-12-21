'use strict';
/* Zenith & Zero: a calmer, fuller victory moment. Wraps ZZWin.show (win-celebration.js).
   1. the finished board celebrates for a moment before the card appears;
   2. a gold "zenith" sun rises at the top of the card, with a warm glow behind it;
   3. slow gold and cream flecks drift down over the whole screen;
   4. a personal note: new best time, days in a row, total solved;
   5. the main button says what comes next ("Next puzzle", "New deal");
   6. a soft chime and a light buzz, only when the game's sound is on. */
(() => {
  const W = window.ZZWin; if (!W || W.__zz) return;
  let game = 'game';
  const T = {
    en: { next: 'Next puzzle', deal: 'New deal', match: 'New match', best: 'New best time!', streak: '{n} days in a row', solved: 'Puzzles solved: {n}', won: 'Games won: {n}', first: 'Your first win here!' },
    fr: { next: 'Casse-tête suivant', deal: 'Nouvelle donne', match: 'Nouvelle partie', best: 'Nouveau meilleur temps !', streak: '{n} jours d’affilée', solved: 'Casse-têtes réussis : {n}', won: 'Parties gagnées : {n}', first: 'Votre première victoire ici !' },
    de: { next: 'Nächstes Rätsel', deal: 'Neues Spiel', match: 'Neue Partie', best: 'Neue Bestzeit!', streak: '{n} Tage in Folge', solved: 'Gelöste Rätsel: {n}', won: 'Gewonnene Spiele: {n}', first: 'Dein erster Sieg hier!' },
    es: { next: 'Siguiente puzle', deal: 'Nueva partida', match: 'Nueva partida', best: '¡Nuevo mejor tiempo!', streak: '{n} días seguidos', solved: 'Puzles resueltos: {n}', won: 'Partidas ganadas: {n}', first: '¡Tu primera victoria aquí!' },
    it: { next: 'Prossimo puzzle', deal: 'Nuova partita', match: 'Nuova partita', best: 'Nuovo record di tempo!', streak: '{n} giorni di fila', solved: 'Puzzle risolti: {n}', won: 'Partite vinte: {n}', first: 'La tua prima vittoria qui!' },
    pt: { next: 'Próximo quebra-cabeça', deal: 'Nova partida', match: 'Nova partida', best: 'Novo melhor tempo!', streak: '{n} dias seguidos', solved: 'Quebra-cabeças resolvidos: {n}', won: 'Partidas vencidas: {n}', first: 'Sua primeira vitória aqui!' },
    ru: { next: 'Следующая головоломка', deal: 'Новая раздача', match: 'Новая партия', best: 'Новый рекорд времени!', streak: '{n} дн. подряд', solved: 'Решено головоломок: {n}', won: 'Побед: {n}', first: 'Ваша первая победа здесь!' },
    zh: { next: '下一题', deal: '再来一局', match: '再来一局', best: '新的最佳时间！', streak: '连续 {n} 天', solved: '已完成谜题：{n}', won: '获胜局数：{n}', first: '这里的第一场胜利！' },
    ja: { next: '次のパズル', deal: '次のゲーム', match: '次の対局', best: 'ベストタイム更新！', streak: '{n}日連続', solved: '解いたパズル：{n}', won: '勝利数：{n}', first: 'ここでの初勝利！' },
    ko: { next: '다음 퍼즐', deal: '새 게임', match: '새 대국', best: '최고 기록 경신!', streak: '{n}일 연속', solved: '푼 퍼즐: {n}', won: '이긴 게임: {n}', first: '여기서의 첫 승리!' },nl:{"next":"Volgende puzzel","deal":"Nieuw spel","match":"Nieuwe partij","best":"Nieuwe beste tijd!","streak":"{n} dagen op rij","solved":"Opgeloste puzzels: {n}","won":"Gewonnen spellen: {n}","first":"Je eerste overwinning hier!"},pl:{"next":"Następna łamigłówka","deal":"Nowe rozdanie","match":"Nowa partia","best":"Nowy najlepszy czas!","streak":"Dni z rzędu: {n}","solved":"Rozwiązane łamigłówki: {n}","won":"Wygrane gry: {n}","first":"Twoja pierwsza wygrana tutaj!"},tr:{"next":"Sonraki bulmaca","deal":"Yeni dağıtım","match":"Yeni maç","best":"Yeni en iyi süre!","streak":"Art arda {n} gün","solved":"Çözülen bulmaca: {n}","won":"Kazanılan oyun: {n}","first":"Burada ilk galibiyetin!"},id:{"next":"Teka-teki berikutnya","deal":"Bagi ulang","match":"Pertandingan baru","best":"Waktu terbaik baru!","streak":"{n} hari berturut-turut","solved":"Teka-teki terpecahkan: {n}","won":"Permainan dimenangkan: {n}","first":"Kemenangan pertamamu di sini!"},vi:{"next":"Câu đố tiếp theo","deal":"Chia ván mới","match":"Trận mới","best":"Kỷ lục thời gian mới!","streak":"{n} ngày liên tiếp","solved":"Câu đố đã giải: {n}","won":"Ván đã thắng: {n}","first":"Chiến thắng đầu tiên của bạn ở đây!"},
  };
  const tr = (lang, k, n) => ((T[lang] || T.en)[k] || T.en[k]).replace('{n}', n);
  const CARD_GAMES = ['solitaire', 'cribbage'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- 4. records (kept on this phone only) ----
  const secs = v => { const m = String(v).match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/); return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) : null; };
  const day = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  function record(opts) {
    const key = 'zz-records.' + game + (opts.game && /hearts|spades/i.test(opts.game) ? '.' + opts.game.toLowerCase() : '');
    let r = {}; try { r = JSON.parse(localStorage.getItem(key)) || {}; } catch (e) {}
    r.count = (r.count || 0) + 1;
    const today = day(new Date()), yest = day(new Date(Date.now() - 864e5));
    r.streak = r.last === today ? (r.streak || 1) : r.last === yest ? (r.streak || 1) + 1 : 1; r.last = today;
    let best = false;
    const tv = (opts.stats || []).find(s => s[0] === 'time'); const t = tv ? secs(tv[1]) : null;
    if (t != null) { if (r.best != null && t < r.best) best = true; if (r.best == null || t < r.best) r.best = t; }
    try { localStorage.setItem(key, JSON.stringify(r)); } catch (e) {}
    return { ...r, newBest: best };
  }

  // ---- 1. the board celebrates ----
  function boardMoment() {
    if (reduce) return;
    const sel = { solitaire: '.card:not(.back)', sudoku: '.cell', wordsearch: '.letter.found, .letter', crossword: '.cross-cell', nonograms: '.cell.filled, .cell.on, .cell', mahjong: '.tile', cribbage: '.cb-peg, .cb-hand .card' }[game];
    let els = sel ? [...document.querySelectorAll(sel.split(',')[0])].filter(e => e.offsetWidth) : [];
    if (sel && els.length < 3 && sel.includes(',')) els = [...document.querySelectorAll(sel.split(',').slice(1).join(','))].filter(e => e.offsetWidth);
    els = els.slice(0, 260);
    if (els.length >= 3) {
      const pos = els.map(e => { const r = e.getBoundingClientRect(); return r.left + r.top; });
      const lo = Math.min(...pos), hi = Math.max(...pos) || 1;
      const card = CARD_GAMES.includes(game);
      els.forEach((e, i) => {
        const d = ((pos[i] - lo) / Math.max(1, hi - lo)) * 650;
        e.animate(card
          ? [{ translate: '0 0', filter: 'none' }, { translate: '0 -14px', filter: 'drop-shadow(0 8px 10px #b8893a66)' }, { translate: '0 0', filter: 'none' }]
          : [{ filter: 'none', scale: '1' }, { filter: 'brightness(1.18) drop-shadow(0 0 7px #e3b04bcc)', scale: '1.08' }, { filter: 'none', scale: '1' }],
          { duration: 520, delay: d, easing: 'ease-in-out' });
      });
    } else {
      const board = document.querySelector('#board, .board, .board-wrap, #game');
      if (board) board.animate([{ filter: 'none' }, { filter: 'brightness(1.12) drop-shadow(0 0 22px #e3b04baa)' }, { filter: 'none' }], { duration: 1000, easing: 'ease-in-out' });
    }
  }

  // ---- 3. drifting flecks, above the dialog (popover top layer) ----
  function flecks() {
    if (reduce) return;
    const box = document.createElement('div'); box.className = 'zz-flecks'; box.setAttribute('aria-hidden', 'true');
    const cols = ['#E3B04B', '#F2CF7E', '#FBF6EA', '#B8893A', '#CFE0C3'];
    for (let i = 0; i < 60; i++) {
      const f = document.createElement('i');
      f.style.left = (Math.random() * 100) + '%';
      f.style.background = cols[i % cols.length];
      f.style.setProperty('--d', (2.6 + Math.random() * 2.2) + 's');
      f.style.setProperty('--delay', (Math.random() * 1.4) + 's');
      f.style.setProperty('--sway', ((Math.random() < .5 ? -1 : 1) * (20 + Math.random() * 50)) + 'px');
      f.style.setProperty('--r', (Math.random() * 360) + 'deg');
      f.style.width = (6 + Math.random() * 6) + 'px'; f.style.height = (8 + Math.random() * 8) + 'px';
      box.append(f);
    }
    document.body.append(box);
    try { box.popover = 'manual'; box.showPopover(); } catch (e) { box.classList.add('zz-flecks-fallback'); }
    setTimeout(() => { try { box.hidePopover(); } catch (e) {} box.remove(); }, 6000);
  }

  // ---- 6. chime + buzz ----
  function soundOn() { try { const m = JSON.parse(localStorage.getItem('as-music')) || {}; return m.enabled !== false && (m.volume == null || m.volume > 0); } catch (e) { return true; } }
  function chime() {
    if (!soundOn()) return;
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      const ac = new A(), now = ac.currentTime, out = ac.createGain(); out.gain.value = .16; out.connect(ac.destination);
      [[523.25, 0], [659.25, .12], [783.99, .24], [1046.5, .38]].forEach(([f, t]) => {
        const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, now + t); g.gain.linearRampToValueAtTime(1, now + t + .02); g.gain.exponentialRampToValueAtTime(.001, now + t + 1.4);
        o.connect(g); g.connect(out); o.start(now + t); o.stop(now + t + 1.5);
      });
      setTimeout(() => ac.close(), 2200);
    } catch (e) {}
    try { navigator.vibrate && navigator.vibrate([18, 60, 26]); } catch (e) {}
  }

  const orig = W.show;
  W.show = function (opts = {}) {
    game = (document.body && document.body.dataset.zzGame) || 'game';
    const ok = orig.call(W, opts); if (!ok) return ok;
    const d = W.dialog, won = opts.won !== false, lang = d.lang || 'en';
    // 5. what comes next
    const again = d.querySelector('#zz-victory-again');
    if (again) again.textContent = opts.match ? tr(lang, 'match') : game === 'solitaire' ? tr(lang, 'deal') : tr(lang, 'next');
    if (won) {
      // 2. the sun
      const medal = d.querySelector('.zz-victory-medal');
      if (medal) { medal.classList.add('zz-sun'); medal.insertAdjacentHTML('afterbegin', '<span class="zz-sun-rays"></span><span class="zz-sun-disc"></span>'); }
      // 4. a personal note
      const r = record(opts);
      const note = r.newBest ? tr(lang, 'best') : r.streak > 1 ? tr(lang, 'streak', r.streak) : r.count === 1 ? tr(lang, 'first') : tr(lang, opts.match || game === 'solitaire' ? 'won' : 'solved', r.count);
      const extra = r.newBest && r.streak > 1 ? tr(lang, 'streak', r.streak) : (r.newBest || r.streak > 1) ? tr(lang, opts.match || game === 'solitaire' ? 'won' : 'solved', r.count) : '';
      const rib = document.createElement('p'); rib.className = 'zz-victory-record';
      rib.innerHTML = '<b></b>' + (extra ? '<span></span>' : ''); rib.querySelector('b').textContent = note; if (extra) rib.querySelector('span').textContent = extra;
      const desc = d.querySelector('.zz-victory-description'); (desc || d.firstChild).after(rib);
      // 1. hold the card back while the board celebrates
      d.classList.add('zz-victory-wait');
      boardMoment();
      setTimeout(() => {
        if (!d.open) return;
        d.classList.remove('zz-victory-wait', 'zz-victory-enter'); void d.offsetWidth; d.classList.add('zz-victory-enter', 'zz-victory-glow');
        flecks(); chime();
      }, reduce ? 0 : 1050);
    }
    return ok;
  };
  W.__zz = true;
})();
