// Bloque «Vídeo o contenido de otra web»: el campo del enlace se ve, y un enlace de Instagram o Google Drive
// se cambia por el vídeo subido a la biblioteca (o se queda el recuadro si no se puede traer).
const test = require('node:test');
const { launch, newPage, shot, checker, openApp } = require('./helpers');
const { installMock } = require('./mock-api');

const REEL = 'https://www.instagram.com/reel/DgkB_THuWwQ/?utm_source=ig_web_copy_link';
const OTHER = 'https://www.instagram.com/reel/OTRACUENTA/';
const DRIVE = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing';

for (const theme of ['dark', 'light']) test('enlace de vídeo de Instagram y Drive (' + theme + ')', async () => {
  const b = await launch();
  try {
    const p = await newPage(b);
    const check = checker();
    await installMock(p, {
      theme,
      patch: (api) => {
        api.videoFromLink = async (url) => {
          (window.__calls.link = window.__calls.link || []).push(url);
          await new Promise((r) => setTimeout(r, 300));
          if (/OTRACUENTA|NOPUBLICO/.test(url)) throw new Error('No he encontrado ese vídeo en tu cuenta de Instagram conectada (puede ser de otra cuenta o no ser un vídeo).');
          return { type: 'video', id: 777, url: 'https://example.org/wp-content/uploads/reel.mp4', poster: 'https://example.org/p.jpg', width: 1920, height: 1080 };
        };
      },
    });
    await openApp(p);
    await p.click('[data-tab="posts"]'); await p.click('#load'); await p.locator('.post').first().click(); await p.click('#make'); await p.waitForTimeout(800);
    await p.evaluate(() => { const E = window.BlockEditor; E.draft.blocks = [E.create('embed', {})]; E.render(); });
    await p.waitForTimeout(200);

    // El campo se distingue del fondo: tiene borde visible y fondo distinto del de la caja
    const look = await p.evaluate(() => {
      const f = document.querySelector('.blk-embed .url-field'), i = f.querySelector('input');
      const cs = getComputedStyle(i), fs = getComputedStyle(f);
      return { bw: parseFloat(cs.borderTopWidth), bc: cs.borderTopColor, bg: cs.backgroundColor, fbg: fs.backgroundColor, h: i.getBoundingClientRect().height };
    });
    check('el campo tiene borde', look.bw >= 1 && !/rgba\(0, 0, 0, 0\)/.test(look.bc), look);
    check('el campo tiene fondo propio', look.bg !== look.fbg && !/rgba\(0, 0, 0, 0\)/.test(look.bg), look);
    check('el campo tiene altura cómoda', look.h >= 34, look);
    await shot(p, 'video-link-' + theme + '-0-campo');

    // Instagram de la cuenta: se trae el vídeo y el bloque pasa a ser un vídeo
    await p.fill('.blk-embed .url-field input', REEL);
    await p.click('.blk-embed .url-field button');
    await p.waitForSelector('.blk-embed .embed-box.fetching');
    await shot(p, 'video-link-' + theme + '-1-trayendo');
    await p.waitForFunction(() => window.BlockEditor.draft.blocks[0]?.type === 'video');
    const v = await p.evaluate(() => window.BlockEditor.draft.blocks[0].video);
    check('el reel se cambia por el vídeo subido', v.id === 777 && /reel\.mp4$/.test(v.url) && v.width === 1920, v);

    // Instagram de otra cuenta: se queda el recuadro y aparece «Usar el vídeo original»
    await p.evaluate(() => { const E = window.BlockEditor; E.draft.blocks = [E.create('embed', {})]; E.render(); });
    await p.fill('.blk-embed .url-field input', OTHER);
    await p.click('.blk-embed .url-field button');
    await p.waitForFunction(() => (window.__calls.link || []).length === 2);
    await p.waitForTimeout(500);
    const st = await p.evaluate(() => ({ b: window.BlockEditor.draft.blocks[0], btn: !!document.querySelector('.blk-embed [data-vorig]'), fetching: !!document.querySelector('.embed-box.fetching') }));
    check('sin vídeo, se queda el recuadro de Instagram', st.b.type === 'embed' && st.b.provider === 'instagram' && !st.fetching, st);
    check('el recuadro ofrece «Usar el vídeo original»', st.btn);

    // Google Drive: se reconoce y también se cambia por el vídeo
    await p.evaluate(() => { const E = window.BlockEditor; E.draft.blocks = [E.create('video', {})]; E.render(); });
    await p.fill('.blk-video .url-field input', DRIVE);
    await p.click('.blk-video .url-field button');
    await p.waitForFunction(() => { const x = window.BlockEditor.draft.blocks[0]; return x?.type === 'video' && x.video?.id === 777; });
    check('el enlace de Drive se trae como vídeo', true);
    await shot(p, 'video-link-' + theme + '-2-video');

    check('sin errores en la página', p.errs.length === 0, p.errs);
    check.done();
  } finally { await b.close(); }
});
