'use strict';
/* GreenHome — Revue de presse IT / IA / Cyber */
(() => {
  const { $, $$, esc, icon, api } = GH;
  const N = GH.news = { items: [], sources: [], updated: 0, cat: 'all', loading: false };
  const CAT_LABEL = { it: 'IT & Tech', ia: 'IA', cyber: 'Cyber' };
  const CAT_ICON = { it: 'cpu', ia: 'sparkle', cyber: 'shield' };
  const CAT_COLOR = { it: 'var(--it)', ia: 'var(--ia)', cyber: 'var(--cyber)' };

  N.filtered = (cat = N.cat) => (cat === 'all' ? N.items : N.items.filter((i) => i.cats.includes(cat)));
  const tags = (i) => i.cats.map((c) => `<span class="tag ${c}">${CAT_LABEL[c]}</span>`).join('');
  // Visuel par défaut sous l'image : si l'image du flux est morte, on la masque et l'icône apparaît
  const imgBlock = (i) => `<div class="img noimg" style="--cc:${CAT_COLOR[i.cat]}">${icon(CAT_ICON[i.cat])}${i.image ? `<img src="${esc(i.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}</div>`;

  N.render = () => {
    if (GH.view !== 'news') return;
    $$('#newsCats .chip').forEach((c) => c.classList.toggle('active', c.dataset.cat === N.cat));
    $('#newsUpdated').textContent = N.loading ? 'Mise à jour…' : N.updated ? `Mis à jour ${GH.ago(N.updated)}` : '';
    const broken = N.sources.filter((s) => s.error);
    const err = $('#newsError');
    err.hidden = !broken.length || N.items.length > 0;
    err.textContent = broken.length ? `Sources injoignables : ${broken.map((s) => `${s.name} (${s.error})`).join(', ')}` : '';
    const list = N.filtered().slice(0, 90);
    if (!list.length) { $('#newsGrid').innerHTML = `<p class="muted">${N.loading ? 'Chargement des actualités…' : 'Aucun article pour le moment.'}</p>`; return; }
    $('#newsGrid').innerHTML = list.map((i, k) => `
      <button class="news-card ${k === 0 && window.innerWidth > 900 ? 'featured' : ''}" data-nid="${esc(i.id)}" style="--cc:${CAT_COLOR[i.cat]}">
        ${imgBlock(i)}
        <div class="body">
          <h4>${esc(i.title)}</h4>
          ${i.summary ? `<p>${esc(i.summary)}</p>` : ''}
          <div class="news-meta">${tags(i)}<span>${esc(i.source)}</span>${i.date ? `<span>· ${GH.ago(i.date)}</span>` : ''}</div>
        </div>
      </button>`).join('');
  };

  N.open = (id) => {
    const i = N.items.find((x) => x.id === id);
    if (!i) return;
    GH.openSheet(`
      <div class="sheet-head"><h2>${esc(i.title)}</h2><button class="btn icon" data-close>${icon('x')}</button></div>
      ${i.image ? `<img class="article-img" src="${esc(i.image)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
      <div class="news-meta" style="margin-bottom:12px">${tags(i)}<span>${esc(i.source)}</span>${i.date ? `<span>· ${new Date(i.date).toLocaleString(GH.locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span>` : ''}</div>
      <div class="article-text">${esc(i.summary || 'Pas de résumé fourni par la source.')}${i.summary.length >= 318 ? '…' : ''}</div>
      <div class="sheet-foot"><button class="btn" data-close>Fermer</button><a class="btn primary" href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">${icon('external')} Lire l'article</a></div>`, { wide: true });
  };

  N.load = async (force = false) => {
    if (N.loading) return;
    N.loading = true; N.render();
    try {
      const r = await api(`/api/news${force ? '?force=1' : ''}`);
      N.items = r.items; N.sources = r.sources; N.updated = r.updated;
    } catch (e) { GH.toast(`Actualités : ${e.message}`, true); }
    N.loading = false;
    N.render();
    GH.emit('news', N);
  };

  $('#newsCats').addEventListener('click', (e) => { const c = e.target.closest('[data-cat]'); if (c) { N.cat = c.dataset.cat; N.render(); $('#view-news').scrollTop = 0; } });
  $('#newsGrid').addEventListener('click', (e) => { const c = e.target.closest('[data-nid]'); if (c) N.open(c.dataset.nid); });
  $('#newsRefresh').addEventListener('click', () => N.load(true));
  GH.on('view', (v) => { if (v === 'news') { N.render(); if (Date.now() - N.updated > 10 * 60e3) N.load(); } });
  setInterval(() => { if (!document.hidden) N.load(); }, 15 * 60e3);
})();
