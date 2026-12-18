// Pantalla «Pendientes»: estado y lugar de cada publicación de redes (lógica pura de renderer/pendlogic.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const PL = require('../renderer/pendlogic');

const NOW = Date.parse('2026-12-18T12:00:00Z');
const post = (source, id, date, extra = {}) => ({ source, id, text: 'Texto de ' + id + '\nsegunda línea', date, media: [], ...extra });

test('estado de cada publicación: sin pasar, preparándose, con error, borrador, revisión, programada y publicada', () => {
  const social = [
    post('instagram', 'a', '2026-12-17T10:00:00Z'),
    post('instagram', 'b', '2026-12-16T10:00:00Z'),
    post('facebook', 'c', '2026-12-15T10:00:00Z'),
    post('instagram', 'd', '2026-12-14T10:00:00Z', { alsoOn: [{ source: 'facebook', id: 'd2' }] }),
    post('instagram', 'e', '2026-12-13T10:00:00Z'),
    post('instagram', 'f', '2026-12-12T10:00:00Z'),
    post('instagram', 'g', '2026-12-11T10:00:00Z'),
    post('instagram', 'h', '2026-12-10T10:00:00Z'),
  ];
  const exported = {
    'facebook:d2': { postId: 40, url: 'https://web/d', title: 'Entrada D', status: 'draft' },
    'instagram:e': { postId: 50, url: 'https://web/e', status: 'pending' },
    'instagram:f': { postId: 60, url: 'https://web/f', status: 'future' },
    'instagram:g': { postId: 70, url: 'https://web/g', status: 'publish' },
    'instagram:h': { postId: 80, url: 'https://web/h', status: 'trash' }, // en la papelera: vuelve a estar pendiente
  };
  const claims = { 'instagram:b': NOW + 5 * 3600e3, 'facebook:c': NOW + 1800e3 };
  const errors = { 'facebook:c': { at: NOW - 60e3, msg: 'Sin conexión' } };
  const rows = PL.buildRows({ social, exported, claims, errors, now: NOW });
  const st = Object.fromEntries(rows.map((r) => [r.key, r.state]));
  assert.deepEqual(st, { 'instagram:a': 'pending', 'instagram:b': 'working', 'facebook:c': 'failed', 'instagram:d': 'draft', 'instagram:e': 'review', 'instagram:f': 'future', 'instagram:g': 'publish', 'instagram:h': 'pending' });
  const c = rows.find((r) => r.key === 'facebook:c');
  assert.equal(c.error, 'Sin conexión'); assert.equal(c.retryAt, NOW + 1800e3);
  const d = rows.find((r) => r.key === 'instagram:d');
  assert.equal(d.wp.postId, 40); assert.equal(d.wp.title, 'Entrada D'); assert.deepEqual(d.nets.map((n) => n.source), ['instagram', 'facebook']);
  assert.equal(rows[0].title, 'Texto de a', 'el título es la primera línea');
  const n = PL.counts(rows);
  assert.equal(n.open, 5, 'solo lo empezado desde las redes y sin publicar'); assert.equal(n.all, 8); assert.equal(n.pending, 2); assert.equal(n.failed, 1);
});

test('las nuevas (completas) tienen prioridad y no se duplican con la lista ligera', () => {
  const fresh = [post('instagram', 'a', '2026-12-17T10:00:00Z', { permalink: 'https://instagram.com/p/a', alsoOn: [{ source: 'facebook', id: 'fa', permalink: 'https://fb/fa' }] })];
  const social = [post('instagram', 'a', '2026-12-17T10:00:00Z'), post('facebook', 'fa', '2026-12-17T10:00:00Z'), post('instagram', 'z', '2026-12-01T10:00:00Z')];
  const rows = PL.buildRows({ social, fresh, now: NOW });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].isNew, true); assert.equal(rows[0].nets[0].permalink, 'https://instagram.com/p/a');
  assert.equal(rows[1].isNew, false);
});

