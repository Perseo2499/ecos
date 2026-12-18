// Ecos · Lógica pura de la pantalla «Pendientes» (sirve en la app y en las pruebas).
// «Pendientes» son las entradas que se empezaron desde Instagram/Facebook (en Redes o con los borradores automáticos)
// y siguen sin publicar: preparándose, con error, o en la web como borrador, en revisión o programadas.
// Lo que solo está en las redes (sin pasar al blog) se ve en Redes, no aquí.
(function (root) {
  // Orden de las secciones en pantalla (lo que pide atención primero)
  const STATES = ['failed', 'working', 'pending', 'draft', 'review', 'future', 'publish'];
  const OPEN = new Set(['failed', 'working', 'draft', 'review', 'future']); // «pendientes»: empezadas desde las redes y sin publicar
  const GONE = ['trash', 'deleted'];
  const WP_STATE = { draft: 'draft', 'auto-draft': 'draft', pending: 'review', future: 'future', publish: 'publish', private: 'publish' };
  const ms = (d) => { const n = new Date(d).getTime(); return Number.isFinite(n) ? n : 0; };
  const keysOf = (p) => [p.source + ':' + p.id, ...(p.alsoOn || []).map((a) => a.source + ':' + a.id)];
  const isSocialKey = (k) => /^(instagram|facebook):/.test(k);

  // social: publicaciones de las redes (ligeras o completas, ya juntadas Instagram+Facebook); fresh: las nuevas (completas,
  // con enlace), que tienen prioridad; exported: { clave: { postId, url, editUrl, title, status, at } };
  // claims: { clave: caducaEn } de los borradores automáticos; errors: { clave: { at, msg } } de los que fallaron.
  // → filas { key, keys, post, title, date, nets, state, isNew, wp, retryAt, error }, más recientes primero
  function buildRows({ social = [], fresh = [], exported = {}, claims = {}, errors = {}, now = Date.now() } = {}) {
    const byKey = new Map(), list = [];
    const add = (p, isNew) => {
      const ks = keysOf(p), at = ks.map((k) => byKey.get(k)).find((x) => x !== undefined);
      if (at !== undefined) { if (isNew) { list[at] = { p, isNew: true }; ks.forEach((k) => byKey.set(k, at)); } return; }
      list.push({ p, isNew }); ks.forEach((k) => byKey.set(k, list.length - 1));
    };
    (fresh || []).forEach((p) => add(p, true));
    (social || []).forEach((p) => add(p, false));
    const rows = [], seenPost = new Set();
    for (const { p, isNew } of list) {
      const ks = keysOf(p);
      const rec = ks.map((k) => exported?.[k]).find((r) => r && !GONE.includes(r.status));
      const nets = [p, ...(p.alsoOn || [])].map((x) => ({ source: x.source, id: x.id, permalink: x.permalink || '' }));
      const row = { key: ks[0], keys: ks, post: p, title: firstLine(p.text), date: p.date || null, nets, isNew: !!isNew, wp: null, retryAt: null, error: null, state: 'pending' };
      if (rec) {
        row.state = WP_STATE[rec.status] || 'draft';
        row.wp = { postId: rec.postId, url: rec.url || '', editUrl: rec.editUrl || '', title: rec.title || '', status: rec.status };
        if (rec.postId) seenPost.add(rec.postId);
      } else {
        const exp = Math.max(0, ...ks.map((k) => Number(claims?.[k]) || 0));
        const err = ks.map((k) => errors?.[k]).find(Boolean);
        if (err) { row.state = 'failed'; row.error = err.msg || ''; row.retryAt = exp > now ? exp : null; }
        else if (exp > now) row.state = 'working';
      }
      rows.push(row);
    }
    // Entradas creadas desde las redes cuya publicación no está en la lista (más antigua de lo revisado, o sin conexión con Meta)
    const orphans = new Map();
    for (const [k, rec] of Object.entries(exported || {})) {
      if (!isSocialKey(k) || !rec || GONE.includes(rec.status) || !rec.postId || seenPost.has(rec.postId) || byKey.has(k)) continue;
      const [source, ...rest] = k.split(':'), id = rest.join(':');
      const o = orphans.get(rec.postId);
      if (o) { o.nets.push({ source, id, permalink: '' }); o.keys.push(k); continue; }
      orphans.set(rec.postId, {
        key: k, keys: [k], post: null, title: rec.title || '', date: rec.at || null, nets: [{ source, id, permalink: '' }], isNew: false,
        wp: { postId: rec.postId, url: rec.url || '', editUrl: rec.editUrl || '', title: rec.title || '', status: rec.status },
        retryAt: null, error: null, state: WP_STATE[rec.status] || 'draft',
      });
    }
    rows.push(...orphans.values());
    // Borradores automáticos que fallaron con una publicación que ya no está en la lista
    const errOrphans = new Map();
    for (const [k, err] of Object.entries(errors || {})) {
      if (!isSocialKey(k) || !err || byKey.has(k) || exported?.[k]) continue;
      const [source, ...rest] = k.split(':'), at = String(err.at) + '|' + (err.msg || '');
      const o = errOrphans.get(at);
      if (o) { o.nets.push({ source, id: rest.join(':'), permalink: '' }); o.keys.push(k); continue; }
      const exp = Number(claims?.[k]) || 0;
      errOrphans.set(at, { key: k, keys: [k], post: null, title: '', date: err.at ? new Date(err.at).toISOString() : null, nets: [{ source, id: rest.join(':'), permalink: '' }],
        isNew: false, wp: null, retryAt: exp > now ? exp : null, error: err.msg || '', state: 'failed' });
    }
    rows.push(...errOrphans.values());
    return rows.sort((a, b) => ms(b.date) - ms(a.date));
  }
  function firstLine(s) {
    const l = String(s || '').split('\n').map((x) => x.trim()).find(Boolean) || '';
    return l.length > 120 ? l.slice(0, 117).trimEnd() + '…' : l;
  }
  // { failed, working, pending, draft, review, future, publish, open, all }
  function counts(rows) {
    const c = Object.fromEntries(STATES.map((s) => [s, 0]));
    for (const r of rows || []) c[r.state] = (c[r.state] || 0) + 1;
    c.all = (rows || []).length;
    c.open = STATES.filter((s) => OPEN.has(s)).reduce((n, s) => n + c[s], 0);
    return c;
  }
  // filter: 'open' (todo lo pendiente: empezado y sin publicar), 'all' o un estado concreto; q: texto a buscar
  function filterRows(rows, filter = 'open', q = '') {
    const s = String(q || '').trim().toLowerCase();
    return (rows || []).filter((r) => (filter === 'all' || (filter === 'open' ? OPEN.has(r.state) : r.state === filter))
      && (!s || (r.post?.text || '').toLowerCase().includes(s) || (r.title || '').toLowerCase().includes(s) || (r.wp?.title || '').toLowerCase().includes(s)));
  }
  // Agrupadas por estado, en el orden de STATES
  function groups(rows) {
    return STATES.map((state) => ({ state, rows: (rows || []).filter((r) => r.state === state) })).filter((g) => g.rows.length);
  }
  // Errores de los borradores automáticos: se anotan con la publicación y se borran cuando sale bien
  function noteError(errors, p, msg, now = Date.now()) { return { ...(errors || {}), ...Object.fromEntries(keysOf(p).map((k) => [k, { at: now, msg: String(msg || '').slice(0, 300) }])) }; }
  function clearError(errors, p) { const e = { ...(errors || {}) }; for (const k of keysOf(p)) delete e[k]; return e; }
  const api = { STATES, OPEN, keysOf, buildRows, counts, filterRows, groups, firstLine, noteError, clearError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PendLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
