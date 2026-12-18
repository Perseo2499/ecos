// Pantalla «Pendientes»: lista de publicaciones de redes con su estado y dónde están (claro, oscuro e inglés).
// Capturas con ECOS_UI_SHOTS=<carpeta>: pn-<tema>-*.png
const test = require('node:test');
const { launch, newPage, shot: shotF, checker, openApp } = require('./helpers');
const { installMock } = require('./mock-api');

function patch(api, H) {
  const iso = (d) => new Date(H.now - d * 86400000).toISOString();
  const light = [
    { source: 'instagram', id: 'n1', text: 'Taller de cocina intercultural este sábado', date: iso(0.2), permalink: 'https://www.instagram.com/p/n1/', media: [{ type: 'image', url: H.pic(H.cols[0]) }] },
    { source: 'facebook', id: 'f2', text: 'Gracias a todas las voluntarias por la jornada', date: iso(1), permalink: 'https://facebook.com/f2', media: [{ type: 'image', url: H.pic(H.cols[1]) }] },
    { source: 'instagram', id: 'i3', text: 'Reparto de material escolar', date: iso(2), permalink: 'https://www.instagram.com/p/i3/', media: [{ type: 'image', url: H.pic(H.cols[2]) }] },
    { source: 'instagram', id: 'i4', text: 'Fiesta de fin de curso', date: iso(4), permalink: '', media: [] },
    { source: 'instagram', id: 'i5', text: 'Charla en el instituto', date: iso(6), permalink: '', media: [{ type: 'image', url: H.pic(H.cols[3]) }] },
    { source: 'instagram', id: 'i6', text: 'Memoria del año', date: iso(9), permalink: '', media: [{ type: 'image', url: H.pic(H.cols[0]) }] },
  ];
  const wp = {
    draft: [{ id: 31, type: 'post', title: 'Reparto de material escolar en el barrio', status: 'draft', date: iso(2), modified: iso(1), image: H.pic(H.cols[2]) },
      { id: 77, type: 'post', title: 'Una entrada antigua desde Facebook', status: 'draft', date: '2025-03-01T10:00:00Z', modified: '2025-03-02T10:00:00Z', image: '' }],
    future: [{ id: 41, type: 'post', title: 'Fiesta de fin de curso', status: 'future', date: new Date(H.now + 3 * 86400000).toISOString(), image: H.pic(H.cols[1]) }],
    pending: [],
  };
  window.__calls = { open: [], status: [] };
  Object.assign(api, {
    metaLight: async () => ({ posts: light, cursors: {}, igTotal: 5 }),
    metaPosts: async () => ({ posts: light, cursors: {} }),
    refreshExported: async () => H.cfg.exported,
    blogList: async (o) => ({ found: (wp[o.status] || []).length, items: wp[o.status] || [] }),
    blogSetStatus: async (id, st) => { window.__calls.status.push([id, st]); for (const r of Object.values(H.cfg.exported)) if (r.postId === id) r.status = st; return H.cfg.exported; },
    open: async (u) => { window.__calls.open.push(u); },
  });
}
const config = () => ({
  prefs: { checkNew: true },
  exported: {
    'instagram:i3': { postId: 31, url: 'https://example.org/?p=31', title: 'Reparto de material escolar', status: 'draft' },
    'instagram:i4': { postId: 41, url: 'https://example.org/fiesta', title: 'Fiesta de fin de curso', status: 'future' },
    'instagram:i6': { postId: 61, url: 'https://example.org/memoria', title: 'Memoria del año', status: 'publish' },
    'facebook:viejo': { postId: 77, url: '', title: 'Una entrada antigua desde Facebook', status: 'draft', at: '2025-03-01T10:00:00Z' },
  },
  autoDraftClaims: { 'facebook:f2': Date.now() + 1800e3 },
  autoDraftErrors: { 'facebook:f2': { at: Date.now() - 60e3, msg: 'No se ha podido conectar con tu web.' } },
});

