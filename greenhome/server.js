'use strict';
/*
 * GreenHome — tableau de bord tablette, 100 % local
 * Un seul serveur qui :
 *   - relaie Home Assistant (le jeton reste sur le PC, jamais sur la tablette)
 *   - parle à Google Agenda et au sélecteur Google Photos (OAuth « application de bureau »)
 *   - agrège les flux RSS d'actualité IT / IA / Cyber
 *   - récupère la météo (Open-Meteo, sans clé)
 * Sans configuration, tout fonctionne en mode démo.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const express = require('express');

const PORT = Number(process.env.PORT) || 3600;
const DATA_DIR = path.join(__dirname, 'data');
const PHOTOS_DIR = path.join(DATA_DIR, 'photos');
fs.mkdirSync(PHOTOS_DIR, { recursive: true });

const log = (...a) => console.log(new Date().toLocaleTimeString('fr-FR'), ...a);
const rid = () => crypto.randomBytes(6).toString('hex');

/* ------------------------------------------------------------------ */
/* Stockage JSON                                                        */
/* ------------------------------------------------------------------ */
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function deepMerge(base, extra) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    out[k] = isObj(v) && isObj(base[k]) ? deepMerge(base[k], v) : v;
  }
  return out;
}
function loadJSON(file, def) {
  try { return deepMerge(def, JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'))); }
  catch { return JSON.parse(JSON.stringify(def)); }
}
function saveJSON(file, obj) {
  const p = path.join(DATA_DIR, file);
  fs.writeFileSync(p + '.tmp', JSON.stringify(obj, null, 2));
  fs.renameSync(p + '.tmp', p);
}

const DEFAULT_FEEDS = [
  { id: 'lmi', name: 'Le Monde Informatique', url: 'https://www.lemondeinformatique.fr/flux-rss/thematique/toutes-les-actualites/rss.xml', cat: 'it', on: true },
  { id: 'next', name: 'Next', url: 'https://next.ink/feed/', cat: 'it', on: true },
  { id: 'numerama', name: 'Numerama', url: 'https://www.numerama.com/feed/', cat: 'it', on: true },
  { id: '01net', name: '01net', url: 'https://www.01net.com/actualites/feed/', cat: 'it', on: true },
  { id: 'itconnect', name: 'IT-Connect', url: 'https://www.it-connect.fr/feed/', cat: 'it', on: true },
  { id: 'actuia', name: 'ActuIA', url: 'https://www.actuia.com/feed/', cat: 'ia', on: true },
  { id: 'lebigdata', name: 'LeBigData', url: 'https://www.lebigdata.fr/feed', cat: 'ia', on: true },
  { id: 'vergeai', name: 'The Verge — IA (EN)', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', cat: 'ia', on: false },
  { id: 'certfr', name: 'CERT-FR', url: 'https://www.cert.ssi.gouv.fr/feed/', cat: 'cyber', on: true },
  { id: 'zataz', name: 'ZATAZ', url: 'https://www.zataz.com/feed/', cat: 'cyber', on: true },
  { id: 'lemagit', name: 'LeMagIT', url: 'https://www.lemagit.fr/rss/ContentSyndication.xml', cat: 'cyber', on: true },
  { id: 'bleeping', name: 'BleepingComputer (EN)', url: 'https://www.bleepingcomputer.com/feed/', cat: 'cyber', on: false },
  { id: 'thn', name: 'The Hacker News (EN)', url: 'https://feeds.feedburner.com/TheHackersNews', cat: 'cyber', on: false },
];

const DEFAULT_CONFIG = {
  ha: { url: '', token: '' },
  google: { clientId: '', clientSecret: '', tokens: null, email: '' },
  calendar: { hidden: [], defaultId: '' },
  weather: { city: 'Paris', lat: 48.8566, lon: 2.3522 },
  screensaver: { delayMin: 5, intervalSec: 12, showClock: true, nightDim: true, nightFrom: '22:00', nightTo: '07:00' },
  home: { favorites: [], hidden: [] },
  display: { accent: '#2ee59d' },
  feeds: DEFAULT_FEEDS,
};
const config = loadJSON('config.json', DEFAULT_CONFIG);
const saveConfig = () => saveJSON('config.json', config);

const localIps = () => Object.values(os.networkInterfaces()).flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);

/* ------------------------------------------------------------------ */
/* Petits utilitaires HTTP                                              */
/* ------------------------------------------------------------------ */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function fetchJSON(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 12000) });
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!r.ok) {
    const msg = body?.error?.message || body?.error_description || body?.message || (typeof body === 'string' ? body.slice(0, 200) : '') || r.statusText;
    throw new HttpError(r.status, msg);
  }
  return body;
}
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
  if (status >= 500) log('Erreur', req.method, req.path, e.message);
  res.status(status).json({ error: e.message || 'Erreur inconnue' });
});

/* ================================================================== */
/* DOMOTIQUE — Home Assistant                                           */
/* ================================================================== */
const HA_DOMAINS = ['light', 'switch', 'input_boolean', 'fan', 'cover', 'climate', 'lock', 'media_player',
  'scene', 'script', 'sensor', 'binary_sensor', 'vacuum', 'camera', 'automation'];
const haConfigured = () => !!(config.ha.url && config.ha.token);
const haBase = () => config.ha.url.replace(/\/+$/, '');

