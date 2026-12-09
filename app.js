/* Prospection (Lesquin + communes au choix) - application (JavaScript natif, 100 % hors connexion). */
(function () {
  'use strict';

  const APP_VERSION = '2.0.0';
  // Secteurs par défaut (installation d'origine sur Lesquin) ; chacun peut les renommer, ajouter, supprimer
  const LESQUIN_SECTORS = ['Gare / Centre-ville', 'Centre ouest', 'Parc Enchemont / Motte', 'Lac', 'Quartier des Arts', 'Périphérie', 'CRT'].map((name, i) => ({ id: i + 1, name }));
  const MAX_COMMUNES = 4;
  const sectorList = () => S.meta.sectors || [];
  const sectorIds = () => sectorList().map((x) => x.id);
  const secName = (id) => { const x = sectorList().find((z) => z.id === Number(id)); return x ? x.name : ''; };
  const secOf = (st) => (st && st.sector && secName(st.sector) ? st.sector : null);
  const activeCommunes = () => S.meta.communes || [];
  const communeName = (code) => { const c = S.communes.get(code); return c ? c.nom : (code === '59343' ? 'Lesquin' : code); };
  const communeOfStreet = (st) => (st ? (st.commune || (st.custom ? (S.meta.communes || ['59343'])[0] : String(st.id).split('_')[0])) : '');
  const TYPES = {
    prospect: { label: 'Prospect rencontré', short: 'Prospect', cls: 'st-prospect' },
    bal: { label: 'Flyer déposé en boîte aux lettres', short: 'BaL', cls: 'st-bal' },
    absent: { label: 'Pas d’info (aucune information donnée)', short: 'Pas d’info', cls: 'st-absent' },
    pi: { label: 'PI : Ne vend pas / pas intéressé', short: 'PI', cls: 'st-pi' }
  };
  const STATUS_LABEL = {
    prospect: 'Prospect rencontré', bal: 'Flyer déposé (BaL)', absent: 'Pas d’info', pi: 'PI - Ne plus prospecter', none: 'Non visité'
  };
  const STATUS_SHORT = { prospect: 'Prospect', bal: 'BaL', absent: 'Pas d’info', pi: 'PI', none: 'À faire' };

  /* ================= Utilitaires ================= */
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'\-]/g, ' ').replace(/\s+/g, ' ').trim();
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
  const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // Convention BAN : bis = b, ter = t, quater = q
  const SUFFIX = { bis: 'b', ter: 't', quater: 'q' };
  function normNum(s) {
    s = String(s || '').trim().replace(/\s+/g, ' ');
    const m = s.match(/^(\d+)\s*([a-zA-Z]*)$/);
    if (m) {
      const suf = SUFFIX[m[2].toLowerCase()] || m[2].toLowerCase();
      return String(parseInt(m[1], 10)) + (suf ? ' ' + suf : '');
    }
    return s;
  }
  function cmpNum(a, b) {
    const pa = parseInt(a, 10), pb = parseInt(b, 10);
    if (isNaN(pa) || isNaN(pb)) return String(a).localeCompare(String(b), 'fr');
    return pa - pb || String(a).localeCompare(String(b), 'fr');
  }
  const cmpName = (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
  const fmtDate = (iso) => new Date(iso).toLocaleDateString('fr-FR');
  const fmtShort = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const fmtDateTime = (iso) => fmtDate(iso) + ' à ' + fmtTime(iso);
  function daysSince(iso) {
    const d = new Date(iso); const t = new Date();
    const a = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const b = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    return Math.round((b - a) / 86400000);
  }
  function recency(iso) {
    if (!iso) return { cls: 'rec-never', text: 'Jamais prospectée' };
    const n = daysSince(iso);
    const text = n <= 0 ? 'Aujourd’hui' : n === 1 ? 'Hier' : n < 30 ? 'Il y a ' + n + ' jours' : 'Le ' + fmtDate(iso);
    return { cls: n < 7 ? 'rec-fresh' : n < 30 ? 'rec-recent' : 'rec-old', text: text };
  }
  /** Ajoute m mois à une date (jour calendaire, sans débordement : 31/01 + 8 mois = 30/09) */
  const addMonths = (iso, m) => {
    const d = new Date(iso);
    const r = new Date(d.getFullYear(), d.getMonth() + m, 1);
    const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
    r.setDate(Math.min(d.getDate(), last));
    return r; // minuit, heure locale
  };
  /** Couleur d'une rue selon la date où l'utilisateur l'a cochée « faite » */
  function doneState(s) {
    if (!s || !s.doneAt) return { cls: 'done-none', color: '#64748b', label: 'Pas encore faite', text: 'Rue pas encore cochée « faite »' };
    const t = new Date(), now = new Date(t.getFullYear(), t.getMonth(), t.getDate()); // comparaison par jour, pas par heure
    const m4 = addMonths(s.doneAt, 4), m8 = addMonths(s.doneAt, 8);
    const f = 'Faite le ' + fmtDate(s.doneAt);
    if (now < m4) return { cls: 'done-red', color: '#dc2626', label: 'Trop tôt (< 4 mois)', text: f + ' · trop tôt, retour possible le ' + m8.toLocaleDateString('fr-FR') };
    if (now < m8) return { cls: 'done-orange', color: '#f59e0b', label: 'Attendre (4 à 8 mois)', text: f + ' · attendre encore, retour possible le ' + m8.toLocaleDateString('fr-FR') };
    return { cls: 'done-green', color: '#16a34a', label: 'Retour possible (8 mois et +)', text: f + ' · vous pouvez y retourner' };
  }
  const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);
  const encAid = (aid) => encodeURIComponent(aid);
  const ICON = {
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M12 20V9M7 14l5-5 5 5M5 4h14"/></svg>',
    sheet: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>'
  };

  /* ================= État en mémoire ================= */
  const S = { streets: new Map(), addresses: new Map(), prospects: new Map(), visits: new Map(), meta: {}, communes: new Map() };
  let BAN = new Map();
  let GEO = { streets: {}, base: [] };
  function banEntry(s, commune) {
    const pos = {};
    const nums = s.numbers.map((n, i) => { const k = normNum(n); if (s.pos && s.pos[i] && !pos[k]) pos[k] = s.pos[i]; return k; });
    return { id: s.id, name: s.name, commune, numbers: Array.from(new Set(nums)).sort(cmpNum), pos };
  }
  /** Reconstruit rues/numéros/tracés à partir des communes choisies (Lesquin est intégrée à l'app) */
  function rebuildGeo() {
    BAN = new Map(); GEO = { streets: {}, base: [] };
    activeCommunes().forEach((code) => {
      let rec = S.communes.get(code);
      if (!rec && code === '59343' && window.BAN_STREETS) rec = { code, streets: window.BAN_STREETS, geo: window.GEO || { streets: {}, base: [] } };
      if (!rec) return;
      rec.streets.forEach((st) => BAN.set(st.id, banEntry(st, code)));
      Object.assign(GEO.streets, rec.geo.streets);
      GEO.base = GEO.base.concat(rec.geo.base || []);
    });
  }
  const posOf = (sid, number) => estPos(sid, number);
  /** Position officielle du numéro, sinon estimée entre les numéros voisins du même côté de la rue */
  function estPos(sid, number) {
    const b = BAN.get(sid); if (!b) return null;
    if (b.pos[number]) return b.pos[number];
    const n = parseInt(number, 10); if (isNaN(n)) return null;
    const all = b.numbers.filter((x) => b.pos[x]).map((x) => [parseInt(x, 10), b.pos[x]]).filter((e) => !isNaN(e[0]));
    const side = all.filter((e) => e[0] % 2 === n % 2);
    const list = side.length ? side : all; if (!list.length) return null;
    let lo = null, hi = null;
    list.forEach((e) => { if (e[0] <= n && (!lo || e[0] > lo[0])) lo = e; if (e[0] >= n && (!hi || e[0] < hi[0])) hi = e; });
    if (lo && hi && hi[0] !== lo[0]) { const t = (n - lo[0]) / (hi[0] - lo[0]); return [lo[1][0] + t * (hi[1][0] - lo[1][0]), lo[1][1] + t * (hi[1][1] - lo[1][1])]; }
    return (lo || hi)[1];
  }
  let D = null; // données dérivées
  const UI = {
    search: '',
    sectorFilter: localStorage.getItem('pl.sectorFilter') || 'all',
    group: localStorage.getItem('pl.group') === '1',
    streetFilter: 'all',
    mapFilter: 'all',
    plTab: 'prospects', plSearch: '', plFilter: 'all', plCat: 'all', plSort: localStorage.getItem('pl.plSort') || 'recent',
    lastStreet: localStorage.getItem('pl.lastStreet') || '',
    communeFilter: 'all'
  };
  let SHEET = null;

  function statusOf(a, visits) {
    if (a.piLocked) return 'pi';
    const v = visits.find((x) => x.type !== 'pi');
    return v ? v.type : 'none';
  }

  function derive() {
    const visitsByAddr = new Map(), prospectsByAddr = new Map(), addrByStreet = new Map(), status = new Map();
    S.visits.forEach((v) => { if (!visitsByAddr.has(v.addressId)) visitsByAddr.set(v.addressId, []); visitsByAddr.get(v.addressId).push(v); });
    visitsByAddr.forEach((l) => l.sort((a, b) => b.date.localeCompare(a.date)));
    S.prospects.forEach((p) => { if (!prospectsByAddr.has(p.addressId)) prospectsByAddr.set(p.addressId, []); prospectsByAddr.get(p.addressId).push(p); });
    prospectsByAddr.forEach((l) => l.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    S.addresses.forEach((a) => {
      if (!addrByStreet.has(a.streetId)) addrByStreet.set(a.streetId, []);
      addrByStreet.get(a.streetId).push(a);
      status.set(a.id, statusOf(a, visitsByAddr.get(a.id) || []));
    });
    addrByStreet.forEach((l) => l.sort((x, y) => cmpNum(x.number, y.number)));
    const streetStats = new Map();
    S.streets.forEach((s) => {
      const addrs = addrByStreet.get(s.id) || [];
      let prospects = 0, flyers = 0, last = '', visits = 0;
      addrs.forEach((a) => {
        prospects += (prospectsByAddr.get(a.id) || []).filter((p) => p.category !== 'foyer').length;
        (visitsByAddr.get(a.id) || []).forEach((v) => { visits++; if (v.type === 'bal') flyers++; if (v.date > last) last = v.date; });
      });
      streetStats.set(s.id, { addresses: addrs.length, prospects, flyers, last, visits });
    });
    D = { visitsByAddr, prospectsByAddr, addrByStreet, status, streetStats };
  }

  /* ================= Chargement ================= */
  async function load() {
    const [streets, addresses, prospects, visits, meta, communes] = await Promise.all(DB.STORES.map((s) => DB.getAll(s)));
    S.communes = new Map(communes.map((x) => [x.code, x]));
    S.streets = new Map(streets.map((x) => [x.id, x]));
    S.addresses = new Map(addresses.map((x) => [x.id, x]));
    S.prospects = new Map(prospects.map((x) => [x.id, x]));
    S.visits = new Map(visits.map((x) => [x.id, x]));
    S.meta = {}; meta.forEach((m) => { S.meta[m.key] = m.value; });
    // Migration : une installation existante (Lesquin) garde sa commune et ses 7 secteurs
    if (!S.meta.communes && streets.length) await setMeta('communes', ['59343']);
    if (!S.meta.sectors) await setMeta('sectors', S.meta.communes ? LESQUIN_SECTORS : []);
    rebuildGeo();
    await seedStreets();
    derive();
  }

  async function seedStreets() {
    const ops = [];
    BAN.forEach((b) => {
      const cur = S.streets.get(b.id);
      if (!cur) {
        const s = { id: b.id, name: b.name, commune: b.commune, sector: null, custom: false, createdAt: new Date().toISOString() };
        S.streets.set(s.id, s); ops.push({ store: 'streets', value: s });
      } else if (!cur.commune) {
        const s = Object.assign({}, cur, { commune: b.commune }); S.streets.set(s.id, s); ops.push({ store: 'streets', value: s });
      }
    });
    if (ops.length) await DB.write(ops);
  }

  async function setMeta(key, value) { S.meta[key] = value; await DB.write([{ store: 'meta', value: { key, value } }]); }

  /* ================= Actions métier ================= */
  function addressFor(streetId, number) {
    const id = streetId + '|' + number;
    let a = S.addresses.get(id), isNew = false;
    if (!a) { a = { id, streetId, number, piLocked: false, createdAt: new Date().toISOString() }; isNew = true; }
    return { a, isNew };
  }

  async function addVisit(streetId, number, type, extra) {
    const { a } = addressFor(streetId, number);
    const v = Object.assign({ id: uid(), addressId: a.id, streetId, number, type, date: new Date().toISOString() }, extra || {});
    const addr = Object.assign({}, a);
    if (type === 'pi') addr.piLocked = true;
    // État mémoire mis à jour avant l'écriture : deux passages rapides voient toujours le dernier état
    S.addresses.set(addr.id, addr); S.visits.set(v.id, v); derive();
    await DB.write([{ store: 'addresses', value: addr }, { store: 'visits', value: v }]);
    return v;
  }

  async function createProspect(streetId, number, f) {
    const { a } = addressFor(streetId, number);
    const now = new Date().toISOString();
    const p = { id: uid(), addressId: a.id, streetId, number, category: f.category, nom: f.nom, prenom: f.prenom, tel: f.tel, email: f.email, description: f.description, reminderAt: f.reminderAt || '', createdAt: now, updatedAt: now };
    const v = { id: uid(), addressId: a.id, streetId, number, type: 'prospect', category: f.category, date: now, prospectId: p.id };
    await DB.write([{ store: 'addresses', value: a }, { store: 'prospects', value: p }, { store: 'visits', value: v }]);
    S.addresses.set(a.id, a); S.prospects.set(p.id, p); S.visits.set(v.id, v); derive();
    return p;
  }

  async function updateProspect(id, f) {
    const p = Object.assign({}, S.prospects.get(id), f, { updatedAt: new Date().toISOString() });
    await DB.write([{ store: 'prospects', value: p }]);
    S.prospects.set(id, p); derive();
  }

  async function deleteProspect(id) {
    await DB.write([{ store: 'prospects', del: id }]);
    S.prospects.delete(id); derive();
  }

  async function deleteVisit(id) {
    const v = S.visits.get(id); if (!v) return;
    const ops = [{ store: 'visits', del: id }];
    const a = S.addresses.get(v.addressId);
    let addr = null;
    if (a && v.type === 'pi') {
      const otherPi = (D.visitsByAddr.get(a.id) || []).some((x) => x.id !== id && x.type === 'pi');
      if (!otherPi && a.piLocked) { addr = Object.assign({}, a, { piLocked: false }); ops.push({ store: 'addresses', value: addr }); }
    }
    await DB.write(ops);
    S.visits.delete(id); if (addr) S.addresses.set(addr.id, addr); derive();
  }

  async function unlockPI(aid) {
    const a = Object.assign({}, S.addresses.get(aid), { piLocked: false, piUnlockedAt: new Date().toISOString() });
    await DB.write([{ store: 'addresses', value: a }]);
    S.addresses.set(aid, a); derive();
  }

  async function deleteAddress(aid) {
    const ops = [{ store: 'addresses', del: aid }];
    (D.visitsByAddr.get(aid) || []).forEach((v) => ops.push({ store: 'visits', del: v.id }));
    (D.prospectsByAddr.get(aid) || []).forEach((p) => ops.push({ store: 'prospects', del: p.id }));
    await DB.write(ops);
    ops.forEach((o) => S[o.store].delete(o.del)); derive();
  }

  async function markStreetDone(sid, done) {
    const cur = S.streets.get(sid);
    const now = new Date().toISOString();
    const s = Object.assign({}, cur);
    if (done) { s.doneAt = now; s.doneHistory = (cur.doneHistory || []).concat([now]); }
    else { s.doneAt = null; }
    await DB.write([{ store: 'streets', value: s }]);
    S.streets.set(sid, s); derive();
    toast(done ? 'Rue cochée « faite » le ' + fmtDate(now) : 'Rue décochée');
    rerender();
  }

  async function setSector(sid, sector) {
    const s = Object.assign({}, S.streets.get(sid), { sector: sector ? Number(sector) : null });
    await DB.write([{ store: 'streets', value: s }]);
    S.streets.set(sid, s); derive();
  }

  /* ================= Interface : outils ================= */
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function openSheet(html, ctx) {
    SHEET = ctx || {};
    $('#sheet-root').innerHTML = '<div class="overlay" data-act="overlay" data-testid="sheet-overlay"><div class="sheet" role="dialog" aria-modal="true" data-testid="sheet"><div class="sheet-grip"></div>' + html + '</div></div>';
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    $('#sheet-root').innerHTML = ''; SHEET = null; document.body.style.overflow = '';
  }

  function confirmDialog(title, message, okLabel, danger) {
    return new Promise((resolve) => {
      const prev = SHEET;
      openSheet(
        '<div class="sheet-head"><div><h2>' + esc(title) + '</h2></div></div>' +
        '<p class="mb">' + message + '</p>' +
        '<div class="sheet-actions two mt">' +
        '<button class="btn" data-act="confirm-no" data-testid="confirm-cancel-button">Annuler</button>' +
        '<button class="btn ' + (danger ? 'btn-pi' : 'btn-dark') + '" data-act="confirm-yes" data-testid="confirm-ok-button">' + esc(okLabel || 'Confirmer') + '</button>' +
        '</div>', { kind: 'confirm', resolve, prev });
    });
  }

  async function saveFile(name, mime, content) {
    const blob = new Blob([content], { type: mime });
    try {
      const file = new File([blob], name, { type: mime });
      if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return true;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return false;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  }

  function sectorOptions(selected, emptyLabel) {
    let h = '<option value="">' + esc(emptyLabel || 'Sans secteur') + '</option>';
    sectorList().forEach((x) => { h += '<option value="' + x.id + '"' + (Number(selected) === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; });
    return h;
  }

  /* ================= Routeur ================= */
  function parseRoute() {
    const h = decodeURIComponent((location.hash || '#/').slice(1));
    if (h.startsWith('/rue/')) return { name: 'street', id: h.slice(5) };
    if (h.startsWith('/adresse/')) return { name: 'address', id: h.slice(9) };
    if (h === '/carte') return { name: 'map' };
    if (h.startsWith('/carte/')) return { name: 'map', id: h.slice(7) };
    if (h === '/prospects') return { name: 'prospects' };
    if (h === '/stats') return { name: 'stats' };
    if (h === '/donnees') return { name: 'data' };
    return { name: 'home' };
  }

  function render(keepScroll) {
    const r = parseRoute();
    const view = $('#view');
    destroyMap();
    view.classList.toggle('has-dock', r.name === 'street');
    document.body.classList.toggle('dock-on', r.name === 'street');
    let tab = r.name;
    if (r.name === 'street') { renderStreet(r.id); }
    else if (r.name === 'address') { renderAddress(r.id); tab = 'street'; }
    else if (r.name === 'map') renderMap(r.id);
    else if (r.name === 'prospects') renderProspects();
    else if (r.name === 'stats') renderStats();
    else if (r.name === 'data') renderData();
    else { renderHome(); }
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    const st = S.streets.get(UI.lastStreet);
    const tabStreet = document.querySelector('[data-tab="street"]');
    $('#tab-street-label').textContent = st ? shortName(st.name) : 'Rue';
    tabStreet.classList.toggle('disabled', !st);
    tabStreet.setAttribute('href', st ? '#/rue/' + encodeURIComponent(st.id) : '#/');
    if (!keepScroll) window.scrollTo(0, 0);
  }
  function shortName(n) { return n.replace(/^(Rue|Allée|Avenue|Boulevard|Chemin|Place|Impasse|Sentier|Square|Route|Passage|Cour|Clos|Ruelle)\s+(de la |de l’|de l'|des |du |de |d’|d')?/i, ''); }
  function rerender() { render(true); }

  /* ================= Écran : Rues ================= */
  function renderHome() {
    if (!activeCommunes().length) { renderOnboarding(); return; }
    const totalStreets = BAN.size;
    const cl = activeCommunes();
    const chips = [['all', 'Toutes']].concat(sectorList().map((x) => [String(x.id), x.name])).concat([['none', 'Sans secteur']]);
    $('#view').innerHTML =
      '<header class="topbar">' +
      '<div class="topbar-row"><div><p class="eyebrow" data-testid="home-communes">' + esc(cl.map(communeName).join(' · ')) + '</p><h1>Rues</h1></div>' +
      '<button class="btn btn-sm btn-primary" data-act="add-street" data-testid="add-street-button">+ Ajouter une rue</button></div>' +
      '<div class="search">' + ICON.search + '<input id="street-search" class="input" type="search" placeholder="Rechercher une rue…" autocomplete="off" autocorrect="off" spellcheck="false" value="' + esc(UI.search) + '" data-testid="street-search-input"></div>' +
      (cl.length > 1 ? '<div class="chips" role="group" aria-label="Filtrer par commune">' +
        [['all', 'Toutes communes']].concat(cl.map((c) => [c, communeName(c)])).map((c) => '<button class="chip' + (UI.communeFilter === c[0] ? ' on' : '') + '" data-act="commune-filter" data-v="' + c[0] + '" data-testid="commune-filter-' + c[0] + '">' + esc(c[1]) + '</button>').join('') + '</div>' : '') +
      '<div class="chips" role="group" aria-label="Filtrer par secteur">' +
      chips.map((c) => '<button class="chip' + (UI.sectorFilter === c[0] ? ' on' : '') + '" data-act="sector-filter" data-v="' + c[0] + '" data-testid="sector-filter-' + c[0] + '">' + esc(c[1]) + '</button>').join('') +
      '<button class="chip' + (UI.group ? ' on' : '') + '" data-act="toggle-group" data-testid="group-by-sector-toggle">Classer par secteur</button>' +
      '</div></header>' +
      backupBanner() + sheetsBanner() +
      '<p class="sub mt" id="street-count" data-testid="street-count"></p>' +
      '<div id="street-list" class="list" data-testid="street-list"></div>' +
      '<p class="footer-note">' + totalStreets + ' voies · liste officielle Base Adresse Nationale</p>';
    renderStreetList();
  }

  function renderOnboarding() {
    $('#view').innerHTML =
      '<header class="topbar"><p class="eyebrow">Bienvenue</p><h1>Vos communes</h1></header>' +
      '<div class="card"><p>Choisissez de 1 à ' + MAX_COMMUNES + ' communes de prospection. Leurs rues, numéros et tracés sont téléchargés <b>une seule fois</b> (connexion nécessaire), puis tout fonctionne hors connexion.</p></div>' +
      communePicker() +
      '<p class="footer-note">Vos secteurs se créent ensuite dans l’onglet Données.</p>';
  }

  function communePicker() {
    const cl = activeCommunes();
    return '<div class="card" data-testid="communes-card"><h2>Mes communes (' + cl.length + '/' + MAX_COMMUNES + ')</h2>' +
      (cl.length ? '<div class="stack">' + cl.map((c) => {
        const rec = S.communes.get(c);
        const info = rec ? rec.streets.length + ' rues' + (rec.osm ? '' : ' · tracé approximatif') : (c === '59343' ? 'intégrée' : '');
        return '<div class="card-row commune-row" data-testid="commune-row-' + c + '"><span><b>' + esc(communeName(c)) + '</b> <span class="small muted">' + esc(info) + '</span></span>' +
          '<button class="btn btn-sm btn-danger" data-act="commune-remove" data-code="' + c + '" data-testid="commune-remove-' + c + '">Retirer</button></div>';
      }).join('') + '</div>' : '<p class="small muted">Aucune commune choisie.</p>') +
      (cl.length < MAX_COMMUNES ? localCommuneChoices(cl) + '<div class="search">' + ICON.search + '<input id="commune-search" class="input" type="search" placeholder="Nom ou code postal de la commune" autocomplete="off" autocorrect="off" spellcheck="false" data-testid="commune-search-input"></div>' +
        '<div id="commune-results" class="stack mt" data-testid="commune-results"></div>' : '') +
      '<p id="commune-progress" class="small mt" data-testid="commune-progress"></p></div>';
  }

  /** Communes disponibles sans connexion : Lesquin (intégrée) et celles déjà téléchargées */
  function localCommuneChoices(cl) {
    const local = [];
    if (window.BAN_STREETS && cl.indexOf('59343') === -1) local.push({ code: '59343', nom: 'Lesquin', cp: '59810', info: 'intégrée' });
    S.communes.forEach((c) => { if (cl.indexOf(c.code) === -1 && c.code !== '59343') local.push({ code: c.code, nom: c.nom, cp: c.cp, info: 'déjà téléchargée' }); });
    if (!local.length) return '';
    return '<p class="small muted mt">Disponibles hors connexion :</p><div class="stack" style="margin:6px 0 10px">' + local.map((c) =>
      '<button class="btn btn-block btn-row" data-act="commune-add" data-code="' + esc(c.code) + '" data-nom="' + esc(c.nom) + '" data-cp="' + esc(c.cp || '') + '" data-testid="commune-local-' + esc(c.code) + '"><span>' + esc(c.nom) + '<small>' + esc((c.cp ? c.cp + ' · ' : '') + c.info) + '</small></span></button>').join('') + '</div>';
  }

  let communeTimer = null, communeBusy = false;
  function searchCommunes(q) {
    clearTimeout(communeTimer);
    communeTimer = setTimeout(async () => {
      const box = $('#commune-results'); if (!box) return;
      if (q.trim().length < 2) { box.innerHTML = ''; return; }
      if (!navigator.onLine) { box.innerHTML = '<p class="small muted">Connexion nécessaire pour rechercher une commune.</p>'; return; }
      try {
        const list = await Communes.search(q);
        box.innerHTML = list.length ? list.map((c) => '<button class="btn btn-block btn-row" data-act="commune-add" data-code="' + c.code + '" data-nom="' + esc(c.nom) + '" data-cp="' + esc(c.cp) + '" data-testid="commune-result-' + c.code + '"><span>' + esc(c.nom) + '<small>' + esc(c.cp + (c.dep ? ' · dép. ' + c.dep : '')) + '</small></span></button>').join('') : '<p class="small muted">Aucune commune trouvée.</p>';
      } catch (e) { box.innerHTML = '<p class="small err">Recherche impossible : vérifiez la connexion.</p>'; }
    }, 300);
  }

  async function addCommune(c) {
    const cl = activeCommunes();
    if (cl.indexOf(c.code) !== -1) { toast(c.nom + ' est déjà dans vos communes'); return; }
    if (cl.length >= MAX_COMMUNES) { toast('Maximum ' + MAX_COMMUNES + ' communes'); return; }
    if (communeBusy) return;
    const builtin = c.code === '59343' && window.BAN_STREETS;
    if (!builtin && !S.communes.has(c.code)) {
      if (!navigator.onLine) { toast('Connexion nécessaire pour télécharger la commune'); return; }
      communeBusy = true;
      const prog = $('#commune-progress');
      document.querySelectorAll('[data-act="commune-add"]').forEach((b) => { b.disabled = true; });
      try {
        const rec = await Communes.download(c, (t, f) => { if (prog) prog.textContent = c.nom + ' : ' + t + ' (' + Math.round(f * 100) + ' %)'; });
        await DB.write([{ store: 'communes', value: rec }]);
        S.communes.set(rec.code, rec);
      } catch (e) {
        console.warn(e); communeBusy = false;
        if (prog) prog.textContent = 'Échec du téléchargement : ' + (e.message || 'réessayez avec une meilleure connexion');
        document.querySelectorAll('[data-act="commune-add"]').forEach((b) => { b.disabled = false; });
        return;
      }
      communeBusy = false;
    }
    await setMeta('communes', cl.concat([c.code]));
    rebuildGeo(); await seedStreets(); derive();
    toast(c.nom + ' ajoutée');
    rerender();
  }

  async function removeCommune(code) {
    const n = Array.from(S.addresses.values()).filter((a) => communeOfStreet(S.streets.get(a.streetId)) === code).length;
    const ok = await confirmDialog('Retirer ' + esc(communeName(code)) + ' ?', 'Ses rues ne seront plus affichées.' + (n ? ' Vos ' + n + ' adresses enregistrées sont <b>conservées</b> et réapparaîtront si vous rajoutez la commune.' : ''), 'Retirer', true);
    if (!ok) return;
    await setMeta('communes', activeCommunes().filter((c) => c !== code));
    if (UI.communeFilter === code) UI.communeFilter = 'all';
    rebuildGeo(); derive(); rerender();
  }

  function sectorsCard() {
    const list = sectorList();
    return '<div class="card" data-testid="sectors-card"><h2>Mes secteurs</h2>' +
      '<p class="small muted">Renommez, ajoutez ou supprimez vos secteurs. Ils s’attribuent ensuite sur la page de chaque rue.</p>' +
      '<div class="stack mt">' + list.map((x) =>
        '<div class="sector-row"><input class="input" value="' + esc(x.name) + '" data-change="sector-name" data-id="' + x.id + '" aria-label="Nom du secteur" data-testid="sector-name-input-' + x.id + '">' +
        '<button class="icon-btn" data-act="sector-delete" data-id="' + x.id + '" aria-label="Supprimer le secteur" data-testid="sector-delete-' + x.id + '">' + ICON.trash + '</button></div>').join('') +
      '</div>' +
      '<div class="sector-row mt"><input id="new-sector" class="input" placeholder="Nouveau secteur (ex. : Centre)" data-testid="new-sector-input">' +
      '<button class="btn btn-dark" data-act="sector-add" data-testid="sector-add-button">Ajouter</button></div></div>';
  }

  async function saveSectors(list) { await setMeta('sectors', list); derive(); }

  function backupBanner() {
    if (!S.visits.size && !S.prospects.size) return '';
    const last = S.meta.lastBackup;
    const days = last ? daysSince(last) : null;
    if (last && days < 7) return '';
    const txt = last ? 'Dernière sauvegarde il y a ' + days + ' jours.' : 'Aucune sauvegarde réalisée.';
    return '<div class="banner" data-testid="backup-reminder-banner"><span>' + txt + '<br>Pensez à la sauvegarde hebdomadaire.</span><a class="btn btn-sm btn-dark" href="#/donnees" data-testid="backup-reminder-link">Sauvegarder</a></div>';
  }

  function streetCard(s) {
    const st = D.streetStats.get(s.id);
    const rc = recency(st.last);
    const ds = doneState(s);
    return '<a class="street-card ' + ds.cls + '" href="#/rue/' + encodeURIComponent(s.id) + '" data-testid="street-card-' + slug(s.name) + '">' +
      '<div class="sc-top"><div class="sc-name">' + esc(s.name) + '</div></div>' +
      '<div class="sc-meta">' +
      (secOf(s) ? '<span class="pill pill-sector set">' + esc(secName(s.sector)) + '</span>' : '<span class="pill pill-sector">Sans secteur</span>') +
      (activeCommunes().length > 1 ? '<span class="pill pill-sector">' + esc(communeName(communeOfStreet(s))) + '</span>' : '') +
      (s.custom ? '<span class="pill pill-sector">Ajoutée</span>' : '') +
      '<span class="recency" data-testid="street-done-state">● ' + esc(ds.label) + '</span>' +
      '<span class="small muted" data-testid="street-last-visit">Passage : ' + esc(st.last ? rc.text.toLowerCase() : 'jamais') + '</span></div>' +
      '<div class="sc-counts">' +
      '<div class="sc-count"><b data-testid="street-addresses-count">' + st.addresses + '</b>adresses</div>' +
      '<div class="sc-count"><b data-testid="street-prospects-count">' + st.prospects + '</b>prospects</div>' +
      '<div class="sc-count"><b data-testid="street-flyers-count">' + st.flyers + '</b>flyers BaL</div>' +
      '</div></a>';
  }

  function renderStreetList() {
    const q = norm(UI.search);
    let list = Array.from(S.streets.values()).filter((s) => {
      if (activeCommunes().indexOf(communeOfStreet(s)) === -1) return false;
      if (UI.communeFilter !== 'all' && communeOfStreet(s) !== UI.communeFilter) return false;
      if (UI.sectorFilter === 'none' && secOf(s)) return false;
      if (UI.sectorFilter !== 'all' && UI.sectorFilter !== 'none' && String(secOf(s)) !== UI.sectorFilter) return false;
      if (q && norm(s.name).indexOf(q) === -1) return false;
      return true;
    }).sort(cmpName);
    $('#street-count').textContent = plural(list.length, 'rue', 'rues') + (q ? ' trouvée' + (list.length > 1 ? 's' : '') : '');
    let html = '';
    if (!list.length) {
      html = '<div class="empty" data-testid="street-list-empty"><b>Aucune rue trouvée</b>Vérifiez l’orthographe ou ajoutez la rue manuellement.</div>';
    } else if (UI.group) {
      const groups = sectorIds().concat([null]);
      groups.forEach((g) => {
        const items = list.filter((s) => secOf(s) === g);
        if (!items.length) return;
        html += '<h3 class="group-title">' + (g ? esc(secName(g)) : 'Sans secteur') + ' (' + items.length + ')</h3>' + items.map(streetCard).join('');
      });
    } else {
      html = list.map(streetCard).join('');
    }
    $('#street-list').innerHTML = html;
  }

  function openAddStreet() {
    openSheet(
      '<div class="sheet-head"><div><h2>Ajouter une rue</h2><p>Pour une voie absente de la Base Adresse Nationale.</p></div></div>' +
      '<label class="field"><span>Nom de la rue *</span><input id="ns-name" class="input" autocomplete="off" placeholder="Ex. : Rue des Tilleuls" data-testid="new-street-name-input"></label>' +
      (activeCommunes().length > 1 ? '<label class="field"><span>Commune</span><select id="ns-commune" class="input" data-testid="new-street-commune-select">' + activeCommunes().map((c) => '<option value="' + c + '"' + (UI.communeFilter === c ? ' selected' : '') + '>' + esc(communeName(c)) + '</option>').join('') + '</select></label>' : '') +
      '<label class="field"><span>Secteur (facultatif)</span><select id="ns-sector" class="input" data-testid="new-street-sector-select">' + sectorOptions(UI.sectorFilter) + '</select></label>' +
      '<p id="ns-err" class="err" hidden></p>' +
      '<div class="sheet-actions two"><button class="btn" data-act="close-sheet" data-testid="sheet-cancel-button">Annuler</button><button class="btn btn-primary" data-act="save-street" data-testid="new-street-save-button">Ajouter</button></div>',
      { kind: 'street' });
    setTimeout(() => $('#ns-name') && $('#ns-name').focus(), 50);
  }

  /* ================= Écran : Rue ================= */
  function renderStreet(id) {
    const s = S.streets.get(id);
    if (!s) { $('#view').innerHTML = '<header class="topbar"><a class="back" href="#/">' + ICON.back + 'Rues</a></header><div class="empty"><b>Rue introuvable</b></div>'; return; }
    if (UI.lastStreet !== id) { UI.lastStreet = id; localStorage.setItem('pl.lastStreet', id); UI.streetFilter = 'all'; }
    const st = D.streetStats.get(id);
    const addrs = D.addrByStreet.get(id) || [];
    const counts = { prospect: 0, bal: 0, absent: 0, pi: 0 };
    addrs.forEach((a) => { const k = D.status.get(a.id); if (counts[k] !== undefined) counts[k]++; });
    const tracked = new Set(addrs.map((a) => a.number));
    const ban = BAN.get(id);
    const untracked = ban ? ban.numbers.filter((n) => !tracked.has(n)) : [];
    const rc = recency(st.last);

    const filters = [
      ['all', 'Suivies', addrs.length, ''],
      ['prospect', 'Prospects', counts.prospect, 'st-prospect'],
      ['bal', 'BaL', counts.bal, 'st-bal'],
      ['absent', 'Pas d’info', counts.absent, 'st-absent'],
      ['pi', 'PI', counts.pi, 'st-pi'],
      ['repass', 'À repasser', counts.bal + counts.absent, ''],
      ['none', 'Non visités', untracked.length, 'st-none']
    ];

    let tiles;
    const f = UI.streetFilter;
    if (f === 'none') {
      tiles = untracked.map((n) => tile(id, n, null));
    } else {
      tiles = addrs.filter((a) => {
        const k = D.status.get(a.id);
        if (f === 'all') return true;
        if (f === 'repass') return k === 'bal' || k === 'absent';
        return k === f;
      }).map((a) => tile(id, a.number, a));
    }

    $('#view').innerHTML =
      '<header class="topbar street-head">' +
      '<div class="topbar-row"><a class="back" href="#/" data-testid="street-back-button">' + ICON.back + 'Rues</a>' +
      '<select class="input sector-select" data-change="sector" data-sid="' + esc(id) + '" aria-label="Secteur de la rue" data-testid="street-sector-select">' + sectorOptions(s.sector, 'Secteur : aucun') + '</select></div>' +
      '<h1 data-testid="street-title">' + esc(s.name) + '</h1>' +
      '<p class="sub" data-testid="street-detail-last-visit">Dernier passage : ' + esc(st.last ? fmtDateTime(st.last) : 'jamais') + '</p>' +
      streetDoneBox(s) +
      '<div class="chips" role="group" aria-label="Filtrer les adresses">' +
      filters.map((x) => '<button class="chip' + (f === x[0] ? ' on' : '') + '" data-act="street-filter" data-v="' + x[0] + '" data-testid="street-filter-' + x[0] + '">' + (x[3] ? '<span class="dot ' + x[3] + '"></span>' : '') + x[1] + ' <b>' + x[2] + '</b></button>').join('') +
      '</div></header>' +
      '<div class="kpi-row">' +
      '<div class="kpi-mini"><b data-testid="street-kpi-addresses">' + st.addresses + '</b><span>adresses suivies</span></div>' +
      '<div class="kpi-mini"><b data-testid="street-kpi-prospects">' + st.prospects + '</b><span>prospects</span></div>' +
      '<div class="kpi-mini"><b data-testid="street-kpi-flyers">' + st.flyers + '</b><span>flyers déposés</span></div>' +
      '</div>' +
      (ban ? '<a class="btn btn-sm btn-block mt" href="#/carte/' + encodeURIComponent(id) + '" data-testid="street-map-link">Voir la rue sur la carte</a>' : '') +
      (tiles.length ? '<div class="house-grid" data-testid="house-grid">' + tiles.join('') + '</div>' :
        '<div class="empty" data-testid="house-grid-empty"><b>' + (f === 'all' ? 'Aucune adresse enregistrée' : 'Aucune adresse dans ce filtre') + '</b>' + (f === 'all' ? 'Utilisez les boutons ci-dessous pendant votre tournée.' : '') + '</div>') +
      (s.custom && !addrs.length ? '<button class="btn btn-danger btn-block mt" data-act="delete-street" data-sid="' + esc(id) + '" data-testid="delete-street-button">Supprimer cette rue ajoutée</button>' : '') +
      '<div class="dock"><div class="dock-inner">' +
      '<button class="act act-prospect" data-act="open-prospect" data-sid="' + esc(id) + '" data-testid="action-new-prospect-button"><span class="sym">+</span><span class="lbl">Prospect</span></button>' +
      '<button class="act act-bal" data-act="open-bal" data-sid="' + esc(id) + '" data-testid="action-bal-button"><span class="sym">BaL</span><span class="lbl">Flyer</span></button>' +
      '<button class="act act-result" data-act="open-result" data-sid="' + esc(id) + '" data-testid="action-result-button"><span class="sym">−</span><span class="lbl">Pas d’info</span></button>' +
      '</div></div>';
  }

  function streetDoneBox(s) {
    const ds = doneState(s);
    return '<div class="done-box ' + ds.cls + '" data-testid="street-done-box">' +
      '<label class="done-check"><input type="checkbox" data-change="street-done" data-sid="' + esc(s.id) + '"' + (s.doneAt ? ' checked' : '') + ' data-testid="street-done-checkbox"><span>Rue faite</span></label>' +
      '<span class="done-text" data-testid="street-done-text">' + esc(ds.text) + '</span>' +
      (s.doneAt ? '<button class="btn btn-sm" data-act="street-redone" data-sid="' + esc(s.id) + '" data-testid="street-redone-button">Refaite aujourd’hui</button>' : '') +
      '</div>';
  }

  function tile(sid, number, a) {
    const k = a ? D.status.get(a.id) : 'none';
    const vs = a ? (D.visitsByAddr.get(a.id) || []) : [];
    const last = vs[0];
    const ps = a ? (D.prospectsByAddr.get(a.id) || []) : [];
    const who = ps.length ? (ps[0].nom || ps[0].prenom || '') : '';
    return '<a class="tile st-' + k + '" href="#/adresse/' + encAid(sid + '|' + number) + '" data-testid="house-tile-' + slug(number) + '">' +
      '<span class="tile-num">' + esc(number) + '</span>' +
      '<span class="tile-st">' + esc(STATUS_SHORT[k]) + (vs.length > 1 ? ' · ' + vs.length + ' passages' : '') + '</span>' +
      (who ? '<span class="tile-date">' + esc(who) + '</span>' : '') +
      '<span class="tile-date">' + (last ? esc(fmtShort(last.date)) : '&nbsp;') + '</span></a>';
  }

  /* --------- Sélecteur de numéro --------- */
  function numbersOf(sid) {
    const set = new Set((BAN.get(sid) || { numbers: [] }).numbers);
    (D.addrByStreet.get(sid) || []).forEach((a) => set.add(a.number));
    return Array.from(set).sort(cmpNum);
  }

  function numberPicker(preset) {
    return '<label class="field"><span>Numéro de maison *</span>' +
      '<div class="num-input-row"><input id="num-input" class="input" inputmode="numeric" autocomplete="off" placeholder="N°" value="' + esc(preset || '') + '" data-testid="house-number-input">' +
      '<button type="button" class="btn" data-act="suffix" data-v="b" data-testid="suffix-bis-button">bis</button>' +
      '<button type="button" class="btn" data-act="suffix" data-v="t" data-testid="suffix-ter-button">ter</button></div></label>' +
      '<div id="num-chips" class="num-chips" data-testid="house-number-suggestions"></div>' +
      '<div id="num-warn" class="num-warn"></div><p id="num-err" class="err" hidden>Saisissez le numéro de maison.</p>';
  }

  function updatePicker() {
    const inp = $('#num-input'); if (!inp || !SHEET) return;
    const sid = SHEET.sid;
    const q = inp.value.trim();
    const n = normNum(q);
    const digits = (q.match(/^\d+/) || [''])[0];
    const all = numbersOf(sid);
    const list = (digits ? all.filter((x) => x.indexOf(digits) === 0) : all).slice(0, 80);
    $('#num-chips').innerHTML = list.length ? list.map((x) => {
      const a = S.addresses.get(sid + '|' + x);
      const k = a ? D.status.get(a.id) : null;
      return '<button type="button" class="num-chip' + (k ? ' has-status st-' + k : '') + (x === n ? ' sel' : '') + '" data-act="pick-num" data-v="' + esc(x) + '" data-testid="num-chip-' + slug(x) + '">' + esc(x) + '</button>';
    }).join('') : '<p class="hint" style="grid-column:1/-1">Numéro absent de la Base Adresse Nationale : il sera enregistré tel que saisi.</p>';
    document.querySelectorAll('[data-act="suffix"]').forEach((b) => b.classList.toggle('on', new RegExp(' ' + b.dataset.v + '$').test(n)));
    const a = n ? S.addresses.get(sid + '|' + n) : null;
    let w = '';
    if (a) {
      const k = D.status.get(a.id); const vs = D.visitsByAddr.get(a.id) || [];
      if (k === 'pi') w = '<div class="pi-alert" data-testid="pi-warning">⛔ N° ' + esc(n) + ' : PI, ne plus prospecter</div>';
      else w = '<p class="hint">N° ' + esc(n) + ' déjà suivi · <span class="badge st-' + k + '">' + esc(STATUS_LABEL[k]) + '</span>' + (vs[0] ? ' · ' + esc(fmtDate(vs[0].date)) : '') + '</p>';
    }
    $('#num-warn').innerHTML = w;
    $('#num-err').hidden = true; inp.classList.remove('invalid');
  }

  function readNumber() {
    const inp = $('#num-input');
    const n = normNum(inp.value);
    if (!n) { $('#num-err').hidden = false; inp.classList.add('invalid'); inp.focus(); return null; }
    return n;
  }

  function sheetTitle(t, sid) {
    const s = S.streets.get(sid);
    return '<div class="sheet-head"><div><h2>' + t + '</h2><p>' + esc(s ? s.name : '') + '</p></div><button class="btn btn-ghost btn-sm" data-act="close-sheet" data-testid="sheet-close-button">Fermer</button></div>';
  }

  function openBal(sid, preset) {
    openSheet(sheetTitle('BaL · Dépôt de flyer', sid) + numberPicker(preset) +
      '<p class="hint">Date et heure enregistrées automatiquement. Une personne absente = dépôt BaL.</p>' +
      '<div class="sheet-actions mt"><button class="btn btn-bal btn-block result-btn" data-act="save-bal" data-testid="save-bal-button">Flyer déposé en BaL</button></div>',
      { kind: 'bal', sid });
    updatePicker();
  }

  function openResult(sid, preset) {
    openSheet(sheetTitle('− Pas d’info', sid) + numberPicker(preset) +
      '<p class="hint">Pour les personnes qui ne vendent pas (PI) ou qui n’ont donné aucune information. Date et heure enregistrées automatiquement.</p>' +
      '<div class="sheet-actions two mt">' +
      '<button class="btn btn-pi result-btn" data-act="save-result" data-v="pi" data-testid="save-result-pi-button">PI<small>ne vend pas</small></button>' +
      '<button class="btn btn-absent result-btn" data-act="save-result" data-v="absent" data-testid="save-result-absent-button">Pas d’info<small>aucune information</small></button>' +
      '</div>', { kind: 'result', sid });
    updatePicker();
  }

  const CATS = { prospect: 'Prospect', foyer: 'Informations foyer' };
  const catOf = (p) => (p && p.category === 'foyer' ? 'foyer' : 'prospect');
  /** Passage « Informations foyer » : la catégorie actuelle de la fiche prime sur celle enregistrée au passage */
  function isFoyerVisit(v) {
    if (v.type !== 'prospect') return false;
    const p = v.prospectId ? S.prospects.get(v.prospectId) : null;
    return p ? catOf(p) === 'foyer' : v.category === 'foyer';
  }
  function prospectFields(p) {
    p = p || {};
    const c = catOf(p);
    return '<div class="field"><span class="field-lbl">Catégorie</span><div class="seg" role="radiogroup" data-testid="prospect-category">' +
      '<button type="button" class="seg-btn' + (c === 'prospect' ? ' on' : '') + '" data-act="pf-cat" data-v="prospect" data-testid="prospect-category-prospect">Prospect</button>' +
      '<button type="button" class="seg-btn' + (c === 'foyer' ? ' on' : '') + '" data-act="pf-cat" data-v="foyer" data-testid="prospect-category-foyer">Informations foyer</button>' +
      '</div><input type="hidden" id="pf-cat" value="' + c + '"></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
      '<label class="field"><span>Nom</span><input id="pf-nom" class="input" autocomplete="off" autocapitalize="characters" value="' + esc(p.nom) + '" data-testid="prospect-lastname-input"></label>' +
      '<label class="field"><span>Prénom</span><input id="pf-prenom" class="input" autocomplete="off" autocapitalize="words" value="' + esc(p.prenom) + '" data-testid="prospect-firstname-input"></label></div>' +
      '<label class="field"><span>Téléphone</span><input id="pf-tel" class="input" type="tel" inputmode="tel" autocomplete="off" value="' + esc(p.tel) + '" data-testid="prospect-phone-input"></label>' +
      '<label class="field"><span>Adresse mail</span><input id="pf-email" class="input" type="email" inputmode="email" autocapitalize="off" autocomplete="off" value="' + esc(p.email) + '" data-testid="prospect-email-input"></label>' +
      '<label class="field"><span>Description / informations complémentaires</span><textarea id="pf-desc" class="input" rows="3" data-testid="prospect-description-input">' + esc(p.description) + '</textarea></label>' +
      reminderBlock(p) +
      '<p id="pf-err" class="err" hidden></p>';
  }
  const pad2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  function reminderBlock(p) {
    const r = p.reminderAt ? p.reminderAt.split('T') : ['', '10:00'];
    return '<div class="field reminder" data-testid="reminder-block"><span class="field-lbl">📅 Rappel Google Agenda (facultatif)</span>' +
      '<div class="chips" style="margin:0 0 8px;padding:0">' +
      [['7', '+1 semaine'], ['30', '+1 mois'], ['90', '+3 mois'], ['180', '+6 mois']].map((x) => '<button type="button" class="chip" data-act="rem-quick" data-days="' + x[0] + '" data-testid="reminder-quick-' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div class="rem-row"><input id="pf-rem-date" class="input" type="date" value="' + esc(r[0]) + '" aria-label="Date du rappel" data-testid="reminder-date-input">' +
      '<input id="pf-rem-time" class="input" type="time" value="' + esc(r[1] || '10:00') + '" aria-label="Heure du rappel" data-testid="reminder-time-input"></div>' +
      '<button type="button" class="btn btn-block mt btn-cal" data-act="pf-calendar" data-testid="reminder-calendar-button">Ajouter le rappel dans Google Agenda</button>' +
      '<p class="hint" style="margin-top:6px">Ouvre Google Agenda avec le nom, l’adresse, le téléphone et vos notes déjà remplis.</p></div>';
  }
  /** Lien direct Google Agenda (aucun compte à relier dans l'app) */
  function calendarUrl(f, streetId, number) {
    const st = S.streets.get(streetId);
    const c = S.communes.get(communeOfStreet(st));
    const town = c ? (c.cp ? c.cp + ' ' : '') + c.nom : (communeOfStreet(st) === '59343' ? '59810 Lesquin' : '');
    const [y, m, d] = f.date.split('-').map(Number); const [hh, mm] = (f.time || '10:00').split(':').map(Number);
    const start = new Date(y, m - 1, d, hh, mm), end = new Date(start.getTime() + 30 * 60000);
    const fmt = (x) => x.getFullYear() + pad2(x.getMonth() + 1) + pad2(x.getDate()) + 'T' + pad2(x.getHours()) + pad2(x.getMinutes()) + '00';
    const who = [f.prenom, f.nom].filter(Boolean).join(' ');
    const addr = number + ' ' + (st ? st.name : '') + (town ? ', ' + town : '');
    const details = [CATS[f.category] + (who ? ' : ' + who : ''), 'Adresse : ' + addr, f.tel ? 'Téléphone : ' + f.tel : '', f.email ? 'Mail : ' + f.email : '', f.description ? 'Notes : ' + f.description : '', '— Prospection (Orpi)'].filter(Boolean).join('\n');
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
      '&text=' + encodeURIComponent('Rappel ' + (f.category === 'foyer' ? 'info foyer' : 'prospect') + ' – ' + (who || addr)) +
      '&dates=' + fmt(start) + '/' + fmt(end) + '&ctz=Europe%2FParis' +
      '&details=' + encodeURIComponent(details) + '&location=' + encodeURIComponent(addr);
  }
  function readProspect() {
    const f = { category: $('#pf-cat').value === 'foyer' ? 'foyer' : 'prospect', nom: $('#pf-nom').value.trim(), prenom: $('#pf-prenom').value.trim(), tel: $('#pf-tel').value.trim(), email: $('#pf-email').value.trim(), description: $('#pf-desc').value.trim() };
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) { const e = $('#pf-err'); e.textContent = 'Adresse mail invalide.'; e.hidden = false; return null; }
    const rd = $('#pf-rem-date') ? $('#pf-rem-date').value : '';
    f.reminderAt = rd ? rd + 'T' + ($('#pf-rem-time').value || '10:00') : '';
    return f;
  }

  function openProspect(sid, preset) {
    openSheet(sheetTitle('+ Nouvelle fiche', sid) + numberPicker(preset) + prospectFields() +
      '<p class="hint">Date de création enregistrée automatiquement.</p>' +
      '<div class="sheet-actions mt"><button class="btn btn-prospect btn-block" data-act="save-prospect" data-testid="save-prospect-button">Enregistrer</button></div>',
      { kind: 'prospect', sid });
    updatePicker();
  }

  function openEditProspect(id) {
    const p = S.prospects.get(id); if (!p) return;
    openSheet(sheetTitle('Modifier le prospect · n° ' + esc(p.number), p.streetId) + prospectFields(p) +
      '<p class="hint">Créé le ' + esc(fmtDateTime(p.createdAt)) + (p.updatedAt !== p.createdAt ? ' · modifié le ' + esc(fmtDateTime(p.updatedAt)) : '') + '</p>' +
      '<div class="sheet-actions mt"><button class="btn btn-prospect btn-block" data-act="save-prospect-edit" data-id="' + esc(id) + '" data-testid="save-prospect-edit-button">Enregistrer les modifications</button>' +
      '<button class="btn btn-danger btn-block" data-act="delete-prospect" data-id="' + esc(id) + '" data-testid="delete-prospect-button">Supprimer ce prospect</button></div>',
      { kind: 'edit', sid: p.streetId, number: p.number });
  }

  /* ================= Écran : Fiche adresse ================= */
  function renderAddress(aid) {
    const i = aid.indexOf('|');
    const sid = aid.slice(0, i), number = aid.slice(i + 1);
    const s = S.streets.get(sid);
    if (!s || i < 0) { $('#view').innerHTML = '<header class="topbar"><a class="back" href="#/">' + ICON.back + 'Rues</a></header><div class="empty"><b>Adresse introuvable</b></div>'; return; }
    const a = S.addresses.get(aid);
    const k = a ? D.status.get(aid) : 'none';
    const vs = a ? (D.visitsByAddr.get(aid) || []) : [];
    const ps = a ? (D.prospectsByAddr.get(aid) || []) : [];
    const backHref = '#/rue/' + encodeURIComponent(sid);

    const people = ps.length ? ps.map((p) =>
      '<div class="person" data-testid="prospect-card">' +
      '<span class="cat-tag cat-' + catOf(p) + '" data-testid="prospect-category-tag">' + CATS[catOf(p)] + '</span>' +
      '<div class="card-row"><div class="person-name" data-testid="prospect-name">' + esc([p.prenom, p.nom].filter(Boolean).join(' ') || 'Sans nom') + '</div>' +
      '<button class="icon-btn" data-act="edit-prospect" data-id="' + esc(p.id) + '" aria-label="Modifier" data-testid="edit-prospect-button">' + ICON.edit + '</button></div>' +
      '<dl class="kv mt" style="margin-top:8px">' +
      '<dt>Téléphone</dt><dd>' + (p.tel ? '<a href="tel:' + esc(p.tel.replace(/\s/g, '')) + '" data-testid="prospect-phone-link">' + esc(p.tel) + '</a>' : '—') + '</dd>' +
      '<dt>Mail</dt><dd>' + (p.email ? '<a href="mailto:' + esc(p.email) + '" data-testid="prospect-email-link">' + esc(p.email) + '</a>' : '—') + '</dd>' +
      '<dt>Créé le</dt><dd>' + esc(fmtDateTime(p.createdAt)) + '</dd></dl>' +
      (p.description ? '<div class="person-desc" data-testid="prospect-description">' + esc(p.description) + '</div>' : '') +
      (p.reminderAt ? '<p class="sent-tag" style="color:#4c1d95" data-testid="prospect-reminder">📅 Rappel prévu le ' + esc(fmtDate(p.reminderAt) + ' à ' + p.reminderAt.split('T')[1]) + '</p>' : '') +
      (p.sheetSentAt ? '<p class="sent-tag" data-testid="prospect-sheet-sent">✓ Envoyé vers Google Sheets le ' + esc(fmtDateTime(p.sheetSentAt)) + '</p>' : '') +
      '</div>').join('') : '<p class="muted small">Aucun prospect rencontré à cette adresse.</p>';

    const timeline = vs.length ? '<ul class="timeline" data-testid="visit-history">' + vs.map((v) => {
      let t = TYPES[v.type] || { label: v.type, cls: 'st-none' };
      if (isFoyerVisit(v)) t = { label: 'Informations foyer', cls: t.cls };
      let extra = '';
      if (v.prospectId) { const p = S.prospects.get(v.prospectId); if (p) extra = ' · ' + esc([p.prenom, p.nom].filter(Boolean).join(' ')); }
      return '<li class="' + t.cls + '" data-testid="visit-item"><span class="tl-dot"></span><div class="tl-body"><div class="tl-type">' + esc(t.label) + extra + '</div><div class="tl-date" data-testid="visit-date">' + esc(fmtDateTime(v.date)) + '</div></div>' +
        '<button class="icon-btn" data-act="delete-visit" data-id="' + esc(v.id) + '" aria-label="Supprimer ce passage" data-testid="delete-visit-button">' + ICON.trash + '</button></li>';
    }).join('') + '</ul>' : '<p class="muted small">Aucun passage enregistré.</p>';

    $('#view').innerHTML =
      '<header class="topbar"><div class="topbar-row"><a class="back" href="' + backHref + '" data-testid="address-back-button">' + ICON.back + esc(shortName(s.name)) + '</a></div></header>' +
      '<div class="card st-' + k + '"><div class="card-row"><div><p class="eyebrow">' + esc(s.name) + '</p><div class="big-num" data-testid="address-number">' + esc(number) + '</div></div>' +
      '<span class="badge st-' + k + '" data-testid="address-status">' + esc(STATUS_LABEL[k]) + '</span></div>' +
      '<p class="sub" data-testid="address-last-visit">Dernier passage : ' + (vs[0] ? esc(fmtDateTime(vs[0].date)) : 'aucun') + (vs.length ? ' · ' + plural(vs.length, 'passage', 'passages') : '') + '</p></div>' +
      (a && a.piLocked ? '<div class="pi-alert" data-testid="address-pi-alert"><span>⛔ Ne plus prospecter</span><button class="btn btn-sm btn-danger" data-act="unlock-pi" data-aid="' + esc(aid) + '" data-testid="unlock-pi-button">Retirer le PI</button></div>' : '') +
      '<div class="card"><h2>Enregistrer un passage</h2><div class="quick">' +
      '<button class="btn btn-bal" data-act="quick" data-v="bal" data-aid="' + esc(aid) + '" data-testid="quick-bal-button">BaL</button>' +
      '<button class="btn btn-absent" data-act="quick" data-v="absent" data-aid="' + esc(aid) + '" data-testid="quick-absent-button">Pas d’info</button>' +
      '<button class="btn btn-pi" data-act="quick" data-v="pi" data-aid="' + esc(aid) + '" data-testid="quick-pi-button">PI</button></div>' +
      '<button class="btn btn-prospect btn-block mt" data-act="open-prospect" data-sid="' + esc(sid) + '" data-num="' + esc(number) + '" data-testid="address-add-prospect-button">+ Ajouter un prospect à cette adresse</button></div>' +
      (posOf(sid, number) ? '<a class="btn btn-sm btn-block mt" href="#/carte/' + encodeURIComponent(sid) + '" data-testid="address-map-link">Voir sur la carte</a>' : '') +
      '<div class="card"><h2>Prospects & coordonnées</h2>' + people + '</div>' +
      '<div class="card"><h2>Historique des passages</h2>' + timeline + '</div>' +
      (a ? '<button class="btn btn-danger btn-block mt" data-act="delete-address" data-aid="' + esc(aid) + '" data-testid="delete-address-button">Supprimer toute la fiche de ce numéro</button>' : '');
  }

  /* ================= Écran : Statistiques ================= */
  function pie(id, title, items, centerLabel) {
    const total = items.reduce((t, x) => t + x.value, 0);
    let acc = 0;
    const stops = total ? items.filter((x) => x.value > 0).map((x) => { const from = acc; acc += x.value / total * 360; return x.color + ' ' + from.toFixed(2) + 'deg ' + acc.toFixed(2) + 'deg'; }).join(', ') : '#e2e8f0 0deg 360deg';
    return '<div class="card" data-testid="pie-' + id + '"><h2>' + esc(title) + '</h2><div class="pie-wrap mt">' +
      '<div class="pie" style="background: conic-gradient(' + stops + ')" role="img" aria-label="' + esc(title) + '"><div class="pie-center">' + total + '<small>' + esc(centerLabel) + '</small></div></div>' +
      '<ul class="legend">' + items.map((x) => '<li data-testid="pie-' + id + '-' + x.key + '"><span class="sw" style="background:' + x.color + '"></span>' + esc(x.label) +
        '<span class="lv">' + x.value + '<span class="lp">' + (total ? Math.round(x.value / total * 100) : 0) + ' %</span></span></li>').join('') + '</ul>' +
      '</div></div>';
  }

  function computeStats() {
    const streetsDone = new Set();
    const statusCount = { prospect: 0, foyer: 0, bal: 0, pi: 0, absent: 0, none: 0 };
    const sectorCount = { none: 0 }; sectorIds().forEach((i) => { sectorCount[i] = 0; });
    S.addresses.forEach((a) => {
      const vs = D.visitsByAddr.get(a.id) || [];
      if (vs.length) streetsDone.add(a.streetId);
      let k = D.status.get(a.id);
      if (k === 'prospect') { const ps = D.prospectsByAddr.get(a.id) || []; if (ps.length && ps.every((p) => catOf(p) === 'foyer')) k = 'foyer'; }
      statusCount[k]++;
      const s = S.streets.get(a.streetId);
      sectorCount[secOf(s) || 'none']++;
    });
    const visitCount = { prospect: 0, foyer: 0, bal: 0, pi: 0, absent: 0 };
    S.visits.forEach((v) => { const k = isFoyerVisit(v) ? 'foyer' : v.type; if (visitCount[k] !== undefined) visitCount[k]++; });
    let foyers = 0; S.prospects.forEach((p) => { if (p.category === 'foyer') foyers++; });
    return { foyers, streets: streetsDone.size, addresses: S.addresses.size, prospects: S.prospects.size - foyers, flyers: visitCount.bal, visits: S.visits.size, statusCount, sectorCount, visitCount };
  }

  function renderStats() {
    const st = computeStats();
    const C = { prospect: '#15803d', bal: '#0369a1', pi: '#b91c1c', absent: '#d97706', none: '#94a3b8' };
    const SC = ['#c23a18', '#2563eb', '#16a34a', '#0891b2', '#7c3aed', '#db2777', '#65a30d'];
    const statusItems = [
      { key: 'prospect', label: 'Prospects rencontrés', value: st.statusCount.prospect, color: C.prospect },
      { key: 'foyer', label: 'Infos foyer', value: st.statusCount.foyer, color: '#7c3aed' },
      { key: 'bal', label: 'BaL', value: st.statusCount.bal, color: C.bal },
      { key: 'pi', label: 'PI', value: st.statusCount.pi, color: C.pi },
      { key: 'absent', label: 'Pas d’info', value: st.statusCount.absent, color: C.absent }
    ];
    if (st.statusCount.none) statusItems.push({ key: 'none', label: 'Sans statut', value: st.statusCount.none, color: C.none });
    const sectorItems = sectorList().map((x, i) => ({ key: 's' + x.id, label: x.name, value: st.sectorCount[x.id], color: SC[i % SC.length] }));
    if (st.sectorCount.none) sectorItems.push({ key: 'none', label: 'Sans secteur', value: st.sectorCount.none, color: C.none });
    const visitItems = [
      { key: 'prospect', label: 'Prospects (+)', value: st.visitCount.prospect, color: C.prospect },
      { key: 'foyer', label: 'Infos foyer (+)', value: st.visitCount.foyer, color: '#7c3aed' },
      { key: 'bal', label: 'Dépôts BaL', value: st.visitCount.bal, color: C.bal },
      { key: 'pi', label: 'PI', value: st.visitCount.pi, color: C.pi },
      { key: 'absent', label: 'Pas d’info', value: st.visitCount.absent, color: C.absent }
    ];
    $('#view').innerHTML =
      '<header class="topbar"><p class="eyebrow">Calculées depuis les données de l’iPhone</p><h1>Statistiques</h1></header>' +
      '<div class="kpis">' +
      '<div class="kpi accent"><b data-testid="kpi-streets">' + st.streets + '</b><span>rues prospectées</span></div>' +
      '<div class="kpi"><b data-testid="kpi-addresses">' + st.addresses + '</b><span>adresses suivies (uniques)</span></div>' +
      '<div class="kpi"><b data-testid="kpi-prospects">' + st.prospects + '</b><span>prospects rencontrés' + (st.foyers ? ' (+ ' + st.foyers + ' infos foyer)' : '') + '</span></div>' +
      '<div class="kpi"><b data-testid="kpi-flyers">' + st.flyers + '</b><span>flyers déposés</span></div>' +
      '</div>' +
      pie('status', 'Répartition des statuts', statusItems, 'adresses') +
      '<p class="note">Statut actuel de chaque adresse unique (une adresse n’est comptée qu’une fois).</p>' +
      pie('sector', 'Répartition par secteur', sectorItems, 'adresses') +
      pie('visits', 'Répartition des passages', visitItems, 'passages') +
      '<p class="note" data-testid="stats-visits-note">' + plural(st.visits, 'passage enregistré', 'passages enregistrés') + ' au total, pour ' + plural(st.addresses, 'adresse unique', 'adresses uniques') + '.</p>';
  }

  /* ================= Écran : Mes données ================= */
  function renderData() {
    const last = S.meta.lastBackup;
    const days = last ? daysSince(last) : null;
    const status = !last ? '<div class="banner" data-testid="backup-status">Aucune sauvegarde JSON réalisée pour le moment.</div>' :
      '<div class="banner ' + (days < 7 ? 'ok' : '') + '" data-testid="backup-status">Dernière sauvegarde : ' + esc(fmtDateTime(last)) + (days >= 7 ? '<br>Plus de 7 jours : pensez à sauvegarder.' : '') + '</div>';
    const online = navigator.serviceWorker && navigator.serviceWorker.controller;
    $('#view').innerHTML =
      '<header class="topbar"><p class="eyebrow">Stockage local uniquement</p><h1>Réglages & données</h1></header>' +
      status + communePicker() + sectorsCard() +
      '<div class="card"><h2>Sauvegarde</h2><div class="stack">' +
      '<button class="btn btn-primary btn-block btn-row" data-act="export-json" data-testid="export-json-button">' + ICON.down + '<span>Exporter une sauvegarde complète<small>Fichier JSON - à garder dans Fichiers / iCloud Drive</small></span></button>' +
      '<button class="btn btn-block btn-row" data-act="import-json" data-testid="import-json-button">' + ICON.up + '<span>Restaurer une sauvegarde<small>Remplace les données actuelles (confirmation demandée)</small></span></button>' +
      '</div></div>' +
      sheetsCard() +
      '<div class="card"><h2>Export Excel</h2><div class="stack">' +
      '<button class="btn btn-block btn-row" data-act="export-csv-addr" data-testid="export-csv-addresses-button">' + ICON.sheet + '<span>Adresses et prospects (CSV)<small>Une ligne par adresse, statut et coordonnées</small></span></button>' +
      '<button class="btn btn-block btn-row" data-act="export-csv-visits" data-testid="export-csv-visits-button">' + ICON.sheet + '<span>Historique des passages (CSV)<small>Une ligne par passage daté</small></span></button>' +
      '</div></div>' +
      '<div class="card"><h2>Contenu de l’iPhone</h2><dl class="kv">' +
      '<dt>Rues</dt><dd data-testid="data-count-streets">' + S.streets.size + '</dd>' +
      '<dt>Adresses</dt><dd data-testid="data-count-addresses">' + S.addresses.size + '</dd>' +
      '<dt>Prospects</dt><dd data-testid="data-count-prospects">' + S.prospects.size + '</dd>' +
      '<dt>Passages</dt><dd data-testid="data-count-visits">' + S.visits.size + '</dd>' +
      '<dt>Hors connexion</dt><dd data-testid="offline-status">' + (online ? '✅ Prête' : 'Ouvrez l’app une fois connectée') + '</dd>' +
      '<dt>Stockage</dt><dd id="persist-status" data-testid="persist-status">…</dd>' +
      '<dt>Version</dt><dd>' + APP_VERSION + '</dd></dl></div>' +
      '<div class="card"><h2>Zone sensible</h2><p class="small muted">Rien n’est jamais supprimé automatiquement.</p>' +
      '<button class="btn btn-danger btn-block mt" data-act="wipe" data-testid="wipe-data-button">Effacer toutes les données de prospection</button></div>' +
      '<p class="footer-note">Aucune donnée n’est envoyée sur Internet. Prospection Lesquin v' + APP_VERSION + '</p>';
    if (navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then((p) => { const el = $('#persist-status'); if (el) el.textContent = p ? 'Persistant' : 'Standard (gardez l’app sur l’écran d’accueil)'; });
    } else { const el = $('#persist-status'); if (el) el.textContent = 'Standard'; }
  }

  function backupPayload() {
    return {
      app: 'prospection-lesquin', format: 1, version: APP_VERSION, exportedAt: new Date().toISOString(),
      streets: Array.from(S.streets.values()), addresses: Array.from(S.addresses.values()),
      prospects: Array.from(S.prospects.values()), visits: Array.from(S.visits.values()),
      communes: Array.from(S.communes.values()),
      settings: { sheetsUrl: S.meta.sheetsUrl || '', sectors: sectorList(), sectorSeq: S.meta.sectorSeq || 0, communes: activeCommunes() }
    };
  }
  const stamp = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + 'h' + p(d.getMinutes()); };

  async function exportJSON() {
    const ok = await saveFile('prospection-lesquin_' + stamp() + '.json', 'application/json', JSON.stringify(backupPayload(), null, 1));
    if (ok) { await setMeta('lastBackup', new Date().toISOString()); toast('Sauvegarde exportée'); rerender(); }
  }

  const csvCell = (v) => { const s = String(v == null ? '' : v); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = (rows) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
  const sectorName = (s) => (secOf(s) ? secName(s.sector) : '');

  async function exportCsvAddresses() {
    const rows = [['Rue', 'Secteur', 'Numéro', 'Statut actuel', 'Dernier passage', 'Nombre de passages', 'Flyers déposés', 'Catégorie', 'Nom', 'Prénom', 'Téléphone', 'Mail', 'Description', 'Fiche créée le', 'Rue faite le', 'Historique']];
    const addrs = Array.from(S.addresses.values()).sort((x, y) => {
      const a = S.streets.get(x.streetId), b = S.streets.get(y.streetId);
      return (a ? a.name : '').localeCompare(b ? b.name : '', 'fr') || cmpNum(x.number, y.number);
    });
    addrs.forEach((a) => {
      const s = S.streets.get(a.streetId);
      const vs = D.visitsByAddr.get(a.id) || [];
      const hist = vs.slice().reverse().map((v) => fmtDateTime(v.date) + ' ' + (TYPES[v.type] ? TYPES[v.type].short : v.type)).join(' | ');
      const base = [s ? s.name : a.streetId, sectorName(s), a.number, STATUS_LABEL[D.status.get(a.id)], vs[0] ? fmtDateTime(vs[0].date) : '', vs.length, vs.filter((v) => v.type === 'bal').length];
      const ps = D.prospectsByAddr.get(a.id) || [];
      const done = s && s.doneAt ? fmtDate(s.doneAt) : '';
      if (!ps.length) rows.push(base.concat(['', '', '', '', '', '', '', done, hist]));
      ps.forEach((p) => rows.push(base.concat([CATS[catOf(p)], p.nom, p.prenom, p.tel, p.email, p.description, fmtDateTime(p.createdAt), done, hist])));
    });
    if (await saveFile('prospection-lesquin_adresses_' + stamp() + '.csv', 'text/csv', csv(rows))) toast('Export CSV des adresses prêt');
  }

  async function exportCsvVisits() {
    const rows = [['Date', 'Heure', 'Rue', 'Secteur', 'Numéro', 'Action', 'Prospect']];
    Array.from(S.visits.values()).sort((a, b) => a.date.localeCompare(b.date)).forEach((v) => {
      const s = S.streets.get(v.streetId);
      const p = v.prospectId ? S.prospects.get(v.prospectId) : null;
      rows.push([fmtDate(v.date), fmtTime(v.date), s ? s.name : v.streetId, sectorName(s), v.number, TYPES[v.type] ? TYPES[v.type].label : v.type, p ? [p.prenom, p.nom].filter(Boolean).join(' ') : '']);
    });
    if (await saveFile('prospection-lesquin_passages_' + stamp() + '.csv', 'text/csv', csv(rows))) toast('Export CSV des passages prêt');
  }

  function validBackup(d) {
    return d && d.app === 'prospection-lesquin' && ['streets', 'addresses', 'prospects', 'visits'].every((k) => Array.isArray(d[k])) &&
      d.addresses.every((a) => a && a.id && a.streetId && a.number != null) &&
      d.visits.every((v) => v && v.id && v.addressId && v.type && v.date) &&
      d.prospects.every((p) => p && p.id && p.addressId) && d.streets.every((s) => s && s.id && s.name);
  }

  async function restoreFromFile(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { toast('Fichier illisible : ce n’est pas un JSON valide'); return; }
    if (!validBackup(data)) { toast('Ce fichier n’est pas une sauvegarde Prospection Lesquin'); return; }
    const ok = await confirmDialog('Restaurer cette sauvegarde ?',
      'Sauvegarde du <b>' + esc(data.exportedAt ? fmtDateTime(data.exportedAt) : 'date inconnue') + '</b> : ' + data.addresses.length + ' adresses, ' + data.prospects.length + ' prospects, ' + data.visits.length + ' passages.<br><br>Les données actuelles de l’iPhone (' + S.addresses.size + ' adresses, ' + S.visits.size + ' passages) seront <b>remplacées</b>. Pensez à exporter une sauvegarde avant si nécessaire.',
      'Restaurer', true);
    if (!ok) return;
    await DB.replaceAll({ streets: data.streets, addresses: data.addresses, prospects: data.prospects, visits: data.visits });
    if (Array.isArray(data.communes) && data.communes.length) await DB.write(data.communes.filter((c) => c && c.code && Array.isArray(c.streets)).map((c) => ({ store: 'communes', value: c })));
    if (data.settings && Array.isArray(data.settings.sectors)) { await setMeta('sectors', data.settings.sectors); await setMeta('sectorSeq', data.settings.sectorSeq || 0); }
    else if (data.streets.some((st) => st.sector)) { await setMeta('sectors', LESQUIN_SECTORS); await setMeta('sectorSeq', LESQUIN_SECTORS.length); } // sauvegarde v1 : 7 secteurs Lesquin
    if (data.settings && Array.isArray(data.settings.communes) && data.settings.communes.length) await setMeta('communes', data.settings.communes.slice(0, MAX_COMMUNES));
    else {
      // Sauvegarde ancienne : on réactive les communes de ses rues (Lesquin pour une sauvegarde v1)
      const used = new Set(data.streets.filter((st) => !st.custom).map((st) => st.commune || String(st.id).split('_')[0]));
      if (!used.size) used.add('59343');
      const merged = Array.from(used).concat(activeCommunes().filter((c) => !used.has(c))).slice(0, MAX_COMMUNES);
      await setMeta('communes', merged);
    }
    await setMeta('lastRestore', new Date().toISOString());
    if (data.settings && data.settings.sheetsUrl && !S.meta.sheetsUrl) await setMeta('sheetsUrl', data.settings.sheetsUrl);
    await load();
    toast('Sauvegarde restaurée');
    rerender();
  }

  async function wipe() {
    const ok1 = await confirmDialog('Effacer toutes les données ?', 'Toutes les adresses, prospects, passages, secteurs attribués et rues ajoutées seront définitivement supprimés de cet iPhone.', 'Continuer', true);
    if (!ok1) return;
    const ok2 = await confirmDialog('Dernière confirmation', 'Cette action est <b>irréversible</b>. Avez-vous exporté une sauvegarde JSON ?', 'Tout effacer', true);
    if (!ok2) return;
    await DB.replaceAll({ streets: [], addresses: [], prospects: [], visits: [] });
    await load();
    toast('Données effacées');
    rerender();
  }

  /* ================= Écran : Carte ================= */
  let MAP = null, LAYERS = null, ME = null, RENDERER = null, LAYERS_DOT_RENDERER = null;
  const MAP_COLORS = { prospect: '#15803d', bal: '#0369a1', absent: '#d97706', pi: '#b91c1c', none: '#94a3b8' };
  const REC_COLORS = { 'rec-fresh': '#16a34a', 'rec-recent': '#f59e0b', 'rec-old': '#dc2626', 'rec-never': '#64748b' };
  const LESQUIN_CENTER = [50.5885, 3.1135];
  function allPoints() { const pts = []; BAN.forEach((b) => Object.values(b.pos).forEach((p) => pts.push(p))); return pts; }

  function destroyMap() { if (MAP) { MAP.remove(); MAP = null; LAYERS = null; ME = null; RENDERER = null; window.__prospectionMap = null; } }

  function renderMap(sid) {
    const s = sid ? S.streets.get(sid) : null;
    const filters = [['all', 'Tout', ''], ['prospect', 'Prospects', 'st-prospect'], ['bal', 'BaL', 'st-bal'], ['absent', 'Pas d’info', 'st-absent'], ['pi', 'PI', 'st-pi'], ['none', 'Non visités', 'st-none']];
    $('#view').innerHTML =
      '<header class="topbar"><div class="map-tools">' +
      (s ? '<a class="back" href="#/rue/' + encodeURIComponent(sid) + '" data-testid="map-back-button">' + ICON.back + esc(shortName(s.name)) + '</a>' : '<div><p class="eyebrow">' + esc(activeCommunes().map(communeName).join(' · ')) + '</p><h1>Carte des passages</h1></div>') +
      '<button class="btn btn-sm btn-dark" data-act="map-locate" data-testid="map-locate-button">◎ Ma position</button></div>' +
      '<div class="map-legend" data-testid="map-legend"><span class="ml-title">Rues faites :</span>' +
      '<span><i style="background:#16a34a"></i>retour possible (8 mois +)</span>' +
      '<span><i style="background:#f59e0b"></i>attendre (4–8 mois)</span>' +
      '<span><i style="background:#dc2626"></i>&lt; 4 mois</span>' +
      '<span><i style="background:#64748b"></i>pas faite</span></div>' +
      '<div class="chips" role="group" aria-label="Filtrer les maisons">' +
      filters.map((f) => '<button class="chip' + (UI.mapFilter === f[0] ? ' on' : '') + '" data-act="map-filter" data-v="' + f[0] + '" data-testid="map-filter-' + f[0] + '">' + (f[2] ? '<span class="dot ' + f[2] + '"></span>' : '') + f[1] + '</button>').join('') +
      '</div></header>' +
      '<div id="map" class="map" data-testid="passages-map"></div>' +
      '<p class="note" id="map-note" data-testid="map-note"></p>';
    if (!window.L) {
      $('#map').innerHTML = '<div class="empty" data-testid="map-unavailable"><b>Carte indisponible</b>Le fichier leaflet.js est absent : vérifiez qu’il a bien été envoyé avec les autres fichiers.</div>';
      return;
    }
    MAP = L.map('map', { preferCanvas: true, zoomControl: true, minZoom: 13, maxZoom: 19 }).setView(LESQUIN_CENTER, 15);
    window.__prospectionMap = MAP; // utile pour les tests automatisés
    RENDERER = L.canvas({ tolerance: 10 });
    // Les maisons sont dessinées dans un calque au-dessus des rues : elles restent toujours visibles
    MAP.createPane('maisons').style.zIndex = 450;
    LAYERS_DOT_RENDERER = L.canvas({ pane: 'maisons', tolerance: 6 });
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, crossOrigin: true, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(MAP);
    let tileErrors = 0;
    tiles.on('tileerror', () => { tileErrors++; if (tileErrors === 2) mapNote(); });
    LAYERS = { base: L.layerGroup().addTo(MAP), streets: L.layerGroup().addTo(MAP), dots: L.layerGroup().addTo(MAP) };
    LAYERS.tileErrors = () => tileErrors;
    GEO.base.forEach((b) => L.polyline(b[1], { color: '#94a3b8', weight: b[0] ? 4 : 2.5, opacity: 0.55, interactive: false, renderer: RENDERER }).addTo(LAYERS.base));
    // Leaflet bloque la propagation des clics dans les bulles : on relie les boutons directement
    MAP.on('popupopen', (e) => {
      e.popup.getElement().querySelectorAll('button[data-act]').forEach((el) => el.addEventListener('click', (ev) => {
        ev.preventDefault();
        if (el.disabled) return;
        el.disabled = true;
        Promise.resolve(ACTIONS[el.dataset.act](el, ev)).catch((err) => { console.error(err); toast('Erreur : enregistrement impossible'); });
      }));
    });
    MAP.on('zoomend', drawMarkers);
    drawStreets(sid);
    drawMarkers();
    const fit = () => {
      if (!MAP) return;
      MAP.invalidateSize();
      if (s) {
        const g = GEO.streets[sid];
        const b = BAN.get(sid);
        const pts = (g ? [].concat.apply([], g) : []).concat(b ? Object.values(b.pos) : []);
        if (pts.length) MAP.fitBounds(L.latLngBounds(pts), { padding: [24, 24], maxZoom: 18 });
      } else if (!UI.mapFitted) {
        const pts = allPoints();
        if (pts.length) MAP.fitBounds(L.latLngBounds(pts), { padding: [10, 10], maxZoom: 16 });
      }
    };
    fit(); setTimeout(fit, 80);
  }

  function mapNote(extra) {
    const note = $('#map-note'); if (!note || !MAP) return;
    const off = LAYERS && LAYERS.tileErrors && LAYERS.tileErrors() >= 2;
    note.textContent = (extra ? extra + ' ' : '') + (off
      ? 'Plan détaillé indisponible ici (pas de connexion ou zone jamais consultée) : le tracé des rues reste affiché.'
      : 'Rues colorées selon la date où vous les avez cochées « faites ». Les zones du plan déjà consultées restent disponibles hors connexion.') +
      (MAP.getZoom() < 17 ? ' Zoomez pour voir tous les numéros.' : '');
  }

  function streetPopup(sid) {
    const s = S.streets.get(sid); const st = D.streetStats.get(sid); const ds = doneState(s);
    return '<div data-testid="map-street-popup"><div class="pop-num" style="font-size:17px">' + esc(s.name) + '</div>' +
      '<p class="small" style="margin:4px 0"><b style="color:' + ds.color + '">● ' + esc(ds.text) + '</b></p>' +
      '<p class="small">Dernier passage : ' + esc(st.last ? fmtDateTime(st.last) : 'jamais') + '</p>' +
      '<p class="small muted">' + plural(st.addresses, 'adresse', 'adresses') + ' · ' + plural(st.prospects, 'prospect', 'prospects') + ' · ' + plural(st.flyers, 'flyer', 'flyers') + '</p>' +
      '<div class="pop-actions"><button class="btn btn-dark" data-act="map-zoom-street" data-sid="' + esc(sid) + '" data-testid="map-street-zoom-button">Zoomer</button>' +
      '<a class="btn btn-prospect" href="#/rue/' + encodeURIComponent(sid) + '" data-testid="map-street-open-button">Ouvrir</a></div></div>';
  }

  function drawStreets(selected) {
    if (!MAP || !LAYERS) return;
    LAYERS.streets.clearLayers();
    S.streets.forEach((s) => {
      const g = GEO.streets[s.id]; if (!g || !BAN.has(s.id)) return;
      const ds = doneState(s);
      if (selected === s.id) L.polyline(g, { color: '#1e242b', weight: 13, opacity: 0.85, interactive: false, renderer: RENDERER }).addTo(LAYERS.streets);
      L.polyline(g, { color: ds.color, weight: s.doneAt ? 7 : 5, opacity: s.doneAt ? 0.95 : 0.75, lineCap: 'round', renderer: RENDERER })
        .bindPopup(() => streetPopup(s.id), { maxWidth: 260 }).addTo(LAYERS.streets);
    });
  }

  function popupHtml(sid, number, a, k) {
    const s = S.streets.get(sid);
    const vs = a ? (D.visitsByAddr.get(a.id) || []) : [];
    const ps = a ? (D.prospectsByAddr.get(a.id) || []) : [];
    const aid = sid + '|' + number;
    const who = ps.map((p) => [p.prenom, p.nom].filter(Boolean).join(' ')).filter(Boolean).join(', ');
    return '<div data-testid="map-popup"><div class="pop-num">' + esc(number) + '</div><div class="pop-street">' + esc(s ? s.name : '') + '</div>' +
      '<span class="badge st-' + k + '">' + esc(STATUS_LABEL[k]) + '</span>' +
      (vs[0] ? '<p class="small" style="margin-top:6px">Dernier passage : ' + esc(fmtDateTime(vs[0].date)) + '</p>' : '') +
      (who ? '<p class="small"><b>' + esc(who) + '</b></p>' : '') +
      '<div class="pop-actions">' +
      (k === 'pi' ? '' : '<button class="btn btn-bal" data-act="map-quick" data-v="bal" data-aid="' + esc(aid) + '" data-testid="map-popup-bal-button">BaL</button><button class="btn btn-absent" data-act="map-quick" data-v="absent" data-aid="' + esc(aid) + '" data-testid="map-popup-absent-button">Pas d’info</button>') +
      '<a class="btn btn-block btn-outline" href="#/adresse/' + encAid(aid) + '" data-testid="map-popup-open-button">Ouvrir la fiche</a></div></div>';
  }

  function drawMarkers() {
    if (!MAP || !LAYERS) return;
    LAYERS.dots.clearLayers();
    const f = UI.mapFilter, z = MAP.getZoom();
    const showUntracked = z >= 17 && (f === 'all' || f === 'none');
    let shown = 0;
    const add = (sid, number, a, k) => {
      const p = estPos(sid, number); if (!p) return;
      if (f !== 'all' && f !== k) return;
      const tracked = k !== 'none';
      L.circleMarker(p, {
        radius: tracked ? (z >= 17 ? 10 : 8) : 5, color: tracked ? '#ffffff' : '#475569', weight: tracked ? 2.5 : 1,
        fillColor: MAP_COLORS[k], fillOpacity: tracked ? 1 : 0.5, renderer: LAYERS_DOT_RENDERER
      }).bindPopup(() => popupHtml(sid, number, a, k), { maxWidth: 260 }).addTo(LAYERS.dots);
      shown++;
    };
    if (showUntracked || f === 'none') {
      if (f === 'none' && z < 17) { /* trop de points : on attend le zoom */ }
      else BAN.forEach((b) => b.numbers.forEach((n) => { if (!S.addresses.has(b.id + '|' + n)) add(b.id, n, null, 'none'); }));
    }
    S.addresses.forEach((a) => add(a.streetId, a.number, a, D.status.get(a.id)));
    mapNote(shown + ' maison' + (shown > 1 ? 's' : '') + ' affichée' + (shown > 1 ? 's' : '') + '.');
  }

  function locateMe() {
    if (!MAP) return;
    if (!navigator.geolocation) { toast('Géolocalisation indisponible'); return; }
    toast('Recherche de votre position…');
    navigator.geolocation.getCurrentPosition((pos) => {
      if (!MAP) return;
      const ll = [pos.coords.latitude, pos.coords.longitude];
      if (ME) ME.remove();
      ME = L.circleMarker(ll, { radius: 10, color: '#ffffff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(MAP);
      MAP.setView(ll, Math.max(MAP.getZoom(), 17));
    }, () => toast('Position refusée : autorisez la localisation dans Réglages > Safari'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }

  /* ================= Écran : Prospects & adresses ================= */
  function renderProspects() {
    const nP = S.prospects.size, nA = S.addresses.size;
    const filters = [['all', 'Tous', ''], ['prospect', 'Prospects', 'st-prospect'], ['bal', 'BaL', 'st-bal'], ['absent', 'Pas d’info', 'st-absent'], ['pi', 'PI', 'st-pi']];
    $('#view').innerHTML =
      '<header class="topbar"><p class="eyebrow">Toute la prospection</p><h1>Prospects & adresses</h1>' +
      '<div class="seg mt" role="tablist">' +
      '<button class="seg-btn' + (UI.plTab === 'prospects' ? ' on' : '') + '" data-act="pl-tab" data-v="prospects" data-testid="pl-tab-prospects">Prospects <b>' + nP + '</b></button>' +
      '<button class="seg-btn' + (UI.plTab === 'addresses' ? ' on' : '') + '" data-act="pl-tab" data-v="addresses" data-testid="pl-tab-addresses">Adresses <b>' + nA + '</b></button></div>' +
      '<div class="search">' + ICON.search + '<input id="pl-search" class="input" type="search" placeholder="Nom, téléphone, rue, numéro…" autocomplete="off" autocorrect="off" spellcheck="false" value="' + esc(UI.plSearch) + '" data-testid="pl-search-input"></div>' +
      '<div class="chips" role="group" aria-label="Filtrer par statut">' +
      filters.map((f) => '<button class="chip' + (UI.plFilter === f[0] ? ' on' : '') + '" data-act="pl-filter" data-v="' + f[0] + '" data-testid="pl-filter-' + f[0] + '">' + (f[2] ? '<span class="dot ' + f[2] + '"></span>' : '') + f[1] + '</button>').join('') +
      '</div>' +
      '<div class="pl-tools">' +
      (UI.plTab === 'prospects' ? '<div class="chips" style="margin:0;padding:0;flex:1" role="group" aria-label="Catégorie">' +
        [['all', 'Toutes'], ['prospect', 'Prospects'], ['foyer', 'Infos foyer']].map((c) => '<button class="chip' + (UI.plCat === c[0] ? ' on' : '') + '" data-act="pl-cat" data-v="' + c[0] + '" data-testid="pl-cat-' + c[0] + '">' + c[1] + '</button>').join('') + '</div>' : '<div style="flex:1"></div>') +
      '<select id="pl-sort" class="input sort-select" aria-label="Trier" data-testid="pl-sort-select">' +
      '<option value="recent"' + (UI.plSort === 'recent' ? ' selected' : '') + '>+ récent</option>' +
      '<option value="alpha"' + (UI.plSort === 'alpha' ? ' selected' : '') + '>A → Z</option></select></div>' +
      '</header>' +
      '<p class="sub mt" id="pl-count" data-testid="pl-count"></p><div id="pl-list" class="list" data-testid="pl-list"></div>';
    renderProspectList();
  }

  function renderProspectList() {
    const q = norm(UI.plSearch), f = UI.plFilter;
    const streetName = (sid) => { const s = S.streets.get(sid); return s ? s.name : ''; };
    let html = '', n = 0;
    if (UI.plTab === 'prospects') {
      const list = Array.from(S.prospects.values()).filter((p) => {
        const k = D.status.get(p.addressId) || 'none';
        if (f !== 'all' && k !== f) return false;
        if (UI.plCat !== 'all' && catOf(p) !== UI.plCat) return false;
        if (q && norm([p.nom, p.prenom, p.tel, p.email, p.description, p.number, streetName(p.streetId)].join(' ')).indexOf(q) === -1 && (p.tel || '').replace(/\s/g, '').indexOf(UI.plSearch.replace(/\s/g, '')) === -1) return false;
        return true;
      });
      const personKey = (p) => norm((p.nom || '') + ' ' + (p.prenom || '')) || '~' + norm(streetName(p.streetId));
      list.sort(UI.plSort === 'alpha'
        ? (a, b) => personKey(a).localeCompare(personKey(b), 'fr') || cmpNum(a.number, b.number)
        : (a, b) => b.createdAt.localeCompare(a.createdAt));
      n = list.length;
      html = list.map((p) => {
        const k = D.status.get(p.addressId) || 'none';
        return '<a class="row-card" href="#/adresse/' + encAid(p.addressId) + '" data-testid="pl-prospect-row">' +
          '<span class="cat-tag cat-' + catOf(p) + '">' + CATS[catOf(p)] + '</span>' +
          '<div class="card-row"><span class="rc-title">' + esc([p.nom, p.prenom].filter(Boolean).join(' ') || 'Sans nom') + '</span><span class="badge st-' + k + '">' + esc(STATUS_SHORT[k]) + '</span></div>' +
          '<div class="rc-sub">' + esc(p.number + ' ' + streetName(p.streetId)) + '</div>' +
          ((p.tel || p.email) ? '<div class="rc-sub">' + esc([p.tel, p.email].filter(Boolean).join(' · ')) + '</div>' : '') +
          (p.description ? '<div class="rc-desc">' + esc(p.description) + '</div>' : '') +
          '<div class="rc-date">Rencontré le ' + esc(fmtDate(p.createdAt)) + (p.reminderAt ? ' · 📅 rappel le ' + esc(fmtDate(p.reminderAt)) : '') + (p.sheetSentAt ? ' · ✓ Google Sheets' : '') + '</div></a>';
      }).join('');
    } else {
      const list = Array.from(S.addresses.values()).map((a) => {
        const vs = D.visitsByAddr.get(a.id) || []; const ps = D.prospectsByAddr.get(a.id) || [];
        return { a, k: D.status.get(a.id), vs, ps, last: vs[0] ? vs[0].date : a.createdAt };
      }).filter((x) => {
        if (f !== 'all' && x.k !== f) return false;
        if (q && norm([x.a.number, streetName(x.a.streetId)].concat(x.ps.map((p) => [p.nom, p.prenom, p.tel, p.email].join(' '))).join(' ')).indexOf(q) === -1) return false;
        return true;
      });
      list.sort(UI.plSort === 'alpha'
        ? (x, y) => streetName(x.a.streetId).localeCompare(streetName(y.a.streetId), 'fr', { sensitivity: 'base' }) || cmpNum(x.a.number, y.a.number)
        : (x, y) => y.last.localeCompare(x.last));
      n = list.length;
      html = list.map((x) => {
        const who = x.ps.map((p) => [p.prenom, p.nom].filter(Boolean).join(' ')).filter(Boolean).join(', ');
        return '<a class="row-card st-' + x.k + '" href="#/adresse/' + encAid(x.a.id) + '" data-testid="pl-address-row">' +
          '<div class="card-row"><span class="rc-title">' + esc(x.a.number + ' ' + streetName(x.a.streetId)) + '</span><span class="badge st-' + x.k + '">' + esc(STATUS_SHORT[x.k]) + '</span></div>' +
          (who ? '<div class="rc-sub">' + esc(who) + '</div>' : '') +
          '<div class="rc-date">Dernier passage : ' + esc(x.vs[0] ? fmtDateTime(x.vs[0].date) : '—') + ' · ' + plural(x.vs.length, 'passage', 'passages') + '</div></a>';
      }).join('');
    }
    $('#pl-count').textContent = UI.plTab === 'prospects' ? plural(n, 'prospect', 'prospects') : plural(n, 'adresse', 'adresses');
    $('#pl-list').innerHTML = html || '<div class="empty" data-testid="pl-empty"><b>Aucun résultat</b>' + (S.addresses.size ? 'Modifiez la recherche ou le filtre.' : 'Enregistrez vos premiers passages depuis une rue.') + '</div>';
  }

  /* ================= Google Sheets (lien personnel Apps Script) ================= */
  const unsentProspects = () => Array.from(S.prospects.values()).filter((p) => !p.sheetSentAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  function sheetsBanner() {
    const n = unsentProspects().length;
    if (!S.meta.sheetsUrl || !n) return '';
    return '<div class="banner ok" data-testid="sheets-banner"><span>' + plural(n, 'nouveau prospect', 'nouveaux prospects') + ' à envoyer vers Google Sheets.</span>' +
      '<button class="btn btn-sm btn-prospect" data-act="sheets-send" data-testid="sheets-banner-send-button">Envoyer</button></div>';
  }

  function sheetsCard() {
    const url = S.meta.sheetsUrl || '';
    const n = unsentProspects().length;
    return '<div class="card" data-testid="sheets-card"><h2>Google Sheets</h2>' +
      '<p class="small muted">Envoie les nouveaux prospects à la suite de votre feuille. Les prospects déjà envoyés ne sont pas renvoyés (les modifications ultérieures ne sont pas reportées).</p>' +
      '<label class="field mt"><span>Lien de votre script (se termine par /exec)</span><input id="sheets-url" class="input" type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(url) + '" data-testid="sheets-url-input"></label>' +
      '<p id="sheets-err" class="err" hidden></p>' +
      '<div class="sheet-actions two"><button class="btn btn-sm" data-act="sheets-save-url" data-testid="sheets-save-url-button">Enregistrer le lien</button>' +
      '<button class="btn btn-sm" data-act="sheets-test" data-testid="sheets-test-button"' + (url ? '' : ' disabled') + '>Tester le lien</button></div>' +
      '<button class="btn btn-prospect btn-block mt" data-act="sheets-send" data-testid="sheets-send-button"' + (url && n ? '' : ' disabled') + '>' + (n ? 'Envoyer ' + plural(n, 'nouveau prospect', 'nouveaux prospects') : 'Aucun nouveau prospect à envoyer') + '</button>' +
      '<p class="small muted mt" data-testid="sheets-last-send">' + (S.meta.lastSheetsSend ? 'Dernier envoi : ' + esc(fmtDateTime(S.meta.lastSheetsSend)) : 'Aucun envoi pour le moment.') + '</p>' +
      '<button class="btn btn-ghost btn-sm btn-block" data-act="sheets-guide" data-testid="sheets-guide-button">Comment créer le lien ? (5 min, une seule fois)</button></div>';
  }

  function validSheetsUrl(u) { return /^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u); }

  async function saveSheetsUrl() {
    const u = $('#sheets-url').value.trim();
    const err = $('#sheets-err');
    if (u && !validSheetsUrl(u)) { err.textContent = 'Le lien doit commencer par https://script.google.com/'; err.hidden = false; return; }
    await setMeta('sheetsUrl', u);
    toast(u ? 'Lien Google Sheets enregistré' : 'Lien supprimé'); rerender();
  }

  async function testSheets() {
    const url = S.meta.sheetsUrl; if (!url) return;
    if (!navigator.onLine) { toast('Pas de connexion Internet'); return; }
    try {
      const res = await fetch(url, { method: 'GET', redirect: 'follow' });
      const j = await res.json();
      toast(j && j.ok && j.app === 'prospection-lesquin' ? '✅ Lien valide : feuille prête' : 'Réponse inattendue : vérifiez le script');
    } catch (e) { toast('Lien injoignable : vérifiez le déploiement (accès « Tout le monde »)'); }
  }

  async function sendToSheets(btn) {
    const url = S.meta.sheetsUrl;
    if (!url) { toast('Ajoutez d’abord le lien de votre feuille'); location.hash = '#/donnees'; return; }
    const list = unsentProspects();
    if (!list.length) { toast('Aucun nouveau prospect à envoyer'); return; }
    if (!navigator.onLine) { toast('Pas de connexion : réessayez plus tard, rien n’est perdu'); return; }
    const rows = list.map((p) => {
      const s = S.streets.get(p.streetId);
      return {
        id: p.id, cree_le: fmtDateTime(p.createdAt), rue: s ? s.name : '', secteur: sectorName(s), numero: p.number,
        nom: p.nom, prenom: p.prenom, telephone: p.tel, mail: p.email, description: p.description,
        statut: STATUS_LABEL[D.status.get(p.addressId) || 'none'], categorie: CATS[catOf(p)]
      };
    });
    if (btn) { btn.disabled = true; btn.textContent = 'Envoi en cours…'; }
    try {
      const res = await fetch(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ app: 'prospection-lesquin', rows }) });
      const j = await res.json();
      if (!j || !j.ok) throw new Error((j && j.error) || 'Réponse invalide');
      const now = new Date().toISOString();
      const ops = list.map((p) => ({ store: 'prospects', value: Object.assign({}, p, { sheetSentAt: now }) }));
      await DB.write(ops);
      ops.forEach((o) => S.prospects.set(o.value.id, o.value));
      await setMeta('lastSheetsSend', now);
      derive();
      toast('✅ ' + plural(j.added, 'prospect ajouté', 'prospects ajoutés') + ' à Google Sheets');
    } catch (e) {
      console.warn(e);
      toast('Envoi impossible : ' + (e && e.message && e.message !== 'Failed to fetch' ? e.message : 'vérifiez la connexion et le lien'));
    }
    rerender();
  }

  async function openSheetsGuide() {
    let code = '';
    try { code = await (await fetch('google-apps-script.gs')).text(); } catch (e) { code = 'Script disponible dans le fichier google-apps-script.gs'; }
    openSheet(
      '<div class="sheet-head"><div><h2>Relier votre feuille Google</h2><p>À faire une seule fois, idéalement sur ordinateur.</p></div><button class="btn btn-ghost btn-sm" data-act="close-sheet" data-testid="sheet-close-button">Fermer</button></div>' +
      '<ol class="steps">' +
      '<li>Créez une feuille sur <b>sheets.google.com</b> (ex. « Prospection Lesquin »).</li>' +
      '<li>Menu <b>Extensions → Apps Script</b>. Effacez le contenu et collez le script ci-dessous. Enregistrez.</li>' +
      '<li><b>Déployer → Nouveau déploiement</b> → type <b>Application Web</b>. Exécuter en tant que : <b>Moi</b>. Qui a accès : <b>Tout le monde</b>. Cliquez sur Déployer et autorisez l’accès avec votre compte Google.</li>' +
      '<li>Copiez le lien <b>…/exec</b> et collez-le dans « Lien de votre script », puis <b>Enregistrer le lien</b> et <b>Tester le lien</b>.</li>' +
      '</ol>' +
      '<textarea id="sheets-script" class="sheets-script mt" readonly data-testid="sheets-script-text">' + esc(code) + '</textarea>' +
      '<button class="btn btn-dark btn-block mt" data-act="sheets-copy" data-testid="sheets-copy-button">Copier le script</button>' +
      '<p class="small muted mt">Gardez ce lien privé : il permet d’ajouter des lignes à votre feuille. Vos données restent dans l’iPhone ; seuls les prospects envoyés sont transmis à votre propre feuille Google.</p>',
      { kind: 'guide' });
  }

  /* ================= Gestionnaires d'événements ================= */
  const ACTIONS = {
    'overlay': (el, e) => {
      if (e.target !== el) return;
      if (SHEET && SHEET.kind === 'confirm') { const r = SHEET.resolve; closeSheet(); r(false); } else closeSheet();
    },
    'close-sheet': () => closeSheet(),
    'confirm-yes': () => { const r = SHEET.resolve; closeSheet(); r(true); },
    'confirm-no': () => { const r = SHEET.resolve; closeSheet(); r(false); },
    'nav-street': (el, e) => { if (!S.streets.get(UI.lastStreet)) { e.preventDefault(); toast('Choisissez d’abord une rue'); } else location.hash = '#/rue/' + encodeURIComponent(UI.lastStreet); },
    'sector-filter': (el) => { UI.sectorFilter = el.dataset.v; localStorage.setItem('pl.sectorFilter', UI.sectorFilter); document.querySelectorAll('[data-act="sector-filter"]').forEach((c) => c.classList.toggle('on', c === el)); renderStreetList(); },
    'toggle-group': (el) => { UI.group = !UI.group; localStorage.setItem('pl.group', UI.group ? '1' : '0'); el.classList.toggle('on', UI.group); renderStreetList(); },
    'add-street': () => openAddStreet(),
    'save-street': async () => {
      const name = $('#ns-name').value.trim().replace(/\s+/g, ' ');
      const err = $('#ns-err');
      if (!name) { err.textContent = 'Saisissez le nom de la rue.'; err.hidden = false; return; }
      const targetCommune = $('#ns-commune') ? $('#ns-commune').value : activeCommunes()[0];
      const exists = Array.from(S.streets.values()).find((s) => norm(s.name) === norm(name) && communeOfStreet(s) === targetCommune);
      if (exists) { err.textContent = 'Cette rue existe déjà : « ' + exists.name + ' ».'; err.hidden = false; return; }
      const sec = $('#ns-sector').value;
      const s = { id: 'custom_' + uid(), name, commune: ($('#ns-commune') ? $('#ns-commune').value : activeCommunes()[0]), sector: sec ? Number(sec) : null, custom: true, createdAt: new Date().toISOString() };
      await DB.write([{ store: 'streets', value: s }]);
      S.streets.set(s.id, s); derive(); closeSheet(); toast('Rue ajoutée');
      location.hash = '#/rue/' + encodeURIComponent(s.id);
    },
    'delete-street': async (el) => {
      const s = S.streets.get(el.dataset.sid);
      if (!(await confirmDialog('Supprimer la rue ?', 'La rue « ' + esc(s.name) + ' » sera retirée de la liste.', 'Supprimer', true))) return;
      await DB.write([{ store: 'streets', del: s.id }]); S.streets.delete(s.id); derive();
      UI.lastStreet = ''; localStorage.removeItem('pl.lastStreet'); location.hash = '#/';
    },
    'street-filter': (el) => { UI.streetFilter = el.dataset.v; rerender(); },
    'open-prospect': (el) => openProspect(el.dataset.sid, el.dataset.num),
    'open-bal': (el) => openBal(el.dataset.sid),
    'open-result': (el) => openResult(el.dataset.sid),
    'pick-num': (el) => { $('#num-input').value = el.dataset.v; updatePicker(); },
    'suffix': (el) => {
      const inp = $('#num-input'); const base = (normNum(inp.value).match(/^\d+/) || [''])[0];
      if (!base) { $('#num-err').hidden = false; return; }
      const cur = normNum(inp.value);
      inp.value = cur === base + ' ' + el.dataset.v ? base : base + ' ' + el.dataset.v;
      updatePicker();
    },
    'save-bal': async () => {
      const n = readNumber(); if (!n) return;
      const v = await addVisit(SHEET.sid, n, 'bal');
      closeSheet(); toast('BaL enregistré · n° ' + n + ' · ' + fmtTime(v.date)); rerender();
    },
    'save-result': async (el) => {
      const n = readNumber(); if (!n) return;
      const type = el.dataset.v;
      const v = await addVisit(SHEET.sid, n, type);
      closeSheet(); toast((type === 'pi' ? 'PI enregistré' : 'Pas d’info enregistré') + ' · n° ' + n + ' · ' + fmtTime(v.date)); rerender();
    },
    'save-prospect': async () => {
      const n = readNumber(); if (!n) return;
      const f = readProspect(); if (!f) return;
      const sid = SHEET.sid;
      await createProspect(sid, n, f);
      closeSheet(); toast('Prospect enregistré · n° ' + n);
      const target = '#/adresse/' + encAid(sid + '|' + n);
      if (location.hash === target) rerender(); else rerender();
    },
    'edit-prospect': (el) => openEditProspect(el.dataset.id),
    'save-prospect-edit': async (el) => {
      const f = readProspect(); if (!f) return;
      await updateProspect(el.dataset.id, f); closeSheet(); toast('Prospect modifié'); rerender();
    },
    'delete-prospect': async (el) => {
      const p = S.prospects.get(el.dataset.id);
      if (!(await confirmDialog('Supprimer ce prospect ?', 'Les coordonnées de ' + esc([p.prenom, p.nom].filter(Boolean).join(' ') || 'ce prospect') + ' seront supprimées. L’historique des passages est conservé.', 'Supprimer', true))) return;
      await deleteProspect(p.id); toast('Prospect supprimé'); rerender();
    },
    'quick': async (el) => {
      const aid = el.dataset.aid; const i = aid.indexOf('|');
      const v = await addVisit(aid.slice(0, i), aid.slice(i + 1), el.dataset.v);
      toast(TYPES[v.type].short + ' enregistré · ' + fmtTime(v.date)); rerender();
    },
    'unlock-pi': async (el) => {
      if (!(await confirmDialog('Retirer le statut PI ?', 'Cette adresse pourra de nouveau être prospectée. L’historique est conservé.', 'Retirer le PI', false))) return;
      await unlockPI(el.dataset.aid); toast('Statut PI retiré'); rerender();
    },
    'delete-visit': async (el) => {
      const v = S.visits.get(el.dataset.id);
      if (!(await confirmDialog('Supprimer ce passage ?', esc(TYPES[v.type] ? TYPES[v.type].label : v.type) + ' du ' + esc(fmtDateTime(v.date)) + '.<br>À utiliser uniquement pour corriger une erreur de saisie.', 'Supprimer', true))) return;
      await deleteVisit(v.id); toast('Passage supprimé'); rerender();
    },
    'delete-address': async (el) => {
      const aid = el.dataset.aid;
      if (!(await confirmDialog('Supprimer la fiche ?', 'Le numéro, ses prospects et tout son historique de passages seront supprimés.', 'Supprimer', true))) return;
      const sid = S.addresses.get(aid).streetId;
      await deleteAddress(aid); toast('Fiche supprimée'); location.hash = '#/rue/' + encodeURIComponent(sid);
    },
    'export-json': () => exportJSON(),
    'map-filter': (el) => { UI.mapFilter = el.dataset.v; document.querySelectorAll('[data-act="map-filter"]').forEach((c) => c.classList.toggle('on', c === el)); drawMarkers(); },
    'map-locate': () => locateMe(),
    'map-zoom-street': (el) => {
      const g = GEO.streets[el.dataset.sid]; if (!MAP || !g) return;
      MAP.closePopup(); MAP.fitBounds(L.latLngBounds([].concat.apply([], g)), { padding: [24, 24], maxZoom: 18 });
    },
    'pl-tab': (el) => { UI.plTab = el.dataset.v; rerender(); },
    'pl-cat': (el) => { UI.plCat = el.dataset.v; document.querySelectorAll('[data-act="pl-cat"]').forEach((c) => c.classList.toggle('on', c === el)); renderProspectList(); },
    'commune-filter': (el) => { UI.communeFilter = el.dataset.v; document.querySelectorAll('[data-act="commune-filter"]').forEach((c) => c.classList.toggle('on', c === el)); renderStreetList(); },
    'commune-add': (el) => addCommune({ code: el.dataset.code, nom: el.dataset.nom, cp: el.dataset.cp }),
    'commune-remove': (el) => removeCommune(el.dataset.code),
    'sector-add': async () => {
      const inp = $('#new-sector'); const name = inp.value.trim().replace(/\s+/g, ' ');
      if (!name) { inp.focus(); return; }
      if (sectorList().some((x) => norm(x.name) === norm(name))) { toast('Ce secteur existe déjà'); return; }
      const id = Math.max(0, S.meta.sectorSeq || 0, ...sectorIds()) + 1;
      await setMeta('sectorSeq', id);
      await saveSectors(sectorList().concat([{ id, name }]));
      toast('Secteur « ' + name + ' » ajouté'); rerender();
    },
    'sector-delete': async (el) => {
      const id = Number(el.dataset.id);
      const n = Array.from(S.streets.values()).filter((st) => st.sector === id).length;
      if (!(await confirmDialog('Supprimer « ' + esc(secName(id)) + ' » ?', n ? n + ' rue(s) de ce secteur passeront « sans secteur ». Leurs adresses et passages sont conservés.' : 'Aucune rue n’est rattachée à ce secteur.', 'Supprimer', true))) return;
      await saveSectors(sectorList().filter((x) => x.id !== id));
      if (UI.sectorFilter === String(id)) { UI.sectorFilter = 'all'; localStorage.setItem('pl.sectorFilter', 'all'); }
      toast('Secteur supprimé'); rerender();
    },
    'rem-quick': (el) => {
      const d = new Date(); d.setDate(d.getDate() + Number(el.dataset.days));
      $('#pf-rem-date').value = ymd(d);
      document.querySelectorAll('[data-act="rem-quick"]').forEach((c) => c.classList.toggle('on', c === el));
    },
    'pf-calendar': () => {
      const date = $('#pf-rem-date').value;
      if (!date) { toast('Choisissez la date du rappel'); $('#pf-rem-date').focus(); return; }
      const f = { category: $('#pf-cat').value, nom: $('#pf-nom').value.trim(), prenom: $('#pf-prenom').value.trim(), tel: $('#pf-tel').value.trim(), email: $('#pf-email').value.trim(), description: $('#pf-desc').value.trim(), date, time: $('#pf-rem-time').value };
      const num = $('#num-input') ? normNum($('#num-input').value) : (SHEET && SHEET.number) || '';
      if (!num) { readNumber(); toast('Saisissez d’abord le numéro de maison'); return; }
      const url = calendarUrl(f, SHEET.sid, num);
      // Lien externe : s'ouvre dans Google Agenda / Safari sans quitter l'application
      const link = document.createElement('a');
      link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      document.body.appendChild(link); link.click(); link.remove();
      toast('Google Agenda ouvert · pensez à enregistrer la fiche');
    },
    'pf-cat': (el) => { $('#pf-cat').value = el.dataset.v; document.querySelectorAll('[data-act="pf-cat"]').forEach((c) => c.classList.toggle('on', c === el)); },
    'street-redone': (el) => markStreetDone(el.dataset.sid, true),
    'pl-filter': (el) => { UI.plFilter = el.dataset.v; document.querySelectorAll('[data-act="pl-filter"]').forEach((c) => c.classList.toggle('on', c === el)); renderProspectList(); },
    'map-quick': async (el) => {
      const aid = el.dataset.aid; const i = aid.indexOf('|');
      const v = await addVisit(aid.slice(0, i), aid.slice(i + 1), el.dataset.v);
      if (MAP) MAP.closePopup();
      drawStreets(); drawMarkers(); toast(TYPES[v.type].short + ' enregistré · n° ' + v.number + ' · ' + fmtTime(v.date));
    },
    'sheets-save-url': () => saveSheetsUrl(),
    'sheets-test': () => testSheets(),
    'sheets-send': (el) => sendToSheets(el),
    'sheets-guide': () => openSheetsGuide(),
    'sheets-copy': async () => {
      const ta = $('#sheets-script');
      try { await navigator.clipboard.writeText(ta.value); toast('Script copié'); }
      catch (e) { ta.focus(); ta.select(); document.execCommand('copy'); toast('Script copié'); }
    },
    'import-json': () => { const i = $('#restore-input'); i.value = ''; i.click(); },
    'export-csv-addr': () => exportCsvAddresses(),
    'export-csv-visits': () => exportCsvVisits(),
    'wipe': () => wipe()
  };

  // Anti double appui : une action d'enregistrement à la fois
  const SAVE_ACTS = /^(save-|quick$|map-quick$|sheets-send$)/;
  let BUSY = false;
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = ACTIONS[el.dataset.act];
    if (!fn) return;
    if (el.dataset.act !== 'overlay' && el.dataset.act !== 'nav-street') e.preventDefault();
    const guarded = SAVE_ACTS.test(el.dataset.act);
    if (guarded) { if (BUSY) return; BUSY = true; }
    Promise.resolve(fn(el, e))
      .catch((err) => { console.error(err); toast('Erreur : ' + (err && err.message ? err.message : 'enregistrement impossible')); })
      .finally(() => { if (guarded) BUSY = false; });
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'street-search') { UI.search = e.target.value; renderStreetList(); }
    else if (e.target.id === 'num-input') updatePicker();
    else if (e.target.id === 'pl-search') { UI.plSearch = e.target.value; renderProspectList(); }
    else if (e.target.id === 'commune-search') searchCommunes(e.target.value);
    else if (e.target.id === 'pl-sort') { UI.plSort = e.target.value; localStorage.setItem('pl.plSort', UI.plSort); renderProspectList(); }
  });

  document.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.change === 'sector-name') {
      const name = el.value.trim().replace(/\s+/g, ' ');
      if (!name) { el.value = secName(el.dataset.id); return; }
      await saveSectors(sectorList().map((x) => (x.id === Number(el.dataset.id) ? { id: x.id, name } : x)));
      toast('Secteur renommé');
      return;
    }
    if (el.dataset && el.dataset.change === 'street-done') {
      if (el.checked) { await markStreetDone(el.dataset.sid, true); return; }
      const ok = await confirmDialog('Décocher « Rue faite » ?', 'La rue repassera en gris (pas encore faite). L’historique des passages est conservé.', 'Décocher', false);
      if (ok) await markStreetDone(el.dataset.sid, false); else rerender();
      return;
    }
    if (el.dataset && el.dataset.change === 'sector') {
      await setSector(el.dataset.sid, el.value);
      toast(el.value ? 'Rue rattachée au secteur ' + el.value : 'Secteur retiré');
    } else if (el.id === 'restore-input' && el.files && el.files[0]) {
      restoreFromFile(el.files[0]).catch((err) => { console.error(err); toast('Restauration impossible'); });
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'num-input' && SHEET) {
      e.preventDefault();
      if (SHEET.kind === 'bal') ACTIONS['save-bal']();
    }
    if (e.key === 'Escape' && SHEET) { if (SHEET.kind === 'confirm') ACTIONS['confirm-no'](); else closeSheet(); }
  });

  window.addEventListener('hashchange', () => { if (SHEET && SHEET.kind !== 'confirm') closeSheet(); render(); });

  /* ================= Démarrage ================= */
  async function init() {
    try {
      await DB.open();
      await load();
    } catch (e) {
      console.error(e);
      $('#view').innerHTML = '<div class="empty" style="padding-top:80px"><b>Stockage local indisponible</b>Safari bloque IndexedDB (navigation privée ?). Ouvrez l’application depuis l’écran d’accueil.</div>';
      return;
    }
    render();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if ('serviceWorker' in navigator) {
      const reg = () => navigator.serviceWorker.register('service-worker.js').catch((e) => console.warn('SW', e));
      if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
    }
  }
  init();
})();
