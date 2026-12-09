'use strict';
/* GreenHome — Tableau de bord d'accueil + démarrage de l'application */
(() => {
  const { $, esc, icon } = GH;
  const HM = GH.home = { events: [], eventsDemo: false };

  /* ---------- Horloge & salutation ---------- */
  GH.on('tick', (now) => {
    if (GH.view !== 'home') return;
    $('#heroTime').textContent = GH.fmtTime(now);
    $('#heroDate').textContent = GH.cap(now.toLocaleDateString(GH.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    const h = now.getHours();
    $('#heroGreet').textContent = h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : h < 23 ? 'Bonsoir' : 'Bonne nuit';
  });

  /* ---------- Météo ---------- */
  function renderWeather() {
    const w = GH.weather; const box = $('#weatherCard');
    if (!w) { box.innerHTML = '<div class="muted">Météo indisponible</div>'; return; }
    const i = GH.weatherInfo(w.current.code, w.current.isDay);
    box.innerHTML = `
      <div class="w-now">
        <div class="w-icon">${i.emoji}</div>
        <div><div class="w-temp">${Math.round(w.current.temp)}°</div></div>
        <div style="margin-left:auto;text-align:right">
          <div class="w-city">${esc(w.city)}</div>
          <div class="w-desc">${esc(i.label)}</div>
          <div class="w-desc">Ressenti ${Math.round(w.current.feels)}° · 💧 ${Math.round(w.current.humidity)} %</div>
          <div class="w-desc">Vent ${Math.round(w.current.wind)} km/h</div>
        </div>
      </div>
      <div class="w-days">${w.daily.slice(0, 5).map((d, k) => {
        const di = GH.weatherInfo(d.code);
        const label = k === 0 ? 'Auj.' : GH.parseYmd(d.date).toLocaleDateString(GH.locale, { weekday: 'short' });
        return `<div class="w-day">${GH.cap(label)}<b>${di.emoji}</b>${Math.round(d.max)}° <span>${Math.round(d.min)}°</span>${d.rain ? `<div class="muted small">💧${d.rain} %</div>` : ''}</div>`;
      }).join('')}</div>`;
  }
  GH.on('weather', renderWeather);

  /* ---------- Agenda du moment ---------- */
  HM.loadEvents = async () => {
    const s = GH.startOfDay(new Date());
    try {
      const r = await GH.agenda.fetchRange(s, GH.addDays(s, 4));
      HM.events = r.events.sort((a, b) => GH.evStart(a) - GH.evStart(b)); HM.eventsDemo = r.demo;
      renderEvents();
    } catch (e) { $('#homeEvents').innerHTML = `<div class="muted">${esc(e.message)}</div>`; }
  };
  HM.nextEvent = () => {
    const now = Date.now();
    return HM.events.find((e) => !e.allDay && GH.evEnd(e) > now)
      || HM.events.find((e) => e.allDay && GH.sameDay(GH.evStart(e), new Date()));
  };
  function renderEvents() {
    const now = new Date();
    const list = HM.events.filter((e) => GH.evEnd(e) > now).slice(0, 10);
    if (!list.length) { $('#homeEvents').innerHTML = '<div class="muted">Rien de prévu ces prochains jours 🎉</div>'; return; }
    let lastDay = '';
    $('#homeEvents').innerHTML = list.map((e) => {
      const s = GH.evStart(e);
      const day = e.allDay && s < now ? "Aujourd'hui" : GH.relDay(s);
      const head = day !== lastDay ? `<div class="mini-day">${esc(day)}</div>` : '';
      lastDay = day;
      const ongoing = !e.allDay && s <= now && GH.evEnd(e) > now;
      return `${head}<button class="mini-ev ${ongoing ? 'now' : ''}" style="--c:${esc(e.color)}" data-hev="${esc(e.id)}">
        <div><div class="n">${esc(e.title)}</div><div class="l">${e.allDay ? 'Toute la journée' : `${GH.fmtTime(s)} – ${GH.fmtTime(GH.evEnd(e))}${ongoing ? ' · en cours' : ''}`}${e.location ? ` · ${esc(e.location)}` : ''}</div></div></button>`;
    }).join('');
  }
  $('#homeEvents').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-hev]'); if (!b) return;
    const e = HM.events.find((x) => x.id === b.dataset.hev);
    if (!e) return;
    if (!GH.agenda.calendars.length) await GH.agenda.loadCalendars();
    GH.agenda.details(e);
  });
  GH.on('agenda-changed', HM.loadEvents);

  /* ---------- Maison : scènes + favoris ---------- */
  function renderHouse() {
    if (GH.view !== 'home') return;
    const H = GH.house;
    $('#homeDemoBadge').hidden = !H.demo;
    const vis = H.visible();
    const favs = GH.config.home.favorites.map(H.get).filter(Boolean);
    let scenes = favs.filter((e) => ['scene', 'script'].includes(e.domain));
    let tiles = favs.filter((e) => !['scene', 'script'].includes(e.domain));
    if (!scenes.length) scenes = vis.filter((e) => e.domain === 'scene').slice(0, 6);
    let hint = '';
    if (!tiles.length) {
      // Sélection automatique tant que rien n'est épinglé
      const pick = ['climate', 'light', 'cover', 'lock', 'media_player', 'switch'];
      tiles = vis.filter((e) => pick.includes(e.domain)).sort((a, b) => pick.indexOf(a.domain) - pick.indexOf(b.domain)).slice(0, 8);
      if (tiles.length) hint = `<p class="muted small" style="margin:10px 0 0">Astuce : appui long sur un appareil → ${icon('star')} pour choisir ce qui apparaît ici.</p>`;
    }
    $('#homeScenes').innerHTML = scenes.map(H.sceneBtn).join('');
    $('#homeTiles').innerHTML = H.error ? `<div class="error-box">Home Assistant injoignable : ${esc(H.error)}</div>`
      : tiles.length ? tiles.map(H.tile).join('') : `<div class="muted">${H.entities.length ? 'Aucun appareil à afficher.' : 'Chargement…'}</div>`;
    const old = $('#homeHint'); if (old) old.outerHTML = '';
    if (hint) $('#homeTiles').insertAdjacentHTML('afterend', `<div id="homeHint">${hint}</div>`);
    H.bindTiles($('#homeTiles'));
    H.bindScenes($('#homeScenes'));
  }
  GH.on('house', renderHouse);

  /* ---------- Actus ---------- */
  function renderNews() {
    const items = GH.news.items.slice(0, 6);
    $('#homeNews').innerHTML = items.length ? items.map((i) => `<button data-hn="${esc(i.id)}"><b class="dot ${i.cats.includes('cyber') ? 'cyber' : i.cats.includes('ia') ? 'ia' : 'it'}"></b><div><div class="n">${esc(i.title)}</div><div class="s">${esc(i.source)} · ${GH.ago(i.date)}</div></div></button>`).join('')
      : `<div class="muted">${GH.news.loading ? 'Chargement…' : 'Aucune actualité (vérifie les sources dans les Réglages)'}</div>`;
  }
  $('#homeNews').addEventListener('click', (e) => { const b = e.target.closest('[data-hn]'); if (b) GH.news.open(b.dataset.hn); });
  GH.on('news', renderNews);

  GH.on('view', (v) => {
    if (v !== 'home') return;
    GH.tick(); renderHouse(); renderEvents(); renderNews(); renderWeather();
    GH.house.refresh();
  });
  GH.on('saver-stop', () => { if (GH.view === 'home') { HM.loadEvents(); GH.house.refresh(); } });

  /* ---------- Démarrage ---------- */
  (async () => {
    try { await GH.loadConfig(); }
    catch (e) { GH.toast(`Serveur injoignable : ${e.message}`, true); return; }
    GH.show((location.hash.slice(1).split('?')[0]) || 'home');
    GH.tick();
    setInterval(GH.tick, 1000);
    GH.refreshWeather();
    setInterval(GH.refreshWeather, 15 * 60e3);
    HM.loadEvents();
    setInterval(() => { if (!document.hidden) HM.loadEvents(); }, 5 * 60e3);
    GH.house.refresh();
    GH.news.load();
    GH.agenda.loadCalendars();
    GH.emit('ready');
  })();
})();