async function ha(pathname, opts = {}) {
  return fetchJSON(haBase() + pathname, {
    ...opts,
    headers: { Authorization: `Bearer ${config.ha.token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
}

// Pièces : l'API REST ne les donne pas, on passe par un modèle Jinja (mis en cache)
let areaCache = { at: 0, map: {} };
const AREA_TEMPLATE = "{% set ns = namespace(out=[]) %}{% for s in states %}{% set a = area_name(s.entity_id) %}{% if a %}{% set ns.out = ns.out + [[s.entity_id, a]] %}{% endif %}{% endfor %}{{ ns.out | tojson }}";
async function haAreas() {
  if (Date.now() - areaCache.at < 10 * 60e3) return areaCache.map;
  try {
    const r = await fetch(haBase() + '/api/template', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.ha.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ template: AREA_TEMPLATE }),
      signal: AbortSignal.timeout(10000),
    });
    if (r.ok) areaCache = { at: Date.now(), map: Object.fromEntries(JSON.parse(await r.text())) };
    else areaCache.at = Date.now();
  } catch { areaCache.at = Date.now(); }
  return areaCache.map;
}

function simplify(s, areas) {
  const domain = s.entity_id.split('.')[0];
  const a = s.attributes || {};
  return {
    id: s.entity_id, domain, state: s.state, area: areas[s.entity_id] || '',
    name: a.friendly_name || s.entity_id,
    attrs: {
      unit: a.unit_of_measurement, deviceClass: a.device_class, icon: a.icon,
      brightness: a.brightness, colorModes: a.supported_color_modes, features: a.supported_features,
      position: a.current_position, currentTemp: a.current_temperature, targetTemp: a.temperature,
      minTemp: a.min_temp, maxTemp: a.max_temp, step: a.target_temp_step, hvacModes: a.hvac_modes, hvacAction: a.hvac_action,
      mediaTitle: a.media_title, mediaArtist: a.media_artist, volume: a.volume_level, source: a.source,
      percentage: a.percentage, battery: a.battery_level,
    },
    changed: s.last_changed,
  };
}

/* --- Mode démo : une maison fictive qui réagit aux commandes --- */
const demoHome = [
  { id: 'scene.soiree_cinema', name: 'Soirée cinéma', state: 'scening', area: '' },
  { id: 'scene.bonne_nuit', name: 'Bonne nuit', state: 'scening', area: '' },
  { id: 'scene.reveil', name: 'Réveil en douceur', state: 'scening', area: '' },
  { id: 'light.salon', name: 'Lumière salon', state: 'on', area: 'Salon', attrs: { brightness: 180, colorModes: ['brightness'] } },
  { id: 'light.lampadaire', name: 'Lampadaire', state: 'off', area: 'Salon', attrs: { brightness: 0, colorModes: ['brightness'] } },
  { id: 'media_player.tv_salon', name: 'TV du salon', state: 'playing', area: 'Salon', attrs: { mediaTitle: 'Journal de 20 h', volume: 0.32 } },
  { id: 'climate.salon', name: 'Thermostat salon', state: 'heat', area: 'Salon', attrs: { currentTemp: 20.5, targetTemp: 21, minTemp: 7, maxTemp: 30, step: 0.5, hvacModes: ['off', 'heat', 'auto'], hvacAction: 'heating' } },
  { id: 'cover.volet_salon', name: 'Volet salon', state: 'open', area: 'Salon', attrs: { position: 100, features: 15 } },
  { id: 'sensor.temp_salon', name: 'Température salon', state: '20.5', area: 'Salon', attrs: { unit: '°C', deviceClass: 'temperature' } },
  { id: 'sensor.humidite_salon', name: 'Humidité salon', state: '46', area: 'Salon', attrs: { unit: '%', deviceClass: 'humidity' } },
  { id: 'light.cuisine', name: 'Spots cuisine', state: 'off', area: 'Cuisine', attrs: { brightness: 0, colorModes: ['brightness'] } },
  { id: 'switch.cafetiere', name: 'Cafetière', state: 'off', area: 'Cuisine', attrs: {} },
  { id: 'light.chambre', name: 'Chevet', state: 'off', area: 'Chambre', attrs: { brightness: 0, colorModes: ['brightness'] } },
  { id: 'cover.volet_chambre', name: 'Volet chambre', state: 'closed', area: 'Chambre', attrs: { position: 0, features: 15 } },
  { id: 'sensor.temp_chambre', name: 'Température chambre', state: '18.9', area: 'Chambre', attrs: { unit: '°C', deviceClass: 'temperature' } },
  { id: 'light.bureau', name: 'Lampe bureau', state: 'on', area: 'Bureau', attrs: { brightness: 255, colorModes: ['brightness'] } },
  { id: 'switch.ecran_bureau', name: 'Écrans bureau', state: 'on', area: 'Bureau', attrs: {} },
  { id: 'sensor.conso_maison', name: 'Consommation', state: '742', area: 'Bureau', attrs: { unit: 'W', deviceClass: 'power' } },
  { id: 'lock.porte_entree', name: "Porte d'entrée", state: 'locked', area: 'Entrée', attrs: {} },
  { id: 'binary_sensor.porte_garage', name: 'Porte du garage', state: 'off', area: 'Entrée', attrs: { deviceClass: 'garage_door' } },
  { id: 'light.jardin', name: 'Éclairage jardin', state: 'off', area: 'Extérieur', attrs: { brightness: 0, colorModes: ['onoff'] } },
  { id: 'switch.arrosage', name: 'Arrosage', state: 'off', area: 'Extérieur', attrs: {} },
  { id: 'sensor.temp_exterieur', name: 'Température extérieure', state: '6.2', area: 'Extérieur', attrs: { unit: '°C', deviceClass: 'temperature' } },
  { id: 'vacuum.robot', name: 'Robot aspirateur', state: 'docked', area: 'Entrée', attrs: { battery: 100 } },
].map((e) => ({ domain: e.id.split('.')[0], attrs: {}, changed: new Date().toISOString(), ...e }));

function demoService(domain, service, data) {
  const ids = [].concat(data.entity_id || []);
  for (const id of ids) {
    const e = demoHome.find((x) => x.id === id);
    if (!e) continue;
    e.changed = new Date().toISOString();
    const a = e.attrs;
    if (domain === 'scene') {
      if (id === 'scene.bonne_nuit') demoHome.filter((x) => x.domain === 'light').forEach((l) => { l.state = 'off'; l.attrs.brightness = 0; });
      if (id === 'scene.soiree_cinema') {
        demoHome.filter((x) => x.domain === 'light').forEach((l) => { l.state = 'off'; l.attrs.brightness = 0; });
        const l = demoHome.find((x) => x.id === 'light.lampadaire'); l.state = 'on'; l.attrs.brightness = 60;
        const c = demoHome.find((x) => x.id === 'cover.volet_salon'); c.state = 'closed'; c.attrs.position = 0;
      }
      if (id === 'scene.reveil') {
        const c = demoHome.find((x) => x.id === 'cover.volet_chambre'); c.state = 'open'; c.attrs.position = 100;
        const l = demoHome.find((x) => x.id === 'light.chambre'); l.state = 'on'; l.attrs.brightness = 90;
      }
      continue;
    }
    if (service === 'toggle') service = ['on', 'open', 'playing', 'unlocked', 'cleaning'].includes(e.state) ? 'turn_off' : 'turn_on';
    switch (`${domain}.${service}`) {
      case 'light.turn_on':
        e.state = 'on';
        a.brightness = data.brightness_pct != null ? Math.round(data.brightness_pct * 2.55) : (a.brightness || 255);
        if (a.brightness === 0) e.state = 'off';
        break;
      case 'light.turn_off': e.state = 'off'; a.brightness = 0; break;
      case 'switch.turn_on': case 'input_boolean.turn_on': case 'fan.turn_on': e.state = 'on'; break;
      case 'switch.turn_off': case 'input_boolean.turn_off': case 'fan.turn_off': e.state = 'off'; break;
      case 'cover.turn_on': case 'cover.open_cover': e.state = 'open'; a.position = 100; break;
      case 'cover.turn_off': case 'cover.close_cover': e.state = 'closed'; a.position = 0; break;
      case 'cover.set_cover_position': a.position = data.position; e.state = data.position > 0 ? 'open' : 'closed'; break;
      case 'climate.set_temperature': a.targetTemp = data.temperature; break;
      case 'climate.set_hvac_mode': e.state = data.hvac_mode; break;
      case 'climate.turn_off': e.state = 'off'; break;
      case 'climate.turn_on': e.state = 'heat'; break;
      case 'lock.lock': case 'lock.turn_on': e.state = 'locked'; break;
      case 'lock.unlock': case 'lock.turn_off': e.state = 'unlocked'; break;
      case 'media_player.media_play_pause': e.state = e.state === 'playing' ? 'paused' : 'playing'; break;
      case 'media_player.turn_off': e.state = 'off'; break;
      case 'media_player.turn_on': e.state = 'playing'; break;
      case 'media_player.volume_set': a.volume = data.volume_level; break;
      case 'vacuum.turn_on': case 'vacuum.start': e.state = 'cleaning'; break;
      case 'vacuum.turn_off': case 'vacuum.return_to_base': e.state = 'returning'; setTimeout(() => { e.state = 'docked'; }, 4000); break;
      default: break;
    }
  }
}
// Un peu de vie dans les capteurs de démo
setInterval(() => {
  for (const e of demoHome) {
    if (e.domain !== 'sensor') continue;
    const v = parseFloat(e.state);
    if (e.attrs.deviceClass === 'power') e.state = String(Math.max(120, Math.round(v + (Math.random() - 0.5) * 80)));
    else if (e.attrs.deviceClass === 'temperature') e.state = (v + (Math.random() - 0.5) * 0.2).toFixed(1);
  }
}, 15000).unref();

/* ================================================================== */
/* GOOGLE — OAuth (client « application de bureau », redirection locale) */
/* ================================================================== */
const GOOGLE_SCOPES = [
  'openid', 'email',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
].join(' ');
const redirectUri = () => `http://localhost:${PORT}/auth/google/callback`;
const googleConnected = () => !!config.google.tokens?.refresh_token;
let oauthState = null;
let refreshing = null;

async function googleToken() {
  const t = config.google.tokens;
  if (!t?.refresh_token) throw new HttpError(401, 'Compte Google non connecté');
  if (t.access_token && t.expires_at - Date.now() > 60e3) return t.access_token;
  if (!refreshing) {
    refreshing = fetchJSON('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.google.clientId, client_secret: config.google.clientSecret,
        refresh_token: t.refresh_token, grant_type: 'refresh_token',
      }).toString(),
    }).then((r) => {
      config.google.tokens = { ...t, access_token: r.access_token, expires_at: Date.now() + r.expires_in * 1000 };
      saveConfig();
      return r.access_token;
    }).catch((e) => {
      if (e.status === 400 || e.status === 401) { // révoqué ou expiré : on oublie le jeton
        config.google.tokens = null; saveConfig();
        throw new HttpError(401, 'La connexion Google a expiré : reconnecte ton compte dans les Réglages');
      }
      throw e;
    }).finally(() => { refreshing = null; });
  }
  return refreshing;
}
async function google(url, opts = {}) {
  const token = await googleToken();
  return fetchJSON(url, { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
}

/* ================================================================== */
/* AGENDA                                                               */
/* ================================================================== */
const GCAL = 'https://www.googleapis.com/calendar/v3';
const EVENT_COLORS = { 1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e', 7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000' };
let calCache = { at: 0, list: [] };

async function listCalendars(force = false) {
  if (!googleConnected()) return demoCalendars;
  if (!force && Date.now() - calCache.at < 5 * 60e3) return calCache.list;
  const r = await google(`${GCAL}/users/me/calendarList?maxResults=250`);
  calCache = {
    at: Date.now(),
    list: (r.items || []).map((c) => ({
      id: c.id, name: c.summaryOverride || c.summary, color: c.backgroundColor || '#2ee59d',
      primary: !!c.primary, writable: ['owner', 'writer'].includes(c.accessRole), googleSelected: c.selected !== false,
    })).sort((a, b) => (b.primary - a.primary) || a.name.localeCompare(b.name, 'fr')),
  };
  return calCache.list;
}

function normalizeEvent(e, cal) {
  const allDay = !!e.start?.date;
  return {
    id: e.id, calendarId: cal.id, title: e.summary || '(Sans titre)', allDay,
    start: allDay ? e.start.date : e.start?.dateTime, end: allDay ? e.end.date : e.end?.dateTime,
    location: e.location || '', description: e.description || '',
    color: EVENT_COLORS[e.colorId] || cal.color, writable: cal.writable, link: e.htmlLink || '',
  };
}
function toGoogleEvent(b) {
  const ev = { summary: b.title || '(Sans titre)', location: b.location || '', description: b.description || '' };
  if (b.allDay) { ev.start = { date: b.start }; ev.end = { date: b.end }; }
  else { ev.start = { dateTime: b.start }; ev.end = { dateTime: b.end }; }
  return ev;
}

/* --- Agenda de démo, en mémoire --- */
const demoCalendars = [
  { id: 'demo-perso', name: 'Personnel', color: '#2ee59d', primary: true, writable: true, googleSelected: true },
  { id: 'demo-famille', name: 'Famille', color: '#7986cb', primary: false, writable: true, googleSelected: true },
  { id: 'demo-travail', name: 'Travail', color: '#f6bf26', primary: false, writable: true, googleSelected: true },
];
const demoEvents = (() => {
  const out = [];
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const at = (day, h, m = 0) => { const d = new Date(d0); d.setDate(d.getDate() + day); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const date = (day) => { const d = new Date(d0); d.setDate(d.getDate() + day); return d.toLocaleDateString('sv-SE'); };
  const add = (cal, title, start, end, extra = {}) => out.push({ id: rid(), calendarId: cal, title, start, end, allDay: false, location: '', description: '', ...extra });
  for (let w = -5; w <= 6; w++) {
    for (let d = 0; d < 7; d++) {
      const day = w * 7 + d - ((d0.getDay() + 6) % 7);
      const wd = (d0.getDay() + day + 700) % 7;
      if (wd >= 1 && wd <= 5) add('demo-travail', 'Point d’équipe', at(day, 9, 30), at(day, 10));
      if (wd === 2 || wd === 4) add('demo-perso', 'Sport', at(day, 18, 30), at(day, 19, 45), { location: 'Salle de sport' });
      if (wd === 3) add('demo-famille', 'Courses', at(day, 17), at(day, 18), { location: 'Supermarché' });
      if (wd === 0) add('demo-famille', 'Déjeuner en famille', at(day, 12, 30), at(day, 14, 30));
    }
  }
  add('demo-travail', 'Revue sécurité trimestrielle', at(0, 14), at(0, 15, 30), { location: 'Salle Ada' });
  add('demo-perso', 'Dentiste', at(1, 11), at(1, 11, 45));
  add('demo-travail', 'Atelier IA générative', at(2, 10), at(2, 12));
  add('demo-perso', 'Cinéma', at(3, 20, 30), at(3, 23));
  out.push({ id: rid(), calendarId: 'demo-famille', title: 'Anniversaire de Léa', start: date(5), end: date(6), allDay: true, location: '', description: 'Penser au gâteau 🎂' });
  out.push({ id: rid(), calendarId: 'demo-perso', title: 'Week-end à la mer', start: date(11), end: date(14), allDay: true, location: 'Saint-Malo', description: '' });
  return out;
})();

/* ================================================================== */
/* PHOTOS — sélecteur Google Photos + dossier local                     */
/* ================================================================== */
// Depuis mars 2025, Google ne laisse plus une appli lire toute la photothèque :
// on passe par le « Picker » (tu choisis les photos), puis on les télécharge en local.
const PICKER = 'https://photospicker.googleapis.com/v1';
const IMG_EXT = /\.(jpe?g|png|webp|gif|avif)$/i;
let pickerJob = null; // { sessionId, pickerUri, state: 'waiting'|'downloading'|'done'|'error', total, done, error }

const listPhotos = () => fs.readdirSync(PHOTOS_DIR).filter((f) => IMG_EXT.test(f))
  .map((f) => ({ name: f, mtime: fs.statSync(path.join(PHOTOS_DIR, f)).mtimeMs }))
  .sort((a, b) => b.mtime - a.mtime);

async function pollPicker(job) {
  const started = Date.now();
  while (pickerJob === job && job.state === 'waiting') {
    if (Date.now() - started > 30 * 60e3) { job.state = 'error'; job.error = 'Sélection expirée (30 min)'; return; }
    await new Promise((r) => setTimeout(r, job.interval));
    try {
      const s = await google(`${PICKER}/sessions/${job.sessionId}`);
      if (s.mediaItemsSet) { job.state = 'downloading'; break; }
    } catch (e) { job.state = 'error'; job.error = e.message; return; }
  }
  if (pickerJob !== job || job.state !== 'downloading') return;
  try {
    const items = [];
    let pageToken = '';
    do {
      const r = await google(`${PICKER}/mediaItems?sessionId=${job.sessionId}&pageSize=100${pageToken ? `&pageToken=${pageToken}` : ''}`);
      items.push(...(r.mediaItems || []).filter((m) => m.type === 'PHOTO' || /^image\//.test(m.mediaFile?.mimeType || '')));
      pageToken = r.nextPageToken || '';
    } while (pageToken);
    job.total = items.length;
    for (const m of items) {
      try {
        const token = await googleToken();
        const r = await fetch(`${m.mediaFile.baseUrl}=w2560-h1600`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const ext = (m.mediaFile.mimeType || '').includes('png') ? '.png' : (m.mediaFile.mimeType || '').includes('webp') ? '.webp' : '.jpg';
        const safe = m.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(-40);
        fs.writeFileSync(path.join(PHOTOS_DIR, `gp-${safe}${ext}`), Buffer.from(await r.arrayBuffer()));
      } catch (e) { job.failed = (job.failed || 0) + 1; log('Photo non téléchargée :', e.message); }
      job.done++;
    }
    job.state = 'done';
    log(`Google Photos : ${job.done - (job.failed || 0)} photo(s) ajoutée(s)`);
  } catch (e) { job.state = 'error'; job.error = e.message; }
  google(`${PICKER}/sessions/${job.sessionId}`, { method: 'DELETE' }).catch(() => {});
}

/* ================================================================== */
/* ACTUALITÉS — agrégateur RSS / Atom                                   */
/* ================================================================== */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', ndash: '–', mdash: '—', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ecirc: 'ê', laquo: '«', raquo: '»' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, c) => {
  if (c[0] === '#') { const n = c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENTITIES[c.toLowerCase()] ?? m;
});
const unCdata = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const tag = (xml, names) => {
  for (const n of names) {
    const m = xml.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i'));
    if (m) return unCdata(m[1]).trim();
  }
  return '';
};
const attr = (xml, re) => { const m = xml.match(re); return m ? decode(m[1]) : ''; };
const stripHtml = (s) => decode(s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const RE_IA = /\b(IA|I\.A\.|AI|LLM|IA générative|intelligence artificielle|ChatGPT|OpenAI|Anthropic|Claude|Gemini|Mistral|Copilot|machine learning|deep learning|GPT-?\d|agents? IA|DeepSeek|Llama)\b/i;
const RE_CYBER = /(cyber|ransomware|rançongiciel|vulnérabilit|faille|CVE-\d|piratage|pirat[ée]|hacker|malware|logiciel malveillant|phishing|hameçonnage|fuite de données|data breach|zero-?day|botnet|DDoS|ANSSI|CERT|backdoor|exploit)/i;

function parseFeed(xml, feed) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.slice(0, 30).map((b) => {
    const title = stripHtml(tag(b, ['title']));
    let link = stripHtml(tag(b, ['link']));
    if (!/^https?:/.test(link)) link = attr(b, /<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/i) || attr(b, /<link[^>]*href=["']([^"']+)/i);
    if (!/^https?:/.test(link)) link = stripHtml(tag(b, ['guid', 'id']));
    const dateStr = tag(b, ['pubDate', 'published', 'updated', 'dc:date']);
    const date = Date.parse(stripHtml(dateStr)) || 0;
    const rawDesc = tag(b, ['description', 'summary', 'content:encoded', 'content']);
    const html = decode(rawDesc);
    const image = attr(b, /<media:content[^>]*url=["']([^"']+)["'][^>]*(?:medium=["']image|type=["']image)/i)
      || attr(b, /<media:thumbnail[^>]*url=["']([^"']+)/i)
      || attr(b, /<enclosure[^>]*url=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)/i)
      || attr(b, /<enclosure[^>]*type=["']image[^>]*url=["']([^"']+)/i)
      || attr(b, /<media:content[^>]*url=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)/i)
      || attr(html, /<img[^>]*src=["']([^"']+)/i);
    const summary = stripHtml(html).slice(0, 320);
    const text = `${title} ${summary}`;
    const cats = new Set([feed.cat]);
    if (RE_IA.test(text)) cats.add('ia');
    if (RE_CYBER.test(text)) cats.add('cyber');
    return {
      id: crypto.createHash('md5').update(link || title).digest('hex').slice(0, 12),
      title, link, date, summary, image: /^https?:/.test(image) ? image : '',
      source: feed.name, sourceId: feed.id, cat: feed.cat, cats: [...cats],
    };
  }).filter((i) => i.title && i.link);
}

const feedCache = new Map(); // id -> { at, items, error }
async function loadFeed(feed, force) {
  const c = feedCache.get(feed.id);
  if (!force && c && c.url === feed.url && Date.now() - c.at < 15 * 60e3) return c;
  try {
    const r = await fetch(feed.url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (GreenHome RSS reader)', Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8' },
      signal: AbortSignal.timeout(12000), redirect: 'follow',
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const items = parseFeed(await r.text(), feed);
    if (!items.length) throw new Error('Flux vide ou illisible');
    const entry = { at: Date.now(), url: feed.url, items, error: '' };
    feedCache.set(feed.id, entry);
    return entry;
  } catch (e) {
    const entry = { at: Date.now() - 10 * 60e3, url: feed.url, items: c?.items || [], error: e.message }; // réessai dans 5 min
    feedCache.set(feed.id, entry);
    return entry;
  }
}

/* ================================================================== */
/* MÉTÉO — Open-Meteo                                                   */
/* ================================================================== */
let weatherCache = { at: 0, key: '', data: null };
async function getWeather() {
  const { lat, lon } = config.weather;
  const key = `${lat},${lon}`;
  if (weatherCache.data && weatherCache.key === key && Date.now() - weatherCache.at < 15 * 60e3) return weatherCache.data;
  const q = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: 'auto', forecast_days: 6,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
    hourly: 'temperature_2m,weather_code,precipitation_probability',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
  });
  const r = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${q}`);
  const nowIdx = Math.max(0, (r.hourly?.time || []).findIndex((t) => Date.parse(t) >= Date.now() - 30 * 60e3));
  const data = {
    city: config.weather.city,
    current: {
      temp: r.current.temperature_2m, feels: r.current.apparent_temperature, humidity: r.current.relative_humidity_2m,
      code: r.current.weather_code, wind: r.current.wind_speed_10m, isDay: !!r.current.is_day,
    },
    hourly: (r.hourly.time || []).slice(nowIdx, nowIdx + 12).map((t, i) => ({
      time: t, temp: r.hourly.temperature_2m[nowIdx + i], code: r.hourly.weather_code[nowIdx + i], rain: r.hourly.precipitation_probability?.[nowIdx + i] ?? null,
    })),
    daily: r.daily.time.map((t, i) => ({
      date: t, code: r.daily.weather_code[i], max: r.daily.temperature_2m_max[i], min: r.daily.temperature_2m_min[i],
      rain: r.daily.precipitation_probability_max?.[i] ?? null, sunrise: r.daily.sunrise[i], sunset: r.daily.sunset[i],
    })),
  };
  weatherCache = { at: Date.now(), key, data };
  return data;
}

/* ================================================================== */
/* SERVEUR WEB                                                          */
/* ================================================================== */
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.use('/photos', express.static(PHOTOS_DIR, { maxAge: '7d' }));

/* --- Configuration (les secrets ne sortent jamais du serveur) --- */
function publicConfig() {
  return {
    ha: { url: config.ha.url, hasToken: !!config.ha.token, configured: haConfigured() },
    google: {
      clientId: config.google.clientId, hasSecret: !!config.google.clientSecret,
      connected: googleConnected(), email: config.google.email, redirectUri: redirectUri(),
    },
    calendar: config.calendar, weather: config.weather, screensaver: config.screensaver,
    home: config.home, display: config.display, feeds: config.feeds,
    lanUrls: localIps().map((ip) => `http://${ip}:${PORT}`),
  };
}
app.get('/api/config', (req, res) => res.json(publicConfig()));
app.post('/api/config', wrap(async (req, res) => {
  const b = req.body || {};
  if (b.ha) {
    if (typeof b.ha.url === 'string') config.ha.url = b.ha.url.trim().replace(/\/+$/, '');
    if (typeof b.ha.token === 'string' && b.ha.token.trim()) config.ha.token = b.ha.token.trim();
    if (b.ha.clearToken) config.ha.token = '';
    areaCache.at = 0;
  }
  if (b.google) {
    if (typeof b.google.clientId === 'string') {
      const id = b.google.clientId.trim();
      if (id !== config.google.clientId) { config.google.tokens = null; config.google.email = ''; }
      config.google.clientId = id;
    }
    if (typeof b.google.clientSecret === 'string' && b.google.clientSecret.trim()) config.google.clientSecret = b.google.clientSecret.trim();
  }
  for (const k of ['calendar', 'screensaver', 'home', 'display']) if (isObj(b[k])) config[k] = { ...config[k], ...b[k] };
  if (isObj(b.weather) && Number.isFinite(b.weather.lat) && Number.isFinite(b.weather.lon)) {
    config.weather = { city: String(b.weather.city || '').slice(0, 80), lat: b.weather.lat, lon: b.weather.lon };
  }
  if (Array.isArray(b.feeds)) {
    config.feeds = b.feeds.filter((f) => f && /^https?:\/\//.test(f.url || '')).slice(0, 60).map((f) => ({
      id: String(f.id || rid()).slice(0, 40), name: String(f.name || f.url).slice(0, 60), url: String(f.url).trim(),
      cat: ['it', 'ia', 'cyber'].includes(f.cat) ? f.cat : 'it', on: f.on !== false,
    }));
  }
  saveConfig();
  res.json(publicConfig());
}));

/* --- Domotique --- */
app.get('/api/ha/states', wrap(async (req, res) => {
  if (!haConfigured()) return res.json({ demo: true, entities: demoHome });
  const [states, areas] = await Promise.all([ha('/api/states'), haAreas()]);
  const entities = states.filter((s) => HA_DOMAINS.includes(s.entity_id.split('.')[0]))
    .filter((s) => s.state !== 'unavailable' || !s.entity_id.startsWith('sensor.'))
    .map((s) => simplify(s, areas));
  res.json({ demo: false, entities });
}));
app.post('/api/ha/service', wrap(async (req, res) => {
  const { domain, service, data = {} } = req.body || {};
  if (!/^[a-z_]+$/.test(domain || '') || !/^[a-z_]+$/.test(service || '')) throw new HttpError(400, 'Service invalide');
  if (!haConfigured()) { demoService(domain, service, data); return res.json({ ok: true, demo: true }); }
  await ha(`/api/services/${domain}/${service}`, { method: 'POST', body: JSON.stringify(data) });
  res.json({ ok: true });
}));
app.post('/api/ha/test', wrap(async (req, res) => {
  if (!haConfigured()) throw new HttpError(400, 'Renseigne l’adresse et le jeton de Home Assistant');
  const r = await ha('/api/config');
  res.json({ ok: true, name: r.location_name, version: r.version });
}));
app.get('/api/ha/camera/:id', wrap(async (req, res) => {
  if (!haConfigured() || !/^camera\.[a-z0-9_]+$/.test(req.params.id)) return res.status(404).end();
  const r = await fetch(`${haBase()}/api/camera_proxy/${req.params.id}`, { headers: { Authorization: `Bearer ${config.ha.token}` }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) return res.status(r.status).end();
  res.set('Content-Type', r.headers.get('content-type') || 'image/jpeg').set('Cache-Control', 'no-store');
  res.end(Buffer.from(await r.arrayBuffer()));
}));

/* --- Google : connexion --- */
const isLocalRequest = (req) => ['localhost', '127.0.0.1', '[::1]'].includes((req.hostname || '').toLowerCase());
app.get('/auth/google', (req, res) => {
  if (!config.google.clientId || !config.google.clientSecret) return res.redirect('/#settings');
  if (!isLocalRequest(req)) {
    return res.send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;background:#0d1117;color:#e6edf3;padding:40px;max-width:640px;margin:auto">
      <h2>Connexion Google à faire depuis le PC</h2>
      <p>Google n'autorise le retour de connexion que vers <b>localhost</b>. Ouvre <code>http://localhost:${PORT}/#settings</code> sur le PC où tourne GreenHome et clique sur « Connecter Google ».</p>
      <p>Une fois connecté, la tablette aura automatiquement accès à l'agenda et aux photos.</p>
      <p><a style="color:#2ee59d" href="/">← Retour</a></p></body>`);
  }
  oauthState = rid();
  const q = new URLSearchParams({
    client_id: config.google.clientId, redirect_uri: redirectUri(), response_type: 'code',
    scope: GOOGLE_SCOPES, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: oauthState,
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
});
app.get('/auth/google/callback', wrap(async (req, res) => {
  if (req.query.error) return res.redirect(`/#settings?google=${encodeURIComponent(req.query.error)}`);
  if (!oauthState || req.query.state !== oauthState) throw new HttpError(400, 'État OAuth invalide, recommence la connexion');
  oauthState = null;
  const r = await fetchJSON('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: req.query.code, client_id: config.google.clientId, client_secret: config.google.clientSecret,
      redirect_uri: redirectUri(), grant_type: 'authorization_code',
    }).toString(),
  });
  config.google.tokens = { access_token: r.access_token, refresh_token: r.refresh_token, expires_at: Date.now() + r.expires_in * 1000, scope: r.scope };
  try {
    const payload = JSON.parse(Buffer.from(r.id_token.split('.')[1], 'base64url').toString());
    config.google.email = payload.email || '';
  } catch { config.google.email = ''; }
  calCache.at = 0;
  saveConfig();
  log('Compte Google connecté', config.google.email);
  res.redirect('/#settings?google=ok');
}));
app.post('/api/google/logout', wrap(async (req, res) => {
  const t = config.google.tokens;
  if (t?.refresh_token) fetch(`https://oauth2.googleapis.com/revoke?token=${t.refresh_token}`, { method: 'POST' }).catch(() => {});
  config.google.tokens = null; config.google.email = ''; calCache = { at: 0, list: [] };
  saveConfig();
  res.json(publicConfig());
}));

/* --- Agenda --- */
app.get('/api/calendar/calendars', wrap(async (req, res) => {
  res.json({ demo: !googleConnected(), calendars: await listCalendars(req.query.force === '1') });
}));
app.get('/api/calendar/events', wrap(async (req, res) => {
  const start = new Date(req.query.start); const end = new Date(req.query.end);
  if (Number.isNaN(+start) || Number.isNaN(+end)) throw new HttpError(400, 'Période invalide');
  const cals = (await listCalendars()).filter((c) => !config.calendar.hidden.includes(c.id));
  if (!googleConnected()) {
    const s = +start; const e = +end;
    const events = demoEvents.filter((ev) => cals.some((c) => c.id === ev.calendarId) && Date.parse(ev.start) < e && Date.parse(ev.end) > s)
      .map((ev) => { const c = demoCalendars.find((x) => x.id === ev.calendarId); return { ...ev, color: c.color, writable: true }; });
    return res.json({ demo: true, events });
  }
  const results = await Promise.allSettled(cals.map(async (cal) => {
    const q = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '2500' });
    const r = await google(`${GCAL}/calendars/${encodeURIComponent(cal.id)}/events?${q}`);
    return (r.items || []).filter((e) => e.status !== 'cancelled').map((e) => normalizeEvent(e, cal));
  }));
  const events = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const errors = results.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
  if (!events.length && errors.length && errors.length === results.length) throw new HttpError(502, errors[0]);
  res.json({ demo: false, events, errors });
}));
app.post('/api/calendar/events', wrap(async (req, res) => {
  const b = req.body || {};
  if (!b.start || !b.end) throw new HttpError(400, 'Dates manquantes');
  if (!googleConnected()) {
    const ev = { id: rid(), calendarId: b.calendarId || 'demo-perso', title: b.title || '(Sans titre)', start: b.start, end: b.end, allDay: !!b.allDay, location: b.location || '', description: b.description || '' };
    demoEvents.push(ev);
    return res.json(ev);
  }
  const cal = (await listCalendars()).find((c) => c.id === b.calendarId) || (await listCalendars()).find((c) => c.primary);
  const r = await google(`${GCAL}/calendars/${encodeURIComponent(cal.id)}/events`, { method: 'POST', body: JSON.stringify(toGoogleEvent(b)) });
  res.json(normalizeEvent(r, cal));
}));
app.patch('/api/calendar/events/:cal/:id', wrap(async (req, res) => {
  const b = req.body || {};
  if (!googleConnected()) {
    const ev = demoEvents.find((e) => e.id === req.params.id);
    if (!ev) throw new HttpError(404, 'Événement introuvable');
    Object.assign(ev, { title: b.title, start: b.start, end: b.end, allDay: !!b.allDay, location: b.location || '', description: b.description || '' });
    if (b.calendarId) ev.calendarId = b.calendarId;
    return res.json(ev);
  }
  const cal = (await listCalendars()).find((c) => c.id === req.params.cal);
  if (!cal) throw new HttpError(404, 'Agenda introuvable');
  let r = await google(`${GCAL}/calendars/${encodeURIComponent(cal.id)}/events/${encodeURIComponent(req.params.id)}`, { method: 'PATCH', body: JSON.stringify(toGoogleEvent(b)) });
  let target = cal;
  if (b.calendarId && b.calendarId !== cal.id) { // déplacement vers un autre agenda
    target = (await listCalendars()).find((c) => c.id === b.calendarId) || cal;
    r = await google(`${GCAL}/calendars/${encodeURIComponent(cal.id)}/events/${encodeURIComponent(req.params.id)}/move?destination=${encodeURIComponent(target.id)}`, { method: 'POST' });
  }
  res.json(normalizeEvent(r, target));
}));
app.delete('/api/calendar/events/:cal/:id', wrap(async (req, res) => {
  if (!googleConnected()) {
    const i = demoEvents.findIndex((e) => e.id === req.params.id);
    if (i >= 0) demoEvents.splice(i, 1);
    return res.json({ ok: true });
  }
  const token = await googleToken();
  const r = await fetch(`${GCAL}/calendars/${encodeURIComponent(req.params.cal)}/events/${encodeURIComponent(req.params.id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok && r.status !== 410) throw new HttpError(r.status, 'Suppression refusée par Google');
  res.json({ ok: true });
}));

/* --- Photos --- */
app.get('/api/photos', (req, res) => res.json({ photos: listPhotos().map((p) => `/photos/${encodeURIComponent(p.name)}`), job: pickerJob }));
app.post('/api/photos/picker', wrap(async (req, res) => {
  if (!googleConnected()) throw new HttpError(400, 'Connecte d’abord ton compte Google dans les Réglages');
  if (pickerJob?.sessionId) google(`${PICKER}/sessions/${pickerJob.sessionId}`, { method: 'DELETE' }).catch(() => {});
  const s = await google(`${PICKER}/sessions`, { method: 'POST', body: '{}' });
  const interval = Math.max(3000, parseFloat(s.pollingConfig?.pollInterval || '5') * 1000);
  pickerJob = { sessionId: s.id, pickerUri: s.pickerUri, state: 'waiting', total: 0, done: 0, failed: 0, interval };
  pollPicker(pickerJob);
  res.json(pickerJob);
}));
app.delete('/api/photos/picker', (req, res) => {
  if (pickerJob?.sessionId) google(`${PICKER}/sessions/${pickerJob.sessionId}`, { method: 'DELETE' }).catch(() => {});
  pickerJob = null;
  res.json({ ok: true });
});
app.delete('/api/photos', (req, res) => {
  for (const p of listPhotos()) fs.rmSync(path.join(PHOTOS_DIR, p.name), { force: true });
  res.json({ ok: true });
});
app.delete('/api/photos/:name', (req, res) => {
  const name = path.basename(req.params.name);
  if (IMG_EXT.test(name)) fs.rmSync(path.join(PHOTOS_DIR, name), { force: true });
  res.json({ ok: true });
});

/* --- Actualités --- */
app.get('/api/news', wrap(async (req, res) => {
  const feeds = config.feeds.filter((f) => f.on);
  const results = await Promise.all(feeds.map((f) => loadFeed(f, req.query.force === '1').then((r) => ({ f, r }))));
  const seen = new Set();
  const items = results.flatMap(({ r }) => r.items)
    .filter((i) => { const k = i.link.replace(/[?#].*$/, ''); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.date - a.date)
    .slice(0, 250);
  res.json({
    items,
    sources: results.map(({ f, r }) => ({ id: f.id, name: f.name, cat: f.cat, count: r.items.length, error: r.error })),
    updated: Math.max(0, ...results.map(({ r }) => r.at)),
  });
}));

/* --- Météo --- */
app.get('/api/weather', wrap(async (req, res) => res.json(await getWeather())));
app.get('/api/weather/search', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ results: [] });
  const r = await fetchJSON(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=fr&name=${encodeURIComponent(q)}`);
  res.json({ results: (r.results || []).map((x) => ({ name: x.name, region: [x.admin1, x.country].filter(Boolean).join(', '), lat: x.latitude, lon: x.longitude })) });
}));

app.get('/api/status', (req, res) => res.json({ ok: true, ha: haConfigured(), google: googleConnected(), photos: listPhotos().length }));

app.listen(PORT, '0.0.0.0', () => {
  log(`GreenHome prêt sur http://localhost:${PORT}`);
  for (const ip of localIps()) log(`  → sur la tablette : http://${ip}:${PORT}`);
  if (!haConfigured()) log('  Domotique : mode démo (configure Home Assistant dans les Réglages)');
  if (!googleConnected()) log('  Agenda : mode démo (connecte Google dans les Réglages)');
});
