// Zenith & Zero: "Upgrade to Pro" (one-time Google Play purchase that removes ads). Android app only.
// The button appears once Google Play has the product and its local price; it is hidden for Pro players.
// Links that used to open the separate Pro app (href="#pro-upgrade") start the purchase instead.
(() => {
  const P = window.AndroidPro;
  if (!P) return;
  const T = {
    en: ['Upgrade to Pro', 'No ads, forever'], fr: ['Passer à Pro', 'Sans publicité, pour toujours'],
    de: ['Auf Pro upgraden', 'Für immer werbefrei'], es: ['Mejorar a Pro', 'Sin anuncios, para siempre'],
    it: ['Passa a Pro', 'Senza pubblicità, per sempre'], pt: ['Atualizar para Pro', 'Sem anúncios, para sempre'],
    ru: ['Перейти на Pro', 'Без рекламы навсегда'], zh: ['升级到专业版', '永久去除广告'],
    ja: ['Proにアップグレード', '広告なし（永久）'], ko: ['Pro로 업그레이드', '광고 영구 제거'],nl:["Upgraden naar Pro","Voor altijd zonder advertenties"],pl:["Przejdź na Pro","Bez reklam na zawsze"],tr:["Pro'ya yükselt","Sonsuza dek reklamsız"],id:["Tingkatkan ke Pro","Tanpa iklan, selamanya"],vi:["Nâng cấp lên Pro","Không quảng cáo, mãi mãi"],
  };
  const lang = () => {
    const l = ((document.documentElement.lang || navigator.language || 'en') + '').toLowerCase().slice(0, 2);
    return T[l] ? l : 'en';
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href="#pro-upgrade"]');
    if (!a) return;
    e.preventDefault(); e.stopPropagation();
    if (P.available()) P.buy(); else P.restore();
  }, true);
  if (P.isPro()) return;
  let btn = null;
  const place = () => {
    if (P.isPro()) { if (btn) btn.remove(); return; }
    const host = document.querySelector('#menu,#home,#app') || document.body;
    if (!btn) {
      btn = document.createElement('button'); btn.type = 'button'; btn.id = 'zzUpgradePro';
      const sample = host.querySelector('button');
      if (sample && sample.className) btn.className = sample.className;
      btn.style.cssText = 'display:block;margin:10px auto;font-weight:700';
      btn.addEventListener('click', () => P.buy());
    }
    const [title, sub] = T[lang()];
    const price = P.price();
    btn.textContent = `${title}${price ? ' · ' + price : ''} — ${sub}`;
    btn.hidden = !P.available();
    if (btn.parentNode !== host) host.append(btn);
  };
  place();
  setInterval(place, 2000);
})();
