// Ecos · Pantalla «Pendientes»: las publicaciones de Instagram y Facebook que aún no están publicadas en el blog,
// con dónde están (solo en las redes o ya en WordPress) y en qué estado (sin pasar, preparándose, con error, borrador,
// en revisión, programada). Antes solo había un aviso de que existían; aquí se ven una a una.
// La lógica (qué estado tiene cada una) está en renderer/pendlogic.js (pura y probada). Comparte el ámbito global con app/*.js.
const Pending = (() => {
  const PL = window.PendLogic;
  const PAGE = 40; // filas por sección antes de «Ver más»
  const st = { filter: 'open', q: '', more: {}, loading: false, err: null };
  const host = () => $('#pending');
  const active = () => $('#tab-pending')?.classList.contains('active');
  const lang = () => (prefs().lang === 'en' ? 'en-GB' : 'es-ES');
  const NET = { instagram: 'Instagram', facebook: 'Facebook' };

  const META = () => ({
    failed: { icon: 'error', label: t('Con error'), head: t('No se pudo preparar el borrador'), where: t('Sigue solo en tus redes') },
    working: { icon: 'hourglass_top', label: t('Preparando borrador'), head: t('Ecos está preparando el borrador'), where: t('Subiendo fotos y textos a tu web') },
    pending: { icon: 'cloud_upload', label: t('Sin pasar al blog'), head: t('Sin pasar al blog'), where: t('Solo en tus redes') },
    draft: { icon: 'edit_note', label: t('Borrador'), head: t('Borradores en tu web'), where: t('En tu web, como borrador') },
    review: { icon: 'rate_review', label: t('En revisión'), head: t('Pendientes de revisión'), where: t('En tu web, pendiente de revisión') },
    future: { icon: 'schedule', label: t('Programada'), head: t('Programadas'), where: t('En tu web, programada') },
    publish: { icon: 'check_circle', label: t('Publicada'), head: t('Publicadas'), where: t('Publicada en tu web') },
  });

  function rows() {
    return PL.buildRows({
      social: Home.socialList() || NS.page || [], fresh: NS.fresh || [], exported,
      claims: CFG.autoDraftClaims || {}, errors: CFG.autoDraftErrors || {},
    });
  }
  const when = (d) => { const x = new Date(d); return Number.isNaN(x.getTime()) ? '' : x.toLocaleDateString(lang(), { day: 'numeric', month: 'short', year: 'numeric' }); };
  const hour = (ms) => new Date(ms).toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit' });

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
    if (r.wp) return r.wp.title ? `${m.where}: «${escHtml(decodeEntities(r.wp.title))}»` : m.where;
    return m.where;
  }
  function actions(r) {
    const b = (act, icon, label, cls = 'text') => `<button class="btn ${cls} small" data-p="${act}" data-k="${escHtml(r.key)}"><span class="ms">${icon}</span>${label}</button>`;
    if (r.wp?.postId) return b('edit', 'edit', r.state === 'publish' ? t('Abrir') : t('Seguir editando'), 'tonal') + (r.wp.url && ['publish', 'future'].includes(r.state) ? b('view', 'open_in_new', t('Ver en la web')) : '');
    if (r.state === 'working') return `<span class="pn-working"><span class="spin"></span>${t('Trabajando…')}</span>`;
    if (!r.post) return '';
    return b('make', 'edit_square', r.state === 'failed' ? t('Hacerlo a mano') : t('Crear borrador'), r.state === 'failed' ? 'tonal' : 'tonal') + b('show', 'dynamic_feed', t('Ver en Redes'));
  }
  function row(r, M) {
    const m = M[r.state], th = r.post ? postThumb(r.post) : null;
    const text = r.title || (r.wp?.title ? decodeEntities(r.wp.title) : '') || t('Sin texto');
    return `<li class="pn-row pn-s-${r.state}" data-k="${escHtml(r.key)}" data-s="${r.state}">
      <span class="pn-th">${th ? `<img src="${escHtml(th)}" alt="" loading="lazy">` : `<span class="ms">${r.post ? 'image' : 'article'}</span>`}</span>
      <div class="pn-main">
        <div class="pn-top"><span class="pn-st pn-s-${r.state}"><span class="ms">${m.icon}</span>${escHtml(m.label)}</span>${r.isNew ? `<span class="pn-new">${t('Nueva')}</span>` : ''}
          <span class="pn-date">${escHtml(when(r.date))}</span><span class="pn-nets">${nets(r)}</span></div>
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
    const hs = Home.state.pend, counting = !!Home.state.counting;
    const chips = [['open', 'pending_actions', t('Pendientes'), c.open], ...PL.STATES.map((s) => [s, M[s].icon, M[s].label, c[s]]), ['all', 'select_all', t('Todas'), c.all]]
      .filter(([k, , , n]) => ['open', 'all', 'pending', 'draft'].includes(k) || n)
      .map(([k, icon, label, n]) => `<button class="chip pn-f pn-s-${k}${st.filter === k ? ' active' : ''}" data-p="filter" data-f="${k}" aria-pressed="${st.filter === k}"><span class="ms">${icon}</span>${escHtml(label)}<b>${n}</b></button>`).join('');
    let status = '';
    if (!CFG.metaConnected || !$('#page')?.value) status = `<div class="pn-note"><span class="ms">link_off</span><span>${t('Conecta con Meta en Conexiones para ver tus publicaciones de Instagram y Facebook. Abajo salen las que ya pasaste al blog.')}</span><button class="btn tonal small" data-p="conn">${t('Ir a Conexiones')}</button></div>`;
    else if (counting) status = `<p class="pn-status"><span class="spin"></span>${hs?.seen ? t('Revisando tus redes… {n} publicaciones revisadas', { n: hs.seen }) : t('Revisando tus redes…')}</p>`;
    else if (hs?.state === 'error') status = `<p class="pn-status err"><span class="ms">cloud_off</span>${escHtml(hs.err || '')}</p>`;
    else if (hs?.at) status = `<p class="pn-status">${t('Revisado a las {h}', { h: hour(hs.at) })}${hs.capped ? ' · ' + t('solo las más recientes') : ''}</p>`;
    const auto = prefs().autoDrafts === true;
    const head = `<div class="pn-head"><div><h1>${t('Pendientes')}</h1>
        <p>${t('Las publicaciones de Instagram y Facebook que aún no están publicadas en tu blog: dónde están y en qué estado.')}</p></div>
        <div class="pn-head-a"><button class="btn text small" data-p="refresh"${counting ? ' disabled' : ''}><span class="ms">refresh</span>${t('Actualizar')}</button>
        <button class="btn text small" data-p="auto" title="${escHtml(t('Ajustes → Avisos'))}"><span class="ms">${auto ? 'toggle_on' : 'toggle_off'}</span>${auto ? t('Borradores automáticos: activados') : t('Borradores automáticos: desactivados')}</button></div></div>
      ${status}
      <div class="pn-bar"><div class="field search"><span class="ms">search</span><input id="pn-q" type="search" placeholder="${escHtml(t('Buscar…'))}" value="${escHtml(st.q)}"></div>
        <div class="pn-filters" role="group" aria-label="${escHtml(t('Qué mostrar'))}">${chips}</div></div>`;
    let body;
    if (!list.length) {
      const msg = counting && !all.length ? t('Buscando publicaciones…') : st.q ? t('Ninguna publicación coincide con la búsqueda.') : st.filter === 'open' ? t('No tienes nada pendiente: todo lo de tus redes ya está publicado en el blog.') : t('Nada en este apartado.');
      body = `<div class="home-empty pn-empty${!counting && st.filter === 'open' && !st.q ? ' ok' : ''}"><span class="ms${!counting && st.filter === 'open' ? ' fill' : ''}">${counting ? 'hourglass_top' : st.filter === 'open' && !st.q ? 'task_alt' : 'search_off'}</span><span>${msg}</span></div>`;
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
    if (q !== null) { const i = $('#pn-q'); i.focus(); try { i.setSelectionRange(q, q); } catch { /* nada */ } }
  }

  // Al entrar: lo que haya ya se ve enseguida; se actualizan los estados de WordPress y, si hace falta, se revisan las redes
  async function show() {
    paint();
    refreshExported(true).then(paint, () => {});
    if (CFG.metaConnected && $('#page')?.value && !Home.state.counting) {
      const p = Home.state.pend, stale = !Home.state.list || !p?.at || Date.now() - p.at > 10 * 60e3;
      if (stale) Home.count(true);
    }
  }

  // «Crear borrador»: busca la publicación completa en Redes (cargando más si hace falta), la selecciona y abre el editor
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
    else if (!posts.some((p) => keysOf(p).some((k) => r.keys.includes(k)))) toast(t('Pulsa «Cargar publicaciones» si no aparece.'));
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('#pending [data-p]');
    if (!b) return;
    const a = b.dataset.p;
    if (a === 'open-url') { e.preventDefault(); window.api.open(b.dataset.url); return; }
    if (a === 'filter') { st.filter = b.dataset.f; st.more = {}; return paint(); }
    if (a === 'more') { st.more[b.dataset.s] = (st.more[b.dataset.s] || PAGE) + PAGE; return paint(); }
    if (a === 'refresh') { Home.count(true); refreshExported(true).then(paint, () => {}); return paint(); }
    if (a === 'conn') return showTab('connections');
    if (a === 'auto') { showTab('settings'); setTimeout(() => $('#s-auto-drafts')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80); return; }
    const r = rows().find((x) => x.key === b.dataset.k);
    if (!r) return;
    if (a === 'edit') return busy(b, () => openFromWp(r.wp.postId, r.keys, 'post'));
    if (a === 'view') return window.api.open(r.wp.url);
    if (a === 'show') return showInFeed(r, false);
    if (a === 'make') return busy(b, () => make(r));
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'pn-q') return;
    st.q = e.target.value; st.more = {};
    clearTimeout(st.qt); st.qt = setTimeout(paint, 150);
  });

  return { paint, show, state: st };
})();
window.Pending = Pending;
