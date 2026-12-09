'use strict';
/* GreenHome — Domotique (Home Assistant ou maison de démo) */
(() => {
  const { $, $$, esc, icon, api } = GH;
  const H = GH.house = { entities: [], demo: false, error: '', area: 'all', type: 'all', query: '' };

  const TYPES = [
    { id: 'all', label: 'Tout' },
    { id: 'light', label: 'Lumières', domains: ['light'] },
    { id: 'switch', label: 'Prises & interrupteurs', domains: ['switch', 'input_boolean', 'fan'] },
    { id: 'cover', label: 'Volets', domains: ['cover'] },
    { id: 'climate', label: 'Climat', domains: ['climate'] },
    { id: 'media', label: 'Médias', domains: ['media_player'] },
    { id: 'security', label: 'Sécurité', domains: ['lock', 'camera', 'binary_sensor'] },
    { id: 'sensor', label: 'Capteurs', domains: ['sensor'] },
    { id: 'scene', label: 'Scènes & scripts', domains: ['scene', 'script', 'automation'] },
    { id: 'other', label: 'Autres', domains: ['vacuum'] },
  ];
  const typeOf = (e) => (TYPES.find((t) => t.domains?.includes(e.domain)) || TYPES.at(-1)).id;

  /* ---------- Présentation d'un état ---------- */
  const OPEN_CLASSES = ['door', 'window', 'garage_door', 'opening', 'lock'];
  const isOn = (e) => {
    switch (e.domain) {
      case 'cover': return ['open', 'opening'].includes(e.state);
      case 'lock': return e.state === 'unlocked';
      case 'media_player': return ['playing', 'on'].includes(e.state);
      case 'climate': return e.state !== 'off';
      case 'vacuum': return ['cleaning', 'returning'].includes(e.state);
      default: return e.state === 'on';
    }
  };
  const isAlert = (e) => e.domain === 'lock' || (e.domain === 'binary_sensor' && ['door', 'window', 'garage_door', 'opening', 'smoke', 'moisture', 'gas', 'problem', 'safety'].includes(e.attrs.deviceClass));
  const STATES = {
    on: 'Allumé', off: 'Éteint', open: 'Ouvert', closed: 'Fermé', opening: 'Ouverture…', closing: 'Fermeture…',
    locked: 'Verrouillé', unlocked: 'Déverrouillé', locking: 'Verrouillage…', unlocking: 'Déverrouillage…', jammed: 'Bloqué',
    playing: 'Lecture', paused: 'En pause', idle: 'Inactif', standby: 'Veille', buffering: 'Chargement…',
    heat: 'Chauffage', cool: 'Clim', auto: 'Auto', heat_cool: 'Auto', dry: 'Déshumidif.', fan_only: 'Ventilation',
    docked: 'À la base', cleaning: 'Nettoyage', returning: 'Retour à la base', error: 'Erreur',
    unavailable: 'Indisponible', unknown: 'Inconnu', scening: '',
  };
  function stateLabel(e) {
    const a = e.attrs;
    if (e.domain === 'binary_sensor') {
      const dc = a.deviceClass;
      if (OPEN_CLASSES.includes(dc)) return e.state === 'on' ? 'Ouvert' : 'Fermé';
      if (dc === 'motion' || dc === 'occupancy' || dc === 'presence') return e.state === 'on' ? 'Détecté' : 'RAS';
      if (['smoke', 'gas', 'moisture', 'problem', 'safety'].includes(dc)) return e.state === 'on' ? 'Alerte !' : 'OK';
      return e.state === 'on' ? 'Actif' : 'Inactif';
    }
    if (e.domain === 'light' && e.state === 'on' && a.brightness) return `${Math.round(a.brightness / 2.55)} %`;
    if (e.domain === 'cover' && a.position != null && !['opening', 'closing'].includes(e.state)) return a.position === 0 ? 'Fermé' : a.position === 100 ? 'Ouvert' : `Ouvert à ${a.position} %`;
    if (e.domain === 'climate') return `${STATES[e.state] || e.state}${a.currentTemp != null ? ` · ${fmtNum(a.currentTemp)} °C` : ''}`;
    if (e.domain === 'media_player' && e.state === 'playing' && a.mediaTitle) return a.mediaTitle;
    if (e.domain === 'scene' || e.domain === 'script') return e.domain === 'scene' ? 'Scène' : 'Script';
    if (e.domain === 'automation') return e.state === 'on' ? 'Activée' : 'Désactivée';
    if (e.domain === 'vacuum' && a.battery != null) return `${STATES[e.state] || e.state} · ${a.battery} %`;
    return STATES[e.state] ?? e.state;
  }
  const fmtNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n.toLocaleString(GH.locale, { maximumFractionDigits: 1 }) : v; };
  function iconOf(e) {
    const dc = e.attrs.deviceClass;
    switch (e.domain) {
      case 'light': return 'bulb';
      case 'switch': case 'input_boolean': return dc === 'outlet' ? 'plug' : 'power';
      case 'fan': return 'fan';
      case 'cover': return 'cover';
      case 'climate': return 'thermo';
      case 'lock': return e.state === 'locked' ? 'lock' : 'unlock';
      case 'media_player': return 'tv';
      case 'scene': return 'sparkle';
      case 'script': return 'script';
      case 'automation': return 'auto';
      case 'vacuum': return 'robot';
      case 'camera': return 'camera';
      case 'binary_sensor': return OPEN_CLASSES.includes(dc) ? 'door' : dc === 'motion' || dc === 'occupancy' ? 'eye' : dc === 'moisture' ? 'drop' : 'shield';
      default:
        if (dc === 'temperature') return 'thermo';
        if (dc === 'humidity' || dc === 'moisture') return 'drop';
        if (['power', 'energy', 'current', 'voltage'].includes(dc)) return 'bolt';
        return 'gauge';
    }
  }
  const isNumeric = (e) => e.domain === 'sensor' && e.state !== '' && Number.isFinite(Number(e.state));

  /* ---------- Rendu d'une tuile ---------- */
  H.tile = (e) => {
    const on = isOn(e);
    const ro = ['sensor', 'binary_sensor'].includes(e.domain);
    const cls = ['tile', e.domain, on ? 'on' : '', isAlert(e) ? 'alert' : '', ro ? 'ro' : ''].join(' ');
    let body;
    if (isNumeric(e)) body = `<div><div class="tv">${fmtNum(e.state)}<small>${esc(e.attrs.unit || '')}</small></div><div class="tn">${esc(e.name)}</div></div>`;
    else body = `<div><div class="tn">${esc(e.name)}</div><div class="ts">${esc(stateLabel(e))}</div></div>`;
    const bar = e.domain === 'light' && on && e.attrs.brightness ? `<div class="bar" style="width:${Math.round(e.attrs.brightness / 2.55)}%"></div>` : e.domain === 'cover' && e.attrs.position ? `<div class="bar" style="width:${e.attrs.position}%"></div>` : '';
    return `<button class="${cls}" data-eid="${esc(e.id)}"><div class="ti">${icon(iconOf(e))}</div>${body}${ro ? '' : `<span class="more" data-more>${icon('more')}</span>`}${bar}</button>`;
  };
  H.bindTiles = (root) => $$('.tile[data-eid]', root).forEach((el) => {
    const id = el.dataset.eid;
    GH.press(el, {
      tap: (ev) => { const e = H.get(id); if (!e) return; if (ev.target.closest('[data-more]')) H.detail(e); else H.tap(e, el); },
      long: () => { const e = H.get(id); if (e) H.detail(e); },
    });
  });
  H.sceneBtn = (e) => `<button class="scene-btn" data-scene="${esc(e.id)}">${icon(e.domain === 'script' ? 'script' : 'sparkle')}${esc(e.name)}</button>`;
  H.bindScenes = (root) => $$('[data-scene]', root).forEach((b) => GH.press(b, {
    tap: () => { const e = H.get(b.dataset.scene); if (e) H.tap(e, b); },
    long: () => { const e = H.get(b.dataset.scene); if (e) H.detail(e); },
  }));
  H.get = (id) => H.entities.find((e) => e.id === id);

  /* ---------- Commandes ---------- */
  H.call = async (domain, service, data = {}) => {
    try { await api('/api/ha/service', { method: 'POST', body: { domain, service, data } }); }
    catch (err) { GH.toast(`Commande refusée : ${err.message}`, true); }
    setTimeout(H.refresh, 500);
    setTimeout(H.refresh, 2500);
  };
  const optimistic = (e, patch) => { Object.assign(e, patch); H.render(); GH.emit('house', H); };

  H.tap = async (e, el) => {
    const id = { entity_id: e.id };
    const flash = () => { el?.classList.add('busy'); setTimeout(() => el?.classList.remove('busy'), 700); };
    switch (e.domain) {
      case 'light': case 'switch': case 'input_boolean': case 'fan': case 'automation':
        optimistic(e, { state: e.state === 'on' ? 'off' : 'on' });
        return H.call(e.domain, 'toggle', id);
      case 'cover': {
        const close = isOn(e);
        optimistic(e, { state: close ? 'closing' : 'opening' });
        return H.call('cover', close ? 'close_cover' : 'open_cover', id);
      }
      case 'lock':
        if (e.state === 'locked') {
          if (!(await GH.confirm('Déverrouiller ?', `${e.name} va être déverrouillé.`, 'Déverrouiller'))) return;
          optimistic(e, { state: 'unlocking' }); return H.call('lock', 'unlock', id);
        }
        optimistic(e, { state: 'locking' }); return H.call('lock', 'lock', id);
      case 'media_player':
        if (e.state === 'off') return H.call('media_player', 'turn_on', id);
        optimistic(e, { state: e.state === 'playing' ? 'paused' : 'playing' });
        return H.call('media_player', 'media_play_pause', id);
      case 'scene': case 'script':
        flash(); GH.toast(`« ${e.name} » lancé`);
        return H.call(e.domain, 'turn_on', id);
      case 'vacuum':
        return H.call('vacuum', isOn(e) ? 'return_to_base' : 'start', id);
      default:
        return H.detail(e);
    }
  };

  /* ---------- Fiche détaillée ---------- */
  const slider = (id, value, min = 0, max = 100, step = 1) => `<input type="range" class="big-slider" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" style="--p:${((value - min) / (max - min)) * 100}%">`;
  const bindSlider = (sh, sel, onInput, onChange) => {
    const s = $(sel, sh);
    if (!s) return;
    const upd = () => { s.style.setProperty('--p', `${((s.value - s.min) / (s.max - s.min)) * 100}%`); onInput?.(Number(s.value)); };
    s.addEventListener('input', upd);
    s.addEventListener('change', () => onChange(Number(s.value)));
  };

  H.detail = (e) => {
    const a = e.attrs; const id = { entity_id: e.id };
    const fav = GH.config.home.favorites.includes(e.id);
    let body = '';
    switch (e.domain) {
      case 'light': {
        const pct = e.state === 'on' ? Math.round((a.brightness || 255) / 2.55) : 0;
        const dim = !a.colorModes || a.colorModes.some((m) => m !== 'onoff');
        body = dim ? `<div class="big-value" id="dVal">${pct} %</div>${slider('dSlider', pct)}` : '';
        body += `<div class="ctrl-row"><button class="btn" data-svc="turn_off">Éteindre</button><button class="btn primary" data-svc="turn_on">Allumer</button></div>`;
        break;
      }
      case 'cover': {
        const pos = a.position ?? (e.state === 'open' ? 100 : 0);
        body = (a.position != null ? `<div class="big-value" id="dVal">${pos} %</div>${slider('dSlider', pos)}` : '')
          + `<div class="ctrl-row"><button class="btn" data-svc="close_cover">Fermer</button><button class="btn" data-svc="stop_cover">Stop</button><button class="btn primary" data-svc="open_cover">Ouvrir</button></div>`;
        break;
      }
      case 'climate': {
        const t = a.targetTemp ?? 20;
        body = `<p class="muted" style="text-align:center">Actuellement ${a.currentTemp != null ? `${fmtNum(a.currentTemp)} °C` : '—'}${a.hvacAction ? ` · ${a.hvacAction === 'heating' ? 'chauffe' : a.hvacAction === 'cooling' ? 'refroidit' : 'au repos'}` : ''}</p>
          <div class="thermo"><button class="btn" id="tMinus">−</button><div class="big-value" id="dVal">${fmtNum(t)} °C</div><button class="btn" id="tPlus">+</button></div>
          <div class="ctrl-row">${(a.hvacModes || ['off', 'heat']).map((m) => `<button class="btn ${m === e.state ? 'primary' : ''}" data-mode="${esc(m)}">${esc(m === 'off' ? 'Arrêt' : STATES[m] || m)}</button>`).join('')}</div>`;
        break;
      }
      case 'media_player': {
        const vol = Math.round((a.volume ?? 0) * 100);
        body = `${a.mediaTitle ? `<p style="text-align:center"><b>${esc(a.mediaTitle)}</b>${a.mediaArtist ? `<br><span class="muted">${esc(a.mediaArtist)}</span>` : ''}</p>` : ''}
          <div class="ctrl-row"><button class="btn" data-svc="media_previous_track">⏮</button><button class="btn primary" data-svc="media_play_pause">${icon(e.state === 'playing' ? 'pause' : 'play')}</button><button class="btn" data-svc="media_next_track">⏭</button></div>
          <div class="muted small" style="margin-top:14px">Volume <b id="dVal">${vol} %</b></div>${slider('dSlider', vol)}
          <div class="ctrl-row"><button class="btn" data-svc="${e.state === 'off' ? 'turn_on' : 'turn_off'}">${icon('power')} ${e.state === 'off' ? 'Allumer' : 'Éteindre'}</button></div>`;
        break;
      }
      case 'lock':
        body = `<div class="ctrl-row"><button class="btn" data-svc="unlock">${icon('unlock')} Déverrouiller</button><button class="btn primary" data-svc="lock">${icon('lock')} Verrouiller</button></div>`;
        break;
      case 'switch': case 'input_boolean': case 'fan': case 'automation':
        body = `<div class="ctrl-row"><button class="btn" data-svc="turn_off">Éteindre</button><button class="btn primary" data-svc="turn_on">Allumer</button></div>`;
        break;
      case 'scene': case 'script':
        body = `<div class="ctrl-row"><button class="btn primary" data-svc="turn_on">${icon('sparkle')} Lancer</button></div>`;
        break;
      case 'vacuum':
        body = `<div class="ctrl-row"><button class="btn primary" data-svc="start">Démarrer</button><button class="btn" data-svc="pause">Pause</button><button class="btn" data-svc="return_to_base">Retour base</button></div>`;
        break;
      case 'camera':
        body = `<img class="cam-img" id="camImg" alt="" src="/api/ha/camera/${encodeURIComponent(e.id)}?t=${Date.now()}">`;
        break;
      default:
        body = `<div class="big-value">${isNumeric(e) ? `${fmtNum(e.state)} <small class="muted">${esc(a.unit || '')}</small>` : esc(stateLabel(e))}</div>`;
    }
    const sh = GH.openSheet(`
      <div class="sheet-head"><div class="tile-ic">${icon(iconOf(e))}</div><h2>${esc(e.name)}<div class="muted small">${esc(e.area || '')}${e.area ? ' · ' : ''}${esc(stateLabel(e))}</div></h2><button class="btn icon" data-close>${icon('x')}</button></div>
      ${body}
      <dl class="kv"><dt>Entité</dt><dd>${esc(e.id)}</dd><dt>Dernier changement</dt><dd>${e.changed ? GH.ago(Date.parse(e.changed)) : '—'}</dd></dl>
      <div class="sheet-foot"><button class="btn ghost" id="dHide">Masquer</button><span class="spacer"></span><button class="btn ${fav ? 'primary' : ''}" id="dFav">${icon('star')} ${fav ? "Sur l'accueil" : "Épingler à l'accueil"}</button></div>`,
    { wide: e.domain === 'camera', onClose: () => clearInterval(H._camTimer) });

    $$('[data-svc]', sh).forEach((b) => b.addEventListener('click', () => { H.call(e.domain, b.dataset.svc, id); if (e.domain === 'scene' || e.domain === 'script') GH.closeSheet(); }));
    const val = $('#dVal', sh);
    if (e.domain === 'light') bindSlider(sh, '#dSlider', (v) => { val.textContent = `${v} %`; }, (v) => H.call('light', v ? 'turn_on' : 'turn_off', v ? { ...id, brightness_pct: v } : id));
    if (e.domain === 'cover') bindSlider(sh, '#dSlider', (v) => { val.textContent = `${v} %`; }, (v) => H.call('cover', 'set_cover_position', { ...id, position: v }));
    if (e.domain === 'media_player') bindSlider(sh, '#dSlider', (v) => { val.textContent = `${v} %`; }, (v) => H.call('media_player', 'volume_set', { ...id, volume_level: v / 100 }));
    if (e.domain === 'climate') {
      let t = a.targetTemp ?? 20; let timer = null;
      const step = a.step || 0.5;
      const set = (d) => {
        t = Math.min(a.maxTemp ?? 35, Math.max(a.minTemp ?? 5, Math.round((t + d) / step) * step));
        val.textContent = `${fmtNum(t)} °C`;
        clearTimeout(timer); timer = setTimeout(() => H.call('climate', 'set_temperature', { ...id, temperature: t }), 700);
      };
      $('#tMinus', sh).onclick = () => set(-step);
      $('#tPlus', sh).onclick = () => set(step);
      $$('[data-mode]', sh).forEach((b) => b.addEventListener('click', () => {
        $$('[data-mode]', sh).forEach((x) => x.classList.toggle('primary', x === b));
        H.call('climate', 'set_hvac_mode', { ...id, hvac_mode: b.dataset.mode });
      }));
    }
    if (e.domain === 'camera') H._camTimer = setInterval(() => { const img = $('#camImg', sh); if (img) img.src = `/api/ha/camera/${encodeURIComponent(e.id)}?t=${Date.now()}`; }, 3000);
    $('#dFav', sh).onclick = async () => {
      const favs = GH.config.home.favorites.filter((x) => x !== e.id);
      if (!fav) favs.push(e.id);
      await GH.saveConfig({ home: { favorites: favs } });
      GH.toast(fav ? "Retiré de l'accueil" : "Épinglé à l'accueil");
      GH.closeSheet();
    };
    $('#dHide', sh).onclick = async () => {
      await GH.saveConfig({ home: { hidden: [...new Set([...GH.config.home.hidden, e.id])], favorites: GH.config.home.favorites.filter((x) => x !== e.id) } });
      GH.toast('Appareil masqué'); GH.closeSheet();
    };
  };

  /* ---------- Vue « Maison » ---------- */
  H.visible = () => H.entities.filter((e) => !GH.config?.home.hidden.includes(e.id));
  H.render = () => {
    if (GH.view !== 'house') return;
    $('#houseDemoBadge').hidden = !H.demo;
    const err = $('#houseError');
    err.hidden = !H.error; err.textContent = H.error ? `Home Assistant injoignable : ${H.error}` : '';

    const all = H.visible();
    const areas = [...new Set(all.map((e) => e.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    const hasNoArea = all.some((e) => !e.area && !['scene', 'script'].includes(e.domain));
    $('#houseAreas').innerHTML = [`<button class="chip ${H.area === 'all' ? 'active' : ''}" data-area="all">Toutes les pièces</button>`,
      ...areas.map((a) => `<button class="chip ${H.area === a ? 'active' : ''}" data-area="${esc(a)}">${esc(a)}</button>`),
      hasNoArea && areas.length ? `<button class="chip ${H.area === '' ? 'active' : ''}" data-area="">Sans pièce</button>` : '',
    ].join('');
    const present = new Set(all.map(typeOf));
    $('#houseTypes').innerHTML = TYPES.filter((t) => t.id === 'all' || present.has(t.id))
      .map((t) => `<button class="chip ${H.type === t.id ? 'active' : ''}" data-type="${t.id}">${t.label}</button>`).join('')
      + (GH.config.home.hidden.length ? `<button class="chip off" id="unhide">${GH.config.home.hidden.length} masqué(s) · réafficher</button>` : '');

    const q = H.query.trim().toLowerCase();
    const list = all.filter((e) => (H.area === 'all' || e.area === H.area)
      && (H.type === 'all' || typeOf(e) === H.type)
      && (!q || e.name.toLowerCase().includes(q) || e.id.includes(q)));

    let groups;
    if (H.area === 'all' && areas.length && !q) {
      const scenes = list.filter((e) => ['scene', 'script'].includes(e.domain));
      groups = [];
      if (scenes.length) groups.push(['Scènes', scenes, true]);
      for (const a of areas) { const l = list.filter((e) => e.area === a && !scenes.includes(e)); if (l.length) groups.push([a, l]); }
      const rest = list.filter((e) => !e.area && !scenes.includes(e));
      if (rest.length) groups.push(['Sans pièce', rest]);
    } else {
      groups = TYPES.slice(1).map((t) => [t.label, list.filter((e) => typeOf(e) === t.id)]).filter(([, l]) => l.length);
    }
    const order = (e) => ['light', 'switch', 'input_boolean', 'fan', 'cover', 'climate', 'media_player', 'lock', 'vacuum', 'camera', 'binary_sensor', 'sensor', 'automation'].indexOf(e.domain);
    $('#houseGroups').innerHTML = groups.length ? groups.map(([title, l, isScenes]) => `
      <div class="group-title">${esc(title)}</div>
      ${isScenes ? `<div class="scenes">${l.map(H.sceneBtn).join('')}</div>` : `<div class="tiles">${l.sort((x, y) => order(x) - order(y)).map(H.tile).join('')}</div>`}`).join('')
      : `<p class="muted">${H.entities.length ? 'Aucun appareil ne correspond.' : 'Chargement des appareils…'}</p>`;
    H.bindTiles($('#houseGroups'));
    H.bindScenes($('#houseGroups'));
  };
  $('#houseAreas').addEventListener('click', (ev) => { const b = ev.target.closest('[data-area]'); if (b) { H.area = b.dataset.area; H.render(); } });
  $('#houseTypes').addEventListener('click', async (ev) => {
    if (ev.target.closest('#unhide')) { await GH.saveConfig({ home: { hidden: [] } }); return; }
    const b = ev.target.closest('[data-type]'); if (b) { H.type = b.dataset.type; H.render(); }
  });
  $('#houseSearch').addEventListener('input', (ev) => { H.query = ev.target.value; H.render(); });

  /* ---------- Rafraîchissement ---------- */
  let inflight = false;
  H.refresh = async () => {
    if (inflight) return;
    inflight = true;
    try {
      const r = await api('/api/ha/states');
      H.entities = r.entities; H.demo = r.demo; H.error = '';
    } catch (err) { H.error = err.message; }
    inflight = false;
    H.render();
    GH.emit('house', H);
  };
  setInterval(() => {
    if (document.hidden || GH.saverActive) return;
    if (GH.view === 'house' || GH.view === 'home') H.refresh();
  }, 5000);
  GH.on('view', (v) => { if (v === 'house') { H.render(); H.refresh(); } });
  GH.on('config', () => { H.render(); GH.emit('house', H); });
})();
