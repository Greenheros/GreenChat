'use strict';
/* GreenHome — noyau partagé : API, icônes, navigation, feuilles modales, dates */
const GH = window.GH = {
  config: null,
  view: 'home',
  lastActivity: Date.now(),
  _ev: {},
};

/* ---------- Bus d'événements ---------- */
GH.on = (name, fn) => { (GH._ev[name] ||= []).push(fn); };
GH.emit = (name, data) => (GH._ev[name] || []).forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } });

/* ---------- DOM ---------- */
GH.$ = (sel, root = document) => root.querySelector(sel);
GH.$$ = (sel, root = document) => [...root.querySelectorAll(sel)];
GH.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- API ---------- */
GH.api = async (url, opts = {}) => {
  const init = { method: opts.method || 'GET', headers: {} };
  if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); init.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(url, init);
  let data = null;
  try { data = await r.json(); } catch { /* vide */ }
  if (!r.ok) throw new Error(data?.error || `Erreur ${r.status}`);
  return data;
};

/* ---------- Icônes (SVG en trait) ---------- */
const ICONS = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
  calendar: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 2v4M16 2v4',
  news: 'M4 5h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2zM17 9h3v10a2 2 0 0 1-2 2M8 9h5M8 13h5M8 17h3',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 8.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  left: 'M15 18l-6-6 6-6', right: 'M9 18l6-6-6-6', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  more: 'M12 5.5v.01M12 12v.01M12 18.5v.01',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  tablet: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  power: 'M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0',
  plug: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
  fan: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 10c0-4 1-7 4-7s3 4-4 7M14 12c4 0 7 1 7 4s-4 3-7-4M12 14c0 4-1 7-4 7s-3-4 4-7M10 12c-4 0-7-1-7-4s4-3 7 4',
  cover: 'M4 3h16M5 3v18M19 3v18M5 7h14M5 11h14M5 15h14M3 21h18',
  thermo: 'M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  unlock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 7.8-1',
  tv: 'M3 6h18v12H3zM8 21h8',
  play: 'M7 4l13 8-13 8z', pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  script: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
  gauge: 'M12 21a9 9 0 1 1 9-9M12 12l4-4',
  drop: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  door: 'M5 21V3h11v18M3 21h18M13 12h.01',
  robot: 'M5 9h14v10H5zM12 5v4M9 13h.01M15 13h.01M9 16h6',
  camera: 'M3 7h4l2-3h6l2 3h4v12H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  auto: 'M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  pin: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  shield: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z',
  cpu: 'M7 7h10v10H7zM10 10h4v4h-4zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3',
  text: 'M4 6h16M4 12h16M4 18h10',
};
GH.icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3 : 1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.gauge}"/></svg>`;
GH.hydrateIcons = (root = document) => GH.$$('i[data-icon]', root).forEach((i) => { i.outerHTML = GH.icon(i.dataset.icon); });

/* ---------- Dates ---------- */
GH.locale = 'fr-FR';
GH.pad = (n) => String(n).padStart(2, '0');
GH.fmtTime = (d) => `${GH.pad(d.getHours())}:${GH.pad(d.getMinutes())}`;
GH.ymd = (d) => `${d.getFullYear()}-${GH.pad(d.getMonth() + 1)}-${GH.pad(d.getDate())}`;
GH.parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
GH.startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
GH.addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
GH.startOfWeek = (d) => { const x = GH.startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
GH.sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
GH.cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Un événement « toute la journée » a des dates AAAA-MM-JJ (fin exclusive), sinon des dates ISO
GH.evStart = (e) => (e.allDay ? GH.parseYmd(e.start) : new Date(e.start));
GH.evEnd = (e) => (e.allDay ? GH.parseYmd(e.end) : new Date(e.end));
GH.relDay = (d) => {
  const diff = Math.round((GH.startOfDay(d) - GH.startOfDay(new Date())) / 864e5);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return 'Demain';
  if (diff === -1) return 'Hier';
  return GH.cap(d.toLocaleDateString(GH.locale, { weekday: 'long', day: 'numeric', month: 'long' }));
};
GH.ago = (ts) => {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'hier' : `il y a ${d} j`;
};

/* ---------- Météo : codes WMO ---------- */
GH.weatherInfo = (code, isDay = true) => {
  const W = {
    0: [isDay ? '☀️' : '🌙', 'Ciel dégagé'], 1: [isDay ? '🌤️' : '🌙', 'Peu nuageux'], 2: ['⛅', 'Partiellement nuageux'], 3: ['☁️', 'Couvert'],
    45: ['🌫️', 'Brouillard'], 48: ['🌫️', 'Brouillard givrant'],
    51: ['🌦️', 'Bruine légère'], 53: ['🌦️', 'Bruine'], 55: ['🌧️', 'Bruine forte'], 56: ['🌧️', 'Bruine verglaçante'], 57: ['🌧️', 'Bruine verglaçante'],
    61: ['🌦️', 'Pluie faible'], 63: ['🌧️', 'Pluie'], 65: ['🌧️', 'Forte pluie'], 66: ['🌧️', 'Pluie verglaçante'], 67: ['🌧️', 'Pluie verglaçante'],
    71: ['🌨️', 'Neige faible'], 73: ['🌨️', 'Neige'], 75: ['❄️', 'Forte neige'], 77: ['🌨️', 'Grains de neige'],
    80: ['🌦️', 'Averses'], 81: ['🌧️', 'Averses'], 82: ['⛈️', 'Fortes averses'], 85: ['🌨️', 'Averses de neige'], 86: ['❄️', 'Averses de neige'],
    95: ['⛈️', 'Orage'], 96: ['⛈️', 'Orage et grêle'], 99: ['⛈️', 'Orage et grêle'],
  };
  const [emoji, label] = W[code] || ['🌡️', '—'];
  return { emoji, label };
};

/* ---------- Toast ---------- */
let toastTimer = null;
GH.toast = (msg, isErr = false) => {
  const t = GH.$('#toast');
  t.textContent = msg; t.className = `toast${isErr ? ' err' : ''}`; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, isErr ? 5000 : 2500);
};

