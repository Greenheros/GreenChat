'use strict';
/* GreenHome — Écran de veille : diaporama de photos + heure, météo, prochain rendez-vous */
(() => {
  const { $, esc } = GH;
  const S = GH.saver = { photos: [], order: [], idx: 0, layer: 0, timer: null };
  GH.saverActive = false;
  const el = $('#saver');
  const layers = [$('#saverA'), $('#saverB')];

  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const cfg = () => GH.config?.screensaver || { delayMin: 5, intervalSec: 12, showClock: true };

  const load = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

  async function next() {
    if (!GH.saverActive) return;
    if (!S.order.length) { S.order = shuffle([...S.photos]); }
    const src = S.order.shift();
    let img;
    try { img = await load(src); } catch { S.timer = setTimeout(next, 500); return; }
    if (!GH.saverActive) return;
    const cur = layers[S.layer]; S.layer ^= 1;
    const nxt = layers[S.layer];
    // Photo dont le format ne colle pas à l'écran (portrait sur écran paysage…) : affichée entière sur un fond flou
    const ri = img.naturalWidth / img.naturalHeight; const rs = window.innerWidth / window.innerHeight;
    const fit = Math.abs(Math.log(ri / rs)) > 0.35;
    const url = `url("${src.replace(/"/g, '%22')}")`;
    nxt.className = 'saver-img';
    nxt.innerHTML = fit ? `<div class="blur" style='background-image:${url}'></div><div class="fg" style='background-image:${url}'></div>` : '';
    nxt.style.backgroundImage = fit ? 'none' : url;
    nxt.style.setProperty('--kb', `${cfg().intervalSec + 3}s`);
    void nxt.offsetWidth; // relance l'animation
    nxt.classList.add('show', Math.random() < 0.5 ? 'kb1' : 'kb2');
    cur.classList.remove('show');
    S.timer = setTimeout(next, cfg().intervalSec * 1000);
  }

  const inNight = () => {
    const c = cfg();
    if (!c.nightDim) return false;
    const now = new Date(); const m = now.getHours() * 60 + now.getMinutes();
    const toMin = (s) => { const [h, mm] = (s || '00:00').split(':').map(Number); return h * 60 + mm; };
    const a = toMin(c.nightFrom); const b = toMin(c.nightTo);
    return a <= b ? m >= a && m < b : m >= a || m < b;
  };

  function updateInfo(now = new Date()) {
    if (!GH.saverActive) return;
    $('#saverInfo').hidden = !cfg().showClock;
    $('#saverTime').textContent = GH.fmtTime(now);
    $('#saverDate').textContent = GH.cap(now.toLocaleDateString(GH.locale, { weekday: 'long', day: 'numeric', month: 'long' }));
    const w = GH.weather;
    if (w) { const i = GH.weatherInfo(w.current.code, w.current.isDay); $('#saverWeather').textContent = `${i.emoji} ${Math.round(w.current.temp)}°`; }
    const ev = GH.home?.nextEvent?.();
    $('#saverEvent').innerHTML = ev ? `<b>${esc(ev.title)}</b>${esc(GH.relDay(GH.evStart(ev)))}${ev.allDay ? '' : ` · ${GH.fmtTime(GH.evStart(ev))}`}` : '';
    const night = inNight();
    $('#saverNight').style.opacity = night ? '0.72' : '0';
    el.classList.toggle('night', night);
  }

  S.start = async () => {
    if (GH.saverActive) return;
    GH.saverActive = true;
    el.hidden = false;
    layers.forEach((l) => { l.className = 'saver-img'; l.style.backgroundImage = 'none'; l.innerHTML = ''; });
    el.querySelector('.saver-empty')?.remove();
    updateInfo();
    try { S.photos = (await GH.api('/api/photos')).photos; } catch { S.photos = []; }
    if (!GH.saverActive) return;
    if (!S.photos.length) {
      const d = document.createElement('div'); d.className = 'saver-empty';
      el.prepend(d);
      return;
    }
    S.order = shuffle([...S.photos]);
    next();
  };
  S.stop = () => {
    if (!GH.saverActive) return;
    GH.saverActive = false;
    clearTimeout(S.timer);
    el.hidden = true;
    GH.lastActivity = Date.now();
    GH.emit('saver-stop');
  };

  // Un toucher réveille l'écran sans déclencher ce qu'il y a dessous
  let swallowUntil = 0;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); swallowUntil = Date.now() + 600; S.stop(); });
  document.addEventListener('click', (e) => { if (Date.now() < swallowUntil) { e.preventDefault(); e.stopPropagation(); } }, true);
  window.addEventListener('keydown', () => S.stop());

  $('#btnSaver').addEventListener('click', () => setTimeout(S.start, 50));
  GH.on('tick', updateInfo);
  setInterval(() => {
    const d = cfg().delayMin;
    if (!GH.saverActive && d > 0 && Date.now() - GH.lastActivity > d * 60e3) S.start();
  }, 5000);
})();
