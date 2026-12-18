// Ecos · Pantalla «Pendientes»: las entradas que empezaste desde Instagram o Facebook (en Redes, «Crear entrada», o con
// los borradores automáticos) y que siguen sin publicar en tu web: dónde están y en qué estado (preparándose, con error,
// borrador, en revisión o programada). Lo que solo está en las redes se ve en Redes, con su marca de «En el blog».
// La lógica (qué estado tiene cada una) está en renderer/pendlogic.js (pura y probada). Comparte el ámbito global con app/*.js.
const Pending = (() => {
  const PL = window.PendLogic;
  const PAGE = 40; // filas por sección antes de «Ver más»
  const st = { filter: 'open', q: '', more: {}, loading: false, err: null, wp: new Map(), at: 0 };
  const host = () => $('#pending');
  const active = () => $('#tab-pending')?.classList.contains('active');
  const lang = () => (prefs().lang === 'en' ? 'en-GB' : 'es-ES');
  const NET = { instagram: 'Instagram', facebook: 'Facebook' };
  const SHOWN = ['failed', 'working', 'draft', 'review', 'future'];

  const META = () => ({
    failed: { icon: 'error', label: t('Con error'), head: t('No se pudo preparar el borrador'), where: t('Sigue solo en tus redes') },
    working: { icon: 'hourglass_top', label: t('Preparando borrador'), head: t('Ecos está preparando el borrador'), where: t('Subiendo fotos y textos a tu web') },
    draft: { icon: 'edit_note', label: t('Borrador'), head: t('Borradores sin publicar'), where: t('En tu web, como borrador') },
    review: { icon: 'rate_review', label: t('En revisión'), head: t('Pendientes de revisión'), where: t('En tu web, pendiente de revisión') },
    future: { icon: 'schedule', label: t('Programada'), head: t('Programadas'), where: t('En tu web, programada') },
  });

  // Solo lo empezado desde las redes y sin publicar
  function rows() {
    return PL.buildRows({
      social: Home.socialList() || NS.page || [], fresh: NS.fresh || [], exported,
      claims: CFG.autoDraftClaims || {}, errors: CFG.autoDraftErrors || {},
    }).filter((r) => SHOWN.includes(r.state));
  }
  const when = (d) => { const x = new Date(d); return Number.isNaN(x.getTime()) ? '' : x.toLocaleDateString(lang(), { day: 'numeric', month: 'short', year: 'numeric' }); };
  const hour = (ms) => new Date(ms).toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit' });
  const wpItem = (r) => (r.wp?.postId ? st.wp.get(r.wp.postId) : null);

  function nets(r) {
    return r.nets.map((n) => {
      const name = NET[n.source] || n.source, badge = `<span class="badge ${escHtml(n.source)}">${n.source === 'instagram' ? 'IG' : 'FB'}</span>`;
      return n.permalink ? `<a class="pn-net" href="${escHtml(n.permalink)}" data-p="open-url" data-url="${escHtml(n.permalink)}" title="${escHtml(t('Ver en {red}', { red: name }))}">${badge}<span>${escHtml(name)}</span><span class="ms">open_in_new</span></a>`
        : `<span class="pn-net">${badge}<span>${escHtml(name)}</span></span>`;
    }).join('');
  }
  function where(r, M) {
    const m = M[r.state];
    if (r.state === 'failed') return `${m.where}. ${r.retryAt ? t('Se volverá a intentar sobre las {h}.', { h: hour(r.retryAt) }) : t('Se volverá a intentar en la próxima comprobación.')}`;
    if (r.state === 'future') { const it = wpItem(r); if (it?.date) return `${m.where} ${t('para el {d}', { d: when(it.date) })}`; }
    return m.where;
  }
  function actions(r) {
    const b = (act, icon, label, cls = 'text') => `<button class="btn ${cls} small" data-p="${act}" data-k="${escHtml(r.key)}"><span class="ms">${icon}</span>${label}</button>`;
    if (r.wp?.postId) return b('edit', 'edit', t('Seguir editando'), 'tonal') + (r.state !== 'future' ? b('publish', 'publish', t('Publicar')) : '');
    if (r.state === 'working') return `<span class="pn-working"><span class="spin"></span>${t('Trabajando…')}</span>`;
    return (r.post ? b('make', 'edit_square', t('Hacerlo a mano'), 'tonal') : '') + b('show', 'dynamic_feed', t('Ver en Redes'));
  }
  function row(r, M) {
    const m = M[r.state], it = wpItem(r);
    const th = it?.image || (r.post ? postThumb(r.post) : null);
    const text = (it?.title ? decodeEntities(it.title) : '') || (r.wp?.title ? decodeEntities(r.wp.title) : '') || r.title || t('(sin título)');
    return `<li class="pn-row pn-s-${r.state}" data-k="${escHtml(r.key)}" data-s="${r.state}">
      <span class="pn-th">${th ? `<img src="${escHtml(th)}" alt="" loading="lazy">` : `<span class="ms">${r.wp ? 'article' : 'image'}</span>`}</span>
      <div class="pn-main">
        <div class="pn-top"><span class="pn-st pn-s-${r.state}"><span class="ms">${m.icon}</span>${escHtml(m.label)}</span>
          <span class="pn-date">${escHtml(when(it?.modified || it?.date || r.date))}</span><span class="pn-nets">${nets(r)}</span></div>
        <b class="pn-text">${escHtml(text)}</b>
        <span class="pn-where"><span class="ms">${r.wp ? 'language' : 'share'}</span><span>${where(r, M)}</span></span>
        ${r.state === 'failed' && r.error ? `<span class="pn-err">${escHtml(r.error)}</span>` : ''}
      </div>
      <div class="pn-acts">${actions(r)}</div></li>`;
  }

  function paint() {
    const el = host();
    if (!el || !active()) return;
    const all = rows(), c = PL.counts(all), M = META();
    const list = PL.filterRows(all, st.filter, st.q);
    const chips = [['open', 'pending_actions', t('Todas'), c.open], ...SHOWN.map((s) => [s, M[s].icon, M[s].label, c[s]])]
      .filter(([k, , , n]) => k === 'open' || n || st.filter === k)
      .map(([k, icon, label, n]) => `<button class="chip pn-f pn-s-${k}${st.filter === k ? ' active' : ''}" data-p="filter" data-f="${k}" aria-pressed="${st.filter === k}"><span class="ms">${icon}</span>${escHtml(label)}<b>${n}</b></button>`).join('');
    let status = '';
    if (!CFG.wpConnected) status = `<div class="pn-note"><span class="ms">link_off</span><span>${t('Conecta tu WordPress en Conexiones para ver el estado de tus borradores.')}</span><button class="btn tonal small" data-p="conn">${t('Ir a Conexiones')}</button></div>`;
    else if (st.loading) status = `<p class="pn-status"><span class="spin"></span>${t('Comprobando tus borradores en la web…')}</p>`;
    else if (st.err) status = `<p class="pn-status err"><span class="ms">cloud_off</span>${escHtml(st.err)}</p>`;
    else if (st.at) status = `<p class="pn-status">${t('Comprobado a las {h}', { h: hour(st.at) })}</p>`;
    const auto = prefs().autoDrafts === true;
    const head = `<div class="pn-head"><div><h1>${t('Pendientes')}</h1>
        <p>${t('Las entradas que has empezado desde Instagram y Facebook y que siguen sin publicar en tu web: dónde están y en qué estado.')}</p></div>
        <div class="pn-head-a"><button class="btn text small" data-p="refresh"${st.loading ? ' disabled' : ''}><span class="ms">refresh</span>${t('Actualizar')}</button>
        <button class="btn text small" data-p="auto" title="${escHtml(t('Ajustes → Avisos'))}"><span class="ms">${auto ? 'toggle_on' : 'toggle_off'}</span>${auto ? t('Borradores automáticos: activados') : t('Borradores automáticos: desactivados')}</button></div></div>
      ${status}
      ${all.length ? `<div class="pn-bar"><div class="field search"><span class="ms">search</span><input id="pn-q" type="search" placeholder="${escHtml(t('Buscar…'))}" value="${escHtml(st.q)}"></div>
        <div class="pn-filters" role="group" aria-label="${escHtml(t('Qué mostrar'))}">${chips}</div></div>` : ''}`;
    let body;
    if (!list.length) {
      const none = !all.length && !st.q;
      const msg = st.q ? t('Ninguna entrada coincide con la búsqueda.') : none ? t('No tienes nada pendiente: todo lo que empezaste desde tus redes ya está publicado.') : t('Nada en este apartado.');
      body = `<div class="home-empty pn-empty${none ? ' ok' : ''}"><span class="ms${none ? ' fill' : ''}">${none ? 'task_alt' : 'search_off'}</span><span>${msg}</span>
        ${none ? `<span class="hint">${t('Para pasar una publicación al blog, elígela en Redes y pulsa «Crear entrada».')}</span><button class="btn tonal small" data-p="go-posts"><span class="ms">dynamic_feed</span>${t('Ir a Redes')}</button>` : ''}</div>`;
    } else {
      body = PL.groups(list).map((g) => {
        const shown = g.rows.slice(0, st.more[g.state] || PAGE), rest = g.rows.length - shown.length;
        return `<section class="pn-group pn-s-${g.state}" data-s="${g.state}"><h2><span class="ms">${M[g.state].icon}</span>${escHtml(M[g.state].head)}<b>${g.rows.length}</b></h2>
          <ul class="pn-list">${shown.map((r) => row(r, M)).join('')}</ul>
          ${rest > 0 ? `<button class="btn text small pn-more" data-p="more" data-s="${g.state}"><span class="ms">expand_more</span>${t('Ver {n} más', { n: Math.min(rest, PAGE) })}</button>` : ''}</section>`;
      }).join('');
    }
    // conservar el foco y el cursor de la búsqueda al repintar
    const q = document.activeElement?.id === 'pn-q' ? document.activeElement.selectionStart : null;
    el.innerHTML = head + `<div class="pn-body">${body}</div>`;
    if (q !== null) { const i = $('#pn-q'); if (i) { i.focus(); try { i.setSelectionRange(q, q); } catch { /* nada */ } } }
  }

  // Estados al día (refreshExported) y foto, título y fecha de cada borrador desde WordPress
  async function load() {
    if (!CFG.wpConnected || st.loading) return paint();
    st.loading = true; st.err = null; paint();
    try {
      await refreshExported(true);
      const ask1 = (status) => window.api.blogList({ type: 'post', status, page: 1, number: 100, orderby: 'modified' }).then((r) => r.items || [], () => []);
      const lists = await Promise.all(['draft', 'pending', 'future'].map(ask1));
      st.wp = new Map(lists.flat().map((x) => [x.id, x]));
      st.at = Date.now();
    } catch (e) { st.err = friendlyError(e).text; }
    finally { st.loading = false; paint(); }
  }
  function show() { paint(); if (!st.at || Date.now() - st.at > 60e3) load(); }

  // «Hacerlo a mano» (borrador automático que falló): busca la publicación completa en Redes, la selecciona y abre el editor
  async function make(r) {
    const find = () => posts.find((p) => keysOf(p).some((k) => r.keys.includes(k)));
    let p = find();
    if (!p && CFG.metaConnected && $('#page')?.value) {
      if (!rawPosts.length) await loadFirst();
      for (let i = 0; !(p = find()) && i < 12 && cursors && (cursors.facebook || cursors.instagram); i++) {
        const oldest = Math.min(...posts.map((x) => new Date(x.date).getTime()).filter(Number.isFinite));
        if (r.date && oldest < new Date(r.date).getTime()) break; // ya se ha pasado su fecha
        await loadMore();
      }
    }
    if (!p) return showInFeed(r, true);
    if (!CFG.wpConnected) { toast(t('Conecta primero tu WordPress en Conexiones.'), true); return showTab('connections'); }
    selected.clear(); selected.add(keyOf(p)); updateCount();
    showTab('posts');
    await makeDraft();
  }
  function showInFeed(r, notFound) {
    $('#f-show').value = 'all'; $('#f-search').value = (r.post?.text || '').split('\n').map((x) => x.trim()).find(Boolean)?.slice(0, 40) || '';
    renderFeed(); renderFeedCal(); showTab('posts');
    if (notFound) toast(t('Cárgala en Redes y pulsa «Crear entrada».'));
  }
  async function publish(r) {
    const title = decodeEntities(wpItem(r)?.title || r.wp.title || '') || t('(sin título)');
    if (!await ask(t('¿Publicar «{t}» en tu web ahora?', { t: title }), { ok: t('Publicar') })) return;
    exported = await window.api.blogSetStatus(r.wp.postId, 'publish', 'post');
    st.wp.delete(r.wp.postId); blog.loaded = false;
    toast(t('Publicada')); renderFeed(); paint();
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('#pending [data-p]');
    if (!b) return;
    const a = b.dataset.p;
    if (a === 'open-url') { e.preventDefault(); window.api.open(b.dataset.url); return; }
    if (a === 'filter') { st.filter = b.dataset.f; st.more = {}; return paint(); }
    if (a === 'more') { st.more[b.dataset.s] = (st.more[b.dataset.s] || PAGE) + PAGE; return paint(); }
    if (a === 'refresh') return load();
    if (a === 'conn') return showTab('connections');
    if (a === 'go-posts') return showTab('posts');
    if (a === 'auto') { showTab('settings'); setTimeout(() => $('#s-auto-drafts')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80); return; }
    const r = rows().find((x) => x.key === b.dataset.k);
    if (!r) return;
    if (a === 'edit') return busy(b, () => openFromWp(r.wp.postId, r.keys, 'post'));
    if (a === 'publish') return busy(b, () => publish(r));
    if (a === 'show') return showInFeed(r, false);
    if (a === 'make') return busy(b, () => make(r));
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'pn-q') return;
    st.q = e.target.value; st.more = {};
    clearTimeout(st.qt); st.qt = setTimeout(paint, 150);
  });

  return { paint, show, load, state: st };
})();
window.Pending = Pending;
