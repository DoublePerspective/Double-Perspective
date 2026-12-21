'use strict';
/* Zenith & Zero Sudoku: a daily puzzle, the same for every player on a given date.
   The puzzle is made by the game's own generator with a random source seeded from the date, so every phone
   builds the identical grid offline. Difficulty follows the week: Mon easy, Tue/Wed/Sun medium, Thu/Fri hard,
   Sat expert. Finishing it marks the day as solved on this phone. */
(() => {
  if (typeof SudokuCore !== 'function' || typeof renderMenu !== 'function' || typeof startGameScreen !== 'function') return;
  const T = {
    en: ['Daily puzzle', 'Solved'], fr: ['Grille du jour', 'Réussie'], de: ['Rätsel des Tages', 'Gelöst'],
    es: ['Sudoku del día', 'Resuelto'], it: ['Sudoku del giorno', 'Risolto'], pt: ['Sudoku do dia', 'Resolvido'],
    ru: ['Судоку дня', 'Решено'], zh: ['每日数独', '已完成'], ja: ['今日の数独', 'クリア'], ko: ['오늘의 스도쿠', '완료'],
    nl: ['Puzzel van de dag', 'Opgelost'], pl: ['Sudoku dnia', 'Rozwiązane'], tr: ['Günün sudokusu', 'Çözüldü'],
    id: ['Sudoku harian', 'Selesai'], vi: ['Sudoku hằng ngày', 'Đã giải']
  };
  const tr = i => (T[LANG] || T.en)[i];
  const WEEK = ['medium', 'easy', 'medium', 'medium', 'hard', 'hard', 'expert'];   // Sun..Sat
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const diffFor = date => WEEK[new Date(date + 'T12:00:00').getDay()];
  const solvedDays = () => { try { return JSON.parse(localStorage.getItem('sg.daily.solved') || '[]'); } catch (e) { return []; } };
  const markSolved = date => { try { const l = solvedDays().filter(d => d !== date); l.push(date); localStorage.setItem('sg.daily.solved', JSON.stringify(l.slice(-400))); } catch (e) {} };
  const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const daily = date => {
    const key = 'sg.daily.p.' + date;
    try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.puzzle) return c; } catch (e) {}
    const diff = diffFor(date), gen = SudokuCore(), orig = Math.random;
    let p;
    Math.random = mulberry(hash('zz-sudoku-daily:' + date));
    try { p = gen.generate(diff, 1e12); } finally { Math.random = orig; }
    if (p) try { localStorage.setItem(key, JSON.stringify(p)); for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('sg.daily.p.') && k !== key) localStorage.removeItem(k); } } catch (e) {}
    return p;
  };
  const dateLabel = date => { try { return new Date(date + 'T12:00:00').toLocaleDateString(LANG === 'zh' ? 'zh-CN' : LANG === 'pt' ? 'pt-BR' : LANG, { weekday: 'short', month: 'short', day: 'numeric' }); } catch (e) { return date; } };
  const ICON = '<svg class="i zz-daily-ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/><path d="M9.5 14.5l2 2 3.5-4"/></svg>';

  async function play() {
    const date = today(), saved = currentRun();
    if (saved && !saved.done && saved.daily === date) { resumeGame(saved); return; }
    if (saved && !saved.done && !(await confirmSheet(t('newTitle'), t('newBody'), t('startNew')))) return;
    showLoading(t('preparing'));
    await new Promise(r => setTimeout(r, 40));
    const p = daily(date);
    hideLoading();
    if (!p) { toast(t('makeFail')); return; }
    G = { diff: p.diff, daily: date, puz: p.puzzle, sol: p.solution, v: [...p.puzzle].map(Number), notes: new Array(81).fill(0),
      given: [...p.puzzle].map(ch => ch !== '0'), mistakes: 0, hints: 0, elapsed: 0, done: false, undo: [], started: Date.now() };
    statFor(G.diff).played++; LS.set('stats', stats); savedRun = null;
    sel = -1; notesMode = false;
    startGameScreen();
  }

  const card = document.createElement('button');
  card.type = 'button'; card.id = 'zzDaily'; card.className = 'diff zz-daily';
  card.onclick = play;
  const paint = () => {
    const date = today(), done = solvedDays().includes(date);
    card.innerHTML = ICON + '<span class="t"><b></b><small></small></span><span class="best"></span>';
    card.querySelector('b').textContent = tr(0);
    card.querySelector('small').textContent = dateLabel(date) + ' · ' + DIFF[diffFor(date)].name;
    card.querySelector('.best').textContent = done ? '✓ ' + tr(1) : '';
    card.classList.toggle('done', done);
    const list = document.getElementById('diffList'), head = list && list.previousElementSibling;
    if (head && card.nextElementSibling !== head) head.before(card);
  };
  const baseMenu = renderMenu;
  window.renderMenu = renderMenu = function () { baseMenu.apply(this, arguments); try { paint(); } catch (e) {} };
  const baseStart = startGameScreen;
  window.startGameScreen = startGameScreen = function () {
    baseStart.apply(this, arguments);
    try { if (G && G.daily) document.getElementById('gTitle').textContent = tr(0) + ' · ' + DIFF[G.diff].name; } catch (e) {}
  };
  // Mark the day solved when its victory screen opens (wraps the shared win screen, like zz-rate.js).
  if (window.ZZWin && typeof window.ZZWin.show === 'function') {
    const baseWin = window.ZZWin.show;
    window.ZZWin.show = function (opts) { try { if (opts && opts.key && opts.key.daily && opts.won !== false) markSolved(opts.key.daily); } catch (e) {} return baseWin.apply(this, arguments); };
  }
  if (!document.getElementById('menu').hidden) paint();
})();
