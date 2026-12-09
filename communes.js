/* Téléchargement d'une commune (une seule fois, avec connexion) :
   - rues et numéros : Base Adresse Nationale (plateforme.adresse.data.gouv.fr)
   - tracé des rues : OpenStreetMap via Overpass ; à défaut, tracé approximatif calculé à partir des numéros.
   Ensuite tout est conservé dans l'iPhone (IndexedDB) et fonctionne hors connexion. */
(function () {
  'use strict';
  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const norm = (s) => String(s || '').replace(/[’'\-]/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  async function getJSON(url, opts, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms || 30000);
    try {
      const res = await fetch(url, Object.assign({ signal: ctrl.signal }, opts || {}));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(t); }
  }

  /** Recherche de communes par nom ou code postal */
  async function search(q) {
    q = String(q || '').trim();
    if (q.length < 2) return [];
    const param = /^\d{5}$/.test(q) ? 'codePostal=' + q : 'nom=' + encodeURIComponent(q);
    const list = await getJSON('https://geo.api.gouv.fr/communes?' + param + '&fields=code,nom,codesPostaux,departement&boost=population&limit=8', null, 15000);
    return list.map((c) => ({ code: c.code, nom: c.nom, cp: (c.codesPostaux || [])[0] || '', dep: c.departement ? c.departement.code : '' }));
  }

  async function pool(items, size, fn) {
    const out = new Array(items.length); let i = 0;
    async function worker() { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
    return out;
  }

  function simplify(pts, eps) {
    if (pts.length < 3) return pts;
    const a = pts[0], b = pts[pts.length - 1];
    const bx = (b[1] - a[1]) * 71000, by = (b[0] - a[0]) * 111000, L = Math.hypot(bx, by);
    let dmax = 0, idx = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const px = (pts[i][1] - a[1]) * 71000, py = (pts[i][0] - a[0]) * 111000;
      const d = L ? Math.abs(bx * py - by * px) / L : Math.hypot(px, py);
      if (d > dmax) { dmax = d; idx = i; }
    }
    if (dmax > eps) return simplify(pts.slice(0, idx + 1), eps).slice(0, -1).concat(simplify(pts.slice(idx), eps));
    return [a, b];
  }
  const round = (pts) => simplify(pts, 4).map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]);

  /** Tracé approximatif : points de la rue ordonnés le long de leur axe principal, lissés */
  function approxLine(points) {
    if (points.length < 2) return null;
    const mx = points.reduce((t, p) => t + p[1], 0) / points.length, my = points.reduce((t, p) => t + p[0], 0) / points.length;
    let sxx = 0, syy = 0, sxy = 0;
    points.forEach((p) => { const x = (p[1] - mx) * 71000, y = (p[0] - my) * 111000; sxx += x * x; syy += y * y; sxy += x * y; });
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(ang), uy = Math.sin(ang);
    const sorted = points.slice().sort((a, b) => (((a[1] - mx) * 71000 * ux + (a[0] - my) * 111000 * uy) - ((b[1] - mx) * 71000 * ux + (b[0] - my) * 111000 * uy)));
    const w = Math.max(1, Math.round(sorted.length / 8));
    const smooth = sorted.map((p, i) => {
      const s = sorted.slice(Math.max(0, i - w), i + w + 1);
      return [s.reduce((t, q) => t + q[0], 0) / s.length, s.reduce((t, q) => t + q[1], 0) / s.length];
    });
    return [round(smooth)];
  }

  async function fetchOverpass(code) {
    const q = '[out:json][timeout:60];area["ref:INSEE"="' + code + '"]["boundary"="administrative"]->.a;way(area.a)["highway"];out geom;';
    for (const url of OVERPASS) {
      try {
        const j = await getJSON(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 25000);
        if (j && Array.isArray(j.elements)) return j.elements;
      } catch (e) { /* miroir suivant */ }
    }
    return null;
  }

  const MAJOR = /^(motorway|trunk|primary|secondary)/;
  const ROADS = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|service)/;

  /** Télécharge une commune complète. onProgress(texte, fraction) */
  async function download(c, onProgress) {
    const p = onProgress || function () {};
    p('Liste des rues…', 0.02);
    const look = await getJSON('https://plateforme.adresse.data.gouv.fr/lookup/' + c.code, null, 30000);
    const voies = (look.voies || []).filter((v) => v.type === 'voie');
    if (!voies.length) throw new Error('Aucune rue trouvée pour ' + c.nom);
    let done = 0;
    const streets = await pool(voies, 6, async (v) => {
      let nums = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await getJSON('https://plateforme.adresse.data.gouv.fr/lookup/' + v.idVoie, null, 30000);
          nums = (r.numeros || []).map((n) => ({ k: n.suffixe ? n.numero + ' ' + n.suffixe : String(n.numero), c: n.position && n.position.coordinates }));
          break;
        } catch (e) { if (attempt === 2) throw new Error('Téléchargement interrompu (' + v.nomVoie + ')'); }
      }
      done++; p('Numéros : ' + done + ' / ' + voies.length + ' rues', 0.05 + 0.75 * done / voies.length);
      const seen = {};
      nums.forEach((n) => { if (!(n.k in seen)) seen[n.k] = n.c ? [Math.round(n.c[1] * 1e6) / 1e6, Math.round(n.c[0] * 1e6) / 1e6] : null; });
      const keys = Object.keys(seen).sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b));
      return { id: v.idVoie, name: v.nomVoie, numbers: keys, pos: keys.map((k) => seen[k]) };
    });

    p('Tracé des rues (OpenStreetMap)…', 0.85);
    const geo = { streets: {}, base: [] };
    let approx = 0;
    const els = await fetchOverpass(c.code);
    const byName = {};
    streets.forEach((s) => { (byName[norm(s.name)] = byName[norm(s.name)] || []).push(s); });
    if (els) {
      els.forEach((w) => {
        if (!w.geometry || w.geometry.length < 2 || !w.tags) return;
        const pts = round(w.geometry.map((g) => [g.lat, g.lon]));
        const match = w.tags.name && byName[norm(w.tags.name)];
        if (match) { (geo.streets[match[0].id] = geo.streets[match[0].id] || []).push(pts); return; }
        const hw = w.tags.highway || '';
        if (ROADS.test(hw) && !(hw === 'service' && !w.tags.name)) geo.base.push([MAJOR.test(hw) ? 1 : 0, pts]);
      });
    }
    streets.forEach((s) => {
      if (geo.streets[s.id]) return;
      const line = approxLine(s.pos.filter(Boolean));
      if (line) { geo.streets[s.id] = line; approx++; }
    });
    p('Terminé', 1);
    return { code: c.code, nom: c.nom, cp: c.cp || '', streets, geo, osm: !!els, approx, loadedAt: new Date().toISOString() };
  }

  window.Communes = { search, download, LESQUIN: { code: '59343', nom: 'Lesquin', cp: '59810' } };
})();
