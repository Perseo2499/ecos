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
    { source: 'instagram', id: 'i3', text: 'Reparto de material escolar', date: iso(2), permalink: '', media: [{ type: 'image', url: H.pic(H.cols[2]) }] },
    { source: 'instagram', id: 'i4', text: 'Fiesta de fin de curso', date: iso(4), permalink: '', media: [] },
    { source: 'instagram', id: 'i5', text: 'Charla en el instituto', date: iso(6), permalink: '', media: [{ type: 'image', url: H.pic(H.cols[3]) }] },
    { source: 'instagram', id: 'i6', text: 'Memoria del año', date: iso(9), permalink: '', media: [{ type: 'image', url: H.pic(H.cols[0]) }] },
  ];
  window.__calls = { open: [], metaLight: 0 };
  Object.assign(api, {
    metaLight: async () => { window.__calls.metaLight++; return { posts: light, cursors: {}, igTotal: 5 }; },
    metaPosts: async () => ({ posts: light, cursors: {} }),
    refreshExported: async () => H.cfg.exported,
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
      check('grupos en orden de atención, sin las publicadas', JSON.stringify(groups) === JSON.stringify(['failed', 'pending', 'draft', 'future']), groups);
      const states = await p.$$eval('#pending .pn-row', (r) => r.map((x) => x.dataset.k + '=' + x.dataset.s));
      check('estados', ['facebook:f2=failed', 'instagram:n1=pending', 'instagram:i5=pending', 'instagram:i3=draft', 'facebook:viejo=draft', 'instagram:i4=future'].every((s) => states.includes(s)), states);
      check('se ve el error y cuándo se reintenta', /No se ha podido conectar/.test(await p.locator('.pn-row[data-s="failed"]').innerText()) && /volverá a intentar sobre las/.test(await p.locator('.pn-row[data-s="failed"]').innerText()));
      check('dónde está el borrador', /En tu web, como borrador: «Reparto de material escolar»/.test(await p.locator('.pn-row[data-k="instagram:i3"]').innerText()));
      check('dónde está lo que no se ha pasado', /Solo en tus redes/.test(await p.locator('.pn-row[data-k="instagram:n1"]').innerText()));
      check('chip Pendientes con el recuento (sin publicadas)', /\b6\b/.test(await p.locator('.pn-f.pn-s-open').innerText()), await p.locator('.pn-f.pn-s-open').innerText());
      await shot('lista');
      // enlace a la publicación original
      await p.click('.pn-row[data-k="instagram:n1"] a.pn-net');
      check('abre la publicación original', (await p.evaluate(() => window.__calls.open)).includes('https://www.instagram.com/p/n1/'));
      // filtros
      await p.click('.pn-f.pn-s-all'); await p.waitForTimeout(150);
      check('«Todas» incluye las publicadas', await p.locator('.pn-group.pn-s-publish').count() === 1);
      await p.click('.pn-f.pn-s-draft'); await p.waitForTimeout(150);
      check('filtro de borradores', (await p.$$eval('#pending .pn-row', (r) => r.map((x) => x.dataset.k))).join() === 'instagram:i3,facebook:viejo');
      await p.click('.pn-f.pn-s-open'); await p.fill('#pn-q', 'cocina'); await p.waitForTimeout(300);
      check('búsqueda', (await p.$$eval('#pending .pn-row', (r) => r.map((x) => x.dataset.k))).join() === 'instagram:n1');
      check('la búsqueda conserva el foco', await p.evaluate(() => document.activeElement?.id === 'pn-q'));
      await p.fill('#pn-q', '');
      // desde Inicio, «Ver todas» lleva aquí
      await p.click('header nav button[data-tab="home"]'); await p.waitForTimeout(500);
      const seeAll = p.locator('#home [data-h="see-all"]');
      if (await seeAll.count()) { await seeAll.click(); await p.waitForTimeout(300); check('«Ver todas» abre Pendientes', await p.locator('#tab-pending.active').count() === 1); }
      // ventana estrecha
      await p.setViewportSize({ width: 700, height: 820 }); await p.waitForTimeout(300);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check('sin desbordar en ventana estrecha', over <= 1, over);
      await shot('estrecha');
      check('sin errores de página', p.errs.length === 0, p.errs);
      check.done();
    } finally { await b.close(); }
  });
}

test('pantalla Pendientes en inglés y sin Meta', async () => {
  const b = await launch();
  try {
    const p = await newPage(b);
    const check = checker();
    await installMock(p, { lang: 'en', config: { ...config(), metaConnected: false }, patch });
    await openApp(p);
    await p.click('header nav button[data-tab="pending"]'); await p.waitForTimeout(500);
    const txt = await p.locator('#pending').innerText();
    check('aviso de conectar con Meta', /Connect to Meta in Connections/.test(txt), txt.slice(0, 200));
    check('se ven igualmente las entradas ya creadas', await p.locator('.pn-row[data-k="facebook:viejo"]').count() === 1);
    check('textos en inglés', /On your site, as a draft/.test(txt) && /Pending/.test(txt));
    await shotF(p, 'pn-en-sin-meta');
    check('sin errores de página', p.errs.length === 0, p.errs);
    check.done();
  } finally { await b.close(); }
});
