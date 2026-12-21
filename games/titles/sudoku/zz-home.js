'use strict';
/* Zenith & Zero: one main-screen flow for every game.
   Header -> intro (eyebrow, headline, line) -> continue -> game options -> choices -> daily / extras -> stats -> credit.
   Also moves Mahjong's tile sets into the Appearance (visual settings) dialog. Loaded last on each page. */
(() => {
  const game = document.body.dataset.zzGame;
  const $ = (s, r = document) => r.querySelector(s);
  const L = () => (document.documentElement.lang || navigator.language || 'en').slice(0, 2).toLowerCase();

  if (game === 'solitaire') {
    // Game options sit just above the choices, as in Word Search, Crossword and Cribbage.
    const menu = $('#menu'), opt = menu && $(':scope > label.setting', menu), choices = menu && $(':scope > .choices', menu);
    if (opt && choices) choices.before(opt);
  }

  if (game === 'nonograms') {
    // Daily picture and tutorial come after the choices, as the daily puzzle does in the other games.
    const home = $('#home'), acts = home && $('.home-actions', home), lib = home && $('#library', home);
    if (acts && lib) lib.after(acts);
  }

  if (game === 'mahjong') {
    // Intro in the same wrapper as the other games, so it sizes and hides the same way on phones.
    const home = $('#home'), eb = home && $(':scope > p.eyebrow', home), h2 = home && $(':scope > h2', home), p = home && $(':scope > p.intro', home);
    if (eb && h2) {
      const box = document.createElement('div'); box.className = 'intro';
      eb.before(box); box.append(eb, h2); if (p) { p.classList.remove('intro'); box.append(p); }
    }
    // Tile sets live in the Appearance dialog, not on the main screen.
    const sets = $('#tileSets'), dlg = $('#zz-appearance');
    if (sets && dlg) {
      const fs = document.createElement('fieldset'); fs.className = 'zz-tile-sets';
      const lg = document.createElement('legend'); fs.append(lg, sets);
      const first = $('fieldset', dlg); if (first) first.before(fs); else dlg.append(fs);
      const T = { en: 'Tile set', fr: 'Jeu de tuiles', de: 'Steinset', es: 'Juego de fichas', it: 'Set di tessere', pt: 'Conjunto de peças', ru: 'Набор костей', zh: '牌面样式', ja: '牌のデザイン', ko: '패 디자인',nl:"Stenenset",pl:"Zestaw kamieni",tr:"Taş seti",id:"Set ubin",vi:"Bộ quân" };
      const label = () => { lg.textContent = T[L()] || T.en; };
      label(); new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }
  }

  if (game === 'sudoku') {
    // Sudoku gets the same intro as the other games instead of a small "New puzzle" label.
    const menu = $('#menu .menu'), list = menu && $('#diffList', menu), old = list && list.previousElementSibling;
    if (menu && list) {
      const T = {
        en: ['A LITTLE SPACE TO FOCUS', 'One number at a time.', 'Classic sudoku, from gentle to stubborn. No timer, no rush.'],
        fr: ['UN PETIT ESPACE POUR SE CONCENTRER', 'Un chiffre à la fois.', 'Le sudoku classique, du plus doux au plus coriace. Sans minuteur, sans hâte.'],
        de: ['EIN KLEINER RAUM ZUM KONZENTRIEREN', 'Eine Zahl nach der anderen.', 'Klassisches Sudoku, von sanft bis hartnäckig. Kein Timer, keine Eile.'],
        es: ['UN PEQUEÑO ESPACIO PARA CONCENTRARSE', 'Un número a la vez.', 'Sudoku clásico, de suave a terco. Sin reloj, sin prisa.'],
        it: ['UN PICCOLO SPAZIO PER CONCENTRARSI', 'Un numero alla volta.', 'Sudoku classico, dal più dolce al più ostinato. Niente timer, niente fretta.'],
        pt: ['UM PEQUENO ESPAÇO PARA SE CONCENTRAR', 'Um número de cada vez.', 'Sudoku clássico, do suave ao teimoso. Sem cronômetro, sem pressa.'],
        ru: ['НЕМНОГО МЕСТА ДЛЯ СОСРЕДОТОЧЕНИЯ', 'Одна цифра за раз.', 'Классическое судоку, от лёгкого до упрямого. Без таймера и спешки.'],
        zh: ['专注的小小空间', '一次一个数字。', '经典数独，从轻松到顽固。没有计时，不必匆忙。'],
        ja: ['集中するための小さな場所', 'ひとつずつ数字を。', 'やさしい問題から手ごわい問題までのクラシック数独。タイマーなし、急がずに。'],
        ko: ['집중을 위한 작은 공간', '한 번에 숫자 하나씩.', '부드러운 퍼즐부터 끈질긴 퍼즐까지, 클래식 스도쿠. 타이머도, 서두름도 없어요.'],nl:["EEN PLEKJE OM JE TE CONCENTREREN","Eén cijfer tegelijk.","Klassieke sudoku, van rustig tot taai. Geen timer, geen haast."],pl:["TROCHĘ MIEJSCA NA SKUPIENIE","Jedna cyfra naraz.","Klasyczne sudoku, od łagodnego po uparte. Bez stopera, bez pośpiechu."],tr:["ODAKLANMAK İÇİN KÜÇÜK BİR ALAN","Her seferinde bir sayı.","Kolaydan inatçıya klasik sudoku. Süre yok, acele yok."],id:["RUANG KECIL UNTUK BERKONSENTRASI","Satu angka setiap kali.","Sudoku klasik, dari yang lembut sampai yang bandel. Tanpa pengatur waktu, tanpa terburu-buru."],vi:["MỘT GÓC NHỎ ĐỂ TẬP TRUNG","Mỗi lần một con số.","Sudoku cổ điển, từ nhẹ nhàng đến khó nhằn. Không đồng hồ, không vội vàng."],
      };
      const box = document.createElement('div'); box.className = 'intro zz-home-intro';
      box.innerHTML = '<span class="eyebrow"></span><h2></h2><p></p>';
      const anchor = $('#continueBtn', menu) || list; anchor.before(box);
      if (old && old.tagName === 'H2') old.classList.add('zz-tidy-hidden');
      const label = () => { const w = T[L()] || T.en; box.children[0].textContent = w[0]; box.children[1].textContent = w[1]; box.children[2].textContent = w[2]; };
      label(); new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }
  }
})();

