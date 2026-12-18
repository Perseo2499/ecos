const test = require('node:test');
const assert = require('node:assert');
const SL = require('../src/sociallink');

test('parseVideoLink reconoce Instagram, Drive y Facebook', () => {
  assert.deepStrictEqual(SL.parseVideoLink('https://www.instagram.com/reel/DgkB_THuWwQ/?utm_source=ig_web_copy_link&avpt=MzRl'), { kind: 'instagram', code: 'DgkB_THuWwQ' });
  assert.deepStrictEqual(SL.parseVideoLink('https://instagram.com/asociacionelin/p/AbC-12_x/'), { kind: 'instagram', code: 'AbC-12_x' });
  assert.deepStrictEqual(SL.parseVideoLink('https://drive.google.com/file/d/1AbCdEfGhIjKlMn_-o/view?usp=sharing'), { kind: 'drive', id: '1AbCdEfGhIjKlMn_-o' });
  assert.deepStrictEqual(SL.parseVideoLink('https://drive.google.com/open?id=1AbCdEfGhIjKlMn'), { kind: 'drive', id: '1AbCdEfGhIjKlMn' });
  assert.deepStrictEqual(SL.parseVideoLink('https://www.facebook.com/asociacionelin/videos/1234567890/'), { kind: 'facebook', id: '1234567890' });
  assert.deepStrictEqual(SL.parseVideoLink('https://www.facebook.com/reel/987654321'), { kind: 'facebook', id: '987654321' });
  assert.strictEqual(SL.parseVideoLink('https://youtube.com/watch?v=abc'), null);
  assert.strictEqual(SL.parseVideoLink('no es un enlace'), null);
});

test('driveDownloadUrl apunta a la descarga directa', () => {
  const u = new URL(SL.driveDownloadUrl('1AbC'));
  assert.strictEqual(u.host, 'drive.usercontent.google.com');
  assert.strictEqual(u.searchParams.get('id'), '1AbC');
  assert.strictEqual(u.searchParams.get('confirm'), 't');
});

test('findInstagramVideo busca por código corto, pagina y devuelve el vídeo', async () => {
  const calls = [];
  const pages = [
    { data: [{ id: '1', media_type: 'IMAGE', media_url: 'img', permalink: 'https://www.instagram.com/p/OTRO/' }], paging: { next: 'x', cursors: { after: 'c1' } } },
    { data: [{ id: '2', media_type: 'VIDEO', media_url: 'https://cdn/v.mp4', thumbnail_url: 'https://cdn/t.jpg', permalink: 'https://www.instagram.com/reel/DgkB_THuWwQ/' }] },
  ];
  const fetchFn = async (url) => { calls.push(url); return { json: async () => pages[calls.length - 1] }; };
  const r = await SL.findInstagramVideo('DgkB_THuWwQ', { accounts: [{ igId: 'ig', pageToken: 'tok' }], graph: 'https://g', fetchFn });
  assert.deepStrictEqual(r, { videoUrl: 'https://cdn/v.mp4', thumb: 'https://cdn/t.jpg', permalink: 'https://www.instagram.com/reel/DgkB_THuWwQ/' });
  assert.strictEqual(calls.length, 2);
  assert.match(calls[1], /after=c1/);
});

test('findInstagramVideo: carrusel con vídeo, publicación sin vídeo y cuentas sin Instagram', async () => {
  const one = (data) => async () => ({ json: async () => ({ data }) });
  const car = [{ media_type: 'CAROUSEL_ALBUM', permalink: 'https://www.instagram.com/p/CAR/', children: { data: [{ media_type: 'IMAGE', media_url: 'i' }, { media_type: 'VIDEO', media_url: 'v2', thumbnail_url: 't2' }] } }];
  assert.strictEqual((await SL.findInstagramVideo('CAR', { accounts: [{ igId: 'a', pageToken: 't' }], graph: 'g', fetchFn: one(car) })).videoUrl, 'v2');
  const img = [{ media_type: 'IMAGE', media_url: 'i', permalink: 'https://www.instagram.com/p/IMG/' }];
  assert.strictEqual(await SL.findInstagramVideo('IMG', { accounts: [{ igId: 'a', pageToken: 't' }], graph: 'g', fetchFn: one(img) }), null);
  assert.strictEqual(await SL.findInstagramVideo('X', { accounts: [{ pageToken: 't' }], graph: 'g', fetchFn: () => { throw new Error('no debe llamar'); } }), null);
});
