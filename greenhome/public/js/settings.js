'use strict';
/* GreenHome — Réglages */
(() => {
  const { $, $$, esc, icon, api } = GH;
  const ACCENTS = ['#2ee59d', '#4dabf7', '#b197fc', '#ff922b', '#ff6b6b', '#ffd43b', '#20c997', '#f783ac'];
  const setStatus = (id, msg, kind = '') => { const s = $(id); s.textContent = msg; s.className = `status ${kind}`; };

  function render() {
    const c = GH.config;
    if (!c) return;
    // Domotique
    if (document.activeElement !== $('#haUrl')) $('#haUrl').value = c.ha.url;
    $('#haToken').placeholder = c.ha.hasToken ? '•••••••• (enregistré — laisser vide pour le garder)' : 'Colle ici le jeton longue durée';
    if (!$('#haStatus').dataset.busy) setStatus('#haStatus', c.ha.configured ? 'Configuré' : 'Mode démo', c.ha.configured ? 'ok' : '');
    $('#haClear').hidden = !c.ha.configured;
    // Google
    if (document.activeElement !== $('#gClientId')) $('#gClientId').value = c.google.clientId;
    $('#gSecret').placeholder = c.google.hasSecret ? '•••••••• (enregistré)' : 'GOCSPX-…';
    const ready = c.google.clientId && c.google.hasSecret;
    $('#gConnect').hidden = c.google.connected;
    $('#gConnect').classList.toggle('disabled', !ready);
    $('#gConnect').style.pointerEvents = ready ? '' : 'none';
    $('#gConnect').style.opacity = ready ? '' : '.5';
    $('#gLogout').hidden = !c.google.connected;
    setStatus('#gStatus', c.google.connected ? `Connecté${c.google.email ? ` : ${c.google.email}` : ''}` : ready ? 'Prêt à connecter (depuis le PC)' : 'Non configuré — agenda en démo', c.google.connected ? 'ok' : '');
    // Veille
    $('#ssDelay').value = String(c.screensaver.delayMin);
    $('#ssInterval').value = String(c.screensaver.intervalSec);
    $('#ssClock').checked = c.screensaver.showClock;
    $('#ssNight').checked = c.screensaver.nightDim;
    $('#ssNightFrom').value = c.screensaver.nightFrom;
    $('#ssNightTo').value = c.screensaver.nightTo;
    // Météo
    $('#wCity').textContent = c.weather.city || `${c.weather.lat}, ${c.weather.lon}`;
    // Flux
    renderFeeds();
    // Affichage
    $('#accentSwatches').innerHTML = ACCENTS.map((a) => `<button style="--c:${a}" data-accent="${a}" class="${a === c.display.accent ? 'active' : ''}" aria-label="${a}"></button>`).join('');
    $('#lanUrls').innerHTML = c.lanUrls.length ? c.lanUrls.map((u) => `<code>${esc(u)}</code>`).join('') : '<span class="muted">Adresse réseau introuvable</span>';
    renderCalSettings();
  }

  /* ---------- Domotique ---------- */
  $('#haSave').onclick = async () => {
    try {
      await GH.saveConfig({ ha: { url: $('#haUrl').value, token: $('#haToken').value } });
      $('#haToken').value = '';
      GH.toast('Home Assistant enregistré');
      GH.house.refresh();
    } catch (e) { GH.toast(e.message, true); }
  };
  $('#haTest').onclick = async () => {
    $('#haStatus').dataset.busy = '1';
    setStatus('#haStatus', 'Test en cours…');
    try {
      if ($('#haUrl').value !== GH.config.ha.url || $('#haToken').value) await $('#haSave').onclick();
      const r = await api('/api/ha/test', { method: 'POST' });
      setStatus('#haStatus', `✓ Connecté à « ${r.name} » (v${r.version})`, 'ok');
    } catch (e) { setStatus('#haStatus', `✗ ${e.message}`, 'err'); }
    delete $('#haStatus').dataset.busy;
  };
  $('#haClear').onclick = async () => {
    if (!(await GH.confirm('Repasser en mode démo ?', 'Le jeton Home Assistant enregistré sera effacé.', 'Effacer le jeton'))) return;
    await GH.saveConfig({ ha: { clearToken: true } });
    GH.house.refresh();
  };

  /* ---------- Google ---------- */
  $('#gSave').onclick = async () => {
    try {
      await GH.saveConfig({ google: { clientId: $('#gClientId').value, clientSecret: $('#gSecret').value } });
      $('#gSecret').value = '';
      GH.toast('Identifiants Google enregistrés');
    } catch (e) { GH.toast(e.message, true); }
  };
  $('#gConnect').addEventListener('click', (e) => {
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) {
      e.preventDefault();
      GH.openSheet(`<div class="sheet-head"><h2>À faire depuis le PC</h2><button class="btn icon" data-close>${icon('x')}</button></div>
        <p>Google n'accepte le retour de connexion que vers <b>localhost</b>. Sur le PC qui fait tourner GreenHome, ouvre :</p>
        <code class="picker-link">http://localhost:${location.port || 80}/#settings</code>
        <p class="muted">puis clique sur « Connecter Google ». La tablette en profitera automatiquement, il n'y a rien à faire ici.</p>
        <div class="sheet-foot"><button class="btn primary" data-close>Compris</button></div>`);
    }
  });
  $('#gLogout').onclick = async () => {
    if (!(await GH.confirm('Déconnecter Google ?', "L'agenda repassera en mode démo. Les photos déjà copiées restent sur le PC.", 'Déconnecter'))) return;
    GH.config = await api('/api/google/logout', { method: 'POST' });
    GH.emit('config', GH.config); GH.emit('google-changed');
  };
  async function renderCalSettings() {
    const box = $('#calSettings');
    const cals = GH.agenda.calendars;
    if (!cals.length) { box.innerHTML = ''; return; }
    const c = GH.config.calendar;
    const writable = cals.filter((x) => x.writable);
    box.innerHTML = `<div class="muted small" style="margin-bottom:6px">Agendas affichés ${GH.agenda.demo ? '(démo)' : ''}</div>
      ${cals.map((x) => `<label class="cal-set check"><input type="checkbox" data-calshow="${esc(x.id)}" ${c.hidden.includes(x.id) ? '' : 'checked'}><b class="dot" style="--c:${esc(x.color)}"></b><span class="name">${esc(x.name)}</span></label>`).join('')}
      <label>Agenda par défaut pour les nouveaux événements
        <select id="calDefault">${writable.map((x) => `<option value="${esc(x.id)}" ${x.id === (c.defaultId || writable.find((w) => w.primary)?.id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      </label>`;
    $$('[data-calshow]', box).forEach((cb) => cb.addEventListener('change', async () => {
      const hidden = new Set(GH.config.calendar.hidden);
      if (cb.checked) hidden.delete(cb.dataset.calshow); else hidden.add(cb.dataset.calshow);
      await GH.saveConfig({ calendar: { hidden: [...hidden] } });
      GH.emit('agenda-changed');
    }));
    $('#calDefault', box)?.addEventListener('change', (e) => GH.saveConfig({ calendar: { defaultId: e.target.value } }));
  }

  /* ---------- Photos ---------- */
  let pollTimer = null;
  async function refreshPhotos() {
    try {
      const r = await api('/api/photos');
      $('#photoStrip').innerHTML = r.photos.slice(0, 40).map((p) => `<img src="${esc(p)}" alt="" loading="lazy">`).join('');
      setStatus('#photoStatus', `${r.photos.length} photo${r.photos.length > 1 ? 's' : ''} en réserve`);
      renderJob(r.job);
    } catch (e) { setStatus('#photoStatus', e.message, 'err'); }
  }
  function renderJob(job) {
    const box = $('#pickerBox');
    clearTimeout(pollTimer);
    if (!job) { box.hidden = true; return; }
    box.hidden = false;
    if (job.state === 'waiting') {
      box.innerHTML = `<p><b>1.</b> Ouvre le sélecteur Google Photos (sur cette tablette, ton téléphone ou le PC) :</p>
        <a class="btn primary" href="${esc(job.pickerUri)}" target="_blank" rel="noopener">${icon('external')} Ouvrir Google Photos</a>
        <code class="picker-link">${esc(job.pickerUri)}</code>
        <p><b>2.</b> Choisis tes photos ou albums, puis valide avec « OK ». Le téléchargement démarre tout seul ici.</p>
        <div class="row gap"><span class="muted small">En attente de ta sélection…</span><button class="btn ghost" id="pickCancel">Annuler</button></div>`;
      $('#pickCancel').onclick = async () => { await api('/api/photos/picker', { method: 'DELETE' }); refreshPhotos(); };
      pollTimer = setTimeout(refreshPhotos, 3000);
    } else if (job.state === 'downloading') {
      box.innerHTML = `<p>Téléchargement des photos : <b>${job.done}</b> / ${job.total || '…'}</p>`;
      pollTimer = setTimeout(refreshPhotos, 1500);
    } else if (job.state === 'done') {
      box.innerHTML = `<p class="status ok">✓ ${job.done - (job.failed || 0)} photo(s) ajoutée(s)${job.failed ? ` — ${job.failed} en échec` : ''}.</p>`;
    } else {
      box.innerHTML = `<p class="status err">✗ ${esc(job.error || 'Erreur')}</p>`;
    }
  }
  $('#pickPhotos').onclick = async () => {
    try { renderJob(await api('/api/photos/picker', { method: 'POST' })); }
    catch (e) { GH.toast(e.message, true); }
  };
  $('#clearPhotos').onclick = async () => {
    if (!(await GH.confirm('Effacer toutes les photos ?', 'Les photos copiées dans data/photos seront supprimées du PC (pas de ton compte Google).', 'Effacer'))) return;
    await api('/api/photos', { method: 'DELETE' });
    refreshPhotos();
  };
  $('#previewSaver').onclick = () => setTimeout(GH.saver.start, 50);
  const saveSaver = () => GH.saveConfig({
    screensaver: {
      delayMin: Number($('#ssDelay').value), intervalSec: Number($('#ssInterval').value), showClock: $('#ssClock').checked,
      nightDim: $('#ssNight').checked, nightFrom: $('#ssNightFrom').value || '22:00', nightTo: $('#ssNightTo').value || '07:00',
    },
  });
  ['#ssDelay', '#ssInterval', '#ssClock', '#ssNight', '#ssNightFrom', '#ssNightTo'].forEach((s) => $(s).addEventListener('change', saveSaver));

  /* ---------- Météo ---------- */
  let wTimer = null;
  $('#wSearch').addEventListener('input', (e) => {
    clearTimeout(wTimer);
    const q = e.target.value.trim();
    if (q.length < 2) { $('#wResults').innerHTML = ''; return; }
    wTimer = setTimeout(async () => {
      try {
        const r = await api(`/api/weather/search?q=${encodeURIComponent(q)}`);
        $('#wResults').innerHTML = r.results.map((x, i) => `<button data-w="${i}">${esc(x.name)}<span>${esc(x.region)}</span></button>`).join('') || '<span class="muted small">Aucune ville trouvée</span>';
        $$('#wResults [data-w]').forEach((b) => b.addEventListener('click', async () => {
          const x = r.results[b.dataset.w];
          await GH.saveConfig({ weather: { city: x.name, lat: x.lat, lon: x.lon } });
          $('#wResults').innerHTML = ''; $('#wSearch').value = '';
          GH.refreshWeather(); GH.toast(`Météo : ${x.name}`);
        }));
      } catch (err) { $('#wResults').innerHTML = `<span class="status err">${esc(err.message)}</span>`; }
    }, 350);
  });

  /* ---------- Flux d'actualité ---------- */
  const CAT = { it: 'IT & Tech', ia: 'IA', cyber: 'Cyber' };
  function renderFeeds() {
    const errs = Object.fromEntries((GH.news.sources || []).map((s) => [s.id, s]));
    $('#feedList').innerHTML = GH.config.feeds.map((f, i) => {
      const st = errs[f.id];
      return `<div class="feed">
        <input type="checkbox" data-fon="${i}" ${f.on ? 'checked' : ''} aria-label="Activer">
        <div class="info"><b>${esc(f.name)} <span class="tag ${f.cat}" style="display:inline">${CAT[f.cat]}</span></b>
          <span>${st?.error ? `<i class="err">⚠ ${esc(st.error)}</i> · ` : st ? `${st.count} articles · ` : ''}${esc(f.url)}</span></div>
        <button class="x" data-fdel="${i}" aria-label="Supprimer">${icon('trash')}</button></div>`;
    }).join('');
  }
  const saveFeeds = async (feeds) => { await GH.saveConfig({ feeds }); GH.news.load(true); };
  $('#feedList').addEventListener('change', (e) => {
    const cb = e.target.closest('[data-fon]'); if (!cb) return;
    const feeds = GH.config.feeds.map((f, i) => (i === Number(cb.dataset.fon) ? { ...f, on: cb.checked } : f));
    saveFeeds(feeds);
  });
  $('#feedList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-fdel]'); if (!b) return;
    const f = GH.config.feeds[b.dataset.fdel];
    if (!(await GH.confirm('Supprimer cette source ?', f.name, 'Supprimer'))) return;
    saveFeeds(GH.config.feeds.filter((_, i) => i !== Number(b.dataset.fdel)));
  });
  $('#feedAdd').onclick = () => {
    const url = $('#feedUrl').value.trim();
    if (!/^https?:\/\//.test(url)) return GH.toast('Adresse du flux invalide (doit commencer par http)', true);
    let name = $('#feedName').value.trim();
    if (!name) { try { name = new URL(url).hostname.replace(/^www\./, ''); } catch { name = url; } }
    saveFeeds([...GH.config.feeds, { id: `f${Date.now().toString(36)}`, name, url, cat: $('#feedCat').value, on: true }]);
    $('#feedUrl').value = ''; $('#feedName').value = '';
  };

  /* ---------- Affichage ---------- */
  $('#accentSwatches').addEventListener('click', (e) => { const b = e.target.closest('[data-accent]'); if (b) GH.saveConfig({ display: { accent: b.dataset.accent } }); });

  /* ---------- Branchements ---------- */
  GH.on('config', render);
  GH.on('calendars', () => { if (GH.view === 'settings') renderCalSettings(); });
  GH.on('news', () => { if (GH.view === 'settings') renderFeeds(); });
  GH.on('view', async (v) => {
    if (v !== 'settings') return;
    render(); refreshPhotos();
    if (!GH.agenda.calendars.length) { await GH.agenda.loadCalendars(); renderCalSettings(); }
    if (!GH.news.sources.length) GH.news.load();
  });
  // Retour de la connexion Google (#settings?google=ok)
  const m = location.hash.match(/google=([^&]+)/);
  if (m) {
    const ok = m[1] === 'ok';
    setTimeout(() => GH.toast(ok ? 'Compte Google connecté ✓' : `Connexion Google refusée : ${decodeURIComponent(m[1])}`, !ok), 400);
    if (ok) GH.on('ready', () => { GH.emit('google-changed'); });
  }
})();