test('un fallo antiguo (marca caducada) sigue a la vista hasta que sale bien', () => {
  const p = post('instagram', 'a', '2026-12-17T10:00:00Z');
  let errors = PL.noteError({}, { ...p, alsoOn: [{ source: 'facebook', id: 'f' }] }, 'x'.repeat(500), NOW);
  assert.deepEqual(Object.keys(errors), ['instagram:a', 'facebook:f']); assert.equal(errors['instagram:a'].msg.length, 300);
  const [r] = PL.buildRows({ social: [p], errors, claims: { 'instagram:a': NOW - 1 }, now: NOW });
  assert.equal(r.state, 'failed'); assert.equal(r.retryAt, null);
  errors = PL.clearError(errors, { ...p, alsoOn: [{ source: 'facebook', id: 'f' }] });
  assert.deepEqual(errors, {});
  assert.equal(PL.buildRows({ social: [p], errors, now: NOW })[0].state, 'pending');
});

test('entradas creadas desde las redes cuya publicación no está en la lista: una fila por entrada', () => {
  const exported = {
    'instagram:old': { postId: 9, title: 'Antigua', status: 'draft', at: '2025-01-01T00:00:00Z' },
    'facebook:old2': { postId: 9, title: 'Antigua', status: 'draft', at: '2025-01-01T00:00:00Z' },
    'wp:12': { postId: 12, status: 'draft' }, // no viene de las redes
    'instagram:gone': { postId: 13, status: 'deleted' },
  };
  const rows = PL.buildRows({ social: [], exported, now: NOW });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'draft'); assert.equal(rows[0].post, null); assert.equal(rows[0].title, 'Antigua');
  assert.deepEqual(rows[0].keys, ['instagram:old', 'facebook:old2']);
});

test('filtros, búsqueda y grupos en orden de atención', () => {
  const rows = PL.buildRows({
    social: [post('instagram', 'a', '2026-12-17T10:00:00Z', { text: 'Taller de cocina' }), post('instagram', 'b', '2026-12-16T10:00:00Z', { text: 'Jornada' })],
    exported: { 'instagram:b': { postId: 2, status: 'publish', title: 'Jornada abierta' } },
    errors: { 'instagram:a': { msg: 'x' } }, now: NOW,
  });
  assert.deepEqual(PL.filterRows(rows, 'open').map((r) => r.key), ['instagram:a']);
  assert.equal(PL.filterRows(PL.buildRows({ social: [post('instagram', 'z', '2026-12-01T00:00:00Z')], now: NOW }), 'open').length, 0, 'lo que solo está en las redes no es «pendiente»');
  assert.equal(PL.filterRows(rows, 'all').length, 2);
  assert.deepEqual(PL.filterRows(rows, 'all', 'ABIERTA').map((r) => r.key), ['instagram:b'], 'busca también en el título de la entrada');
  assert.deepEqual(PL.groups(rows).map((g) => g.state), ['failed', 'publish']);
  assert.equal(PL.firstLine('\n  Hola  \nadiós'), 'Hola');
  assert.ok(PL.firstLine('x'.repeat(200)).endsWith('…'));
});

test('borrador automático que falló con una publicación que ya no está en la lista: sigue a la vista', () => {
  const errors = { 'instagram:x': { at: NOW - 5e3, msg: 'Fallo' }, 'facebook:x2': { at: NOW - 5e3, msg: 'Fallo' }, 'wp:1': { at: 1, msg: 'no' } };
  const rows = PL.buildRows({ social: [], errors, claims: { 'instagram:x': NOW + 60e3 }, now: NOW });
  assert.equal(rows.length, 1, 'Instagram y Facebook de la misma publicación: una fila');
  assert.equal(rows[0].state, 'failed'); assert.deepEqual(rows[0].keys, ['instagram:x', 'facebook:x2']); assert.equal(rows[0].retryAt, NOW + 60e3);
});