/* Studio credit: "A Double Perspective creation" with the Double Perspective mark, at the bottom of every main screen. */
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  if (!document.getElementById('dpmark')) {
    const defs = document.createElementNS(NS, 'svg');
    defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.setAttribute('aria-hidden', 'true'); defs.style.position = 'absolute';
    defs.innerHTML = '<defs><symbol id="dpmark" viewBox="-104 -104 208 208"><path fill-rule="evenodd" style="fill:var(--dp-warm)" d="M-47.02,49.62 L-46.98,52.05 L-46.81,54.51 L-46.23,58.59 L-45.73,60.97 L-45.09,63.36 L-43.48,68.14 L-41.88,71.96 L-40.77,74.17 L-39.57,76.28 L-37.24,79.78 L-34.64,83.04 L-32.99,84.84 L-31.18,86.63 L-27.98,89.37 L-24.56,91.83 L-20.89,94.01 L-17.11,95.84 L-13.10,97.39 L-11.85,97.72 L-11.46,97.91 L-11.02,97.97 L-10.61,98.16 L-10.20,98.20 L-9.77,98.39 L-9.35,98.43 L-9.00,98.59 L-8.53,98.63 L-8.10,98.81 L-7.68,98.82 L-7.29,98.99 L-6.84,99.00 L-6.44,99.17 L-5.99,99.16 L-5.62,99.32 L-5.15,99.31 L-4.71,99.49 L-4.28,99.45 L-3.88,99.62 L-3.44,99.58 L-2.99,99.75 L-2.58,99.69 L-2.16,99.87 L-1.72,99.80 L-1.25,99.98 L-0.87,99.89 L-0.55,99.99 L0.00,100.00 L4.90,99.88 L10.41,99.46 L16.49,98.63 L21.91,97.57 L27.26,96.21 L31.95,94.76 L37.13,92.85 L42.20,90.66 L47.14,88.19 L51.41,85.77 L56.07,82.80 L60.55,79.58 L64.85,76.12 L68.95,72.43 L72.43,68.95 L75.72,65.32 L78.84,61.52 L81.76,57.58 L84.49,53.50 L87.01,49.29 L89.32,44.96 L91.42,40.52 L93.30,35.99 L94.95,31.37 L96.38,26.67 L97.57,21.91 L98.53,17.09 L99.25,12.24 L99.73,7.35 L99.97,2.45 L99.97,-2.46 L99.73,-7.36 L99.25,-12.24 L98.53,-17.10 L97.57,-21.91 L96.38,-26.67 L94.95,-31.37 L93.30,-35.99 L91.42,-40.53 L89.32,-44.96 L87.01,-49.29 L84.48,-53.50 L81.76,-57.58 L78.83,-61.52 L75.72,-65.32 L72.42,-68.96 L68.95,-72.43 L66.24,-74.91 L63.91,-76.91 L61.04,-79.21 L58.58,-81.05 L55.56,-83.15 L52.98,-84.81 L49.82,-86.70 L46.60,-88.48 L43.86,-89.87 L40.52,-91.42 L37.13,-92.85 L33.69,-94.16 L29.61,-95.51 L25.48,-96.70 L22.31,-97.48 L22.02,-97.44 L21.78,-97.27 L21.65,-97.01 L21.65,-96.78 L21.90,-96.38 L24.11,-95.44 L27.29,-93.79 L29.63,-92.39 L32.56,-90.38 L36.10,-87.52 L39.38,-84.35 L41.18,-82.34 L42.92,-80.19 L45.55,-76.40 L47.81,-72.46 L49.03,-69.94 L49.79,-68.16 L51.20,-63.71 L51.85,-60.99 L52.35,-58.31 L52.87,-53.68 L52.99,-50.97 L52.97,-48.15 L52.80,-45.35 L52.49,-42.64 L51.64,-38.07 L50.94,-35.35 L50.12,-32.75 L49.13,-30.13 L48.05,-27.63 L46.33,-24.26 L43.94,-20.37 L41.18,-16.63 L38.75,-13.85 L35.44,-10.59 L31.91,-7.69 L28.82,-5.52 L24.88,-3.20 L21.57,-1.59 L18.15,-0.21 L14.65,0.94 L10.99,1.85 L7.44,2.47 L4.65,2.80 L1.85,2.97 L-2.87,3.06 L-6.14,3.38 L-10.18,4.09 L-14.14,5.15 L-18.00,6.55 L-20.27,7.57 L-22.43,8.67 L-25.96,10.79 L-27.95,12.18 L-29.91,13.71 L-31.77,15.33 L-33.54,17.04 L-35.22,18.84 L-37.31,21.37 L-38.77,23.39 L-40.09,25.43 L-41.33,27.56 L-42.45,29.78 L-43.45,32.00 L-44.59,35.08 L-45.32,37.43 L-45.90,39.80 L-46.38,42.24 L-46.72,44.70 L-46.94,47.13 L-47.02,49.62ZM-19.19,29.77 L-19.10,29.31 L-18.81,28.68 L-18.34,28.16 L-17.96,27.90 L-17.54,27.72 L-16.85,27.60 L-16.39,27.64 L-15.73,27.85 L24.47,47.97 L25.15,48.59 L25.53,49.43 L25.58,50.35 L25.38,51.01 L24.84,51.75 L24.27,52.15 L-15.73,72.15 L-16.16,72.31 L-16.85,72.40 L-17.75,72.20 L-18.34,71.84 L-18.81,71.32 L-19.10,70.69 L-19.20,70.00 L-19.19,29.77Z"/><path fill-rule="evenodd" style="fill:var(--dp-cool)" d="M-52.99,50.97 L-52.87,46.32 L-52.60,43.52 L-52.20,40.82 L-51.64,38.08 L-50.94,35.35 L-50.12,32.75 L-49.13,30.13 L-48.05,27.63 L-46.80,25.12 L-45.41,22.67 L-43.45,19.65 L-41.78,17.39 L-39.99,15.22 L-38.15,13.21 L-36.15,11.24 L-34.05,9.38 L-31.91,7.69 L-29.63,6.06 L-27.33,4.59 L-24.89,3.21 L-20.69,1.21 L-18.15,0.21 L-15.49,-0.68 L-10.99,-1.85 L-6.48,-2.60 L-2.81,-2.93 L1.26,-2.99 L3.71,-3.12 L6.14,-3.38 L9.37,-3.92 L12.54,-4.68 L14.92,-5.41 L18.00,-6.55 L20.98,-7.91 L24.57,-9.90 L27.31,-11.72 L29.91,-13.71 L32.96,-16.46 L35.77,-19.48 L38.28,-22.69 L40.52,-26.13 L42.09,-29.02 L43.11,-31.23 L44.05,-33.53 L44.85,-35.86 L45.53,-38.25 L46.08,-40.63 L46.50,-43.02 L46.81,-45.49 L46.98,-47.95 L47.02,-50.43 L46.94,-52.87 L46.72,-55.30 L46.38,-57.76 L45.91,-60.16 L45.32,-62.54 L43.76,-67.36 L42.89,-69.67 L41.91,-71.91 L40.77,-74.17 L39.57,-76.28 L37.24,-79.78 L35.75,-81.72 L34.13,-83.62 L31.18,-86.63 L29.29,-88.31 L27.32,-89.88 L23.84,-92.29 L21.64,-93.60 L19.43,-94.76 L16.33,-96.17 L13.10,-97.39 L11.85,-97.72 L11.46,-97.91 L11.02,-97.97 L10.61,-98.16 L10.19,-98.21 L9.83,-98.38 L9.37,-98.42 L8.94,-98.61 L8.53,-98.63 L8.10,-98.81 L7.68,-98.82 L7.29,-98.99 L6.83,-99.00 L6.44,-99.17 L6.01,-99.16 L5.56,-99.33 L5.15,-99.31 L4.71,-99.49 L4.29,-99.45 L3.88,-99.62 L3.43,-99.58 L3.05,-99.75 L2.58,-99.69 L2.16,-99.87 L1.72,-99.80 L1.25,-99.98 L0.87,-99.89 L0.49,-100.00 L-1.23,-99.99 L-6.13,-99.81 L-11.02,-99.39 L-15.28,-98.83 L-20.11,-97.96 L-24.30,-97.00 L-29.03,-95.69 L-33.11,-94.36 L-37.70,-92.62 L-41.64,-90.92 L-45.51,-89.05 L-48.76,-87.31 L-52.46,-85.13 L-56.07,-82.80 L-59.57,-80.32 L-62.96,-77.69 L-66.24,-74.91 L-69.40,-72.00 L-72.42,-68.96 L-74.91,-66.24 L-77.69,-62.96 L-80.32,-59.57 L-82.81,-56.06 L-85.14,-52.46 L-87.31,-48.75 L-89.32,-44.96 L-91.91,-39.40 L-93.95,-34.27 L-95.69,-29.03 L-97.15,-23.70 L-98.42,-17.70 L-99.25,-12.24 L-99.77,-6.75 L-99.99,-1.23 L-99.88,4.90 L-99.46,10.41 L-98.73,15.89 L-97.70,21.31 L-96.38,26.67 L-94.56,32.53 L-92.62,37.70 L-90.40,42.76 L-87.90,47.68 L-84.81,52.98 L-81.76,57.58 L-78.45,62.01 L-74.91,66.24 L-70.71,70.71 L-66.70,74.51 L-62.48,78.07 L-58.04,81.43 L-52.98,84.81 L-48.22,87.61 L-42.76,90.40 L-37.70,92.62 L-31.95,94.76 L-28.44,95.87 L-25.48,96.70 L-22.37,97.47 L-21.92,97.39 L-21.72,97.18 L-21.64,96.90 L-21.70,96.61 L-21.90,96.38 L-23.28,95.82 L-25.71,94.65 L-29.59,92.42 L-32.61,90.35 L-36.09,87.53 L-38.11,85.64 L-40.61,83.00 L-42.92,80.18 L-45.04,77.20 L-46.94,74.07 L-48.66,70.74 L-49.79,68.15 L-50.94,64.65 L-51.85,60.99 L-52.49,57.36 L-52.87,53.68 L-52.99,50.97ZM16.93,-50.00 L3.38,-68.15 L3.39,-68.50 L3.60,-68.78 L11.01,-74.28 L11.36,-74.27 L11.64,-74.06 L29.42,-50.36 L29.53,-50.03 L29.42,-49.64 L11.64,-25.94 L11.36,-25.73 L11.01,-25.72 L3.60,-31.22 L3.39,-31.50 L3.38,-31.85 L16.93,-50.00ZM-29.42,-49.64 L-29.53,-49.97 L-29.42,-50.36 L-11.51,-74.18 L-11.13,-74.30 L-10.80,-74.18 L-3.48,-68.65 L-3.36,-68.27 L-3.48,-67.94 L-16.93,-50.00 L-3.38,-31.85 L-3.39,-31.50 L-3.60,-31.22 L-10.80,-25.82 L-11.24,-25.71 L-11.64,-25.94 L-29.42,-49.64Z"/></symbol></defs>';
    document.body.prepend(defs);
  }
  const mark = () => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'zz-dpmark'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<use href="#dpmark"/>'; return s; };
  const home = document.querySelector('#menu .menu') || document.querySelector('section#menu, main#home, section#home, div#home');
  if (!home) return;
  let credit = [...home.querySelectorAll('.maker, footer, footer p, p, span, div')].reverse()
    .find(e => /Double Perspective/.test(e.textContent) && e.textContent.length < 80 && !e.closest('dialog, button, nav') && !e.querySelector('button'));
  if (credit && credit.tagName === 'FOOTER' && credit.querySelector('p')) credit = credit.querySelector('p');
  if (credit && credit.matches('[data-t=maker]') === false && credit.querySelector('[data-t=maker]')) credit = credit.querySelector('[data-t=maker]');
  if (!credit) {
    credit = document.createElement('p'); credit.textContent = 'A Double Perspective creation';
    const priv = [...home.querySelectorAll('a')].find(a => /privacy|confidential|privacidad|datenschutz|privac/i.test(a.href + a.textContent));
    if (priv && priv.parentNode === home) priv.before(credit); else home.append(credit);
  }
  while (credit.parentElement && credit.parentElement !== home && credit.parentElement.tagName !== 'FOOTER' && credit.parentElement.textContent.trim() === credit.textContent.trim()) credit = credit.parentElement;
  credit.classList.add('zz-credit');
  credit.querySelectorAll('img, svg').forEach(e => e.remove());
  credit.prepend(mark());
  // Some pages fill the credit text later (translations); keep the mark in front.
  const fix = () => {
    for (const t of credit.childNodes) if (t.nodeType === 3 && /^\s*A creation by Double Perspective\s*$/.test(t.textContent)) t.textContent = 'A Double Perspective creation';
    if (!credit.querySelector('.zz-dpmark')) credit.prepend(mark());
  };
  fix(); new MutationObserver(fix).observe(credit, { childList: true, characterData: true, subtree: true });
})();

/* Word Search: the letter grid shrinks just enough that the game screen never scrolls (big grids on shorter phones). */
(() => {
  if (document.body.dataset.zzGame !== 'wordsearch') return;
  const board = document.getElementById('board'), game = document.getElementById('game');
  if (!board || !game) return;
  let busy = false;
  const fit = () => {
    if (busy || game.hidden) return; busy = true;
    board.style.maxWidth = ''; board.style.marginInline = '';
    const over = document.scrollingElement.scrollHeight - innerHeight;
    if (over > 0) { board.style.maxWidth = Math.max(200, board.offsetWidth - over - 6) + 'px'; board.style.marginInline = 'auto'; }
    requestAnimationFrame(() => { busy = false; });
  };
  const later = () => requestAnimationFrame(() => requestAnimationFrame(fit));
  addEventListener('resize', later);
  new MutationObserver(later).observe(game, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(later).observe(board, { childList: true, attributes: true, attributeFilter: ['data-size'] });
  new MutationObserver(later).observe(document.getElementById('words') || board, { childList: true });
  later();
})();
