'use strict';
/* GreenHome — Agenda Google (jour / semaine / mois) */
(() => {
  const { $, $$, esc, icon, api } = GH;
  const narrow = () => window.innerWidth < 760;
  const A = GH.agenda = {
    mode: localStorage.getItem('gh.calMode') || (narrow() ? 'day' : 'week'),
    cursor: GH.startOfDay(new Date()),
    calendars: [], events: [], demo: false, rangeKey: '', scrolled: false,
  };
  const HOUR = 56; // hauteur d'une heure en px (identique au CSS --hh)

  /* ---------- Données ---------- */
  A.range = () => {
    const c = A.cursor;
    if (A.mode === 'day') return [c, GH.addDays(c, 1)];
    if (A.mode === 'week') { const s = GH.startOfWeek(c); return [s, GH.addDays(s, 7)]; }
    const s = GH.startOfWeek(new Date(c.getFullYear(), c.getMonth(), 1));
    return [s, GH.addDays(s, 42)];
  };
  A.fetchRange = async (start, end) => {
    const r = await api(`/api/calendar/events?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`);
    return r;
  };
  A.loadCalendars = async (force) => {
    try {
      const r = await api(`/api/calendar/calendars${force ? '?force=1' : ''}`);
      A.calendars = r.calendars; A.demo = r.demo;
    } catch (e) { A.calendars = []; showError(e.message); }
    renderCalList();
    GH.emit('calendars', A.calendars);
  };
  A.load = async () => {
    const [s, e] = A.range();
    const key = `${s.toISOString()}|${e.toISOString()}`;
    A.rangeKey = key;
    try {
      const r = await A.fetchRange(s, e);
      if (A.rangeKey !== key) return; // l'utilisateur a déjà changé de période
      A.events = r.events; A.demo = r.demo;
      showError(r.errors?.length ? `Certains agendas n'ont pas pu être lus : ${r.errors[0]}` : '');
    } catch (err) { showError(err.message); }
    A.render();
  };
  const showError = (msg) => { const b = $('#calError'); b.hidden = !msg; b.textContent = msg; };
  const calOf = (ev) => A.calendars.find((c) => c.id === ev.calendarId);

  /* ---------- En-tête ---------- */
  function title() {
    const c = A.cursor;
    if (A.mode === 'day') return c.toLocaleDateString(GH.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (A.mode === 'month') return c.toLocaleDateString(GH.locale, { month: 'long', year: 'numeric' });
    const [s] = A.range(); const e = GH.addDays(s, 6);
    const sameMonth = s.getMonth() === e.getMonth();
    return `${s.toLocaleDateString(GH.locale, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${e.toLocaleDateString(GH.locale, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  function renderCalList() {
    const hidden = GH.config?.calendar.hidden || [];
    $('#calList').innerHTML = A.calendars.map((c) => `<button class="chip ${hidden.includes(c.id) ? 'off' : ''}" data-cal="${esc(c.id)}"><b class="dot" style="--c:${esc(c.color)}"></b>${esc(c.name)}</button>`).join('');
  }
  $('#calList').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-cal]'); if (!b) return;
    const hidden = new Set(GH.config.calendar.hidden);
    if (hidden.has(b.dataset.cal)) hidden.delete(b.dataset.cal); else hidden.add(b.dataset.cal);
    await GH.saveConfig({ calendar: { hidden: [...hidden] } });
    renderCalList(); A.load(); GH.emit('agenda-changed');
  });

  /* ---------- Rendu ---------- */
  A.render = () => {
    if (GH.view !== 'agenda') return;
    $('#calTitle').textContent = GH.cap(title());
    $('#calDemoBadge').hidden = !A.demo;
    $$('#calModes button').forEach((b) => b.classList.toggle('active', b.dataset.mode === A.mode));
    if (A.mode === 'month') renderMonth(); else renderTimeGrid(A.mode === 'day' ? 1 : 7);
  };

  const fmtRange = (ev) => {
    const s = GH.evStart(ev); const e = GH.evEnd(ev);
    if (ev.allDay) {
      const last = GH.addDays(e, -1);
      return GH.sameDay(s, last) ? 'Toute la journée' : `Du ${s.toLocaleDateString(GH.locale, { day: 'numeric', month: 'short' })} au ${last.toLocaleDateString(GH.locale, { day: 'numeric', month: 'short' })}`;
    }
    return GH.sameDay(s, e) ? `${GH.fmtTime(s)} – ${GH.fmtTime(e)}` : `${s.toLocaleDateString(GH.locale, { day: 'numeric', month: 'short' })} ${GH.fmtTime(s)} → ${e.toLocaleDateString(GH.locale, { day: 'numeric', month: 'short' })} ${GH.fmtTime(e)}`;
  };
  A.fmtRange = fmtRange;
  const overlapsDay = (ev, day) => GH.evStart(ev) < GH.addDays(day, 1) && GH.evEnd(ev) > day;
  // Les événements « horaires » de 24 h ou plus vont dans la ligne « journée »
  const isBanner = (ev) => ev.allDay || GH.evEnd(ev) - GH.evStart(ev) >= 864e5;

  // Répartit les événements qui se chevauchent en colonnes
  function layout(evs) {
    const items = evs.map((ev) => ({ ev, s: +GH.evStart(ev), e: Math.max(+GH.evEnd(ev), +GH.evStart(ev) + 15 * 60e3) })).sort((a, b) => a.s - b.s || b.e - a.e);
    let cluster = []; let clusterEnd = -Infinity;
    const flush = () => { const n = Math.max(...cluster.map((i) => i.col)) + 1; cluster.forEach((i) => { i.cols = n; }); cluster = []; };
    for (const it of items) {
      if (it.s >= clusterEnd && cluster.length) flush();
      const used = new Set(cluster.filter((c) => c.e > it.s).map((c) => c.col));
      let col = 0; while (used.has(col)) col++;
      it.col = col; cluster.push(it); clusterEnd = Math.max(clusterEnd, it.e);
    }
    if (cluster.length) flush();
    return items;
  }

  function renderTimeGrid(nDays) {
    const [start] = A.range();
    const days = Array.from({ length: nDays }, (_, i) => GH.addDays(start, i));
    const today = new Date();
    const banners = A.events.filter(isBanner);
    const timed = A.events.filter((e) => !isBanner(e));
    const prevScroll = $('.tg-scroll')?.scrollTop;

    const head = days.map((d) => `<div class="d ${GH.sameDay(d, today) ? 'today' : ''}" data-day="${GH.ymd(d)}"><div class="wd">${d.toLocaleDateString(GH.locale, { weekday: nDays === 1 ? 'long' : 'short' })}</div><div class="dn">${d.getDate()}</div></div>`).join('');
    const allday = days.map((d) => `<div class="cell">${banners.filter((ev) => overlapsDay(ev, d)).map((ev) => `<button class="chip-ev" style="--c:${esc(ev.color)};background:${esc(ev.color)}" data-ev="${esc(ev.id)}">${esc(ev.title)}</button>`).join('')}</div>`).join('');
    const hours = Array.from({ length: 23 }, (_, i) => `<div style="top:${(i + 1) * HOUR}px">${GH.pad(i + 1)}:00</div>`).join('');
    const cols = days.map((d) => {
      const dayEnd = GH.addDays(d, 1);
      const evs = timed.filter((ev) => overlapsDay(ev, d));
      const html = layout(evs).map((it) => {
        const s = Math.max(it.s, +d); const e = Math.min(it.e, +dayEnd);
        const top = ((s - d) / 36e5) * HOUR; const h = Math.max(22, ((e - s) / 36e5) * HOUR - 2);
        const w = 100 / it.cols;
        const past = it.e < Date.now() ? ' past' : '';
        return `<button class="ev${past}" data-ev="${esc(it.ev.id)}" style="--c:${esc(it.ev.color)};top:${top}px;height:${h}px;left:calc(${it.col * w}% + 2px);width:calc(${w}% - 4px)">
          <b>${esc(it.ev.title)}</b>${h > 36 ? `<span>${GH.fmtTime(GH.evStart(it.ev))} – ${GH.fmtTime(GH.evEnd(it.ev))}</span>` : ''}${h > 60 && it.ev.location ? `<span><br>${esc(it.ev.location)}</span>` : ''}</button>`;
      }).join('');
      const now = GH.sameDay(d, today) ? `<div class="tg-now" style="top:${((today - d) / 36e5) * HOUR}px"></div>` : '';
      return `<div class="tg-col ${GH.sameDay(d, today) ? 'today' : ''}" data-day="${GH.ymd(d)}">${html}${now}</div>`;
    }).join('');

    $('#calBody').innerHTML = `
      <div class="tg-head" style="--days:${nDays}"><div></div>${head}</div>
      <div class="tg-allday" style="--days:${nDays}"><div class="lbl">journée</div>${allday}</div>
      <div class="tg-scroll"><div class="tg-grid" style="--days:${nDays};--hh:${HOUR}px"><div class="tg-hours">${hours}</div>${cols}</div></div>`;

    const sc = $('.tg-scroll');
    if (prevScroll != null && A.scrolled) sc.scrollTop = prevScroll;
    else { sc.scrollTop = Math.max(0, (Math.min(today.getHours(), 17) - 1.5) * HOUR); A.scrolled = true; }

    $$('.tg-col', sc).forEach((col) => col.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-ev]')) return;
      const rect = col.getBoundingClientRect();
      const mins = Math.floor(((ev.clientY - rect.top) / HOUR) * 2) * 30;
      const s = GH.parseYmd(col.dataset.day); s.setMinutes(mins);
      A.editor(null, { start: s, end: new Date(+s + 36e5) });
    }));
    $$('.tg-head .d').forEach((d) => d.addEventListener('click', () => { if (A.mode === 'week') { A.cursor = GH.parseYmd(d.dataset.day); setMode('day'); } }));
  }

  function renderMonth() {
    const [start] = A.range();
    const month = A.cursor.getMonth();
    const today = new Date();
    const wd = Array.from({ length: 7 }, (_, i) => GH.addDays(start, i).toLocaleDateString(GH.locale, { weekday: narrow() ? 'narrow' : 'short' }));
    const cells = Array.from({ length: 42 }, (_, i) => {
      const d = GH.addDays(start, i);
      const evs = A.events.filter((ev) => overlapsDay(ev, d)).sort((a, b) => (isBanner(b) - isBanner(a)) || (GH.evStart(a) - GH.evStart(b)));
      const max = narrow() ? 2 : 3;
      const shown = evs.slice(0, max).map((ev) => `<span class="m-ev ${isBanner(ev) ? 'ad' : ''}" style="--c:${esc(ev.color)}${isBanner(ev) ? `;background:${esc(ev.color)}` : ''}" data-ev="${esc(ev.id)}">${isBanner(ev) ? '' : `${GH.fmtTime(GH.evStart(ev))} `}${esc(ev.title)}</span>`).join('');
      const more = evs.length > max ? `<span class="m-more">+${evs.length - max} autre${evs.length - max > 1 ? 's' : ''}</span>` : '';
      return `<button class="m-cell ${d.getMonth() !== month ? 'other' : ''} ${GH.sameDay(d, today) ? 'today' : ''}" data-day="${GH.ymd(d)}"><span class="dn">${d.getDate()}</span>${shown}${more}</button>`;
    }).join('');
    $('#calBody').innerHTML = `<div class="m-head">${wd.map((w) => `<div>${w}</div>`).join('')}</div><div class="m-grid">${cells}</div>`;
    $$('.m-cell').forEach((c) => c.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-ev]')) return;
      A.cursor = GH.parseYmd(c.dataset.day); setMode('day');
    }));
  }

  $('#calBody').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ev]'); if (!b) return;
    ev.stopPropagation();
    const e = A.events.find((x) => x.id === b.dataset.ev);
    if (e) A.details(e);
  });

  /* ---------- Fiche d'un événement ---------- */
  A.details = (ev) => {
    const cal = calOf(ev);
    const s = GH.evStart(ev);
    const sh = GH.openSheet(`
      <div class="sheet-head"><h2>${esc(ev.title)}</h2><button class="btn icon" data-close>${icon('x')}</button></div>
      <dl class="kv">
        <dt>${icon('clock')}</dt><dd><b>${esc(GH.relDay(s))}</b><br>${esc(fmtRange(ev))}</dd>
        ${cal ? `<dt><b class="dot" style="--c:${esc(cal.color)}"></b></dt><dd>${esc(cal.name)}</dd>` : ''}
        ${ev.location ? `<dt>${icon('pin')}</dt><dd>${esc(ev.location)}</dd>` : ''}
        ${ev.description ? `<dt>${icon('text')}</dt><dd style="white-space:pre-wrap">${esc(ev.description.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))}</dd>` : ''}
      </dl>
      <div class="sheet-foot">
        ${ev.writable !== false ? `<button class="btn danger ghost" id="evDel">${icon('trash')} Supprimer</button>` : ''}
        <span class="spacer"></span>
        ${ev.writable !== false ? `<button class="btn primary" id="evEdit">${icon('edit')} Modifier</button>` : ''}
      </div>`);
    $('#evEdit', sh)?.addEventListener('click', () => A.editor(ev));
    $('#evDel', sh)?.addEventListener('click', async () => {
      if (!(await GH.confirm('Supprimer cet événement ?', `« ${ev.title} » sera supprimé de ton agenda.`, 'Supprimer'))) return;
      try {
        await api(`/api/calendar/events/${encodeURIComponent(ev.calendarId)}/${encodeURIComponent(ev.id)}`, { method: 'DELETE' });
        GH.toast('Événement supprimé'); changed();
      } catch (e) { GH.toast(e.message, true); }
    });
  };

  /* ---------- Création / modification ---------- */
  A.editor = (ev, preset = {}) => {
    const writable = A.calendars.filter((c) => c.writable);
    if (!writable.length) { GH.toast('Aucun agenda modifiable', true); return; }
    let s; let e; let allDay = false;
    if (ev) {
      allDay = ev.allDay; s = GH.evStart(ev); e = GH.evEnd(ev);
      if (allDay) e = GH.addDays(e, -1);
    } else {
      s = preset.start || (() => { const d = new Date(A.cursor); const n = new Date(); d.setHours(GH.sameDay(d, n) ? n.getHours() + 1 : 9, 0, 0, 0); return d; })();
      e = preset.end || new Date(+s + 36e5);
    }
    const defCal = ev?.calendarId || GH.config.calendar.defaultId || (writable.find((c) => c.primary) || writable[0]).id;
    const sh = GH.openSheet(`
      <div class="sheet-head"><h2>${ev ? "Modifier l'événement" : 'Nouvel événement'}</h2><button class="btn icon" data-close>${icon('x')}</button></div>
      <label>Titre<input id="fTitle" value="${esc(ev?.title || '')}" placeholder="Ajouter un titre"></label>
      <label class="check"><input type="checkbox" id="fAllDay" ${allDay ? 'checked' : ''}> Toute la journée</label>
      <div class="grid2">
        <label>Début<input type="date" id="fSDate" value="${GH.ymd(s)}"></label>
        <label class="tm">Heure<input type="time" id="fSTime" value="${GH.fmtTime(s)}" step="300"></label>
        <label>Fin<input type="date" id="fEDate" value="${GH.ymd(e)}"></label>
        <label class="tm">Heure<input type="time" id="fETime" value="${GH.fmtTime(e)}" step="300"></label>
      </div>
      <label>Agenda<select id="fCal">${writable.map((c) => `<option value="${esc(c.id)}" ${c.id === defCal ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label>Lieu<input id="fLoc" value="${esc(ev?.location || '')}" placeholder="Facultatif"></label>
      <label>Notes<textarea id="fDesc" placeholder="Facultatif">${esc(ev?.description || '')}</textarea></label>
      <div class="sheet-foot"><button class="btn" data-close>Annuler</button><button class="btn primary" id="fSave">Enregistrer</button></div>`);
    const toggleTimes = () => $$('.tm', sh).forEach((l) => { l.style.visibility = $('#fAllDay', sh).checked ? 'hidden' : ''; });
    $('#fAllDay', sh).addEventListener('change', toggleTimes); toggleTimes();
    // Décale la fin quand on bouge le début, pour garder la même durée
    let dur = e - s;
    const readS = () => { const d = GH.parseYmd($('#fSDate', sh).value); const [h, m] = ($('#fSTime', sh).value || '00:00').split(':').map(Number); d.setHours(h, m); return d; };
    const readE = () => { const d = GH.parseYmd($('#fEDate', sh).value); const [h, m] = ($('#fETime', sh).value || '00:00').split(':').map(Number); d.setHours(h, m); return d; };
    ['#fSDate', '#fSTime'].forEach((sel) => $(sel, sh).addEventListener('change', () => {
      const ns = readS(); if (Number.isNaN(+ns)) return;
      const ne = new Date(+ns + Math.max(dur, $('#fAllDay', sh).checked ? 0 : 15 * 60e3));
      $('#fEDate', sh).value = GH.ymd(ne); $('#fETime', sh).value = GH.fmtTime(ne);
    }));
    ['#fEDate', '#fETime'].forEach((sel) => $(sel, sh).addEventListener('change', () => { dur = readE() - readS(); }));
    setTimeout(() => { if (!ev) $('#fTitle', sh).focus(); }, 50);

    $('#fSave', sh).addEventListener('click', async () => {
      const all = $('#fAllDay', sh).checked;
      const body = { title: $('#fTitle', sh).value.trim() || '(Sans titre)', allDay: all, calendarId: $('#fCal', sh).value, location: $('#fLoc', sh).value.trim(), description: $('#fDesc', sh).value };
      if (all) {
        const sd = GH.parseYmd($('#fSDate', sh).value); const ed = GH.parseYmd($('#fEDate', sh).value);
        if (ed < sd) return GH.toast('La fin doit être après le début', true);
        body.start = GH.ymd(sd); body.end = GH.ymd(GH.addDays(ed, 1));
      } else {
        const ns = readS(); const ne = readE();
        if (!(ne > ns)) return GH.toast('La fin doit être après le début', true);
        body.start = ns.toISOString(); body.end = ne.toISOString();
      }
      const btn = $('#fSave', sh); btn.disabled = true;
      try {
        if (ev) await api(`/api/calendar/events/${encodeURIComponent(ev.calendarId)}/${encodeURIComponent(ev.id)}`, { method: 'PATCH', body });
        else await api('/api/calendar/events', { method: 'POST', body });
        GH.toast(ev ? 'Événement modifié' : 'Événement ajouté');
        if (!ev) { A.cursor = GH.startOfDay(all ? GH.parseYmd(body.start) : new Date(body.start)); }
        changed();
      } catch (err) { btn.disabled = false; GH.toast(err.message, true); }
    });
  };
  const changed = () => { GH.closeSheet(); A.load(); GH.emit('agenda-changed'); };

  /* ---------- Navigation ---------- */
  const setMode = (m) => { A.mode = m; localStorage.setItem('gh.calMode', m); A.scrolled = false; A.load(); A.render(); };
  const move = (dir) => {
    const c = new Date(A.cursor);
    if (A.mode === 'day') c.setDate(c.getDate() + dir);
    else if (A.mode === 'week') c.setDate(c.getDate() + 7 * dir);
    else { c.setDate(1); c.setMonth(c.getMonth() + dir); }
    A.cursor = GH.startOfDay(c); A.load(); A.render();
  };
  $('#calPrev').onclick = () => move(-1);
  $('#calNext').onclick = () => move(1);
  $('#calToday').onclick = () => { A.cursor = GH.startOfDay(new Date()); A.scrolled = false; A.load(); A.render(); };
  $('#calModes').addEventListener('click', (ev) => { const b = ev.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); });
  $('#calAdd').onclick = () => A.editor(null);
  GH.swipe($('#calBody'), { left: () => move(1), right: () => move(-1) });

  GH.on('view', (v) => { if (v === 'agenda') { if (!A.calendars.length) A.loadCalendars(); A.load(); A.render(); } });
  GH.on('config', () => renderCalList());
  GH.on('google-changed', () => { A.loadCalendars(true).then(A.load); });
  // Ligne « maintenant » et rafraîchissement régulier
  setInterval(() => { if (GH.view === 'agenda' && !GH.saverActive && !document.hidden && GH.$('#sheetBg').hidden) A.load(); }, 120000);
  GH.on('tick', (now) => { if (GH.view === 'agenda' && A.mode !== 'month' && now.getSeconds() < 2) { const l = $('.tg-now'); if (l) l.style.top = `${((now - GH.startOfDay(now)) / 36e5) * HOUR}px`; } });
})();