for (const theme of ['light', 'dark']) {
  test(`pantalla Pendientes (${theme})`, async () => {
    const b = await launch();
    try {
      const p = await newPage(b);
      const check = checker(); const shot = (n) => shotF(p, `pn-${theme}-${n}`);
      await installMock(p, { theme, config: config(), patch });
      await openApp(p);
      await p.waitForTimeout(300);
      check('pestaña en la barra', await p.locator('header nav button[data-tab="pending"]').isVisible());
      await p.click('header nav button[data-tab="pending"]');
      await p.waitForTimeout(700);
      check('la pantalla está activa', await p.locator('#tab-pending.active').count() === 1);
      const groups = await p.$$eval('#pending .pn-group', (g) => g.map((x) => x.dataset.s));
      check('grupos: con error, borradores y programadas', JSON.stringify(groups) === JSON.stringify(['failed', 'draft', 'future']), groups);
      const keys = await p.$$eval('#pending .pn-row', (r) => r.map((x) => x.dataset.k));
      check('solo lo empezado desde las redes y sin publicar', JSON.stringify(keys.sort()) === JSON.stringify(['facebook:f2', 'facebook:viejo', 'instagram:i3', 'instagram:i4']), keys);
      check('se ve el error y cuándo se reintenta', /No se ha podido conectar/.test(await p.locator('.pn-row[data-s="failed"]').innerText()) && /volverá a intentar sobre las/.test(await p.locator('.pn-row[data-s="failed"]').innerText()));
      const i3 = await p.locator('.pn-row[data-k="instagram:i3"]').innerText();
      check('borrador: título actual de la web y dónde está', /Reparto de material escolar en el barrio/.test(i3) && /En tu web, como borrador/.test(i3), i3);
      check('borrador: foto de la web', await p.locator('.pn-row[data-k="instagram:i3"] .pn-th img').count() === 1);
      check('programada: para qué día', /programada para el/.test(await p.locator('.pn-row[data-k="instagram:i4"]').innerText()));
      await shot('lista');
      await p.click('.pn-row[data-k="instagram:i3"] a.pn-net');
      check('abre la publicación original', (await p.evaluate(() => window.__calls.open)).includes('https://www.instagram.com/p/i3/'));
      await p.click('.pn-f.pn-s-draft'); await p.waitForTimeout(150);
      check('filtro de borradores', (await p.$$eval('#pending .pn-row', (r) => r.map((x) => x.dataset.k))).join() === 'instagram:i3,facebook:viejo');
      await p.click('.pn-f.pn-s-open'); await p.fill('#pn-q', 'antigua'); await p.waitForTimeout(300);
      check('búsqueda', (await p.$$eval('#pending .pn-row', (r) => r.map((x) => x.dataset.k))).join() === 'facebook:viejo');
      check('la búsqueda conserva el foco', await p.evaluate(() => document.activeElement?.id === 'pn-q'));
      await p.fill('#pn-q', ''); await p.waitForTimeout(250);
      // publicar desde la lista
      await p.click('.pn-row[data-k="facebook:viejo"] [data-p="publish"]'); await p.waitForTimeout(200);
      await p.click('.dlg [data-r="1"]'); await p.waitForTimeout(400);
      check('publica la entrada', JSON.stringify(await p.evaluate(() => window.__calls.status)) === '[[77,"publish"]]');
      check('y sale de Pendientes', await p.locator('.pn-row[data-k="facebook:viejo"]').count() === 0);
      // desde Inicio, «Ver todas» lleva a Redes con las que faltan por pasar
      await p.click('header nav button[data-tab="home"]'); await p.waitForTimeout(500);
      const seeAll = p.locator('#home [data-h="see-all"]');
      if (await seeAll.count()) { await seeAll.click(); await p.waitForTimeout(500); check('«Ver todas» abre Redes', await p.locator('#tab-posts.active').count() === 1 && await p.inputValue('#f-show') === 'pending'); }
      await p.setViewportSize({ width: 700, height: 820 });
      await p.click('header nav button[data-tab="pending"]'); await p.waitForTimeout(300);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check('sin desbordar en ventana estrecha', over <= 1, over);
      await shot('estrecha');
      check('sin errores de página', p.errs.length === 0, p.errs);
      check.done();
    } finally { await b.close(); }
  });
}

test('pantalla Pendientes en inglés, vacía y sin WordPress', async () => {
  const b = await launch();
  try {
    const p = await newPage(b);
    const check = checker();
    await installMock(p, { lang: 'en', config: { exported: {}, wpConnected: false }, patch });
    await openApp(p);
    await p.click('header nav button[data-tab="pending"]'); await p.waitForTimeout(500);
    const txt = await p.locator('#pending').innerText();
    check('aviso de conectar WordPress', /Connect your WordPress in Connections/.test(txt), txt.slice(0, 300));
    check('vacía: no lista lo que solo está en las redes', await p.locator('.pn-row').count() === 0 && /Nothing pending/.test(txt));
    await shotF(p, 'pn-en-vacia');
    check('sin errores de página', p.errs.length === 0, p.errs);
    check.done();
  } finally { await b.close(); }
});

// Con la pestaña nueva, la barra Vinilo no debe quedarse sin nombres si hay sitio (antes: solo iconos por debajo de 1300 px)
test('barra Vinilo: nombres de las pantallas a 1264 px con el nombre largo de la web', async () => {
  const b = await launch();
  try {
    const p = await newPage(b, { viewport: { width: 1264, height: 760 } });
    const check = checker();
    await installMock(p, { theme: 'dark', config: { wpSiteLabel: 'www.asociacionelin.com' } });
    await openApp(p);
    await p.evaluate(() => window.Vinyl.apply({ vinyl: true, silk: true })); await p.waitForTimeout(800);
    const r = await p.evaluate(() => { const v = document.querySelector('.vnav'); return { compact: v.classList.contains('compact'), lbl: parseFloat(v.querySelector('.vnav-item .vnav-lbl').style.width) || 0, right: v.getBoundingClientRect().right, st: document.querySelector('.status').getBoundingClientRect().left }; });
    check('con nombre (no compacta)', !r.compact && r.lbl > 20, r);
    check('no pisa el estado', r.right <= r.st, r);
    await p.setViewportSize({ width: 760, height: 760 }); await p.waitForTimeout(400);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const r2 = await p.evaluate(() => { const v = document.querySelector('.vnav').getBoundingClientRect(), s = document.querySelector('.status').getBoundingClientRect(); return { right: v.right, st: s.left }; });
    check('en ventana estrecha cabe sin desbordar ni pisar el estado', over <= 1 && r2.right <= r2.st, { over, ...r2 });
    check('sin errores de página', p.errs.length === 0, p.errs);
    check.done();
  } finally { await b.close(); }
});
