// Prueba de integración con una MariaDB real: TEST_DB_PORT=3399 TEST_DB_USER=t TEST_DB_PASS=tpass npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { connect, migrate, seedHouses } from './db.js';
import { createApp } from './server.js';
import { parse } from './claude.js';

const env = { HOUSE_CODE: 'secreto123', ANTHROPIC_API_KEY: 'test', ALLOWED_ORIGIN: 'https://maetro.github.io' };
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]).toString('base64');

test('parse tolera texto alrededor del JSON y respuestas sin JSON', () => {
  assert.equal(parse('hola {"plant_id": 3, "is_plant": true, "watering_interval_days": 9, "answer": "ok"} fin').plantId, 3);
  assert.equal(parse('sin json').answer, 'sin json');
  assert.equal(parse('{"watering_interval_days": 500}').intervalDays, null);
  assert.equal(parse('{"water_ml": 243}').waterMl, 240);
  assert.equal(parse('{"water_ml": 99999}').waterMl, null);
});

test('API completa', { skip: !process.env.TEST_DB_PORT }, async (t) => {
  const pool = connect({ DB_HOST: '127.0.0.1', DB_PORT: process.env.TEST_DB_PORT, DB_USER: process.env.TEST_DB_USER, DB_PASS: process.env.TEST_DB_PASS, DB_NAME: 'cuidaplantas' });
  await pool.query('DROP TABLE IF EXISTS entries'); await pool.query('DROP TABLE IF EXISTS plants'); await pool.query('DROP TABLE IF EXISTS houses');
  await migrate(pool); await migrate(pool); // idempotente
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fotos-'));
  let sent;
  const srv = http.createServer(createApp({ pool, photosDir: dir, env, analyze: async (a) => { sent = a; return { plantId: null, isPlant: true, species: 'Monstera', suggestedName: 'Monstera', intervalDays: 8, answer: 'Sana.' }; } }));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  t.after(async () => { srv.close(); await pool.end(); await fs.rm(dir, { recursive: true }); });
  const call = async (method, url, body, headers = {}) => {
    const r = await fetch(base + url, { method, headers: { 'x-house-code': 'secreto123', 'x-person': encodeURIComponent('Ana'), 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.arrayBuffer(), headers: r.headers };
  };

  assert.equal((await call('GET', '/api/houses', null, { 'x-house-code': 'mal' })).status, 401);
  const cors = await fetch(base + '/api/houses', { method: 'OPTIONS', headers: { origin: 'https://maetro.github.io' } });
  assert.equal(cors.headers.get('access-control-allow-origin'), 'https://maetro.github.io');
  assert.equal((await fetch(base + '/api/houses', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null);

  const casa = (await call('POST', '/api/houses', { name: 'Casa de mamá' })).body;
  const otra = (await call('POST', '/api/houses', { name: 'Piso' })).body;
  const pl = (await call('POST', '/api/plants', { houseId: casa.id, name: 'Monstera', species: 'M. deliciosa', intervalDays: 8 })).body;
  await call('POST', '/api/plants', { houseId: otra.id, name: 'Cactus', intervalDays: 20 });
  assert.equal((await call('GET', `/api/plants?house=${casa.id}`)).body.length, 1, 'cada casa ve sus plantas');

  assert.equal(pl.waterMl, null);
  const conAgua = (await call('PATCH', `/api/plants/${pl.id}`, { name: 'Monstera', species: 'M. deliciosa', intervalDays: 8, waterMl: 250 })).body;
  assert.equal(conAgua.waterMl, 250);
  assert.equal((await call('PATCH', `/api/plants/${pl.id}`, { name: 'Monstera', intervalDays: 8 })).body.waterMl, 250, 'sin waterMl se conserva');
  assert.equal((await call('PATCH', `/api/plants/${pl.id}`, { name: 'Monstera', intervalDays: 8, waterMl: null })).body.waterMl, null, 'null la borra');
  await call('PATCH', `/api/plants/${pl.id}`, { name: 'Monstera', species: 'M. deliciosa', intervalDays: 8, waterMl: 250 });
  await call('POST', `/api/plants/${pl.id}/entries`, { type: 'photo', image: JPEG, answer: 'Se ve sana.' });
  const riego = (await call('POST', `/api/plants/${pl.id}/entries`, { type: 'care' })).body;
  assert.equal(riego.person, 'Ana');
  const lista = (await call('GET', `/api/plants?house=${casa.id}`)).body[0];
  assert.equal(lista.lastWatered.person, 'Ana');
  assert.match(lista.lastPhoto, /^[a-f0-9]{32}\.jpg$/);
  const foto = await call('GET', `/photos/${lista.lastPhoto}`, null, { 'x-house-code': '' });
  assert.equal(foto.status, 200);
  assert.equal((await call('POST', `/api/plants/${pl.id}/entries`, { type: 'photo', image: 'data:image/jpeg;base64,AAAA' })).status, 400);
  assert.equal((await call('GET', '/photos/..%2F..%2Fetc%2Fpasswd')).status, 404);

  const an = await call('POST', '/api/analyze', { houseId: casa.id, image: JPEG, question: '¿Riego?' });
  assert.equal(an.body.species, 'Monstera', JSON.stringify(an.body));
  assert.deepEqual(sent.candidates.map((c) => c.name), ['Monstera'], 'solo compara con plantas de la casa');
  assert.ok(sent.candidates[0].photoB64);

  const dump = (await call('GET', '/api/dump')).body;
  assert.equal(dump.houses.length, 2);
  const imp = await call('POST', '/api/import', { plants: [{ id: 7, name: 'Vieja', intervalDays: 5 }], entries: [{ plantId: 7, type: 'care', date: 1 }, { plantId: 7, type: 'photo', date: 2, image: JPEG }, { plantId: 99, type: 'care', date: 3 }], houseName: 'Importada' });
  assert.equal(imp.body.plants, 1);
  assert.equal((await call('GET', '/api/houses')).body.length, 3, 'importar añade una casa y no borra nada');
  assert.equal((await call('GET', `/api/plants?house=${imp.body.houseId}`)).body[0].name, 'Vieja');
  assert.equal((await fs.readdir(dir)).length, 2);

  assert.equal((await call('DELETE', `/api/houses/${casa.id}`)).status, 200);
  assert.equal((await fs.readdir(dir)).length, 1, 'borrar una casa borra sus fotos');
  assert.equal((await call('GET', `/api/plants?house=${otra.id}`)).body.length, 1);
});

test('modo abierto: sin código, casas sembradas, tope diario e importar en una casa', { skip: !process.env.TEST_DB_PORT }, async (t) => {
  const pool = connect({ DB_HOST: '127.0.0.1', DB_PORT: process.env.TEST_DB_PORT, DB_USER: process.env.TEST_DB_USER, DB_PASS: process.env.TEST_DB_PASS, DB_NAME: 'cuidaplantas' });
  await pool.query('DROP TABLE IF EXISTS entries'); await pool.query('DROP TABLE IF EXISTS plants'); await pool.query('DROP TABLE IF EXISTS houses'); await pool.query('DROP TABLE IF EXISTS usage_daily');
  await migrate(pool);
  await seedHouses(pool, ['Mallorca', 'Coruña']); await seedHouses(pool, ['Mallorca', 'Coruña']); // idempotente
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fotos-'));
  const srv = http.createServer(createApp({ pool, photosDir: dir, env: { REQUIRE_CODE: 'false', ANTHROPIC_API_KEY: 'x', DAILY_ANALYZE_LIMIT: '2' }, analyze: async () => ({ answer: 'ok' }) }));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  t.after(async () => { srv.close(); await pool.end(); await fs.rm(dir, { recursive: true }); });
  const call = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() }; };

  const hs = await call('GET', '/api/houses');
  assert.deepEqual(hs.body.map((h) => h.name), ['Mallorca', 'Coruña']);
  // Una base ya existente recibe casas nuevas sin tocar las que hay ni sus plantas.
  const plantaCoruna = (await call('POST', '/api/plants', { houseId: hs.body[1].id, name: 'Antigua', intervalDays: 7 })).body;
  await seedHouses(pool, ['Mallorca', 'Coruña', 'Madrid']);
  const hs3 = (await call('GET', '/api/houses')).body;
  assert.deepEqual(hs3.map((h) => h.name), ['Mallorca', 'Coruña', 'Madrid']);
  assert.deepEqual(hs3.slice(0, 2).map((h) => h.id), hs.body.map((h) => h.id), 'las casas existentes conservan su id');
  assert.equal((await call('GET', `/api/plants?house=${hs.body[1].id}`)).body[0].id, plantaCoruna.id);
  await call('DELETE', `/api/plants/${plantaCoruna.id}`);
  const an = { houseId: hs.body[0].id, question: 'x' };
  assert.equal((await call('POST', '/api/analyze', an)).status, 200);
  assert.equal((await call('POST', '/api/analyze', an)).status, 200);
  const cap = await call('POST', '/api/analyze', an);
  assert.equal(cap.status, 429);
  assert.match(cap.body.error, /límite/);

  const imp = await call('POST', '/api/import', { houseId: hs.body[1].id, plants: [{ id: 1, name: 'Helecho' }], entries: [] });
  assert.equal(imp.body.houseId, hs.body[1].id);
  assert.equal((await call('GET', `/api/plants?house=${hs.body[1].id}`)).body[0].name, 'Helecho');
  assert.equal((await call('GET', '/api/houses')).body.length, 3, 'importar en una casa no crea otra');
});