/* ---------- Feuille modale ---------- */
GH.openSheet = (html, { wide = false, onClose } = {}) => {
  const bg = GH.$('#sheetBg'); const sh = GH.$('#sheet');
  sh.className = `sheet${wide ? ' wide' : ''}`;
  sh.innerHTML = html;
  GH.hydrateIcons(sh);
  bg.hidden = false;
  GH._sheetClose = onClose;
  GH.$$('[data-close]', sh).forEach((b) => b.addEventListener('click', GH.closeSheet));
  return sh;
};
GH.closeSheet = () => {
  GH.$('#sheetBg').hidden = true;
  GH.$('#sheet').innerHTML = '';
  const fn = GH._sheetClose; GH._sheetClose = null;
  if (fn) fn();
};
GH.$('#sheetBg').addEventListener('click', (e) => { if (e.target.id === 'sheetBg') GH.closeSheet(); });
GH.confirm = (title, text, okLabel = 'Confirmer', danger = true) => new Promise((resolve) => {
  let done = false;
  const sh = GH.openSheet(`
    <div class="sheet-head"><h2>${GH.esc(title)}</h2></div>
    <p class="muted">${GH.esc(text)}</p>
    <div class="sheet-foot"><button class="btn" data-close>Annuler</button><button class="btn ${danger ? 'danger solid' : 'primary'}" id="cfOk">${GH.esc(okLabel)}</button></div>`,
  { onClose: () => { if (!done) resolve(false); } });
  GH.$('#cfOk', sh).onclick = () => { done = true; GH.closeSheet(); resolve(true); };
});

/* ---------- Gestes : appui long, balayage ---------- */
GH.press = (el, { tap, long }) => {
  let timer = null; let fired = false; let sx = 0; let sy = 0;
  el.addEventListener('pointerdown', (e) => {
    fired = false; sx = e.clientX; sy = e.clientY;
    if (long) timer = setTimeout(() => { fired = true; navigator.vibrate?.(15); long(e); }, 550);
  });
  const cancel = () => clearTimeout(timer);
  el.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('pointerup', cancel);
  el.addEventListener('click', (e) => { if (fired) { e.preventDefault(); return; } tap?.(e); });
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (long && !fired) long(e); });
};
GH.swipe = (el, { left, right }) => {
  let sx = null; let sy = 0; let st = 0;
  el.addEventListener('touchstart', (e) => { if (e.touches.length !== 1) { sx = null; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx; const dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Date.now() - st < 600 && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? left : right)?.();
  }, { passive: true });
};

/* ---------- Navigation ---------- */
GH.show = (view) => {
  if (!GH.$(`#view-${view}`)) view = 'home';
  GH.view = view;
  GH.$$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
  GH.$$('.rail-btn[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  if (location.hash.split('?')[0] !== `#${view}`) history.replaceState(null, '', `#${view}`);
  GH.emit('view', view);
};
GH.$$('.rail-btn[data-view]').forEach((b) => b.addEventListener('click', () => GH.show(b.dataset.view)));
document.addEventListener('click', (e) => { const g = e.target.closest('[data-goto]'); if (g) GH.show(g.dataset.goto); });
window.addEventListener('hashchange', () => { const v = location.hash.slice(1).split('?')[0]; if (GH.config && v && v !== GH.view) GH.show(v); });

/* ---------- Activité (pour l'écran de veille) ---------- */
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => window.addEventListener(ev, () => { GH.lastActivity = Date.now(); }, { capture: true, passive: true }));

/* ---------- Plein écran ---------- */
GH.$('#btnFullscreen').addEventListener('click', () => {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const el = d.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el); }
});

/* ---------- Configuration ---------- */
GH.applyAccent = (c) => {
  document.documentElement.style.setProperty('--accent', c);
  // texte sombre ou clair sur l'accent selon sa luminosité
  const n = parseInt(c.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  document.documentElement.style.setProperty('--accent-ink', lum > 0.6 ? '#06140e' : '#ffffff');
};
GH.loadConfig = async () => {
  GH.config = await GH.api('/api/config');
  GH.applyAccent(GH.config.display.accent || '#2ee59d');
  GH.emit('config', GH.config);
  return GH.config;
};
GH.saveConfig = async (patch) => {
  GH.config = await GH.api('/api/config', { method: 'POST', body: patch });
  GH.applyAccent(GH.config.display.accent || '#2ee59d');
  GH.emit('config', GH.config);
  return GH.config;
};

/* ---------- Horloge ---------- */
GH.tick = () => {
  const now = new Date();
  GH.$('#railClock').textContent = GH.fmtTime(now);
  GH.emit('tick', now);
};

/* ---------- Données partagées : météo ---------- */
GH.weather = null;
GH.refreshWeather = async () => {
  try { GH.weather = await GH.api('/api/weather'); GH.emit('weather', GH.weather); }
  catch (e) { GH.emit('weather', null); console.warn('Météo', e.message); }
};

GH.hydrateIcons();
