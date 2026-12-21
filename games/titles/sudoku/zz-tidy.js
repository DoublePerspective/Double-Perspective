// Zenith & Zero 2.2: one calm settings sheet for every game.
// Language, appearance, music, light/dark, board size and rarely used game actions move into a single ⚙ sheet.
// While a puzzle is open, the big header, zoom bar and house ads step aside so the board fits one phone screen.
(() => {
  'use strict';
  const game = document.body.dataset.zzGame || (document.querySelector('#gBack') ? 'sudoku' : '');
  const CFG = {
    sudoku: { screen: '#game', nav: '#game .topbar', head: '.menu .brand', name: 0 },
    solitaire: { screen: '#game', nav: '#game > nav', head: 'header', name: 1 },
    mahjong: { screen: 'main#game', nav: '#game .topbar', head: 'header', name: 2 },
    crossword: { screen: '#game', nav: '#game > nav', head: 'header', name: 3 },
    wordsearch: { screen: '#game', nav: '#game > nav', head: 'header', name: 4 },
    nonograms: { screen: '#game', nav: '#game .game-top', head: 'header', name: 5 },
    cribbage: { screen: '#game', nav: '#game > nav', head: 'header', name: 6 },
  }[game];
  if (!CFG) return;
  // Extra play screens that some games build later (Solitaire's Hearts & Spades table).
  const EXTRA = game === 'solitaire' ? [{ screen: '#trick', nav: '#trick > nav', back: '#tr-home', side: '#tr-scores', hide: ['#tr-music', '#tr-design', '#tr-rules'], alt: { 'button#help-open': '#tr-rules', 'button#help': '#tr-rules', 'button#rules': '#tr-rules', '#game-designs': '#tr-design' } }] : [];
  let activeExtra = null;
  document.body.classList.add('zz-tidy', 'zz-' + game);

  const T = {
    en: ['Settings', 'Board size', 'More options', 'Done', 'All clues', 'Hide clues', 'Light / dark', 'How to play', 'Menu', ['Sudoku', 'Solitaire', 'Mahjong', 'Crossword', 'Word Search', 'Nonograms', 'Cribbage']],
    fr: ['Réglages', 'Taille du plateau', 'Plus d’options', 'Terminé', 'Tous les indices', 'Masquer les indices', 'Clair / sombre', 'Comment jouer', 'Menu', ['Sudoku', 'Solitaire', 'Mahjong', 'Mots croisés', 'Mots cachés', 'Nonogrammes', 'Cribbage']],
    de: ['Einstellungen', 'Spielfeldgröße', 'Weitere Optionen', 'Fertig', 'Alle Hinweise', 'Hinweise ausblenden', 'Hell / dunkel', 'Spielanleitung', 'Menü', ['Sudoku', 'Solitär', 'Mahjong', 'Kreuzworträtsel', 'Wortsuche', 'Nonogramme', 'Cribbage']],
    es: ['Ajustes', 'Tamaño del tablero', 'Más opciones', 'Listo', 'Todas las pistas', 'Ocultar pistas', 'Claro / oscuro', 'Cómo jugar', 'Menú', ['Sudoku', 'Solitario', 'Mahjong', 'Crucigrama', 'Sopa de letras', 'Nonogramas', 'Cribbage']],
    it: ['Impostazioni', 'Dimensione del tabellone', 'Altre opzioni', 'Fatto', 'Tutti gli indizi', 'Nascondi indizi', 'Chiaro / scuro', 'Come si gioca', 'Menu', ['Sudoku', 'Solitario', 'Mahjong', 'Cruciverba', 'Cerca parole', 'Nonogrammi', 'Cribbage']],
    pt: ['Configurações', 'Tamanho do tabuleiro', 'Mais opções', 'Concluído', 'Todas as dicas', 'Ocultar dicas', 'Claro / escuro', 'Como jogar', 'Menu', ['Sudoku', 'Paciência', 'Mahjong', 'Palavras cruzadas', 'Caça-palavras', 'Nonogramas', 'Cribbage']],
    ru: ['Настройки', 'Размер поля', 'Другие параметры', 'Готово', 'Все подсказки', 'Скрыть подсказки', 'Светлая / тёмная', 'Как играть', 'Меню', ['Судоку', 'Пасьянс', 'Маджонг', 'Кроссворд', 'Поиск слов', 'Нонограммы', 'Криббедж']],
    zh: ['设置', '棋盘大小', '更多选项', '完成', '全部提示', '隐藏提示', '浅色 / 深色', '玩法说明', '菜单', ['数独', '纸牌', '麻将', '填字游戏', '找单词', '数织', '克里比奇']],
    ja: ['設定', '盤面サイズ', 'その他のオプション', '完了', 'すべてのヒント', 'ヒントを隠す', 'ライト / ダーク', '遊び方', 'メニュー', ['数独', 'ソリティア', '麻雀ソリティア', 'クロスワード', '単語さがし', 'ノノグラム', 'クリベッジ']],
    ko: ['설정', '보드 크기', '추가 옵션', '완료', '모든 단서', '단서 숨기기', '라이트 / 다크', '게임 방법', '메뉴', ['스도쿠', '솔리테어', '마작', '십자말풀이', '단어 찾기', '노노그램', '크리비지']],nl:["Instellingen","Bordgrootte","Meer opties","Klaar","Alle omschrijvingen","Omschrijvingen verbergen","Licht / donker","Spelregels","Menu",["Sudoku","Solitaire","Mahjong","Kruiswoordpuzzel","Woordzoeker","Nonogrammen","Cribbage"]],pl:["Ustawienia","Rozmiar planszy","Więcej opcji","Gotowe","Wszystkie hasła","Ukryj hasła","Jasny / ciemny","Jak grać","Menu",["Sudoku","Pasjans","Mahjong","Krzyżówka","Wykreślanka","Obrazki logiczne","Cribbage"]],tr:["Ayarlar","Tahta boyutu","Diğer seçenekler","Tamam","Tüm ipuçları","İpuçlarını gizle","Açık / koyu","Nasıl oynanır","Menü",["Sudoku","Solitaire","Mahjong","Bulmaca","Kelime Avı","Nonogram","Cribbage"]],id:["Pengaturan","Ukuran papan","Opsi lainnya","Selesai","Semua petunjuk","Sembunyikan petunjuk","Terang / gelap","Cara bermain","Menu",["Sudoku","Solitaire","Mahjong","Teka-Teki Silang","Cari Kata","Nonogram","Cribbage"]],vi:["Cài đặt","Kích thước bàn","Tùy chọn khác","Xong","Tất cả gợi ý","Ẩn gợi ý","Sáng / tối","Cách chơi","Menu",["Sudoku","Solitaire","Mạt chược","Ô Chữ","Tìm Từ","Nonogram","Cribbage"]],
  };
  const NEW_PICTURE = ['New picture', 'Nouvelle image', 'Neues Bild', 'Nueva imagen', 'Nuova immagine', 'Nova imagem', 'Новая картинка', '新图画', '新しい絵', '새 그림'];
  const t = (i) => (T[(document.documentElement.lang || 'en').slice(0, 2)] || T.en)[i];
  const $ = (s, r = document) => r.querySelector(s);

  // The single gear button.
  const gear = document.createElement('button');
  gear.type = 'button';
  gear.className = 'zz-gear';
  gear.textContent = '⚙';

  // One header for every game's menu: logo, collection name, game name, ⚙.
  const oldHead = $(CFG.head);
  const head = document.createElement('div');
  head.className = 'zz-head';
  const logo = { src: { mahjong: 'assets/brand.svg', nonograms: 'brand.png' }[game] || 'brand.svg' };
  head.innerHTML = '<span class="zz-head-logo"></span><div class="zz-head-text"><b>Zenith <span>&amp;</span> Zero</b><small></small></div>';
  { const img = document.createElement('img'); img.src = logo.src; img.alt = ''; head.firstChild.append(img); }
  if (oldHead) { oldHead.parentElement.insertBefore(head, oldHead); oldHead.classList.add('zz-tidy-hidden'); }
  else document.body.prepend(head);
  CFG.menuSpot = '.zz-head';

  // The same top bar in every game while playing: ← Menu · title · (pause) · ⚙.
  const nav = $(CFG.nav);
  const back = nav && nav.querySelector('#home,#back,#gBack');
  if (back) { back.classList.add('zz-navbtn', 'zz-back'); back.innerHTML = '<span aria-hidden="true">←</span><span class="zz-back-label"></span>'; }
  const pause = nav && nav.querySelector('#gPause,#pause');
  if (pause) pause.classList.add('zz-navbtn', 'zz-pause');
  if (nav) nav.classList.add('zz-nav');

  // The sheet.
  const sheet = document.createElement('dialog');
  sheet.id = 'zz-sheet';
  sheet.innerHTML = '<h2></h2><div class="zz-sheet-lang"></div><div class="zz-sheet-rows"></div>'
    + '<div class="zz-sheet-zoom"><p></p></div><button type="button" class="zz-sheet-done"></button>';
  document.body.append(sheet);
  const rows = $('.zz-sheet-rows', sheet), zoomBox = $('.zz-sheet-zoom', sheet);

  const lang = $('label.zz-language');
  if (lang) $('.zz-sheet-lang', sheet).append(lang);

  // Buttons that move into the sheet as rows; each row clicks the original control.
  const proxies = [
    ['#zz-appearance-open'], ['#card-designs', null, 'menu'], ['#game-designs', null, 'play'], ['#music-open'], ['button#help-open', 7], ['button#help', 7], ['button#rules', 7],
    ['#settings-open', 6], ['button#settings', 2], ['#toSettings', 2, 'menu'],
    ['#auto', null, 'play'], ['#restart', null, 'play', 'solitaire'],
  ];
  const made = [];
  for (const [sel, labelIndex, when, onlyGame] of proxies) {
    if (onlyGame && onlyGame !== game) continue;
    const original = $(sel);
    if (!original) continue;
    original.classList.add('zz-tidy-hidden');
    if (labelIndex != null && made.some((m) => m[2] === labelIndex)) continue; // one row per action
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'zz-sheet-row';
    row.dataset.when = when || 'always';
    row.onclick = () => { sheet.close(); const alt = activeExtra && activeExtra.alt[sel] && $(activeExtra.alt[sel]); setTimeout(() => (alt || original).click(), 0); };
    if (EXTRA.length && original.closest(CFG.screen) && !EXTRA.some((x) => x.alt[sel])) row.dataset.noextra = '1';
    rows.append(row);
    made.push([row, original, labelIndex]);
  }
  for (const id of ['#game-music', '#game-background', '#theme', '#background-open', '#adTop', '#proNote']) { const b = $(id); if (b) b.classList.add('zz-tidy-hidden'); }

  // Board zoom: start at 100 %, keep the controls in the sheet (pinch zoom still works on Android).
  const zoom = $('.zz-zoom-controls') || $('.zoom-tools');
  if (zoom) { const fit = $('.zz-fit', zoom); if (fit) fit.click(); zoomBox.append(zoom); } else zoomBox.remove();

  // Crossword: the full clue list sits behind one button so board + keyboard fit the screen.
  if (game === 'crossword') {
    const tools = $('#game .tools'), cols = $('.clue-columns');
    if (tools && cols) {
      const b = document.createElement('button');
      b.type = 'button'; b.id = 'zz-clues';
      b.onclick = () => { document.body.classList.toggle('zz-show-clues'); label(); if (document.body.classList.contains('zz-show-clues')) cols.scrollIntoView({ behavior: 'smooth' }); };
      tools.append(b);
    }
  }

  // Crossword: keep the grid short enough that the keyboard and buttons stay on screen.
  if (game === 'crossword') {
    const board = $('#board'), vp = board && board.closest('.zz-board-viewport');
    if (vp) {
      const fitGrid = () => {
        if (!document.body.classList.contains('zz-playing') || !board.offsetWidth) return;
        const ratio = board.offsetHeight / board.offsetWidth, room = innerHeight * (innerHeight < 760 ? 0.34 : 0.4);
        const w = Math.round(Math.min(vp.parentElement.clientWidth, room / Math.max(ratio, 0.5)));
        if (Math.abs(vp.offsetWidth - w) > 2) vp.style.width = w + 'px';
      };
      new ResizeObserver(fitGrid).observe(board);
      addEventListener('resize', fitGrid);
    }
  }

  function label() {
    $('.zz-head small').textContent = t(9)[CFG.name];
    document.querySelectorAll('.zz-back-label').forEach((bl) => { bl.textContent = t(8); });
    $('h2', sheet).textContent = t(0);
    $('p', zoomBox) && ($('p', zoomBox).textContent = t(1));
    $('.zz-sheet-done', sheet).textContent = t(3);
    gear.setAttribute('aria-label', t(0));
    for (const [row, original, i] of made) {
      const own = (original.getAttribute('aria-label') || original.textContent || '').replace(/^[♫◐⚙↑↻\s]+/, '').trim();
      row.textContent = i != null ? t(i) : own.split(' · ')[0].replace(/\s*→\s*$/, '');
    }
    const c = $('#zz-clues');
    if (c) c.textContent = document.body.classList.contains('zz-show-clues') ? t(5) : t(4);
  }

  gear.onclick = () => { label(); sheet.showModal(); };
  $('.zz-sheet-done', sheet).onclick = () => sheet.close();
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

  // Pro players never see house ads.
  const pro = () => window.EDITION === 'pro' || (window.AndroidPro && window.AndroidPro.isPro && window.AndroidPro.isPro());

  let wasPlaying = null;
  const shown = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
  function setupExtra(x) {
    const n = $(x.nav);
    if (!n || n.dataset.zzTidy) return;
    n.dataset.zzTidy = '1';
    n.classList.add('zz-nav');
    const b = $(x.back, n);
    if (b) { b.classList.add('zz-navbtn', 'zz-back'); b.innerHTML = '<span aria-hidden="true">←</span><span class="zz-back-label"></span>'; }
    const side = $(x.side, n);
    if (side) side.classList.add('zz-navbtn');
    for (const h of x.hide) { const el = $(h); if (el) el.classList.add('zz-tidy-hidden'); }
    label();
  }
  function sync() {
    activeExtra = null;
    for (const x of EXTRA) { if ($(x.screen)) setupExtra(x); for (const h of x.hide) { const el = $(h); if (el) el.classList.add('zz-tidy-hidden'); } if (shown($(x.screen))) activeExtra = x; }
    const playing = shown($(CFG.screen)) || !!activeExtra;
    document.body.classList.toggle('zz-playing', playing);
    document.body.classList.toggle('zz-pro', !!pro());
    const pt = game === 'nonograms' && $('#puzzle-title');
    if (pt) pt.classList.toggle('zz-tidy-hidden', NEW_PICTURE.includes(pt.textContent.trim()));
    sheet.dataset.extra = activeExtra ? '1' : '';
    const spot = playing ? $(activeExtra ? activeExtra.nav : CFG.nav) : $(CFG.menuSpot);
    if (spot && gear.parentElement !== spot) spot.append(gear);
    if (playing !== wasPlaying) {
      wasPlaying = playing;

      if (!playing) document.body.classList.remove('zz-show-clues');
      sheet.dataset.mode = playing ? 'play' : 'menu';
      label();
    }
  }
  let queued = false;
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; sync(); }); } };
  new MutationObserver(later).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
  new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  setInterval(sync, 700);
  sync();
})();
